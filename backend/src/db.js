import pg from "pg";

const { Pool, Client } = pg;
let localPool;

function isWorker() {
  return process.env.CLOUDFLARE_WORKER === "1";
}

function databaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required");
  return value;
}

function getLocalPool() {
  if (!localPool) {
    localPool = new Pool({
      connectionString: databaseUrl(),
      ssl: { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      keepAlive: true,
      application_name: "fund-pos-api"
    });
    localPool.on("error", error => {
      console.error("Unexpected idle PostgreSQL client error:", error.message);
    });
  }
  return localPool;
}

function createWorkerClient() {
  // Hyperdrive owns the shared connection pool. Do not retain sockets between
  // Worker requests; create a short-lived pg client for each query/transaction.
  return new Client({
    connectionString: databaseUrl(),
    application_name: "fund-pos-api"
  });
}

export const pool = {
  async query(...args) {
    if (!isWorker()) return getLocalPool().query(...args);
    const client = createWorkerClient();
    await client.connect();
    try {
      return await client.query(...args);
    } finally {
      await client.end();
    }
  },

  async connect() {
    if (!isWorker()) return getLocalPool().connect();
    const client = createWorkerClient();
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
