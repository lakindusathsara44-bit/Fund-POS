# Fund-POS — Step-by-Step Implementation Instructions

**Purpose:** A shared fundraising POS for 17 individual sales users plus one separate Head Admin account (18 accounts total).
**Priority:** Deliver a reliable MVP quickly. Build in small, testable steps. Do not over-engineer.

## 1. Agreed product requirements

### Owner's requirements
- Support 17 users, each with an individual account.
- Show the current fund / total collected amount.
- Show items sold and items remaining.
- Show each user's own progress and the other 16 users' progress.
- Show total money collected by the team.
- Show each user's sold items, quantities and sales amount.
- Show remaining inventory.
- Keep the system fast and simple to use.

### Additional agreed features
- Team fundraising target and individual targets.
- Team and individual progress bars / percentages.
- Leaderboard.
- Product and inventory management.
- Sales history and daily sales report.
- Expense tracker.
- Cash verification: expected cash vs physically counted cash.
- Activity log for important actions.
- Low-stock indication.
- CSV report export; PDF can be added after MVP.
- Admin and Sales User roles.
- Responsive mobile, tablet and desktop layout.
- English default language; Dark default theme with Light option in Settings.
- LKR currency.
- Offline support only after the online MVP is reliable.

## 2. MVP first — do not delay launch

The first usable version must include:
1. Admin campaign setup, target, products, prices and opening stock.
2. Head Admin provisioning of 17 separate sales accounts.
3. Each user can sign in and record a sale.
4. Stock is validated and reduced safely in the database.
5. Team totals and stock update for all users.
6. Dashboard with fund, sales, stock and progress.
7. Team page with all 17 users' progress.
8. Sales history with seller, items, quantities, date and total.
9. Admin expense entry and cash verification.
10. Audited sale voids and stock corrections. Never silently delete financial records.

Later features: PDF reports, barcode scanning, advanced analytics, offline sale queue, multiple campaigns and accounting integrations.

**Time rule:** Prefer a complete simple feature over a half-built advanced feature. No fake or decorative features.

## 3. Technology and repository rules

- Frontend: semantic HTML, CSS and Vanilla JavaScript (ES modules).
- Backend/database: Neon PostgreSQL, accessed only through the Node.js API.
- Authentication: Node.js API with bcrypt password hashes and signed JWT sessions.
- Live updates: PostgreSQL LISTEN/NOTIFY delivered by the API through authenticated Server-Sent Events (SSE), with polling fallback.
- Hosting: Render Web Service may host the Node.js API; Neon hosts PostgreSQL.
- Version control: GitHub.
- Keep the first version static and easy to deploy. Do not introduce React, a build system, Railway, Netlify or another backend unless the owner approves the change.

Suggested structure:

    /
    ├── index.html
    ├── assets/
    │   ├── css/styles.css
    │   ├── js/
    │   │   ├── app.js
    │   │   ├── config.js
    │   │   ├── api-client.js
    │   │   ├── auth.js
    │   │   ├── dashboard.js
    │   │   ├── sales.js
    │   │   ├── inventory.js
    │   │   ├── team.js
    │   │   ├── reports.js
    │   │   └── settings.js
    │   └── icons/
    ├── database/
    │   ├── migrations/001_initial_schema.sql
    │   └── seed/development_seed.sql
    ├── docs/SETUP.md
    ├── instructions.md
    └── README.md

Keep modules focused. Create files when implementing their functionality, not as empty placeholders.

## 4. Roles and permissions

### Admin
- Configure campaign name, dates and team target.
- Create / invite, disable and manage 17 sales accounts.
- Set display names and individual targets.
- Add, edit and deactivate products.
- Set selling prices and opening stock.
- View all sales, users, expenses, cash counts and reports.
- Record stock adjustments and void sales with a mandatory reason.
- Export reports and review activity logs.

### Sales User
- Sign in to their own username/password account.
- Record sales under their own authenticated identity.
- View their own sales and progress.
- View team progress and leaderboard.
- View products and remaining stock.
- Cannot change prices, opening stock, another user's sales, expenses, campaign targets or roles.

The single Head Admin account is separate from the 17 sales-user accounts. Total provisioned accounts: 18. Do not use a shared login. Never store plaintext passwords. Use the Fund-POS API authentication and Admin-provisioned accounts. A disabled user must lose access without losing historical sales.

## 5. Core screens

### 5.1 Sign-in
- Username/password sign-in, validation, clear errors and sign-out.
- No public self-registration; Admin provisions accounts.

