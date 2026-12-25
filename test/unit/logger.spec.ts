import fs from 'fs'
import os from 'os'
import path from 'path'
import type winston from 'winston'

interface LoggerModule {
  logger: winston.Logger
  spaceLogger: winston.Logger
  spaceRawLogger: winston.Logger
  toggleDebugConsole: () => void
  reloadLoggerLevels: () => void
}

const LOG_ENV_KEYS = [
  'NODE_ENV',
  'LOG_DIR',
  'LOG_LEVEL',
  'LOG_CONSOLE_LEVEL',
  'LOG_FILE_LEVEL',
  'LOG_FILE_ENABLED',
  'LOG_DATE_PATTERN',
  'LOG_MAX_SIZE',
  'LOG_MAX_FILES',
  'LOG_ERROR_MAX_SIZE',
  'LOG_ERROR_MAX_FILES',
  'LOG_ZIP_ARCHIVE',
  'LOG_META_MAX_LENGTH',
  'LOG_SPACE_MAX_SIZE',
  'LOG_SPACE_MAX_FILES',
  'LOG_SPACE_RAW_ENABLED',
  'LOG_SPACE_RAW_MAX_SIZE',
  'LOG_SPACE_RAW_MAX_FILES',
]

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function closeSingleLogger(instance: winston.Logger): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    const done = () => {
      if (!settled) {
        settled = true
        resolve()
      }
    }
    const timer = setTimeout(done, 1500)
    instance.once('finish', () => {
      clearTimeout(timer)
      done()
    })
    instance.close()
  })
}

