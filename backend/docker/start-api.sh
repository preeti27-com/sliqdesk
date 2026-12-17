#!/bin/sh
# Uses JWT_SECRET when set. Otherwise generates one on first start and keeps it
# in a volume, so no secret is committed and sessions survive restarts.
set -eu
if [ -z "${JWT_SECRET:-}" ]; then
  file=/secrets/jwt_secret
  if [ ! -s "$file" ]; then
    umask 077
    node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('hex'))" > "$file"
  fi
  JWT_SECRET=$(cat "$file")
  export JWT_SECRET
fi
exec node dist/src/server.js
