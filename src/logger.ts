import { mkdirSync } from 'fs'
import path from 'path'
import winston, { format } from 'winston'
import DailyRotateFile from 'winston-daily-rotate-file'
import {
  LOGGER_DATE_PATTERN,
  LOGGER_DIR,
  LOGGER_ERROR_MAX_SIZE,
  LOGGER_LEVEL,
  LOGGER_MAX_SIZE,
  LOGGER_ZIP_ARCHIVE,
} from './constants/logger.constant'

const VALID_LOG_LEVELS = new Set([
  'error',
  'warn',
  'info',
  'http',
  'verbose',
  'debug',
  'silly',
])

const TRUTHY_VALUES = new Set(['true', '1', 'yes', 'on'])
const FALSY_VALUES = new Set(['false', '0', 'no', 'off'])
const UNLIMITED_VALUES = new Set(['0', 'none', 'unlimited', 'off', 'false'])

const SIZE_MULTIPLIERS: Record<string, number> = {
  k: 1024,
  m: 1024 * 1024,
  g: 1024 * 1024 * 1024,
}

interface RotateTransportOptions {
  level: string
  dirname: string
  filename: string
  datePattern: string
  maxSize?: string | number
  maxFiles?: string | number
  zippedArchive: boolean
  auditFile: string
}

interface JsonlLoggerOptions {
  enabled: boolean
  dirname: string
  filename: string
  maxSizeEnv: string | undefined
  maxFilesEnv: string | undefined
}

function parseLogLevel(value: string | undefined, fallback: string): string {
  const normalized = value?.trim().toLowerCase()
  if (normalized && VALID_LOG_LEVELS.has(normalized)) {
    return normalized
  }
  return fallback
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) {
    return fallback
  }
  if (TRUTHY_VALUES.has(normalized)) {
    return true
  }
  if (FALSY_VALUES.has(normalized)) {
    return false
  }
  return fallback
}

function normalizeSizeUnit(value: string | undefined): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/(kb|mb|gb)$/, (unit) => unit[0])
}

function parseOptionalMaxSize(
  value: string | undefined,
  fallback?: string | number,
): string | number | undefined {
  const normalized = normalizeSizeUnit(value)
  if (!normalized) {
    return fallback
  }
  if (UNLIMITED_VALUES.has(normalized)) {
    return undefined
  }
  if (/^\d+[kmg]$/.test(normalized) && Number(normalized.slice(0, -1)) > 0) {
    return normalized
  }
  if (/^\d+$/.test(normalized)) {
    const bytes = Number(normalized)
    if (bytes > 0) {
      return bytes
    }
  }
  return fallback
}

function parseOptionalSizeBytes(value: string | undefined): number | undefined {
  const normalized = normalizeSizeUnit(value)
  if (!normalized || UNLIMITED_VALUES.has(normalized)) {
    return undefined
  }
  const match = /^(\d+)([kmg])?$/.exec(normalized)
  if (!match) {
    return undefined
  }
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) {
    return undefined
  }
  const multiplier = match[2] ? SIZE_MULTIPLIERS[match[2]] : 1
  return amount * multiplier
}

function parseOptionalMaxFiles(value: string | undefined): string | number | undefined {
  const normalized = value?.trim().toLowerCase()
  if (!normalized || UNLIMITED_VALUES.has(normalized)) {
    return undefined
  }
  if (/^\d+d$/.test(normalized) && Number(normalized.slice(0, -1)) > 0) {
    return normalized
  }
  if (/^\d+$/.test(normalized)) {
    const count = Number(normalized)
    if (count > 0) {
      return count
    }
  }
  return undefined
}

function parseOptionalPositiveInt(value: string | undefined): number | undefined {
  const normalized = value?.trim().toLowerCase()
  if (!normalized || UNLIMITED_VALUES.has(normalized)) {
    return undefined
  }
  const parsed = Number(normalized)
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed
  }
  return undefined
}

let metaMaxLength: number | undefined = parseOptionalPositiveInt(process.env.LOG_META_MAX_LENGTH)
let debugConsoleForced = false

