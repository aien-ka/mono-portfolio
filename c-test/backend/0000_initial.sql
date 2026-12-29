CREATE TABLE IF NOT EXISTS credentials (id INTEGER PRIMARY KEY CHECK(id=1), viewer_salt TEXT NOT NULL, viewer_hash TEXT NOT NULL, admin_salt TEXT NOT NULL, admin_hash TEXT NOT NULL, generation INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS login_attempts (subject TEXT PRIMARY KEY, count INTEGER NOT NULL, window_started INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, mime TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, created_at INTEGER NOT NULL);
