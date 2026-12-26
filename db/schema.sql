-- Cove schema for Lakebase Postgres.
-- Workspaces keep demo and personal books separate.
-- Amounts use numeric, matching Cove's two-decimal money values.

CREATE TABLE workspaces (
  id text PRIMARY KEY CHECK (id IN ('demo', 'personal')),
  version integer NOT NULL DEFAULT 1 CHECK (version = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE fx_rates (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  currency text NOT NULL CHECK (currency IN ('AED', 'SGD', 'EGP', 'USD')),
  aed_per_unit numeric(18, 8) NOT NULL CHECK (aed_per_unit > 0),
  PRIMARY KEY (workspace_id, currency),
  CHECK (currency <> 'AED' OR aed_per_unit = 1)
);

CREATE TABLE accounts (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  currency text NOT NULL,
  opening numeric(18, 2) NOT NULL,
  UNIQUE (id, workspace_id),
  FOREIGN KEY (workspace_id, currency) REFERENCES fx_rates(workspace_id, currency)
);

CREATE UNIQUE INDEX accounts_workspace_name_idx
  ON accounts (workspace_id, lower(name));

CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  date date NOT NULL,
  description text NOT NULL CHECK (length(btrim(description)) > 0),
  amount numeric(18, 2) NOT NULL CHECK (amount <> 0),
  category text NOT NULL CHECK (length(btrim(category)) > 0),
  FOREIGN KEY (account_id, workspace_id) REFERENCES accounts(id, workspace_id)
);

CREATE INDEX transactions_account_date_idx
  ON transactions (account_id, date);

CREATE INDEX transactions_workspace_date_idx
  ON transactions (workspace_id, date);

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (length(btrim(category)) > 0),
  amount numeric(18, 2) NOT NULL,
  currency text NOT NULL,
  start_month char(7) NOT NULL CHECK (start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  once boolean NOT NULL DEFAULT false,
  CHECK (lower(category) <> 'transfer'),
  FOREIGN KEY (workspace_id, currency) REFERENCES fx_rates(workspace_id, currency)
);

CREATE INDEX plans_workspace_start_idx
  ON plans (workspace_id, start_month);

CREATE TABLE checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  date date NOT NULL,
  amount numeric(18, 2) NOT NULL,
  UNIQUE (account_id, date),
  FOREIGN KEY (account_id, workspace_id) REFERENCES accounts(id, workspace_id)
);

CREATE TABLE forecast_baselines (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  month char(7) NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  close_aed numeric(18, 2) NOT NULL,
  PRIMARY KEY (workspace_id, month)
);

INSERT INTO workspaces (id) VALUES ('demo'), ('personal');

INSERT INTO fx_rates (workspace_id, currency, aed_per_unit)
SELECT w.id, r.currency, r.aed_per_unit
FROM workspaces w
CROSS JOIN (
  VALUES
    ('AED', 1::numeric),
    ('SGD', 2.82),
    ('EGP', 0.0682),
    ('USD', 3.67)
) AS r(currency, aed_per_unit);
