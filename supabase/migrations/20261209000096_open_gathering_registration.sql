-- ============================================================================
-- Santamore — a gathering takes a registration without an account
-- (owner decision 2026-12-07)
--
-- Signing in before reserving a place, and clicking a link in an email to
-- sign in, cost us people at the door of every Santamore Week event. A
-- gathering now takes a name and an email and that is all; the registration
-- simply belongs to no account. Races and challenges still register under
-- an account. Inserts stay service-role, so row-level security is unchanged:
-- a registration without an account is read by staff only.
-- ============================================================================

alter table public.registrations alter column user_id drop not null;

-- The event page says "few places left" only when few are left. It needs one
-- number for that: how many places of the event are taken, guests included.
-- A count, no people.
create or replace view public.v_public_event_places
  with (security_invoker = off, security_barrier = on) as
select
  r.event_id,
  count(*)::integer as taken
from public.registrations r
join public.v_public_events e on e.id = r.event_id
where r.status <> 'cancelled'
group by r.event_id;

grant select on public.v_public_event_places to anon, authenticated;

-- The happy hour at Crush starts at 16:30, not 17:00 (owner, 2026-12-07).
-- Touches only that event, and only while it still carries the old time.
update public.events
   set starts_at = '2026-12-12 16:30:00+01'
 where slug = 'charity-happy-hour-crush'
   and starts_at = '2026-12-12 17:00:00+01';
