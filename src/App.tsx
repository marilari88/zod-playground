import {ActionIcon, Box, Button, Flex, Tooltip, useComputedColorScheme} from '@mantine/core'
import {useMediaQuery} from '@mantine/hooks'
import {notifications} from '@mantine/notifications'
import Editor, {type Monaco, useMonaco} from '@monaco-editor/react'
import {Fragment, useCallback, useEffect, useMemo, useState} from 'react'
import {flushSync} from 'react-dom'
import {FiAlertCircle, FiLink} from 'react-icons/fi'
import {LuEraser, LuRefreshCw} from 'react-icons/lu'
import {useGroupRef} from 'react-resizable-panels'
import classes from './App.module.css'
import {DEFAULT_APP_DATA, EDITOR_OPTIONS} from './constants'
import {ColorSchemeToggle} from './features/ColorSchemeToggle'
import {CopyButton} from './features/CopyButton'
import {InferredType} from './features/InferredType/InferredType'
import {Validation} from './features/ValueEditor/ValueEditor'
import {VersionPicker} from './features/VersionPicker/VersionPicker'
import {usePersistAppData} from './hooks/usePersistAppData'
import {Header} from './ui/Header/Header'
import {ResizableHandle, ResizablePanel, ResizablePanelGroup} from './ui/Resizable/resizable'
import {
  type AppData,
  getAppDataFromLocalStorage,
  getAppDataFromSearchParams,
  getURLwithAppData,
  getURLwithoutAppData,
  persistAppData,
} from './utils/appData'
import {
  initMonaco,
  resetMonacoDeclarationTypes,
  setMonacoDeclarationTypes,
  setMonacoGlobalDeclarationTypes,
} from './utils/monaco'
import {getVersionDtsContents} from './versionMetadata'
import * as zod from './zod'

const defaultVersion = (await zod.getVersions('latest'))[0].version
await initMonaco()

const loadZodVersion = async ({
  version,
  isZodMini,
  monaco,
  isLoadActive,
}: {
  version: string
  isZodMini: boolean
  monaco: Monaco
  isLoadActive: () => boolean
}): Promise<boolean> => {
  try {
    const didApplyVersion = await zod.loadVersion({
      version,
      isZodMini,
      shouldApply: isLoadActive,
    })
    if (!didApplyVersion) return false

    const zodDtsFiles = await getVersionDtsContents({packageName: zod.PACKAGE_NAME, version})

    if (zodDtsFiles?.length && isLoadActive()) {
      resetMonacoDeclarationTypes(monaco)
      setMonacoDeclarationTypes({monaco, dtsFiles: zodDtsFiles, packageName: zod.PACKAGE_NAME})
      setMonacoGlobalDeclarationTypes({
        monaco,
        packageName: zod.PACKAGE_NAME,
        path: isZodMini ? '/mini' : undefined,
      })
      return true
    }
  } catch (error) {
    console.error('Failed to load type definitions:', error)
    // Consider adding user-facing error notification here
  }
  return false
}

const RESET_NOTIFICATION_ID = 'app-data-reset'

const getDefaultAppData = (): AppData => ({
  schema: DEFAULT_APP_DATA.schema,
  values: [...DEFAULT_APP_DATA.values],
  version: defaultVersion,
  isZodMini: DEFAULT_APP_DATA.isZodMini,
})

const initialAppData =
  getAppDataFromSearchParams(defaultVersion) ??
  getAppDataFromLocalStorage(defaultVersion) ??
  getDefaultAppData()

const isDefaultSchema = (schema: string, isZodMini: boolean) =>
  schema === (isZodMini ? DEFAULT_APP_DATA.zodMiniSchema : DEFAULT_APP_DATA.schema)

let nextValueId = 0
const createValuePanel = (value: string) => ({id: `value-panel-${nextValueId++}`, value})

