-- Transactional optimistic concurrency check for restoring both CMS and works.
CREATE TABLE backup_restore_guard(id INTEGER PRIMARY KEY CHECK(id=1),valid INTEGER NOT NULL CHECK(valid=1));
