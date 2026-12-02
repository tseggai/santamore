import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { DonateButton } from "@/components/donate/DonateButton";
import { Avatar } from "@/components/Avatar";
import { ShareButton } from "@/components/ShareButton";
import { Waterline } from "@/components/Waterline";
import { formatCents } from "@/lib/money";
import { isPledgeMode } from "@/lib/org";
import { PLEDGE_COLUMNS, shownFigures, type PledgeRow } from "@/lib/pledges";
import { fundraiserPhotoUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

export interface FundraiserTotalsRow {
  id: string;
  slug: string;
  title: string;
  story: string | null;
  photo_path: string | null;
  goal_cents: number;
  raised_cents: number;
  donor_count: number;
  payment_reference: string;
  event_slug: string | null;
  event_name: string | null;
  campaign_slug: string | null;
  campaign_title: string | null;
  team_slug: string | null;
  team_name: string | null;
}

interface WallRow {
  id: string;
  display_name: string | null;
  amount_cents: number;
  message: string | null;
}

async function fetchPage(slug: string) {
  try {
    const supabase = await createClient();
    const [{ data: fundraiser }, { data: wall }, { data: pledges }, { data: pledgeWall }] = await Promise.all([
      supabase.from("v_fundraiser_totals").select("*").eq("slug", slug).single(),
      supabase
        .from("v_public_donor_wall")
        .select("id, display_name, amount_cents, message")
        .eq("fundraiser_slug", slug)
        .order("approved_at", { ascending: false, nullsFirst: false })
        .limit(100),
      // Open pledges: their own figure, beside the amount raised (migration 0090).
      supabase.from("v_public_fundraiser_pledges").select(PLEDGE_COLUMNS).eq("slug", slug).maybeSingle(),
      supabase
        .from("v_public_pledge_wall")
        .select("id, display_name, amount_cents, message")
        .eq("fundraiser_slug", slug)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    return {
      fundraiser: fundraiser as FundraiserTotalsRow | null,
      // In pledge mode the people who pledged are on the wall, newest first, ahead of matched gifts.
      wall: [...(isPledgeMode() ? ((pledgeWall ?? []) as WallRow[]) : []), ...((wall ?? []) as WallRow[])],
      pledges: (pledges ?? null) as PledgeRow | null,
    };
  } catch {
    return { fundraiser: null, wall: [] as WallRow[], pledges: null };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  const { fundraiser } = await fetchPage(slug);
  if (!fundraiser) return { title: "Santamore" };
  // The layout's template adds "· Santamore"; the story is what a shared
  // link should say under the name, not the site's own description.
  const story = (fundraiser.story ?? "").replace(/\s+/g, " ").trim();
  const description = story.length > 160 ? `${story.slice(0, 157).trimEnd()}…` : story;
  return {
    title: fundraiser.title,
    ...(description ? { description, openGraph: { title: fundraiser.title, description } } : {}),
  };
}

export default async function FundraiserPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, tDonate] = await Promise.all([
    getTranslations("runner"),
    getTranslations("donate"),
  ]);

  const { fundraiser, wall, pledges } = await fetchPage(slug);
  if (!fundraiser) notFound();
  const shown = shownFigures({ raisedCents: fundraiser.raised_cents, donorCount: fundraiser.donor_count }, pledges);

  const photo = fundraiserPhotoUrl(fundraiser.photo_path);
  const linkClass =
    "font-semibold text-black underline decoration-black/30 underline-offset-[3px] transition-colors hover:text-sea";

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      {/* runner head: a photo you can actually recognise, name, where they
          run and with whom, and the two actions at header level */}
      <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
        <Avatar
          src={photo}
          name={fundraiser.title}
          size={136}
          priority
          className="sm:mt-1"
        />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-black/60">
            {t("eyebrow")}
          </p>
          <h1 className="type-display mt-1 text-3xl leading-tight sm:text-4xl">
            {fundraiser.title}
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-black/70">
            {fundraiser.team_name && fundraiser.team_slug ? (
              <>
                {t("runsWith")}{" "}
                <Link href={`/t/${fundraiser.team_slug}`} className={linkClass}>
                  {fundraiser.team_name}
                </Link>
                {" · "}
              </>
            ) : null}
            {fundraiser.campaign_slug ? (
              <>
                {t("raisingFor")}{" "}
                <Link href={`/kampanje/${fundraiser.campaign_slug}`} className={linkClass}>
                  {fundraiser.campaign_title}
                </Link>
              </>
            ) : fundraiser.event_slug ? (
              <>
                {t("raisingFor")}{" "}
                <Link href={`/dogadjaji/${fundraiser.event_slug}`} className={linkClass}>
                  {fundraiser.event_name}
                </Link>
              </>
            ) : null}
          </p>
          <div className="mt-4 flex items-center gap-2">
            <DonateButton
              request={{ kind: "fundraiser", slug: fundraiser.slug }}
              href={`/f/${fundraiser.slug}/podrzi`}
              className="inline-flex h-11 items-center rounded-lg bg-red px-7 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark"
            >
              {tDonate(isPledgeMode() ? "pledgeVerb" : "payVerb")}
            </DonateButton>
            <ShareButton
              title={fundraiser.title}
              path={`/${locale}/f/${fundraiser.slug}`}
              label={t("share")}
              copiedLabel={tDonate("copied")}
              variant="icon"
            />
          </div>
        </div>
      </header>

      <div className="mt-7">
        <Waterline
          raisedCents={shown.raisedCents}
          goalCents={fundraiser.goal_cents}
          donorCount={shown.donorCount}
          pledgedCents={shown.pledgedCents}
          pledgesIncluded={shown.pledgesIncluded}
          locale={locale as Locale}
        />
      </div>

      {fundraiser.story ? (
        <>
          <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.16em] text-black/60">
            {t("story")}
          </p>
          <p className="mt-2 whitespace-pre-line text-[16px] leading-relaxed text-black/80">
            {fundraiser.story}
          </p>
        </>
      ) : null}

      <div className="my-7 h-px bg-line-soft" />
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-black/60">
        {t("donorWall")}
      </p>
      {wall.length === 0 ? (
        <p className="mt-2 text-[14.5px] text-black/60">{t("wallEmpty")}</p>
      ) : null}
      <ul className="mt-2">
        {wall.map((donor) => (
          <li
            key={donor.id}
            className="flex items-start gap-3 border-b-[0.5px] border-line py-3 last:border-b-0"
          >
            <span aria-hidden className="mt-[7px] h-[7px] w-[7px] shrink-0 rounded-full bg-red" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold">
                {donor.display_name ?? t("anonymous")}
              </span>
              {donor.message ? (
                <span className="mt-0.5 block text-[13.5px] leading-relaxed text-black/60">
                  {donor.message}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 font-mono text-[14px] font-medium tabular-nums">
              {formatCents(donor.amount_cents, locale as Locale, { trimWholeCents: true })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
