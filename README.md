# twspace-crawler

[![npm](https://img.shields.io/npm/v/twspace-crawler?logo=npm)](https://www.npmjs.com/package/twspace-crawler)
[![npm](https://img.shields.io/npm/dt/twspace-crawler?logo=npm)](https://www.npmjs.com/package/twspace-crawler)
[![pulls](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fghcr-badge.elias.eu.org%2Fapi%2FHitomaruKonpaku%2Ftwspace-crawler%2Ftwspace-crawler&query=downloadCount&label=pulls&logo=github)](https://github.com/HitomaruKonpaku/twspace-crawler/pkgs/container/twspace-crawler)

> **Node.js script & command-line app to automatically monitor & download [X (Twitter) Spaces](https://help.twitter.com/en/using-twitter/spaces).**

> **UPDATE 2023-07-01: SINCE TWITTER CHANGED THEIR APIS, READ [INSTALLATION](INSTALLATION.md#unofficial-api) FIRST**

## Contents

1. [Requirements](#requirements)
1. [Env](#env)
1. [Docker](#docker)
1. [Installation](#installation)
1. [Usage](#usage)
1. [Options](#options)
1. [Commands](#commands)
1. [Webhooks](#webhooks)
1. [Changelog](CHANGELOG.md)

## Requirements

- [Node.js](https://nodejs.org) (>=24)
- [FFMPEG](https://www.ffmpeg.org)

## Env

File logging into `logs/` (`<env>.YYMMDD.log` and `<env>.YYMMDD_error.log`) writes one file per day. When the day changes, the previous day's file is gzip-compressed. No file is deleted. Size rotation, retention caps (`LOG_MAX_FILES`, `LOG_ERROR_MAX_FILES`), metadata truncation (`LOG_META_MAX_LENGTH`), `spaces.jsonl`/`spaces.raw.jsonl` rotation, and Docker `json-file` log caps in [example/docker-compose.yaml](./example/docker-compose.yaml) are opt-in and disabled unless set. Note that `--env` reloads log levels (`LOG_LEVEL`, `LOG_CONSOLE_LEVEL`, `LOG_FILE_LEVEL`) and `LOG_META_MAX_LENGTH`; other `LOG_*` options are read at startup.

| Name | Default | Desc |
| - | - | - |
| `TWITTER_AUTH_TOKEN` | - | X (Twitter) `auth_token` cookie |
| `TWITTER_CSRF_TOKEN` | - | X (Twitter) `ct0` cookie |
| `SKIP_DOWNLOAD` | - | Set truthy to skip all downloads |
| `SKIP_DOWNLOAD_AUDIO` | - | Set truthy to skip audio download |
| `SKIP_DOWNLOAD_CAPTION` | - | Set truthy to skip caption download |
| `LOG_LEVEL` | `verbose` | Default level for console and main file (`error`, `warn`, `info`, `http`, `verbose`, `debug`, `silly`) |
| `LOG_CONSOLE_LEVEL` | `LOG_LEVEL` | Override console log level |
| `LOG_FILE_LEVEL` | `LOG_LEVEL` | Override main file log level |
| `LOG_FILE_ENABLED` | `true` | Set `false` for stdout-only logging (no log files written) |
| `LOG_DIR` | `./logs` | Directory for log and audit files |
| `LOG_DATE_PATTERN` | `YYMMDD` | Date pattern for daily rotation |
| `LOG_MAX_SIZE` | `unlimited` | Optional max main log size before rotating (`k`/`m`/`g`, bytes, or `0`/`unlimited` to disable) |
| `LOG_MAX_FILES` | `unlimited` | Optional max main log files to keep (count e.g. `14`, or days e.g. `14d`) |
| `LOG_ERROR_MAX_SIZE` | `unlimited` | Optional max error log size before rotating (`k`/`m`/`g`, bytes, or `0`/`unlimited` to disable) |
| `LOG_ERROR_MAX_FILES` | `unlimited` | Optional max error log files to keep (count or days) |
| `LOG_ZIP_ARCHIVE` | `true` | Gzip-compress the previous day's log files |
| `LOG_META_MAX_LENGTH` | `unlimited` | Optional max serialized metadata characters per log entry |
| `LOG_SPACE_MAX_SIZE` | `unlimited` | Optional max `spaces.jsonl` size before rotating (`k`/`m`/`g` or bytes) |
| `LOG_SPACE_MAX_FILES` | `unlimited` | Optional max rotated `spaces.jsonl` files to keep (requires `LOG_SPACE_MAX_SIZE`) |
| `LOG_SPACE_RAW_ENABLED` | `true` | Set `false` to disable writing `spaces.raw.jsonl` |
| `LOG_SPACE_RAW_MAX_SIZE` | `unlimited` | Optional max `spaces.raw.jsonl` size before rotating (`k`/`m`/`g` or bytes) |
| `LOG_SPACE_RAW_MAX_FILES` | `unlimited` | Optional max rotated `spaces.raw.jsonl` files to keep (requires `LOG_SPACE_RAW_MAX_SIZE`) |

## Docker

> Recommended

### Monitor users

- See [example](./example/)
- Download [docker-compose.yaml](./example/docker-compose.yaml) & [config.yaml](./example/config.yaml)
- Sign in X (Twitter)
- `Open DevTools (F12)` > `Application` > `Storage` > `Cookies`
- Update docker compose environment
  - `TWITTER_AUTH_TOKEN`: Value of `auth_token`
  - `TWITTER_CSRF_TOKEN`: Value of `ct0`
- Run

    ```sh
    docker compose up -d
    ```

### Download Space

```sh
docker run --rm \
  -e TWITTER_AUTH_TOKEN=<auth_token> \
  -e TWITTER_CSRF_TOKEN=<csrf_token> \
  -v ./logs:/app/logs \
  -v ./download:/app/download \
  ghcr.io/hitomarukonpaku/twspace-crawler \
  --id 1mnGeRRRwkrJX
```

## Installation

[FULL INSTALLATION](INSTALLATION.md)

### Command-line installation

```bash
npm install --global twspace-crawler
```

### Module installation

```bash
npm install twspace-crawler
```

## Usage

### Monitor user(s) indefinitely, wait for live Space and download when Space ended

```
twspace-crawler --user nakiriayame,LaplusDarknesss
```

```
twspace-crawler --env ./.env --config ./config.json
```

### Monitor & download Space by id

```
twspace-crawler --id 1yoJMWvbybNKQ
```

### Download Space by playlist url

```
twspace-crawler --url https://prod-fastly-ap-northeast-1.video.pscp.tv/Transcoding/v1/hls/1Nq1QFkYTQ4v1X4BTV_aJ_pFeQhYyuYXY7ykz5xB7v5NvGwFMJMKwnRBmxyi9twF4BZ90ZKks5wdGKqESVsjLw...
```

### Download Space by playlist url with additional metadata (if Space url still available)

```
twspace-crawler --id 1yoJMWvbybNKQ --url https://prod-fastly-ap-northeast-1.video.pscp.tv/Transcoding/v1/hls/1Nq1QFkYTQ4v1X4BTV_aJ_pFeQhYyuYXY7ykz5xB7v5NvGwFMJMKwnRBmxyi9twF4BZ90ZKks5wdGKqESVsjLw...
```

## Options

### General options

```
  -h, --help                        Display help
  -d, --debug                       Show debug logs
```

### One-time download options

```
  --id <SPACE_ID>                   Monitor & download live Space with its id
  --space-url <SPACE_URL>    Monitor & download live Space with its URL
  --force                           Force download Space when using with --id
  --url <PLAYLIST_URL>              Download Space using playlist url
```

### User monitoring options

```
  --env <ENV_PATH>                  Path to .env file, default to current working
                                    folder (See .env.example)
  --config <CONFIG_PATH>            Path to config file (See config.example.json)
  --user <USER>                     Monitor & download live Spaces from users
                                    indefinitely, separate by comma (,)
```

`--user` also accepts `:USER_ID`. In the config file, a `users` item can be a username, `:USER_ID`, or an object with `id`, `username`, and `dir`. `downloadDir` sets the download folder for all users. A user `dir` replaces `downloadDir`. The default folder is `download`. See [config.example.yaml](config.example.yaml).

### Additional options

```
  --skip-download                   Do not download anything
  --skip-download-audio             Do not download audio
  --skip-download-caption           Do not download caption

  --notification                    Show notification about new live Space
  --force-open                      Force open Space in browser
```

## Commands

Use to manually process audio/captions

### List

- cc

```
  download|d <SPACE_ID>                     Download Space captions

  extract|e <FILE>                          Extract Space captions
```

### Example

```
twspace-crawler cc d 1yoJMWneoZwKQ
```

```
twspace-crawler cc e sample_cc.json
```

## Webhooks

Currently support Discord Webooks

Check [config.example.yaml](config.example.yaml) ~~or [config.example.json](config.example.json)~~ for more detail
