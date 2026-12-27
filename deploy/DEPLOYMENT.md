# Production Deployment & Operations Guide

1. **Loopback Binding:** Both Express (`127.0.0.1:5200`) and Next.js (`127.0.0.1:3200`) bind strictly to loopback behind Nginx.
2. **DNS & Canonical HTTPS:** Point both apex (`example.com`) and `www.example.com` A/AAAA records to the VPS IP. Redirect `http://` and `https://www.` to the canonical `https://example.com` so `SameSite=Lax` `Secure` host-only cookies work reliably.
3. **Preserve Existing Sites:** Add a new virtual host file in `/etc/nginx/sites-available/` and symlink it into `sites-enabled/`. Always run `sudo nginx -t` before `sudo systemctl reload nginx`.
4. **HTTPS & Renewal:**
   ```bash
   sudo certbot --nginx -d example.com -d www.example.com
   sudo certbot renew --dry-run
   ```
5. **Backups & Restore:** Schedule `deploy/backup.sh` via cron daily to back up MongoDB (`mongodump`) and `UPLOADS_DIR`. Test restore periodically on a staging DB using `deploy/restore.sh`.
6. **Rollback Plan:**
   - For inventory import mistakes: use `/admin/imports` Rollback button (atomically switches `activeInventoryVersion` back).
   - For application release rollback: check out the previous Git tag, run `npm ci && npm run build` in `backend/` and `frontend/`, and `pm2 reload` the store's two processes.
