// Run on a machine with Playwright Chromium installed. Pass production build
// directories in comparison order. Each round reverses order to limit drift.
// Example: node benchmarks/editor-typing.mjs builds/base dist > samples.jsonl
// Set KEY_INTERVAL_MS=100 to pace the same edits at ten characters per second.
import {chromium} from '@playwright/test'
import {preview} from 'vite'

const builds = process.argv.slice(2)
if (!builds.length) throw new Error('Pass one or more Vite production build directories')
const rounds = Number(process.env.ROUNDS || 2)
const bursts = Number(process.env.BURSTS || 3)
const intervalMs = Number(process.env.KEY_INTERVAL_MS || 0)
const version = process.env.ZOD_VERSION || '4.6.7'
const letters = 'abcdefgh'

function fixture(size, kind) {
  const target = kind === 'schema' ? 'John' : `John${letters}`
  const name = kind === 'schema' ? `John${letters}` : 'John'
  const fields = Array.from(
    {length: 19},
    (_, i) => `field${i}: z.string().min(1).max(100).optional()`,
  )
  const small = 'z.object({name: z.string(), birth_year: z.number().optional()})'
  const large = Array.from(
    {length: 50},
    () => `z.object({name: z.string(),\n${fields.join(',\n')}})`,
  )
  const expression = size === 'small' ? small : `z.union([\n${large.join(',\n')}\n])`
  const schema = [
    'performance.mark("schema-eval")',
    `const schema = ${expression}`,
    `return schema.refine(v => v.name !== "${target}")`,
  ].join('\n')
  const values = Array(size === 'small' ? 1 : 10).fill(
    `(performance.mark("row-eval"), {name:"${name}"})`,
  )
  return {schema, values, version, isZodMini: false}
}

async function measure(browser, url, size, kind, rate, report) {
  const page = await browser.newPage({viewport: {width: 1920, height: 1080}})
  try {
    const data = fixture(size, kind)
    await page.addInitScript(
      (data) => localStorage.setItem('zod-playground', JSON.stringify(data)),
      data,
    )
    await page.goto(url)
    const badges = (label) => page.getByRole('button', {name: label, exact: true})
    await badges('Valid')
      .nth(data.values.length - 1)
      .waitFor({timeout: 90000})
    const editor = page.getByRole('code').nth(kind === 'schema' ? 0 : 1)
    await editor.click()
    await page.keyboard.press('Control+End')
    for (let i = 0; i < (kind === 'schema' ? 2 : 3); i++) await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(1000)

    await page.evaluate(
      ({letters, invalidCount}) => {
        const state = {keys: [], events: [], settled: null}
        window.typingSample = state
        const collect = (entries) =>
          state.events.push(...entries.filter((e) => e.name === 'keydown'))
        const timing = new PerformanceObserver((list) => collect(list.getEntries()))
        timing.observe({type: 'event', durationThreshold: 16})
        state.drain = () => collect(timing.takeRecords())
        document.addEventListener(
          'keydown',
          (event) => {
            if (!letters.includes(event.key) || event.key.length !== 1) return
            state.keys.push(event.timeStamp)
            if (event.key !== letters.at(-1)) return
            const result = new MutationObserver(() => {
              const invalid = [...document.querySelectorAll('button')].filter(
                (b) => b.textContent.trim() === 'Invalid',
              )
              if (invalid.length !== invalidCount) return
              result.disconnect()
              state.settled = performance.now() - event.timeStamp
            })
            result.observe(document.querySelector('main'), {
              subtree: true,
              childList: true,
              characterData: true,
            })
          },
          true,
        )
      },
      {letters, invalidCount: kind === 'schema' ? data.values.length : 1},
    )

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', {rate})
    // Discard one burst to warm Monaco, React, and the validation path.
    for (let burst = -1; burst < bursts; burst++) {
      await page.evaluate(() => {
        performance.clearMarks('schema-eval')
        performance.clearMarks('row-eval')
        Object.assign(window.typingSample, {keys: [], events: [], settled: null})
      })
      if (intervalMs) {
        // Aim for a fixed interval between keydowns. Dispatch immediately when
        // the previous key took longer than the interval on the remote machine.
        let nextKey = performance.now()
        for (const letter of letters) {
          const delay = nextKey - performance.now()
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
          nextKey = performance.now() + intervalMs
          await page.keyboard.press(letter)
        }
      } else {
        await page.keyboard.type(letters)
      }
      await page.waitForFunction(() => window.typingSample.settled !== null, undefined, {
        timeout: 30000,
      })
      // Event Timing entries are delivered after presentation.
      await page.waitForTimeout(200)
      const sample = await page.evaluate(() => {
        const s = window.typingSample
        s.drain()
        return {
          // Durations below Chromium's reporting threshold are left censored.
          keyMs: s.keys.map(
            (t) => s.events.find((e) => Math.abs(e.startTime - t) < 0.01)?.duration ?? null,
          ),
          resultMs: s.settled,
          schemaRuns: performance.getEntriesByName('schema-eval', 'mark').length,
          rowRuns: performance.getEntriesByName('row-eval', 'mark').length,
        }
      })
      if (sample.keyMs.length !== letters.length) throw new Error('Incomplete keyboard burst')
      if (burst >= 0) report(sample)
      await page.keyboard.down('Shift')
      for (let i = 0; i < letters.length; i++) await page.keyboard.press('ArrowLeft')
      await page.keyboard.up('Shift')
      await page.keyboard.press('Backspace')
      await badges('Valid')
        .nth(data.values.length - 1)
        .waitFor()
      await page.waitForTimeout(350)
    }
  } finally {
    await page.context().close()
  }
}

const browser = await chromium.launch()
try {
  for (let round = 0; round < rounds; round++) {
    for (const build of round % 2 ? builds.toReversed() : builds) {
      const server = await preview({
        build: {outDir: build},
        preview: {host: '127.0.0.1', port: 0},
        logLevel: 'error',
      })
      try {
        const url = server.resolvedUrls.local[0]
        for (const size of ['small', 'large']) {
          for (const kind of ['value', 'schema']) {
            for (const rate of [1, 4]) {
              console.error(`Round ${round + 1}: ${build} ${size} ${kind} ${rate}x`)
              await measure(browser, url, size, kind, rate, (sample) =>
                console.log(
                  JSON.stringify({round, build, size, kind, rate, intervalMs, ...sample}),
                ),
              )
            }
          }
        }
      } finally {
        await server.close()
      }
    }
  }
} finally {
  await browser.close()
}
