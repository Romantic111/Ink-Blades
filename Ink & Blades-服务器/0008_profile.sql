ALTER TABLE platform_user ADD COLUMN uid INTEGER;
ALTER TABLE platform_user ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE platform_user ADD COLUMN avatar TEXT;
CREATE UNIQUE INDEX platform_user_uid ON platform_user(uid);