describe('bounded logger', () => {
  const originalEnv = { ...process.env }
  const tempDirs: string[] = []
  const openedModules: LoggerModule[] = []

  function createTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'twspace-logger-'))
    tempDirs.push(dir)
    return dir
  }

  function loadLoggerModule(envOverrides: Record<string, string | undefined>): LoggerModule {
    LOG_ENV_KEYS.forEach((key) => {
      delete process.env[key]
    })
    Object.entries(envOverrides).forEach(([key, value]) => {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    })

    let loaded!: LoggerModule
    jest.isolateModules(() => {
      loaded = require('../../src/logger')
    })
    openedModules.push(loaded)
    return loaded
  }

  async function flushAndClose(mod: LoggerModule): Promise<void> {
    await waitMs(100)
    await Promise.all([
      closeSingleLogger(mod.logger),
      closeSingleLogger(mod.spaceLogger),
      closeSingleLogger(mod.spaceRawLogger),
    ])
    await waitMs(50)
  }

  function silenceConsoleTransport(mod: LoggerModule): void {
    mod.logger.transports.forEach((transport) => {
      if (transport.constructor?.name === 'Console') {
        transport.silent = true
      }
    })
  }

  afterEach(async () => {
    while (openedModules.length) {
      const mod = openedModules.pop()!
      await Promise.all([
        closeSingleLogger(mod.logger),
        closeSingleLogger(mod.spaceLogger),
        closeSingleLogger(mod.spaceRawLogger),
      ])
    }
    process.env = { ...originalEnv }
    while (tempDirs.length) {
      const dir = tempDirs.pop()!
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('writes bounded production daily logs without *_all.log and preserves label format', async () => {
    const logDir = createTempDir()
    const mod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir,
    })
    silenceConsoleTransport(mod)

    // Default: no size rotation, so gzip happens only on day change
    const rotateTransports = mod.logger.transports.filter((t) => t.constructor?.name === 'DailyRotateFile') as any[]
    expect(rotateTransports).toHaveLength(2)
    rotateTransports.forEach((t) => {
      expect(t.options.maxSize).toBeUndefined()
      expect(t.options.zippedArchive).toBe(true)
    })

    mod.logger.debug('debug-hidden', { secret: true })
    mod.logger.verbose('verbose-kept')
    mod.logger.child({ label: '[Test@1]' }).info('hello-child', { count: 2 })
    mod.logger.error('err-kept', { code: 500 })

    await flushAndClose(mod)

    const files = fs.readdirSync(logDir)
    expect(files.some((name) => name.includes('_all.log'))).toBe(false)

    const mainLog = files.find((name) => /^production\.\d+\.log$/.test(name))!
    const errLog = files.find((name) => /^production\.\d+_error\.log$/.test(name))!
    expect(mainLog).toBeDefined()
    expect(errLog).toBeDefined()

    const mainContent = fs.readFileSync(path.join(logDir, mainLog), 'utf8')
    const errContent = fs.readFileSync(path.join(logDir, errLog), 'utf8')

    expect(mainContent).not.toContain('debug-hidden')
    expect(mainContent).toContain('[VERBOSE] verbose-kept')
    expect(mainContent).toContain('[INFO] [Test@1] hello-child | {"count":2}')
    expect(mainContent).not.toContain('"label"')
    expect(mainContent).toContain('[ERROR] err-kept | {"code":500}')

    expect(errContent).toContain('[ERROR] err-kept | {"code":500}')
    expect(errContent).not.toContain('verbose-kept')
    expect(errContent).not.toContain('hello-child')
  })

  it('keeps rotated daily logs without deleting by default, and enforces maxFiles when explicitly set', async () => {
    const unlimitedDir = createTempDir()
    const unlimitedMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: unlimitedDir,
      LOG_MAX_SIZE: '1k',
      LOG_ZIP_ARCHIVE: 'true',
    })
    silenceConsoleTransport(unlimitedMod)

    const padding = 'x'.repeat(240)
    for (let batch = 0; batch < 10; batch += 1) {
      for (let item = 0; item < 4; item += 1) {
        unlimitedMod.logger.info(`unbounded-${batch}-${item} ${padding}`)
      }
      await waitMs(40)
    }

    await waitMs(250)
    await flushAndClose(unlimitedMod)

    const unlimitedAppFiles = fs.readdirSync(unlimitedDir)
      .filter((name) => /^production\.\d+\.log(\.\d+)?(\.gz)?$/.test(name))
    const unlimitedGzFiles = unlimitedAppFiles.filter((name) => name.endsWith('.gz'))
    expect(unlimitedAppFiles.length).toBeGreaterThan(3)
    expect(unlimitedGzFiles.length).toBeGreaterThanOrEqual(3)

    const logDir = createTempDir()
    const mod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir,
      LOG_MAX_SIZE: '1k',
      LOG_MAX_FILES: '3',
      LOG_ZIP_ARCHIVE: 'true',
    })
    silenceConsoleTransport(mod)

    for (let batch = 0; batch < 10; batch += 1) {
      for (let item = 0; item < 4; item += 1) {
        mod.logger.info(`batch-${batch}-${item} ${padding}`)
      }
      await waitMs(40)
    }

    await waitMs(250)
    await flushAndClose(mod)

    const files = fs.readdirSync(logDir)
    expect(files).toContain('.production-audit.json')
    const appFiles = files.filter((name) => /^production\.\d+\.log(\.\d+)?(\.gz)?$/.test(name))
    const gzFiles = appFiles.filter((name) => name.endsWith('.gz'))

    expect(appFiles.length).toBeGreaterThan(1)
    expect(appFiles.length).toBeLessThanOrEqual(3)
    expect(gzFiles.length).toBeGreaterThanOrEqual(1)

    // Verify numeric byte string parsing and invalid env fallback (no deletion/truncation on invalid opt-in values)
    const byteDir = createTempDir()
    const byteMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: byteDir,
      LOG_MAX_SIZE: '1024',
      LOG_MAX_FILES: 'invalid-count',
      LOG_META_MAX_LENGTH: 'not-a-number',
      LOG_ZIP_ARCHIVE: 'false',
    })
    silenceConsoleTransport(byteMod)

    for (let i = 0; i < 12; i += 1) {
      byteMod.logger.info(`byte-rot-${i} ${padding}`)
      await waitMs(20)
    }
    await flushAndClose(byteMod)

    const byteAppFiles = fs.readdirSync(byteDir).filter((name) => /^production\.\d+\.log(\.\d+)?$/.test(name))
    expect(byteAppFiles.length).toBeGreaterThan(1)
  })

  it('keeps spaces.jsonl and spaces.raw.jsonl unbounded by default, supports opt-in rotation, and supports disabling raw logs', async () => {
    const defaultDir = createTempDir()
    const defaultMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: defaultDir,
    })
    silenceConsoleTransport(defaultMod)

    for (let i = 0; i < 20; i += 1) {
      defaultMod.spaceLogger.info({ id: `default-space-${i}`, title: 'a'.repeat(180) })
      defaultMod.spaceRawLogger.info({ type: 'AudioSpaceById', seq: i, data: 'b'.repeat(220) })
    }
    await flushAndClose(defaultMod)

    const defaultFiles = fs.readdirSync(defaultDir)
    expect(defaultFiles.filter((name) => /^spaces\d*\.jsonl$/.test(name))).toEqual(['spaces.jsonl'])
    expect(defaultFiles.filter((name) => /^spaces\.raw\d*\.jsonl$/.test(name))).toEqual(['spaces.raw.jsonl'])
    expect(fs.readFileSync(path.join(defaultDir, 'spaces.jsonl'), 'utf8').trim().split('\n')).toHaveLength(20)
    expect(fs.readFileSync(path.join(defaultDir, 'spaces.raw.jsonl'), 'utf8').trim().split('\n')).toHaveLength(20)

    // Size-only opt-in rotates without deleting or stalling
    const sizeOnlyDir = createTempDir()
    const sizeOnlyMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: sizeOnlyDir,
      LOG_SPACE_MAX_SIZE: '500',
    })
    silenceConsoleTransport(sizeOnlyMod)

    for (let i = 0; i < 12; i += 1) {
      sizeOnlyMod.spaceLogger.info({ id: `size-only-${i}`, title: 'a'.repeat(180) })
      await waitMs(25)
    }
    await waitMs(150)
    await flushAndClose(sizeOnlyMod)

    const sizeOnlyFiles = fs.readdirSync(sizeOnlyDir).filter((name) => /^spaces\d*\.jsonl$/.test(name))
    expect(sizeOnlyFiles.length).toBeGreaterThan(1)
    const totalSizeOnlyLines = sizeOnlyFiles.reduce((sum, file) => (
      sum + fs.readFileSync(path.join(sizeOnlyDir, file), 'utf8').trim().split('\n').filter(Boolean).length
    ), 0)
    expect(totalSizeOnlyLines).toBe(12)

    const logDir = createTempDir()
    const mod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir,
      LOG_SPACE_MAX_SIZE: '500',
      LOG_SPACE_MAX_FILES: '3',
      LOG_SPACE_RAW_MAX_SIZE: '500',
      LOG_SPACE_RAW_MAX_FILES: '2',
    })
    silenceConsoleTransport(mod)

    for (let i = 0; i < 20; i += 1) {
      mod.spaceLogger.info({ id: `space-${i}`, title: 'a'.repeat(180) })
      mod.spaceRawLogger.info({ type: 'AudioSpaceById', seq: i, data: 'b'.repeat(220) })
      await waitMs(25)
    }

    await waitMs(150)
    await flushAndClose(mod)

    const files = fs.readdirSync(logDir)
    const spaceFiles = files.filter((name) => /^spaces\d*\.jsonl$/.test(name))
    const rawFiles = files.filter((name) => /^spaces\.raw\d*\.jsonl$/.test(name))

    expect(spaceFiles.length).toBeGreaterThan(1)
    expect(spaceFiles.length).toBeLessThanOrEqual(3)
    expect(rawFiles.length).toBeGreaterThan(1)
    expect(rawFiles.length).toBeLessThanOrEqual(2)

    const activeSpaceLines = fs.readFileSync(path.join(logDir, 'spaces.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
    expect(activeSpaceLines.length).toBeGreaterThan(0)
    activeSpaceLines.forEach((line) => {
      expect(() => JSON.parse(line)).not.toThrow()
    })

    // Verify LOG_SPACE_RAW_ENABLED=false suppresses spaces.raw.jsonl
    const noRawDir = createTempDir()
    const noRawMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: noRawDir,
      LOG_SPACE_RAW_ENABLED: 'false',
    })
    silenceConsoleTransport(noRawMod)

    noRawMod.spaceLogger.info({ id: 'only-space' })
    noRawMod.spaceRawLogger.info({ type: 'disabled' })
    await flushAndClose(noRawMod)

    expect(noRawMod.spaceRawLogger.silent).toBe(true)
    const noRawFiles = fs.readdirSync(noRawDir)
    expect(noRawFiles).toContain('spaces.jsonl')
    expect(noRawFiles.some((name) => name.startsWith('spaces.raw'))).toBe(false)
  })

  it('safely serializes circular refs, BigInt, Error stacks, keeps full metadata by default, and truncates only when LOG_META_MAX_LENGTH is set', async () => {
    const fullDir = createTempDir()
    const fullMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: fullDir,
    })
    silenceConsoleTransport(fullMod)

    const fullBlob = 'z'.repeat(4096)
    fullMod.logger.info('full-meta-check', { blob: fullBlob })
    await flushAndClose(fullMod)

    const fullMainLog = fs.readdirSync(fullDir).find((name) => /^production\.\d+\.log$/.test(name))!
    const fullContent = fs.readFileSync(path.join(fullDir, fullMainLog), 'utf8').trim()
    expect(fullContent).not.toContain('...[truncated ')
    const fullMetaJson = fullContent.split(' | ').slice(2).join(' | ')
    expect(JSON.parse(fullMetaJson)).toEqual({ blob: fullBlob })

    const logDir = createTempDir()
    const mod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir,
      LOG_META_MAX_LENGTH: '256',
    })
    silenceConsoleTransport(mod)

    const circular: Record<string, unknown> = { name: 'loop' }
    circular.self = circular

    const err = new Error('boom-once')

    mod.logger.info('circular-check', { circular, big: BigInt('9007199254740993123') })
    mod.logger.error(err)
    mod.logger.info('oversized-check', { blob: 'z'.repeat(8192) })

    await flushAndClose(mod)

    const mainLog = fs.readdirSync(logDir).find((name) => /^production\.\d+\.log$/.test(name))!
    const content = fs.readFileSync(path.join(logDir, mainLog), 'utf8')

    expect(content).toContain('"[Circular]"')
    expect(content).toContain('"9007199254740993123"')
    expect(content).toContain('Error: boom-once')

    const lines = content.trim().split('\n')
    const boomFirstLine = lines.find((line) => line.includes('Error: boom-once'))!
    expect(boomFirstLine.match(/boom-once/g)).toHaveLength(1)

    const oversizedLine = lines.find((line) => line.includes('oversized-check'))!
    expect(oversizedLine).toContain('...[truncated ')
    expect(oversizedLine.length).toBeLessThan(400)
  })

  it('disables file output with LOG_FILE_ENABLED=false, and crashes when a log file cannot be written', async () => {
    const emptyDir = createTempDir()
    const disabledMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: emptyDir,
      LOG_FILE_ENABLED: 'false',
    })
    silenceConsoleTransport(disabledMod)

    disabledMod.logger.info('stdout-only')
    disabledMod.spaceLogger.info({ id: 'skip' })
    disabledMod.spaceRawLogger.info({ id: 'skip-raw' })
    await flushAndClose(disabledMod)

    expect(fs.readdirSync(emptyDir)).toEqual([])
    expect(disabledMod.spaceLogger.silent).toBe(true)
    expect(disabledMod.spaceRawLogger.silent).toBe(true)

    const blockingDir = createTempDir()
    const regularFileAsDir = path.join(blockingDir, 'not-a-directory')
    fs.writeFileSync(regularFileAsDir, 'occupied')

    // Crash at start if the log dir cannot be created
    expect(() => loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: regularFileAsDir,
    })).toThrow()

    // Crash if a log file cannot be written at runtime
    const crashMod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: createTempDir(),
    })
    silenceConsoleTransport(crashMod)
    const stderrSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
    try {
      const rotateTransport = crashMod.logger.transports.find((t) => t.constructor?.name === 'DailyRotateFile') as any
      const spaceTransport = crashMod.spaceLogger.transports[0] as any

      // winston's File transport ignores errors of its file stream, so the logger hooks that stream too
      crashMod.spaceLogger.info({ id: 'open-file' })
      await waitMs(300)
      expect(spaceTransport._dest).toBeDefined()
      expect(() => spaceTransport._dest.emit('error', new Error('disk full space stream'))).toThrow('disk full space stream')

      expect(() => rotateTransport.logStream.emit('error', new Error('disk full main'))).toThrow('disk full main')
      expect(() => spaceTransport.emit('error', new Error('disk full space'))).toThrow('disk full space')
      expect(stderrSpy).toHaveBeenCalledWith(expect.stringContaining('[Logger] File transport error: disk full main'))
    } finally {
      stderrSpy.mockRestore()
    }
  })

  it('reloads levels and metadata limits while preserving forced --debug console level', async () => {
    const logDir = createTempDir()
    const mod = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir,
      LOG_LEVEL: 'info',
      LOG_META_MAX_LENGTH: '512',
    })
    silenceConsoleTransport(mod)

    mod.toggleDebugConsole()
    const consoleTransport = mod.logger.transports.find((t) => t.constructor?.name === 'Console')!
    expect(consoleTransport.level).toBe('debug')

    process.env.LOG_LEVEL = 'debug'
    process.env.LOG_CONSOLE_LEVEL = 'error'
    process.env.LOG_META_MAX_LENGTH = '64'
    mod.reloadLoggerLevels()

    // --debug flag remains preserved on console while file level and meta limit reload
    expect(consoleTransport.level).toBe('debug')

    mod.logger.debug('reloaded-debug', { payload: 'a'.repeat(300) })
    await flushAndClose(mod)

    const mainLog = fs.readdirSync(logDir).find((name) => /^production\.\d+\.log$/.test(name))!
    const content = fs.readFileSync(path.join(logDir, mainLog), 'utf8')
    expect(content).toContain('[DEBUG] reloaded-debug')
    expect(content).toContain('...[truncated ')

    // Without toggleDebugConsole, reloadLoggerLevels updates both console and file transports
    const logDir2 = createTempDir()
    const mod2 = loadLoggerModule({
      NODE_ENV: 'production',
      LOG_DIR: logDir2,
      LOG_LEVEL: 'info',
    })
    silenceConsoleTransport(mod2)

    const consoleTransport2 = mod2.logger.transports.find((t) => t.constructor?.name === 'Console')!
    expect(consoleTransport2.level).toBe('info')

    // LOG_LEVEL sets the console and the main file
    const fileTransport2 = mod2.logger.transports.find((t) => t.constructor?.name === 'DailyRotateFile' && t.level !== 'error')!
    expect(fileTransport2.level).toBe('info')

    process.env.LOG_CONSOLE_LEVEL = 'warn'
    process.env.LOG_FILE_LEVEL = 'debug'
    mod2.reloadLoggerLevels()

    expect(consoleTransport2.level).toBe('warn')
    mod2.logger.debug('file-debug-only')
    await flushAndClose(mod2)

    const mainLog2 = fs.readdirSync(logDir2).find((name) => /^production\.\d+\.log$/.test(name))!
    expect(fs.readFileSync(path.join(logDir2, mainLog2), 'utf8')).toContain('[DEBUG] file-debug-only')
  })
})
