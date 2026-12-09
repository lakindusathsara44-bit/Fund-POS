import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { pool } from "./db.js";
import { issueToken, requireAuth, requireAdmin, verifyPassword, hashPassword } from "./auth.js";
import { isValidUsername, isValidMoney, isValidQuantity, isValidDate, isValidUuid } from "./validation.js";

export const router = Router();
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const money = value => Number(value).toFixed(2);
const validDate = isValidDate;
const csvCell = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.release();
  }
}

router.get("/setup/status", asyncRoute(async (_req, res) => {
  const result = await pool.query("SELECT EXISTS(SELECT 1 FROM users WHERE role='head_admin') AS initialized");
  res.set("Cache-Control", "no-store");
  res.json({ needsSetup: !result.rows[0].initialized });
}));

router.post("/setup/initial-admin", asyncRoute(async (req, res) => {
  const expected = process.env.ADMIN_BOOTSTRAP_TOKEN || "";
  const supplied = String(req.body?.setupKey || "");
  const suppliedBytes = Buffer.from(supplied, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (!expected || suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) {
    return res.status(403).json({ error: "Invalid setup key" });
  }
  const { username, displayName, password } = req.body || {};
  if (!isValidUsername(username) || typeof displayName !== "string" || !displayName.trim() ||
      displayName.trim().length > 100 || typeof password !== "string" ||
      password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    return res.status(400).json({ error: "Enter a valid username, display name and password (12-72 UTF-8 bytes)" });
  }
  try {
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      "SELECT public.bootstrap_first_head_admin($1,$2,$3,$4) AS username",
      [supplied, username.toLowerCase(), displayName.trim(), passwordHash]
    );
    res.status(201).set("Cache-Control", "no-store").json({ created: true, username: result.rows[0].username });
  } catch (error) {
    if (error.code === "P0001" || error.code === "23505") {
      return res.status(409).json({ error: error.message || "Initial setup is no longer available" });
    }
    throw error;
  }
}));

router.post("/auth/login", asyncRoute(async (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!username || !password || username.length > 80 || password.length > 200) {
    return res.status(400).json({ error: "Enter your username and password" });
  }
  const result = await pool.query(
    "SELECT id,username,display_name,role,is_active,password_hash FROM users WHERE username=$1",
    [username]
  );
  const user = result.rows[0];
  if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) {
    return res.status(401).json({ error: "Incorrect username or password" });
  }
  const { password_hash, ...safeUser } = user;
  res.json({ token: issueToken(user), user: safeUser, expiresIn: 28800 });
}));

router.get("/auth/me", requireAuth, (req, res) => res.json({ user: req.user }));

router.get("/events", requireAuth, (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  res.write("event: connected\ndata: {}\n\n");
  // Hyperdrive uses transaction pooling, so PostgreSQL LISTEN/NOTIFY is not
  // used here. Send a lightweight refresh hint periodically; clients reconnect
  // automatically and refresh authoritative data through authenticated APIs.
  const heartbeat = setInterval(() => {
    res.write("event: update\ndata: {}\n\n");
  }, 15000);
  req.on("close", () => clearInterval(heartbeat));
});

router.get("/campaigns/active", requireAuth, asyncRoute(async (_req, res) => {
  const result = await pool.query(
    "SELECT id,name,team_target,opening_cash,status,starts_at,ends_at FROM campaigns WHERE status='active' LIMIT 1"
  );
  res.json({ campaign: result.rows[0] || null });
}));

