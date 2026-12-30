-- Dedicated editor sessions; legacy viewer/admin sessions cannot authenticate here.
CREATE TABLE editor_sessions (
 token_hash TEXT PRIMARY KEY,
 role TEXT NOT NULL CHECK(role IN ('password','passkey','admin')),
 generation INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 last_seen_at INTEGER NOT NULL,
 mfa_verified INTEGER NOT NULL CHECK(mfa_verified IN (0,1)),
 CHECK((role='admin' AND mfa_verified=1) OR (role<>'admin' AND mfa_verified=0))
);
CREATE INDEX editor_sessions_expiry ON editor_sessions(expires_at);
