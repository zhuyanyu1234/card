-- 0002: 业务事件记录（永久保留、只追加）与账号封禁字段
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'ok',
  reason TEXT,
  actor_id INTEGER,
  actor_name TEXT,
  target_id INTEGER,
  target_name TEXT,
  ip TEXT,
  ua TEXT,
  country TEXT,
  colo TEXT,
  ray_id TEXT,
  device_id TEXT,
  fp TEXT,
  meta TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_kind_ts ON events(kind, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_actor ON events(actor_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_target ON events(target_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_ip ON events(ip, ts DESC);

ALTER TABLE users ADD COLUMN banned_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN banned_at INTEGER NOT NULL DEFAULT 0;
