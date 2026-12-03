-- ============================================================================
-- Santamore — places taken per tier of an event
-- Apply AFTER 20261203000091_pledge_withdrawn.sql. Re-runnable.
--
-- A gathering can limit the places in a tier (a table plan: so many seats
-- at the round tables, so many at the long one) and let a party take a
-- whole table. The limits live in events.price_tiers (seats, table_seats);
-- the server action enforces them from registrations. This view gives the
-- public pages the one number they need to say "3 left": how many places
-- of each tier are taken, guests included. Counts only, no people.
-- ============================================================================

create or replace view public.v_public_event_tier_seats
  with (security_invoker = off, security_barrier = on) as
select
  r.event_id,
  r.tier_label,
  count(*)::integer as taken
from public.registrations r
join public.v_public_events e on e.id = r.event_id
where r.status <> 'cancelled'
  and r.tier_label is not null
group by r.event_id, r.tier_label;

grant select on public.v_public_event_tier_seats to anon, authenticated;
