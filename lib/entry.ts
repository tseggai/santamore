/**
 * Entry codes: the code a registration carries, shown as a QR code and
 * scanned at the door. One code admits a booking: the person who registered
 * and the guests under them, each checked in on their own.
 */

const ENTRY_CODE = /^[0-9a-f]{32}$/;

/** The code as stored, or null when the text is not a code at all. */
export function cleanEntryCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toLowerCase();
  return ENTRY_CODE.test(code) ? code : null;
}

/**
 * The code inside whatever a scanner read: our QR codes carry the entry
 * page's address, so the code is its last part. Text that is not one of
 * our entry codes gives null.
 */
export function entryCodeFromScan(text: string | null | undefined): string | null {
  const read = (text ?? "").trim();
  const inAddress = /\/ulaz\/([0-9a-fA-F]{32})(?:[/?#]|$)/.exec(read);
  return cleanEntryCode(inAddress ? inAddress[1] : read);
}

/** The page a code opens (without the locale). */
export function entryPath(code: string): string {
  return `/ulaz/${code}`;
}

export interface EntryPerson {
  id: string;
  /** A seat of a whole table may have no name yet. */
  name: string | null;
  tierLabel: string | null;
  checkedInAt: string | null;
}

/** How many of a booking's people are in. */
export function arrivedCount(people: Pick<EntryPerson, "checkedInAt">[]): number {
  return people.filter((person) => person.checkedInAt).length;
}

/** "none" before anyone is in, "all" once the code is used up, "some" in between. */
export function entryState(people: Pick<EntryPerson, "checkedInAt">[]): "none" | "some" | "all" {
  const arrived = arrivedCount(people);
  if (arrived === 0) return "none";
  return arrived >= people.length ? "all" : "some";
}

/** When the code was used up: the moment the last person came in. Null until everyone is in. */
export function usedAt(people: Pick<EntryPerson, "checkedInAt">[]): string | null {
  if (people.length === 0 || entryState(people) !== "all") return null;
  return people.map((person) => person.checkedInAt as string).sort().at(-1) ?? null;
}
