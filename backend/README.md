# Fund-POS API

Node.js/Express API for Fund-POS. Requires PostgreSQL.

## Local setup
1. Copy .env.example to .env and fill local development values.
2. Create PostgreSQL and apply database/migrations/001_initial_schema.sql from the repository root.
3. Run npm install inside backend.
4. Configure the initial Head Admin privately using the bootstrap step (not yet implemented).
5. Run npm start.

Never commit .env or production credentials.