router.get("/dashboard", requireAuth, asyncRoute(async (req, res) => {
  const campaign = await pool.query("SELECT id,name,team_target,opening_cash FROM campaigns WHERE status='active' LIMIT 1");
  const active = campaign.rows[0];
  if (!active) {
    const [users, inventory, team] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS active_users FROM users WHERE role='sales' AND is_active=true"),
      pool.query("SELECT COALESCE(SUM(stock_on_hand),0)::int AS items_remaining FROM products WHERE is_active=true"),
      pool.query("SELECT id,display_name,0::numeric(12,2) AS sales_amount,0::int AS items_sold,individual_target FROM users WHERE role='sales' AND is_active=true ORDER BY display_name")
    ]);
    return res.json({
      campaign: null,
      totals: { gross_sales: 0, expenses: 0, net_fund: 0, team_target: 0, progress_percent: 0, completed_sales: 0, items_sold: 0, items_remaining: inventory.rows[0].items_remaining, active_users: users.rows[0].active_users },
      team: team.rows,
      personal: req.user.role === "sales" ? {
        sales_amount: "0.00",
        items_sold: 0,
        individual_target: team.rows.find(row => row.id === req.user.id)?.individual_target ?? "0.00",
        progress_percent: 0,
        completed_sales: 0
      } : null
    });
  }
  const [totals, inventory, team, sold, users] = await Promise.all([
    pool.query(
      "SELECT COALESCE((SELECT SUM(total_amount) FROM sales WHERE campaign_id=$1 AND status='completed'),0)::numeric(12,2) AS gross_sales, COALESCE((SELECT SUM(amount) FROM expenses WHERE campaign_id=$1),0)::numeric(12,2) AS expenses, $2::numeric(12,2) AS team_target, (SELECT COUNT(*) FROM sales WHERE campaign_id=$1 AND status='completed')::int AS completed_sales",
      [active.id, active.team_target]
    ),
    pool.query("SELECT COALESCE(SUM(stock_on_hand),0)::int AS items_remaining FROM products WHERE is_active=true"),
    pool.query(
      "SELECT u.id,u.display_name,COALESCE((SELECT SUM(s.total_amount) FROM sales s WHERE s.seller_id=u.id AND s.campaign_id=$1 AND s.status='completed'),0)::numeric(12,2) AS sales_amount,COALESCE((SELECT SUM(si.quantity) FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.seller_id=u.id AND s.campaign_id=$1 AND s.status='completed'),0)::int AS items_sold,(SELECT COUNT(*)::int FROM sales s WHERE s.seller_id=u.id AND s.campaign_id=$1 AND s.status='completed') AS completed_sales,u.individual_target FROM users u WHERE u.role='sales' AND u.is_active=true ORDER BY sales_amount DESC,u.display_name",
      [active.id]
    ),
    pool.query("SELECT COALESCE(SUM(si.quantity),0)::int AS items_sold FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.campaign_id=$1 AND s.status='completed'", [active.id]),
    pool.query("SELECT COUNT(*)::int AS active_users FROM users WHERE role='sales' AND is_active=true")
  ]);
  const t = totals.rows[0];
  const gross = Number(t.gross_sales);
  const expenses = Number(t.expenses);
  const target = Number(t.team_target);
  res.json({
    campaign: active,
    totals: {
      gross_sales: money(gross),
      expenses: money(expenses),
      net_fund: money(gross - expenses),
      team_target: money(target),
      progress_percent: target > 0 ? Math.round(gross / target * 10000) / 100 : 0,
      completed_sales: t.completed_sales,
      items_sold: sold.rows[0].items_sold,
      items_remaining: inventory.rows[0].items_remaining,
      active_users: users.rows[0].active_users
    },
    team: team.rows,
    personal: req.user.role === "sales" ? (() => {
      const row = team.rows.find(item => item.id === req.user.id);
      if (!row) return null;
      const amount = Number(row.sales_amount);
      const target = Number(row.individual_target);
      return {
        sales_amount: money(amount),
        items_sold: row.items_sold,
        individual_target: money(target),
        progress_percent: target > 0 ? Math.round(amount / target * 10000) / 100 : 0,
        completed_sales: row.completed_sales
      };
    })() : null
  });
}));

router.get("/products", requireAuth, asyncRoute(async (req, res) => {
  const includeInactive = req.user.role === "head_admin" && req.query.includeInactive === "true";
  const result = await pool.query(
    "SELECT id,name,sku,selling_price,stock_on_hand,is_active,created_at FROM products WHERE ($1::boolean OR is_active=true) ORDER BY is_active DESC,name",
    [includeInactive]
  );
  res.json({ products: result.rows });
}));

router.post("/sales", requireAuth, asyncRoute(async (req, res) => {
  const items = req.body?.items;
  const requestKey = req.body?.requestKey;
  if (!isValidUuid(requestKey)) return res.status(400).json({ error: "A valid checkout request key is required" });
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
    return res.status(400).json({ error: "A sale must contain between 1 and 50 product lines" });
  }
  try {
    const result = await pool.query("SELECT create_sale($1::jsonb,$2::uuid,$3::uuid) AS sale", [JSON.stringify(items), req.user.id, requestKey]);
    res.status(201).json({ sale: result.rows[0].sale });
  } catch (error) {
    if (error.code === "P0001") return res.status(409).json({ error: error.message });
    throw error;
  }
}));

