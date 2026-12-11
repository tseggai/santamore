-- ============================================================================
-- Santamore — the all-years figures count what is pledged
-- Apply AFTER 20261211000102_year_pledges.sql. Re-runnable.
--
-- Owner decision 2026-12-11: while the site takes pledges only, the home
-- page's "so far" figure and the Money page's all-years view count the
-- pledges too, as the cause and the year already do.
--
-- v_public_pledges_total is one row over v_pledges_open, the same promises:
-- what is pledged, that plus everything the public ledger has received, and
-- the distinct donors behind both. A pledge to a cause that is not public
-- stays out, as its money stays out of the public ledger. Nothing here
-- enters v_money_in_all, and v_public_ledger_summary is unchanged.
-- ============================================================================

create or replace view public.v_public_pledges_total
  with (security_invoker = off, security_barrier = on) as
with open as (
  select o.amount_cents, o.donor_key
    from public.v_pledges_open o
    left join public.campaigns c on c.id = o.campaign_id
   where o.campaign_id is null or (c.is_public and (not c.is_test or public.test_mode()))
),
-- the public money in: the same rows v_public_ledger_summary sums
received as (
  select m.amount_cents, m.donor_key
    from public.v_money_in_all m
    left join public.campaigns c on c.id = m.campaign_id
   where m.source in ('ledger', 'adjustment') or m.campaign_id is null or c.is_public
)
select
  coalesce((select sum(o.amount_cents) from open o), 0)::bigint as pledged_cents,
  (select count(*) from open)::integer as pledge_count,
  (coalesce((select sum(o.amount_cents) from open o), 0)
    + coalesce((select sum(r.amount_cents) from received r), 0))::bigint as total_cents,
  (select count(*) from (
     select o.donor_key from open o where o.donor_key is not null
     union
     select r.donor_key from received r where r.donor_key is not null
   ) k)::integer as donor_count;

grant select on public.v_public_pledges_total to anon, authenticated;

notify pgrst, 'reload schema';
