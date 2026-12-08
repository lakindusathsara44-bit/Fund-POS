import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";
import { app } from "./app.js";

if (!env.HYPERDRIVE?.connectionString) {
  throw new Error("The HYPERDRIVE binding is not configured");
}
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured as a Worker secret with at least 32 characters");
}

// Populate configuration before the first request. Database and JWT modules
// read these values lazily so the same application also works in local Node.
process.env.CLOUDFLARE_WORKER = "1";
process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
process.env.JWT_SECRET = env.JWT_SECRET;
process.env.ALLOWED_ORIGINS = env.ALLOWED_ORIGINS || "";

app.listen(3000);
export default httpServerHandler({ port: 3000 });