router.get("/sales", requireAuth, asyncRoute(async (req, res) => {
  const from = req.query.from && validDate(req.query.from) ? req.query.from : null;
  const to = req.query.to && validDate(req.query.to) ? req.query.to : null;
  const result = await pool.query(
    "SELECT s.id,s.sale_number,s.total_amount,s.status,s.created_at,u.display_name AS seller,COALESCE(json_agg(json_build_object('product',si.product_name_snapshot,'quantity',si.quantity,'unit_price',si.unit_price,'line_total',si.line_total)) FILTER(WHERE si.id IS NOT NULL),'[]') AS items FROM sales s JOIN users u ON u.id=s.seller_id LEFT JOIN sale_items si ON si.sale_id=s.id WHERE ($1::boolean OR s.seller_id=$2) AND ($3::date IS NULL OR s.created_at >= $3::date) AND ($4::date IS NULL OR s.created_at < ($4::date + interval '1 day')) GROUP BY s.id,u.display_name ORDER BY s.created_at DESC LIMIT 500",
    [req.user.role === "head_admin", req.user.id, from, to]
  );
  res.json({ sales: result.rows });
}));

router.post("/admin/users", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { username, displayName, password, individualTarget = 0 } = req.body || {};
  if (!isValidUsername(username) || typeof displayName !== "string" || !displayName.trim() ||
      displayName.trim().length > 100 || typeof password !== "string" ||
      password.length < 12 || Buffer.byteLength(password, "utf8") > 72 || !isValidMoney(individualTarget)) {
    return res.status(400).json({ error: "Provide a valid username, display name, password (12-72 UTF-8 bytes) and non-negative target" });
  }
  try {
    const created = await inTransaction(async client => {
      const result = await client.query(
        "INSERT INTO users(username,display_name,password_hash,role,individual_target,created_by) VALUES($1,$2,$3,'sales',$4,$5) RETURNING id,username,display_name,role,individual_target",
        [username.toLowerCase(), displayName.trim(), await hashPassword(password), individualTarget, req.user.id]
      );
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'sales_account_created','user',$2,$3)",
        [req.user.id, result.rows[0].id, JSON.stringify({ username: result.rows[0].username, display_name: result.rows[0].display_name })]
      );
      return result.rows[0];
    });
    res.status(201).json({ user: created });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: error.constraint === "users_username_key" ? "That username is already in use" : "Only one Head Admin account is allowed" });
    if (error.code === "P0001") return res.status(409).json({ error: error.message });
    throw error;
  }
}));

router.get("/admin/users", requireAuth, requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query(
    "SELECT id,username,display_name,role,is_active,individual_target,created_at FROM users ORDER BY role,display_name"
  );
  res.json({ users: result.rows });
}));

router.patch("/admin/users/:id/status", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  if (typeof req.body?.isActive !== "boolean") return res.status(400).json({ error: "isActive must be boolean" });
  const updated = await inTransaction(async client => {
    const result = await client.query(
      "UPDATE users SET is_active=$1,updated_at=now() WHERE id=$2 AND role='sales' RETURNING id,username,is_active",
      [req.body.isActive, req.params.id]
    );
    if (!result.rowCount) return null;
    await client.query(
      "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'sales_account_status_changed','user',$2,$3)",
      [req.user.id, req.params.id, JSON.stringify({ is_active: req.body.isActive })]
    );
    return result.rows[0];
  });
  if (!updated) return res.status(404).json({ error: "Sales account not found" });
  res.json({ user: updated });
}));

router.post("/admin/campaigns", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { name, teamTarget = 0, openingCash = 0, startsAt = null, endsAt = null, activate = false } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 ||
      !isValidMoney(teamTarget) || !isValidMoney(openingCash) || typeof activate !== "boolean" ||
      (startsAt !== null && !validDate(startsAt)) || (endsAt !== null && !validDate(endsAt)) ||
      (startsAt && endsAt && endsAt < startsAt)) {
    return res.status(400).json({ error: "Enter a campaign name, valid dates, non-negative target and opening cash" });
  }
  try {
    const campaign = await inTransaction(async client => {
      const result = await client.query(
        "INSERT INTO campaigns(name,team_target,opening_cash,starts_at,ends_at,status) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
        [name.trim(), teamTarget, openingCash, startsAt, endsAt, activate ? "active" : "draft"]
      );
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'campaign_created','campaign',$2,$3)",
        [req.user.id, result.rows[0].id, JSON.stringify({ name: result.rows[0].name, activated: activate })]
      );
      return result.rows[0];
    });
    res.status(201).json({ campaign });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Another campaign is already active" });
    throw error;
  }
}));

