-- ============================================================================
-- Santamore — the legal pack: the key of the foundation guide's translation
-- Apply AFTER 20261211000103_pledges_total.sql. Re-runnable.
--
-- The pack now has a second registration, as a foundation, with its own
-- guide. Its forms (form:02f …) and blanks (the fields row) already fit the
-- key check of 0083. The one new key is the cached translation of that guide
-- into Russian or Turkish, i18n:fguide:<lang>; this widens the check for it.
-- Until it is applied, everything works except saving that translation.
-- ============================================================================

alter table public.legal_pack drop constraint if exists legal_pack_key_check;
alter table public.legal_pack
  add constraint legal_pack_key_check
  check (key ~ '^(fields|checks|draft:[a-z0-9-]{1,60}|form:[0-9]{2}[a-z]?|i18n:(labels|guide|fguide|form:[0-9]{2}[a-z]?|draft:[a-z0-9-]{1,60}):(ru|tr))$');
