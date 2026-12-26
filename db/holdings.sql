CREATE TABLE IF NOT EXISTS holdings (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  ticker text NOT NULL CHECK (length(btrim(ticker)) > 0),
  shares numeric(18, 6) NOT NULL CHECK (shares > 0),
  cost numeric(18, 4) NOT NULL CHECK (cost >= 0),
  price numeric(18, 4),
  currency text NOT NULL DEFAULT 'USD',
  name text NOT NULL DEFAULT '',
  exchange text NOT NULL DEFAULT '',
  FOREIGN KEY (account_id, workspace_id) REFERENCES accounts(id, workspace_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS holdings_workspace_ticker_idx
  ON holdings (workspace_id, account_id, upper(ticker));