const App = () => {
  const [loadedVersion, setLoadedVersion] = useState<{
    version: string
    isZodMini: boolean
    hasTypeDefinitions: boolean
  }>()
  const [schema, setSchema] = useState<string>(() => initialAppData.schema)
  const [valuePanels, setValuePanels] = useState(() => initialAppData.values.map(createValuePanel))
  const valueGroupRef = useGroupRef()
  const [version, setVersion] = useState(initialAppData.version)
  const [isZodMini, setIsZodMini] = useState(initialAppData.isZodMini)
  const activeVersion =
    loadedVersion?.version === version && loadedVersion.isZodMini === isZodMini
      ? loadedVersion
      : undefined
  const isLoading = !activeVersion

  const appData = useMemo(
    () => ({
      schema,
      values: valuePanels.map((panel) => panel.value).filter((value) => typeof value === 'string'),
      version,
      isZodMini,
    }),
    [schema, valuePanels, version, isZodMini],
  )

  usePersistAppData(appData)

  const applyAppData = (data: AppData) => {
    setSchema(data.schema)
    setValuePanels(data.values.map(createValuePanel))
    setVersion(data.version)
    setIsZodMini(data.isZodMini)
    persistAppData(data)
  }

  const addValue = useCallback(() => {
    const panel = createValuePanel('')
    setValuePanels((current) => [...current, panel])
  }, [])
  const removeValue = useCallback((index: number) => {
    setValuePanels((current) => current.filter((_, i) => i !== index))
  }, [])
  const updateValue = useCallback((index: number, value: string) => {
    setValuePanels((current) =>
      current.map((panel, i) => (i === index ? {...panel, value} : panel)),
    )
  }, [])

  const equalizeValueHeights = (upperId: string, lowerId: string) => {
    const group = valueGroupRef.current
    if (!group) return

    const layout = group.getLayout()
    if (!(upperId in layout) || !(lowerId in layout)) return

    const half = (layout[upperId] + layout[lowerId]) / 2
    group.setLayout({...layout, [upperId]: half, [lowerId]: half})
  }

  const isAppDataDefault =
    schema === DEFAULT_APP_DATA.schema &&
    appData.values.length === DEFAULT_APP_DATA.values.length &&
    appData.values.every((value, index) => value === DEFAULT_APP_DATA.values[index]) &&
    version === defaultVersion &&
    isZodMini === DEFAULT_APP_DATA.isZodMini

  const resetAppData = () => {
    const previousAppData: AppData = {...appData, values: [...appData.values]}
    const previousUrl = window.location.href
    const previousUrlHadAppData = new URL(previousUrl).searchParams.has('appdata')

    applyAppData(getDefaultAppData())
    window.history.replaceState(window.history.state, '', getURLwithoutAppData())

    notifications.show({
      id: RESET_NOTIFICATION_ID,
      message: (
        <Flex direction="column" align="flex-start" gap={6}>
          <Box>Schema, values, and Zod version were restored to defaults.</Box>
          <Button
            variant="light"
            size="compact-xs"
            ml="auto"
            onClick={() => {
              applyAppData(previousAppData)
              const undoUrl = previousUrlHadAppData
                ? getURLwithAppData(previousAppData, previousUrl)
                : previousUrl
              window.history.replaceState(window.history.state, '', undoUrl)
              notifications.hide(RESET_NOTIFICATION_ID)
            }}
          >
            Undo
          </Button>
        </Flex>
      ),
      icon: <LuRefreshCw />,
      autoClose: 8000,
    })
  }

  const monaco = useMonaco()
  const computedColorScheme = useComputedColorScheme('light')

  const isNarrowViewport = useMediaQuery('(max-width: 768px)', undefined, {
    getInitialValueInEffect: false,
  })

  const schemaValidation = useMemo(
    () => (activeVersion ? zod.validateSchema(schema) : undefined),
    [activeVersion, schema],
  )
  const schemaError =
    schemaValidation && !schemaValidation.success ? schemaValidation.error : undefined

  useEffect(() => {
    if (!monaco) return

    let cancelled = false
    const isLoadActive = () => !cancelled

    setLoadedVersion(undefined)
    loadZodVersion({version, isZodMini, monaco, isLoadActive}).then((hasTypeDefinitions) => {
      // Cancelled loads still resolve; ignore them so they cannot overwrite a newer load's state.
      if (isLoadActive()) {
        setLoadedVersion({version, isZodMini, hasTypeDefinitions})
      }
    })

    return () => {
      cancelled = true
    }
  }, [version, isZodMini, monaco])

  return (
    <Box className={classes.layout}>
      <Header>
        <Tooltip withArrow label="Create a link to share the current schema and values">
          <Button
            variant="light"
            onClick={() => {
              const urlWithAppData = getURLwithAppData(appData)
              navigator.clipboard.writeText(urlWithAppData)
              notifications.show({
                title: 'The link has been copied to the clipboard',
                message: 'Share it with your friends!',
                icon: <FiLink />,
              })
            }}
            color="primary"
            px={{base: 9, xs: 'md'}}
            aria-label="Share"
          >
            <Box mr="sm" visibleFrom="xs">
              Share
            </Box>
            <FiLink />
          </Button>
        </Tooltip>
        <ColorSchemeToggle />
        <Tooltip
          withArrow
          label={
            isAppDataDefault ? 'Schema and values already use defaults' : 'Reset schema and values'
          }
        >
          <span>
            <ActionIcon
              variant="light"
              aria-label="Reset schema and values"
              size="lg"
              disabled={isLoading || isAppDataDefault}
              onClick={resetAppData}
            >
              <LuRefreshCw />
            </ActionIcon>
          </span>
        </Tooltip>
      </Header>
      <main style={{maxWidth: '100vw'}}>
        <ResizablePanelGroup
          orientation={isNarrowViewport ? 'vertical' : 'horizontal'}
          className={classes.main}
        >
          <ResizablePanel className={classes.leftPanel} defaultSize="50%" minSize="28%">
            <Flex className={classes.sectionTitle} align="center" justify="space-between" gap="sm">
              <Flex gap="sm" align="center" flex={1}>
                Schema
                <VersionPicker
                  value={{isZodMini, version}}
                  onChange={(ver) => {
                    if (ver.version === version && ver.isZodMini === isZodMini) return

                    if (isDefaultSchema(schema, isZodMini)) {
                      setSchema(
                        ver.isZodMini ? DEFAULT_APP_DATA.zodMiniSchema : DEFAULT_APP_DATA.schema,
                      )
                    }

                    setVersion(ver.version)
                    setIsZodMini(ver.isZodMini)
                  }}
                  disabled={isLoading}
                />
                <Button
                  rel="noopener noreferrer"
                  target="_blank"
                  size="compact-xs"
                  variant="transparent"
                  color="primary"
                  component="a"
                  href="https://zod.dev/"
                >
                  Docs
                </Button>
              </Flex>
              <CopyButton value={schema} label="Copy schema" />
              <Tooltip label="Clear schema" withArrow>
                <ActionIcon variant="light" aria-label="Clear schema" onClick={() => setSchema('')}>
                  <LuEraser />
                </ActionIcon>
              </Tooltip>
              {schemaError && (
                <Tooltip label={schemaError}>
                  <Flex align="center">
                    <FiAlertCircle color="red" size="1.125rem" />
                  </Flex>
                </Tooltip>
              )}
            </Flex>

            <ResizablePanelGroup orientation="vertical" className={classes.schemaPanels}>
              <ResizablePanel minSize="80px">
                <Editor
                  onChange={(value) => {
                    // Commit before another keystroke so the controlled value cannot
                    // overwrite newer Monaco content and move the cursor to the end.
                    flushSync(() => setSchema(value ?? ''))
                  }}
                  defaultLanguage="typescript"
                  options={EDITOR_OPTIONS}
                  theme={computedColorScheme === 'light' ? 'vs' : 'vs-dark'}
                  value={schema}
                />
              </ResizablePanel>
              <ResizableHandle withHandle aria-label="Resize inferred type panel" />
              <InferredType
                defaultCollapsed={isNarrowViewport}
                schema={schema}
                isZodMini={isZodMini}
                isLoading={isLoading}
                hasTypeDefinitions={activeVersion?.hasTypeDefinitions ?? false}
              />
            </ResizablePanelGroup>
          </ResizablePanel>
          <ResizableHandle withHandle aria-label="Resize schema and values" />
          <ResizablePanel className={classes.rightPanel} defaultSize="50%" minSize="30%">
            <ResizablePanelGroup
              groupRef={valueGroupRef}
              orientation="vertical"
              style={{minHeight: valuePanels.length * 200}}
            >
              {valuePanels.map(({id, value}, index) => (
                <Fragment key={id}>
                  {index > 0 && (
                    <ResizableHandle
                      withHandle
                      disableDoubleClick
                      aria-label={`Resize values ${index} and ${index + 1}`}
                      onDoubleClick={() => equalizeValueHeights(valuePanels[index - 1].id, id)}
                    />
                  )}
                  <ResizablePanel
                    id={id}
                    minSize="80px"
                    role="region"
                    aria-label={`Value #${index + 1}`}
                  >
                    <Validation
                      schemaValidation={schemaValidation}
                      value={value}
                      index={index}
                      onAdd={addValue}
                      onRemove={valuePanels.length > 1 ? removeValue : undefined}
                      onChange={updateValue}
                    />
                  </ResizablePanel>
                </Fragment>
              ))}
            </ResizablePanelGroup>
          </ResizablePanel>
        </ResizablePanelGroup>
      </main>
    </Box>
  )
}

export default App
