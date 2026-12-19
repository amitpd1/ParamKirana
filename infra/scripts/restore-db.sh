#!/usr/bin/env sh
set -eu

# Safe PostgreSQL restore script for ParamKirana staging/production VPS.
# Stop the API container first to avoid active connection/lock conflicts:
#   docker compose -f infra/docker-compose.staging.yml stop api
# Usage:
#   ./restore-db.sh /var/backups/paramkirana/paramkirana-paramkirana-20261218T210000Z.dump --confirm-restore

DUMP_FILE="${1:-}"
CONFIRM_FLAG="${2:-}"

if [ -z "$DUMP_FILE" ] || [ "$CONFIRM_FLAG" != "--confirm-restore" ]; then
  echo "Usage: $0 <path-to-backup.dump> --confirm-restore" >&2
  echo "Refusing to overwrite database without explicit --confirm-restore flag." >&2
  exit 1
fi

if [ ! -f "$DUMP_FILE" ]; then
  echo "ERROR: Backup file not found: $DUMP_FILE" >&2
  exit 1
fi

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/../.env.staging}"
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

DUMP_DIR="$(CDPATH= cd -- "$(dirname -- "$DUMP_FILE")" && pwd)"
DUMP_BASE="$(basename -- "$DUMP_FILE")"

if [ -f "${DUMP_DIR}/${DUMP_BASE}.sha256" ]; then
  echo "Verifying SHA-256 checksum..."
  (
    cd "$DUMP_DIR"
    sha256sum -c "${DUMP_BASE}.sha256"
  )
fi

CONTAINER_NAME="${POSTGRES_CONTAINER:-paramkirana-staging-postgres}"
API_CONTAINER="${API_CONTAINER:-paramkirana-staging-api}"
DB_USER="${POSTGRES_ADMIN_USER:-paramkirana_admin}"
DB_NAME="${POSTGRES_DB:-paramkirana}"

if [ "$(docker inspect -f '{{.State.Running}}' "$API_CONTAINER" 2>/dev/null || echo false)" = "true" ]; then
  echo "ERROR: API container (${API_CONTAINER}) is still running. Stop it first before restoring." >&2
  exit 1
fi

echo "Restoring ${DUMP_FILE} into container ${CONTAINER_NAME} database ${DB_NAME}..."
docker exec -i "$CONTAINER_NAME" pg_restore \
  --username="$DB_USER" \
  --dbname="$DB_NAME" \
  --clean \
  --if-exists \
  --no-owner \
  --exit-on-error < "$DUMP_FILE"

echo "Restore completed successfully. Restart API with: docker compose -f infra/docker-compose.staging.yml start api"
