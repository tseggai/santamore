-- ============================================================================
-- Santamore — the year on the Money page counts what is pledged
-- Apply AFTER 20261211000100_entry_pledges_count.sql (it reads the kind
-- column added there). Re-runnable.
--
-- While the bank account is not open every gift of the year is a pledge,
-- so the public Money page for 2026 read "Raised €0 · Donors 0" beside a
-- cause that showed its pledges (owner decision 2026-12-11: count the
-- pledges now; from next year payments are taken on the site and there
-- are none).
--
-- Two public views, both over v_pledges_open and so the same promises the
-- cause already counts:
--   v_public_year_pledges      per year: what is pledged, that plus what the
--                              year received, and the distinct people behind
--                              both. The year is the pledge's date, as the
--                              ledger dates a gift.
--   v_public_year_pledge_wall  the year's donation pledges one by one, for
--                              the donor wall: the name the donor chose to
--                              show (none if anonymous), amount, where to.
-- A pledge to a cause that is not public stays out of both, as its money
-- stays out of the public ledger. Nothing here enters v_money_in_all.
-- ============================================================================

create or replace view public.v_public_year_pledges
  with (security_invoker = off, security_barrier = on) as
with open as (
  select extract(year from o.created_at::date)::int as year, o.amount_cents, o.donor_key
    from public.v_pledges_open o
    left join public.campaigns c on c.id = o.campaign_id
   where o.campaign_id is null or (c.is_public and (not c.is_test or public.test_mode()))
),
-- the year's public money in: the same rows v_public_year_stats sums
received as (
  select extract(year from m.entry_date)::int as year, m.amount_cents, m.donor_key
    from public.v_money_in_all m
    left join public.campaigns c on c.id = m.campaign_id
   where m.source in ('ledger', 'adjustment') or m.campaign_id is null or c.is_public
)
select
  p.year,
  p.pledged_cents,
  p.pledge_count,
  (p.pledged_cents
    + coalesce((select sum(r.amount_cents) from received r where r.year = p.year), 0))::bigint as total_cents,
  (select count(*) from (
     select o.donor_key from open o where o.year = p.year and o.donor_key is not null
     union
     select r.donor_key from received r where r.year = p.year and r.donor_key is not null
   ) k)::integer as donor_count
from (
  select o.year, sum(o.amount_cents)::bigint as pledged_cents, count(*)::integer as pledge_count
    from open o
   group by o.year
) p;

create or replace view public.v_public_year_pledge_wall
  with (security_invoker = off, security_barrier = on) as
select
  d.id,
  d.created_at::date as entry_date,
  d.net_cents as amount_cents,
  case when d.is_anonymous then null
       else coalesce(d.display_name, d.donor_name) end as display_name,
  case when f.status = 'active' and (not f.is_test or public.test_mode()) then f.title end as fundraiser_title,
  c.title as campaign_title
from public.donations d
left join public.fundraisers f on f.id = d.fundraiser_id
left join public.campaigns c on c.id = coalesce(d.campaign_id, f.campaign_id)
where d.status = 'pending'
  and d.rail = 'sepa'
  and (not d.is_test or public.test_mode())
  and (c.id is null or (c.is_public and (not c.is_test or public.test_mode())));

grant select on public.v_public_year_pledges, public.v_public_year_pledge_wall to anon, authenticated;

notify pgrst, 'reload schema';
