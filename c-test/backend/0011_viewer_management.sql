-- Additive; apply only to the editor D1. No content, credential or policy change.
CREATE TABLE IF NOT EXISTS viewer_action_grants (token_hash TEXT PRIMARY KEY,session_hash TEXT NOT NULL,generation INTEGER NOT NULL,target_hash TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS viewer_action_grants_expiry ON viewer_action_grants(expires_at);
CREATE TABLE IF NOT EXISTS viewer_management_lock (id INTEGER PRIMARY KEY CHECK(id=1),owner TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS viewer_management_rate (kind TEXT PRIMARY KEY,window_started INTEGER NOT NULL,count INTEGER NOT NULL);
