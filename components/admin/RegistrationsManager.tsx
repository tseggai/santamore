"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { cancelRegistration, cancelRegistrations, messageRegistrants, sendEntryCodes, setBibNumber, setCheckedIn } from "@/app/[locale]/admin/(protected)/prijave/actions";
import { Chip, DataTable, bulkButton, iconButton, type Column } from "@/components/console/DataTable";
import { SidePanel } from "@/components/console/SidePanel";
import { useDialog } from "@/components/console/useDialog";
import { MailIcon } from "@/components/Icons";
import { arrivedCount, entryPath, entryState, type EntryPerson } from "@/lib/entry";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { formatCents } from "@/lib/money";
import { MESSAGE_BODY_MAX, MESSAGE_RECIPIENTS_MAX, MESSAGE_SUBJECT_MAX, PAYMENT_STATES, paymentState, shownAmountCents, type PaymentState, type RegistrationStatus } from "@/lib/registrations";
import { Link } from "@/i18n/navigation";
import { htmlLang, type Locale } from "@/i18n/routing";

export interface RegistrationEvent {
  id: string;
  name: string;
  starts_at: string | null;
  kind: string;
  /** Over: its registrations are history, kept apart from the current ones. */
  ended: boolean;
}

export interface RegistrationListRow {
  id: string;
  event_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  tier_label: string | null;
  distance: string | null;
  shirt_size: string | null;
  bib_number: string | null;
  waiver_signed_at: string | null;
  amount_due_cents: number;
  amount_paid_cents: number;
  payment_reference: string | null;
  status: RegistrationStatus;
  created_at: string | null;
  reminded_at: string | null;
  /** The code the person shows at the door; null before migration 0097. */
  entry_code: string | null;
  entry_sent_at: string | null;
  checked_in_at: string | null;
  /** The people this registration brings; each has a place of their own. */
  guests: { id: string; name: string | null; tier_label: string | null; checked_in_at: string | null }[];
}

/** Everyone a booking admits, as the door sees them: the person who registered, then their guests. */
function partyOf(row: RegistrationListRow): EntryPerson[] {
  return [
    { id: row.id, name: row.name, tierLabel: row.tier_label, checkedInAt: row.checked_in_at },
    ...row.guests.map((guest) => ({ id: guest.id, name: guest.name, tierLabel: guest.tier_label, checkedInAt: guest.checked_in_at })),
  ];
}

type Scope = "current" | "past";

const field = "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea";
const control = "rounded-lg bg-mist px-3 py-2 text-[14px] outline-none focus:bg-mist-2";

/**
 * Everyone registered, across events: who, for what, what they pledged and
 * whether it has come. Current events and past ones are two views, so last
 * season's lists stay out of the way and are one click from where they
 * were. A row opens the person; a message can go to one or to many.
 */
