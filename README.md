# Fund-POS

A shared fundraising point-of-sale system for **17 Sales Users and one separate Head Admin account** (18 accounts total).

## Current status

The Neon database foundation, core API routes and initial responsive POS screens are implemented on the feature branch. The API is not deployed yet; do not enter real fundraising records until deployment, Head Admin bootstrap and full integration/security tests are complete.

## Technology

- Semantic HTML, CSS and Vanilla JavaScript (ES modules)
- Neon PostgreSQL + Node.js/Express API
- GitHub Pages hosting
- LKR currency; English default; dark theme default with a light theme option

## Run locally

Open `index.html` in a modern browser, or serve the repository with any static HTTP server. No build step is required.

## Implementation

See [API endpoints](./docs/API.md) and [Neon architecture](./docs/NEON-ARCHITECTURE.md). Read [instructions.md](./instructions.md) for the full requirements, security rules, database design, testing plan and step-by-step roadmap.

## Security note

Never commit Neon connection strings, passwords, JWT secrets, access tokens or private environment files. The browser must never connect directly to PostgreSQL; all database access goes through the authenticated API.