router.patch("/admin/campaigns/:id", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { name, teamTarget, openingCash, startsAt, endsAt, status } = req.body || {};
  if (name !== undefined && (typeof name !== "string" || !name.trim() || name.length > 120)) return res.status(400).json({ error: "Invalid campaign name" });
  if (teamTarget !== undefined && !isValidMoney(teamTarget)) return res.status(400).json({ error: "Invalid team target" });
  if (openingCash !== undefined && !isValidMoney(openingCash)) return res.status(400).json({ error: "Invalid opening cash" });
  if (startsAt !== undefined && startsAt !== null && !validDate(startsAt)) return res.status(400).json({ error: "Invalid campaign start date" });
  if (endsAt !== undefined && endsAt !== null && !validDate(endsAt)) return res.status(400).json({ error: "Invalid campaign end date" });
  if (startsAt && endsAt && endsAt < startsAt) return res.status(400).json({ error: "Campaign end date must not precede its start date" });
  if (status !== undefined && !["draft", "active", "completed"].includes(status)) return res.status(400).json({ error: "Invalid campaign status" });
  try {
    const campaign = await inTransaction(async client => {
      const result = await client.query(
        "UPDATE campaigns SET name=COALESCE($1,name),team_target=COALESCE($2,team_target),opening_cash=COALESCE($3,opening_cash),starts_at=COALESCE($4,starts_at),ends_at=COALESCE($5,ends_at),status=COALESCE($6,status),updated_at=now() WHERE id=$7 RETURNING *",
        [name?.trim() ?? null, teamTarget ?? null, openingCash ?? null, startsAt ?? null, endsAt ?? null, status ?? null, req.params.id]
      );
      if (!result.rowCount) return null;
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'campaign_updated','campaign',$2,$3)",
        [req.user.id, req.params.id, JSON.stringify(req.body)]
      );
      return result.rows[0];
    });
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });
    res.json({ campaign });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Another campaign is already active" });
    throw error;
  }
}));

router.get("/admin/campaigns", requireAuth, requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query("SELECT * FROM campaigns ORDER BY created_at DESC");
  res.json({ campaigns: result.rows });
}));

router.post("/admin/products", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { name, sku = null, sellingPrice, openingStock = 0 } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 ||
      !isValidMoney(sellingPrice) ||
      !Number.isInteger(Number(openingStock)) || Number(openingStock) < 0 || Number(openingStock) > 1000000 ||
      (sku !== null && (typeof sku !== "string" || sku.length > 60))) {
    return res.status(400).json({ error: "Enter a product name, valid selling price and whole-number opening stock" });
  }
  try {
    const product = await inTransaction(async client => {
      const inserted = await client.query(
        "INSERT INTO products(name,sku,selling_price,stock_on_hand) VALUES($1,$2,$3,$4) RETURNING *",
        [name.trim(), sku?.trim() || null, sellingPrice, openingStock]
      );
      if (openingStock > 0) {
        await client.query(
          "INSERT INTO stock_movements(product_id,movement_type,quantity,reason,created_by) VALUES($1,'opening',$2,'Opening stock',$3)",
          [inserted.rows[0].id, openingStock, req.user.id]
        );
      }
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'product_created','product',$2,$3)",
        [req.user.id, inserted.rows[0].id, JSON.stringify({ name: name.trim(), openingStock })]
      );
      return inserted.rows[0];
    });
    res.status(201).json({ product });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "That SKU is already in use" });
    throw error;
  }
}));

