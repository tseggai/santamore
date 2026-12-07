"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sendEmail } from "@/lib/email/send";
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
