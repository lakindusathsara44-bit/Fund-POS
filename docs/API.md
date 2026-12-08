# Fund-POS API reference

Base path: `/api`. Protected routes require `Authorization: Bearer <JWT>`. Tokens expire after eight hours. Public registration is disabled.

## Authentication
- `POST /auth/login` — username/password; returns JWT and safe user profile.
- `GET /auth/me` — current authenticated account.

## Shared Sales and Head Admin
- `GET /campaigns/active` — active campaign.
- `GET /dashboard` — active-campaign totals and team progress.
- `GET /products` — active products and current stock.
- `POST /sales` — create a sale with `{ "requestKey": "UUID", "items": [{ "productId": "UUID", "quantity": 1 }] }`; reuse the same request key for retries. Seller identity and prices come from the authenticated server/database.
- `GET /sales?from=YYYY-MM-DD&to=YYYY-MM-DD` — Head Admin sees all; Sales users see only their own.
- `GET /events` — authenticated SSE refresh hints.

## Head Admin only
- `GET /admin/users`, `POST /admin/users`, `PATCH /admin/users/:id/status`.
- `GET /admin/campaigns`, `POST /admin/campaigns`, `PATCH /admin/campaigns/:id`.
- `POST /admin/products`, `PATCH /admin/products/:id`, `POST /admin/products/:id/stock-adjustments`.
- `GET /admin/expenses`, `POST /admin/expenses`.
- `GET /admin/cash-counts`, `POST /admin/cash-counts`.
- `POST /admin/sales/:id/void` with mandatory reason.
- `GET /admin/reports/summary`, `GET /admin/reports/sales.csv`.
- `GET /admin/activity`.

## Operational endpoints
- `GET /health` checks the database connection.
- Configure CORS with the exact frontend origin(s) in `ALLOWED_ORIGINS`.
- Normal API queries use the Neon pooled connection; PostgreSQL LISTEN/NOTIFY uses the direct connection URL.

## Release gate
This is an implementation foundation, not a production certification. Complete database-backed integration tests for every endpoint, role isolation, concurrent checkout, cash reconciliation, CSV totals and multi-device live refresh before entering real fundraising records. Never place Neon URLs, JWT secrets or Admin passwords in frontend settings or source files.
