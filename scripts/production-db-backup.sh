#!/bin/sh
set -eu
umask 077
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$PROJECT_DIR"
PRODUCTION_SETTINGS=${1:-deploy/production.env}
BACKUP_DIRECTORY=${2:-.local/production-backups}
mkdir -p "$BACKUP_DIRECTORY"
BACKUP_FILE="$BACKUP_DIRECTORY/nfc-auth-$(date -u +%Y%m%dT%H%M%SZ).dump"
# noclobber protects an existing backup, including simultaneous runs.
set -C
PARTIAL_FILE="$BACKUP_FILE.partial"
docker compose --env-file "$PRODUCTION_SETTINGS" -f compose.production.yaml \
  exec -T postgres pg_dump -U nfc -d nfc_auth -Fc --no-owner --no-acl > "$PARTIAL_FILE"
docker compose --env-file "$PRODUCTION_SETTINGS" -f compose.production.yaml \
  exec -T postgres pg_restore --list < "$PARTIAL_FILE" > /dev/null
# Link without overwrite, then remove only this invocation's temporary file.
ln "$PARTIAL_FILE" "$BACKUP_FILE"
rm "$PARTIAL_FILE"
printf 'Database backup verified: %s\n' "$BACKUP_FILE"