router.patch("/admin/products/:id", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { name, sku, sellingPrice, isActive } = req.body || {};
  if (name !== undefined && (typeof name !== "string" || !name.trim() || name.length > 120)) return res.status(400).json({ error: "Invalid product name" });
  if (sellingPrice !== undefined && !isValidMoney(sellingPrice)) return res.status(400).json({ error: "Invalid selling price" });
  if (isActive !== undefined && typeof isActive !== "boolean") return res.status(400).json({ error: "isActive must be boolean" });
  if (sku !== undefined && sku !== null && (typeof sku !== "string" || sku.length > 60)) return res.status(400).json({ error: "Invalid SKU" });
  try {
    const product = await inTransaction(async client => {
      const result = await client.query(
        "UPDATE products SET name=COALESCE($1,name),sku=CASE WHEN $2::boolean THEN $3 ELSE sku END,selling_price=COALESCE($4,selling_price),is_active=COALESCE($5,is_active),updated_at=now() WHERE id=$6 RETURNING *",
        [name?.trim() ?? null, sku !== undefined, sku?.trim() || null, sellingPrice ?? null, isActive ?? null, req.params.id]
      );
      if (!result.rowCount) return null;
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'product_updated','product',$2,$3)",
        [req.user.id, req.params.id, JSON.stringify(req.body)]
      );
      return result.rows[0];
    });
    if (!product) return res.status(404).json({ error: "Product not found" });
    res.json({ product });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "That SKU is already in use" });
    throw error;
  }
}));

router.post("/admin/products/:id/stock-adjustments", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { direction, quantity, reason } = req.body || {};
  if (!["addition", "removal"].includes(direction) || !isValidQuantity(quantity) ||
      typeof reason !== "string" || reason.trim().length < 5 || reason.length > 240) {
    return res.status(400).json({ error: "Provide addition/removal, a positive whole quantity and a reason (at least 5 characters)" });
  }
  try {
    const result = await inTransaction(async client => {
      const product = await client.query("SELECT id,stock_on_hand FROM products WHERE id=$1 AND is_active=true FOR UPDATE", [req.params.id]);
      if (!product.rowCount) {
        const error = new Error("Product not found or inactive"); error.status = 404; throw error;
      }
      const delta = direction === "addition" ? Number(quantity) : -Number(quantity);
      const newStock = Number(product.rows[0].stock_on_hand) + delta;
      if (newStock < 0) {
        const error = new Error("Stock cannot become negative"); error.status = 409; throw error;
      }
      await client.query("UPDATE products SET stock_on_hand=$1,updated_at=now() WHERE id=$2", [newStock, req.params.id]);
      await client.query(
        "INSERT INTO stock_movements(product_id,movement_type,quantity,reason,created_by) VALUES($1,$2,$3,$4,$5)",
        [req.params.id, direction, delta, reason.trim(), req.user.id]
      );
      await client.query(
        "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'stock_adjusted','product',$2,$3)",
        [req.user.id, req.params.id, JSON.stringify({ direction, quantity: Number(quantity), reason: reason.trim(), stockOnHand: newStock })]
      );
      return { stockOnHand: newStock };
    });
    res.json(result);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}));

router.get("/admin/expenses", requireAuth, requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query(
    "SELECT e.id,e.campaign_id,e.description,e.amount,e.expense_date,e.created_at,u.display_name AS recorded_by FROM expenses e JOIN users u ON u.id=e.created_by ORDER BY e.expense_date DESC,e.created_at DESC LIMIT 500"
  );
  res.json({ expenses: result.rows });
}));

router.post("/admin/expenses", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { description, amount, expenseDate } = req.body || {};
  if (typeof description !== "string" || !description.trim() || description.trim().length > 240 ||
      !isValidMoney(amount, { allowZero: false }) || (expenseDate !== undefined && !validDate(expenseDate))) {
    return res.status(400).json({ error: "Enter a description, positive amount and valid date" });
  }
  const expense = await inTransaction(async client => {
    const result = await client.query(
      "INSERT INTO expenses(campaign_id,description,amount,expense_date,created_by) SELECT id,$1,$2,COALESCE($3::date,CURRENT_DATE),$4 FROM campaigns WHERE status='active' RETURNING *",
      [description.trim(), amount, expenseDate ?? null, req.user.id]
    );
    if (!result.rowCount) return null;
    await client.query(
      "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'expense_created','expense',$2,$3)",
      [req.user.id, result.rows[0].id, JSON.stringify({ description: description.trim(), amount, expenseDate: result.rows[0].expense_date })]
    );
    return result.rows[0];
  });
  if (!expense) return res.status(409).json({ error: "Create or activate a campaign before recording expenses" });
  res.status(201).json({ expense });
}));

