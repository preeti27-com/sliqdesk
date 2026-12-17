#!/bin/sh
set -eu
node_modules/.bin/prisma migrate deploy
if [ "${SEED_DEMO_DATA:-true}" = "true" ]; then
  node dist/prisma/seed.js
fi
