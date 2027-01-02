-- IANA time zone name (e.g. Asia/Kuala_Lumpur); '' means not known yet (UTC).
ALTER TABLE users ADD COLUMN time_zone VARCHAR(64) NOT NULL DEFAULT '';
