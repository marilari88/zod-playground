import {loader, type Monaco} from '@monaco-editor/react'
// The editor entry point exposes the core API without registering features or languages.
// Register editor features, JS/TS highlighting, and TypeScript services explicitly
// to avoid bundling every language from the root monaco-editor entry point.
import * as monaco from 'monaco-editor/editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/javascript/register'
import 'monaco-editor/languages/definitions/typescript/register'
import * as typescript from 'monaco-editor/languages/features/typescript/register'
import TypeScriptWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker'

// Vite builds and serves these workers alongside the installed Monaco runtime.
self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === 'typescript' || label === 'javascript') {
      return new TypeScriptWorker()
    }
    return new EditorWorker()
  },
}

// Expose TypeScript services through the Monaco instance returned by the React loader.
loader.config({monaco: {...monaco, typescript}})

export async function initMonaco() {
  const monaco = await loader.init()
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
  })
  monaco.typescript.typescriptDefaults.setCompilerOptions({
    strict: true,
    target: monaco.typescript.ScriptTarget.ES2020,
    module: monaco.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
  })
}

export function setMonacoDeclarationTypes({
  monaco,
  dtsFiles,
  packageName,
}: {
  monaco: Monaco
  dtsFiles: Array<{path: string; text: string}>
  packageName: string
}) {
  for (const {path, text} of dtsFiles) {
    const uri = `file:///node_modules/${packageName}/${path}`
    monaco.typescript.typescriptDefaults.addExtraLib(text, uri)
  }
}

export function setMonacoGlobalDeclarationTypes({
  monaco,
  packageName,
  path = '',
}: {
  monaco: Monaco
  packageName: string
  path?: string
}) {
  // A namespace alias exposes both schema builders and types such as z.infer.
  const ambient = `
  import * as Zod from "${packageName}${path}";
  declare global {
    export import z = Zod;
  }
  `
  monaco.typescript.typescriptDefaults.addExtraLib(
    ambient,
    `file:///global/${packageName}-global.d.ts`,
  )
}

export function resetMonacoDeclarationTypes(monaco: Monaco) {
  monaco.typescript.typescriptDefaults.setExtraLibs([])
}
