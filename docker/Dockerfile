# syntax=docker/dockerfile:1

# NODE BINARY SOURCE (target arch)
FROM node:lts-alpine AS node-base

# MINIMAL RUNTIME BASE (target arch — no npm/yarn/corepack/bash)
FROM alpine:latest AS runtime-base

RUN apk add --no-cache libstdc++ libgcc libatomic tini ffmpeg

COPY --from=node-base /usr/local/bin/node /usr/local/bin/node

# DEPENDENCIES (pure JS prod deps — build once natively on BUILDPLATFORM)
FROM --platform=$BUILDPLATFORM node:lts-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json ./

RUN --mount=type=cache,target=/root/.npm \
  npm ci --ignore-scripts --no-audit --no-fund --prefer-offline \
  && find node_modules -type f \( \
    -name '*.map' \
    -o -name '*.md' \
    -o -iname 'license' \
    -o -iname 'license.txt' \
    -o -iname 'changelog' \
    -o -iname 'changelog.txt' \
    -o -iname 'history' \
    -o -iname 'history.txt' \
    -o -name '.npmignore' \
    -o -name '.eslintrc*' \
    -o -name '.prettierrc*' \
  \) -delete \
  && find node_modules -type d \( \
    -name '__tests__' \
    -o -name 'docs' \
    -o -name '.github' \
  \) -prune -exec rm -rf {} + \
  && mkdir -p /out/tsc_extras \
  && cp -al node_modules/typescript /out/tsc_extras/typescript \
  && cp -al node_modules/@types /out/tsc_extras/@types \
  && npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
  && cp -al node_modules /out/build_modules \
  && rm -rf /out/build_modules/typescript /out/build_modules/@types \
  && mv /out/tsc_extras/typescript /out/build_modules/typescript \
  && mv /out/tsc_extras/@types /out/build_modules/@types \
  && rm -rf /out/tsc_extras \
  && find node_modules -type f \( \
    -name '*.d.ts' \
    -o -name '*.d.mts' \
    -o -name '*.d.cts' \
  \) -delete \
  && mv node_modules /out/prod_modules

# BUILDER (natively on BUILDPLATFORM; decoupled from prod_modules cache)
FROM --platform=$BUILDPLATFORM node:lts-alpine AS builder

WORKDIR /app

COPY --from=deps /out/build_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src

RUN node ./node_modules/typescript/bin/tsc --sourceMap false \
  && chmod +x /app/dist/index.js

# RELEASE (lean target-arch runtime; prod_modules cached independently of src/)
FROM runtime-base AS release

WORKDIR /app

ENV NODE_ENV=production
ENV NODE_OPTIONS="--max-old-space-size=512"

COPY package.json ./
COPY --from=deps /out/prod_modules ./node_modules
COPY --from=builder /app/dist ./dist

RUN ln -sf /app/dist/index.js /usr/local/bin/twspace-crawler \
  && LOG_FILE_ENABLED=false twspace-crawler --version \
  && ffmpeg -version >/dev/null \
  && rm -rf /app/logs

VOLUME /app/logs
VOLUME /app/download

ENTRYPOINT [ "/sbin/tini", "--", "node", "dist/index" ]

CMD [ "--config", "/app/config.yaml" ]
