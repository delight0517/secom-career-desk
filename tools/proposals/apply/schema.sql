CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, category TEXT NOT NULL, official_url TEXT, contact TEXT NOT NULL, hook TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
