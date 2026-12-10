import "server-only";

import { getTranslations } from "next-intl/server";

import { entryPath } from "@/lib/entry";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { siteOrigin } from "@/lib/site";
import { htmlLang, type Locale } from "@/i18n/routing";
import type { EmailMessage } from "@/lib/email/send";

export interface EntryEmailInput {
  locale: Locale;
  name: string;
  email: string;
  eventName: string;
  startsAt: string | null;
  venue: string | null;
  code: string;
  /** How many people the code admits: the person and their guests. */
  people: number;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** Where a code's page and its QR picture live. The picture is hosted: mail clients show little else. */
export function entryLinks(code: string, locale: Locale): { page: string; qr: string } {
  const origin = siteOrigin();
  return { page: `${origin}/${locale}${entryPath(code)}`, qr: `${origin}/api/ulaz/${code}/qr` };
}

export interface EntryShare {
  /** "Coming with guests? Send them this code:" */
  lead: string;
  /** Opens WhatsApp with the message written. */
  whatsapp: { label: string; href: string };
  /** Opens a new email with the message written. */
  email: { label: string; href: string };
  /** The pass itself, whose Share button reaches every other app on the phone. */
  more: { label: string; href: string };
}

/**
 * The ways to pass a booking's code on to the people it admits, as links an
 * email can carry: WhatsApp and a new email open with the message already
 * written, and "more ways" opens the pass, whose Share button reaches Viber,
 * Messages and the rest. Only web and mailto links: mail clients drop others.
 */
export async function entryShare(locale: Locale, eventName: string, code: string): Promise<EntryShare> {
  const t = await getTranslations({ locale, namespace: "email.entry" });
  const origin = siteOrigin();
  // Without a language in it: the page opens in the language of whoever receives it.
  const pass = `${origin}${entryPath(code)}`;
  const message = `${t("shareMessage", { event: eventName })} ${pass}`;
  return {
    lead: t("shareLead"),
    whatsapp: { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(message)}` },
    email: { label: t("shareEmail"), href: `mailto:?subject=${encodeURIComponent(t("shareSubject", { event: eventName }))}&body=${encodeURIComponent(message)}` },
    more: { label: t("shareMore"), href: `${origin}/${locale}${entryPath(code)}` },
  };
}

/** The block that carries the code inside an email: heading, what it is for, the QR picture, its link, and the ways to send it on. */
export function entryBlock(strings: { title: string; body: string; link: string }, links: { page: string; qr: string }, share: EntryShare | null = null): { html: string; text: string[] } {
  const pill = (item: { label: string; href: string }) =>
    `<a href="${escapeHtml(item.href)}" style="display:inline-block;margin:0 3px 6px;background:#ffffff;color:#0e3a46;font-weight:bold;font-size:14px;text-decoration:none;border-radius:8px;padding:9px 16px;">${escapeHtml(item.label)}</a>`;
  const shareHtml = share
    ? `
    <p style="margin:16px 0 8px;padding-top:14px;border-top:1px solid #d9e2e5;font-size:14px;">${escapeHtml(share.lead)}</p>
    <p style="margin:0;">${pill(share.whatsapp)}${pill(share.email)}${pill(share.more)}</p>`
    : "";
  return {
    html: `<div style="background:#f1f5f6;border-radius:8px;padding:18px;margin:18px 0;text-align:center;">
    <p style="margin:0 0 4px;font-weight:bold;font-size:16px;">${escapeHtml(strings.title)}</p>
    <p style="margin:0 0 12px;font-size:14px;">${escapeHtml(strings.body)}</p>
    <a href="${links.page}"><img src="${links.qr}" width="220" height="220" alt="${escapeHtml(strings.title)}" style="display:inline-block;width:220px;height:220px;border-radius:8px;background:#ffffff;"></a>
    <p style="margin:12px 0 0;font-size:14px;"><a href="${links.page}" style="color:#0e3a46;font-weight:bold;">${escapeHtml(strings.link)}</a></p>${shareHtml}
  </div>`,
    text: [strings.title, strings.body, `${strings.link}: ${links.page}`, ...(share ? [`${share.lead} ${share.more.href}`] : [])],
  };
}

/**
 * The entry code on its own: sent by staff from the console, to people who
 * registered before codes existed or who have lost theirs.
 */
export async function buildEntryEmail(input: EntryEmailInput): Promise<EmailMessage> {
  const t = await getTranslations({ locale: input.locale, namespace: "email.entry" });
  const links = entryLinks(input.code, input.locale);
  const when = input.startsAt
    ? new Intl.DateTimeFormat(htmlLang(input.locale), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: EVENT_TIME_ZONE }).format(new Date(input.startsAt))
    : null;
  const facts = [when, input.venue].filter(Boolean).join(" · ");
  // A code that admits more than one person is worth passing on: the guests may arrive on their own.
  const share = input.people > 1 ? await entryShare(input.locale, input.eventName, input.code) : null;
  const block = entryBlock({ title: t("title"), body: t("body", { count: input.people }), link: t("link") }, links, share);

  const text = [t("greeting", { name: input.name }), "", t("intro", { event: input.eventName }), ...(facts ? [facts] : []), "", ...block.text, "", t("keep")].join("\n");
  const html = `<div style="margin:0 auto;max-width:560px;padding:28px 20px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#36434b;">
  <p style="color:#f35353;font-weight:bold;letter-spacing:0.08em;">SANTAMORE</p>
  <h1 style="font-size:22px;line-height:1.25;">${escapeHtml(t("subject", { event: input.eventName }))}</h1>
  <p>${escapeHtml(t("greeting", { name: input.name }))}</p>
  <p>${escapeHtml(t("intro", { event: input.eventName }))}${facts ? `<br><strong>${escapeHtml(facts)}</strong>` : ""}</p>
  ${block.html}
  <p style="color:rgba(54,67,75,0.75);font-size:13px;">${escapeHtml(t("keep"))}</p>
</div>`;
  return { to: input.email, subject: t("subject", { event: input.eventName }), html, text };
}
