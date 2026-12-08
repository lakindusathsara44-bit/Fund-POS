-- Idempotent checkout: retrying the same client request cannot create a second sale.
ALTER TABLE public.sales ADD COLUMN request_key uuid;
CREATE UNIQUE INDEX sales_request_key_unique
  ON public.sales(request_key) WHERE request_key IS NOT NULL;

DROP FUNCTION public.create_sale(jsonb, uuid);

CREATE FUNCTION public.create_sale(p_items jsonb, p_actor uuid, p_request_key uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign uuid;
  v_sale_id uuid;
  v_sale_number text;
  v_existing record;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_product products%ROWTYPE;
  v_qty integer;
BEGIN
  IF p_request_key IS NULL THEN RAISE EXCEPTION 'A checkout request key is required'; END IF;

  -- Serialize requests that carry the same idempotency key.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request_key::text, 0));
  SELECT id,seller_id,sale_number,total_amount,status
    INTO v_existing FROM sales WHERE request_key=p_request_key;
  IF FOUND THEN
    IF v_existing.seller_id <> p_actor THEN RAISE EXCEPTION 'Checkout request key is already in use'; END IF;
    RETURN jsonb_build_object(
      'id',v_existing.id,
      'sale_number',v_existing.sale_number,
      'total_amount',v_existing.total_amount,
      'status',v_existing.status,
      'replayed',true
    );
  END IF;

  IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)<1 OR jsonb_array_length(p_items)>50 THEN
    RAISE EXCEPTION 'Invalid sale items';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id=p_actor AND role='sales' AND is_active=true) THEN
    RAISE EXCEPTION 'Sales account is not active';
  END IF;
  IF EXISTS(
    SELECT 1 FROM (
      SELECT x->>'productId' AS pid,COUNT(*) n
      FROM jsonb_array_elements(p_items) x GROUP BY x->>'productId'
    ) d WHERE n>1
  ) THEN RAISE EXCEPTION 'Duplicate product lines are not allowed'; END IF;
  IF EXISTS(
    SELECT 1 FROM jsonb_array_elements(p_items) x
    WHERE COALESCE(x->>'quantity','') !~ '^[1-9][0-9]*$'
       OR COALESCE(x->>'productId','') !~* '^[0-9a-f-]{36}$'
  ) THEN RAISE EXCEPTION 'Invalid product or quantity'; END IF;

  SELECT id INTO v_campaign FROM campaigns WHERE status='active' LIMIT 1;
  IF v_campaign IS NULL THEN RAISE EXCEPTION 'No active campaign'; END IF;

  FOR v_product IN
    SELECT p.* FROM products p
    WHERE p.id IN(SELECT (x->>'productId')::uuid FROM jsonb_array_elements(p_items) x)
    ORDER BY p.id FOR UPDATE
  LOOP
    NULL;
  END LOOP;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT * INTO v_product FROM products
      WHERE id=(v_item->>'productId')::uuid AND is_active=true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
    IF v_qty > v_product.stock_on_hand THEN RAISE EXCEPTION 'Insufficient stock for %',v_product.name; END IF;
    UPDATE products SET stock_on_hand=stock_on_hand-v_qty,updated_at=now() WHERE id=v_product.id;
    v_total := v_total + (v_product.selling_price*v_qty);
  END LOOP;

  INSERT INTO sales(seller_id,campaign_id,total_amount,request_key)
    VALUES(p_actor,v_campaign,v_total,p_request_key)
    RETURNING id,sale_number INTO v_sale_id,v_sale_number;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM products WHERE id=(v_item->>'productId')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    INSERT INTO sale_items(sale_id,product_id,product_name_snapshot,unit_price,quantity,line_total)
      VALUES(v_sale_id,v_product.id,v_product.name,v_product.selling_price,v_qty,v_product.selling_price*v_qty);
    INSERT INTO stock_movements(product_id,movement_type,quantity,reference_id,created_by)
      VALUES(v_product.id,'sale',-v_qty,v_sale_id,p_actor);
  END LOOP;

  INSERT INTO activity_logs(actor_id,action,entity_type,entity_id,details)
    VALUES(p_actor,'sale_created','sale',v_sale_id,jsonb_build_object('total',v_total,'request_key',p_request_key));
  PERFORM pg_notify('fund_pos_updates',json_build_object('type','sale_created','saleId',v_sale_id)::text);

  RETURN jsonb_build_object(
    'id',v_sale_id,
    'sale_number',v_sale_number,
    'total_amount',v_total,
    'status','completed',
    'replayed',false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_sale(jsonb, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_sale(jsonb, uuid, uuid) TO fund_pos_app;

INSERT INTO schema_migrations(version)
VALUES ('005_idempotent_checkout')
ON CONFLICT (version) DO NOTHING;
