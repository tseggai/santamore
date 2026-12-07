import { notFound, redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SignInForm } from "@/components/admin/SignInForm";
import { SepaPanel } from "@/components/donate/SepaPanel";
import { RegistrationForm, type TierOption } from "@/components/events/RegistrationForm";
import { ReservationForm } from "@/components/events/ReservationForm";
import { activeTiers, parseTiers, tierSeatsLeft, type TierTaken } from "@/lib/events";
import { formatCents } from "@/lib/money";
import { getOrgBankDetails, isPledgeMode } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

interface RegistrationRow {
  id: string;
  status: "pending" | "confirmed" | "cancelled";
  distance: string | null;
  shirt_size: string | null;
  tier_label: string | null;
  amount_due_cents: number;
  payment_reference: string | null;
  participant_name: string | null;
}

/**
 * Register for an event. One account can hold several registrations (a
 * child, a partner, a friend): existing ones are listed with what is left
 * to pay, and "?nova=1" opens the form for another person.
 */
export default async function EventRegistrationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ nova?: string }>;
}) {
  const [{ locale, slug }, { nova }] = await Promise.all([params, searchParams]);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("events");

  const supabase = await createClient();
  const { data: event } = await supabase
    .from("v_public_events")
    .select("id, slug, name, kind, distances, price_tiers, offers_shirts, hosting, registration_mode, bib_policy, bib_capacity, bibs_claimed, max_guests")
    .eq("slug", slug)
    .maybeSingle();
  if (!event) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // A gathering takes a registration without an account: the event page's overlay does that.
  if (!user && event.kind === "social") redirect(`/${locale}/dogadjaji/${event.slug}?prijava=1`);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-14">
        <p className="type-eyebrow text-sea/80">{event.name}</p>
        <h1 className="type-display mt-2 text-3xl">{t("signInTitle")}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-black/65">{t("signInSub")}</p>
        <div className="mt-6">
          <SignInForm locale={locale as Locale} nextPath={`/${locale}/dogadjaji/${event.slug}/prijava`} allowSignup />
        </div>
      </div>
    );
  }

  const [{ data: rows }, { data: profile }] = await Promise.all([
    supabase
      .from("registrations")
      .select("id, status, distance, shirt_size, tier_label, amount_due_cents, payment_reference, participant_name")
      .eq("event_id", event.id)
      .eq("user_id", user.id)
      .neq("status", "cancelled")
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  const registrations = (rows ?? []) as RegistrationRow[];
  const money = (cents: number) => formatCents(cents, locale as Locale, { trimWholeCents: true });
  const showForm = registrations.length === 0 || nova === "1";

  const back = (
    <Link href={`/dogadjaji/${event.slug}`} className="inline-block text-[14px] font-semibold text-sea transition-colors hover:text-sea-2">
      ← {event.name}
    </Link>
  );

  if (!showForm) {
    return (
      <div className="mx-auto max-w-xl px-5 py-14">
        {back}
        <h1 className="type-display mt-3 text-3xl">
          {registrations.every((r) => r.status === "confirmed") ? t("confirmedTitle") : t("registeredTitle")}
        </h1>
        <ul className="mt-6 space-y-4">
          {registrations.map((registration) => {
            const due = registration.amount_due_cents ?? 0;
            const pendingPayment = registration.status === "pending" && due > 0;
            return (
              <li key={registration.id} className="rounded-lg bg-mist p-4 sm:p-5">
                <p className="text-[16px] font-bold">{registration.participant_name ?? profile?.full_name ?? user.email}</p>
                <p className="mt-0.5 text-[14.5px] text-black/65">
                  {[registration.distance, registration.tier_label, registration.shirt_size].filter(Boolean).join(" · ")}
                </p>
                {pendingPayment && isPledgeMode() ? (
                  <p className="mt-3 text-[14.5px] leading-relaxed text-black/70">{t("payLater", { amount: money(due), reference: registration.payment_reference ?? "" })}</p>
                ) : pendingPayment ? (
                  <>
                    <p className="mt-3 text-[14.5px] leading-relaxed text-black/70">{t("payInstructions", { amount: money(due) })}</p>
                    <div className="mt-3">
                      <SepaPanel locale={locale as Locale} bank={getOrgBankDetails()} reference={registration.payment_reference ?? ""} amountCents={due} monthly={false} />
                    </div>
                  </>
                ) : (
                  <p className="mt-3 rounded-lg bg-paper px-4 py-3 text-[14.5px] text-sea">
                    {registration.status === "confirmed" ? t("paidNote") : t("noFeeNote")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-[13.5px] leading-relaxed text-black/60">{t("opsNote")}</p>
        <Link
          href={`/dogadjaji/${event.slug}/prijava?nova=1`}
          className="mt-6 inline-flex rounded-lg bg-ink px-5 py-2.5 text-[14.5px] font-bold text-paper transition-opacity hover:opacity-90"
        >
          {t("registerAnother")}
        </Link>
      </div>
    );
  }

  // The same rules as the event page: only tiers on offer today, no waiver
  // or fee for a race registered with its organiser, our bibs while they last.
  const external = event.hosting === "external";
  const withOrganizer = external && (event.registration_mode ?? "organizer") === "organizer";
  const offered = withOrganizer ? [] : activeTiers(parseTiers(event.price_tiers));
  // Places taken per tier, for a gathering's table plan; the view is absent until migration 0092.
  const { data: seatRows } = offered.some((tier) => tier.seats)
    ? await supabase.from("v_public_event_tier_seats").select("tier_label, taken").eq("event_id", event.id)
    : { data: null };
  const taken: TierTaken = Object.fromEntries(((seatRows ?? []) as { tier_label: string; taken: number }[]).map((row) => [row.tier_label, Number(row.taken)]));
  const tiers: TierOption[] = offered.map((tier) => ({
    label: tier.label,
    amountCents: tier.amount_cents,
    until: tier.until ?? null,
    seatsLeft: tierSeatsLeft(tier, taken),
    seats: tier.seats ?? null,
    tableSeats: tier.table_seats ?? null,
  }));
  const bibsLeft = external && !withOrganizer && event.bib_policy === "we_buy" ? Math.max(0, (event.bib_capacity ?? 0) - (event.bibs_claimed ?? 0)) : null;

  return (
    <div className="mx-auto max-w-xl px-5 py-14">
      {registrations.length > 0 ? (
        <Link href={`/dogadjaji/${event.slug}/prijava`} className="inline-block text-[14px] font-semibold text-sea transition-colors hover:text-sea-2">
          ← {t("yourRegistrations")}
        </Link>
      ) : (
        back
      )}
      <h1 className="type-display mt-3 text-3xl">{registrations.length > 0 ? t("registerAnother") : t("registerTitle")}</h1>
      <div className="mt-6">
        {event.kind === "social" ? (
          <ReservationForm
            eventSlug={event.slug}
            tiers={tiers}
            maxGuests={event.max_guests ?? 0}
            defaultName={registrations.length > 0 ? "" : (profile?.full_name ?? "")}
            defaultEmail={registrations.length > 0 ? "" : (user.email ?? "")}
          />
        ) : (
          <RegistrationForm
            eventSlug={event.slug}
            kind={(event.kind as "race" | "challenge" | "social") ?? "race"}
            distances={Array.isArray(event.distances) ? (event.distances as string[]) : []}
            tiers={tiers}
            offersShirts={Boolean(event.offers_shirts)}
            hosting={external ? "external" : "own"}
            bibsLeft={bibsLeft}
            defaultName={registrations.length > 0 ? "" : (profile?.full_name ?? "")}
            defaultEmail={registrations.length > 0 ? "" : (user.email ?? "")}
          />
        )}
      </div>
    </div>
  );
}
