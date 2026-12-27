#!/usr/bin/env bash
set -euo pipefail

# Usage: ./backup.sh <db_name> <uploads_dir> <backup_root>
DB_NAME="${1:?Database name required}"
UPLOADS_DIR="${2:?Uploads directory required}"
BACKUP_ROOT="${3:?Backup root directory required}"

STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="${BACKUP_ROOT}/${DB_NAME}-${STAMP}"
mkdir -p "${TARGET}"

mongodump --uri="mongodb://127.0.0.1:27017/${DB_NAME}" --out="${TARGET}/mongo"
tar -czf "${TARGET}/uploads.tar.gz" -C "${UPLOADS_DIR}" .

echo "Backup created at ${TARGET}"
