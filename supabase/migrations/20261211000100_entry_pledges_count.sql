-- ============================================================================
-- Santamore — a cause counts the entry contributions pledged at its events
-- Apply AFTER 20261211000099_photo_people.sql. Re-runnable.
--
-- A cause showed donation pledges only. A table reserved at the ball, a
-- seat at the brunch: each is a contribution promised to the same cause,
-- and none of it reached the cause's progress until staff had matched the
-- transfer (owner request 2026-12-11: the progress bar counts the event
-- contributions as well as the fundraisers' pledges).
--
-- A pending registration with an amount due, on an event whose entry
-- contributions go to the cause (fee_fund 'impact'), is now a row of
-- v_pledges_open beside the pending SEPA donations, marked kind 'entry'.
-- It carries no donor and no page, as a received entry carries none in
-- the ledger (migration 0071): it adds to the cause's amount, never to its
-- donor count, a fundraiser's page or a board. When staff confirm the
-- transfer the registration turns 'confirmed': it leaves the pledges and
-- enters v_money_in_all, so a euro is never shown twice.
-- ============================================================================

-- The same columns as before, in the same order; one more kind of row and
-- one more column to tell them apart.
create or replace view public.v_pledges_open
  with (security_invoker = off, security_barrier = on) as
select
  d.id,
  d.net_cents as amount_cents,
  d.fundraiser_id,
  -- the page is published: only then does the pledge show on a page or a board
  coalesce(f.status = 'active' and (not f.is_test or public.test_mode()), false) as on_live_page,
  coalesce(d.campaign_id, f.campaign_id) as campaign_id,
  -- the same key the ledger gives a donor, so a person is counted once across both
  coalesce('e:' || md5(lower(d.donor_email)), 'd:' || d.id::text) as donor_key,
  d.created_at,
  'donation'::text as kind
from public.donations d
left join public.fundraisers f on f.id = d.fundraiser_id
where d.status = 'pending'
  and d.rail = 'sepa'
  and (not d.is_test or public.test_mode())
union all
-- an entry contribution promised and not yet received: the payer's row
-- holds the whole party's amount (guest rows are due nothing)
select
  r.id,
  r.amount_due_cents,
  null::uuid,
  false,
  e.campaign_id,
  null::text,
  r.created_at,
  'entry'::text
from public.registrations r
join public.events e on e.id = r.event_id
where r.status = 'pending'
  and r.amount_due_cents > 0
  and e.fee_fund = 'impact'
  and (not r.is_test or public.test_mode()) and (not e.is_test or public.test_mode());

revoke all on public.v_pledges_open from public, anon, authenticated;

-- Per public cause: the amount is every open promise; the donor count is
-- the people who gave or pledged a gift (an entry row has no donor key, in
-- the pledges or in the ledger, and is left out of the count).
create or replace view public.v_public_campaign_pledges
  with (security_invoker = off, security_barrier = on) as
select
  c.id,
  c.slug,
  p.pledged_cents,
  p.pledge_count,
  -- the part pledged through fundraisers' pages, for the fundraisers board
  p.pages_pledged_cents,
  (p.pledged_cents
    + coalesce((select sum(m.amount_cents) from public.v_money_in_all m where m.campaign_id = c.id), 0))::bigint as total_cents,
  (select count(*) from (
     select o.donor_key from public.v_pledges_open o where o.campaign_id = c.id and o.donor_key is not null
     union
     select m.donor_key from public.v_money_in_all m where m.campaign_id = c.id and m.donor_key is not null
   ) k)::integer as donor_count
from public.campaigns c
join (
  select o.campaign_id, sum(o.amount_cents)::bigint as pledged_cents, count(*)::integer as pledge_count,
         coalesce(sum(o.amount_cents) filter (where o.on_live_page), 0)::bigint as pages_pledged_cents
  from public.v_pledges_open o
  where o.campaign_id is not null
  group by o.campaign_id
) p on p.campaign_id = c.id
where c.is_public;

grant select on public.v_public_campaign_pledges to anon, authenticated;

-- What is promised and not yet received, for the console's Money summary:
-- one row, staff only. Donation pledges and entry contributions apart, and
-- their sum, so the page adds nothing up itself.
create or replace view public.v_pledges_summary
  with (security_invoker = off, security_barrier = on) as
select
  coalesce(sum(o.amount_cents), 0)::bigint                                   as total_cents,
  coalesce(sum(o.amount_cents) filter (where o.kind = 'donation'), 0)::bigint as donation_cents,
  (count(*) filter (where o.kind = 'donation'))::integer                     as donation_count,
  coalesce(sum(o.amount_cents) filter (where o.kind = 'entry'), 0)::bigint    as entry_cents,
  (count(*) filter (where o.kind = 'entry'))::integer                        as entry_count
from public.v_pledges_open o
where public.is_staff();

revoke all on public.v_pledges_summary from public, anon;
grant select on public.v_pledges_summary to authenticated;

notify pgrst, 'reload schema';
