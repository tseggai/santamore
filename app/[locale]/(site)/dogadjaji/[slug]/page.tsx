import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import type { LeaderboardEntry } from "@/components/Leaderboard";
import { EventPageView, type EventProgress, type EventView } from "@/components/events/EventPageView";
import { parseDistances, parseTiers, type TierTaken } from "@/lib/events";
import { toGalleryImages, type PublicGalleryRow } from "@/lib/gallery";
import {
  formatMetricValue,
  metricValue,
  type ActivityTotals,
  type ChallengeMetric,
} from "@/lib/metrics";
import { createClient } from "@/lib/supabase/server";
import { cachedPublic } from "@/lib/public-data";
import { routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

interface PublicEvent {
  id: string;
  slug: string;
  name: string;
  starts_at: string;
  ends_at: string | null;
  venue: string | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  distances: unknown;
  price_tiers: unknown;
  kind: "race" | "challenge" | "social";
  challenge_metric: ChallengeMetric | null;
  description: string | null;
}

async function fetchEvent(slug: string) {
  try {
    return await cachedPublic(["event", slug], async (supabase) => {
    const { data } = await supabase
      .from("v_public_events")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    return data as PublicEvent | null;
    });
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  const event = await fetchEvent(slug);
  return { title: event ? `${event.name} — Santamore` : "Santamore" };
}

export default async function EventPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await getTranslations("events");

  const event = await fetchEvent(slug);
  if (!event) notFound();

  // What hangs off the event: partner rewards on a challenge, sponsors.
  const extras = await createClient();
  const {
    data: { user },
  } = await extras.auth.getUser();
  // Only a tier with a number of places needs its count; the view is absent until migration 0092, and then nothing is shown.
  const tiers = parseTiers(event.price_tiers);
  const campaignSlug = (event as { campaign_slug?: string | null }).campaign_slug ?? null;
  const capacity = (event as { capacity?: number | null }).capacity ?? null;
  const gathering = event.kind === "social";
  const [{ data: perkRows }, { data: sponsorRows }, { data: galleryRows }, { data: stravaRow }, { data: progressRow }, { data: seatRows }, { data: beneficiaryRows }, { data: placesRow }] = await Promise.all([
    extras.from("v_public_perk_challenges").select("*").eq("event_slug", slug),
    extras.from("v_public_sponsors").select("id, name, website").eq("event_slug", slug),
    extras.from("v_public_gallery").select("id, storage_path, caption, credit, event_slug, event_name, event_starts_at").eq("event_slug", slug).order("sort_order", { ascending: true }).limit(120),
    user ? extras.from("strava_connections").select("user_id").eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    // the live figures the share card carries (sums over the money views)
    extras.from("v_public_event_progress").select("raised_cents, goal_cents, donor_count, today_cents, event_day_cents").eq("event_slug", slug).maybeSingle(),
    tiers.some((tier) => tier.seats) ? extras.from("v_public_event_tier_seats").select("tier_label, taken").eq("event_id", event.id) : Promise.resolve({ data: null }),
    // a gathering names who its cause is for
    gathering && campaignSlug
      ? extras.from("v_public_beneficiaries").select("id, name").eq("campaign_slug", campaignSlug).order("sort_order").order("name").limit(50)
      : Promise.resolve({ data: null }),
    // places taken, to say when few are left; the view is absent until migration 0096, and then nothing is said
    gathering && capacity ? extras.from("v_public_event_places").select("taken").eq("event_id", event.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const tierTaken: TierTaken = Object.fromEntries(((seatRows ?? []) as { tier_label: string; taken: number }[]).map((row) => [row.tier_label, Number(row.taken)]));
  const progress: EventProgress | null = progressRow
    ? {
        raisedCents: Number(progressRow.raised_cents ?? 0),
        goalCents: progressRow.goal_cents === null ? null : Number(progressRow.goal_cents),
        donorCount: Number(progressRow.donor_count ?? 0),
        todayCents: Number(progressRow.today_cents ?? 0),
        eventDayCents: Number(progressRow.event_day_cents ?? 0),
      }
    : null;

  // Challenge standings, ranked by the event's declared metric.
  let challengeEntries: LeaderboardEntry[] = [];
  if (event.kind === "challenge" && event.challenge_metric) {
    try {
      const supabase = await createClient();
      const { data } = await supabase
        .from("v_challenge_standings")
        .select("*")
        .eq("event_id", event.id)
        .order(event.challenge_metric, { ascending: false })
        .limit(50);
      const metric = event.challenge_metric;
      challengeEntries = ((data ?? []) as (ActivityTotals & {
        slug: string;
        title: string;
      })[])
        .filter((row) => metricValue(row, metric) > 0)
        .map((row) => ({
          slug: row.slug,
          title: row.title,
          raisedCents: metricValue(row, metric),
          display: formatMetricValue(metricValue(row, metric), metric, locale as Locale),
          href: `/f/${row.slug}`,
        }));
    } catch {
      challengeEntries = [];
    }
  }

  // schema.org Event — only fields with real values; the venue joins once
  // the placeholder is replaced (docs/PLACEHOLDERS.md).
  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "Event" as const,
    name: event.name,
    startDate: event.starts_at,
    ...(event.ends_at ? { endDate: event.ends_at } : {}),
    ...(event.venue && !event.venue.includes("[[")
      ? { location: { "@type": "Place", name: event.venue } }
      : {}),
    organizer: { "@type": "Organization", name: "Santamore" },
  };

  const view: EventView = {
    slug: event.slug,
    name: event.name,
    kind: event.kind,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    venue: event.venue,
    registration_opens_at: event.registration_opens_at,
    registration_closes_at: event.registration_closes_at,
    distances: parseDistances(event.distances),
    tiers,
    tier_taken: tierTaken,
    description: event.description,
    perks: (perkRows ?? []) as EventView["perks"],
    sponsors: (sponsorRows ?? []) as EventView["sponsors"],
    cover_path: (event as { cover_path?: string | null }).cover_path ?? null,
    offers_shirts: Boolean((event as { offers_shirts?: boolean }).offers_shirts),
    going_count: Number((event as { going_count?: number }).going_count ?? 0),
    capacity,
    places_taken: Number((placesRow as { taken?: number } | null)?.taken ?? 0),
    beneficiaries: ((beneficiaryRows ?? []) as { id: string; name: string }[]).map((row) => ({ id: row.id, name: row.name })),
    join: { signedIn: Boolean(user), stravaConnected: Boolean(stravaRow) },
    campaign_slug: campaignSlug,
    campaign_title: (event as { campaign_title?: string | null }).campaign_title ?? null,
    hosting: ((event as { hosting?: "own" | "external" }).hosting ?? "own"),
    external_url: (event as { external_url?: string | null }).external_url ?? null,
    registration_mode: ((event as { registration_mode?: "organizer" | "here" }).registration_mode ?? "organizer"),
    organizer_name: (event as { organizer_name?: string | null }).organizer_name ?? null,
    bib_policy: ((event as { bib_policy?: "none" | "we_buy" }).bib_policy ?? "none"),
    bib_capacity: (event as { bib_capacity?: number | null }).bib_capacity ?? null,
    bibs_claimed: Number((event as { bibs_claimed?: number }).bibs_claimed ?? 0),
    max_guests: Number((event as { max_guests?: number }).max_guests ?? 0),
    gallery: toGalleryImages((galleryRows ?? []) as PublicGalleryRow[]),
    progress,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(eventJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <EventPageView event={view} challengeEntries={challengeEntries} />
    </>
  );
}
