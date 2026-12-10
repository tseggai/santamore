/**
 * Parsers for the JSON columns on events (distances, price tiers). Plain
 * functions with no React so both server pages and client views can call
 * them — a "use client" module cannot export helpers to the server.
 */
export interface EventTier {
  label: string;
  amount_cents: number;
  /** Last day (YYYY-MM-DD) this price is offered — early bird and the like. */
  until?: string | null;
  /** The distance (by name) this price is for; null when it applies to every distance. */
  distance?: string | null;
  /** A gathering: how many places this tier has; null when it is not limited. */
  seats?: number | null;
  /** A gathering: the size of one table, when a party may take a whole table at once. */
  table_seats?: number | null;
}

/** A distance or category of a race, with its own number of places when it has one. */
export interface EventDistance {
  name: string;
  capacity: number | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function wholeNumber(value: unknown, min: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min ? value : null;
}

export function parseTiers(value: unknown): EventTier[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) =>
    typeof entry?.label === "string" &&
    typeof entry?.amount_cents === "number" &&
    Number.isInteger(entry.amount_cents)
      ? [
          {
            label: entry.label,
            amount_cents: entry.amount_cents,
            until: typeof entry.until === "string" && DAY.test(entry.until) ? entry.until : null,
            distance: typeof entry.distance === "string" && entry.distance.trim() !== "" ? entry.distance : null,
            seats: wholeNumber(entry.seats, 1),
            table_seats: wholeNumber(entry.table_seats, 2),
          },
        ]
      : [],
  );
}

/** The tiers still on offer today: an "until" date is valid through that whole day. */
export function activeTiers(tiers: EventTier[], now = new Date()): EventTier[] {
  const today = now.toISOString().slice(0, 10);
  return tiers.filter((tier) => !tier.until || tier.until >= today);
}

/**
 * Whether an event's tiers have all run out: it has tiers, and every one
 * is past its last day. A gathering in that state takes no more
 * reservations; without this it would fall back to a free "I'm coming".
 */
export function tiersAllExpired(tiers: EventTier[], now = new Date()): boolean {
  return tiers.length > 0 && activeTiers(tiers, now).length === 0;
}

/** Places taken per tier label: every registration that is not cancelled, guests included. */
export type TierTaken = Record<string, number>;

/** Places still free in a tier; null when the tier has no limit. Never below zero. */
export function tierSeatsLeft(tier: Pick<EventTier, "label" | "seats">, taken: TierTaken): number | null {
  if (typeof tier.seats !== "number") return null;
  return Math.max(0, tier.seats - (taken[tier.label] ?? 0));
}

/**
 * Whether to tell visitors that places are running out. We do not publish
 * how many places an event has; the number left is shown only near the end,
 * when a fifth of them, or three, are all that remain (owner decision
 * 2026-12-07). False when nothing is left: then the event says it is full.
 */
export function placesRunningLow(left: number | null, total: number | null | undefined): boolean {
  if (left === null || typeof total !== "number" || total <= 0) return false;
  return left > 0 && left <= Math.max(3, Math.ceil(total * 0.2));
}

/** Events happen in Montenegro: their day and hour are shown in its time, wherever the page is rendered or read. */
export const EVENT_TIME_ZONE = "Europe/Podgorica";

/**
 * Whether a whole table can still be taken in this tier. Seats sold one by
 * one fill a table before the next is started (staff seat the room), so a
 * table is free while at least a table's worth of places is left.
 */
export function wholeTableFree(tier: Pick<EventTier, "label" | "seats" | "table_seats">, taken: TierTaken): boolean {
  if (typeof tier.table_seats !== "number") return false;
  const left = tierSeatsLeft(tier, taken);
  return left === null || left >= tier.table_seats;
}

/** How many places a party asks for in each tier, from the tier label of each person in it. */
export function placesByTier(labels: (string | null | undefined)[]): TierTaken {
  const wanted: TierTaken = {};
  for (const label of labels) if (label) wanted[label] = (wanted[label] ?? 0) + 1;
  return wanted;
}

/** The first tier (by label) the party does not fit in, or null when every limited tier has room. */
export function tierWithoutRoom(tiers: EventTier[], wanted: TierTaken, taken: TierTaken): string | null {
  for (const tier of tiers) {
    const left = tierSeatsLeft(tier, taken);
    if (left !== null && (wanted[tier.label] ?? 0) > left) return tier.label;
  }
  return null;
}

export type EventHosting = "own" | "external";
export type BibPolicy = "none" | "we_buy";

/** The tiers on offer for one distance: those for that distance and those for every distance. */
export function tiersFor(tiers: EventTier[], distance: string | null): EventTier[] {
  return tiers.filter((tier) => !tier.distance || tier.distance === distance);
}

/** Distances were once plain strings; now each may carry its own number of places. Both shapes read. */
export function parseDistances(value: unknown): EventDistance[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") return entry.trim() ? [{ name: entry, capacity: null }] : [];
    if (entry && typeof entry.name === "string" && entry.name.trim()) {
      const capacity = typeof entry.capacity === "number" && Number.isInteger(entry.capacity) && entry.capacity >= 0 ? entry.capacity : null;
      return [{ name: entry.name, capacity }];
    }
    return [];
  });
}

export function distanceNames(value: unknown): string[] {
  return parseDistances(value).map((d) => d.name);
}

/**
 * Entry is by voluntary contribution: a tier's amount is what we suggest,
 * and the participant chooses their own, zero included. Anything above this
 * is a typo, not a gift (a gift that size goes through the donate flow).
 */
export const MAX_CONTRIBUTION_CENTS = 500_000;

/** A contribution a participant may pledge: whole cents, zero or more, within reason. */
export function isContribution(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_CONTRIBUTION_CENTS;
}

/** How long an event with no end time counts as still on after it starts. */
const OPEN_ENDED_HOURS = 12;

/**
 * Whether an event is over: past its end, or, when it has none, half a day
 * past its start, so it stays among the current ones on the day itself. The
 * console lists use it to keep finished events out of the way of live ones.
 */
export function eventEnded(event: { starts_at: string | null; ends_at?: string | null }, now: number = Date.now()): boolean {
  const end = eventEndTime(event);
  return end !== null && end < now;
}

/** When an event is over, by the same rule; null when it has no date at all. */
export function eventEndTime(event: { starts_at: string | null; ends_at?: string | null }): number | null {
  if (event.ends_at) return new Date(event.ends_at).getTime();
  if (!event.starts_at) return null;
  return new Date(event.starts_at).getTime() + OPEN_ENDED_HOURS * 3_600_000;
}
