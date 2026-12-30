-- Private transient work editing snapshots; no publication data is changed.
CREATE TABLE work_recovery(
 slot TEXT PRIMARY KEY,
 target TEXT NOT NULL,
 base_revision INTEGER NOT NULL CHECK(base_revision>=0),
 base_exists INTEGER NOT NULL CHECK(base_exists IN (0,1)),
 version INTEGER NOT NULL CHECK(version>=1),
 payload TEXT NOT NULL,
 title TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX work_recovery_recent ON work_recovery(updated_at DESC);
