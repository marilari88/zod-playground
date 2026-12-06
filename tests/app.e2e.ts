import {expect, type Page} from '@playwright/test'

import {DEFAULT_APP_DATA} from '../src/constants'
import * as zod from '../src/zod'
import {test} from './fixtures'

const valuePanel = (page: Page, number = 1) =>
  page.getByRole('region', {name: `Value #${number}`, exact: true})

const shareCurrentAppData = async (page: Page) => {
  // Firefox does not allow clipboard reads in Playwright, so capture the app's
  // clipboard write instead while still verifying the URL produced by Share.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset.testClipboard = value
        },
      },
    })
  })

  await page.getByRole('button', {name: 'Share'}).click()

  const clipboardTarget = page.locator('html')
  await expect(clipboardTarget).toHaveAttribute('data-test-clipboard', /appdata=/)

  const sharedUrl = await clipboardTarget.getAttribute('data-test-clipboard')
  if (!sharedUrl) throw new Error('Share did not write a URL to the clipboard')

  return sharedUrl
}

test('has title "Zod Playground"', async ({page}) => {
  await expect(page).toHaveTitle(/Zod Playground/)
})

test('has header with title, share, theme toggler and github repo link', async ({page}) => {
  await expect(page.getByText('Zod Playground')).toBeVisible()
  await expect(page.getByRole('button', {name: 'Share'})).toBeVisible()
  await expect(page.getByRole('button', {name: 'Reset schema and values'})).toBeVisible()
  await expect(page.getByLabel('Switch to dark mode')).toBeVisible()
  await expect(page.getByRole('banner').getByRole('link')).toHaveAttribute(
    'href',
    'https://github.com/marilari88/zod-playground',
  )
})

test('shows the share label from the xs breakpoint', async ({page}) => {
  const shareLabel = page.getByText('Share', {exact: true})

  await page.setViewportSize({width: 560, height: 600})
  await expect(shareLabel).not.toBeVisible()

  await page.setViewportSize({width: 600, height: 600})
  await expect(shareLabel).toBeVisible()
})

test('zod version switch', async ({page}) => {
  const latestZodVersion = (await zod.getVersions('latest'))[0]
  const anotherZodVersion = (await zod.getVersions()).find(
    (zVersion) => zVersion.version !== latestZodVersion.version,
  )
  const zodMiniVersion = (await zod.getVersions()).find((zVersion) => zVersion.hasZodMini)

  if (!latestZodVersion) throw new Error('No zod version found')
  if (!anotherZodVersion) throw new Error('No another zod version found')
  if (!zodMiniVersion) throw new Error('No zod mini version found')

  await page.getByRole('button', {name: `zod v${latestZodVersion.version}`}).click()
  await page.getByRole('option', {name: anotherZodVersion.version}).click()

  await expect(
    page.getByRole('button', {name: `zod v${latestZodVersion.version}`}),
  ).not.toBeVisible()

  await page.getByRole('button', {name: `zod v${anotherZodVersion.version}`}).click()

  await page.getByText('zod/mini').click()
  await page.getByRole('option', {name: zodMiniVersion.version}).click()

  await expect(
    page.getByRole('button', {name: `zod mini v${zodMiniVersion.version}`}),
  ).toBeVisible()
})

test('closing the version picker discards an unsubmitted package selection', async ({page}) => {
  const latestZodVersion = (await zod.getVersions('latest'))[0]
  const versionPicker = page.getByRole('button', {name: `zod v${latestZodVersion.version}`})

  await versionPicker.click()
  await page.getByText('zod/mini').click()
  await page.keyboard.press('Escape')

  await expect(versionPicker).toBeVisible()

  await versionPicker.click()
  await expect(page.locator('input[value="zod"]')).toBeChecked()
})

