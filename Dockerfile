# kv-api container image: the API by default, the worker with
# `node dist/src/worker.js`. Built in CI (.github/workflows/ci.yml).

# Exact release on the Node 26 LTS line, the same as pb-api. Must stay at
# 26.13.1 or later (2026-11-11 security release). Keep in step with .nvmrc,
# which CI and the dev container read.
# Node 25+ no longer ships corepack, so each stage installs the pnpm version
# named by package.json's packageManager (as pb-api does).
ARG NODE_VERSION=26.13.1

# --- Build -------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
RUN pnpm install --frozen-lockfile
COPY prisma ./prisma
RUN pnpm exec prisma generate
COPY tsconfig*.json ./
COPY src ./src
COPY seed ./seed
RUN pnpm build

# --- Runtime -----------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine
WORKDIR /app
# Production: also makes the `prepare` script skip installing git hooks
ENV NODE_ENV=production
# Release id on traces, logs and metrics (service.version); CI passes the commit SHA
ARG APP_VERSION=unknown
ENV APP_VERSION=${APP_VERSION}
COPY package.json pnpm-lock.yaml .npmrc ./
# Production dependencies only; the Prisma CLI is one (migrations run at start)
RUN npm install --global "$(node -p "require('./package.json').packageManager")" \
    && pnpm install --prod --frozen-lockfile
COPY prisma ./prisma
RUN pnpm exec prisma generate
COPY --from=build /app/dist ./dist
# The API contract, served at /v1/docs (src/common/spec-paths.ts looks for spec/api/openapi.yaml)
COPY spec ./spec
EXPOSE 3200
# Run as the image's unprivileged user, not root
USER node
# exec: node replaces sh as PID 1, so SIGTERM reaches it (graceful shutdown, telemetry flush)
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/src/main.js"]
