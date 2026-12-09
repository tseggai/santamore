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

/** The block that carries the code inside an email: heading, what it is for, the QR picture and its link. */
export function entryBlock(strings: { title: string; body: string; link: string }, links: { page: string; qr: string }): { html: string; text: string[] } {
  return {
    html: `<div style="background:#f1f5f6;border-radius:8px;padding:18px;margin:18px 0;text-align:center;">
    <p style="margin:0 0 4px;font-weight:bold;font-size:16px;">${escapeHtml(strings.title)}</p>
    <p style="margin:0 0 12px;font-size:14px;">${escapeHtml(strings.body)}</p>
    <a href="${links.page}"><img src="${links.qr}" width="220" height="220" alt="${escapeHtml(strings.title)}" style="display:inline-block;width:220px;height:220px;border-radius:8px;background:#ffffff;"></a>
    <p style="margin:12px 0 0;font-size:14px;"><a href="${links.page}" style="color:#0e3a46;font-weight:bold;">${escapeHtml(strings.link)}</a></p>
  </div>`,
    text: [strings.title, strings.body, `${strings.link}: ${links.page}`],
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
  const block = entryBlock({ title: t("title"), body: t("body", { count: input.people }), link: t("link") }, links);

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
