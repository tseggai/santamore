import "server-only";

import { cleanEntryCode, type EntryPerson } from "@/lib/entry";
import { createServiceClient } from "@/lib/supabase/admin";

export interface EntryRecord {
  code: string;
  /** The booking's own status; a cancelled booking admits nobody. */
  status: "pending" | "confirmed" | "cancelled";
  email: string | null;
  amountDueCents: number;
  amountPaidCents: number;
  event: { id: string; name: string; slug: string; startsAt: string | null; venue: string | null };
  /** The person who registered first, then the people they bring. */
  people: EntryPerson[];
}

/**
 * A booking by its entry code. The code is the whole of the access check:
 * registrations are closed to the public, so this server-side read is the
 * only door, and it opens on an exact code or not at all. Before migration
 * 0097 there are no codes, and nothing is found.
 */
export async function findEntry(rawCode: string): Promise<EntryRecord | null> {
  const code = cleanEntryCode(rawCode);
  if (!code) return null;
  const service = createServiceClient();
  const { data: payer, error } = await service.from("registrations").select("*").eq("entry_code", code).is("party_of", null).maybeSingle();
  if (error || !payer) return null;
  const [{ data: guests }, { data: event }] = await Promise.all([
    service.from("registrations").select("*").eq("party_of", payer.id).neq("status", "cancelled").order("created_at", { ascending: true }).limit(100),
    service.from("events").select("id, name, slug, starts_at, venue").eq("id", payer.event_id).maybeSingle(),
  ]);
  if (!event) return null;
  const person = (row: Record<string, unknown>): EntryPerson => ({
    id: row.id as string,
    name: ((row.participant_name as string | null) ?? "").trim() || null,
    tierLabel: (row.tier_label as string | null) ?? null,
    checkedInAt: (row.checked_in_at as string | null) ?? null,
  });
  return {
    code,
    status: payer.status,
    email: payer.participant_email ?? null,
    amountDueCents: Number(payer.amount_due_cents ?? 0),
    amountPaidCents: Number(payer.amount_paid_cents ?? 0),
    event: { id: event.id, name: event.name, slug: event.slug, startsAt: event.starts_at, venue: event.venue },
    people: [person(payer), ...((guests ?? []) as Record<string, unknown>[]).map(person)],
  };
}

/** The entry code of a registration just made; null before migration 0097. */
export async function entryCodeOf(registrationId: string): Promise<string | null> {
  const { data, error } = await createServiceClient().from("registrations").select("entry_code").eq("id", registrationId).maybeSingle();
  if (error || !data) return null;
  return cleanEntryCode((data as { entry_code?: string | null }).entry_code);
}
