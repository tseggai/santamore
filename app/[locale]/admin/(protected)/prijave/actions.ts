"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { buildEntryEmail } from "@/lib/email/entry";
import { sendEmail } from "@/lib/email/send";
import { cleanEntryCode, type EntryPerson } from "@/lib/entry";
import { formatCents } from "@/lib/money";
import { MESSAGE_BODY_MAX, MESSAGE_RECIPIENTS_MAX, MESSAGE_SUBJECT_MAX, fillMessage } from "@/lib/registrations";
import { isStaffRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// Staff-session actions — the registrations_staff_update RLS policy is the
// enforcement, same pattern as donacije/actions.ts.

export interface ActionResult {
  ok: boolean;
}

const bibSchema = z.object({
  registrationId: z.string().uuid(),
  bib: z.string().trim().max(10),
});

/** Assign (or clear) a bib number. */
export async function setBibNumber(input: unknown): Promise<ActionResult> {
  const parsed = bibSchema.safeParse(input);
  if (!parsed.success) return { ok: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("registrations")
    .update({ bib_number: parsed.data.bib === "" ? null : parsed.data.bib })
    .eq("id", parsed.data.registrationId)
    .select("id")
    .single();
  if (error) return { ok: false };

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: true };
}

const cancelSchema = z.object({ registrationId: z.string().uuid() });

/** Cancel a registration (no-show, withdrawal before the start). */
export async function cancelRegistration(input: unknown): Promise<ActionResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { ok: false };

  const supabase = await createClient();
  const { error } = await supabase
    .from("registrations")
    .update({ status: "cancelled" })
    .eq("id", parsed.data.registrationId)
    .neq("status", "cancelled")
    .select("id")
    .single();
  if (error) return { ok: false };

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: true };
}

/** Cancel several registrations at once; the guests of each go with it (the database carries the status to them). */
export async function cancelRegistrations(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false };

  const supabase = await createClient();
  const { error } = await supabase.from("registrations").update({ status: "cancelled" }).in("id", parsed.data.ids).neq("status", "cancelled");
  if (error) return { ok: false };

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: true };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const messageSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MESSAGE_RECIPIENTS_MAX),
  subject: z.string().trim().min(1).max(MESSAGE_SUBJECT_MAX),
  body: z.string().trim().min(1).max(MESSAGE_BODY_MAX),
  locale: z.enum(["me", "en", "ru"]),
});

export interface MessageResult {
  ok: boolean;
  /** How many were sent, and how many were left out (cancelled, no address, or the send failed). */
  sent: number;
  skipped: number;
}

/**
 * Staff write to people registered for an event: a reminder about a
 * contribution, a change of plan. One email each, with {name}, {event},
 * {amount} and {reference} filled in from that person's own registration.
 * Cancelled registrations and those without an address are left out.
 *
 * Unlike the other actions here this one sends something, so it checks the
 * role itself and does not lean on row-level security alone: a member can
 * read their own registration, and must not be able to mail from our address.
 */
export async function messageRegistrants(input: unknown): Promise<MessageResult> {
  const none = { ok: false, sent: 0, skipped: 0 };
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return none;
  const { ids, subject, body, locale } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return none;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!isStaffRole(profile?.role)) return none;

  const { data: rows, error } = await supabase
    .from("registrations")
    .select("id, event_id, status, participant_name, participant_email, amount_due_cents, payment_reference, party_of")
    .in("id", ids);
  if (error || !rows) return none;
  const eventIds = [...new Set(rows.map((row) => row.event_id as string))];
  const { data: events } = await supabase.from("events").select("id, name").in("id", eventIds);
  const eventName = new Map((events ?? []).map((event) => [event.id as string, event.name as string]));

  let sent = 0;
  const reached: string[] = [];
  for (const row of rows) {
    const to = (row.participant_email as string | null)?.trim();
    // A guest's row carries the payer's address: the payer is written to once, through their own row.
    if (!to || row.status === "cancelled" || row.party_of) continue;
    const values = {
      name: (row.participant_name as string | null)?.trim() || "",
      event: eventName.get(row.event_id as string) ?? "",
      amount: formatCents(Number(row.amount_due_cents ?? 0), locale, { trimWholeCents: true }),
      reference: (row.payment_reference as string | null) ?? "",
    };
    const text = fillMessage(body, values);
    const html = `<div style="margin:0 auto;max-width:560px;padding:28px 20px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#36434b;">
  <p style="color:#f35353;font-weight:bold;letter-spacing:0.08em;">SANTAMORE</p>
  ${text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("\n  ")}
</div>`;
    try {
      await sendEmail({ to, subject: fillMessage(subject, values), text, html });
      sent += 1;
      reached.push(row.id as string);
    } catch (cause) {
      console.error("[registrations] message failed:", cause instanceof Error ? cause.message : cause);
    }
  }

  // Best effort: before migration 0095 the column is not there, and the messages have gone all the same.
  if (reached.length > 0) await supabase.from("registrations").update({ reminded_at: new Date().toISOString() }).in("id", reached);

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: sent > 0, sent, skipped: ids.length - sent };
}

