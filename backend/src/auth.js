import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";
function tokenSecret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
  return value;
}
export function issueToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, tokenSecret(), { expiresIn: "8h", issuer: "fund-pos" });
}
export async function requireAuth(req, res, next) {
  try {
    const header = req.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Authentication required" });
    const claims = jwt.verify(token, tokenSecret(), { issuer: "fund-pos" });
    const result = await pool.query("SELECT id, username, display_name, role, is_active FROM users WHERE id=$1", [claims.sub]);
    const user = result.rows[0];
    if (!user || !user.is_active) return res.status(401).json({ error: "Account is unavailable" });
    req.user = user;
    next();
  } catch { return res.status(401).json({ error: "Invalid or expired session" }); }
}
export function requireAdmin(req, res, next) {
  if (req.user?.role !== "head_admin") return res.status(403).json({ error: "Head Admin access required" });
  next();
}
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);
export const hashPassword = password => bcrypt.hash(password, 12);