-- ============================================================================
-- Santamore — the picture behind this year's cause
-- Apply AFTER 20261211000100_entry_pledges_count.sql. Re-runnable.
--
-- Owner request 2026-12-11: Santamore 26 leads the landing page, with this
-- picture behind it. The file ships with the site (public/causes/), so the
-- cover is a site path, which galleryImageUrl uses as it is. A cover uploaded
-- in the console (Causes, the cause, Cover) replaces it like any other.
-- ============================================================================

update public.campaigns
   set cover_path = '/causes/santamore-26.jpg'
 where slug = 'santamore-26'
   -- only when the cause has no cover: one uploaded in the console is never replaced
   and cover_path is null;