test('switching packages swaps the untouched default schema in both directions', async ({
  page,
  codeEditors,
}) => {
  const latestZodVersion = (await zod.getVersions('latest'))[0]

  const initialSchema = await codeEditors.getSchemaEditorContent()
  expect(initialSchema).toContain('countryCode:z.string().regex(/^[A-Z]{2}$/)')

  await page.getByRole('button', {name: `zod v${latestZodVersion.version}`}).click()
  await page.getByText('zod/mini').click()
  await page.getByRole('option', {name: latestZodVersion.version}).click()

  const miniSchema = await codeEditors.getSchemaEditorContent()
  expect(miniSchema).toContain('countryCode:z.string().check(z.regex(/^[A-Z]{2}$/))')
  await expect(page.getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  await page.getByRole('button', {name: `zod mini v${latestZodVersion.version}`}).click()
  await page.getByText('zod', {exact: true}).click()
  await page.getByRole('option', {name: latestZodVersion.version}).click()

  const restoredSchema = await codeEditors.getSchemaEditorContent()
  expect(restoredSchema).toBe(initialSchema)
})

test('switching packages preserves a custom schema', async ({page, codeEditors}) => {
  const latestZodVersion = (await zod.getVersions('latest'))[0]

  // The fluent min method is available only in full Zod. The same editor text
  // must be re-evaluated with each newly loaded runtime.
  await codeEditors.writeSchema({text: 'z.string().min(2)'})
  await codeEditors.writeValue({text: '"ok"'})
  const customSchema = await codeEditors.getSchemaEditorContent()
  const valid = valuePanel(page).getByRole('button', {name: 'Valid', exact: true})
  await expect(valid).toBeVisible()

  await page.getByRole('button', {name: `zod v${latestZodVersion.version}`}).click()
  await page.getByText('zod/mini').click()
  await page.getByRole('option', {name: latestZodVersion.version}).click()

  expect(await codeEditors.getSchemaEditorContent()).toBe(customSchema)
  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()

  await page.getByRole('button', {name: `zod mini v${latestZodVersion.version}`}).click()
  await page.getByText('zod', {exact: true}).click()
  await page.getByRole('option', {name: latestZodVersion.version}).click()

  expect(await codeEditors.getSchemaEditorContent()).toBe(customSchema)
  await expect(valid).toBeVisible()
})

test('has default schema', async ({page}) => {
  const schemaLines = page.getByRole('code').first().locator('.view-line')
  await expect(schemaLines).toHaveText(DEFAULT_APP_DATA.schema.split('\n'))
  await expect(page.getByRole('button', {name: 'Add value'})).toHaveCount(1)
  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
  await expect(valuePanel(page).getByText(/"mode":\s*"train"/)).toBeVisible()
})

test('resizes adjacent value editors and updates the handles when values change', async ({
  page,
}) => {
  const handle = page.getByRole('separator', {name: 'Resize values 1 and 2'})
  await expect(handle).toHaveCount(0)
  await valuePanel(page).getByRole('button', {name: 'Add value'}).click()
  await expect(handle).toBeVisible()
  const height = () => valuePanel(page).evaluate((panel) => panel.getBoundingClientRect().height)
  const initialHeight = await height()
  await handle.press('ArrowDown')
  await expect.poll(height).toBeGreaterThan(initialHeight)

  await valuePanel(page, 2).getByRole('button', {name: 'Remove value'}).click()
  await expect(handle).toHaveCount(0)
})

test('a swipe on a value header scrolls the stack', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'Touch input is dispatched through the Chromium protocol')
  await page.setViewportSize({width: 640, height: 600})
  const first = valuePanel(page)
  await expect(first.getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
  await first.getByRole('button', {name: 'Add value'}).click()
  await first.getByRole('button', {name: 'Add value'}).click()

  const header = first.getByText(/^Value #1/)
  await expect(header).toBeInViewport()
  const {x, y} = await header.evaluate((element) => {
    const {left, top, height} = element.getBoundingClientRect()
    return {x: left + 5, y: top + height / 2}
  })
  const session = await context.newCDPSession(page)
  try {
    await session.send('Emulation.setTouchEmulationEnabled', {enabled: true})
    await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]})
    for (const distance of [25, 55, 85, 115]) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{x, y: y - distance}],
      })
    }
    await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []})
    await expect(header).not.toBeInViewport()
  } finally {
    await session.detach()
  }
})

