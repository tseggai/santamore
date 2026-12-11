import { getTranslations, setRequestLocale } from "next-intl/server";

import { formatCents, formatSignedCents } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

interface YearStats {
  year: number;
  received_cents: number;
  disbursed_cents: number;
  sponsor_cash_cents: number;
  sponsor_impact_cents: number;
}

interface PledgesSummary {
  total_cents: number;
  donation_cents: number;
  donation_count: number;
  entry_cents: number;
  entry_count: number;
}

/**
 * The summary, by the year each figure belongs to: this year first (what is
 * promised, what has arrived, what was handed over), then each earlier year,
 * then the totals over all years as the public ledger shows them, and last
 * what is waiting on staff today. Every figure is a view's own column.
 */
export default async function MoneyOverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const supabase = await createClient();

  const [summary, ops, pendingDonations, feeQueue, yearStats, pledges, disbursements] = await Promise.all([
    supabase
      .from("v_public_ledger_summary")
      .select("received_cents, disbursed_cents, approved_pending_cents, unallocated_cents")
      .single(),
    supabase.from("v_public_ops_total").select("operations_cents").single(),
    supabase.from("donations").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase
      .from("registrations")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .gt("amount_due_cents", 0)
      .not("payment_reference", "is", null),
    supabase
      .from("v_public_year_stats")
      .select("year, received_cents, disbursed_cents, sponsor_cash_cents, sponsor_impact_cents")
      .order("year", { ascending: false }),
    // What is promised and not yet received (migration 0100); absent before it is applied.
    supabase.from("v_pledges_summary").select("total_cents, donation_cents, donation_count, entry_cents, entry_count").maybeSingle(),
    supabase.from("disbursements").select("id", { count: "exact", head: true }),
  ]);

  const money = (cents: number) =>
    cents < 0
      ? formatSignedCents(cents, locale as Locale, { trimWholeCents: true })
      : formatCents(cents, locale as Locale, { trimWholeCents: true });

  // The year in Montenegro, where the books are kept.
  const thisYear = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Podgorica", year: "numeric" }).format(new Date()));
  const years = ((yearStats.data ?? []) as YearStats[]).filter((row) => row.year <= thisYear);
  const current = years.find((row) => row.year === thisYear) ?? { year: thisYear, received_cents: 0, disbursed_cents: 0, sponsor_cash_cents: 0, sponsor_impact_cents: 0 };
  const earlier = years.filter((row) => row.year < thisYear);
  const firstYear = years.length > 0 ? years[years.length - 1].year : thisYear;
  const promised = (pledges.data as PledgesSummary | null) ?? null;

  const sponsorNote = (row: YearStats) =>
    row.sponsor_impact_cents > 0 ? t("moneySponsorToImpact", { amount: money(row.sponsor_impact_cents) }) : null;

  const impact = [
    { label: t("dashReceived"), value: money(summary.data?.received_cents ?? 0) },
    { label: t("dashDisbursed"), value: money(summary.data?.disbursed_cents ?? 0) },
    { label: t("moneyApprovedPending"), value: money(summary.data?.approved_pending_cents ?? 0) },
    { label: t("dashUnallocated"), value: money(summary.data?.unallocated_cents ?? 0), tone: "red" as const },
  ];
  const queues = [
    { href: "/admin/novac/priliv", label: t("queuePendingDonations"), count: pendingDonations.count ?? 0 },
    { href: "/admin/novac/priliv", label: t("queueFees"), count: feeQueue.count ?? 0 },
  ];

  const tile = (label: string, value: string, options: { tone?: "red"; note?: string | null } = {}) => (
    <div key={label} className="rounded-lg bg-mist px-4 py-3.5">
      <p className="text-[13px] font-semibold text-black/60">{label}</p>
      <p className={`mt-1 font-mono text-2xl tabular-nums ${options.tone === "red" ? "text-red-dark" : "text-black"}`}>{value}</p>
      {options.note ? <p className="mt-1 text-[13px] leading-snug text-black/60">{options.note}</p> : null}
    </div>
  );
  const figure = (label: string, value: string, note?: string | null) => (
    <div>
      <dt className="text-[13px] font-semibold text-black/60">{label}</dt>
      <dd className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums">{value}</dd>
      {note ? <dd className="mt-0.5 text-[13px] leading-snug text-black/60">{note}</dd> : null}
    </div>
  );

  return (
    <div className="pb-8">
      {/* this year: the cause being raised for now */}
      <h2 className="type-eyebrow text-black/60">{t("moneyThisYear", { year: thisYear })}</h2>
      <p className="mt-1 max-w-3xl text-[14px] text-black/60">{t("moneyThisYearNote")}</p>
      <div className={`mt-3 grid gap-3 sm:grid-cols-2 ${promised ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {promised
          ? tile(t("moneyPromised"), money(promised.total_cents), {
              tone: promised.total_cents > 0 ? "red" : undefined,
              note: t("moneyPromisedSplit", {
                donations: money(promised.donation_cents),
                donationCount: promised.donation_count,
                entries: money(promised.entry_cents),
                entryCount: promised.entry_count,
              }),
            })
          : null}
        {tile(t("moneyYearReceived"), money(current.received_cents))}
        {tile(t("dashDisbursed"), money(current.disbursed_cents))}
        {tile(t("moneyYearSponsor"), money(current.sponsor_cash_cents), { note: sponsorNote(current) })}
      </div>

      {/* each earlier year, closed or not, with its own figures */}
      {earlier.length > 0 ? (
        <>
          <h2 className="mt-8 type-eyebrow text-black/60">{t("moneyEarlierYears")}</h2>
          <div className="mt-3 space-y-3">
            {earlier.map((row) => (
              <div key={row.year} className="rounded-lg bg-mist px-4 py-3.5 sm:flex sm:items-start sm:gap-8">
                <p className="font-mono text-2xl font-bold tabular-nums sm:w-24 sm:shrink-0">{row.year}</p>
                <dl className="mt-3 grid flex-1 gap-x-8 gap-y-3 sm:mt-0 sm:grid-cols-3">
                  {figure(t("moneyYearReceived"), money(row.received_cents))}
                  {figure(t("dashDisbursed"), money(row.disbursed_cents))}
                  {figure(t("moneyYearSponsor"), money(row.sponsor_cash_cents), sponsorNote(row))}
                </dl>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[14px]">
            <Link href="/admin/novac/godine" className="font-semibold text-sea underline underline-offset-2">
              {t("moneyYearsLink")}
            </Link>
          </p>
        </>
      ) : null}

      {/* the totals over every year: what the public ledger shows */}
      <h2 className="mt-8 type-eyebrow text-black/60">{t("moneyAllYears", { year: firstYear })}</h2>
      <h3 className="mt-3 text-[15px] font-bold">{t("moneyImpactFund")}</h3>
      <p className="mt-1 max-w-3xl text-[14px] text-black/60">{t("moneyImpactNote")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{impact.map((x) => tile(x.label, x.value, { tone: x.tone }))}</div>

      <h3 className="mt-6 text-[15px] font-bold">{t("moneyOpsFund")}</h3>
      <p className="mt-1 max-w-3xl text-[14px] text-black/60">{t("moneyOpsNote")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{tile(t("dashOps"), money(ops.data?.operations_cents ?? 0))}</div>

      {/* what is open today */}
      <h2 className="mt-8 text-[16px] font-bold">{t("queueHeading")}</h2>
      <p className="mt-1 max-w-3xl text-[14px] text-black/60">{t("moneyQueueNote")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {queues.map((queue, index) => (
          <Link key={`${queue.href}-${index}`} href={queue.href} className="rounded-lg bg-mist px-4 py-3.5 transition-colors hover:bg-mist-2">
            <p className={`font-mono text-2xl tabular-nums ${queue.count > 0 ? "text-red-dark" : "text-black/60"}`}>{queue.count}</p>
            <p className="mt-1 text-[13.5px] font-semibold text-black/70">{queue.label}</p>
          </Link>
        ))}
      </div>

      <p className="mt-8 max-w-3xl text-[14px] text-black/60">
        <Link href="/admin/novac/odliv" className="font-semibold text-sea underline underline-offset-2">
          {t("moneyDisbursementsEntered", { count: disbursements.count ?? 0 })}
        </Link>{" "}
        {t("moneyDisbursementsNote")}
      </p>
      <p className="mt-2 text-[14px]">
        <Link href="/transparentnost" className="font-semibold text-sea underline underline-offset-2">
          {t("moneyLedgerLink")} ↗
        </Link>
      </p>
    </div>
  );
}