function safeJsonStringify(
  value: unknown,
  maxLength?: number,
  errorFallback = '[Unserializable metadata]',
): string {
  try {
    const seen = new WeakSet<object>()
    const serialized = JSON.stringify(value, (...args) => {
      const item = args[1]
      if (item instanceof Error) {
        return {
          name: item.name,
          message: item.message,
          ...(item.stack ? { stack: item.stack } : {}),
        }
      }
      if (typeof item === 'bigint') {
        return item.toString()
      }
      if (typeof item === 'object' && item !== null) {
        if (seen.has(item)) {
          return '[Circular]'
        }
        seen.add(item)
      }
      return item
    })
    if (!serialized) {
      return ''
    }
    if (maxLength && serialized.length > maxLength) {
      const truncated = serialized.length - maxLength
      return `${serialized.slice(0, maxLength)}...[truncated ${truncated} chars]`
    }
    return serialized
  } catch {
    return errorFallback
  }
}

function serializeMetadata(metadata: unknown): string {
  if (!metadata || (typeof metadata === 'object' && !Object.keys(metadata as Record<string, unknown>).length)) {
    return ''
  }
  return safeJsonStringify(metadata, metaMaxLength)
}

function getPrintFormat() {
  return format.printf((info) => {
    const meta = serializeMetadata(info.metadata)
    const messageText = info.message !== undefined && info.message !== null ? String(info.message) : ''
    const stackText = typeof info.stack === 'string' ? info.stack : ''
    let headline = messageText
    if (stackText) {
      headline = stackText.includes(messageText)
        ? stackText
        : `${messageText} ${stackText}`.trim()
    }
    return [
      info.timestamp,
      [
        `[${info.level}]`,
        info.label,
        headline,
      ].filter((v) => v).join(' '),
      meta,
    ].filter((v) => v).join(' | ')
  })
}

function getConsoleLevel(): string {
  return parseLogLevel(process.env.LOG_CONSOLE_LEVEL || process.env.LOG_LEVEL, LOGGER_LEVEL)
}

function getFileLevel(): string {
  return parseLogLevel(process.env.LOG_FILE_LEVEL || process.env.LOG_LEVEL, LOGGER_LEVEL)
}

function attachStreamErrorHandler(emitter: NodeJS.EventEmitter, stream?: NodeJS.EventEmitter | null) {
  const onError = (error: Error) => {
    process.stderr.write(`[Logger] File transport error: ${error.message}\n`)
  }
  emitter.on('error', onError)
  if (stream) {
    stream.on('error', onError)
  }
}

function createRotateTransport(options: RotateTransportOptions): DailyRotateFile {
  const transport = new DailyRotateFile({
    level: options.level,
    format: format.combine(getPrintFormat()),
    datePattern: options.datePattern,
    dirname: options.dirname,
    filename: options.filename,
    ...(options.maxSize !== undefined ? { maxSize: options.maxSize } : {}),
    ...(options.maxFiles !== undefined ? { maxFiles: options.maxFiles } : {}),
    zippedArchive: options.zippedArchive,
    auditFile: options.auditFile,
  })
  attachStreamErrorHandler(transport, transport.logStream)
  return transport
}

function createJsonlLogger(options: JsonlLoggerOptions): winston.Logger {
  const transportsList: winston.transport[] = []
  if (options.enabled) {
    try {
      const maxsize = parseOptionalSizeBytes(options.maxSizeEnv)
      const maxFiles = maxsize !== undefined ? parseOptionalPositiveInt(options.maxFilesEnv) : undefined
      const transport = new winston.transports.File({
        dirname: options.dirname,
        filename: options.filename,
        ...(maxsize !== undefined ? { maxsize } : {}),
        // winston's tailable mode stalls rotation when maxFiles is unset
        ...(maxFiles !== undefined ? { maxFiles, tailable: true } : {}),
      })
      attachStreamErrorHandler(transport)
      transportsList.push(transport)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      process.stderr.write(`[Logger] Failed to initialize ${options.filename}: ${message}\n`)
    }
  }

  return winston.createLogger({
    silent: transportsList.length === 0,
    format: format.printf((info) => (
      typeof info.message === 'string'
        ? info.message
        : safeJsonStringify(info.message, undefined, '{"error":"Unserializable payload"}') || 'null'
    )),
    transports: transportsList,
  })
}

