CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS schema_migrations (
 version varchar(100) PRIMARY KEY,
 applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username varchar(40) NOT NULL UNIQUE,
 display_name varchar(100) NOT NULL, password_hash text NOT NULL,
 role varchar(20) NOT NULL CHECK(role IN ('head_admin','sales')), is_active boolean NOT NULL DEFAULT true,
 individual_target numeric(12,2) NOT NULL DEFAULT 0 CHECK(individual_target>=0),
 created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_head_admin_only ON users((role)) WHERE role='head_admin';
CREATE TABLE IF NOT EXISTS campaigns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(120) NOT NULL,
 team_target numeric(12,2) NOT NULL DEFAULT 0 CHECK(team_target>=0), opening_cash numeric(12,2) NOT NULL DEFAULT 0 CHECK(opening_cash>=0),
 status varchar(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','completed')),
 starts_at timestamptz, ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_campaign ON campaigns((status)) WHERE status='active';
CREATE TABLE IF NOT EXISTS products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(120) NOT NULL, sku varchar(60) UNIQUE,
 selling_price numeric(12,2) NOT NULL CHECK(selling_price>=0), stock_on_hand integer NOT NULL DEFAULT 0 CHECK(stock_on_hand>=0),
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sales (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sale_number varchar(32) NOT NULL UNIQUE DEFAULT('FP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
 seller_id uuid NOT NULL REFERENCES users(id), campaign_id uuid NOT NULL REFERENCES campaigns(id),
 total_amount numeric(12,2) NOT NULL CHECK(total_amount>=0), status varchar(20) NOT NULL DEFAULT 'completed' CHECK(status IN ('completed','voided')),
 created_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz, voided_by uuid REFERENCES users(id), void_reason text
);
CREATE INDEX IF NOT EXISTS sales_seller_created_idx ON sales(seller_id,created_at DESC);
CREATE TABLE IF NOT EXISTS sale_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sale_id uuid NOT NULL REFERENCES sales(id), product_id uuid NOT NULL REFERENCES products(id),
 product_name_snapshot varchar(120) NOT NULL, unit_price numeric(12,2) NOT NULL CHECK(unit_price>=0),
 quantity integer NOT NULL CHECK(quantity>0), line_total numeric(12,2) NOT NULL CHECK(line_total>=0)
);
CREATE INDEX IF NOT EXISTS sale_items_sale_idx ON sale_items(sale_id);
CREATE TABLE IF NOT EXISTS stock_movements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products(id),
 movement_type varchar(20) NOT NULL CHECK(movement_type IN ('opening','addition','removal','sale','sale_void')),
 quantity integer NOT NULL CHECK(quantity<>0), reason text, reference_id uuid, created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), description varchar(240) NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>0),
 expense_date date NOT NULL DEFAULT CURRENT_DATE, created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cash_counts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), expected_amount numeric(12,2) NOT NULL, counted_amount numeric(12,2) NOT NULL,
 difference numeric(12,2) NOT NULL, note text, counted_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS activity_logs (
 id bigserial PRIMARY KEY, actor_id uuid REFERENCES users(id), action varchar(80) NOT NULL, entity_type varchar(60) NOT NULL,
 entity_id uuid, details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION create_sale(p_items jsonb,p_actor uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_campaign uuid; v_sale_id uuid; v_total numeric(12,2):=0; v_item jsonb; v_product products%ROWTYPE; v_qty integer;
BEGIN
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)<1 OR jsonb_array_length(p_items)>50 THEN RAISE EXCEPTION 'Invalid sale items'; END IF;
 IF NOT EXISTS(SELECT 1 FROM users WHERE id=p_actor AND role='sales' AND is_active=true) THEN RAISE EXCEPTION 'Sales account is not active'; END IF;
 IF EXISTS(SELECT 1 FROM (SELECT x->>'productId' AS pid,COUNT(*) n FROM jsonb_array_elements(p_items) x GROUP BY x->>'productId') d WHERE n>1) THEN RAISE EXCEPTION 'Duplicate product lines are not allowed'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) x WHERE COALESCE(x->>'quantity','') !~ '^[1-9][0-9]*$' OR COALESCE(x->>'productId','') !~* '^[0-9a-f-]{36}$') THEN RAISE EXCEPTION 'Invalid product or quantity'; END IF;
 SELECT id INTO v_campaign FROM campaigns WHERE status='active' LIMIT 1;
 IF v_campaign IS NULL THEN RAISE EXCEPTION 'No active campaign'; END IF;
 FOR v_product IN SELECT p.* FROM products p WHERE p.id IN(SELECT (x->>'productId')::uuid FROM jsonb_array_elements(p_items) x) ORDER BY p.id FOR UPDATE LOOP NULL; END LOOP;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  v_qty:=(v_item->>'quantity')::integer;
  SELECT * INTO v_product FROM products WHERE id=(v_item->>'productId')::uuid AND is_active=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
  IF v_qty>v_product.stock_on_hand THEN RAISE EXCEPTION 'Insufficient stock for %',v_product.name; END IF;
  UPDATE products SET stock_on_hand=stock_on_hand-v_qty,updated_at=now() WHERE id=v_product.id;
  v_total:=v_total+(v_product.selling_price*v_qty);
 END LOOP;
 INSERT INTO sales(seller_id,campaign_id,total_amount) VALUES(p_actor,v_campaign,v_total) RETURNING id INTO v_sale_id;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  SELECT * INTO v_product FROM products WHERE id=(v_item->>'productId')::uuid;
  v_qty:=(v_item->>'quantity')::integer;
  INSERT INTO sale_items(sale_id,product_id,product_name_snapshot,unit_price,quantity,line_total) VALUES(v_sale_id,v_product.id,v_product.name,v_product.selling_price,v_qty,v_product.selling_price*v_qty);
  INSERT INTO stock_movements(product_id,movement_type,quantity,reference_id,created_by) VALUES(v_product.id,'sale',-v_qty,v_sale_id,p_actor);
 END LOOP;
 INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_actor,'sale_created','sale',v_sale_id,jsonb_build_object('total',v_total));
 PERFORM pg_notify('fund_pos_updates',json_build_object('type','sale_created','saleId',v_sale_id)::text);
 RETURN jsonb_build_object('id',v_sale_id,'total_amount',v_total);
