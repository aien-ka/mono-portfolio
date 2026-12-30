-- Additive migration: preserve works, images, published pages and credentials.
ALTER TABLE cms_state ADD COLUMN last_action TEXT NOT NULL DEFAULT 'legacy';
CREATE TABLE cms_history(revision INTEGER PRIMARY KEY,draft_json TEXT NOT NULL,updated_at INTEGER NOT NULL,last_action TEXT NOT NULL);
INSERT INTO cms_history SELECT revision,draft_json,updated_at,last_action FROM cms_state;
CREATE TRIGGER cms_history_insert AFTER INSERT ON cms_state BEGIN
 INSERT INTO cms_history VALUES(NEW.revision,NEW.draft_json,NEW.updated_at,NEW.last_action);
END;
CREATE TRIGGER cms_history_update AFTER UPDATE ON cms_state BEGIN
 INSERT INTO cms_history VALUES(NEW.revision,NEW.draft_json,NEW.updated_at,NEW.last_action);
 DELETE FROM cms_history WHERE revision<=NEW.revision-30;
END;
CREATE TABLE media_meta(asset_id TEXT PRIMARY KEY REFERENCES assets(id),name TEXT NOT NULL DEFAULT '',alt TEXT NOT NULL DEFAULT '',archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)));
CREATE TABLE cms_recovery(slot TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('page','menu')),target TEXT NOT NULL,base_revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at INTEGER NOT NULL);
