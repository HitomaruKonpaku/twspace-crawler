# Changelog

## 1.21.0

- Stop every HTTP request after 30 seconds, so a hung request no longer
  blocks the queue (#108)
- Logging (#109):
  - Remove `*_all.log`; set `LOG_FILE_LEVEL=debug` or `silly` to get the
    same entries in the main log
  - `LOG_LEVEL` now sets the console and the main log file; add
    `LOG_CONSOLE_LEVEL` and `LOG_FILE_LEVEL` to override one of them
  - Gzip the previous day's log files (`LOG_ZIP_ARCHIVE=false` to disable)
  - Add optional size rotation, retention and metadata limits
    (`LOG_*_MAX_SIZE`, `LOG_*_MAX_FILES`, `LOG_META_MAX_LENGTH`); all are
    off by default, so no log is deleted
  - Add `LOG_FILE_ENABLED=false` for console-only logging and
    `LOG_SPACE_RAW_ENABLED=false` to skip `spaces.raw.jsonl`
  - Stop the app if a log file cannot be written
- Docker (#110):
  - Make the image smaller (no `npm`); `bash` is still included
  - Build the arm64 image faster
- Publish the Docker image and the npm package from one release workflow,
  only for version tags on the `release` branch, and only if the tests pass

## 1.20.1

- Fix the final playlist URL resolution for Space replays
- Keep audio Space replays on the audio download path
- Try the non-legacy archive chunk URL first, and reuse the working archive
  path for legacy replays
- Log full playlist URLs and chunk download progress again

## 1.20.0

- Accept a username, `:USER_ID`, or an `{ id, username, dir }` object in
  `users` and `--user` (#25, #101)
- Add the `downloadDir` option and a per-user `dir`; the user `dir` wins,
  then `downloadDir`, then the default `download` folder
- Skip the user lookup when an id is known, and merge duplicate users by
  id or username
- Fill missing user ids from the Space participants
- Detect ffmpeg at startup and warn when it is missing
- Switch tests to Jest and update dependencies

## 1.19.3

- Use the live-chat API for Space captions; `cc download` no longer needs an
  endpoint or token
- Save downloaded chat as `.json` instead of `.jsonl`
- Ignore users that stay unavailable after an authenticated retry (#105)
- Prefer the regional `prod-fastly-p` playlist fallback host

## 1.19.2

- Check for updates at most once per hour
- Update dependencies and fix audit findings
- Update README & package description to `X (Twitter)`

## 1.19.1

- Fall back to the `prod-fastly-p` CDN host
- Do not crash in playlist URL mode when a download fails

## 1.19.0

- Download Space archives after the live CDN URL format changes (#104)
- Fall back to the archive CDN paths when the live playlist returns 404
- Support the `_b` chunk suffix in final playlists
- Stop the master playlist check after `20` failed attempts

## 1.18.5

- Update Node.js requirement to >= 24
- Update dependencies and fix audit findings

## 1.18.4

- Update `x-client-transaction-id` to version 0.3.2 (#103)

## 1.18.3

- Update `x-client-transaction-id` to version 0.3.1 (#102)

## 1.18.2

- Update `x-client-transaction-id`

## 1.18.1

- Update `x-client-transaction-id`

## 1.18.0

- Add per-media ffmpeg settings (#94)

```yaml
# ffmpeg config by Space type, override ffmpegArgs config
ffmpeg:
  audio:
    extension: m4a
    args: []
  video:
    extension: mp4
    args: []
```

- `ffmpegArgs` & `ffmpeg` config will **NOT** have `-c copy` by default

## 1.17.0

- Allow to download Video Spaces (<https://github.com/yt-dlp/yt-dlp/pull/10789>)
- Add retries on download audio chunk error

## 1.16.4

- Update transaction limiter per path/url

## 1.16.3

- Update Node 22
- Add some more headers to API call
- Update some log

## 1.16.2

- Add some logs

## 1.16.1

- Slower api call to avoid bot detection / error
- Start user list watcher as soon as able to get 100 user ids as init phase is really slow from now on

## 1.16.0

- Fix user error related to `x-client-transaction-id`
- Use different temp download folder for each Space
- Update dependencies

## 1.15.1

- Add `ID` to space embed

## 1.15.0

- [Remove Partial MEPG-TS Headers](https://github.com/HoloArchivists/tslazer/commit/56ba5e11cc4c1a6bab1845e835f7fc4de4babb99)
- Clean up some logs

## 1.14.1

- Trim caption body

## 1.14.0

- Add env/config to skip download (audio and/or caption) (#82)

## 1.13.0

- Update docker build
- Fix API auth
- Add log to save raw space metadata
- Update webhook embed
- Add [example](./example/)
- Update [README](./README.md)

## 1.12.9

- Allow passing extra ffmpeg args from config file (#66) (9b07325)

## 1.12.8

- Fix API auth

## 1.12.7

- Allow audio space from multiple source
- Fix mapping error

## 1.12.6

- Fix error related to Space of suspended user
- Enable webhook
- Update Dockerfile

## 1.12.5

- Use new AudioSpace API
- Disable webhook

## 1.12.4

- Fix AudioSpace API

## 1.12.3

- Update user request queue on init to adapt new API limit (50req/15mins)

## 1.12.2

- Update webhook embed
- Handle Space ended/canceled case

## 1.12.1

- Minor fix

## 1.12.0

- Fix APIs now remove guest token, required user auth token & csrf token
- Update webhook embed
- Update README

## 1.11.12

- Fix Space ended embed title
- Update AudioSpace endpoint

## 1.11.11

- Send Space ended webhook
- Update webhook payload
- Add webhook config for message content (See [config.example.yaml](config.example.yaml))
  - `startMessage`
  - `endMessage`
- To remove webhook `mentions` config

## 1.11.10

- Fix download not start with `ENDED` archived Space (#30)

## 1.11.9

- Fix 429 error on tracking more than 100 users with official API
- Disable child process detached

## 1.11.8

- Skip m3u8 download, feed master url directly to `ffmpeg`
- Update Webhook payload
  - Detect user as host/co-host/speaker/listener
  - Add relative time (See [HammerTime](https://hammertime.cyou))

## 1.11.7

- Allow string in config `users` object
- Accept config as YAML file (See [config.example.yaml](config.example.yaml))
- Use different API to get user info which reduce response time (3a6abcb)

## 1.11.6

- Add new option `--space-url` (alternative to `--id`)
- Fix user undefined when Space ended (#22)
- Fix error when using api `UserTweets`

## 1.11.5

- Fix error on empty user result (deactive/delete)
- Improve logger

## 1.11.4

- Fix Space state detection when host disconnect
- Minor change on Discord webhook

## 1.11.3

- Fix error on final playlist response with HTTP 404

## 1.11.2

- Check for latest version on start up
- Show expected audio duration base on Space metadata
- Reduce amount of info log of captions downloader
- Update Discord webhook data

## 1.11.1

- Fix users lookup response undefined when no user found

## 1.11.0

- Add timestamp to caption file
- Add CHANGELOG, INSTALLATION
- Update README

## 1.10.0

- Add twspace-crawler as a global command-line executable
