import { Router } from "express";
import { pool } from "./db.js";
import { issueToken, requireAuth, requireAdmin, verifyPassword, hashPassword } from "./auth.js";
export const router = Router();

router.post("/auth/login", async (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!username || !password || username.length > 80 || password.length > 200) return res.status(400).json({ error: "Enter your username and password" });
  const result = await pool.query("SELECT id,username,display_name,role,is_active,password_hash FROM users WHERE username=$1", [username]);
  const user = result.rows[0];
  if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) return res.status(401).json({ error: "Incorrect username or password" });
  const { password_hash, ...safeUser } = user;
  res.json({ token: issueToken(user), user: safeUser, expiresIn: 28800 });
});
router.get("/auth/me", requireAuth, (req,res) => res.json({ user:req.user }));

router.get("/dashboard", requireAuth, async (_req,res) => {
  const [totals, inventory, team, sold] = await Promise.all([
    pool.query("SELECT COALESCE((SELECT SUM(total_amount) FROM sales WHERE status='completed'),0)::numeric(12,2) AS gross_sales, COALESCE((SELECT SUM(amount) FROM expenses),0)::numeric(12,2) AS expenses, COALESCE((SELECT team_target FROM campaigns WHERE status='active' LIMIT 1),0)::numeric(12,2) AS team_target, (SELECT COUNT(*) FROM sales WHERE status='completed')::int AS completed_sales"),
    pool.query("SELECT COALESCE(SUM(stock_on_hand),0)::int AS items_remaining FROM products WHERE is_active=true"),
    pool.query("SELECT u.id,u.display_name,COALESCE((SELECT SUM(s.total_amount) FROM sales s WHERE s.seller_id=u.id AND s.status='completed'),0)::numeric(12,2) AS sales_amount,COALESCE((SELECT SUM(si.quantity) FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.seller_id=u.id AND s.status='completed'),0)::int AS items_sold,u.individual_target FROM users u WHERE u.role='sales' AND u.is_active=true ORDER BY sales_amount DESC,u.display_name"),
    pool.query("SELECT COALESCE(SUM(si.quantity),0)::int AS items_sold FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.status='completed'")
  ]);
  const t=totals.rows[0];
  res.json({ totals:{...t,expenses:Number(t.expenses),net_fund:Number(t.gross_sales)-Number(t.expenses),items_sold:sold.rows[0].items_sold,items_remaining:inventory.rows[0].items_remaining},team:team.rows });
});
router.get("/products", requireAuth, async (_req,res) => {
  const r=await pool.query("SELECT id,name,sku,selling_price,stock_on_hand FROM products WHERE is_active=true ORDER BY name");
  res.json({products:r.rows});
});
router.post("/sales", requireAuth, async (req,res) => {
  const items=req.body?.items;
  if(!Array.isArray(items)||items.length<1||items.length>50) return res.status(400).json({error:"A sale must contain between 1 and 50 product lines"});
  try {
    const r=await pool.query("SELECT create_sale($1::jsonb,$2::uuid) AS sale",[JSON.stringify(items),req.user.id]);
    res.status(201).json({sale:r.rows[0].sale});
  } catch(e) { if(e.code==="P0001") return res.status(409).json({error:e.message}); throw e; }
});
router.get("/sales", requireAuth, async (req,res) => {
  const r=await pool.query("SELECT s.id,s.sale_number,s.total_amount,s.status,s.created_at,u.display_name AS seller,COALESCE(json_agg(json_build_object('product',si.product_name_snapshot,'quantity',si.quantity,'unit_price',si.unit_price)) FILTER(WHERE si.id IS NOT NULL),'[]') AS items FROM sales s JOIN users u ON u.id=s.seller_id LEFT JOIN sale_items si ON si.sale_id=s.id WHERE ($1::boolean OR s.seller_id=$2) GROUP BY s.id,u.display_name ORDER BY s.created_at DESC LIMIT 200",[req.user.role==="head_admin",req.user.id]);
  res.json({sales:r.rows});
});
router.post("/admin/users", requireAuth, requireAdmin, async (req,res) => {
  const {username,displayName,password,individualTarget=0}=req.body||{};
  if(!/^[a-z0-9._-]{3,40}$/i.test(username||"")||typeof displayName!=="string"||!displayName.trim()||typeof password!=="string"||password.length<12) return res.status(400).json({error:"Provide a valid username, display name and password (minimum 12 characters)"});
  const c=await pool.query("SELECT COUNT(*)::int AS n FROM users WHERE role='sales'");
  if(c.rows[0].n>=17) return res.status(409).json({error:"The 17 sales accounts are already provisioned"});
  try {
    const r=await pool.query("INSERT INTO users(username,display_name,password_hash,role,individual_target,created_by) VALUES($1,$2,$3,'sales',$4,$5) RETURNING id,username,display_name,role,individual_target",[username.toLowerCase(),displayName.trim(),await hashPassword(password),individualTarget,req.user.id]);
    res.status(201).json({user:r.rows[0]});
  } catch(e) { if(e.code==="23505") return res.status(409).json({error:"That username is already in use"}); throw e; }
});
router.get("/admin/users", requireAuth, requireAdmin, async (_req,res) => {
  const r=await pool.query("SELECT id,username,display_name,role,is_active,individual_target,created_at FROM users ORDER BY role,display_name");
  res.json({users:r.rows});
});
router.patch("/admin/users/:id/status", requireAuth, requireAdmin, async (req,res) => {
  if(typeof req.body?.isActive!=="boolean") return res.status(400).json({error:"isActive must be boolean"});
  const r=await pool.query("UPDATE users SET is_active=$1,updated_at=now() WHERE id=$2 AND role='sales' RETURNING id,username,is_active",[req.body.isActive,req.params.id]);
  if(!r.rowCount) return res.status(404).json({error:"Sales account not found"});
  res.json({user:r.rows[0]});
});