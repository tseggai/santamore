"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { MAX_CENTS } from "@/lib/money";
import { slugify } from "@/lib/slug";
import { revalidatePublic } from "@/lib/public-data";
import { createClient } from "@/lib/supabase/server";

// Staff-session actions; the events_staff_* RLS policies from migration
// 0008 are the enforcement. Events are never deleted — registrations,
// pages and donations hang off them; unpublishing is the off switch.

export interface EventActionResult {
  ok: boolean;
  error?: "invalid" | "slug" | "server";
  /** The saved event, so a new one can stay open for offers. */
  id?: string;
}

const isoDate = z.string().datetime({ offset: true });

const tierSchema = z.object({
  label: z.string().trim().min(1).max(100),
  amount_cents: z.number().int().min(0).max(MAX_CENTS),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  /** The distance this price is for; null for every distance. */
  distance: z.string().trim().max(40).nullable().optional(),
  /** A gathering: the places in this tier, and the size of one table when a party may take a whole one. */
  seats: z.number().int().min(1).max(5000).nullable().optional(),
  table_seats: z.number().int().min(2).max(50).nullable().optional(),
}).refine((tier) => !tier.table_seats || !tier.seats || tier.table_seats <= tier.seats, { message: "a table cannot hold more than the tier has seats", path: ["table_seats"] });

const distanceSchema = z.object({
  name: z.string().trim().min(1).max(40),
  capacity: z.number().int().min(0).max(1_000_000).nullable(),
});

const eventSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().min(1).max(100),
    kind: z.enum(["race", "challenge", "social"]),
    challengeMetric: z
      .enum(["distance_m", "moving_time_s", "activity_count", "elevation_m"])
      .nullable(),
    chapterId: z.string().uuid(),
    campaignId: z.string().uuid().nullable(),
    startsAt: isoDate,
    endsAt: isoDate.nullable(),
    venue: z.string().trim().max(200).nullable(),
    capacity: z.number().int().min(0).max(1_000_000).nullable(),
    registrationOpensAt: isoDate.nullable(),
    registrationClosesAt: isoDate.nullable(),
    distances: z.array(distanceSchema).max(20),
    priceTiers: z.array(tierSchema).max(20),
    isPublished: z.boolean(),
    description: z.string().trim().max(4000).nullable(),
    offersShirts: z.boolean(),
    coverPath: z.string().trim().max(300).nullable().optional(),
    hosting: z.enum(["own", "external"]).default("own"),
    /** Where the entry fees go: the cause (default) or the team. */
    feeFund: z.enum(["impact", "operations"]).default("impact"),
    externalUrl: z.string().trim().url().max(300).nullable().default(null),
    registrationMode: z.enum(["organizer", "here"]).default("organizer"),
    organizerName: z.string().trim().max(120).nullable().default(null),
    bibPolicy: z.enum(["none", "we_buy"]).default("none"),
    bibCapacity: z.number().int().min(0).max(100_000).nullable().default(null),
    maxGuests: z.number().int().min(0).max(20).default(0),
  })
  .refine((data) => data.priceTiers.every((tier) => !tier.distance || data.distances.some((d) => d.name === tier.distance)), {
    message: "a tier's distance must be one of the event's distances",
    path: ["priceTiers"],
  })
  .refine((data) => new Set(data.distances.map((d) => d.name)).size === data.distances.length, {
    message: "distances must have distinct names",
    path: ["distances"],
  })
  .refine((data) => data.kind !== "challenge" || data.challengeMetric !== null, {
    message: "a challenge needs a metric",
  })
  .refine(
    (data) => !data.endsAt || new Date(data.endsAt) >= new Date(data.startsAt),
    { message: "ends before it starts" },
  );

