CREATE TABLE IF NOT EXISTS settlements (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (length(btrim(category)) > 0),
  month char(7) NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  planned numeric(18, 2) NOT NULL,
  paid numeric(18, 2) NOT NULL CHECK (paid >= 0),
  currency text NOT NULL,
  account_id text NOT NULL,
  date date NOT NULL,
  final boolean NOT NULL DEFAULT false,
  post_account_id text,
  post_amount numeric(18, 2) NOT NULL DEFAULT 0,
  FOREIGN KEY (workspace_id, currency) REFERENCES fx_rates(workspace_id, currency),
  FOREIGN KEY (account_id, workspace_id) REFERENCES accounts(id, workspace_id),
  FOREIGN KEY (post_account_id, workspace_id) REFERENCES accounts(id, workspace_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS settlements_workspace_month_category_idx
  ON settlements (workspace_id, month, lower(category));

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS settle text;
