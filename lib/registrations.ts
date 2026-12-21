/**
 * Registrations as the console lists them: what is owed and whether it has
 * come, and the message staff send to those who registered. Plain data and
 * pure helpers, shared by the page, the list and the server action.
 */
import type { Locale } from "@/i18n/routing";

export type RegistrationStatus = "pending" | "confirmed" | "cancelled";

/** Where a registration stands on its contribution. "none" is a place taken with nothing pledged. */
export type PaymentState = "paid" | "pending" | "none" | "cancelled";
export const PAYMENT_STATES = ["pending", "paid", "none", "cancelled"] as const;

export function paymentState(row: { status: RegistrationStatus; amount_due_cents: number; amount_paid_cents?: number | null }): PaymentState {
  if (row.status === "cancelled") return "cancelled";
  if (row.status === "confirmed") return (row.amount_paid_cents ?? 0) > 0 || row.amount_due_cents > 0 ? "paid" : "none";
  return row.amount_due_cents > 0 ? "pending" : "none";
}

/** What the money column shows: what came in once it has, else what was pledged. */
export function shownAmountCents(row: { status: RegistrationStatus; amount_due_cents: number; amount_paid_cents?: number | null }): number {
  return row.status === "confirmed" && (row.amount_paid_cents ?? 0) > 0 ? (row.amount_paid_cents ?? 0) : row.amount_due_cents;
}

/** {photos} is the address of the event's page, opened on its Photos tab. */
export const MESSAGE_FIELDS = ["name", "event", "amount", "reference", "photos"] as const;
export type MessageValues = Record<(typeof MESSAGE_FIELDS)[number], string>;

/**
 * Puts each person's own details where the message names them, e.g.
 * {name} or {amount}: every field in `values`. Anything else in braces is
 * left as written.
 */
export function fillMessage(template: string, values: Record<string, string>): string {
  return template.replace(/\{([a-z]+)\}/g, (whole, key: string) => (Object.hasOwn(values, key) ? values[key] : whole));
}

/** A message staff can start from: what the composer offers under "Template". */
export interface MessageDraft {
  subject: string;
  body: string;
}

export const MESSAGE_SUBJECT_MAX = 150;
export const MESSAGE_BODY_MAX = 4000;
export const MESSAGE_RECIPIENTS_MAX = 100;

interface ReminderTemplate {
  subject: string;
  /** Opening lines, before how to pay. */
  open: string;
  /** With a bank account: {beneficiary} and {iban} are filled in before staff see it. */
  pay: string;
  /** While the account is being opened. */
  payLater: string;
  close: string;
}

const REMINDERS: Record<Locale, ReminderTemplate> = {
  en: {
    subject: "Your contribution for {event}",
    open: "Hi {name},\n\nThank you for registering for {event}. This is a friendly reminder about your contribution of {amount}.",
    pay: "You can send it by bank transfer to {beneficiary}, IBAN {iban}, with the reference {reference}.",
    payLater: "Our bank account is being opened. As soon as it is, we will send you the transfer details. Your reference is {reference}.",
    close: "Thank you,\nSantamore",
  },
  me: {
    subject: "Vaš prilog za {event}",
    open: "Zdravo {name},\n\nHvala vam na prijavi za {event}. Ovo je prijateljski podsjetnik na vaš prilog od {amount}.",
    pay: "Možete ga uplatiti prenosom na račun {beneficiary}, IBAN {iban}, sa pozivom na broj {reference}.",
    payLater: "Naš bankovni račun se otvara. Čim bude otvoren, poslaćemo vam podatke za uplatu. Vaš poziv na broj je {reference}.",
    close: "Hvala,\nSantamore",
  },
  ru: {
    subject: "Ваш взнос за {event}",
    open: "Здравствуйте, {name}!\n\nСпасибо за регистрацию на {event}. Это дружеское напоминание о вашем взносе {amount}.",
    pay: "Его можно перевести на счёт {beneficiary}, IBAN {iban}, с номером платежа {reference}.",
    payLater: "Наш банковский счёт открывается. Как только он откроется, мы пришлём вам реквизиты. Ваш номер платежа: {reference}.",
    close: "Спасибо,\nSantamore",
  },
};

/**
 * The message the composer opens with, for staff to change before sending.
 * The bank details are written in here; the person's own details stay as
 * {fields} and are filled in for each recipient when it is sent.
 */
export function reminderDraft(locale: Locale, bank: { name: string; iban: string } | null): MessageDraft {
  const t = REMINDERS[locale];
  const how = bank ? t.pay.replace("{beneficiary}", bank.name).replace("{iban}", bank.iban) : t.payLater;
  return { subject: t.subject, body: [t.open, how, t.close].join("\n\n") };
}

const PHOTOS: Record<Locale, MessageDraft> = {
  en: {
    subject: "Photos from {event}",
    body: "Hi {name},\n\nThank you for being with us at {event}. We have added new photos from the event, and you can see them all here:\n\n{photos}\n\nIf you would like a photo of you taken down, reply to this email and we will remove it.\n\nThank you,\nSantamore",
  },
  me: {
    subject: "Fotografije sa događaja {event}",
    body: "Zdravo {name},\n\nHvala vam što ste bili sa nama na događaju {event}. Dodali smo nove fotografije, a sve možete pogledati ovdje:\n\n{photos}\n\nAko želite da neku vašu fotografiju uklonimo, odgovorite na ovu poruku i uklonićemo je.\n\nHvala,\nSantamore",
  },
  ru: {
    subject: "Фотографии с {event}",
    body: "Здравствуйте, {name}!\n\nСпасибо, что были с нами на {event}. Мы добавили новые фотографии — все они здесь:\n\n{photos}\n\nЕсли вы хотите, чтобы мы убрали фотографию с вами, ответьте на это письмо, и мы её удалим.\n\nСпасибо,\nSantamore",
  },
};

/** For when the event's photos are up, or more have been added: {photos} opens the event on its Photos tab. */
export function photosDraft(locale: Locale): MessageDraft {
  return PHOTOS[locale];
}

/** Where {photos} leads: the event's own page, opened on the Photos tab. */
export function eventPhotosUrl(origin: string, locale: Locale, slug: string): string {
  return `${origin}/${locale}/dogadjaji/${slug}#photos`;
}
