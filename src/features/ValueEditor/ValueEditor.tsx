import {
  ActionIcon,
  Badge,
  Box,
  Code,
  Flex,
  Loader,
  Popover,
  Stack,
  Text,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import {useDisclosure, useMediaQuery} from '@mantine/hooks'
import Editor from '@monaco-editor/react'
import type {editor} from 'monaco-editor'
import {memo, useId, useMemo, useState} from 'react'
import {flushSync} from 'react-dom'
import {FiAlertCircle, FiCheckCircle, FiEye, FiEyeOff, FiMinus, FiPlus} from 'react-icons/fi'
import {LuEraser} from 'react-icons/lu'
import {ResizableHandle, ResizablePanel, ResizablePanelGroup} from '../../ui/Resizable/resizable'
import * as zod from '../../zod'
import {CopyButton} from '../CopyButton'
import classes from './ValueEditor.module.css'

interface Props {
  schemaValidation?: zod.SchemaValidation
  value: string
  index: number
  onAdd: () => void
  onRemove?: (index: number) => void
  onChange: (index: number, value: string) => void
}

const editorOptions: editor.IStandaloneEditorConstructionOptions = {
  minimap: {enabled: false},
  scrollBeyondLastLine: false,
  showUnused: false,
  inlayHints: {enabled: 'off'},
  scrollbar: {
    useShadows: false,
    vertical: 'auto',
    verticalScrollbarSize: 10,
    horizontalScrollbarSize: 10,
    alwaysConsumeMouseWheel: false,
  },
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  automaticLayout: true,
  renderLineHighlight: 'none',
  hover: {enabled: 'off'},
  lightbulb: {
    // @ts-expect-error: lightbulb enabled type is wrong
    enabled: false,
  },
}

export const Validation = memo(function Validation({
  schemaValidation,
  value,
  index,
  onChange,
  onAdd,
  onRemove,
}: Props) {
  const [isPopoverOpen, {close, open}] = useDisclosure(false)
  const panelId = useId()

  const matches = useMediaQuery('(min-width: 1200px)')
  const [isResultManuallyOpen, setIsResultManuallyOpen] = useState<boolean | null>(null)
  const isResultOpen = isResultManuallyOpen ?? !!matches

  const validation = useMemo(() => {
    if (!schemaValidation) return undefined
    if (!schemaValidation.success || !schemaValidation.data) {
      return {success: false as const, error: 'Invalid schema'}
    }
    return zod.validateValue(schemaValidation.data, value)
  }, [schemaValidation, value])

  const parsedData =
    validation?.success &&
    JSON.stringify(validation.data, (_, v) => (typeof v === 'bigint' ? `${v.toString()}n` : v))

  const errors = validation && !validation.success ? validation.error : undefined

  const computedColorScheme = useComputedColorScheme('light', {
    getInitialValueInEffect: false,
  })

  return (
    <Box className={classes.valueContainer}>
      <Flex align="center" className={classes.valueTitle} gap="sm" justify="space-between">
        <Flex gap="sm" align="center">
          Value #{index + 1}
          {!schemaValidation && <Loader size={18} />}
          {validation?.success && (
            <Popover opened={isPopoverOpen}>
              <Popover.Target>
                <Badge
                  component="button"
                  variant="dot"
                  onMouseEnter={open}
                  onMouseLeave={close}
                  style={{cursor: 'default'}}
                >
                  Valid
                </Badge>
              </Popover.Target>
              <Popover.Dropdown>
                <Stack>
                  <Flex align="center" gap="xs">
                    <Flex c="green" align="center">
                      <FiCheckCircle />
                    </Flex>
                    <Text fw={500}>Success</Text>
                  </Flex>
                  <Stack gap="xs">
                    <Text>Parsed data:</Text>
                    <Code>{parsedData}</Code>
                  </Stack>
                </Stack>
              </Popover.Dropdown>
            </Popover>
          )}
          {validation && !validation.success && (
            <Popover opened={isPopoverOpen} withArrow>
              <Popover.Target>
                <Badge
                  component="button"
                  variant="dot"
                  color="red"
                  onMouseEnter={open}
                  onMouseLeave={close}
                  style={{cursor: 'default'}}
                >
                  Invalid
                </Badge>
              </Popover.Target>
              <Popover.Dropdown>
                <Stack>
                  <Flex align="center" gap="xs">
                    <Flex c="red" align="center">
                      <FiAlertCircle />
                    </Flex>
                    <Text fw={500}>Error</Text>
                  </Flex>
                  <Stack gap="xs">
                    <Text>Error list:</Text>
                    <Code block>{errors}</Code>
                  </Stack>
                </Stack>
              </Popover.Dropdown>
            </Popover>
          )}
        </Flex>
        <Flex gap="sm">
          <CopyButton value={value || ''} label="Copy value" />
          <Tooltip label="Clear value" withArrow>
            <ActionIcon
              variant="light"
              aria-label="Clear value"
              onClick={() => onChange(index, '')}
            >
              <LuEraser />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Add value" withArrow>
            <ActionIcon variant="light" aria-label="Add value" onClick={onAdd}>
              <FiPlus />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Remove value" withArrow>
            <ActionIcon
              variant="light"
              disabled={onRemove === undefined}
              aria-label="Remove value"
              onClick={() => onRemove?.(index)}
            >
              <FiMinus />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={isResultOpen ? 'Hide results' : 'Show results'} withArrow>
            <ActionIcon
              variant="light"
              aria-label={isResultOpen ? 'Hide results' : 'Show results'}
              onClick={() => {
                isResultOpen ? setIsResultManuallyOpen(false) : setIsResultManuallyOpen(true)
              }}
            >
              {!isResultOpen ? <FiEye /> : <FiEyeOff />}
            </ActionIcon>
          </Tooltip>
        </Flex>
      </Flex>
      <ResizablePanelGroup orientation="horizontal" className={classes.valueEditorContainer}>
        <ResizablePanel id={`${panelId}-input`} minSize="15%">
          <Editor
            theme={computedColorScheme === 'light' ? 'vs' : 'vs-dark'}
            onChange={(value) => {
              // Keep the controlled value in sync before Monaco accepts another keystroke.
              flushSync(() => onChange(index, value ?? ''))
            }}
            defaultLanguage="typescript"
            options={editorOptions}
            value={value}
          />
        </ResizablePanel>
        {isResultOpen && (
          <>
            <ResizableHandle withHandle aria-label={`Resize value ${index + 1} and output`} />
            <ResizablePanel id={`${panelId}-output`} defaultSize="50%" minSize="15%">
              <Box className={classes.valueResult} c={errors ? 'red' : 'neutral.8'}>
                {parsedData && JSON.stringify(JSON.parse(parsedData), null, 4)}
                {errors && errors}
              </Box>
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </Box>
  )
})
