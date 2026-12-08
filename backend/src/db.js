import pg from "pg";
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 8, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000
});
pool.on("error", error => console.error("Unexpected idle PostgreSQL client error", error.message));