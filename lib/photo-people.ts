/**
 * Naming who is in a booth photograph: the event's guest list as the booth
 * offers it, and what the volunteer typed read against it.
 */

export interface GuestOption {
  /** The registration: the person's own, or a guest's seat. */
  id: string;
  /** How the volunteer finds them: the name, told apart from a namesake by the person they came with. */
  label: string;
}

/** The guest list as the booth offers it: one line per named person, in order, namesakes told apart. */
export function guestOptions(rows: { id: string; name: string | null; hostName: string | null }[]): GuestOption[] {
  const named = rows.filter((row) => row.name?.trim());
  const count = new Map<string, number>();
  for (const row of named) count.set(row.name!.trim().toLowerCase(), (count.get(row.name!.trim().toLowerCase()) ?? 0) + 1);
  return named
    .map((row) => {
      const name = row.name!.trim();
      const twice = (count.get(name.toLowerCase()) ?? 0) > 1;
      return { id: row.id, label: twice && row.hostName ? `${name} (${row.hostName})` : name };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The guest the volunteer means: the name matched whole, whatever the case,
 * or, when what they typed fits exactly one name, that one. Null when it
 * fits none or several, so nothing is saved on a guess.
 */
export function findGuest(text: string, guests: GuestOption[]): GuestOption | null {
  const typed = text.trim().toLowerCase();
  if (!typed) return null;
  const exact = guests.find((guest) => guest.label.toLowerCase() === typed);
  if (exact) return exact;
  const partial = guests.filter((guest) => guest.label.toLowerCase().includes(typed));
  return partial.length === 1 ? partial[0] : null;
}

/**
 * The photographs that are a booking's own: those naming the person who
 * registered or any of the guests under them. `tags` are (photo, person)
 * pairs; `bookingOf` gives each person's booking.
 */
export function ownPhotoIds(bookingIds: string[], tags: { photoId: string; registrationId: string }[], bookingOf: Map<string, string>): string[] {
  const mine = new Set(bookingIds);
  const found: string[] = [];
  for (const tag of tags) {
    const booking = bookingOf.get(tag.registrationId) ?? tag.registrationId;
    if (mine.has(booking) && !found.includes(tag.photoId)) found.push(tag.photoId);
  }
  return found;
}
