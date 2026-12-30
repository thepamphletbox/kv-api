#!/usr/bin/env bash
# Runs once after the dev container is created (postCreateCommand).
set -euo pipefail
cd "$(dirname "$0")/.."

# The node_modules volume is created by root; hand it to the dev user
sudo chown node:node node_modules

echo "Installing dependencies..."
# pnpm ships with the base image and switches to package.json's packageManager version
pnpm install --frozen-lockfile

echo "Generating the Prisma client..."
pnpm exec prisma generate

echo "Applying migrations..."
pnpm migration:run

echo "Loading reference data and the admin login..."
pnpm seed:run

# gitleaks, the same secret scanner CI runs (.github/workflows/gitleaks.yml)
if ! command -v gitleaks >/dev/null 2>&1; then
  echo "Installing gitleaks..."
  GITLEAKS_VERSION="8.21.2"
  case "$(dpkg --print-architecture)" in
    arm64) GL_ARCH=arm64 ;;
    *) GL_ARCH=x64 ;;
  esac
  curl -sSL "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_${GL_ARCH}.tar.gz" -o /tmp/gitleaks.tar.gz
  tar -xzf /tmp/gitleaks.tar.gz -C /tmp gitleaks
  sudo install -m 0755 /tmp/gitleaks /usr/local/bin/gitleaks
  rm -f /tmp/gitleaks /tmp/gitleaks.tar.gz
fi

if [ ! -f ../kv-kit/spec/api/openapi.yaml ]; then
  echo "Note: ../kv-kit not found beside kv-api; using the vendored spec/api/openapi.yaml"
fi

cat <<'EOF'

Dev container ready.
  API:     pnpm start:dev           -> http://localhost:3200/v1/docs
  Worker:  pnpm worker:dev
  Tests:   pnpm test                (uses its own whistleup_test database)
  Demo:    pnpm seed:all            (all demo data; logins in docs/AUTH_API.md, OTP 123456)
EOF