test('has invalid marker when an invalid value is in the Value Editor', async ({
  page,
  codeEditors,
}) => {
  await codeEditors.writeValue({
    text: 'Invalid value',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
})

test('editing one value reuses the schema and the other value until the schema changes', async ({
  page,
  codeEditors,
}) => {
  const valid = page.getByRole('button', {name: 'Valid', exact: true})
  const invalid = page.getByRole('button', {name: 'Invalid', exact: true})
  await codeEditors.writeSchema({text: 'performance.mark("test-schema")\nreturn z.string()'})
  await codeEditors.writeValue({text: '(performance.mark("test-first-value"), "one")'})
  await expect(valid).toHaveCount(1)
  await valuePanel(page).getByRole('button', {name: 'Add value'}).click()
  await expect(invalid).toHaveCount(1)
  await page.evaluate(() => {
    performance.clearMarks('test-schema')
    performance.clearMarks('test-first-value')
  })

  await codeEditors.writeValue({nth: 1, text: '"two"'})
  await expect(valid).toHaveCount(2)
  expect(
    await page.evaluate(() =>
      ['test-schema', 'test-first-value'].map((name) => performance.getEntriesByName(name).length),
    ),
  ).toEqual([0, 0])

  await codeEditors.writeSchema({text: 'z.number()'})
  await expect(invalid).toHaveCount(2)
})

test('reset schema and values clears a shared URL and persists defaults', async ({
  page,
  codeEditors,
}) => {
  const latestZodVersion = (await zod.getVersions('latest'))[0]
  const anotherZodVersion = (await zod.getVersions()).find(
    (zVersion) => zVersion.version !== latestZodVersion.version,
  )

  if (!anotherZodVersion) throw new Error('No another zod version found')

  const defaultSchema = await codeEditors.getSchemaEditorContent()
  const defaultValue = await codeEditors.getValueEditorsContent()
  await codeEditors.writeSchema({text: 'z.string()'})
  await codeEditors.writeValue({text: '123'})

  await page.getByRole('button', {name: `zod v${latestZodVersion.version}`}).click()
  await page.getByRole('option', {name: anotherZodVersion.version}).click()
  await expect(page.getByRole('button', {name: `zod v${anotherZodVersion.version}`})).toBeVisible()

  const sharedUrl = await shareCurrentAppData(page)
  await page.goto(sharedUrl)

  const resetButton = page.getByRole('button', {name: 'Reset schema and values'})
  await expect(resetButton).toBeEnabled()
  await resetButton.click()

  await expect(page).not.toHaveURL(/appdata=/)
  await expect(page.getByRole('button', {name: `zod v${latestZodVersion.version}`})).toBeVisible()
  expect(await codeEditors.getSchemaEditorContent()).toBe(defaultSchema)
  expect(await codeEditors.getValueEditorsContent()).toBe(defaultValue)

  await page.reload()

  await expect(page).not.toHaveURL(/appdata=/)
  expect(await codeEditors.getSchemaEditorContent()).toBe(defaultSchema)
  expect(await codeEditors.getValueEditorsContent()).toBe(defaultValue)
})

test('reset schema and values can be undone', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({text: 'z.string()'})
  await codeEditors.writeValue({text: '"before reset"'})

  const sharedUrl = await shareCurrentAppData(page)
  await page.goto(sharedUrl)

  const resetButton = page.getByRole('button', {name: 'Reset schema and values'})
  await expect(resetButton).toBeEnabled()
  await resetButton.click()
  await page.getByRole('button', {name: 'Undo'}).click()

  await expect(page).toHaveURL(sharedUrl)
  expect(await codeEditors.getSchemaEditorContent()).toContain('z.string()')
  expect(await codeEditors.getValueEditorsContent()).toContain('"beforereset"')
})

test('schema-only reset and undo preserve the value editor’s settings and edit history', async ({
  page,
  codeEditors,
}) => {
  await page.setViewportSize({width: 1440, height: 900})
  const first = valuePanel(page)
  await first.getByRole('button', {name: 'Hide results'}).click()
  await codeEditors.writeValue({text: '"earlier edit"'})
  await codeEditors.writeValue({text: DEFAULT_APP_DATA.values[0]})
  await codeEditors.writeSchema({text: 'z.string()'})

  const showResults = first.getByRole('button', {name: 'Show results'})
  await page.getByRole('button', {name: 'Reset schema and values'}).click()
  await expect(showResults).toBeVisible()
  await page.getByRole('button', {name: 'Undo', exact: true}).click()
  await expect(showResults).toBeVisible()

  await first.getByRole('code').click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(first.getByRole('code').locator('.view-lines')).toHaveText('"earlier edit"')
})

test('should display results by default on wide screen', async ({page, codeEditors}) => {
  await page.setViewportSize({width: 1920, height: 1080})
  await codeEditors.writeSchema({
    text: '----',
  })

  await expect(valuePanel(page).getByText(/invalid schema/i)).toBeVisible()

  await valuePanel(page).getByRole('button', {name: 'Hide results'}).click()
  await expect(valuePanel(page).getByText(/invalid schema/i)).not.toBeVisible()

  await valuePanel(page).getByRole('button', {name: 'Show results'}).click()
  await expect(valuePanel(page).getByText(/invalid schema/i)).toBeVisible()
})

test('should hide results by default on narrow screen', async ({page, codeEditors}) => {
  await page.setViewportSize({width: 800, height: 600})
  await codeEditors.writeSchema({
    text: '----',
  })

  await expect(valuePanel(page).getByText(/invalid schema/i)).not.toBeVisible()
  await valuePanel(page).getByRole('button', {name: 'Show results'}).click()
  await expect(valuePanel(page).getByText(/invalid schema/i)).toBeVisible()

  await valuePanel(page).getByRole('button', {name: 'Hide results'}).click()
  await expect(valuePanel(page).getByText(/invalid schema/i)).not.toBeVisible()
})

test('supports TypeScript enum with z.nativeEnum()', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `enum ProductTypes {
  AvatarDecoration = 0,
  ProfileEffect = 1,
  Bundle = 1000
}

z.nativeEnum(ProductTypes)`,
  })

  // Write a valid enum value
  await codeEditors.writeValue({
    text: '0',
  })

  // Should show Valid badge
  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Test invalid enum value
  await codeEditors.writeValue({
    text: '999',
  })

  // Should show Invalid badge
  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
})