/** Create or update one event. Slug collisions come back as "slug". */
export async function saveEvent(input: unknown): Promise<EventActionResult> {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const data = parsed.data;
  const slug = slugify(data.slug, "");
  if (!slug) return { ok: false, error: "invalid" };

  // Joining a challenge is an account and a Strava connection, not a
  // registration: no places, no registration window, no contributions, no
  // shirts, however the form was driven.
  const challenge = data.kind === "challenge";
  const row = {
    name: data.name,
    slug,
    kind: data.kind,
    challenge_metric: data.kind === "challenge" ? data.challengeMetric : null,
    chapter_id: data.chapterId,
    campaign_id: data.campaignId,
    starts_at: data.startsAt,
    ends_at: data.endsAt,
    venue: data.venue,
    capacity: challenge ? null : data.capacity,
    registration_opens_at: challenge ? null : data.registrationOpensAt,
    registration_closes_at: challenge ? null : data.registrationClosesAt,
    distances: data.distances,
    price_tiers: (challenge ? [] : data.priceTiers).map((tier) => ({ label: tier.label, amount_cents: tier.amount_cents, ...(tier.until ? { until: tier.until } : {}), ...(tier.distance ? { distance: tier.distance } : {}), ...(data.kind === "social" && tier.seats ? { seats: tier.seats } : {}), ...(data.kind === "social" && tier.table_seats ? { table_seats: tier.table_seats } : {}) })),
    is_published: data.isPublished,
    // Only a race can be someone else's; only a gathering brings guests.
    hosting: data.kind === "race" ? data.hosting : "own",
    fee_fund: data.feeFund,
    external_url: data.kind === "race" && data.hosting === "external" ? data.externalUrl : null,
    organizer_name: data.kind === "race" && data.hosting === "external" ? data.organizerName : null,
    // Our own events register here; an external race registers with the
    // organiser unless we register the team ourselves.
    registration_mode: data.kind === "race" && data.hosting === "external" ? data.registrationMode : "here",
    // Bibs from our pool only make sense when we register the team.
    bib_policy: data.kind === "race" && data.hosting === "external" && data.registrationMode === "here" ? data.bibPolicy : "none",
    bib_capacity: data.kind === "race" && data.hosting === "external" && data.registrationMode === "here" && data.bibPolicy === "we_buy" ? data.bibCapacity : null,
    max_guests: data.kind === "social" ? data.maxGuests : 0,
    description: data.description,
    offers_shirts: data.kind === "race" ? data.offersShirts : false,
    ...(data.coverPath !== undefined ? { cover_path: data.coverPath } : {}),
    // Gatherings have no distances, however the form was driven.
    ...(data.kind !== "race" ? { distances: [] } : {}),
  };

  const supabase = await createClient();
  const { data: saved, error } = data.id
    ? await supabase.from("events").update(row).eq("id", data.id).select("id").single()
    : await supabase.from("events").insert(row).select("id").single();
  if (error || !saved) {
    if (error?.code === "23505") return { ok: false, error: "slug" };
    console.error("[admin] event save failed:", error?.code);
    return { ok: false, error: "server" };
  }

  // A challenge's rewards run for its period. Migration 0086 keeps them
  // equal in the database; this covers a save made before it is applied.
  if (challenge && data.id) {
    const { error: periodError } = await supabase
      .from("perk_challenges")
      .update({ starts_at: row.starts_at, ends_at: row.ends_at })
      .eq("event_id", saved.id);
    if (periodError) console.error("[admin] reward period sync failed:", periodError.code);
  }

  revalidatePath("/[locale]/admin/dogadjaji", "page");
  revalidatePath("/[locale]/dogadjaji", "layout");
  // The event pages read through the one-minute public cache: a change made here shows at once.
  revalidatePublic();
  revalidatePath("/[locale]", "page");
  return { ok: true, id: saved.id };
}

export async function setEventPublished(input: unknown): Promise<EventActionResult> {
  const parsed = z
    .object({ id: z.string().uuid(), published: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ is_published: parsed.data.published })
    .eq("id", parsed.data.id)
    .select("id")
    .single();
  if (error) return { ok: false, error: "server" };

  revalidatePath("/[locale]/admin/dogadjaji", "page");
  revalidatePath("/[locale]/dogadjaji", "layout");
  // The event pages read through the one-minute public cache: a change made here shows at once.
  revalidatePublic();
  return { ok: true };
}