### 5.2 Dashboard
Show:
- Total Collected: sum of valid sales (gross sales revenue).
- Total Expenses.
- Net Fund: total collected minus expenses.
- Team Target and clearly labelled progress.
- Items Sold and Items Remaining.
- Active Sales Users.
- Team progress bar, recent sales, low-stock items and top performers.

Do not call sales revenue profit. Keep opening cash, sales, expenses and physical cash distinct. Label each metric clearly.

### 5.3 New Sale / POS
- Search/select product, show price and available quantity.
- Multi-item cart, quantity controls, subtotal and total.
- Confirmation before saving.
- Seller identity comes from the signed-in session.
- Prevent double submissions.
- Show clear success and failure messages.
- Never trust a client-submitted price or seller ID.

### 5.4 Inventory
For each product show name, optional SKU, selling price, opening quantity, quantity sold, quantity remaining and stock status.

Formula: Remaining stock = opening stock + approved additions - valid sold quantity - approved removals.

Every stock change must have an actor and reason.

### 5.5 Team Progress
Show all 17 users:
- Display name.
- Items sold (quantity).
- Sales amount.
- Individual target and progress.
- Rank.

All signed-in users can see team progress. Highlight the current user's row. Default leaderboard ranking is sales amount, highest first. Label the metric; do not mix amount and quantity rankings.

### 5.6 Sales History
Show date/time, sale reference, seller, items, quantities, total and status. Add date and seller filters. Admin can void a sale with a mandatory reason. A voided sale stays in history but is excluded from valid sales totals; stock is restored exactly once through a trusted database transaction.

### 5.7 Expenses
Admin-only fields: date, description, amount, recorded by and optional note. Show total expenses and net fund. Expense corrections must be audited.

### 5.8 Cash Verification
Admin records:
- Expected cash = opening cash + cash sales - cash refunds / payouts recorded in the system.
- Actual counted cash.
- Difference (surplus / shortage).
- Counted by, timestamp and optional explanation.

Never alter sales to force cash totals to match. Discrepancies require review.

### 5.9 Reports and Activity Log
- Daily and campaign sales totals.
- Sales by user.
- Product quantities sold and remaining.
- Expenses and net fund.
- Cash reconciliation history.
- CSV export with clear headings.
- Audit important actions: sales, voids, stock adjustments, expense changes, cash counts and account changes.

Never expose passwords, tokens or secret keys in logs or exports.

### 5.10 Settings
- Dark / Light theme.
- English default language.
- LKR currency display.
- Profile display name.
- Admin-only campaign settings.
- Sign out.

## 6. Database design

Create SQL migrations under database/migrations. Use UUID primary keys, foreign keys, timestamps and appropriate numeric types.

### users
- id UUID primary key.
- username unique and required.
- display_name and password_hash required.
- role constrained to head_admin or sales.
- is_active boolean default true.
- individual_target numeric(12,2) default 0.
- created_by references users(id); created_at and updated_at.

### campaigns
- id UUID primary key.
- name text not null.
- team_target numeric(12,2) default 0.
- opening_cash numeric(12,2) default 0.
- starts_at and ends_at nullable.
- status: draft / active / completed.
- created_at and updated_at.
Only one active campaign is required for MVP.

### products
- id UUID primary key.
- name text not null.
- sku text nullable, unique when supplied.
- selling_price numeric(12,2) not null, check >= 0.
- is_active boolean default true.
- created_at and updated_at.

### stock_movements
- id UUID primary key.
- product_id UUID references products.
- movement_type: opening / addition / removal / sale / sale_void.
- quantity integer, non-zero, with a documented sign convention.
- reason text nullable.
- reference_id UUID nullable (sale or adjustment).
- created_by UUID references users(id).
- created_at.
Use a ledger and trusted functions. Never update stock from browser-only state.

### sales
- id UUID primary key.
- sale_number unique human-readable reference.
- seller_id UUID references users(id).
- campaign_id UUID references campaigns.
- total_amount numeric(12,2) not null.
- status: completed / voided.
- created_at.
- voided_at, voided_by and void_reason nullable.

### sale_items
- id UUID primary key.
- sale_id UUID references sales.
- product_id UUID references products.
- product_name_snapshot text not null.
- unit_price numeric(12,2) not null.
- quantity integer not null, check > 0.
- line_total numeric(12,2) not null.
Store product name and unit price snapshots so later product edits do not rewrite sales history.

### expenses
- id UUID primary key.
- campaign_id UUID references campaigns.
- description text not null.
- amount numeric(12,2) not null, check > 0.
- expense_date date not null.
- created_by UUID references users(id).
- created_at.
Preserve an audit trail for edits or reversals.