test('supports const declarations in schema', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `const nameSchema = z.string().min(2)

z.object({
  name: nameSchema,
  age: z.number()
})`,
  })

  await codeEditors.writeValue({
    text: '{name: "John", age: 30}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
})

test('setting locale then removing it resets to English', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `// Configure locale to Spanish
z.config(z.locales.es())

const schema = z.object({
  name: z.string().min(5)
})

return schema`,
  })

  await codeEditors.writeValue({text: '{name: "a"}'})

  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
  await expect(valuePanel(page).getByText(/demasiado|peque|caracteres/i)).toBeVisible()

  await codeEditors.writeSchema({
    text: `// Remove locale config so errors fall back to English
const schema = z.object({
  name: z.string().min(5)
})

return schema`,
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
  await expect(valuePanel(page).getByText(/too small|expected string|characters/i)).toBeVisible()
})

test('supports nested schemas with const declarations', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `const addressSchema = z.object({
  street: z.string(),
  city: z.string()
})

z.object({
  name: z.string(),
  address: addressSchema
})`,
  })

  await codeEditors.writeValue({
    text: '{name: "John", address: {street: "123 Main St", city: "NYC"}}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Test invalid nested object
  await codeEditors.writeValue({
    text: '{name: "John", address: {street: "123 Main St"}}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
})

test('supports explicit return statement in schema', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `enum Status {
  Active = "active",
  Inactive = "inactive"
}

const metaSchema = z.object({
  createdAt: z.string()
})

return z.object({
  status: z.nativeEnum(Status),
  meta: metaSchema
})`,
  })

  await codeEditors.writeValue({
    text: '{status: "active", meta: {createdAt: "2025-01-01"}}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
})

test('supports multi-line z.union with nested z.object', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `z.union([
  // Multidirectional glossary entry deletion
  z.object({
    guid: z.string(),
  }),
  // Unidirectional glossary entry deletion
  z.object({
    term: z.object({
      language: z.string().min(2),
      value: z.string().min(1),
    }),
  })
])`,
  })

  // Test first union variant
  await codeEditors.writeValue({
    text: '{guid: "abc-123"}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Test second union variant
  await codeEditors.writeValue({
    text: '{term: {language: "en", value: "hello"}}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Test invalid value
  await codeEditors.writeValue({
    text: '{invalid: "value"}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()
})

test('supports multi-line z.union with leading indentation', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `    z.union([
  // Multidirectional glossary entry deletion
  z.object({
    guid: z.string(),
  }),
  // Unidirectional glossary entry deletion
  z.object({
    term: z.object({
      language: z.string().min(2),
      value: z.string().min(1),
    }),
  })
])`,
  })

  await codeEditors.writeValue({
    text: '{guid: "test-guid"}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
})

test('supports multi-line z.union with consistent indentation', async ({page, codeEditors}) => {
  await codeEditors.writeSchema({
    text: `    z.union([
    // Multidirectional glossary entry deletion
    z.object({
        guid: z.string(),
    }),
    // Unidirectional glossary entry deletion
    z.object({
        term: z.object({
        language: z.string().min(2),
        value: z.string().min(1),
        }),
    })
    ])`,
  })

  await codeEditors.writeValue({
    text: '{term: {language: "fr", value: "bonjour"}}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
})

test('uses the last standalone z.* expression when iterating on schema design', async ({
  page,
  codeEditors,
}) => {
  // First attempt - simple schema with just name
  await codeEditors.writeSchema({
    text: `z.object({ name: z.string() })`,
  })

  await codeEditors.writeValue({
    text: '{name: "John"}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Second attempt - added age field (append to existing schema)
  // The previous value should now be invalid because it's missing 'age'
  await codeEditors.writeSchema({
    text: `// First attempt - too simple
z.object({ name: z.string() })

// Second attempt - added age
z.object({ name: z.string(), age: z.number() })`,
  })

  // Previous value {name: "John"} should be invalid now (missing age)
  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()

  // Update value to match second attempt schema
  await codeEditors.writeValue({
    text: '{name: "John", age: 30}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Final version - with validation constraints (append to existing schema)
  // The previous value should now be invalid because age must be positive
  await codeEditors.writeSchema({
    text: `// First attempt - too simple
z.object({ name: z.string() })

// Second attempt - added age
z.object({ name: z.string(), age: z.number() })

// Final version - with validation
z.object({ name: z.string().min(1), age: z.number().positive() })`,
  })

  // Value {name: "John", age: 30} should still be valid
  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()

  // Test that validation constraints are enforced
  await codeEditors.writeValue({
    text: '{name: "", age: 30}',
  })

  // Should be invalid because name must have min 1 character
  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()

  await codeEditors.writeValue({
    text: '{name: "John", age: -5}',
  })

  // Should be invalid because age must be positive
  await expect(valuePanel(page).getByRole('button', {name: 'Invalid', exact: true})).toBeVisible()

  // Valid value for final schema
  await codeEditors.writeValue({
    text: '{name: "John", age: 25}',
  })

  await expect(valuePanel(page).getByRole('button', {name: 'Valid', exact: true})).toBeVisible()
})
