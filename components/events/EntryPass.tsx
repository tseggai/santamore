"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { setCheckedIn } from "@/app/[locale]/admin/(protected)/prijave/actions";
import { QrImage } from "@/components/QrImage";
import { ShareButton } from "@/components/ShareButton";
import { arrivedCount, entryState, usedAt, type EntryPerson } from "@/lib/entry";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { formatCents } from "@/lib/money";
import { htmlLang, type Locale } from "@/i18n/routing";

export interface EntryPassProps {
  eventName: string;
  /** The day and hour, already written out. */
  when: string | null;
  venue: string | null;
  cancelled: boolean;
  people: EntryPerson[];
  /** What the QR code says: this page's own address. */
  url: string;
  /** The same address as a path on this site, for the Share button. */
  sharePath: string;
  /** Set for staff: the door's side of the page. */
  door?: { amountDueCents: number; amountPaidCents: number } | null;
}

/**
 * What an entry code opens. The person sees their pass: the QR code to
 * show at the entrance and who it admits. Staff, signed in on the phone
 * that scans it, see the door's side of the same page: who the booking is,
 * who is already in, and one button to check them in. A code that has let
 * everyone in says so, with the time.
 */
export function EntryPass({ eventName, when, venue, cancelled, people, url, sharePath, door = null }: EntryPassProps) {
  const t = useTranslations("entry");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const clock = new Intl.DateTimeFormat(htmlLang(locale), { hour: "2-digit", minute: "2-digit", timeZone: EVENT_TIME_ZONE });
  const time = (iso: string) => clock.format(new Date(iso));
  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });

  const state = entryState(people);
  const used = usedAt(people);
  const waiting = people.filter((person) => !person.checkedInAt);
  const nameOf = (person: EntryPerson, index: number) => person.name ?? t("unnamed", { number: index + 1 });

  const mark = async (ids: string[], present: boolean) => {
    setBusy(true);
    setFailed(false);
    const result = await setCheckedIn({ ids, present }).catch(() => ({ ok: false }));
    setBusy(false);
    if (result.ok) router.refresh();
    else setFailed(true);
  };

  const facts = [when, venue].filter(Boolean).join(" · ");
  const list = (
    <ul className="mt-4 divide-y-[0.5px] divide-line rounded-lg bg-mist px-4">
      {people.map((person, index) => (
        <li key={person.id} className="flex items-center justify-between gap-3 py-3">
          <span className="min-w-0">
            <span className="block text-[16px] font-bold leading-snug">{nameOf(person, index)}</span>
            {person.tierLabel ? <span className="block text-[14px] text-black/60">{person.tierLabel}</span> : null}
          </span>
          {person.checkedInAt ? (
            <span className="flex shrink-0 items-center gap-3 text-[14.5px]">
              <span className="font-semibold text-sea">✓ {t("arrivedAt", { time: time(person.checkedInAt) })}</span>
              {door ? (
                <button type="button" disabled={busy} onClick={() => void mark([person.id], false)} className="font-semibold text-black/60 underline underline-offset-2 hover:text-red-dark disabled:opacity-60">
                  {t("undo")}
                </button>
              ) : null}
            </span>
          ) : door && !cancelled ? (
            <button type="button" disabled={busy} onClick={() => void mark([person.id], true)} className="shrink-0 rounded-lg bg-paper px-4 py-2 text-[14.5px] font-bold transition-colors hover:bg-mist-2 disabled:opacity-60">
              {t("checkIn")}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );

  if (door) {
    return (
      <div className="mx-auto max-w-xl px-5 py-10">
        <p className="type-eyebrow text-sea/80">{eventName}</p>
        <h1 className="type-display mt-2 text-balance text-[28px] leading-[1.1] sm:text-4xl">{nameOf(people[0], 0)}</h1>
        {facts ? <p className="mt-2 text-[15px] text-black/65">{facts}</p> : null}

        {cancelled ? (
          <p role="status" className="mt-5 rounded-lg bg-red px-4 py-4 text-[17px] font-bold text-paper">{t("cancelled")}</p>
        ) : state === "all" && used ? (
          <p role="status" className="mt-5 rounded-lg bg-sea px-4 py-4 text-[17px] font-bold text-paper">{t("usedAt", { time: time(used) })}</p>
        ) : state === "some" ? (
          <p role="status" className="mt-5 rounded-lg bg-mist-2 px-4 py-3 text-[16px] font-bold">{t("someIn", { arrived: arrivedCount(people), count: people.length })}</p>
        ) : null}

        {list}

        {!cancelled && waiting.length > 0 ? (
          <button type="button" disabled={busy} onClick={() => void mark(waiting.map((person) => person.id), true)} className="mt-4 w-full rounded-lg bg-red px-6 py-4 text-[17px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
            {t("checkInAll", { count: waiting.length })}
          </button>
        ) : null}
        {failed ? <p role="alert" className="mt-3 text-[14.5px] font-semibold text-red-dark">{t("failed")}</p> : null}

        <p className="mt-5 font-mono text-[14.5px] tabular-nums text-black/65">
          {t("contribution", { pledged: money(door.amountDueCents), received: money(door.amountPaidCents) })}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-5 py-10 text-center">
      <p className="type-eyebrow text-sea/80">{eventName}</p>
      <h1 className="type-display mt-2 text-3xl sm:text-4xl">{t("title")}</h1>
      {facts ? <p className="mt-2 text-[15.5px] font-semibold">{facts}</p> : null}

      {cancelled ? (
        <p role="status" className="mt-6 rounded-lg bg-mist px-4 py-4 text-[16px] font-bold">{t("cancelled")}</p>
      ) : (
        <>
          <div className={`mt-6 flex justify-center ${state === "all" ? "opacity-35" : ""}`}>
            <QrImage value={url} alt={t("qrAlt")} size={260} />
          </div>
          {state === "all" && used ? (
            <p role="status" className="mt-4 rounded-lg bg-sea px-4 py-3 text-[16px] font-bold text-paper">{t("usedAt", { time: time(used) })}</p>
          ) : (
            <p className="mt-4 text-[16px] leading-relaxed text-black/75">{t("show", { count: people.length })}</p>
          )}
          {/* a code that admits more than one person can be passed on: the guests may arrive on their own */}
          {people.length > 1 && state !== "all" ? (
            <div className="mx-auto mt-4 max-w-xs">
              <ShareButton title={eventName} path={sharePath} text={t("shareText", { event: eventName })} label={t("share")} copiedLabel={t("copied")} variant="primary" />
              <p className="mt-2 text-[14px] leading-relaxed text-black/60">{t("shareHint")}</p>
            </div>
          ) : null}
        </>
      )}
      <div className="text-left">{list}</div>
    </div>
  );
}
