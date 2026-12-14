# Exact release on the Node 26 LTS line, the same as pb-api. Must stay at
# 26.13.1 or later (2026-11-11 security release). Keep in step with .nvmrc,
# which CI and the dev container read.
ARG NODE_VERSION=26.13.1

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig*.json ./
COPY src ./src
COPY seed ./seed
RUN npm run build

FROM node:${NODE_VERSION}-alpine
WORKDIR /app
ENV NODE_ENV=production
# Release id on traces, logs and metrics (service.version); CI passes the commit SHA
ARG APP_VERSION=unknown
ENV APP_VERSION=${APP_VERSION}
COPY package*.json ./
RUN npm ci --omit=dev && npm i prisma@6 --no-save
COPY prisma ./prisma
RUN npx prisma generate
COPY --from=build /app/dist ./dist
# The API contract, served at /v1/docs (src/common/spec-paths.ts looks for spec/api/openapi.yaml)
COPY spec ./spec
EXPOSE 3200
# Run as the image's unprivileged user, not root
USER node
# exec: node replaces sh as PID 1, so SIGTERM reaches it (graceful shutdown, telemetry flush)
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/src/main.js"]