router.get("/admin/cash-counts", requireAuth, requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query(
    "SELECT c.id,c.expected_amount,c.counted_amount,c.difference,c.note,c.created_at,u.display_name AS counted_by FROM cash_counts c JOIN users u ON u.id=c.counted_by ORDER BY c.created_at DESC LIMIT 200"
  );
  res.json({ cashCounts: result.rows });
}));

router.post("/admin/cash-counts", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const countedAmount = req.body?.countedAmount;
  const note = req.body?.note == null ? null : String(req.body.note).trim();
  if (!isValidMoney(countedAmount) || (note && note.length > 500)) {
    return res.status(400).json({ error: "Enter a valid non-negative counted amount and optional note" });
  }
  const cashCount = await inTransaction(async client => {
    const result = await client.query(
      "WITH active AS (SELECT id,opening_cash FROM campaigns WHERE status='active'), totals AS (SELECT a.id,a.opening_cash + COALESCE((SELECT SUM(s.total_amount) FROM sales s WHERE s.campaign_id=a.id AND s.status='completed'),0) - COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.campaign_id=a.id),0) AS expected FROM active a) INSERT INTO cash_counts(campaign_id,expected_amount,counted_amount,difference,note,counted_by) SELECT id,expected,$1,$1-expected,$2,$3 FROM totals RETURNING *",
      [countedAmount, note, req.user.id]
    );
    if (!result.rowCount) return null;
    await client.query(
      "INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES($1,'cash_count_recorded','cash_count',$2,$3)",
      [req.user.id, result.rows[0].id, JSON.stringify({ expected: result.rows[0].expected_amount, counted: result.rows[0].counted_amount, difference: result.rows[0].difference })]
    );
    return result.rows[0];
  });
  if (!cashCount) return res.status(409).json({ error: "Create or activate a campaign before cash verification" });
  res.status(201).json({ cashCount });
}));

router.get("/admin/reports/summary", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const from = req.query.from && validDate(req.query.from) ? req.query.from : null;
  const to = req.query.to && validDate(req.query.to) ? req.query.to : null;
  const result = await pool.query(
    "SELECT s.sale_number,s.created_at,u.display_name AS seller,s.total_amount,s.status,COALESCE(string_agg(si.product_name_snapshot||' x'||si.quantity, '; ' ORDER BY si.product_name_snapshot),'') AS items FROM sales s JOIN users u ON u.id=s.seller_id LEFT JOIN sale_items si ON si.sale_id=s.id WHERE ($1::date IS NULL OR s.created_at >= $1::date) AND ($2::date IS NULL OR s.created_at < ($2::date + interval '1 day')) GROUP BY s.id,u.display_name ORDER BY s.created_at DESC",
    [from, to]
  );
  res.json({ rows: result.rows });
}));

router.get("/admin/reports/sales.csv", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const from = req.query.from && validDate(req.query.from) ? req.query.from : null;
  const to = req.query.to && validDate(req.query.to) ? req.query.to : null;
  const result = await pool.query(
    "SELECT s.sale_number,s.created_at,u.display_name AS seller,s.total_amount,s.status,COALESCE(string_agg(si.product_name_snapshot||' x'||si.quantity, '; ' ORDER BY si.product_name_snapshot),'') AS items FROM sales s JOIN users u ON u.id=s.seller_id LEFT JOIN sale_items si ON si.sale_id=s.id WHERE ($1::date IS NULL OR s.created_at >= $1::date) AND ($2::date IS NULL OR s.created_at < ($2::date + interval '1 day')) GROUP BY s.id,u.display_name ORDER BY s.created_at DESC",
    [from, to]
  );
  const lines = [["Sale reference", "Date/time", "Sales user", "Items", "Total (LKR)", "Status"].map(csvCell).join(",")];
  for (const row of result.rows) {
    lines.push([row.sale_number, row.created_at.toISOString(), row.seller, row.items, row.total_amount, row.status].map(csvCell).join(","));
  }
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="fund-pos-sales.csv"',
    "Cache-Control": "no-store"
  });
  res.send("\uFEFF" + lines.join("\r\n"));
}));

router.get("/admin/activity", requireAuth, requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query(
    "SELECT a.id,a.action,a.entity_type,a.entity_id,a.details,a.created_at,u.display_name AS actor FROM activity_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 300"
  );
  res.json({ activity: result.rows });
}));
