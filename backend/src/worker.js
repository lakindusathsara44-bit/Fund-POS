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
      process.env.ALLOWED_ORIGINS = workerEnv.ALLOWED_ORIGINS || "";

      app.listen(3000);
      return httpServerHandler({ port: 3000 });
    })();
  }
  return handlerPromise;
}

export default {
  async fetch(request, workerEnv, ctx) {
    const handler = await getNodeHandler(workerEnv);
    return handler.fetch(request, workerEnv, ctx);
  }
};
