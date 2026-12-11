#!/usr/bin/env node

import './axios'
import { Command, program } from 'commander'
import dotenv from 'dotenv'
import 'dotenv/config'
import { ccCommand } from './commands/cc.command'
import { testCommand } from './commands/test.command'
import { logger, reloadLoggerLevels } from './logger'
import { configManager } from './modules/config-manager'
import { checkFfmpeg } from './modules/ffmpeg-checker'
import { mainManager } from './modules/main-manager'
import { SpaceDownloader } from './modules/space-downloader'
import { userManager } from './modules/user-manager'
import { checkVersion } from './modules/version-checker'
import { CommandUtil } from './utils/command.util'
import { PackageUtil } from './utils/package.util'
import { TimeUtil } from './utils/time.util'
import { TwitterUtil } from './utils/twitter.util'
import { UserUtil } from './utils/user.util'
import { Util } from './utils/util'

//#region load

function loadEnv(envPath?: string) {
  if (envPath) {
    dotenv.config({ path: envPath })
    reloadLoggerLevels()
  }

  const charLimit = 4
  const envKeys = [
    'TWITTER_AUTH_TOKEN',
    'TWITTER_CSRF_TOKEN',
  ]
  envKeys.forEach((key) => {
    let value = (process.env[key] || '').substring(0, charLimit)
    if (value) {
      value += '****'
    }
    logger.debug(`env.${key}=${value}`)
  })
}

function loadConfig(args: any) {
  configManager.load()
  configManager.update({
    skipDownload: args.skipDownload ?? configManager.config.skipDownload,
    skipDownloadAudio: args.skipDownloadAudio ?? configManager.config.skipDownloadAudio,
    skipDownloadCaption: args.skipDownloadCaption ?? configManager.config.skipDownloadCaption,
  })
}

//#endregion

//#region mode

function runPlaylistUrlMode(url: string) {
  logger.info('Starting in playlist URL mode', { url })
  new SpaceDownloader(url, TimeUtil.getDateTimeString()).download()
    .catch((error) => {
      logger.error(`Download failed: ${error.message}`)
      process.exitCode = 1
    })
}

function runSpaceIdMode(id: string) {
  logger.info('Starting in space id mode', { id })
  mainManager.addSpaceWatcher(id)
}

function runSpaceUrlMode(spaceUrl: string) {
  logger.info('Starting in space url mode', { spaceUrl })
  const spaceId = TwitterUtil.getSpaceId(spaceUrl)
  if (!spaceId) {
    logger.error(`Space URL invalid: ${spaceUrl}`)
    return
  }
  mainManager.addSpaceWatcher(spaceId)
}

async function runUserMode(user?: string) {
  const users = UserUtil.normalize([
    ...(user || '').split(','),
    ...(configManager.config.users || []),
  ])
  if (!users.length) {
    return
  }

  logger.info('Starting in user mode', {
    count: users.length,
    usernames: users.filter((v) => v.username).map((v) => v.username),
    userIds: users.filter((v) => !v.username).map((v) => v.id),
  })

  userManager.once('list_ready', () => {
    logger.warn('user_list_ready')
    mainManager.runUserListWatcher()
  })

  await userManager.add(users)
  logger.warn('user_list_init_completed')

  if (Util.getTwitterAuthorization() || Util.getTwitterAuthToken()) {
    mainManager.runUserListWatcher()
  } else {
    users.forEach((v) => {
      if (!v.username) {
        logger.warn(`Cannot watch user without username: [:${v.id}]`)
        return
      }
      mainManager.addUserWatcher(v.username)
    })
  }
}

//#endregion

//#region program

program
  .version(PackageUtil.getVersion())
  .description('CLI app to monitor & download Twitter Spaces.')
  .option('-d, --debug', 'Show debug logs')
  .option('--env <ENV_PATH>', 'Path to .env file, default to current working folder (See .env.example)')
  .option('--config <CONFIG_PATH>', 'Path to config file (See config.example.json)')
  .option('--user <USER>', 'Monitor & download live Spaces from users, separate by comma (,)')
  .option('--id <SPACE_ID>', 'Monitor & download live Space with its id')
  .option('--space-url <SPACE_URL>', 'Monitor & download live Space with its URL')
  .option('--force', 'Force download Space when using with --id')
  .option('--url <PLAYLIST_ID>', 'Download Space using playlist url')
  .option('--skip-download', 'Do not download anything')
  .option('--skip-download-audio', 'Do not download audio')
  .option('--skip-download-caption', 'Do not download caption')
  .option('--notification', 'Show notification about new live Space')
  .option('--force-open', 'Force open Space in browser')
  .addCommand(ccCommand)
  .addCommand(testCommand)

program.action(async (args, cmd: Command) => {
  logger.info(Array(80).fill('=').join(''))
  logger.warn(`Version: ${PackageUtil.getVersion()}`)

  CommandUtil.detectDebugOption(cmd)

  await checkVersion()

  const { debug, url, id, spaceUrl, user, ...otherArgs } = args
  logger.debug('Args', { debug, id, url, spaceUrl, user, ...otherArgs })

  loadEnv(args.env)
  loadConfig(args)

  if (!(configManager.skipDownload || configManager.skipDownloadAudio)) {
    await checkFfmpeg()
  }

  if (url && !id && !spaceUrl) {
    runPlaylistUrlMode(url)
    return
  }

  if (id) {
    runSpaceIdMode(id)
    return
  }

  if (spaceUrl) {
    runSpaceUrlMode(spaceUrl)
    return
  }

  await runUserMode(user)
})

program.parse()

//#endregion
