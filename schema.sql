CREATE TABLE IF NOT EXISTS users (
  github_id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(github_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS schedule_items (
  user_id TEXT NOT NULL REFERENCES users(github_id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  minutes INTEGER NOT NULL CHECK(minutes BETWEEN 5 AND 480),
  completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  PRIMARY KEY(user_id,id)
);
CREATE INDEX IF NOT EXISTS schedule_user_time ON schedule_items(user_id,starts_at);
CREATE INDEX IF NOT EXISTS schedule_user_completed ON schedule_items(user_id,completed_at);
CREATE TABLE IF NOT EXISTS materials (
  user_id TEXT NOT NULL REFERENCES users(github_id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK(size > 0 AND size <= 209715200),
  object_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id,id)
);
CREATE INDEX IF NOT EXISTS materials_user_created ON materials(user_id,created_at);
CREATE TABLE IF NOT EXISTS material_uploads (
  user_id TEXT NOT NULL REFERENCES users(github_id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK(size > 0 AND size <= 209715200),
  object_key TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id,id),
  UNIQUE(object_key,upload_id)
);
CREATE INDEX IF NOT EXISTS material_uploads_user_created ON material_uploads(user_id,created_at);