/** The signed-in member of staff, or null: for the actions here that must not lean on row-level security alone. */
async function staffSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return isStaffRole(profile?.role) ? { supabase, user } : null;
}

export interface CheckInResult {
  ok: boolean;
  /** Entry codes are not in the database yet (migration 0097). */
  notReady?: boolean;
}

/**
 * The door: mark people as arrived, or take the mark back when it was a
 * slip. A person is checked in once: the first time stands, so a second
 * scan of the same code changes nothing and the page says "already used".
 * A cancelled registration admits nobody.
 */
export async function setCheckedIn(input: unknown): Promise<CheckInResult> {
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1).max(100), present: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const staff = await staffSession();
  if (!staff) return { ok: false };
  const { ids, present } = parsed.data;

  const change = staff.supabase.from("registrations").update(present ? { checked_in_at: new Date().toISOString(), checked_in_by: staff.user.id } : { checked_in_at: null, checked_in_by: null }).in("id", ids).neq("status", "cancelled");
  const { error } = await (present ? change.is("checked_in_at", null) : change);
  // 42703 / PGRST204: the columns are not there yet.
  if (error) return { ok: false, notReady: error.code === "42703" || error.code === "PGRST204" };

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: true };
}

export interface EntrySendResult {
  ok: boolean;
  sent: number;
  skipped: number;
  /** Entry codes are not in the database yet (migration 0097). */
  notReady?: boolean;
}

/**
 * Email people their entry code: the QR picture they show at the door.
 * One email per booking, to the person who registered; it says how many
 * people the code admits. Cancelled bookings and those without an address
 * are left out. Like messageRegistrants, this sends from our address, so
 * it checks the role itself.
 */
export async function sendEntryCodes(input: unknown): Promise<EntrySendResult> {
  const none = { ok: false, sent: 0, skipped: 0 };
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1).max(MESSAGE_RECIPIENTS_MAX), locale: z.enum(["me", "en", "ru"]) }).safeParse(input);
  if (!parsed.success) return none;
  const staff = await staffSession();
  if (!staff) return none;
  const { ids, locale } = parsed.data;

  const { data: rows, error } = await staff.supabase.from("registrations").select("*").in("id", ids);
  if (error || !rows) return none;
  const bookings = (rows as Record<string, unknown>[]).filter((row) => !row.party_of && row.status !== "cancelled" && typeof row.participant_email === "string" && row.participant_email.trim());
  if (bookings.length > 0 && bookings.every((row) => !cleanEntryCode(row.entry_code as string | null))) return { ...none, notReady: true };

  const [{ data: events }, { data: guestRows }] = await Promise.all([
    staff.supabase.from("events").select("id, name, starts_at, venue").in("id", [...new Set(bookings.map((row) => row.event_id as string))]),
    staff.supabase.from("registrations").select("party_of").in("party_of", bookings.map((row) => row.id as string)).neq("status", "cancelled").limit(5000),
  ]);
  const eventOf = new Map(((events ?? []) as { id: string; name: string; starts_at: string | null; venue: string | null }[]).map((event) => [event.id, event]));
  const guestsOf = new Map<string, number>();
  for (const guest of (guestRows ?? []) as { party_of: string }[]) guestsOf.set(guest.party_of, (guestsOf.get(guest.party_of) ?? 0) + 1);

  let sent = 0;
  const reached: string[] = [];
  for (const row of bookings) {
    const code = cleanEntryCode(row.entry_code as string | null);
    const event = eventOf.get(row.event_id as string);
    if (!code || !event) continue;
    try {
      await sendEmail(
        await buildEntryEmail({
          locale,
          name: ((row.participant_name as string | null) ?? "").trim(),
          email: (row.participant_email as string).trim(),
          eventName: event.name,
          startsAt: event.starts_at,
          venue: event.venue,
          code,
          people: 1 + (guestsOf.get(row.id as string) ?? 0),
        }),
      );
      sent += 1;
      reached.push(row.id as string);
    } catch (cause) {
      console.error("[registrations] entry code not sent:", cause instanceof Error ? cause.message : cause);
    }
  }
  if (reached.length > 0) await staff.supabase.from("registrations").update({ entry_sent_at: new Date().toISOString() }).in("id", reached);

  revalidatePath("/[locale]/admin/dogadjaji", "layout");
  return { ok: sent > 0, sent, skipped: ids.length - sent };
}

