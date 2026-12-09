-- ============================================================================
-- Santamore — who is in a photograph (owner request 2026-12-09)
--
-- The album link is one for everyone. So that a person does not have to hunt
-- for themselves in it, the volunteer at the booth can name who is in a
-- photograph: people from the event's guest list, as many as are in the
-- picture. Those photographs come first, as "your photos", in that person's
-- email and at the top of the album when they open it from that email.
--
-- A link table, because a photograph often holds a couple or a group. Staff
-- only, like the photographs themselves; nothing is granted to the public.
-- ============================================================================

create table if not exists public.event_photo_people (
  photo_id        uuid not null references public.event_photos (id) on delete cascade,
  registration_id uuid not null references public.registrations (id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (photo_id, registration_id)
);

create index if not exists event_photo_people_registration_idx on public.event_photo_people (registration_id);

alter table public.event_photo_people enable row level security;

grant select, insert, delete on public.event_photo_people to authenticated;

drop policy if exists event_photo_people_staff on public.event_photo_people;
create policy event_photo_people_staff on public.event_photo_people
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());
