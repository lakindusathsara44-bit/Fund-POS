import express from "express";
import helmet from "helmet";
import cors from "cors";
import { router } from "./routes.js";
import { pool } from "./db.js";

export const app = express();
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

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
app.use("/api/auth/login", (req, res, next) => {
  const now = Date.now();
  const key = req.ip || req.get("cf-connecting-ip") || "unknown";
  let entry = loginAttempts.get(key);
  if (!entry || now - entry.startedAt >= LOGIN_WINDOW_MS) {
    entry = { startedAt: now, count: 0 };
  }
  if (entry.count >= 10) {
    res.set("Retry-After", String(Math.max(1, Math.ceil((entry.startedAt + LOGIN_WINDOW_MS - now) / 1000))));
    return res.status(429).json({ error: "Too many login attempts. Please wait before trying again." });
  }
  entry.count += 1;
  loginAttempts.set(key, entry);
  if (loginAttempts.size > 4096) {
    for (const [ip, attempt] of loginAttempts) {
      if (now - attempt.startedAt >= LOGIN_WINDOW_MS) loginAttempts.delete(ip);
    }
  }
  next();
});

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

