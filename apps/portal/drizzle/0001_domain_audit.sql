ALTER TABLE people_audit ADD COLUMN actor_id TEXT;
ALTER TABLE people_audit ADD COLUMN principal_id TEXT;
ALTER TABLE people_audit ADD COLUMN version_before INTEGER;
ALTER TABLE people_audit ADD COLUMN version_after INTEGER;
ALTER TABLE people_audit ADD COLUMN outcome TEXT NOT NULL DEFAULT 'legacy';
CREATE INDEX people_audit_target_time ON people_audit(target,timestamp);
