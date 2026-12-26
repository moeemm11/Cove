-- Investments, transaction-date rates, rate history and scenarios.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'cash';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS cost numeric(18, 2);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS realized numeric(18, 2) NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS rate numeric(18, 8);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS scenario jsonb;

CREATE TABLE IF NOT EXISTS fx_history (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  date date NOT NULL,
  currency text NOT NULL CHECK (currency IN ('AED', 'SGD', 'EGP', 'USD')),
  aed_per_unit numeric(18, 8) NOT NULL CHECK (aed_per_unit > 0),
  PRIMARY KEY (workspace_id, date, currency),
  CHECK (currency <> 'AED' OR aed_per_unit = 1)
);
