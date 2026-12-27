#!/usr/bin/env bash
set -euo pipefail

# Usage: ./restore.sh <backup_dir> <db_name> <uploads_dir>
BACKUP_DIR="${1:?Backup directory required}"
DB_NAME="${2:?Database name required}"
UPLOADS_DIR="${3:?Uploads directory required}"

mkdir -p "${UPLOADS_DIR}"
mongorestore --uri="mongodb://127.0.0.1:27017/${DB_NAME}" --drop "${BACKUP_DIR}/mongo/${DB_NAME}"
tar -xzf "${BACKUP_DIR}/uploads.tar.gz" -C "${UPLOADS_DIR}"

echo "Restored ${DB_NAME} and uploads from ${BACKUP_DIR}"
