-- Allow one personal book per signed-in user.
ALTER TABLE workspaces DROP CONSTRAINT IF EXISTS workspaces_id_check;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS owner_id text;
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_owner_id_idx
  ON workspaces (owner_id)
  WHERE owner_id IS NOT NULL;
