import pg from "pg";

const { Pool, Client } = pg;
const databaseUrl = process.env.DATABASE_URL;
const isWorker = process.env.CLOUDFLARE_WORKER === "1";

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

let pool;
if (isWorker) {
  // Hyperdrive owns the shared connection pool. Create one short-lived pg
  // client per request rather than retaining sockets across Worker isolates.
  const createClient = () => new Client({
    connectionString: databaseUrl,
    application_name: "fund-pos-api"
  });

  pool = {
    async query(...args) {
      const client = createClient();
      await client.connect();
      try {
        return await client.query(...args);
      } finally {
        await client.end();
      }
    },
    async connect() {
      const client = createClient();
      await client.connect();
      let released = false;
      return {
        query: client.query.bind(client),
        async release() {
          if (released) return;
          released = true;
          await client.end();
        }
      };
    }
  };
} else {
  pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    application_name: "fund-pos-api"
  });

  pool.on("error", error => {
    console.error("Unexpected idle PostgreSQL client error:", error.message);
  });
}

export { pool };
