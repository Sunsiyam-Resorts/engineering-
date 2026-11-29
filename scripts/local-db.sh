#!/bin/sh
set -eu
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PG_BIN=${PG_BIN:-$(pg_config --bindir)}
PG_DATA="$PROJECT_DIR/.local/postgres"
if [ ! -f "$PG_DATA/PG_VERSION" ]; then
  echo "No project database found at $PG_DATA. Restore a backup before starting." >&2
  exit 1
fi
case "${1:-status}" in
  start)
    if "$PG_BIN/pg_ctl" -D "$PG_DATA" status >/dev/null 2>&1; then
      echo "Project PostgreSQL is already running."
    else
      "$PG_BIN/pg_ctl" -D "$PG_DATA" -l "$PROJECT_DIR/.local/postgres.log" -o '-h 127.0.0.1 -p 56439' start
    fi
    ;;
  stop) "$PG_BIN/pg_ctl" -D "$PG_DATA" stop ;;
  status) "$PG_BIN/pg_ctl" -D "$PG_DATA" status ;;
  backup)
    mkdir -p "$PROJECT_DIR/.local/backups"
    umask 077
    BACKUP_PATH="$PROJECT_DIR/.local/backups/nfc-auth-$(date -u +%Y%m%dT%H%M%SZ).dump"
    "$PG_BIN/pg_dump" -h 127.0.0.1 -p 56439 -U nfc -d nfc_auth -Fc -f "$BACKUP_PATH"
    "$PG_BIN/pg_restore" --list "$BACKUP_PATH" >/dev/null
    echo "Backup saved: $BACKUP_PATH"
    ;;
  *) echo "Usage: $0 {start|stop|status|backup}" >&2; exit 2 ;;
esac
