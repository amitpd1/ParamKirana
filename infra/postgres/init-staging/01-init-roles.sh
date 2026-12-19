#!/bin/sh
# Wrapped in a subshell so even if postgres docker-entrypoint.sh sources this file,
# `set -eu` cannot leak into the parent entrypoint shell.
(
  set -eu

  if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
    echo "ERROR: POSTGRES_APP_PASSWORD must be set before initializing PostgreSQL." >&2
    exit 1
  fi

  psql -v ON_ERROR_STOP=1 \
    --username "$POSTGRES_USER" \
    --dbname "$POSTGRES_DB" \
    -v app_password="$POSTGRES_APP_PASSWORD" \
    -v db_name="$POSTGRES_DB" <<'EOSQL'
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

SELECT format(
  'CREATE ROLE paramkirana_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
  :'app_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'paramkirana_app') \gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO paramkirana_app', :'db_name') \gexec
GRANT USAGE ON SCHEMA public TO paramkirana_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO paramkirana_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO paramkirana_app;
EOSQL
)
