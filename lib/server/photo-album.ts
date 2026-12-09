import "server-only";

import { buildAlbumEmail } from "@/lib/email/album";
import { sendEmail } from "@/lib/email/send";
import { albumDue, albumPath, albumRecipients, cleanAlbumCode, cleanPhotoId, type AlbumBooking } from "@/lib/photo-album";
import { PHOTO_BUCKET, boothSettings, type BoothSettings } from "@/lib/photo-booth";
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
    const { count } = await service.from("event_photos").select("id", { count: "exact", head: true }).eq("event_id", event.id).eq("is_minor", false);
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

    let sentHere = 0;
    for (const recipient of recipients) {
      const locale = (routing.locales as readonly string[]).includes(recipient.locale ?? "") ? (recipient.locale as Locale) : routing.defaultLocale;
      try {
        await sendEmail(await buildAlbumEmail({ locale, name: recipient.name, email: recipient.email, eventName: event.name, url: `${siteOrigin()}/${locale}${albumPath(code)}`, photos: count }));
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