const consoleTransport = new winston.transports.Console({
  level: getConsoleLevel(),
  format: format.combine(
    format.colorize(),
    getPrintFormat(),
  ),
})

const transports: winston.transport[] = [consoleTransport]
let appFileTransport: DailyRotateFile | null = null

const logFileEnabled = parseBoolean(process.env.LOG_FILE_ENABLED, true)
const logDir = process.env.LOG_DIR?.trim() || LOGGER_DIR
let fileDirReady = false

if (logFileEnabled) {
  try {
    mkdirSync(logDir, { recursive: true })
    fileDirReady = true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`[Logger] Failed to initialize file transports: ${message}\n`)
  }
}

if (fileDirReady) {
  const envName = process.env.NODE_ENV || 'dev'
  const datePattern = process.env.LOG_DATE_PATTERN?.trim() || LOGGER_DATE_PATTERN
  const zippedArchive = parseBoolean(process.env.LOG_ZIP_ARCHIVE, LOGGER_ZIP_ARCHIVE)

  try {
    appFileTransport = createRotateTransport({
      level: getFileLevel(),
      dirname: logDir,
      filename: `${envName}.%DATE%.log`,
      datePattern,
      maxSize: parseOptionalMaxSize(process.env.LOG_MAX_SIZE, LOGGER_MAX_SIZE),
      maxFiles: parseOptionalMaxFiles(process.env.LOG_MAX_FILES),
      zippedArchive,
      auditFile: path.join(logDir, `.${envName}-audit.json`),
    })

    const errorFileTransport = createRotateTransport({
      level: 'error',
      dirname: logDir,
      filename: `${envName}.%DATE%_error.log`,
      datePattern,
      maxSize: parseOptionalMaxSize(process.env.LOG_ERROR_MAX_SIZE, LOGGER_ERROR_MAX_SIZE),
      maxFiles: parseOptionalMaxFiles(process.env.LOG_ERROR_MAX_FILES),
      zippedArchive,
      auditFile: path.join(logDir, `.${envName}_error-audit.json`),
    })

    transports.push(appFileTransport, errorFileTransport)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`[Logger] Failed to initialize rotating file transports: ${message}\n`)
    appFileTransport = null
  }
}

const logger = winston.createLogger({
  format: format.combine(
    format.errors({ stack: true }),
    format.timestamp(),
    format.metadata({ fillExcept: ['timestamp', 'level', 'message', 'stack'] }),
    format((info) => Object.assign(info, { level: info.level.toUpperCase() }))(),
    format((info) => {
      const metadata = info.metadata as Record<string, unknown>
      if (metadata?.label) {
        Object.assign(info, { label: metadata.label })
        delete metadata.label
      }
      return info
    })(),
  ),
  transports,
})

const spaceLogger = createJsonlLogger({
  enabled: fileDirReady,
  dirname: logDir,
  filename: 'spaces.jsonl',
  maxSizeEnv: process.env.LOG_SPACE_MAX_SIZE,
  maxFilesEnv: process.env.LOG_SPACE_MAX_FILES,
})

const spaceRawLogger = createJsonlLogger({
  enabled: fileDirReady && parseBoolean(process.env.LOG_SPACE_RAW_ENABLED, true),
  dirname: logDir,
  filename: 'spaces.raw.jsonl',
  maxSizeEnv: process.env.LOG_SPACE_RAW_MAX_SIZE,
  maxFilesEnv: process.env.LOG_SPACE_RAW_MAX_FILES,
})

function toggleDebugConsole() {
  debugConsoleForced = true
  consoleTransport.level = 'debug'
}

function reloadLoggerLevels() {
  metaMaxLength = parseOptionalPositiveInt(process.env.LOG_META_MAX_LENGTH)
  if (!debugConsoleForced) {
    consoleTransport.level = getConsoleLevel()
  }
  if (appFileTransport) {
    appFileTransport.level = getFileLevel()
  }
}

export {
  logger,
  spaceLogger,
  spaceRawLogger,
  toggleDebugConsole,
  reloadLoggerLevels,
}