END $$;

CREATE OR REPLACE FUNCTION void_sale(p_sale uuid,p_admin uuid,p_reason text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_item record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM users WHERE id=p_admin AND role='head_admin' AND is_active=true) THEN RAISE EXCEPTION 'Head Admin access required'; END IF;
 IF length(trim(coalesce(p_reason,'')))<5 THEN RAISE EXCEPTION 'A reason is required'; END IF;
 UPDATE sales SET status='voided',voided_at=now(),voided_by=p_admin,void_reason=trim(p_reason) WHERE id=p_sale AND status='completed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found or already voided'; END IF;
 FOR v_item IN SELECT product_id,quantity FROM sale_items WHERE sale_id=p_sale LOOP
  UPDATE products SET stock_on_hand=stock_on_hand+v_item.quantity,updated_at=now() WHERE id=v_item.product_id;
  INSERT INTO stock_movements(product_id,movement_type,quantity,reference_id,created_by) VALUES(v_item.product_id,'sale_void',v_item.quantity,p_sale,p_admin);
 END LOOP;
 INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details) VALUES(p_admin,'sale_voided','sale',p_sale,jsonb_build_object('reason',trim(p_reason)));
 PERFORM pg_notify('fund_pos_updates',json_build_object('type','sale_voided','saleId',p_sale)::text);
END $$;
-- Serialize Sales account provisioning so concurrent Admin requests cannot exceed 17.
CREATE OR REPLACE FUNCTION enforce_sales_account_limit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_sales integer;
BEGIN
 IF NEW.role='sales' THEN
  PERFORM pg_advisory_xact_lock(170017);
  SELECT COUNT(*) INTO current_sales FROM users WHERE role='sales' AND is_active IS NOT NULL;
  IF current_sales>=17 THEN RAISE EXCEPTION 'The 17 sales accounts are already provisioned'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sales_account_limit_trigger ON users;
CREATE TRIGGER sales_account_limit_trigger BEFORE INSERT ON users
FOR EACH ROW EXECUTE FUNCTION enforce_sales_account_limit();

INSERT INTO schema_migrations(version) VALUES ('001_initial_schema') ON CONFLICT (version) DO NOTHING;
