# Fund-POS setup

## Frontend foundation
The current frontend is a static HTML/CSS/JavaScript shell. The API and database are being implemented separately.

## Render backend
1. Create a Render PostgreSQL instance on a persistent paid plan before storing real fundraising records. Render Free Postgres expires after 30 days and has no backups.
2. Apply database/migrations/001_initial_schema.sql to the database.
3. Create a Render Web Service from the approved feature branch. Set the root directory to backend, build command to npm install, start command to npm start, and health check to /health.
4. Set DATABASE_URL, JWT_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_DISPLAY_NAME, ALLOWED_ORIGINS and NODE_ENV as private environment variables in Render.
5. Run the one-time Head Admin bootstrap command: npm run bootstrap-admin.
6. Head Admin provisions up to 17 individual Sales accounts. Public registration is disabled.

Never put DATABASE_URL, JWT_SECRET or Admin credentials in GitHub or browser JavaScript. Never use the Free 30-day database for actual fundraising data.

## Realtime and security
The API authenticates users with bcrypt password hashes and signed JWTs. PostgreSQL is the source of truth for prices, stock and totals. Sales are written through a transaction-backed database function. Realtime events are hints only; clients must refresh authoritative dashboard data after reconnecting.

## Production readiness
Before real use, finish and test all admin/product/expense/report routes, frontend login and POS screens, database migration and backup procedures, concurrent checkout tests, and deployment from separate devices. A feature is not production-ready merely because the API starts.
