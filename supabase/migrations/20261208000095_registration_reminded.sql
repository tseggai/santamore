-- ============================================================================
-- Santamore — when a registrant was last sent a message
-- Apply AFTER 20261206000094_photo_booth_gallery.sql. Re-runnable.
--
-- Staff can message the people registered for an event from the console (a
-- reminder about a contribution, a change of plan). reminded_at keeps the
-- time of the last one, so nobody is written to twice by two people.
-- Without this column the messages still go; the list just cannot say when.
-- ============================================================================

alter table public.registrations
  add column if not exists reminded_at timestamptz;
