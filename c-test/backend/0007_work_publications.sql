-- Snapshot existing public works without touching draft data or image objects.
ALTER TABLE catalog ADD COLUMN published_payload TEXT NOT NULL DEFAULT '[]';
ALTER TABLE catalog ADD COLUMN publication_revision INTEGER NOT NULL DEFAULT 0;
UPDATE catalog SET published_payload=(
 SELECT COALESCE(json_group_array(json(item)), '[]')
 FROM (SELECT value AS item FROM json_each(catalog.payload)
       WHERE json_extract(value,'$.status')='published' ORDER BY CAST(key AS INTEGER))
),publication_revision=revision;
