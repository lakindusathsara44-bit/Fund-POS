# Database

Apply SQL migrations in numeric order. Never edit a migration after production deployment; add a new migration for each later change.

Current migration: migrations/001_initial_schema.sql.

Never store database credentials here or commit secrets.