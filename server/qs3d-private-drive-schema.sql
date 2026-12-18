-- Upstream Strada MIT migration, with idempotent setup and retired-room replay guard.
CREATE TABLE IF NOT EXISTS private_drive (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  room TEXT NOT NULL,
  host_key TEXT NOT NULL,
  guest_key TEXT,
  pin TEXT,
  setup TEXT NOT NULL,
  opened INTEGER NOT NULL,
  start_at INTEGER NOT NULL DEFAULT 0,
  host_seen INTEGER NOT NULL,
  guest_seen INTEGER NOT NULL DEFAULT 0,
  host_frame TEXT,
  guest_frame TEXT,
  offer TEXT,
  answer TEXT
);
CREATE TABLE IF NOT EXISTS retired_drive(room TEXT PRIMARY KEY,retired INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS retired_drive_age ON retired_drive(retired);
CREATE TRIGGER IF NOT EXISTS private_drive_retire_on_close AFTER DELETE ON private_drive
BEGIN
 INSERT OR REPLACE INTO retired_drive VALUES(OLD.room,max(OLD.opened,OLD.host_seen,OLD.guest_seen));
END;
CREATE TRIGGER IF NOT EXISTS private_drive_retire_on_replace AFTER UPDATE OF room ON private_drive
WHEN OLD.room <> NEW.room
BEGIN
 INSERT OR REPLACE INTO retired_drive VALUES(OLD.room,max(OLD.opened,OLD.host_seen,OLD.guest_seen));
END;
