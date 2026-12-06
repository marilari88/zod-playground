import type {editor} from 'monaco-editor'
import * as zod from './zod'

export const EDITOR_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  minimap: {
    enabled: false,
  },
  scrollBeyondLastLine: false,
  scrollbar: {
    useShadows: false,
  },
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  automaticLayout: true,
  formatOnType: true,
  formatOnPaste: true,
  renderLineHighlight: 'none',
}

const schema = `// z.config(z.locales.it()) // Uncomment for Italian errors

const place = z.object({
  city: z.string(),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
})

const journey = z.object({
  from: place,
  to: place,
  departsAt: z.date(),
  mode: z.enum(["train", "bus", "car"]).default("train"),
})

return journey`

const zodMiniSchema = `// z.config(z.locales.it()) // Uncomment for Italian errors

const place = z.object({
  city: z.string(),
  countryCode: z.string().check(z.regex(/^[A-Z]{2}$/)),
})

const journey = z.object({
  from: place,
  to: place,
  departsAt: z.date(),
  mode: z._default(z.enum(["train", "bus", "car"]), "train"),
})

return journey`

const values = [
  `{
  from: { city: "Rome", countryCode: "IT" },
  to: { city: "Milan", countryCode: "IT" },
  departsAt: new Date("2030-05-01T09:00:00Z"),
}`,
]

const version = (await zod.getVersions('latest'))[0].version

export const DEFAULT_APP_DATA = {
  schema,
  zodMiniSchema,
  values,
  version,
  isZodMini: false,
}

export const STORAGE_KEY = 'zod-playground'