/**
 * A new chapter from the event form. Fund splits are copied from the first
 * existing chapter — there is no split editor yet, and inventing ratios
 * would be exactly the kind of number we never make up.
 */
export async function createChapter(
  input: unknown,
): Promise<EventActionResult & { chapter?: { id: string; name: string } }> {
  const parsed = z.object({ name: z.string().trim().min(2).max(80) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: model } = await supabase
    .from("chapters")
    .select("split_local_bp, split_national_bp, split_solidarity_bp")
    .order("name")
    .limit(1)
    .maybeSingle();
  if (!model) return { ok: false, error: "server" };
  const slug = slugify(parsed.data.name, "");
  if (!slug) return { ok: false, error: "invalid" };
  const { data, error } = await supabase
    .from("chapters")
    .insert({ name: parsed.data.name, slug, ...model })
    .select("id, name")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, error: "slug" };
    console.error("[admin] chapter create failed:", error.code);
    return { ok: false, error: "server" };
  }
  revalidatePath("/[locale]/admin", "layout");
  return { ok: true, chapter: data };
}

/** Publish / unpublish several events at once. */
export async function setEventsPublished(input: unknown): Promise<EventActionResult> {
  const parsed = z
    .object({ ids: z.array(z.string().uuid()).min(1).max(200), published: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ is_published: parsed.data.published })
    .in("id", parsed.data.ids);
  if (error) return { ok: false, error: "server" };

  revalidatePath("/[locale]/admin/dogadjaji", "page");
  revalidatePath("/[locale]/dogadjaji", "layout");
  // The event pages read through the one-minute public cache: a change made here shows at once.
  revalidatePublic();
  revalidatePath("/[locale]", "page");
  return { ok: true };
}

export type EventDeleteReason = "pages" | "teams" | "donations" | "paid" | "missing";

export interface EventDeleteResult {
  ok: boolean;
  error?: "invalid" | "server";
  /** The database's own words when the call itself failed. */
  detail?: string;
  /** Events that were refused, each with why (see delete_event, migration 0045). */
  blocked: { name: string; reason: EventDeleteReason; count: number }[];
  deleted: number;
}

/**
 * Delete events added by mistake. The database refuses any event that
 * carries pages, teams, donations or paid registrations; the rest go with
 * their unpaid registrations and RSVPs. Admin only (enforced in SQL).
 */
export async function deleteEvents(input: unknown): Promise<EventDeleteResult> {
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", blocked: [], deleted: 0 };

  const supabase = await createClient();
  const { data: rows } = await supabase.from("events").select("id, cover_path").in("id", parsed.data.ids);
  const covers = new Map((rows ?? []).map((r) => [r.id as string, r.cover_path as string | null]));

  const blocked: EventDeleteResult["blocked"] = [];
  let deleted = 0;
  for (const id of parsed.data.ids) {
    const { data, error } = await supabase.rpc("delete_event", { p_id: id });
    if (error) {
      console.error("[admin] event delete failed:", error.code, error.message);
      return { ok: false, error: "server", detail: `${error.code}: ${error.message}`, blocked, deleted };
    }
    const result = data as { ok: boolean; reason?: EventDeleteReason; count?: number; name?: string };
    if (!result.ok) {
      blocked.push({ name: result.name ?? "", reason: result.reason ?? "missing", count: Number(result.count ?? 0) });
      continue;
    }
    deleted += 1;
    // The cover lives under covers/events/<id>/ (or a new-<uuid> folder).
    const path = covers.get(id);
    const folder = path && path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : `covers/events/${id}`;
    const bucket = supabase.storage.from("gallery");
    const { data: files } = await bucket.list(folder);
    if (files && files.length > 0) await bucket.remove(files.map((file) => `${folder}/${file.name}`));
  }

  if (deleted > 0) {
    revalidatePath("/[locale]/admin/dogadjaji", "layout");
    revalidatePath("/[locale]/dogadjaji", "layout");
  // The event pages read through the one-minute public cache: a change made here shows at once.
  revalidatePublic();
    revalidatePath("/[locale]", "page");
  }
  return { ok: true, blocked, deleted };
}
