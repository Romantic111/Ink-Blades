CREATE TABLE registration (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  qq TEXT NOT NULL UNIQUE,
  team TEXT NOT NULL,
  operator TEXT NOT NULL,
  teammate1 TEXT NOT NULL,
  teammate2 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  submitted_at TEXT NOT NULL
);
