import { env } from "cloudflare:workers";
import { httpServerHandler } from "cloudflare:node";

if (!env.HYPERDRIVE?.connectionString) {
  throw new Error("The HYPERDRIVE binding is not configured");
}
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured as a Worker secret with at least 32 characters");
}

// Existing Express modules are shared with the local Node.js development
// server. Populate their configuration before importing the application.
process.env.CLOUDFLARE_WORKER = "1";
process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
process.env.JWT_SECRET = env.JWT_SECRET;
process.env.ALLOWED_ORIGINS = env.ALLOWED_ORIGINS || "";
process.env.NODE_ENV = "production";

const { app } = await import("./app.js");
app.listen(3000);

export default httpServerHandler({ port: 3000 });
