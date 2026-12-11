import "server-only";

import { buildAlbumEmail } from "@/lib/email/album";
import { sendEmail } from "@/lib/email/send";
import { albumDue, albumPath, albumRecipients, cleanAlbumCode, cleanPhotoId, type AlbumBooking } from "@/lib/photo-album";
import { cleanEntryCode } from "@/lib/entry";
import { PHOTO_BUCKET, boothSettings, type BoothSettings } from "@/lib/photo-booth";
import { removePhotoById } from "@/lib/server/photo-booth";
import { ownPhotoIds } from "@/lib/photo-people";
import { siteOrigin } from "@/lib/site";
import { createServiceClient } from "@/lib/supabase/admin";
import { routing, type Locale } from "@/i18n/routing";

export interface AlbumPhoto {
  id: string;
  createdAt: string;
  /** Someone asked for it to be taken down; staff have not acted yet. */
  removalRequested: boolean;
}

export interface AlbumRecord {
  code: string;
  event: { id: string; name: string; slug: string; kind: string; startsAt: string | null; isPublished: boolean };
  settings: BoothSettings;
  /** Newest first. A child's photograph is never in the album. */
  photos: AlbumPhoto[];
}

/**
 * An event's album by its code. The code is the whole of the access check:
 * the tables and the bucket are closed to the public, so this server-side
 * read is the only door. Before migration 0098 there are no album codes,
 * and nothing is found.
 */
