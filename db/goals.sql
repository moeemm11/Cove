CREATE TABLE IF NOT EXISTS goals (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  target numeric(18, 2) NOT NULL CHECK (target > 0),
  currency text NOT NULL,
  due_month char(7) NOT NULL CHECK (due_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  saved numeric(18, 2) NOT NULL CHECK (saved >= 0),
  monthly numeric(18, 2) NOT NULL CHECK (monthly >= 0),
  account_id text,
  note text NOT NULL DEFAULT '',
  done boolean NOT NULL DEFAULT false,
  FOREIGN KEY (workspace_id, currency) REFERENCES fx_rates(workspace_id, currency),
  FOREIGN KEY (account_id, workspace_id) REFERENCES accounts(id, workspace_id)
);

CREATE INDEX IF NOT EXISTS goals_workspace_due_idx
  ON goals (workspace_id, due_month);
