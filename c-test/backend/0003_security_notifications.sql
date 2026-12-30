-- Security event delivery: generated in the same transaction as factor changes.
CREATE TABLE security_notification_outbox (
  event_id INTEGER NOT NULL REFERENCES security_events(id),
  recipient_slot INTEGER NOT NULL CHECK(recipient_slot IN (1,2)),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  claim_id TEXT,
  delivered_at INTEGER,
  PRIMARY KEY(event_id,recipient_slot)
);
--> statement-breakpoint
CREATE INDEX security_notification_due ON security_notification_outbox(delivered_at,next_attempt_at,lease_until);
--> statement-breakpoint
CREATE INDEX security_event_time ON security_events(created_at);
--> statement-breakpoint
CREATE TABLE security_auth_failures (
  event TEXT NOT NULL,
  minute_bucket INTEGER NOT NULL,
  occurrences INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(event,minute_bucket)
);
--> statement-breakpoint
CREATE INDEX security_failure_time ON security_auth_failures(minute_bucket);
--> statement-breakpoint
CREATE TRIGGER security_event_notify AFTER INSERT ON security_events
WHEN NEW.event IN ('mfa_enrolled','mfa_recovered','recovery_codes_rotated','passkey_enrolled','passkey_removed','viewer_password_changed')
BEGIN
  INSERT INTO security_notification_outbox(event_id,recipient_slot) VALUES(NEW.id,1),(NEW.id,2);
END;
--> statement-breakpoint
CREATE TRIGGER security_mfa_change AFTER UPDATE OF mfa_epoch ON credentials
WHEN NEW.mfa_epoch>OLD.mfa_epoch AND NEW.mfa_secret IS NOT NULL
BEGIN
  INSERT INTO security_events(event,created_at) VALUES(CASE WHEN OLD.mfa_secret IS NULL THEN 'mfa_enrolled' ELSE 'mfa_recovered' END,unixepoch());
END;
--> statement-breakpoint
CREATE TRIGGER security_recovery_rotate AFTER UPDATE OF mfa_recovery ON credentials
WHEN NEW.mfa_epoch=OLD.mfa_epoch AND NEW.mfa_recovery IS NOT OLD.mfa_recovery
BEGIN
  INSERT INTO security_events(event,created_at) VALUES('recovery_codes_rotated',unixepoch());
END;
--> statement-breakpoint
CREATE TRIGGER security_passkey_add AFTER INSERT ON passkeys
BEGIN
  INSERT INTO security_events(event,created_at) VALUES('passkey_enrolled',unixepoch());
END;
--> statement-breakpoint
CREATE TRIGGER security_passkey_delete AFTER DELETE ON passkeys
BEGIN
  UPDATE credentials SET generation=generation+1 WHERE id=1 AND mfa_epoch=OLD.epoch;
  INSERT INTO security_events(event,created_at) VALUES('passkey_removed',unixepoch());
END;
--> statement-breakpoint
CREATE TRIGGER security_viewer_password AFTER UPDATE OF viewer_hash ON credentials
WHEN NEW.viewer_hash IS NOT OLD.viewer_hash
BEGIN
  INSERT INTO security_events(event,created_at) VALUES('viewer_password_changed',unixepoch());
END;
