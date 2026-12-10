"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { registerForEvent, type InvalidField, type RegisterResult } from "@/app/[locale]/(site)/dogadjaji/actions";
import type { TierOption } from "@/components/events/RegistrationForm";
import { EVENT_TIME_ZONE, MAX_CONTRIBUTION_CENTS, placesRunningLow } from "@/lib/events";
import { centsToEuros, formatCents, parseEurosToCents } from "@/lib/money";
import { htmlLang, type Locale } from "@/i18n/routing";

/**
 * Reserving a place at a gathering, in the order people decide: which seat
 * (every tier and its amount in view at once), how many of them or a whole
 * table, who is coming, and then the total. Each choice above moves the
 * total below it, so the form reads like an order: what you picked, what it
 * comes to.
 *
 * Entry is by voluntary contribution. The total opens on what we suggest
 * for the party and is the person's to change, zero included.
 *
 * One booking is one tier. A party that wants two tiers books twice.
 */
export function ReservationForm({
  eventSlug,
  tiers,
  maxGuests = 0,
  defaultName,
  defaultEmail,
  onDone,
  onNeedsSignIn,
}: {
  eventSlug: string;
  tiers: TierOption[];
  /** How many people one person may bring. */
  maxGuests?: number;
  defaultName: string;
  defaultEmail: string;
  /** Overlay mode: called after a successful registration instead of navigating. */
  onDone?: (result: RegisterResult) => void;
  /** Overlay mode: the event wants an account after all (before migration 0096). */
  onNeedsSignIn?: () => void;
}) {
  const t = useTranslations("events");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });
  const dayFormat = new Intl.DateTimeFormat(htmlLang(locale), { day: "numeric", month: "long", timeZone: EVENT_TIME_ZONE });
  const day = (date: string) => dayFormat.format(new Date(`${date}T12:00:00Z`));

  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState("");
  const [tierLabel, setTierLabel] = useState((tiers.find((tier) => tier.seatsLeft !== 0) ?? tiers[0])?.label ?? "");
  const [wantsTable, setWantsTable] = useState(false);
  const [wantedSeats, setWantedSeats] = useState(1);
  // The other people of the party, in seat order; kept when the count shrinks and grows again.
  const [names, setNames] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  // People never see this field; a script that fills every input does.
  const [website, setWebsite] = useState("");
  // Why the last try failed, in words the person can act on.
  const [failure, setFailure] = useState<InvalidField | "details" | "server" | "unreachable">("server");
  const [state, setState] = useState<"idle" | "busy" | "error" | "closed" | "full" | "tierFull" | "tooMany">("idle");

  const tier = tiers.find((candidate) => candidate.label === tierLabel);
  const left = tier?.seatsLeft ?? null;
  // A whole table is on offer while a table's worth of places is left in the tier.
  const tableSeats = tier?.tableSeats ?? null;
  const tableFree = tableSeats !== null && (left === null || left >= tableSeats);
  const asTable = wantsTable && tableFree && tableSeats !== null;
  // Seat by seat: the person and the guests the event allows, and never more than the tier has left.
  const maxSeats = Math.max(1, Math.min(1 + maxGuests, left ?? Infinity));
  const seats = asTable ? tableSeats : Math.min(wantedSeats, maxSeats);
  const others = Array.from({ length: seats - 1 }, (_, index) => names[index] ?? "");
  const setOther = (index: number, value: string) => setNames((rows) => Array.from({ length: Math.max(rows.length, index + 1) }, (_, i) => (i === index ? value : (rows[i] ?? ""))));

  const suggestedCents = (tier?.amountCents ?? 0) * seats;
  // null = "follow the suggestion"; a string once the person has typed their own total.
  const [amountText, setAmountText] = useState<string | null>(null);
  const suggestedText = centsToEuros(suggestedCents).replace(/\.00$/, "");
  const amountShown = amountText ?? suggestedText;
  const contributionCents = parseEurosToCents(amountShown);
  const amountValid = contributionCents !== null && contributionCents <= MAX_CONTRIBUTION_CENTS;
  const ownAmount = amountText !== null && contributionCents !== suggestedCents;

  // Tiers usually close on the same day; then the day is said once, under the list.
  const untilDays = [...new Set(tiers.map((candidate) => candidate.until ?? ""))];
  const sharedUntil = untilDays.length === 1 && untilDays[0] ? untilDays[0] : null;
  const tierNote = (candidate: TierOption) =>
    [
      candidate.tableSeats ? t("tierTables", { count: candidate.tableSeats }) : null,
      candidate.until && !sharedUntil ? t("tierUntil", { date: day(candidate.until) }) : null,
      candidate.seatsLeft === 0 ? t("tierFull") : placesRunningLow(candidate.seatsLeft ?? null, candidate.seats) ? t("seatsLeft", { count: candidate.seatsLeft ?? 0 }) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accepted || !amountValid || left === 0) return;
    setState("busy");
    const result = await registerForEvent({
      eventSlug,
      distance: null,
      shirtSize: null,
      tierLabel,
      contributionCents: tiers.length > 0 ? (contributionCents ?? 0) : 0,
      waiverAccepted: accepted,
      participantName: name,
      participantEmail: email,
      participantPhone: phone,
      locale,
      needsBib: false,
      // A table's seats may be named later; a seat taken on its own comes with its name.
      guests: others.filter((guestName) => guestName.trim().length >= 2).map((guestName) => ({ name: guestName.trim(), tierLabel })),
      wholeTable: asTable,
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
      setState(result.error === "closed" || result.error === "full" || result.error === "tierFull" ? result.error : result.error === "busy" ? "tooMany" : "error");
    }
  };

  const field = "w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none placeholder:text-black/45 focus:border-sea";
  const heading = "type-eyebrow text-sea/80";
  const choice = (selected: boolean, enabled = true) =>
    `flex items-center gap-3 rounded-lg px-4 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sea ${
      selected ? "bg-mist-2 ring-[1.5px] ring-inset ring-sea" : "bg-mist"
    } ${enabled ? "cursor-pointer hover:bg-mist-2" : "text-black/45"}`;
  const step = "flex h-10 w-10 items-center justify-center rounded-lg bg-paper text-[20px] leading-none transition-colors hover:bg-mist-2 disabled:opacity-40 disabled:hover:bg-paper";

  return (
    <form onSubmit={submit} className="max-w-lg space-y-6">
      {/* off screen and out of the tab order: for scripts only */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="resLeaveEmpty">Leave this field empty</label>
        <input id="resLeaveEmpty" type="text" name="leave_empty" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      {/* 1 — which seat: every tier and its amount, one under the other so the amounts line up */}
      {tiers.length > 0 ? (
        <fieldset>
          <legend className={heading}>{t("chooseSeat")}</legend>
          <p className="mt-1 text-[14.5px] leading-relaxed text-black/65">{t("reservationNote")}</p>
          <div className="mt-3 grid gap-2">
            {tiers.map((candidate) => {
              const full = candidate.seatsLeft === 0;
              const selected = candidate.label === tierLabel;
              const note = tierNote(candidate);
              return (
                <label key={candidate.label} className={choice(selected, !full)}>
                  {tiers.length > 1 ? (
                    <input type="radio" name="resTier" value={candidate.label} checked={selected} disabled={full} onChange={() => setTierLabel(candidate.label)} className="h-[18px] w-[18px] shrink-0 accent-sea" />
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-bold leading-snug">{candidate.label}</span>
                    {note ? <span className="block text-[14px] text-black/60">{note}</span> : null}
                  </span>
                  <span className="shrink-0 font-mono text-[17px] font-bold tabular-nums">{candidate.amountCents === 0 ? t("free") : money(candidate.amountCents)}</span>
                </label>
              );
            })}
          </div>
          {sharedUntil ? <p className="mt-2 text-[14px] text-black/60">{t("tiersUntil", { date: day(sharedUntil) })}</p> : null}
        </fieldset>
      ) : null}

      {/* 2 — how many: seats one by one, or the table the tier offers */}
      {tableSeats !== null || maxSeats > 1 ? (
        <fieldset>
          <legend className={heading}>{t("seatsHeading")}</legend>
          <div className="mt-3 space-y-2">
            {tableSeats !== null ? (
              <div className="grid grid-cols-2 gap-2">
                <label className={choice(!asTable)}>
                  <input type="radio" name="resMode" checked={!asTable} onChange={() => setWantsTable(false)} className="h-[18px] w-[18px] shrink-0 accent-sea" />
                  <span>
                    <span className="block text-[15.5px] font-bold leading-snug">{t("seatModeSeats")}</span>
                    <span className="block text-[14px] text-black/60">{t("seatModeSeatsSub")}</span>
                  </span>
                </label>
                <label className={choice(asTable, tableFree)}>
                  <input type="radio" name="resMode" checked={asTable} disabled={!tableFree} onChange={() => setWantsTable(true)} className="h-[18px] w-[18px] shrink-0 accent-sea" />
                  <span>
                    <span className="block text-[15.5px] font-bold leading-snug">{t("seatModeTable")}</span>
                    <span className="block text-[14px] text-black/60">{tableFree ? t("seatModeTableSub", { count: tableSeats }) : t("seatTableGone")}</span>
                  </span>
                </label>
              </div>
            ) : null}

            {!asTable && maxSeats > 1 ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-mist px-4 py-2.5">
                <span id="resSeatsLabel" className="text-[15.5px] font-bold">{t("seatsCount")}</span>
                <span role="group" aria-labelledby="resSeatsLabel" className="flex items-center gap-1">
                  <button type="button" onClick={() => setWantedSeats(Math.max(1, seats - 1))} disabled={seats <= 1} aria-label={t("fewerSeats")} className={step}>−</button>
                  <output aria-live="polite" className="w-10 text-center font-mono text-[18px] font-bold tabular-nums">{seats}</output>
                  <button type="button" onClick={() => setWantedSeats(Math.min(maxSeats, seats + 1))} disabled={seats >= maxSeats} aria-label={t("moreSeats")} className={step}>+</button>
                </span>
              </div>
            ) : null}

            {others.length > 0 ? (
              <div>
                <p className="text-[14px] leading-relaxed text-black/60">{asTable ? t("tableNamesHint", { count: others.length }) : t("guestNamesNeeded")}</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {others.map((guestName, index) => (
                    <li key={index}>
                      <input
                        type="text"
                        required={!asTable}
                        minLength={2}
                        maxLength={120}
                        value={guestName}
                        onChange={(event) => setOther(index, event.target.value)}
                        placeholder={t("guestNamePlaceholder", { number: index + 1 })}
                        aria-label={t("guestNamePlaceholder", { number: index + 1 })}
                        className={field}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      {/* 3 — who is booking */}
      <fieldset>
        <legend className={heading}>{t("yourDetails")}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="regName" className="sr-only">{t("yourName")}</label>
            <input id="regName" type="text" required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("yourName")} className={field} />
          </div>
          <div>
            <label htmlFor="regEmail" className="sr-only">{t("participantEmail")}</label>
            <input id="regEmail" type="email" required maxLength={120} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("participantEmail")} className={field} />
          </div>
          <div>
            <label htmlFor="regPhone" className="sr-only">{t("participantPhone")}</label>
            <input id="regPhone" type="tel" maxLength={40} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("participantPhone")} className={field} />
          </div>
        </div>
      </fieldset>

      {/* 4 — what it comes to: the choices above as one line, and the total, which is theirs to change */}
      {tier ? (
        <div className="rounded-lg bg-mist px-4 py-4">
          <p className="flex items-baseline justify-between gap-3 text-[15px] text-black/75">
            <span>{asTable ? t("summaryTable", { tier: tier.label, count: seats }) : t("summarySeats", { tier: tier.label, count: seats })}</span>
            <span className="font-mono tabular-nums">{money(suggestedCents)}</span>
          </p>
          <div className="mt-3 flex items-center justify-between gap-3 border-t-[0.5px] border-line pt-3">
            <label htmlFor="regAmount" className="text-[17px] font-bold">{t("totalLabel")}</label>
            <div className="relative w-36">
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-mono text-[17px] text-black/50">€</span>
              <input
                id="regAmount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amountShown}
                onChange={(event) => setAmountText(event.target.value)}
                aria-describedby="regAmountHint"
                aria-invalid={!amountValid}
                className={`${field} pl-8 text-right font-mono text-[18px] font-bold tabular-nums`}
              />
            </div>
          </div>
          <p id="regAmountHint" className="mt-2 text-[14px] leading-relaxed text-black/60">{t("contributionHint")}</p>
          {ownAmount && amountValid ? (
            <button type="button" onClick={() => setAmountText(null)} className="mt-1 text-[14px] font-semibold text-sea underline underline-offset-2 hover:text-sea-2">
              {t("useSuggested", { amount: money(suggestedCents) })}
            </button>
          ) : null}
          {!amountValid ? <p role="alert" className="mt-1 text-[14px] font-semibold text-red-dark">{t("contributionInvalid")}</p> : null}
        </div>
      ) : null}

      <div className="space-y-3">
        <label className="flex items-start gap-2.5 text-[14.5px] font-semibold">
          <input type="checkbox" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 h-4 w-4 accent-sea" />
          {t("termsAccept")}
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

        <button type="submit" disabled={state === "busy" || !accepted || !amountValid || left === 0} className="w-full rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
          {tiers.length > 0 ? t("submitReservation") : t("submit")}
        </button>
      </div>
    </form>
  );
}