export function RegistrationsManager({
  rows,
  events,
  initialEventId,
  draft,
}: {
  rows: RegistrationListRow[];
  events: RegistrationEvent[];
  /** Open on one event's list, e.g. from the events screen. */
  initialEventId: string | null;
  /** The message the composer opens with. */
  draft: { subject: string; body: string };
}) {
  const t = useTranslations("admin");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const dialog = useDialog();
  const eventOf = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const initialEvent = initialEventId ? (eventOf.get(initialEventId) ?? null) : null;

  const [scope, setScope] = useState<Scope>(initialEvent?.ended ? "past" : "current");
  const [eventId, setEventId] = useState(initialEvent?.id ?? "");
  const [openId, setOpenId] = useState("");
  const [recipients, setRecipients] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });
  const dayFormat = new Intl.DateTimeFormat(htmlLang(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Podgorica" });
  const day = (iso: string | null) => (iso ? dayFormat.format(new Date(iso)) : "—");

  const inScope = (event: RegistrationEvent | undefined) => Boolean(event) && (scope === "past") === event!.ended;
  // Current events soonest first; past ones latest first, the way one looks back.
  const scopeEvents = events
    .filter((event) => inScope(event))
    .sort((a, b) => ((a.starts_at ?? "") < (b.starts_at ?? "") ? -1 : 1) * (scope === "past" ? -1 : 1));
  const order = new Map(scopeEvents.map((event, index) => [event.id, index]));
  const shown = rows
    .filter((row) => inScope(eventOf.get(row.event_id)) && (!eventId || row.event_id === eventId))
    .sort((a, b) => (order.get(a.event_id) ?? 0) - (order.get(b.event_id) ?? 0) || (b.created_at ?? "").localeCompare(a.created_at ?? ""));

  const counts = { paid: 0, pending: 0, people: 0 };
  for (const row of shown) {
    const state = paymentState(row);
    if (state === "paid") counts.paid += 1;
    if (state === "pending") counts.pending += 1;
    if (state !== "cancelled") counts.people += 1 + row.guests.length;
  }

  const open = rows.find((row) => row.id === openId) ?? null;
  const canMessage = (row: RegistrationListRow) => Boolean(row.email) && row.status !== "cancelled";

  const changeScope = (next: Scope) => {
    setScope(next);
    setEventId("");
  };

  // One email per booking with its QR code; the console's language is the email's.
  const sendCodes = async (ids: string[], clear?: () => void) => {
    setBusy(true);
    const result = await sendEntryCodes({ ids, locale }).catch(() => null);
    setBusy(false);
    await dialog.alert(!result ? t("actionError") : result.notReady ? t("regEntryNotReady") : t("regEntrySent", { sent: result.sent, skipped: result.skipped }));
    clear?.();
    router.refresh();
  };

  const cancelMany = async (ids: string[], clear: () => void) => {
    if (!(await dialog.confirm(t("regCancelConfirm", { count: ids.length })))) return;
    setBusy(true);
    const result = await cancelRegistrations({ ids }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!result.ok) await dialog.alert(t("actionError"));
    clear();
    router.refresh();
  };

  const payChip = (state: PaymentState) =>
    state === "paid" ? <Chip tone="sea">{t("regPay.paid")}</Chip> : state === "pending" ? <Chip tone="ink">{t("regPay.pending")}</Chip> : <Chip>{t(`regPay.${state}`)}</Chip>;
  const amount = (row: RegistrationListRow) => (shownAmountCents(row) > 0 ? money(shownAmountCents(row)) : "—");
  const under = (row: RegistrationListRow) => [row.tier_label, row.guests.length > 0 ? t("regGuests", { count: row.guests.length }) : null].filter(Boolean).join(" · ");

  const columns: Column<RegistrationListRow>[] = [
    {
      key: "participant",
      header: t("regRunner"),
      cell: (row) => (
        <span className={`block max-w-[240px] ${row.status === "cancelled" ? "text-black/45 line-through" : ""}`}>
          <span className="block truncate font-semibold">{row.name}</span>
          {under(row) ? <span className="block truncate text-[13.5px] text-black/55">{under(row)}</span> : null}
        </span>
      ),
      sort: (row) => row.name,
    },
    {
      key: "event",
      header: t("regEvent"),
      cell: (row) => (
        <span className="block max-w-[240px]">
          <span className="block truncate">{eventOf.get(row.event_id)?.name ?? "—"}</span>
          <span className="block font-mono text-[13px] tabular-nums text-black/55">{day(eventOf.get(row.event_id)?.starts_at ?? null)}</span>
        </span>
      ),
      sort: (row) => eventOf.get(row.event_id)?.starts_at ?? null,
    },
    { key: "amount", header: t("regColAmount"), align: "right", cell: amount, sort: (row) => shownAmountCents(row) },
    {
      key: "payment",
      header: t("regColPayment"),
      cell: (row) => payChip(paymentState(row)),
      sort: (row) => PAYMENT_STATES.indexOf(paymentState(row)),
      filter: {
        options: PAYMENT_STATES.map((state) => ({ value: state, label: t(`regPay.${state}`) })),
        match: (row, value) => paymentState(row) === value,
      },
    },
    {
      key: "arrived",
      header: t("regColArrived"),
      cell: (row) => {
        const party = partyOf(row);
        const state = row.status === "cancelled" ? "none" : entryState(party);
        return state === "none" ? <span className="text-black/40">—</span> : <Chip tone={state === "all" ? "sea" : undefined}>{`${arrivedCount(party)}/${party.length}`}</Chip>;
      },
      sort: (row) => arrivedCount(partyOf(row)),
      filter: {
        options: (["all", "some", "none"] as const).map((state) => ({ value: state, label: t(`regArrived.${state}`) })),
        match: (row, value) => entryState(partyOf(row)) === value,
      },
    },
    { key: "registered", header: t("regColRegistered"), cell: (row) => <span className="font-mono tabular-nums text-black/70">{day(row.created_at)}</span>, sort: (row) => row.created_at },
  ];

  const segment = (value: Scope, label: string) => (
    <button
      type="button"
      aria-pressed={scope === value}
      onClick={() => changeScope(value)}
      className={`flex-1 rounded-lg px-3.5 py-2 text-[14px] font-semibold transition-colors sm:flex-none ${scope === value ? "bg-sea text-paper" : "bg-mist hover:bg-mist-2"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      {dialog.element}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("regScope")} className="flex w-full gap-1.5 sm:w-auto">
          {segment("current", t("scopeCurrent"))}
          {segment("past", t("scopePast"))}
        </div>
        <label className="min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">{t("regEvent")}</span>
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className={`${control} w-full min-w-0`}>
            <option value="">{t("regAllEvents", { count: scopeEvents.length })}</option>
            {scopeEvents.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name} · {day(event.starts_at)}
              </option>
            ))}
          </select>
        </label>
        {eventId ? (
          <a href={`/api/admin/registrations?event=${eventId}`} download className="text-[14px] font-semibold text-sea underline decoration-black/30 underline-offset-2 hover:text-sea-2">
            {t("regCsv")}
          </a>
        ) : null}
      </div>
      <p className="text-[14.5px] text-black/65">{t("regSummaryAll", { total: shown.length, people: counts.people, paid: counts.paid, pending: counts.pending })}</p>

      <DataTable
        key={`${scope}:${eventId}`}
        rows={shown}
        getId={(row) => row.id}
        columns={columns}
        onOpen={(row) => setOpenId(row.id)}
        searchText={(row) => `${row.name} ${row.email ?? ""} ${row.phone ?? ""} ${row.payment_reference ?? ""} ${row.guests.map((guest) => guest.name ?? "").join(" ")}`}
        emptyLabel={scope === "past" ? t("regEmptyPast") : t("regEmptyAll")}
        rowActions={(row) => (
          <button type="button" disabled={!canMessage(row)} onClick={() => setRecipients([row.id])} className={iconButton} aria-label={t("regMessage")} title={row.email ? t("regMessage") : t("regNoEmail")}>
            <MailIcon />
          </button>
        )}
        bulkActions={(ids, clear) => (
          <>
            <button type="button" disabled={busy} onClick={() => setRecipients(ids)} className={bulkButton}>{t("regMessage")}</button>
            <button type="button" disabled={busy} onClick={() => void sendCodes(ids, clear)} className={bulkButton}>{t("regEntrySendBulk")}</button>
            <button type="button" disabled={busy} onClick={() => void cancelMany(ids, clear)} className={bulkButton}>{t("regCancelBulk")}</button>
          </>
        )}
        card={(row) => (
          <>
            <span className={`block font-semibold ${row.status === "cancelled" ? "text-black/45 line-through" : ""}`}>{row.name}</span>
            {under(row) ? <span className="block text-[13.5px] text-black/55">{under(row)}</span> : null}
            <span className="mt-0.5 block text-[14px] text-black/70">
              {eventOf.get(row.event_id)?.name ?? "—"} · <span className="font-mono tabular-nums">{day(eventOf.get(row.event_id)?.starts_at ?? null)}</span>
            </span>
            <span className="mt-1.5 flex items-center gap-2">
              <span className="font-mono font-semibold tabular-nums">{amount(row)}</span>
              {payChip(paymentState(row))}
            </span>
          </>
        )}
      />

      <SidePanel open={Boolean(open)} title={open?.name ?? ""} onClose={() => setOpenId("")}>
        {open ? (
          <RegistrantDetail
            row={open}
            event={eventOf.get(open.event_id) ?? null}
            day={day}
            money={money}
            chip={payChip(paymentState(open))}
            canMessage={canMessage(open)}
            busy={busy}
            onSendCode={() => void sendCodes([open.id])}
            onMessage={() => {
              setOpenId("");
              setRecipients([open.id]);
            }}
            onChanged={() => router.refresh()}
            onClosed={() => setOpenId("")}
          />
        ) : null}
      </SidePanel>

      <SidePanel open={recipients !== null} title={t("regMessageTitle", { count: recipients?.length ?? 0 })} onClose={() => setRecipients(null)}>
        {recipients ? (
          <MessageForm
            ids={recipients}
            reachable={recipients.filter((id) => rows.some((row) => row.id === id && canMessage(row))).length}
            draft={draft}
            onDone={() => router.refresh()}
            onClose={() => setRecipients(null)}
          />
        ) : null}
      </SidePanel>
    </div>
  );
}

/** One person's registration: everything the list leaves out, and what can be done about it. */
function RegistrantDetail({
  row,
  event,
  day,
  money,
  chip,
  canMessage,
  busy,
  onSendCode,
  onMessage,
  onChanged,
  onClosed,
}: {
  row: RegistrationListRow;
  event: RegistrationEvent | null;
  day: (iso: string | null) => string;
  money: (cents: number) => string;
  chip: React.ReactNode;
  canMessage: boolean;
  /** A send is under way in the list behind the panel. */
  busy: boolean;
  onSendCode: () => void;
  onMessage: () => void;
  onChanged: () => void;
  onClosed: () => void;
}) {
  const t = useTranslations("admin");
  const dialog = useDialog();
  const [bib, setBib] = useState(row.bib_number ?? "");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");
  const race = event?.kind === "race";
  const locale = useLocale() as Locale;
  const clock = new Intl.DateTimeFormat(htmlLang(locale), { hour: "2-digit", minute: "2-digit", timeZone: EVENT_TIME_ZONE });
  const party = partyOf(row);
  const waiting = party.filter((person) => !person.checkedInAt);

  // The door without a phone to scan with: the same check-in, from the list.
  const mark = async (ids: string[], present: boolean) => {
    setState("busy");
    const result = await setCheckedIn({ ids, present }).catch(() => ({ ok: false, notReady: false }));
    setState(result.ok ? "idle" : "error");
    if (result.ok) onChanged();
    else if (result.notReady) await dialog.alert(t("regEntryNotReady"));
  };

  const saveBib = async () => {
    setState("busy");
    const result = await setBibNumber({ registrationId: row.id, bib: bib.trim() }).catch(() => ({ ok: false }));
    setState(result.ok ? "saved" : "error");
    if (result.ok) onChanged();
  };
  const cancel = async () => {
    if (!(await dialog.confirm(t("regCancelConfirm", { count: 1 })))) return;
    setState("busy");
    const result = await cancelRegistration({ registrationId: row.id }).catch(() => ({ ok: false }));
    setState(result.ok ? "idle" : "error");
    if (result.ok) {
      onChanged();
      onClosed();
    }
  };

  const facts: [string, React.ReactNode][] = [
    [t("regEvent"), event ? `${event.name} · ${day(event.starts_at)}` : "—"],
    [t("regDetailEmail"), row.email ? <a href={`mailto:${row.email}`} className="text-sea underline underline-offset-2">{row.email}</a> : "—"],
    [t("regDetailPhone"), row.phone ? <a href={`tel:${row.phone}`} className="text-sea underline underline-offset-2">{row.phone}</a> : "—"],
    ...(row.tier_label ? ([[t("regDetailChoice"), row.tier_label]] as [string, React.ReactNode][]) : []),
    [t("regColAmount"), <span key="a" className="font-mono font-semibold tabular-nums">{row.amount_due_cents > 0 ? money(row.amount_due_cents) : "—"}</span>],
    [t("regColPayment"), <span key="p" className="inline-flex items-center gap-2">{chip}{row.status === "confirmed" && row.amount_paid_cents > 0 ? <span className="font-mono tabular-nums">{money(row.amount_paid_cents)}</span> : null}</span>],
    [t("table.reference"), <span key="r" className="font-mono tabular-nums">{row.payment_reference ?? "—"}</span>],
    [t("regColRegistered"), day(row.created_at)],
    ...(row.reminded_at ? ([[t("regDetailLastMessage"), day(row.reminded_at)]] as [string, React.ReactNode][]) : []),
    ...(row.distance ? ([[t("regDistance"), row.distance]] as [string, React.ReactNode][]) : []),
    ...(row.shirt_size ? ([[t("regSize"), row.shirt_size]] as [string, React.ReactNode][]) : []),
    ...(row.waiver_signed_at ? ([[t("regWaiver"), day(row.waiver_signed_at)]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <div className="space-y-5">
      {dialog.element}
      <dl className="rounded-lg bg-mist px-4 py-1">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b-[0.5px] border-line py-2.5 text-[15px] last:border-b-0">
            <dt className="text-black/60">{label}</dt>
            <dd className="min-w-0 break-words text-right">{value}</dd>
          </div>
        ))}
      </dl>

      {row.status !== "cancelled" ? (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[14px] font-semibold">{t("regEntryHeading", { arrived: arrivedCount(party), count: party.length })}</p>
            {row.entry_code ? (
              <a href={`/${locale}${entryPath(row.entry_code)}`} target="_blank" rel="noopener" className="text-[14px] font-semibold text-sea underline underline-offset-2 hover:text-sea-2">
                {t("regEntryOpen")} ↗
              </a>
            ) : null}
          </div>
          <ul className="mt-1.5 rounded-lg bg-mist px-4 py-1 text-[15px]">
            {party.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-3 border-b-[0.5px] border-line py-2 last:border-b-0">
                <span className="min-w-0">
                  <span className={`block ${person.name ? "" : "text-black/50"}`}>{person.name ?? t("regSeatUnnamed")}</span>
                  {person.tierLabel ? <span className="block text-[14px] text-black/55">{person.tierLabel}</span> : null}
                </span>
                {person.checkedInAt ? (
                  <span className="flex shrink-0 items-center gap-3 text-[14px]">
                    <span className="font-semibold text-sea">✓ {clock.format(new Date(person.checkedInAt))}</span>
                    <button type="button" disabled={state === "busy"} onClick={() => void mark([person.id], false)} className="font-semibold text-black/60 underline underline-offset-2 hover:text-red-dark disabled:opacity-40">
                      {t("regCheckInUndo")}
                    </button>
                  </span>
                ) : (
                  <button type="button" disabled={state === "busy"} onClick={() => void mark([person.id], true)} className="shrink-0 rounded-lg bg-paper px-3.5 py-1.5 text-[14px] font-bold transition-colors hover:bg-mist-2 disabled:opacity-40">
                    {t("regCheckIn")}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            {waiting.length > 1 ? (
              <button type="button" disabled={state === "busy"} onClick={() => void mark(waiting.map((person) => person.id), true)} className="rounded-lg bg-ink px-4 py-2 text-[14.5px] font-bold text-paper disabled:opacity-40">
                {t("regCheckInAll", { count: waiting.length })}
              </button>
            ) : null}
            <button type="button" disabled={busy || !canMessage} onClick={onSendCode} className="rounded-lg bg-mist px-4 py-2 text-[14.5px] font-semibold transition-colors hover:bg-mist-2 disabled:opacity-40">
              {row.entry_sent_at ? t("regEntrySendAgain") : t("regEntrySend")}
            </button>
            {row.entry_sent_at ? <span className="text-[14px] text-black/55">{t("regEntrySentOn", { date: day(row.entry_sent_at) })}</span> : null}
          </div>
        </div>
      ) : null}

      {race ? (
        <div>
          <label htmlFor="regBib" className="text-[14px] font-semibold">{t("bib")}</label>
          <div className="mt-1 flex gap-2">
            <input id="regBib" value={bib} maxLength={10} onChange={(e) => { setBib(e.target.value); setState("idle"); }} className={`${field} mt-0 max-w-[10rem] font-mono tabular-nums`} />
            <button type="button" disabled={state === "busy" || bib === (row.bib_number ?? "")} onClick={() => void saveBib()} className="rounded-lg bg-ink px-4 text-[14.5px] font-bold text-paper disabled:opacity-40">
              {state === "saved" ? "✓" : t("bibSave")}
            </button>
          </div>
        </div>
      ) : null}

      {paymentState(row) === "pending" ? (
        <p className="text-[14.5px] leading-relaxed text-black/65">
          {t("regRecordPaymentLead")}{" "}
          <Link href="/admin/novac/priliv" className="font-semibold text-sea underline underline-offset-2 hover:text-sea-2">{t("regRecordPayment")} →</Link>
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t-[0.5px] border-line pt-4">
        <button type="button" disabled={!canMessage} onClick={onMessage} className="inline-flex h-12 items-center gap-2 rounded-lg bg-red px-5 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-40">
          <MailIcon />
          {t("regMessage")}
        </button>
        {row.status !== "cancelled" ? (
          <button type="button" disabled={state === "busy"} onClick={() => void cancel()} className="inline-flex h-12 items-center rounded-lg bg-mist px-5 text-[15.5px] font-semibold text-red-dark transition-colors hover:bg-mist-2 disabled:opacity-40">
            {t("regCancelOne")}
          </button>
        ) : null}
      </div>
      {state === "error" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("actionError")}</p> : null}
    </div>
  );
}

/** The message, ready to change: one email to each person, their own details filled in. */
function MessageForm({ ids, reachable, draft, onDone, onClose }: { ids: string[]; reachable: number; draft: { subject: string; body: string }; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("admin");
  const locale = useLocale() as Locale;
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [result, setResult] = useState<{ sent: number; skipped: number } | null>(null);
  const tooMany = ids.length > MESSAGE_RECIPIENTS_MAX;

  const send = async () => {
    setState("busy");
    const outcome = await messageRegistrants({ ids, subject, body, locale }).catch(() => null);
    if (!outcome || !outcome.ok) {
      setState("failed");
      return;
    }
    setState("idle");
    setResult({ sent: outcome.sent, skipped: outcome.skipped });
    onDone();
  };

  if (result) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg bg-mist px-4 py-3 text-[15.5px]">
          <span className="font-bold">{t("regMessageDone", { sent: result.sent })}</span>
          {result.skipped > 0 ? <span className="block text-[14.5px] text-black/65">{t("regMessageSkipped", { skipped: result.skipped })}</span> : null}
        </p>
        <button type="button" onClick={onClose} className="inline-flex h-12 items-center rounded-lg bg-ink px-5 text-[15.5px] font-bold text-paper">{t("panelClose")}</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[14.5px] leading-relaxed text-black/65">
        {t("regMessageWho", { count: reachable })}
        {reachable < ids.length ? ` ${t("regMessageLeftOut", { count: ids.length - reachable })}` : ""}
      </p>
      <div>
        <label htmlFor="regMsgSubject" className="text-[14px] font-semibold">{t("regMessageSubject")}</label>
        <input id="regMsgSubject" type="text" value={subject} maxLength={MESSAGE_SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="regMsgBody" className="text-[14px] font-semibold">{t("regMessageBody")}</label>
        <textarea id="regMsgBody" rows={12} value={body} maxLength={MESSAGE_BODY_MAX} onChange={(e) => setBody(e.target.value)} aria-describedby="regMsgHint" className={`${field} leading-relaxed`} />
        <p id="regMsgHint" className="mt-1 text-[14px] leading-relaxed text-black/60">{t("regMessageHint")}</p>
      </div>
      {tooMany ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("regMessageTooMany", { max: MESSAGE_RECIPIENTS_MAX })}</p> : null}
      {state === "failed" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("regMessageFailed")}</p> : null}
      <button
        type="button"
        disabled={state === "busy" || reachable === 0 || tooMany || !subject.trim() || !body.trim()}
        onClick={() => void send()}
        className="inline-flex h-12 items-center gap-2 rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-40"
      >
        <MailIcon />
        {state === "busy" ? t("regMessageSending") : t("regMessageSend", { count: reachable })}
      </button>
    </div>
  );
}
