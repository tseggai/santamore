-- ============================================================================
-- Santamore — photo booth: the scan is the agreement, and the gallery follows
-- Apply AFTER 20261205000093_photo_booth.sql. Re-runnable.
--
-- Owner decisions 2026-12-04:
--   • The volunteer no longer ticks an agreement. The person scans the code
--     and then holds their photograph, with Share and Delete in front of
--     them; opening the page is the proof they took it. opened_at records
--     the first time.
--   • A photograph nobody opened was most likely a mistake: the booth
--     removes it when the volunteer moves on, and clears the ones left
--     behind when it is next opened.
--   • Once opened, the photograph joins the event's public gallery, and the
--     person's page says so beside the Delete button. gallery_item_id links
--     the two so deleting one removes the other. A photograph marked as a
--     child's stays out of the gallery (Child Safeguarding Policy: a
--     child's photograph is published only with the parent's consent); the
--     child still gets the framed photograph.
-- ============================================================================

alter table public.event_photos
  add column if not exists opened_at        timestamptz,
  add column if not exists gallery_item_id  uuid references public.gallery_items (id) on delete set null;

create index if not exists event_photos_unopened_idx on public.event_photos (event_id, created_at) where opened_at is null;
