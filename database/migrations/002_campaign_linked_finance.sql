-- Link financial records to the fundraising campaign and enforce cash-count arithmetic.
ALTER TABLE expenses
  ADD COLUMN campaign_id uuid NOT NULL REFERENCES campaigns(id);

ALTER TABLE cash_counts
  ADD COLUMN campaign_id uuid NOT NULL REFERENCES campaigns(id);

CREATE INDEX expenses_campaign_date_idx
  ON expenses(campaign_id, expense_date DESC);

CREATE INDEX cash_counts_campaign_created_idx
  ON cash_counts(campaign_id, created_at DESC);

ALTER TABLE cash_counts
  ADD CONSTRAINT cash_counts_nonnegative_amounts
  CHECK (expected_amount >= 0 AND counted_amount >= 0);

ALTER TABLE cash_counts
  ADD CONSTRAINT cash_counts_difference_consistent
  CHECK (difference = counted_amount - expected_amount);

INSERT INTO schema_migrations(version)
VALUES ('002_campaign_linked_finance')
ON CONFLICT (version) DO NOTHING;
