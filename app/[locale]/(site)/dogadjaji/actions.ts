"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { buildRegistrationEmail } from "@/lib/email/registration";
import { MAX_CONTRIBUTION_CENTS, activeTiers, parseDistances, parseTiers, placesByTier, tierWithoutRoom, tiersAllExpired, tiersFor, type TierTaken } from "@/lib/events";
import { sendEmail } from "@/lib/email/send";
import { generatePaymentReference } from "@/lib/references";
import { entryCodeOf } from "@/lib/server/entry";
import { createServiceClient } from "@/lib/supabase/admin";
import { getOrgBankDetails } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { WAIVER_VERSION } from "@/lib/waiver";

const registerSchema = z.object({
  eventSlug: z.string().trim().min(1).max(100),
  distance: z.string().trim().min(1).max(60).nullable(),
  shirtSize: z.enum(["XS", "S", "M", "L", "XL", "XXL"]).nullable(),
  /** The suggested amount the participant started from; empty when the event suggests none. */
  tierLabel: z.string().trim().max(100),
  /** What the participant chose to give, in cents: the suggestion, more, less, or zero. */
  contributionCents: z.number().int().min(0).max(MAX_CONTRIBUTION_CENTS).default(0),
  /** Required for races and challenges; a gathering has no waiver. */
  waiverAccepted: z.boolean(),
  participantName: z.string().trim().min(2).max(120),
  participantEmail: z.string().trim().email().max(120),
  participantPhone: z.string().trim().max(40).default(""),
  locale: z.enum(["me", "en", "ru"]),
  /** External race we buy bibs for: this runner wants one of ours. */
  needsBib: z.boolean().default(false),
  /** A gathering: the people this member brings, by name. */
  guests: z.array(z.object({ name: z.string().trim().min(2).max(120), tierLabel: z.string().trim().max(100) })).max(49).default([]),
  /** A gathering: the party takes a whole table of the chosen tier; the guests are the names known so far. */
  wholeTable: z.boolean().default(false),
  /** Left empty by people; a script that fills every field gives itself away. */
  website: z.string().max(200).default(""),
});

/** What the person sees after registering without an account: their own registration, straight from the insert. */
export interface RegistrationConfirmation {
  name: string;
  email: string;
  tierLabel: string | null;
  amountDueCents: number;
  reference: string;
  status: "pending" | "confirmed";
  /** The people they bring; a seat of a whole table may have no name yet. */
  guests: { name: string | null; tierLabel: string | null }[];
  /** The code to show at the door; null before migration 0097. */
  entryCode: string | null;
}

export interface RegisterResult {
  ok: boolean;
  error?: "invalid" | "closed" | "full" | "tierFull" | "bibsGone" | "signin" | "busy" | "server";
  /** With "invalid": the detail that was not accepted, when it is one the person typed. */
  field?: InvalidField;
  /** Set when the person registered without an account. */
  confirmation?: RegistrationConfirmation;
  /** Without an account: this email already holds a place at the event. */
  already?: boolean;
}

/** The details a person types that the server may refuse; anything else that is invalid is the page's doing, not theirs. */
const INVALID_FIELDS = ["participantName", "participantEmail", "participantPhone", "guests", "contributionCents"] as const;
export type InvalidField = (typeof INVALID_FIELDS)[number];

/**
 * A refusal, with its reason on the server's log (never the person's
 * details): "something went wrong" on a visitor's screen must be something
 * we can look up.
 */
function refuse(error: NonNullable<RegisterResult["error"]>, why: string, field?: InvalidField): RegisterResult {
  console.warn(`[events] registration refused (${error}): ${why}`);
  return { ok: false, error, ...(field ? { field } : {}) };
}

/** Registrations without an account one event takes in an hour; far above a real rush, far below a script. */
const OPEN_REGISTRATIONS_PER_HOUR = 60;

/**
 * Register a participant for an event. A gathering takes anyone who leaves
 * a name and an email: no account, no link to click first (owner decision
 * 2026-12-07; the place matters more than the proof of address, and staff
 * see every registration in the console). Races and challenges register
 * under the signed-in account — the account holder or someone they
 * register (a child, a friend). Waiver
 * recorded where the event needs one, per-registration SEPA reference
 * minted server-side. Entry is by voluntary contribution: the tiers are
 * suggestions, the participant pledges what they choose (zero included),
 * and the pledge is owed to the fund the event names (the cause, unless
 * the Board says otherwise). A zero pledge confirms on the spot; the place
 * is theirs either way. Idempotent per (event, account, participant email),
 * and per (event, email) for a registration without an account.
 *
 * A gathering's tier may have a number of places (a table plan) and a table
 * size. Every person is one row, so a whole table is the payer plus a row
 * for each other seat, named or not yet; a tier never takes more people
 * than it has places.
 */
