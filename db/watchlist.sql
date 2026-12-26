CREATE TABLE IF NOT EXISTS watchlist (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticker text NOT NULL CHECK (length(btrim(ticker)) > 0),
  name text NOT NULL DEFAULT '',
  industry text NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS watchlist_workspace_ticker_idx
  ON watchlist (workspace_id, upper(ticker));
