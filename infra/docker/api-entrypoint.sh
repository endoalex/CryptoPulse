#!/bin/sh
set -e

if [ "${SKIP_MIGRATIONS:-false}" = "true" ]; then
  echo "[entrypoint] SKIP_MIGRATIONS=true, not running migrations"
else
  echo "[entrypoint] applying database migrations"
  npx prisma migrate deploy
fi

if [ "${SEED_DATABASE:-false}" = "true" ]; then
  echo "[entrypoint] seeding roles, plans and admin user"
  node -e "require('child_process').execSync('npx ts-node --transpile-only prisma/seed.ts', {stdio:'inherit'})" || \
    echo "[entrypoint] seed skipped (ts-node is not in the runtime image; run the seed from CI)"
fi

exec "$@"
