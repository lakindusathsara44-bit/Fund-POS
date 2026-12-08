# Fund-POS — Render architecture

## Chosen stack
- Frontend: static HTML/CSS/Vanilla JavaScript.
- API: Node.js + Express web service on Render.
- Database: Render-managed PostgreSQL.
- Authentication: application-managed username/password, bcrypt hashes and signed 8-hour JWTs. Public registration is disabled.
- Live updates: PostgreSQL LISTEN/NOTIFY delivered by the API through authenticated Server-Sent Events (SSE), with polling fallback. Every reconnect refreshes authoritative data from PostgreSQL.
- Hosting: Render Web Service.

## Account model
Exactly one Head Admin and up to 17 Sales accounts. The Head Admin is bootstrapped once through private environment variables and a one-time setup command. The database prevents a second Head Admin. Head Admin provisions Sales accounts.

## Render environment variables
DATABASE_URL, JWT_SECRET (random value of at least 32 characters), ADMIN_USERNAME, ADMIN_PASSWORD (at least 12 characters), ALLOWED_ORIGINS (exact origins, comma-separated), NODE_ENV=production. Never commit secrets.

## Security controls
- Passwords use bcrypt with 12 rounds.
- Login is rate-limited; Helmet headers; JSON body limit.
- Every authenticated request reloads the user and active status from PostgreSQL.
- Role checks run on the server. Sales users cannot manage accounts or read another user's sales history.
- Seller identity comes from the verified session, never the submitted request.
- create_sale locks product rows in stable order, validates stock and authoritative prices, and writes sale, items, stock, ledger and audit entries atomically.
- Sale voiding is a separate Admin-only database function and restores stock once.
- Use HTTPS publicly and Render's internal database connection.

## Realtime
PostgreSQL NOTIFY is transaction-aware. The API should LISTEN on fund_pos_updates and forward compact events to authenticated SSE clients. Events are hints, not financial truth; clients re-fetch totals from PostgreSQL. Reconnect and polling fallback are required because Free services sleep and disconnect.

## Free plan warning
Render Free web services use 512 MB RAM, sleep after 15 idle minutes and can take about one minute to wake. Free Postgres has 1 GB storage, expires after 30 days, has no backups and no managed connection pooling. Free is for development only, never real fundraising records. Use paid persistent Postgres and configure backups before production.

## Initial deployment
Create a Render Web Service from feature/render-postgres-backend:
- Root directory: backend
- Runtime: Node
- Build command: npm install
- Start command: npm start
- Health check: /health

Create the database only after selecting a plan. Never use a 30-day Free database for real financial records.