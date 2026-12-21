/**
 * The message staff send to people whose pledge is still open: an ask to
 * make the gift they promised, or more. Plain data and pure helpers,
 * shared by the money-in page and its server action.
 */
import type { Locale } from "@/i18n/routing";
import type { MessageDraft } from "@/lib/registrations";

/** {page} is the page or cause the pledge was made to; {link} is where the person goes to give. */
export const PLEDGE_MESSAGE_FIELDS = ["name", "amount", "page", "reference", "link"] as const;

interface PledgeTemplate {
  subject: string;
  open: string;
  /** Where to give: {link}. */
  give: string;
  /** With a bank account: {beneficiary} and {iban} are filled in before staff see it. */
  transfer: string;
  /** While the account is being opened. */
  reference: string;
  close: string;
}

const ASKS: Record<Locale, PledgeTemplate> = {
  en: {
    subject: "Your pledge to {page}",
    open: "Hi {name},\n\nThank you for your pledge of {amount} to {page}. We are now ready to receive it. You are welcome to give that amount, or more if you wish.",
    give: "You can complete it here:\n\n{link}",
    transfer: "You can also send it by bank transfer to {beneficiary}, IBAN {iban}, with the reference {reference}.",
    reference: "Your reference is {reference}.",
    close: "Thank you,\nSantamore",
  },
  me: {
    subject: "Vaš obećani prilog za {page}",
    open: "Zdravo {name},\n\nHvala vam što ste obećali prilog od {amount} za {page}. Sada smo spremni da ga primimo. Možete uplatiti taj iznos, ili više ako želite.",
    give: "Uplatu možete izvršiti ovdje:\n\n{link}",
    transfer: "Možete ga uplatiti i prenosom na račun {beneficiary}, IBAN {iban}, sa pozivom na broj {reference}.",
    reference: "Vaš poziv na broj je {reference}.",
    close: "Hvala,\nSantamore",
  },
  ru: {
    subject: "Ваш обещанный взнос для {page}",
    open: "Здравствуйте, {name}!\n\nСпасибо, что пообещали взнос {amount} для {page}. Теперь мы готовы его принять. Вы можете внести эту сумму или больше, если захотите.",
    give: "Сделать это можно здесь:\n\n{link}",
    transfer: "Также его можно перевести на счёт {beneficiary}, IBAN {iban}, с номером платежа {reference}.",
    reference: "Ваш номер платежа: {reference}.",
    close: "Спасибо,\nSantamore",
  },
};

/**
 * The message the composer opens with, for staff to change before sending.
 * The bank details are written in here; the person's own details stay as
 * {fields} and are filled in for each recipient when it is sent.
 */
export function pledgeDraft(locale: Locale, bank: { name: string; iban: string } | null): MessageDraft {
  const t = ASKS[locale];
  const how = bank ? t.transfer.replace("{beneficiary}", bank.name).replace("{iban}", bank.iban) : t.reference;
  return { subject: t.subject, body: [t.open, t.give, how, t.close].join("\n\n") };
}

/**
 * Where {link} leads. There is no payment page yet, so for now it is the
 * page the pledge was made on: the fundraiser's own page, or the cause.
 * When the payment page exists, this is the one place to point at it.
 */
export function pledgePaymentUrl(origin: string, locale: Locale, target: { fundraiserSlug: string | null; campaignSlug: string | null }): string {
  if (target.fundraiserSlug) return `${origin}/${locale}/f/${target.fundraiserSlug}`;
  if (target.campaignSlug) return `${origin}/${locale}/kampanje/${target.campaignSlug}`;
  return `${origin}/${locale}`;
}
