-- Restrict the Neon application role to API-required operations.
-- The role is used only by the private Node.js API, never by browser clients.

ALTER FUNCTION public.create_sale(jsonb, uuid)
  SECURITY DEFINER
  SET search_path = public, pg_temp;

ALTER FUNCTION public.void_sale(uuid, uuid, text)
  SECURITY DEFINER
  SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.create_sale(jsonb, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.void_sale(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_sale(jsonb, uuid) TO fund_pos_app;
GRANT EXECUTE ON FUNCTION public.void_sale(uuid, uuid, text) TO fund_pos_app;

REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM fund_pos_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM fund_pos_app;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO fund_pos_app;

-- Account creation and account suspension only; role and password hashes
-- cannot be changed through general UPDATE permissions.
GRANT INSERT (username, display_name, password_hash, role, individual_target, created_by)
  ON public.users TO fund_pos_app;
GRANT UPDATE (is_active, updated_at)
  ON public.users TO fund_pos_app;

-- Campaign administration.
GRANT INSERT (name, team_target, opening_cash, starts_at, ends_at, status)
  ON public.campaigns TO fund_pos_app;
GRANT UPDATE (name, team_target, opening_cash, starts_at, ends_at, status, updated_at)
  ON public.campaigns TO fund_pos_app;

-- Product administration and stock adjustments are performed only by API
-- transactions; sales and voids use the protected database functions.
GRANT INSERT (name, sku, selling_price, stock_on_hand)
  ON public.products TO fund_pos_app;
GRANT UPDATE (name, sku, selling_price, stock_on_hand, is_active, updated_at)
  ON public.products TO fund_pos_app;

GRANT INSERT (campaign_id, description, amount, expense_date, created_by)
  ON public.expenses TO fund_pos_app;
GRANT INSERT (campaign_id, expected_amount, counted_amount, difference, note, counted_by)
  ON public.cash_counts TO fund_pos_app;
GRANT INSERT (actor_id, action, entity_type, entity_id, details)
  ON public.activity_logs TO fund_pos_app;

GRANT USAGE, SELECT ON SEQUENCE public.activity_logs_id_seq TO fund_pos_app;

INSERT INTO schema_migrations(version)
VALUES ('003_application_role_hardening')
ON CONFLICT (version) DO NOTHING;
