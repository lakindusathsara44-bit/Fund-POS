# Architecture migration notice

Fund-POS no longer uses Render-managed PostgreSQL. The selected database is Neon PostgreSQL.

See [NEON-ARCHITECTURE.md](./NEON-ARCHITECTURE.md) for the current architecture, connection policy, security model and deployment configuration. Render may still host the Node.js API, but it must connect to Neon using a private server-side `DATABASE_URL`.
