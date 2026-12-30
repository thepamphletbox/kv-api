# kv-api container image. One image, three uses:
#   API (default):  node dist/main.js
#   Worker:         node dist/worker.js
#   Migrations:     ./node_modules/.bin/prisma migrate deploy
# Migrations are NOT run when the API starts: run them once per release, as
# their own step, before starting the new containers (docker-compose.yml's
# `migrate` service locally, the deploy step in production).
# Built in CI (.github/workflows/ci.yml); the same image runs everywhere.

# Exact release on the Node 26 LTS line, the same as pb-api. Must stay at
# 26.13.1 or later (2026-11-11 security release). Keep in step with .nvmrc,
# which CI and the dev container read.
# Node 25+ no longer ships corepack, so each stage that needs pnpm installs the
# version named by package.json's packageManager (as pb-api does).
ARG NODE_VERSION=26.13.1

# --- Production dependencies only --------------------------------------------
# NODE_ENV=production makes the `prepare` script skip installing git hooks.
# Prisma's install scripts run (pnpm.onlyBuiltDependencies): they fetch the
# engines, and the Prisma CLI is a production dependency for migrations.
FROM node:${NODE_VERSION}-alpine AS prod-deps
WORKDIR /app
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml .npmrc ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN pnpm install --prod --frozen-lockfile
COPY prisma ./prisma
RUN pnpm exec prisma generate

# --- Build -------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN pnpm install --frozen-lockfile
COPY prisma ./prisma
RUN pnpm exec prisma generate
# nest build (tsc builder, as pb-api), src/ only: seeds run through ts-node, never from dist
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
# Default app config, imported by src/modules/admin/admin-config.service.ts
COPY seed/data/config.json ./seed/data/config.json
RUN pnpm build

# --- Runtime -----------------------------------------------------------------
# No pnpm, no dev dependencies, no sources: production node_modules (with the
# generated Prisma client), the compiled app, the schema and migrations, and
# the API contract.
FROM node:${NODE_VERSION}-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Release id on traces, logs and metrics (service.version); CI passes the commit SHA
ARG APP_VERSION=unknown
ENV APP_VERSION=${APP_VERSION}

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node prisma ./prisma
# The API contract, served at /v1/docs (src/common/spec-paths.ts looks for spec/api/openapi.yaml)
COPY --chown=node:node spec ./spec
# dist/ loads the default app config from here at start-up
COPY --chown=node:node seed/data/config.json ./seed/data/config.json

# Run as the image's unprivileged user, not root
USER node
EXPOSE 3200
# Exec form: node is PID 1 and gets SIGTERM directly (graceful shutdown, telemetry flush)
CMD ["node", "dist/main.js"]
