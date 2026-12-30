-- Additive; no credential or content deletion. Old unbound registration challenges are invalidated.
CREATE TABLE editor_action_grants (
 token_hash TEXT PRIMARY KEY,
 session_hash TEXT NOT NULL,
 generation INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('passkey-register','passkey-remove','recovery-rotate','logout-all')),
 expires_at INTEGER NOT NULL
);
CREATE INDEX editor_action_grants_expiry ON editor_action_grants(expires_at);
DELETE FROM mfa_challenges WHERE purpose='passkey-register';
