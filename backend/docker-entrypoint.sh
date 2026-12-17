#!/bin/sh
set -e

SCHEMA="prisma/schema.prisma"
case "$DATABASE_URL" in
  postgres*|postgresql*)
    SCHEMA="prisma/schema.postgresql.prisma"
    echo "PostgreSQL DATABASE_URL detected — generating client and pushing schema..."
    npx prisma generate --schema="$SCHEMA"
    ;;
esac

npx prisma db push --schema="$SCHEMA" --skip-generate

exec node dist/index.js
