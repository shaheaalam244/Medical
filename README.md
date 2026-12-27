# Single-Pharmacy — Standalone Medical Store Website & Admin Panel

A single-store medical pharmacy website and private admin management system with separate `frontend/` (Next.js App Router + TypeScript) and `backend/` (Express + TypeScript + Mongoose) applications, backed by MongoDB Atlas and Cloudinary.

## Directory Structure

- `frontend/` — Public English/Hindi website (`/`, `/medicines`, `/price-list`, `/store-info`, `/saved`) and private `/admin` panel
- `backend/` — Standalone REST API (`/api/v1/*`), PDF & QR generator, bulk CSV/XLSX importer, translation service, and admin CLI
- `deploy/` — Production VPS deployment guide ([DEPLOYMENT.md](deploy/DEPLOYMENT.md)), Nginx config, PM2 ecosystem template, and backup/restore scripts
- `scripts/` — Root development launcher (`dev.mjs`)

## Local Development Startup

### Prerequisites
- Node.js 20+
- Configured `backend/.env` (MongoDB Atlas URI + Cloudinary credentials) and `frontend/.env`

### Root Launcher (Starts Both Services)
```bash
npm run dev
```

### Two-Terminal Manual Startup

#### Terminal 1 — Backend (`http://127.0.0.1:5200`)
```bash
cd backend
cp .env.example .env
npm ci
npm run admin:create      # Creates the sole store administrator (hidden password prompt)
npm run dev
```

#### Terminal 2 — Frontend (`http://localhost:3200`)
```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

### Local URLs
- Public Store Website: `http://localhost:3200`
- Medicines Catalogue: `http://localhost:3200/medicines`
- Price List: `http://localhost:3200/price-list`
- Store Information: `http://localhost:3200/store-info`
- Private Store Admin: `http://localhost:3200/admin/login`
- Backend Health / Ready: `http://127.0.0.1:5200/api/v1/health` and `http://127.0.0.1:5200/api/v1/ready`

## Production Build & Deployment

```bash
# Backend
cd backend && npm ci && npm run typecheck && npm run lint && npm test && npm run build && npm start

# Frontend
cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build && npm start
```

### Admin & Maintenance CLI Scripts
- `cd backend && npm run admin:create` — Create sole administrator (hidden password prompt)
- `cd backend && npm run admin:reset` — Reset administrator password and revoke active sessions
- `cd backend && npm run migrate` (`--dry-run` supported) — Database migration utility
- `cd frontend && npm run test:e2e` — Run Playwright end-to-end tests

See [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md) for Hostinger VPS, Nginx (`deploy/nginx.conf.example`), PM2 (`deploy/ecosystem.config.cjs.example`), and backup/restore (`deploy/backup.sh`, `deploy/restore.sh`) instructions.

## Maintenance & Troubleshooting

- **External Backups:** Historical local database snapshot and its referenced local images are stored outside the repository in `~/Medical-Backups/`.
- **MongoDB unavailable (`503 DB_UNAVAILABLE`)**: Ensure `MONGODB_URI` in `backend/.env` is reachable and Atlas IP access is configured. The backend intentionally refuses to fall back to in-memory storage.
- **Public site shows Draft mode**: Sign in at `/admin/login`, complete the Store Profile & Setup Checklist, and activate the website.
- **Production QR blocked**: Set `PUBLIC_SITE_URL` in `backend/.env` to your real `https://` domain (`localhost`/`127.0.0.1` URLs are blocked in production).