### cash_counts
- id UUID primary key.
- campaign_id UUID references campaigns.
- expected_amount, counted_amount and difference numeric(12,2) not null.
- note text nullable.
- counted_by UUID references users(id).
- created_at.

### activity_logs
- id UUID primary key.
- actor_id UUID references users(id).
- action and entity_type text not null.
- entity_id UUID nullable.
- details JSONB not null default empty object.
- created_at.
Important logs are written by trusted database functions. Users cannot edit or delete logs.

### Data rules
- Use numeric/decimal for money, never floating-point money.
- Validate quantities and prices in the database.
- Derive totals from valid sales, sale items, stock movements and expenses.
- Do not trust totals from the browser.
- Use database views for dashboard aggregates where appropriate.
- Use database transactions for every sale, void and stock adjustment.
- Add indexes for foreign keys and common filters.
- Database timestamps are authoritative.

## 7. Security and simultaneous sales — launch blockers

This is a multi-user financial application. server-side authorization and database permissions and stock correctness are mandatory.

1. Keep PostgreSQL reachable only from the backend; do not expose a browser-facing database API.
2. Use a least-privilege Neon application role scoped to the Fund-POS database; do not use the project owner role for routine API queries.
3. Sales users may read team dashboard data but can create sales only as themselves through a trusted database function.
4. Only Admin can manage accounts, products, prices, targets, expenses, cash counts, stock adjustments and voids.
5. Prevent users from directly changing role, seller ID, sale status, totals or stock movements.
6. Never put the database credentials in browser code, GitHub or client-side configuration.
7. The browser must never receive DATABASE_URL, a database password, or a direct PostgreSQL connection. All data access goes through the authenticated API.
8. Hidden buttons are not security; enforce permissions in PostgreSQL.
9. Implement a trusted database function such as create_sale(cart_items jsonb) that:
   - Receives the actor UUID from the authenticated API session; the API never accepts a seller UUID from the browser.
   - Verifies the profile is active and has the sales role.
   - Validates active campaign and products.
   - Locks relevant stock rows, or uses an equivalent safe atomic stock-ledger strategy.
   - Checks sufficient stock for every cart item.
   - Gets authoritative prices from the products table.
   - Inserts sale and sale items.
   - Inserts stock movement records.
   - Calculates totals in the database.
   - Writes an activity log.
   - Commits all steps together or rolls all of them back.
10. If two users attempt to buy the final unit simultaneously, exactly one succeeds. The other receives a clear out-of-stock error.
11. Implement an Admin-only void function that atomically marks a sale voided, restores stock once, records the reason and writes an audit log. Prevent double voids.
12. Test server-side authorization and database permissions and database functions with separate Admin and Sales accounts.

## 8. UI / UX requirements

- Modern, clean POS interface; dark by default.
- High contrast and readable text in both themes.
- Responsive; prioritize phone usability.
- Large touch-friendly checkout controls.
- New Sale action is easy to reach.
- Clear loading, empty, success and error states.
- Confirm destructive and financial actions.
- No useless banners, fake statistics or decorative non-functional elements.
- Never present sample data as real campaign data.
- Accessible labels, keyboard navigation and visible focus.
- Format money consistently, e.g. Rs. 1,250.00.
- Explain target exceeded if progress is above 100%.

## 9. Step-by-step build plan

Complete in order. Verify each step before moving forward.

### Step 1 — Repository foundation
- Inspect the repository and confirm the default branch.
- Create the minimal static project structure.
- Add README with purpose and setup overview.
- Keep this instructions.md as the implementation source of truth.
- Add .gitignore for local secrets, environment files and editor artifacts.
- Done when the project opens locally and structure is clear.

### Step 2 — Neon PostgreSQL project and schema
- Use the dedicated Neon project `fund-pos` in Singapore and its `fund_pos` database.
- Add initial SQL migration for tables, constraints, indexes and helper functions.
- Keep PostgreSQL private to the API; use a dedicated least-privilege application role and never expose database credentials to the browser.
- Add development-only seed data, clearly marked as fake.
- Done when migrations apply cleanly and the schema can be inspected through the Neon database connection.

### Step 3 — Authentication and roles
- Configure the Fund-POS API authentication.
- Bootstrap exactly one Head Admin securely using private Render environment variables.
- Add Head Admin-only provisioning for exactly 17 Sales accounts; enforce the limit in PostgreSQL.
- Implement profile loading, session persistence, sign-in and sign-out.
- Test disabled accounts and role restrictions.
- Done when Admin and Sales users see only permitted data and actions.

