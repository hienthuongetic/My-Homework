CREATE TABLE vocab_deck (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  size INTEGER NOT NULL,
  body TEXT NOT NULL,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE vocab_assignment (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES vocab_deck(id),
  audience TEXT NOT NULL,
  opens INTEGER,
  deadline INTEGER,
  closed INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
