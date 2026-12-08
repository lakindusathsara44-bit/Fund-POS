import fs from "node:fs";
import path from "node:path";

const root = path.resolve("node_modules");
let patched = 0;

function patchPackage(directory) {
  const manifest = path.join(directory, "package.json");
  if (!fs.existsSync(manifest)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
    if (pkg.name !== "iconv-lite" || !pkg.browser || typeof pkg.browser !== "object") return;
    delete pkg.browser["./lib/streams"];
    delete pkg.browser["./lib/extend-node"];
    if (Object.keys(pkg.browser).length === 0) delete pkg.browser;
    fs.writeFileSync(manifest, JSON.stringify(pkg, null, 2) + "\n");
    patched += 1;
  } catch (error) {
    console.warn("Could not patch iconv-lite manifest:", error.message);
  }
}

function scanModules(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(directory, entry.name);
    if (entry.name === "iconv-lite") patchPackage(full);
    if (entry.name.startsWith("@")) scanModules(full);
    const nested = path.join(full, "node_modules");
    if (fs.existsSync(nested)) scanModules(nested);
  }
}

scanModules(root);
console.log("Cloudflare Node compatibility: patched", patched, "iconv-lite package(s)");
