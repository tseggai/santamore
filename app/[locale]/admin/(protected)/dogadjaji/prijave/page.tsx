import { getTranslations } from "next-intl/server";

import { RegistrationsManager, type RegistrationEvent, type RegistrationListRow } from "@/components/admin/RegistrationsManager";
import { formatIbanForDisplay } from "@/lib/epc-qr";
import { eventEnded } from "@/lib/events";
import { getOrgBankDetails, hasBankDetails } from "@/lib/org";
import { photosDraft, reminderDraft, type RegistrationStatus } from "@/lib/registrations";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

interface Row {
  id: string;
  event_id: string;
  party_of: string | null;
  participant_name: string | null;
  participant_email: string | null;
  participant_phone: string | null;
  tier_label: string | null;
  distance: string | null;
  shirt_size: string | null;
  bib_number: string | null;
  waiver_signed_at: string | null;
  amount_due_cents: number | null;
  amount_paid_cents: number | null;
  payment_reference: string | null;
  status: RegistrationStatus;
  created_at: string | null;
  /** Migration 0095; absent before it. */
  reminded_at?: string | null;
  /** Migration 0097; absent before it. */
  entry_code?: string | null;
  entry_sent_at?: string | null;
  checked_in_at?: string | null;
  profile: { full_name: string | null } | { full_name: string | null }[] | null;
}

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * Everyone registered, for every event: the list opens on the current
 * events, with the past ones a click away. `?event=<id>` opens one event's
 * list, wherever it falls.
 */
export default async function AdminRegistrationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ event?: string }> }) {
  const [{ locale }, { event: eventParam }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();

  const [{ data: eventRows }, { data: registrationRows, error: registrationsError }] = await Promise.all([
    supabase.from("events").select("id, name, kind, starts_at, ends_at").order("starts_at", { ascending: true }).limit(500),
    // "*" so the list works before and after migration 0095 (reminded_at). The account is named by its
    // column: registrations point at profiles twice (the account, and who checked the person in).
    supabase.from("registrations").select("*, profile:profiles!user_id(full_name)").order("created_at", { ascending: false }).limit(5000),
  ]);

  const now = Date.now();
  const events: RegistrationEvent[] = ((eventRows ?? []) as { id: string; name: string; kind: string; starts_at: string | null; ends_at: string | null }[]).map((event) => ({
    id: event.id,
    name: event.name,
    kind: event.kind,
    starts_at: event.starts_at,
    ended: eventEnded(event, now),
  }));

  const all = (registrationRows ?? []) as unknown as Row[];
  const guestsOf = new Map<string, RegistrationListRow["guests"]>();
  for (const row of all) {
    if (!row.party_of || row.status === "cancelled") continue;
    guestsOf.set(row.party_of, [...(guestsOf.get(row.party_of) ?? []), { id: row.id, name: row.participant_name, tier_label: row.tier_label, checked_in_at: row.checked_in_at ?? null }]);
  }
  // A guest is a place, not a registration of its own: it is listed under the person who brought it.
  const rows: RegistrationListRow[] = all
    .filter((row) => !row.party_of)
    .map((row) => ({
      id: row.id,
      event_id: row.event_id,
      name: row.participant_name?.trim() || one(row.profile)?.full_name?.trim() || "—",
      email: row.participant_email,
      phone: row.participant_phone,
      tier_label: row.tier_label,
      distance: row.distance,
      shirt_size: row.shirt_size,
      bib_number: row.bib_number,
      waiver_signed_at: row.waiver_signed_at,
      amount_due_cents: Number(row.amount_due_cents ?? 0),
      amount_paid_cents: Number(row.amount_paid_cents ?? 0),
      payment_reference: row.payment_reference,
      status: row.status,
      created_at: row.created_at,
      reminded_at: row.reminded_at ?? null,
      entry_code: row.entry_code ?? null,
      entry_sent_at: row.entry_sent_at ?? null,
      checked_in_at: row.checked_in_at ?? null,
      guests: guestsOf.get(row.id) ?? [],
    }));

  const bank = getOrgBankDetails();
  const tAdmin = await getTranslations("admin");
  const templates = [
    { key: "reminder", label: tAdmin("regTemplateReminder"), ...reminderDraft(locale as Locale, hasBankDetails(bank) ? { name: bank.name, iban: formatIbanForDisplay(bank.iban) } : null) },
    { key: "photos", label: tAdmin("regTemplatePhotos"), ...photosDraft(locale as Locale) },
  ];

  // A list that failed to load must never read as "nobody registered".
  if (registrationsError) {
    console.error("[registrations] list failed:", registrationsError.code, registrationsError.message);
    const t = await getTranslations("admin");
    return (
      <div className="py-8">
        <p role="alert" className="rounded-lg bg-red px-5 py-4 text-[16px] font-bold text-paper">{t("regLoadFailed")}</p>
      </div>
    );
  }

  return (
    <div className="py-8">
      <RegistrationsManager rows={rows} events={events} initialEventId={events.some((event) => event.id === eventParam) ? (eventParam ?? null) : null} templates={templates} />
    </div>
  );
}
