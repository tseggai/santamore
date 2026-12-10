"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { registerForEvent, type InvalidField, type RegisterResult } from "@/app/[locale]/(site)/dogadjaji/actions";
import { MAX_CONTRIBUTION_CENTS } from "@/lib/events";
import { centsToEuros, formatCents, parseEurosToCents, type Cents } from "@/lib/money";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;

export interface TierOption {
  label: string;
  /** The amount we suggest for this tier; the participant chooses their own. */
  amountCents: Cents;
  /** Last day offered (YYYY-MM-DD) — shown so early birds know the deadline. */
  until?: string | null;
  /** The distance this price is for; null for every distance. */
  distance?: string | null;
  /** A gathering: places still free in this tier; null when it has no limit. */
  seatsLeft?: number | null;
  /** A gathering: how many places the tier has; the number left is shown only near the end. */
  seats?: number | null;
  /** A gathering: the size of one table, when a party may take a whole one. */
  tableSeats?: number | null;
}

/**
 * Registering for a race: who is taking part (the account holder by
 * default, or anyone they register), what they chose, and the waiver.
 * Shirt size appears only when the event hands out shirts. A gathering has
 * its own form (ReservationForm).
 *
 * Entry is by voluntary contribution. A tier is the amount we suggest; the
 * field below it holds what the participant gives, pre-filled with the
 * suggestion and free to change, zero included. Zero is never an error.
 */