export async function registerForEvent(input: unknown): Promise<RegisterResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    const path = String(parsed.error.issues[0]?.path[0] ?? "");
    return refuse("invalid", `field ${path || "?"}`, (INVALID_FIELDS as readonly string[]).includes(path) ? (path as InvalidField) : undefined);
  }
  const data = parsed.data;

  const authClient = await createClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();
  // A script filled the field people never see: say yes, keep nothing.
  if (!user && data.website !== "") return { ok: true };

  try {
    const service = createServiceClient();
    const { data: event } = await service
      .from("events")
      .select(
        "id, name, kind, is_published, distances, price_tiers, capacity, registration_opens_at, registration_closes_at, offers_shirts, hosting, registration_mode, bib_policy, bib_capacity, max_guests",
      )
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event?.is_published) return refuse("server", "event not found or not published");
    // Only a gathering is open to people without an account.
    if (!user && event.kind !== "social") return { ok: false, error: "signin" };
    // Our own races and challenges carry the waiver; a race someone else
    // organises is theirs to waive, and a gathering has none.
    const needsWaiver = event.kind !== "social" && event.hosting !== "external";
    if (needsWaiver && !data.waiverAccepted) return refuse("invalid", "waiver not accepted");
    // A whole table brings its own number of guests; otherwise the event says how many may come along.
    const wholeTable = event.kind === "social" && data.wholeTable;
    if (data.wholeTable && !wholeTable) return refuse("invalid", "whole table asked for an event that is not a gathering");
    if (event.kind === "social" && !wholeTable && data.guests.length > (event.max_guests ?? 0)) return refuse("invalid", `more guests (${data.guests.length}) than the event allows (${event.max_guests ?? 0})`);
    const namedGuests = event.kind === "social" ? data.guests : [];
    // A race registered with its organiser: here people only say they run
    // for Santamore, so nothing is owed and no bib of ours is claimed.
    const withOrganizer = event.hosting === "external" && (event.registration_mode ?? "organizer") === "organizer";
    const wantsBib = data.needsBib && event.hosting === "external" && !withOrganizer && event.bib_policy === "we_buy";
    const shirtSize = event.offers_shirts ? data.shirtSize : null;

    const now = Date.now();
    if (
      (event.registration_opens_at &&
        now < new Date(event.registration_opens_at).getTime()) ||
      (event.registration_closes_at &&
        now > new Date(event.registration_closes_at).getTime())
    ) {
      return { ok: false, error: "closed" };
    }

    const distanceRows = parseDistances(event.distances);
    const distances = distanceRows.map((d) => d.name);
    if (data.distance !== null && !distances.includes(data.distance)) {
      return refuse("invalid", "distance not on offer");
    }
    if (distances.length > 0 && data.distance === null && event.kind !== "social") {
      return refuse("invalid", "no distance chosen");
    }
    // An event without tiers suggests nothing and takes nothing here; one
    // with tiers needs a tier that is still on offer today (early-bird
    // dates are enforced here) and meant for the chosen distance. The tier
    // is the suggestion the participant saw; what they pledge is theirs.
    // A gathering whose tiers have all passed their last day is closed, not free.
    if (event.kind === "social" && tiersAllExpired(parseTiers(event.price_tiers))) return refuse("closed", "every tier is past its last day");
    const tiers = withOrganizer ? [] : tiersFor(activeTiers(parseTiers(event.price_tiers)), data.distance);
    const tier =
      tiers.length === 0
        ? null
        : tiers.find((candidate) => candidate.label === data.tierLabel);
    if (tiers.length > 0 && !tier) return refuse("invalid", "tier not on offer today (changed, or past its last day)");
    // A table is one tier: the payer's. Its other seats are rows too, with a name when we have one.
    const tableSeats = wholeTable ? (tier?.table_seats ?? null) : null;
    if (wholeTable && (tableSeats === null || namedGuests.length > tableSeats - 1)) return refuse("invalid", "whole table asked of a tier without tables, or with more names than seats");
    const guests: { name: string | null; tierLabel: string }[] =
      tableSeats === null
        ? namedGuests
        : Array.from({ length: tableSeats - 1 }, (_, index) => ({ name: namedGuests[index]?.name ?? null, tierLabel: tier?.label ?? "" }));
    const guestTiers = guests.map((guest) => (tiers.length === 0 ? null : tiers.find((candidate) => candidate.label === guest.tierLabel)));
    if (tiers.length > 0 && guestTiers.some((candidate) => !candidate)) return refuse("invalid", "a guest's tier is not on offer");
    const dueCents = tiers.length === 0 ? 0 : data.contributionCents;

    const email = data.participantEmail.toLowerCase();
    const held = service.from("registrations").select("id").eq("event_id", event.id).eq("participant_email", email).is("party_of", null).neq("status", "cancelled").limit(1);
    const { data: existing } = await (user ? held.eq("user_id", user.id) : held);
    // Without an account the details stay in the email they went to: anyone can type an address.
    if (existing && existing.length > 0) return user ? { ok: true } : { ok: true, already: true };

    if (!user) {
      const { count } = await service
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", event.id)
        .is("user_id", null)
        .is("party_of", null)
        .gte("created_at", new Date(now - 3_600_000).toISOString());
      if ((count ?? 0) >= OPEN_REGISTRATIONS_PER_HOUR) return { ok: false, error: "busy" };
    }

    // Bibs we buy for the team are few; the count is the truth.
    if (wantsBib) {
      const { count } = await service
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", event.id)
        .eq("needs_bib", true)
        .neq("status", "cancelled");
      if ((count ?? 0) >= (event.bib_capacity ?? 0)) return { ok: false, error: "bibsGone" };
    }

    // A distance with its own number of places fills on its own.
    const chosen = distanceRows.find((d) => d.name === data.distance);
    if (chosen && typeof chosen.capacity === "number" && chosen.capacity > 0) {
      const { count } = await service
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", event.id)
        .eq("distance", chosen.name)
        .neq("status", "cancelled");
      if ((count ?? 0) >= chosen.capacity) return { ok: false, error: "full" };
    }

    // A tier with a number of places takes no more people than that (best
    // effort, like the capacity gate below).
    const wanted = placesByTier([tier?.label, ...guestTiers.map((candidate) => candidate?.label)]);
    const limited = tiers.filter((candidate) => typeof candidate.seats === "number" && wanted[candidate.label]);
    if (limited.length > 0) {
      const { data: takenRows, error: takenError } = await service
        .from("registrations")
        .select("tier_label")
        .eq("event_id", event.id)
        .in("tier_label", limited.map((candidate) => candidate.label))
        .neq("status", "cancelled")
        .limit(10000);
      if (takenError) return refuse("server", `seats count failed: ${takenError.code}`);
      const taken: TierTaken = placesByTier((takenRows ?? []).map((row) => row.tier_label as string | null));
      if (tierWithoutRoom(limited, wanted, taken)) return { ok: false, error: "tierFull" };
    }

    // Capacity gate (best effort — the tiny race window can only ever
    // oversell by concurrent submissions, not without bound).
    if (typeof event.capacity === "number" && event.capacity > 0) {
      const { count } = await service
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("event_id", event.id)
        .neq("status", "cancelled");
      if ((count ?? 0) + guests.length >= event.capacity) return { ok: false, error: "full" };
    }

    // Nothing pledged → confirmed right away; a pledge stays pending until
    // the transfer lands, which only tells us whether it arrived, never
    // whether the person may start.
    const status = dueCents === 0 ? "confirmed" : "pending";
    let primaryId: string | null = null;
    let reference = "";
    for (let attempt = 0; attempt < 5 && !primaryId; attempt += 1) {
      reference = generatePaymentReference();
      const { data: row, error } = await service
        .from("registrations")
        .insert({
          event_id: event.id,
          user_id: user?.id ?? null,
          distance: data.distance,
          shirt_size: shirtSize,
          tier_label: tier?.label ?? null,
          // The whole party's pledge rides on the one reference the payer quotes.
          amount_due_cents: dueCents,
          payment_reference: reference,
          waiver_signed_at: needsWaiver ? new Date().toISOString() : null,
          waiver_version: needsWaiver ? WAIVER_VERSION : null,
          participant_name: data.participantName,
          participant_email: email,
          participant_phone: data.participantPhone || null,
          needs_bib: wantsBib,
          status,
        })
        .select("id")
        .single();
      if (!error && row) primaryId = row.id;
      // Before migration 0096 a registration needs an account: send the person to sign in, as before.
      else if (error && error.code === "23502" && !user) return { ok: false, error: "signin" };
      else if (error && error.code !== "23505" && error.code !== "P0001") {
        console.error("[events] registration failed:", error.code);
        return { ok: false, error: "server" };
      }
    }
    if (!primaryId) return refuse("server", "no free payment reference after five tries");

    if (guests.length > 0) {
      const { error: guestError } = await service.from("registrations").insert(
        guests.map((guest, index) => ({
          event_id: event.id,
          user_id: user?.id ?? null,
          party_of: primaryId,
          tier_label: guestTiers[index]?.label ?? null,
          amount_due_cents: 0,
          payment_reference: generatePaymentReference(),
          participant_name: guest.name,
          participant_email: email,
          status,
        })),
      );
      if (guestError) {
        // The payer owes the party total: without the guest rows the
        // registration is wrong, so it goes back to nothing.
        console.error("[events] guest rows failed:", guestError.code);
        await service.from("registrations").delete().eq("id", primaryId);
        return { ok: false, error: "server" };
      }
    }

    // A gathering registration is also the loudest "I'm coming" (the RSVP belongs to an account).
    if (event.kind === "social" && user) {
      await service
        .from("event_rsvps")
        .upsert({ event_id: event.id, user_id: user.id, status: "going", updated_at: new Date().toISOString() }, { onConflict: "event_id,user_id" });
    }

    // The language the person registered in, for the emails that follow. The column comes with migration 0098; until then this changes nothing.
    await service.from("registrations").update({ locale: data.locale }).eq("id", primaryId);

    // A gathering's registration carries an entry code: it goes out with the confirmation, to be scanned at the door.
    const entryCode = event.kind === "social" ? await entryCodeOf(primaryId).catch(() => null) : null;

    // Best effort — a failed email must never lose the registration.
    {
      try {
        await sendEmail(
          await buildRegistrationEmail({
            locale: data.locale,
            name: data.participantName,
            email: data.participantEmail,
            eventName: event.name,
            distance: data.distance,
            tierLabel: tier ? (tableSeats ? `${tier.label} × ${tableSeats}` : tier.label) : null,
            reference,
            amountDueCents: dueCents,
            entry: entryCode ? { code: entryCode, people: 1 + guests.length } : null,
          }),
        );
      } catch (emailError) {
        console.error("[events] registration email failed:", emailError);
      }
    }

    revalidatePath("/[locale]/dogadjaji", "layout");
    if (user) return { ok: true };
    return {
      ok: true,
      confirmation: {
        name: data.participantName,
        email,
        tierLabel: tier ? (tableSeats ? `${tier.label} × ${tableSeats}` : tier.label) : null,
        amountDueCents: dueCents,
        reference,
        status,
        guests: guests.map((guest, index) => ({ name: guest.name, tierLabel: guestTiers[index]?.label ?? null })),
        entryCode,
      },
    };
  } catch (error) {
    console.error("[events] registration failed:", error);
    return { ok: false, error: "server" };
  }
}

