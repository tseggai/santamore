"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { registerForEvent, type RegisterResult } from "@/app/[locale]/(site)/dogadjaji/actions";
import { MAX_CONTRIBUTION_CENTS, placesByTier, placesRunningLow } from "@/lib/events";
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

interface GuestRow {
  name: string;
  tierLabel: string;
}

/**
 * Who is taking part (the account holder by default, or anyone they
 * register; for a gathering, anyone at all, with no account), what they
 * chose, and — for races and challenges — the waiver. Shirt size appears
 * only when the event hands out shirts.
 *
 * Entry is by voluntary contribution. A tier is the amount we suggest; the
 * field below it holds what the participant gives, pre-filled with the
 * suggestion and free to change, zero included. Zero is never an error.
 *
 * A gathering's tier may have a number of places and a table size. Then the
 * tier shows what is left, a full tier cannot be chosen, and a party may
 * take a whole table at once: one amount for the table, the names of the
 * others now or later.
 */
export function RegistrationForm({
  eventSlug,
  kind,
  distances,
  tiers,
  offersShirts,
  hosting = "own",
  bibsLeft = null,
  maxGuests = 0,
  initialTier = null,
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
  /** A gathering: how many people this member may bring. */
  maxGuests?: number;
  /** The tier the form opens on, when the person chose one on the event page. */
  initialTier?: string | null;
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
  const [tierLabel, setTierLabel] = useState((tiersHere.find((tier) => tier.label === initialTier && tier.seatsLeft !== 0) ?? tiersHere.find((tier) => tier.seatsLeft !== 0) ?? tiersHere[0])?.label ?? "");
  const chooseDistance = (next: string) => {
    setDistance(next);
    const offered = tiers.filter((tier) => !tier.distance || tier.distance === next);
    if (!offered.some((tier) => tier.label === tierLabel)) setTierLabel(offered[0]?.label ?? "");
  };
  const [accepted, setAccepted] = useState(false);
  const [needsBib, setNeedsBib] = useState(false);
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "error" | "closed" | "full" | "tierFull" | "bibsGone" | "tooMany">("idle");
  // People never see this field; a script that fills every input does.
  const [website, setWebsite] = useState("");
  const tierPrice = (label: string) => tiers.find((tier) => tier.label === label)?.amountCents ?? 0;
  // A gathering's table plan: the chosen tier may be taken a seat at a time or as a whole table.
  const chosenTier = tiers.find((tier) => tier.label === tierLabel);
  const tableSeats = kind === "social" ? (chosenTier?.tableSeats ?? null) : null;
  const tableFree = tableSeats !== null && (chosenTier?.seatsLeft == null || chosenTier.seatsLeft >= tableSeats);
  const [wantsTable, setWantsTable] = useState(false);
  const asTable = wantsTable && tableFree && tableSeats !== null;
  const [tableNames, setTableNames] = useState<string[]>([]);
  const tableGuests = asTable ? Array.from({ length: tableSeats - 1 }, (_, index) => tableNames[index] ?? "") : [];
  // The suggestion for the whole party; the one amount field covers them all.
  const suggestedCents = asTable
    ? tierPrice(tierLabel) * tableSeats
    : tierPrice(tierLabel) + guests.reduce((sum, guest) => sum + tierPrice(guest.tierLabel), 0);
  // A tier with a number of places takes no more people than it has left.
  const wanted = asTable ? { [tierLabel]: tableSeats } : placesByTier([tierLabel, ...guests.map((guest) => guest.tierLabel)]);
  const noRoom = kind === "social" ? tiers.find((tier) => tier.seatsLeft != null && (wanted[tier.label] ?? 0) > tier.seatsLeft) : undefined;
  // null = "follow the suggestion"; a string once the participant has typed their own amount.
  const [amountText, setAmountText] = useState<string | null>(null);
  const amountShown = amountText ?? centsToEuros(suggestedCents).replace(/\.00$/, "");
  const contributionCents = parseEurosToCents(amountShown);
  const amountValid = contributionCents !== null && contributionCents <= MAX_CONTRIBUTION_CENTS;
  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });
  const tierText = (tier: TierOption) =>
    `${tier.label} — ${money(tier.amountCents)}${tier.until ? ` (${t("tierUntil", { date: tier.until })})` : ""}${
      tier.seatsLeft === 0 ? ` · ${t("tierFull")}` : placesRunningLow(tier.seatsLeft ?? null, tier.seats) ? ` · ${t("seatsLeft", { count: tier.seatsLeft ?? 0 })}` : ""
    }`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accepted || !amountValid || noRoom) return;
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
      guests:
        kind !== "social"
          ? []
          : asTable
            ? tableGuests.filter((guestName) => guestName.trim().length >= 2).map((guestName) => ({ name: guestName, tierLabel }))
            : guests.filter((guest) => guest.name.trim()),
      wholeTable: asTable,
      website,
    }).catch((): RegisterResult => ({ ok: false, error: "server" }));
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
      setState(result.error === "closed" || result.error === "full" || result.error === "tierFull" || result.error === "bibsGone" ? result.error : result.error === "busy" ? "tooMany" : "error");
    }
  };

  const fieldClass =
    "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea";
  const labelClass = "text-[14px] font-semibold";

  return (
    <form onSubmit={submit} className="max-w-lg space-y-4">
      <div>
        <label htmlFor="regName" className={labelClass}>{t("participantName")}</label>
        <input id="regName" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
      </div>
      {/* off screen and out of the tab order: for scripts only */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="regLeaveEmpty">Leave this field empty</label>
        <input id="regLeaveEmpty" type="text" name="leave_empty" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="regEmail" className={labelClass}>{t("participantEmail")}</label>
          <input id="regEmail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="regPhone" className={labelClass}>{t("participantPhone")}</label>
          <input id="regPhone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={fieldClass} />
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
              <option key={tier.label} value={tier.label} disabled={tier.seatsLeft === 0}>
                {tierText(tier)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {tableSeats !== null ? (
        <fieldset>
          <legend className={labelClass}>{t("seatChoice")}</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-4 py-3 text-[15px] ${!asTable ? "bg-mist-2 font-semibold" : "bg-mist"}`}>
              <input type="radio" name="regSeatMode" checked={!asTable} onChange={() => setWantsTable(false)} className="h-4 w-4 accent-sea" />
              {t("seatOne")}
            </label>
            <label className={`flex items-center gap-2.5 rounded-lg px-4 py-3 text-[15px] ${asTable ? "bg-mist-2 font-semibold" : "bg-mist"} ${tableFree ? "cursor-pointer" : "text-black/50"}`}>
              <input type="radio" name="regSeatMode" checked={asTable} disabled={!tableFree} onChange={() => setWantsTable(true)} className="h-4 w-4 accent-sea" />
              {tableFree ? t("seatTable", { count: tableSeats }) : t("seatTableGone")}
            </label>
          </div>
        </fieldset>
      ) : null}

      {asTable ? (
        <fieldset className="rounded-lg bg-mist px-4 py-3">
          <legend className="px-1 text-[14px] font-semibold">{t("tableNamesHeading")}</legend>
          <p className="text-[14px] text-black/60">{t("tableNamesHint", { count: tableSeats - 1 })}</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {tableGuests.map((guestName, index) => (
              <li key={index}>
                <input
                  type="text"
                  minLength={2}
                  maxLength={120}
                  value={guestName}
                  onChange={(event) => setTableNames(tableGuests.map((current, i) => (i === index ? event.target.value : current)))}
                  placeholder={t("tableGuest", { number: index + 1 })}
                  aria-label={t("tableGuest", { number: index + 1 })}
                  className={`${fieldClass} mt-0`}
                />
              </li>
            ))}
          </ul>
          {tiers.length > 0 ? (
            <p className="mt-3 text-[14.5px] font-semibold">
              {t("tableTotal", { count: tableSeats })}: <span className="font-mono tabular-nums">{money(suggestedCents)}</span>
            </p>
          ) : null}
        </fieldset>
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

      {kind === "social" && maxGuests > 0 && !asTable ? (
        <fieldset className="rounded-lg bg-mist px-4 py-3">
          <legend className="px-1 text-[14px] font-semibold">{t("guestsHeading")}</legend>
          <p className="text-[13.5px] text-black/60">{t("guestsHint", { count: maxGuests })}</p>
          <ul className="mt-2 space-y-2">
            {guests.map((guest, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={guest.name}
                  onChange={(event) => setGuests((rows) => rows.map((row, i) => (i === index ? { ...row, name: event.target.value } : row)))}
                  placeholder={t("guestName")}
                  aria-label={t("guestName")}
                  className={`${fieldClass} mt-0 min-w-0 flex-1`}
                />
                {tiers.length > 0 ? (
                  <select
                    value={guest.tierLabel}
                    onChange={(event) => setGuests((rows) => rows.map((row, i) => (i === index ? { ...row, tierLabel: event.target.value } : row)))}
                    aria-label={t("tierLabel")}
                    className={`${fieldClass} mt-0 w-auto`}
                  >
                    {tiers.map((tier) => (
                      <option key={tier.label} value={tier.label} disabled={tier.seatsLeft === 0}>{tierText(tier)}</option>
                    ))}
                  </select>
                ) : null}
                <button
                  type="button"
                  onClick={() => setGuests((rows) => rows.filter((_, i) => i !== index))}
                  aria-label={t("removeGuest")}
                  title={t("removeGuest")}
                  className="h-10 w-10 shrink-0 rounded-lg bg-paper text-[18px] leading-none hover:bg-mist-2 hover:text-red-dark"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {guests.length < maxGuests ? (
            <button
              type="button"
              onClick={() => setGuests((rows) => [...rows, { name: "", tierLabel: tierLabel || (tiers[0]?.label ?? "") }])}
              className="mt-2 rounded-lg bg-paper px-3.5 py-2 text-[14px] font-semibold hover:bg-mist-2"
            >
              + {t("addGuest")}
            </button>
          ) : null}
          {tiers.length > 0 && guests.length > 0 ? (
            <p className="mt-3 text-[14.5px] font-semibold">
              {t("partyTotal", { count: guests.length + 1 })}: <span className="font-mono tabular-nums">{money(suggestedCents)}</span>
            </p>
          ) : null}
        </fieldset>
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

      {noRoom ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("tierNoRoom", { tier: noRoom.label, count: noRoom.seatsLeft ?? 0 })}</p> : null}
      {state === "tierFull" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("tierFullError")}</p> : null}
      {state === "error" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("error")}</p> : null}
      {state === "closed" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationClosed")}</p> : null}
      {state === "full" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationFull")}</p> : null}
      {state === "tooMany" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("registrationBusy")}</p> : null}
      {state === "bibsGone" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("bibsGone")}</p> : null}

      <button type="submit" disabled={state === "busy" || !accepted || !amountValid || Boolean(noRoom)} className="w-full rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
        {t("submit")}
      </button>
    </form>
  );
}