export async function findAlbum(rawCode: string): Promise<AlbumRecord | null> {
  const code = cleanAlbumCode(rawCode);
  if (!code) return null;
  const service = createServiceClient();
  const { data: booth, error } = await service.from("event_photo_booths").select("*").eq("album_code", code).maybeSingle();
  if (error || !booth) return null;
  const [{ data: event }, { data: rows }] = await Promise.all([
    service.from("events").select("id, name, slug, kind, starts_at, is_published").eq("id", booth.event_id).maybeSingle(),
    service.from("event_photos").select("*").eq("event_id", booth.event_id).eq("is_minor", false).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (!event) return null;
  return {
    code,
    event: { id: event.id, name: event.name, slug: event.slug, kind: event.kind, startsAt: event.starts_at, isPublished: Boolean(event.is_published) },
    settings: boothSettings(booth, event.kind),
    photos: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({ id: row.id as string, createdAt: row.created_at as string, removalRequested: Boolean(row.removal_requested_at) })),
  };
}

/**
 * The album's photographs that are one person's own: those a volunteer
 * named them, or a guest of theirs, in. The person is known by the entry
 * code their album link carries. Empty when the code is not this event's,
 * when nobody was named, and before migration 0099.
 */
export async function albumOwnPhotos(album: AlbumRecord, rawEntryCode: string | null | undefined): Promise<string[]> {
  const entryCode = cleanEntryCode(rawEntryCode);
  if (!entryCode) return [];
  const service = createServiceClient();
  const { data: person, error } = await service.from("registrations").select("id, party_of, event_id").eq("entry_code", entryCode).maybeSingle();
  if (error || !person || person.event_id !== album.event.id) return [];
  const bookingId = (person.party_of as string | null) ?? (person.id as string);
  const { data: guests } = await service.from("registrations").select("id").eq("party_of", bookingId).limit(100);
  const ids = [bookingId, ...((guests ?? []) as { id: string }[]).map((guest) => guest.id)];
  const { data: tags, error: tagError } = await service.from("event_photo_people").select("photo_id").in("registration_id", ids).limit(1000);
  if (tagError || !tags) return [];
  const named = new Set((tags as { photo_id: string }[]).map((tag) => tag.photo_id));
  return album.photos.filter((photo) => named.has(photo.id)).map((photo) => photo.id);
}

/**
 * Someone named in a photograph deletes it, from the album link that was
 * emailed to them (owner decision 2026-12-11). The entry code in that link
 * says who they are; the photograph must be one they, or a guest of theirs,
 * were named in. It goes everywhere: the album, the gallery, our storage.
 */
export async function removeOwnAlbumPhoto(rawCode: string, rawPhotoId: string, rawEntryCode: string): Promise<boolean> {
  const photoId = cleanPhotoId(rawPhotoId);
  const album = photoId ? await findAlbum(rawCode) : null;
  if (!album || !photoId) return false;
  const own = await albumOwnPhotos(album, rawEntryCode);
  if (!own.includes(photoId)) return false;
  return removePhotoById(photoId);
}

/** One of the album's pictures, for the route that serves it; null when it is not in this album or is gone. */
export async function readAlbumPhoto(rawCode: string, rawPhotoId: string): Promise<Blob | null> {
  const photoId = cleanPhotoId(rawPhotoId);
  const album = photoId ? await findAlbum(rawCode) : null;
  if (!album || !album.photos.some((photo) => photo.id === photoId)) return null;
  const service = createServiceClient();
  const { data: row } = await service.from("event_photos").select("storage_path").eq("id", photoId).maybeSingle();
  if (!row) return null;
  const { data, error } = await service.storage.from(PHOTO_BUCKET).download(row.storage_path);
  return error ? null : data;
}

/** Someone asks for a photograph to be taken down: marked for staff, who decide in the booth console. Asking twice changes nothing. */
export async function requestAlbumRemoval(rawCode: string, rawPhotoId: string): Promise<boolean> {
  const photoId = cleanPhotoId(rawPhotoId);
  const album = photoId ? await findAlbum(rawCode) : null;
  if (!album || !album.photos.some((photo) => photo.id === photoId)) return false;
  const { error } = await createServiceClient().from("event_photos").update({ removal_requested_at: new Date().toISOString() }).eq("id", photoId).is("removal_requested_at", null);
  return !error;
}

/** The event's album code, making the booth's row when the event has none yet. Null before migration 0098. */
export async function albumCodeFor(eventId: string): Promise<string | null> {
  const service = createServiceClient();
  await service.from("event_photo_booths").upsert({ event_id: eventId }, { onConflict: "event_id", ignoreDuplicates: true });
  const { data, error } = await service.from("event_photo_booths").select("*").eq("event_id", eventId).maybeSingle();
  if (error || !data) return null;
  return cleanAlbumCode((data as { album_code?: string | null }).album_code);
}

/** How many of a person's own photographs a letter shows; the rest are a tap away in the album. */
const OWN_IN_EMAIL = 6;

export interface AlbumSendResult {
  /** Letters sent. */
  sent: number;
  /** Events written about. */
  events: number;
  /** The database has no album codes yet (migration 0098). */
  notReady?: boolean;
}

/**
 * Send the album link to the people who came. With `eventId`, that event
 * now (the console's button); without, every event that ended in the last
 * two days (the daily job). An event with no photographs is skipped, and
 * nobody is written to twice: each booking remembers it was sent the link.
 */
export async function sendAlbumLinks(options: { eventId?: string; now?: number } = {}): Promise<AlbumSendResult> {
  const service = createServiceClient();
  const now = options.now ?? Date.now();
  const eventQuery = service.from("events").select("id, name, starts_at, ends_at").limit(500);
  const { data: eventRows, error: eventError } = await (options.eventId ? eventQuery.eq("id", options.eventId) : eventQuery.gte("starts_at", new Date(now - 7 * 86_400_000).toISOString()));
  if (eventError || !eventRows) return { sent: 0, events: 0 };
  const events = (eventRows as { id: string; name: string; starts_at: string | null; ends_at: string | null }[]).filter((event) => options.eventId || albumDue(event, now));

  const result: AlbumSendResult = { sent: 0, events: 0 };
  for (const event of events) {
    const { data: photoRows } = await service.from("event_photos").select("id").eq("event_id", event.id).eq("is_minor", false).order("created_at", { ascending: false }).limit(1000);
    const inAlbum = ((photoRows ?? []) as { id: string }[]).map((photo) => photo.id);
    const count = inAlbum.length;
    if (!count) continue;
    const { data: rows, error } = await service.from("registrations").select("*").eq("event_id", event.id).limit(5000);
    if (error || !rows) continue;
    const bookings: AlbumBooking[] = (rows as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      partyOf: (row.party_of as string | null) ?? null,
      email: (row.participant_email as string | null) ?? null,
      name: (row.participant_name as string | null) ?? null,
      locale: (row.locale as string | null) ?? null,
      status: row.status as string,
      checkedInAt: (row.checked_in_at as string | null) ?? null,
      albumSentAt: (row.album_sent_at as string | null) ?? null,
    }));
    const recipients = albumRecipients(bookings);
    if (recipients.length === 0) continue;
    const code = await albumCodeFor(event.id);
    if (!code) return { ...result, notReady: true };

    // Who was named in which photograph, so each letter can put the person's own first. No table yet (before 0099): no names.
    const bookingOf = new Map(bookings.map((row) => [row.id, row.partyOf ?? row.id]));
    const entryCodeOf = new Map((rows as Record<string, unknown>[]).map((row) => [row.id as string, cleanEntryCode(row.entry_code as string | null)]));
    const { data: tagRows } = await service.from("event_photo_people").select("photo_id, registration_id").in("photo_id", inAlbum).limit(5000);
    const tags = ((tagRows ?? []) as { photo_id: string; registration_id: string }[]).map((tag) => ({ photoId: tag.photo_id, registrationId: tag.registration_id }));
    const origin = siteOrigin();

    let sentHere = 0;
    for (const recipient of recipients) {
      const locale = (routing.locales as readonly string[]).includes(recipient.locale ?? "") ? (recipient.locale as Locale) : routing.defaultLocale;
      try {
        const own = ownPhotoIds(recipient.ids, tags, bookingOf);
        const entryCode = recipient.ids.map((id) => entryCodeOf.get(id)).find(Boolean) ?? null;
        await sendEmail(
          await buildAlbumEmail({
            locale,
            name: recipient.name,
            email: recipient.email,
            eventName: event.name,
            // The link carries who it was sent to, so the album can open on their own photographs.
            url: `${origin}/${locale}${albumPath(code)}${entryCode && own.length > 0 ? `?moje=${entryCode}` : ""}`,
            photos: count,
            own: own.slice(0, OWN_IN_EMAIL).map((photoId) => ({
              // their own photographs open with who they are, so they can delete one themselves
              page: `${origin}/${locale}${albumPath(code, photoId)}${entryCode ? `?moje=${entryCode}` : ""}`,
              // A small copy through the site's image resizer: a letter should not carry full-size pictures.
              thumb: `${origin}/_next/image?url=${encodeURIComponent(`/api/album/${code}/${photoId}`)}&w=384&q=75`,
            })),
            ownTotal: own.length,
          }),
        );
        const { error: markError } = await service.from("registrations").update({ album_sent_at: new Date().toISOString() }).in("id", recipient.ids);
        // Without the mark the next run would write again: stop here rather than send twice.
        if (markError) return { ...result, sent: result.sent + sentHere + 1, events: result.events + 1, notReady: true };
        sentHere += 1;
      } catch (cause) {
        console.error("[album] link not sent:", cause instanceof Error ? cause.message : cause);
      }
    }
    if (sentHere > 0) {
      result.sent += sentHere;
      result.events += 1;
    }
  }
  return result;
}
