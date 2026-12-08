import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { app } from "./app.js";

if (!env.HYPERDRIVE?.connectionString) {
  throw new Error("The HYPERDRIVE binding is not configured");
}
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured as a Worker secret with at least 32 characters");
}

process.env.CLOUDFLARE_WORKER = "1";
process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
process.env.JWT_SECRET = env.JWT_SECRET;
process.env.ALLOWED_ORIGINS = env.ALLOWED_ORIGINS || "";

let nodeHandler;
export default {
  async fetch(request, workerEnv, ctx) {
    // Lazily initialize the Node HTTP bridge inside a request. Workers reject
    // timers, network I/O and random generation during module evaluation.
    if (!nodeHandler) {
      app.listen(3000);
      nodeHandler = httpServerHandler({ port: 3000 });
    }
    return nodeHandler.fetch(request, workerEnv, ctx);
  }
};
