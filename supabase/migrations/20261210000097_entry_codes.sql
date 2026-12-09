-- ============================================================================
-- Santamore — entry codes and check-in (owner request 2026-12-09)
--
-- Every registration carries a code of its own. It is sent to the person as a
-- QR code, staff scan it at the door, and the registration remembers when it
-- was checked in, so a second scan says "already used". A booking's guests are
-- rows of their own and are checked in one by one under the payer's code.
--
-- The code is the whole of the access check on the entry page (like a photo
-- booth code), so it is long and random: 32 hex characters. Staff write the
-- check-in through the existing registrations_staff_update policy; nothing
-- new is opened to the public.
-- ============================================================================

alter table public.registrations
  add column if not exists entry_code    text default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists checked_in_at timestamptz,
  add column if not exists checked_in_by uuid references public.profiles (id),
  add column if not exists entry_sent_at timestamptz;

-- Rows that were there before the column: each gets a code of its own.
update public.registrations
   set entry_code = replace(gen_random_uuid()::text, '-', '')
 where entry_code is null;

create unique index if not exists registrations_entry_code_key on public.registrations (entry_code);