### Step 4 — Design system and app shell
- Build responsive navigation and page layout.
- Add dark and light themes.
- Add reusable cards, tables, forms, dialogs, status labels and notifications.
- Verify contrast in both themes.
- Done when usable on mobile and desktop.

### Step 5 — Products and inventory
- Build Admin product management.
- Implement opening stock and audited stock adjustments.
- Build inventory list with sold and remaining quantities.
- Done when totals match the stock movement ledger.

### Step 6 — POS checkout
- Build product selection, cart, quantity controls and confirmation.
- Implement the trusted atomic database sale function.
- Add duplicate-submit protection and useful error handling.
- Test insufficient stock and simultaneous checkout.
- Done when two users cannot sell the same final unit.

### Step 7 — Dashboard and live updates
- Build team totals, fund summary, item counts and progress.
- Add Realtime subscriptions with safe refresh fallback.
- Recalculate authoritative figures from the database.
- Done when one user's sale updates other users' views, or the refresh fallback works.

### Step 8 — Team progress and leaderboard
- Show all 17 users, sold quantity, sales amount and target progress.
- Highlight the signed-in user's row.
- Sort by the documented leaderboard metric.
- Done when team figures reconcile with valid sales.

### Step 9 — History, expenses and cash verification
- Build sales history and filters.
- Add Admin-only void flow with mandatory reason.
- Add expenses and cash counts.
- Show expected, counted and difference.
- Done when voiding restores stock exactly once and totals reconcile.

### Step 10 — Reports and activity log
- Build daily and campaign reports.
- Add CSV exports.
- Show audit records.
- Done when exported totals match dashboard and database.

### Step 11 — Full testing
Test:
- Admin and Sales sign-in.
- 17 sales accounts can be managed.
- Unauthorized users cannot access Admin actions or mutate protected data.
- User cannot create a sale as another user.
- Zero, negative, fractional or excessive quantities are rejected.
- Product price changes do not rewrite old sales.
- Out-of-stock and simultaneous checkout.
- Double tap / retry does not create duplicate sales.
- Voiding restores stock exactly once.
- Expenses affect net fund, not gross sales.
- Cash difference is correct.
- Realtime and refresh fallback.
- Mobile layout and theme readability.
- Empty states and database/network errors.
- CSV totals and date filters.

Use fake accounts and products during development, never real fundraising data.

### Step 12 — Deploy and hand over
- Deploy the Node.js API on the approved Render Web Service; keep Neon DATABASE_URL in private server-side environment variables.
- Configure the API URL and secure Neon DATABASE_URL and JWT_SECRET as private server-side environment variables; never expose them to the browser.
- Confirm no secret keys are committed.
- Add production setup steps in docs/SETUP.md.
- Create the first Admin and 17 sales accounts securely.
- Enter real campaign target, products, prices and opening stock only after verification.
- Test the live site from two separate devices/browsers.
- Done when a sale entered on one device appears correctly on another.

## 10. Definition of Done

- [ ] 17 individual sales accounts plus Admin work.
- [ ] All users share one consistent cloud database.
- [ ] Sales are attributed to the authenticated user.
- [ ] Concurrent sales cannot reduce stock below zero.
- [ ] Dashboard totals reconcile with the sales ledger.
- [ ] Sold and remaining item counts are correct.
- [ ] Individual and team progress are correct.
- [ ] Expenses and net fund are distinct from gross sales.
- [ ] Cash verification shows expected, counted and difference.
- [ ] Financial corrections are audited.
- [ ] API role checks and least-privilege database grants are enabled and tested.
- [ ] No database password, connection string, JWT secret or other secret is exposed.
- [ ] Mobile and desktop layouts are usable.
- [ ] Dark and light themes are readable.
- [ ] CSV report matches database totals.
- [ ] Production deployment is tested from separate devices.

## 11. Rules for contributors and AI coding agents

- Read this file before implementation changes.
- Inspect existing files before replacing or deleting anything.
- Do not assume the repository contains a working app; verify its contents first.
- Implement one step at a time and report exactly which files changed.
- Do not claim a feature is complete unless implemented and tested.
- Do not invent Render credentials or commit secrets.
- Never weaken server-side authorization and database permissions to make a feature appear to work.
- Never use browser-only calculations as the source of truth for money or stock.
- Never silently delete financial history.
- Avoid unnecessary frameworks, services, banners and dependencies.
- Keep the app deployable as a static frontend plus a Node.js API; Render may host the API and Neon hosts PostgreSQL.
- If a requirement conflicts with this document, explain the conflict before changing architecture.
- After each step, run available checks and record the result in handover notes.

**Build priority:** sales correctness, stock safety, user attribution and shared totals first; visual polish second; advanced features last.
