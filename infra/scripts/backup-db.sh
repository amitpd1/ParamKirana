#!/usr/bin/env sh
set -eu

# Nightly PostgreSQL backup script for ParamKirana staging/production VPS.
# Usage (cron example, 02:30 IST = 21:00 UTC):
#   0 21 * * * /opt/paramkirana/infra/scripts/backup-db.sh >> /var/log/paramkirana-backup.log 2>&1

umask 077

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/../.env.staging}"
if [ -f "$ENV_FILE" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

CONTAINER_NAME="${POSTGRES_CONTAINER:-paramkirana-staging-postgres}"
DB_USER="${POSTGRES_ADMIN_USER:-paramkirana_admin}"
DB_NAME="${POSTGRES_DB:-paramkirana}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/paramkirana}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
OFFSITE_REMOTE="${BACKUP_OFFSITE_REMOTE:-}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_NAME="paramkirana-${DB_NAME}-${TIMESTAMP}.dump"
OUT_FILE="${BACKUP_DIR}/${OUT_NAME}"
TMP_FILE="${OUT_FILE}.tmp"

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT INT TERM

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting PostgreSQL backup from container ${CONTAINER_NAME}..."
docker exec "$CONTAINER_NAME" pg_dump \
  --username="$DB_USER" \
  --dbname="$DB_NAME" \
  --format=custom \
  --compress=9 \
  --no-owner > "$TMP_FILE"

mv "$TMP_FILE" "$OUT_FILE"
chmod 600 "$OUT_FILE"
(
  cd "$BACKUP_DIR"
  sha256sum "$OUT_NAME" > "${OUT_NAME}.sha256"
)
chmod 600 "${OUT_FILE}.sha256"
echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup saved: ${OUT_FILE}"

if [ -n "$OFFSITE_REMOTE" ] && command -v rclone >/dev/null 2>&1; then
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Copying backup to offsite remote ${OFFSITE_REMOTE}..."
  rclone copy "$OUT_FILE" "$OFFSITE_REMOTE"
  rclone copy "${OUT_FILE}.sha256" "$OFFSITE_REMOTE"
fi

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Pruning local backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -type f \( -name 'paramkirana-*.dump' -o -name 'paramkirana-*.dump.sha256' \) -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup completed successfully."
