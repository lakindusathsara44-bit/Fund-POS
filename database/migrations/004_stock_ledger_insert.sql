-- The API's Admin-only product creation and stock-adjustment transactions
-- write immutable ledger entries. No UPDATE or DELETE is granted.
GRANT INSERT (product_id, movement_type, quantity, reason, reference_id, created_by)
  ON public.stock_movements TO fund_pos_app;

INSERT INTO schema_migrations(version)
VALUES ('004_stock_ledger_insert')
ON CONFLICT (version) DO NOTHING;
