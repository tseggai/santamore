-- ============================================================================
-- Santamore — photo booth: a framed photograph for the people who took part
-- Apply AFTER 20261204000092_event_tier_seats.sql. Re-runnable.
--
-- At an event a volunteer photographs someone who did the thing the event
-- asks for (ran, gave, came). The console stores the picture, the person
-- scans a QR code and lands on a page that is theirs alone: the photograph
-- in a Santamore frame carrying the event's name and its slogan, to share
-- or download.
--
--   • event_photo_booths — one row per event that uses the booth: which
--     slogan the frame carries (a ready one, or the organiser's own line).
--     No row means the ready slogan that fits the kind of event.
--   • event_photos — one row per photograph. The code is the only way to
--     it: unguessable, never listed, never indexed. Consent is recorded
--     with the picture and a row cannot exist without it; a child's needs
--     the parent's, which the same tick stands for (is_minor says whose).
--   • event-photos — a private bucket. Staff upload and remove; the public
--     page and its image are served by the server from the code, so there
--     is no public URL to a photograph and nothing here is granted to anon.
--
-- A photograph enters the site gallery only if staff later publish it
-- there by hand; this table never feeds it.
-- ============================================================================

create table if not exists public.event_photo_booths (
  event_id     uuid primary key references public.events (id) on delete cascade,
  slogan_key   text not null default 'here' check (slogan_key in ('run', 'give', 'here', 'custom')),
  slogan_text  text check (slogan_text is null or char_length(slogan_text) between 1 and 40),
  updated_at   timestamptz not null default now(),
  check (slogan_key <> 'custom' or slogan_text is not null)
);

alter table public.event_photo_booths enable row level security;
grant select, insert, update, delete on public.event_photo_booths to authenticated;

drop policy if exists event_photo_booths_staff on public.event_photo_booths;
create policy event_photo_booths_staff on public.event_photo_booths
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

create table if not exists public.event_photos (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events (id) on delete cascade,
  code          text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  storage_path  text not null,
  consent       boolean not null check (consent),
  is_minor      boolean not null default false,
  taken_by      uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists event_photos_event_idx on public.event_photos (event_id, created_at desc);

alter table public.event_photos enable row level security;
grant select, insert, delete on public.event_photos to authenticated;

drop policy if exists event_photos_staff_select on public.event_photos;
create policy event_photos_staff_select on public.event_photos
  for select to authenticated using (public.is_staff());
drop policy if exists event_photos_staff_insert on public.event_photos;
create policy event_photos_staff_insert on public.event_photos
  for insert to authenticated with check (public.is_staff());
drop policy if exists event_photos_staff_delete on public.event_photos;
create policy event_photos_staff_delete on public.event_photos
  for delete to authenticated using (public.is_staff());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-photos', 'event-photos', false, 8388608, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists event_photos_objects_staff_read on storage.objects;
create policy event_photos_objects_staff_read on storage.objects
  for select to authenticated
  using (bucket_id = 'event-photos' and public.is_staff());

drop policy if exists event_photos_objects_staff_insert on storage.objects;
create policy event_photos_objects_staff_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-photos' and public.is_staff());

drop policy if exists event_photos_objects_staff_delete on storage.objects;
create policy event_photos_objects_staff_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-photos' and public.is_staff());
