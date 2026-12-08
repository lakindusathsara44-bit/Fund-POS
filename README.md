# Fund-POS

A shared fundraising point-of-sale system for **17 Sales Users and one separate Head Admin account** (18 accounts total).

## Current status

The Neon database foundation, core API routes and responsive POS screens are implemented. The API is deployed on Cloudflare Workers + Hyperdrive and connected to the existing Neon PostgreSQL database; the health check confirms database connectivity. The first Head Admin account is not yet provisioned, and authenticated checkout/concurrency tests are still pending. Do not enter real fundraising records until those steps are complete.

## Technology

- Semantic HTML, CSS and Vanilla JavaScript (ES modules)
- GitHub Pages frontend
- Cloudflare Workers + Express API runtime
- Cloudflare Hyperdrive + Neon PostgreSQL
- LKR currency; English default; dark theme default with a light theme option

## Run locally

Open `index.html` in a modern browser, or serve the repository with any static HTTP server. For the API, see [backend setup](./backend/README.md).

## Implementation

See [API endpoints](./docs/API.md), [Neon architecture](./docs/NEON-ARCHITECTURE.md), and [backend deployment instructions](./backend/README.md). Read [instructions.md](./instructions.md) for the full requirements, security rules, database design, testing plan and roadmap.

## Security note

Never commit Neon connection strings, passwords, JWT secrets, access tokens or private environment files. The browser must never connect directly to PostgreSQL; all database access goes through the authenticated API.
