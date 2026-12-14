# kv-api development container. Node 26, matching .nvmrc, the production
# Dockerfile and CI.
FROM mcr.microsoft.com/devcontainers/typescript-node:26-bookworm

# Database and cache clients for poking at the services
RUN apt-get update && apt-get install -y --no-install-recommends \
    postgresql-client \
    redis-tools \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /workspaces

# API
EXPOSE 3200
