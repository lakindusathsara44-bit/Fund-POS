# Fund-POS — Neon architecture

## Selected stack
- Frontend: static HTML/CSS/Vanilla JavaScript.
- API: Node.js + Express, hosted separately (Render is the current hosting target).
- Database: Neon PostgreSQL, project `fund-pos`, region `aws-ap-southeast-1` (Singapore), database `fund_pos`, branch `main`.
- Authentication: application-managed username/password, bcrypt hashes and signed 8-hour JWTs. Public registration is disabled.
- Live updates: PostgreSQL LISTEN/NOTIFY delivered by the API through authenticated Server-Sent Events (SSE), with reconnect and polling fallback.

## Account model
Exactly one Head Admin and up to 17 Sales accounts (18 total). The Head Admin is bootstrapped once through private API environment variables. A partial unique index prevents a second Head Admin; a PostgreSQL advisory-lock trigger prevents provisioning more than 17 Sales accounts, including inactive accounts.

## Connection policy
- The browser never connects directly to Neon.
- `DATABASE_URL` is a private server-side API environment variable.
- Use a dedicated `fund_pos_app` PostgreSQL role with read/write access scoped to database `fund_pos` and schema `public`; do not use the Neon project owner role for routine application queries.
- Use the pooled Neon connection string (`DATABASE_URL`) for normal API queries.
- Use the direct Neon connection string (`DATABASE_DIRECT_URL`) for the dedicated LISTEN/NOTIFY connection; transaction poolers do not support session-level LISTEN.
- TLS certificate validation is enabled in the Node.js PostgreSQL client.
- The API pool is capped at five connections to keep Free-plan usage conservative.

## Security controls
- Passwords use bcrypt with 12 rounds.
- Login is rate-limited; Helmet headers and a 32 KB JSON body limit are enabled.
- Every authenticated request reloads the user and active status from PostgreSQL.
- Role checks run on the server. Sales users cannot manage accounts or read another user's sales history.
- Seller identity comes from the verified session, never the submitted request.
- `create_sale` locks product rows in stable order, validates stock and authoritative prices, and writes sale, items, stock ledger and audit entries atomically. A unique checkout request UUID makes client retries idempotent.
- `void_sale` is Head Admin-only, requires a reason, and restores stock once.
- PostgreSQL NOTIFY is emitted within the transaction and delivered only after commit.
- SSE is authenticated; event payloads are refresh hints, not financial truth.

## Free-plan operational limits
The Free compute may suspend when idle and the first request after suspension can be slower. Usage quotas and storage limits apply. Monitor Neon usage before the fundraising campaign; do not assume Free is a permanent or production SLA. Export/backup the database before real financial activity and upgrade if usage or continuity requirements demand it.

## Deployment
Render may host the Node.js API:
- Repository: `lakindusathsara44-bit/Fund-POS`
- Branch: `feature/render-postgres-backend`
- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Health check: `/health`

Set `DATABASE_URL`, `DATABASE_DIRECT_URL`, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_DISPLAY_NAME`, `ALLOWED_ORIGINS` and `NODE_ENV=production` as private environment variables. Run the schema migration once, then run `npm run bootstrap-admin` once. Never commit secrets.

## Current readiness
The Neon project, dedicated application role and all five schema migrations have been provisioned and verified. The API and initial responsive UI are implemented on the feature branch. The implemented campaign/product/expense/cash/report routes and responsive UI are covered by JavaScript syntax checks; five input-validation unit tests pass. Database-backed integration/concurrency tests, production deployment, Head Admin bootstrap and two-device verification remain required before real fundraising records are entered.
