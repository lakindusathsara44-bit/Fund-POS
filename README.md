# Fund-POS

A shared fundraising point-of-sale system for **17 Sales Users and one separate Head Admin account** (18 accounts total).

## Current status

The repository foundation is ready. The live application is not connected to a database yet, so authentication, sales, inventory and shared financial totals are intentionally not simulated.

## Technology

- Semantic HTML, CSS and Vanilla JavaScript (ES modules)
- Render PostgreSQL PostgreSQL, Auth and Realtime (next implementation stage)
- GitHub Pages hosting
- LKR currency; English default; dark theme default with a light theme option

## Run locally

Open `index.html` in a modern browser, or serve the repository with any static HTTP server. No build step is required.

## Implementation

Read [instructions.md](./instructions.md) for the full requirements, security rules, database design, testing plan and step-by-step roadmap.

## Security note

Never commit Render PostgreSQL service-role keys, passwords, access tokens or private environment files. The browser must only use the Render PostgreSQL publishable/anon key with Row Level Security enabled.
