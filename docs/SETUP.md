# Fund-POS setup

## Selected architecture
- Frontend: static HTML, CSS and Vanilla JavaScript.
- API: Node.js + Express, hosted on Render or another approved Node.js host.
- Database: Neon PostgreSQL in Singapore (`aws-ap-southeast-1`).
- Authentication: application-managed username/password, bcrypt hashes and signed 8-hour JWTs.
- Live updates: PostgreSQL LISTEN/NOTIFY forwarded by the API through authenticated Server-Sent Events (SSE), with polling/reconnect fallback.

## Database setup
1. Open the Neon project named `fund-pos`.
2. Use the `main` branch and `fund_pos` database.
3. Apply `database/migrations/001_initial_schema.sql`, `database/migrations/002_campaign_linked_finance.sql` and `database/migrations/003_application_role_hardening.sql`, `database/migrations/004_stock_ledger_insert.sql` and `database/migrations/005_idempotent_checkout.sql` in order, once each. Check `schema_migrations` to confirm all five are recorded.
4. Create/use the dedicated `fund_pos_app` application role with read/write access limited to the `fund_pos` database and `public` schema.
5. Copy the pooled Neon connection string for `fund_pos_app` into private `DATABASE_URL`, and its direct connection string into private `DATABASE_DIRECT_URL` for LISTEN/NOTIFY. Do not put either in GitHub or browser JavaScript.
6. Configure `DATABASE_URL`, `DATABASE_DIRECT_URL`, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_DISPLAY_NAME`, `ALLOWED_ORIGINS` and `NODE_ENV=production` as private API environment variables.
7. Install dependencies and run `npm run check`.
8. Run the one-time Head Admin bootstrap command: `npm run bootstrap-admin`.
9. Head Admin provisions up to 17 individual Sales accounts. Public registration is disabled.

## API hosting
For a Render Web Service:
- Branch: `feature/render-postgres-backend`
- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Health check: `/health`

## Security and realtime
The API authenticates users with bcrypt password hashes and signed JWTs. PostgreSQL is reachable only from the backend. Use a least-privilege application role; never use the Neon project owner credentials in the API. Prices, stock and totals are authoritative in PostgreSQL. Realtime events are hints only; clients must refresh authoritative dashboard data after reconnecting.

## Production readiness
Before real use, complete integration/security tests for all product/campaign/expense/cash/report routes, frontend login and POS screens, concurrent checkout tests, backup/restore procedures and deployment from separate devices. A database being provisioned does not mean the POS is production-ready.
