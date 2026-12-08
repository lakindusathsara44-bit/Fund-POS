# Database

Fund-POS uses Neon PostgreSQL. The production database project is named `fund-pos`, with database `fund_pos` and default branch `main`.

Apply SQL migrations in numeric order using the Neon SQL Editor or a secure PostgreSQL client. Record each applied migration in `schema_migrations`. Never edit a migration after it has been applied to a shared database; add a new migration for each later change.

Applied migrations:
- `migrations/001_initial_schema.sql` — core users, campaigns, products, sales, stock ledger, expenses, cash counts, audit log, sale/void functions and the 17-account cap.
- `migrations/002_campaign_linked_finance.sql` — links expenses and cash counts to campaigns and validates cash-count arithmetic.
- `migrations/003_application_role_hardening.sql` — restricts the API role and protects sale/void functions.
- `migrations/004_stock_ledger_insert.sql` — allows append-only stock ledger entries while denying updates/deletes.
- `migrations/005_idempotent_checkout.sql` — adds a unique checkout request key and safe retry handling.

All five migrations are applied to the current Neon `fund_pos` database and recorded in `schema_migrations`.

The API connects using a dedicated least-privilege application role. Never use the project owner credentials for routine application queries. Never store connection strings or passwords in this folder, GitHub, browser JavaScript, or public logs.
