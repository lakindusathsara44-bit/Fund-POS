import { httpServerHandler } from "cloudflare:node";
import { app } from "./app.js";

let handlerPromise;

async function getNodeHandler(workerEnv) {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      // Worker bindings are request-scoped: read Hyperdrive and secrets only
      // after a real request enters this handler. The initialization promise also
      // prevents two simultaneous first requests from starting duplicate servers.
      const databaseUrl = workerEnv.HYPERDRIVE?.connectionString;
      const jwtSecret = workerEnv.JWT_SECRET;
      if (!databaseUrl) throw new Error("The HYPERDRIVE binding is not configured");
      if (!jwtSecret || jwtSecret.length < 32) {
        throw new Error("JWT_SECRET must be configured as a Worker secret with at least 32 characters");
      }

      process.env.CLOUDFLARE_WORKER = "1";
      process.env.DATABASE_URL = databaseUrl;
      process.env.JWT_SECRET = jwtSecret;
      process.env.ADMIN_BOOTSTRAP_TOKEN = workerEnv.ADMIN_BOOTSTRAP_TOKEN || "";
      process.env.ALLOWED_ORIGINS = workerEnv.ALLOWED_ORIGINS || "";

      app.listen(3000);
      return httpServerHandler({ port: 3000 });
    })();
  }
  return handlerPromise;
}

export default {
  async fetch(request, workerEnv, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      const body = await request.clone().json().catch(() => ({}));
      const username = String(body?.username || "").trim().toLowerCase().slice(0, 80) || "unknown";
      const ip = request.headers.get("cf-connecting-ip") || "unknown";
      const result = await workerEnv.LOGIN_RATE_LIMITER.limit({ key: ip + ":" + username });
      if (!result.success) {
        return Response.json(
          { error: "Too many login attempts. Please wait before trying again." },
          { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } }
        );
      }
    }
    const handler = await getNodeHandler(workerEnv);
    return handler.fetch(request, workerEnv, ctx);
  }
};