export interface MyRegistration {
  id: string;
  status: "pending" | "confirmed" | "cancelled";
  distance: string | null;
  shirt_size: string | null;
  tier_label: string | null;
  amount_due_cents: number;
  payment_reference: string | null;
  participant_name: string | null;
  /** Set on a guest row: the registration that pays for it. */
  party_of: string | null;
  needs_bib: boolean;
}

export interface RegistrationState {
  signedIn: boolean;
  fullName: string;
  email: string;
  registrations: MyRegistration[];
  bank: { name: string; iban: string; bic: string };
}

/** What the register overlay needs: who is signed in and what they already hold on this event. */
export async function fetchRegistrationState(eventSlug: string): Promise<RegistrationState> {
  const empty: RegistrationState = { signedIn: false, fullName: "", email: "", registrations: [], bank: getOrgBankDetails() };
  const slug = z.string().trim().min(1).max(100).safeParse(eventSlug);
  if (!slug.success) return empty;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return empty;
  const { data: event } = await supabase.from("v_public_events").select("id").eq("slug", slug.data).maybeSingle();
  if (!event) return empty;
  const [{ data: rows }, { data: profile }] = await Promise.all([
    supabase
      .from("registrations")
      .select("id, status, distance, shirt_size, tier_label, amount_due_cents, payment_reference, participant_name, party_of, needs_bib")
      .eq("event_id", event.id)
      .eq("user_id", user.id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  return {
    signedIn: true,
    fullName: profile?.full_name ?? "",
    email: user.email ?? "",
    registrations: (rows ?? []) as MyRegistration[],
    bank: getOrgBankDetails(),
  };
}
