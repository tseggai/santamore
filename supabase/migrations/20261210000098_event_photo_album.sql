-- ============================================================================
-- Santamore — one album link for an event's photographs
-- (owner decisions 2026-12-09)
--
-- After an event everyone who came gets the same link: a page with all of the
-- event's booth photographs, where each person finds their own, frames it and
-- shares it from home. The link is the access check, like a photo's own code,
-- so it is long and random. Nobody can delete from the album: "remove this
-- photo" is a request, marked on the photograph, that staff act on in the
-- booth console.
--
-- registrations.album_sent_at keeps the link from being sent to someone
-- twice; registrations.locale remembers the language a person registered in,
-- so emails that follow are written in it.
--
-- Nothing new is granted to the public: the album is read server-side.
-- ============================================================================

alter table public.event_photo_booths
  add column if not exists album_code text default replace(gen_random_uuid()::text, '-', '');

update public.event_photo_booths
   set album_code = replace(gen_random_uuid()::text, '-', '')
 where album_code is null;

create unique index if not exists event_photo_booths_album_code_key on public.event_photo_booths (album_code);

alter table public.event_photos
  add column if not exists removal_requested_at timestamptz;

alter table public.registrations
  add column if not exists album_sent_at timestamptz,
  add column if not exists locale        text check (locale is null or locale in ('me', 'en', 'ru'));