export interface ScanResult {
  /**
   * checkedIn: a booking of one, let in by this scan. open: a party, shown
   * for staff to let in. used: everyone was already in. otherEvent: a good
   * code for a different event. cancelled / notFound speak for themselves.
   */
  status: "checkedIn" | "open" | "used" | "otherEvent" | "cancelled" | "notFound" | "failed";
  eventName?: string;
  people?: EntryPerson[];
  amountDueCents?: number;
  amountPaidCents?: number;
  /** The door's running count for the booking's event: people in, people expected. */
  arrived?: number;
  expected?: number;
}

/** How many people an event expects and how many are in: every seat that is not cancelled. */
async function doorCount(supabase: Awaited<ReturnType<typeof createClient>>, eventId: string): Promise<{ arrived: number; expected: number }> {
  const [{ count: expected }, { count: arrived }] = await Promise.all([
    supabase.from("registrations").select("id", { count: "exact", head: true }).eq("event_id", eventId).neq("status", "cancelled"),
    supabase.from("registrations").select("id", { count: "exact", head: true }).eq("event_id", eventId).neq("status", "cancelled").not("checked_in_at", "is", null),
  ]);
  return { arrived: arrived ?? 0, expected: expected ?? 0 };
}

/**
 * The door's scanner read a code. A booking of one person is let in on the
 * spot, so the queue keeps moving; a party is shown, for staff to let in
 * whoever is there. A code that was already used says so, and a code for
 * another event is named and left alone.
 */
export async function scanEntry(input: unknown): Promise<ScanResult> {
  const parsed = z.object({ code: z.string().trim().length(32), eventId: z.string().uuid() }).safeParse(input);
  const code = parsed.success ? cleanEntryCode(parsed.data.code) : null;
  if (!parsed.success || !code) return { status: "notFound" };
  const staff = await staffSession();
  if (!staff) return { status: "failed" };
  const { supabase, user } = staff;

  const { data: payer, error } = await supabase.from("registrations").select("*").eq("entry_code", code).is("party_of", null).maybeSingle();
  if (error) return { status: "failed" };
  if (!payer) return { status: "notFound" };
  const [{ data: guests }, { data: event }] = await Promise.all([
    supabase.from("registrations").select("*").eq("party_of", payer.id).neq("status", "cancelled").order("created_at", { ascending: true }).limit(100),
    supabase.from("events").select("id, name").eq("id", payer.event_id).maybeSingle(),
  ]);
  const person = (row: Record<string, unknown>): EntryPerson => ({
    id: row.id as string,
    name: ((row.participant_name as string | null) ?? "").trim() || null,
    tierLabel: (row.tier_label as string | null) ?? null,
    checkedInAt: (row.checked_in_at as string | null) ?? null,
  });
  let people = [person(payer), ...((guests ?? []) as Record<string, unknown>[]).map(person)];
  const base = { eventName: event?.name ?? "", people, amountDueCents: Number(payer.amount_due_cents ?? 0), amountPaidCents: Number(payer.amount_paid_cents ?? 0) };

  if (payer.event_id !== parsed.data.eventId) return { status: "otherEvent", ...base };
  if (payer.status === "cancelled") return { status: "cancelled", ...base, ...(await doorCount(supabase, payer.event_id)) };
  if (people.every((one) => one.checkedInAt)) return { status: "used", ...base, ...(await doorCount(supabase, payer.event_id)) };

  let status: ScanResult["status"] = "open";
  if (people.length === 1) {
    const at = new Date().toISOString();
    const { error: markError } = await supabase.from("registrations").update({ checked_in_at: at, checked_in_by: user.id }).eq("id", payer.id).is("checked_in_at", null);
    if (markError) return { status: "failed" };
    people = [{ ...people[0], checkedInAt: at }];
    status = "checkedIn";
    revalidatePath("/[locale]/admin/dogadjaji", "layout");
  }
  return { status, ...base, people, ...(await doorCount(supabase, payer.event_id)) };
}
