import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import pg from "pg";
import { router } from "./routes.js";
import { pool } from "./db.js";
import { liveEvents } from "./events.js";

const { Client } = pg;
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const origins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "32kb" }));

app.use("/api/auth/login", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
}));

app.get("/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    next(error);
  }
});

app.use("/api", router);
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found" }));
app.use((error, _req, res, _next) => {
  console.error("API error:", error.message);
  const status = error.message === "Origin not allowed" ? 403 : (Number.isInteger(error.status) ? error.status : (Number.isInteger(error.statusCode) ? error.statusCode : 500));
  res.status(status).json({ error: status < 500 ? error.message : "Something went wrong. Please try again." });
});

const port = Number(process.env.PORT || 10000);
const server = app.listen(port, "0.0.0.0", () => {
  console.log("Fund-POS API listening on port", port);
});

// LISTEN uses a dedicated connection. Notifications are hints; clients refresh
// authoritative data through the authenticated API after each event.
let listener;
let reconnectTimer;
let retryDelay = 1000;
let shuttingDown = false;

function scheduleReconnect() {
  if (shuttingDown || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    connectNotifications();
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, 30000);
}

async function connectNotifications() {
  if (shuttingDown) return;
  const client = new Client({
    connectionString: process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true },
    application_name: "fund-pos-events"
  });
  listener = client;

  client.on("notification", message => {
    if (message.channel === "fund_pos_updates") {
      liveEvents.emit("update", message.payload || "{}");
    }
  });
  client.on("error", error => {
    console.error("PostgreSQL notification listener error:", error.message);
  });
  client.on("end", () => {
    if (listener === client) listener = undefined;
    scheduleReconnect();
  });

  try {
    await client.connect();
    await client.query("LISTEN fund_pos_updates");
    retryDelay = 1000;
    console.log("PostgreSQL notification listener connected");
  } catch (error) {
    console.error("Realtime listener unavailable:", error.message);
    try { await client.end(); } catch {}
    if (listener === client) listener = undefined;
    scheduleReconnect();
  }
}

connectNotifications();

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(signal, "received; closing Fund-POS connections");
  if (reconnectTimer) clearTimeout(reconnectTimer);
  try { if (listener) await listener.end(); } catch {}
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
