# Fund-POS API

Node.js/Express API for Fund-POS. PostgreSQL is hosted on Neon; the API may be hosted on Render or another approved Node.js host.

## Local setup
1. Install Node.js 20 or later.
2. Copy `.env.example` to `.env`.
3. Use the Neon `fund_pos_app` role. Put its pooled connection string in `DATABASE_URL` and its direct connection string in `DATABASE_DIRECT_URL` (used for LISTEN/NOTIFY). Never use the project owner role for routine API queries.
4. Apply `database/migrations/001_initial_schema.sql` to the `fund_pos` database.
5. Run `npm install` in this directory.
6. Set a unique `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` (minimum 12 characters), `ADMIN_DISPLAY_NAME`, and exact `ALLOWED_ORIGINS`.
7. Run `npm run bootstrap-admin` once to create the single Head Admin.
8. Run `npm run check`, `npm test`, then `npm start`.

## Notes
- Neon connection strings must use TLS. The API validates TLS certificates.
- The API uses a small connection pool and a separate PostgreSQL LISTEN connection for live update hints.
- The database URL and JWT secret must stay in server-side environment variables.
- Never commit `.env`, database passwords, JWT secrets or Admin credentials.
- Do not use the Neon project owner role as the routine application role.
- A Neon Free compute may suspend when idle; the first request can be slower while it wakes.