export function RegistrationForm({
  eventSlug,
  kind,
  distances,
  tiers,
  offersShirts,
  hosting = "own",
  bibsLeft = null,
  defaultName,
  defaultEmail,
  onDone,
  onNeedsSignIn,
}: {
  eventSlug: string;
  kind: "race" | "challenge" | "social";
  distances: string[];
  tiers: TierOption[];
  offersShirts: boolean;
  /** A race someone else organises: no waiver of ours, maybe a bib of ours. */
  hosting?: "own" | "external";
  /** How many of our bibs remain; null when we buy none. */
  bibsLeft?: number | null;
  defaultName: string;
  defaultEmail: string;
  /** Overlay mode: called after a successful registration instead of navigating. */
  onDone?: (result: RegisterResult) => void;
  /** Overlay mode: the event wants an account after all (a race, or before migration 0096). */
  onNeedsSignIn?: () => void;
}) {
  const t = useTranslations("events");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const needsWaiver = kind !== "social" && hosting !== "external";

  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState("");
  const [distance, setDistance] = useState(distances[0] ?? "");
  const [shirtSize, setShirtSize] = useState<(typeof SIZES)[number]>("M");
  // The prices on offer for the chosen distance (a price without a distance is for all).
  const tiersHere = tiers.filter((tier) => !tier.distance || tier.distance === (distance || null));
  const [tierLabel, setTierLabel] = useState(tiersHere[0]?.label ?? "");
  const chooseDistance = (next: string) => {
    setDistance(next);
    const offered = tiers.filter((tier) => !tier.distance || tier.distance === next);
    if (!offered.some((tier) => tier.label === tierLabel)) setTierLabel(offered[0]?.label ?? "");
  };
  const [accepted, setAccepted] = useState(false);
  const [needsBib, setNeedsBib] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "error" | "closed" | "full" | "tierFull" | "bibsGone" | "tooMany">("idle");
  // People never see this field; a script that fills every input does.
  const [website, setWebsite] = useState("");
  // Why the last try failed, in words the person can act on.
  const [failure, setFailure] = useState<InvalidField | "details" | "server" | "unreachable">("server");
  const suggestedCents = tiers.find((tier) => tier.label === tierLabel)?.amountCents ?? 0;
  // null = "follow the suggestion"; a string once the participant has typed their own amount.
  const [amountText, setAmountText] = useState<string | null>(null);
  const amountShown = amountText ?? centsToEuros(suggestedCents).replace(/\.00$/, "");
  const contributionCents = parseEurosToCents(amountShown);
  const amountValid = contributionCents !== null && contributionCents <= MAX_CONTRIBUTION_CENTS;
  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });
  const tierText = (tier: TierOption) =>
    `${tier.label} — ${money(tier.amountCents)}${tier.until ? ` (${t("tierUntil", { date: tier.until })})` : ""}`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accepted || !amountValid) return;
    setState("busy");
    const result = await registerForEvent({
      eventSlug,
      distance: distance || null,
      shirtSize: offersShirts ? shirtSize : null,
      tierLabel,
      contributionCents: tiers.length > 0 ? (contributionCents ?? 0) : 0,
      waiverAccepted: accepted,
      participantName: name,
      participantEmail: email,
      participantPhone: phone,
      locale,
      needsBib: needsBib && bibsLeft !== null && bibsLeft > 0,
      guests: [],
      wholeTable: false,
      website,
    }).catch(() => null);
    // The call itself did not come back: no connection, or the page is older than the site (a new version went out while it was open).
    if (!result) {
      setFailure("unreachable");
      setState("error");
      return;
    }
    if (result.ok) {
      if (onDone) {
        onDone(result);
        return;
      }
      // Back to the list of registrations, which now includes this one.
      router.push(`/${locale}/dogadjaji/${eventSlug}/prijava`);
      router.refresh();
    } else if (result.error === "signin" && onNeedsSignIn) {
      onNeedsSignIn();
    } else {
      setFailure(result.error === "invalid" ? (result.field ?? "details") : "server");
      setState(result.error === "closed" || result.error === "full" || result.error === "tierFull" || result.error === "bibsGone" ? result.error : result.error === "busy" ? "tooMany" : "error");
    }
  };

  const fieldClass =
    "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none placeholder:text-black/45 focus:border-sea";
  const labelClass = "text-[14px] font-semibold";

  return (
    <form onSubmit={submit} className="max-w-lg space-y-4">
      <div>
        <label htmlFor="regName" className="sr-only">{t("participantName")}</label>
        <input id="regName" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("participantName")} className={`${fieldClass} mt-0`} />
      </div>
      {/* off screen and out of the tab order: for scripts only */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="regLeaveEmpty">Leave this field empty</label>
        <input id="regLeaveEmpty" type="text" name="leave_empty" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="regEmail" className="sr-only">{t("participantEmail")}</label>
          <input id="regEmail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("participantEmail")} className={`${fieldClass} mt-0`} />
        </div>
        <div>
          <label htmlFor="regPhone" className="sr-only">{t("participantPhone")}</label>
          <input id="regPhone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("participantPhone")} className={`${fieldClass} mt-0`} />
        </div>
      </div>

      {distances.length > 0 ? (
        <div>
          <label htmlFor="regDistance" className={labelClass}>{t("distanceLabel")}</label>
          <select id="regDistance" value={distance} onChange={(event) => chooseDistance(event.target.value)} className={fieldClass}>
            {distances.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </div>
      ) : null}

      {tiersHere.length > 1 ? (
        <div>
          <label htmlFor="regTier" className={labelClass}>{t("tierLabel")}</label>
          <select id="regTier" value={tierLabel} onChange={(event) => setTierLabel(event.target.value)} className={fieldClass}>
            {tiersHere.map((tier) => (
              <option key={tier.label} value={tier.label}>
                {tierText(tier)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {hosting === "external" && bibsLeft !== null ? (
        bibsLeft > 0 ? (
          <label className="flex items-start gap-2.5 rounded-lg bg-mist px-4 py-3 text-[14.5px]">
            <input type="checkbox" checked={needsBib} onChange={(event) => setNeedsBib(event.target.checked)} className="mt-0.5 h-4 w-4 accent-red" />
            <span>
              <span className="font-semibold">{t("needBib")}</span>
              <span className="block text-[13.5px] text-black/60">{t("bibsLeft", { count: bibsLeft })}</span>
            </span>
          </label>
        ) : (
          <p className="rounded-lg bg-mist px-4 py-3 text-[14px] text-black/65">{t("bibsGone")}</p>
        )
      ) : null}

      {offersShirts ? (
        <div>
          <label htmlFor="regSize" className={labelClass}>{t("sizeLabel")}</label>
          <select id="regSize" value={shirtSize} onChange={(event) => setShirtSize(event.target.value as (typeof SIZES)[number])} className={fieldClass}>
            {SIZES.map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </div>
      ) : null}

      {tiers.length > 0 ? (
        <fieldset className="rounded-lg bg-mist px-4 py-4">
          <legend className="px-1 text-[14px] font-semibold">{t("contributionHeading")}</legend>
          <p className="text-[14.5px] leading-relaxed">
            <span className="font-mono font-bold tabular-nums">{money(suggestedCents)}</span>
            <span className="text-black/65"> · {t("mostGive")}</span>
          </p>
          <label htmlFor="regAmount" className={`${labelClass} mt-3 block`}>{t("contributionLabel")}</label>
          <div className="relative mt-1">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-mono text-[16px] text-black/50">€</span>
            <input
              id="regAmount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={amountShown}
              onChange={(event) => setAmountText(event.target.value)}
              aria-describedby="regAmountHint"
              aria-invalid={!amountValid}
              className={`${fieldClass} mt-0 bg-paper pl-8 font-mono tabular-nums`}
            />
          </div>
          <p id="regAmountHint" className="mt-1.5 text-[13.5px] leading-relaxed text-black/60">{t("contributionHint")}</p>
          {!amountValid ? <p role="alert" className="mt-1 text-[13.5px] font-semibold text-red-dark">{t("contributionInvalid")}</p> : null}
        </fieldset>
      ) : null}

      {needsWaiver ? (
        <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg bg-sand px-4 py-3 text-[14.5px] leading-relaxed text-black/75">
          <p>{t("waiver1")}</p>
          <p>{t("waiver2")}</p>
          <p>{t("waiver3")}</p>
          <p>
            <Link href="/uslovi-ucesca" className="font-semibold text-sea underline underline-offset-2" target="_blank">
              {t("waiverFull")}
            </Link>
          </p>
        </div>
      ) : null}
      <label className="flex items-start gap-2.5 text-[14.5px] font-semibold">
        <input type="checkbox" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 h-4 w-4 accent-sea" />
        {needsWaiver ? t("waiverAccept") : t("termsAccept")}
      </label>

      {state === "tierFull" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("tierFullError")}</p> : null}
      {state === "error" ? (
          <p role="alert" className="text-[14px] font-semibold text-red-dark">
            {t(`failure.${failure}`)}
            {failure === "unreachable" ? (
              <>
                {" "}
                <button type="button" onClick={() => window.location.reload()} className="underline underline-offset-2">{t("failureReload")}</button>
              </>
            ) : null}
          </p>
        ) : null}
      {state === "closed" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationClosed")}</p> : null}
      {state === "full" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationFull")}</p> : null}
      {state === "tooMany" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationBusy")}</p> : null}
      {state === "bibsGone" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("bibsGone")}</p> : null}

      <button type="submit" disabled={state === "busy" || !accepted || !amountValid} className="w-full rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
        {t("submit")}
      </button>
    </form>
  );
}
