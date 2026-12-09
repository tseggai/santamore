/**
 * An event's photo album: the one link everyone who came is sent, and the
 * rules for who is sent it and when.
 */
import { eventEndTime } from "@/lib/events";

const ALBUM_CODE = /^[0-9a-f]{32}$/;
const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The album's code as stored, or null when the text is not a code at all. */
export function cleanAlbumCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toLowerCase();
  return ALBUM_CODE.test(code) ? code : null;
}

/** A photograph's id as stored, or null: the album addresses photographs by id, never by their own code. */
export function cleanPhotoId(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim().toLowerCase();
  return PHOTO_ID.test(id) ? id : null;
}

/** The album's page (without the locale), or one photograph in it. */
export function albumPath(code: string, photoId?: string): string {
  return photoId ? `/album/${code}/${photoId}` : `/album/${code}`;
}

/** How long after an event ends the link still goes out on its own; older events are sent by hand. */
export const ALBUM_AUTO_HOURS = 48;

/**
 * Whether the album link should go out by itself now: the event is over,
 * and not long over. The window keeps the daily job from writing to the
 * guests of an event from weeks ago the first time it runs.
 */
export function albumDue(event: { starts_at: string | null; ends_at?: string | null }, now: number = Date.now()): boolean {
  const end = eventEndTime(event);
  return end !== null && end < now && now - end <= ALBUM_AUTO_HOURS * 3_600_000;
}

export interface AlbumBooking {
  id: string;
  /** Set on a guest's seat: the booking it belongs to. */
  partyOf: string | null;
  email: string | null;
  name: string | null;
  locale: string | null;
  status: string;
  checkedInAt: string | null;
  albumSentAt: string | null;
}

export interface AlbumRecipient {
  /** The bookings this letter answers for; all are marked sent with it. */
  ids: string[];
  email: string;
  name: string;
  locale: string | null;
}

/**
 * Who is sent an event's album link: one letter per address, to the people
 * who registered (a guest's seat carries the address of whoever brought
 * them). When the door checked people in, only bookings with someone in
 * are written to; when it did not, everyone who registered is. Cancelled
 * bookings, and those already sent the link, are left out.
 */
export function albumRecipients(rows: AlbumBooking[]): AlbumRecipient[] {
  const live = rows.filter((row) => row.status !== "cancelled");
  const doorUsed = live.some((row) => row.checkedInAt);
  const arrived = new Set(live.filter((row) => row.checkedInAt).map((row) => row.partyOf ?? row.id));
  const letters = new Map<string, AlbumRecipient>();
  for (const row of live) {
    const email = (row.email ?? "").trim().toLowerCase();
    if (row.partyOf || !email || row.albumSentAt) continue;
    if (doorUsed && !arrived.has(row.id)) continue;
    const letter = letters.get(email) ?? { ids: [], email, name: (row.name ?? "").trim(), locale: row.locale };
    letter.ids.push(row.id);
    letters.set(email, letter);
  }
  return [...letters.values()];
}
