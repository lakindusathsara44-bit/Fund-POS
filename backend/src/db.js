import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

export const pool = new Pool({
  connectionString: databaseUrl,
  // Neon requires TLS. Keep certificate verification enabled.
  ssl: { rejectUnauthorized: true },
  // Keep connection usage conservative on the Neon Free plan.
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  keepAlive: true,
  application_name: "fund-pos-api"
});

pool.on("error", error => {
  console.error("Unexpected idle PostgreSQL client error:", error.message);
});
