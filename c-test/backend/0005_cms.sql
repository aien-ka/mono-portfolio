-- Additive, isolated page/menu CMS; existing works, assets and credentials are untouched.
CREATE TABLE IF NOT EXISTS cms_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 revision INTEGER NOT NULL CHECK(revision>=1),
 draft_json TEXT NOT NULL,
 published_json TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
