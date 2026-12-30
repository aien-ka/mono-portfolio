ALTER TABLE credentials ADD COLUMN mfa_secret TEXT;
--> statement-breakpoint
ALTER TABLE credentials ADD COLUMN mfa_last_step INTEGER NOT NULL DEFAULT -1;
--> statement-breakpoint
ALTER TABLE credentials ADD COLUMN mfa_recovery TEXT;
--> statement-breakpoint
ALTER TABLE credentials ADD COLUMN mfa_epoch INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE sessions ADD COLUMN mfa_verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE mfa_challenges (token_hash TEXT PRIMARY KEY,session_hash TEXT NOT NULL,generation INTEGER NOT NULL,epoch INTEGER NOT NULL,purpose TEXT NOT NULL,payload TEXT NOT NULL,expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX mfa_challenge_expiry ON mfa_challenges(expires_at);
--> statement-breakpoint
CREATE TABLE passkeys (credential_id TEXT PRIMARY KEY,public_key TEXT NOT NULL,counter INTEGER NOT NULL,epoch INTEGER NOT NULL,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE security_events (id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL,created_at INTEGER NOT NULL);
