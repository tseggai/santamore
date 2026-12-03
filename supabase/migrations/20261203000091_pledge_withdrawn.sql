-- ============================================================================
-- Santamore — a pledge can be withdrawn
-- Apply AFTER 20261125000090_pledges_visible.sql. Re-runnable.
--
-- A donor pledges twice by mistake, or to the wrong page, or changes their
-- mind. Until now staff could only approve a pledge; the one state that took
-- it off the site was 'declined', which is what a refused card payment is
-- and says something untrue about a promise nobody refused (owner question
-- 2026-12-03).
--
-- 'withdrawn' is that state. A withdrawn pledge is no longer pending, so it
-- leaves v_pledges_open and every figure built on it, and it was never
-- approved, so it never enters the ledger. The row stays as the record, and
-- staff can put it back to 'pending'. Approved and refunded rows remain
-- immutable (enforce_donation_immutability is unchanged).
-- ============================================================================

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.donations'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) ilike '%refunded%'
  loop
    execute format('alter table public.donations drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.donations
  add constraint donations_status_check
  check (status in ('pending', 'approved', 'declined', 'refunded', 'withdrawn'));
