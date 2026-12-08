# Fund-POS API

Node.js/Express API shared by local development and Cloudflare Workers production hosting.

## Production architecture

- **Runtime:** Cloudflare Workers using the supported Node.js HTTP server compatibility layer.
- **Database:** Existing Neon PostgreSQL database `fund_pos`.
- **Database connectivity:** Cloudflare Hyperdrive (`HYPERDRIVE` binding) connected to the Neon direct endpoint; Hyperdrive owns connection pooling.
- **Frontend:** GitHub Pages.
- **Worker URL:** `https://fund-pos-api.lakindus78.workers.dev` (deployed; `/health` reports the database connected).

The Worker entry point is `src/worker.js`; the shared Express application is `src/app.js`. Local Node development continues to use `src/server.js`.

## Local setup

1. Install Node.js 20 or later.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL` to the Neon `fund_pos_app` role's TLS-enabled connection string. This least-privileged role is for routine API queries only.
4. Apply the existing SQL migrations from `../database/migrations` only when setting up a new database. Do not re-run them against the existing production database.
5. Run `npm install` in this directory.
6. For the one-time bootstrap only, set `DATABASE_ADMIN_URL` to a TLS-enabled Neon database-owner connection string, plus `ADMIN_USERNAME`, `ADMIN_PASSWORD` (minimum 12 characters), and `ADMIN_DISPLAY_NAME`. Keep the owner URL out of the Worker and remove it from your local environment after bootstrap. Set `JWT_SECRET` and exact `ALLOWED_ORIGINS` for the API.
7. Run `npm run bootstrap-admin` once to create the single Head Admin, only after confirming that no Head Admin already exists.
8. Run `npm run check`, `npm test`, then `npm start`.

## Cloudflare deployment

The repository is connected to Cloudflare Workers Builds. The build runs `npm run check` and `npm test` from this directory, then deploys with Wrangler using `wrangler.jsonc`.

Required runtime configuration:
- `HYPERDRIVE`: configured in `wrangler.jsonc`; it points to the existing Neon database using the least-privileged `fund_pos_app` role.
- `JWT_SECRET`: Cloudflare Worker secret (at least 32 characters; never commit it).
- `ALLOWED_ORIGINS`: Worker variable containing the exact GitHub Pages origin and local development origins.

Do not put database URLs, passwords, JWT secrets, or Head Admin credentials in GitHub source files or browser JavaScript.

## Operational notes

- Hyperdrive caching is disabled so POS inventory and sales reads are not served from a stale query cache.
- Worker database calls use short-lived `pg` clients; transactions keep one client open until commit/rollback.
- Realtime screens receive authenticated SSE refresh hints every 15 seconds. Data is always reloaded from the authenticated API.
- The Neon database and existing migrations are retained; this migration does not recreate or wipe data.
- A successful deploy alone is not production approval. Complete login, role permissions, product stock, concurrent checkout, reports, realtime, and backup/restore tests before recording real fundraising transactions.
