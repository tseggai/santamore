import "server-only";

import { getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/routing";
import type { EmailMessage } from "@/lib/email/send";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/**
 * "The photos from the event are here": the one album link, sent to
 * everyone who came once the event is over. It says what the page is for
 * (find yours, frame it, share it) and how to have a photo taken down.
 */
export async function buildAlbumEmail(input: {
  locale: Locale;
  name: string;
  email: string;
  eventName: string;
  url: string;
  photos: number;
  /** The person's own photographs, when a volunteer named them: each one's page and a small picture of it. */
  own?: { page: string; thumb: string }[];
  /** How many are theirs in all; the letter shows the first few. */
  ownTotal?: number;
}): Promise<EmailMessage> {
  const t = await getTranslations({ locale: input.locale, namespace: "email.album" });
  const greeting = input.name ? t("greeting", { name: input.name }) : t("greetingPlain");
  const lines = [t("intro", { event: input.eventName, count: input.photos }), t("how"), t("remove")];
  const own = input.own ?? [];
  const ownTitle = own.length > 0 ? t("yours", { count: input.ownTotal ?? own.length }) : "";
  const text = [greeting, "", lines[0], "", ...(own.length > 0 ? [ownTitle, ...own.map((photo) => photo.page), ""] : []), `${t("link")}: ${input.url}`, "", lines[1], lines[2]].join("\n");
  const ownHtml =
    own.length > 0
      ? `<p style="font-weight:bold;margin:20px 0 8px;">${escapeHtml(ownTitle)}</p>
  <p style="margin:0 0 6px;">${own
    .map((photo) => `<a href="${photo.page}" style="display:inline-block;margin:0 6px 6px 0;"><img src="${photo.thumb}" width="150" height="200" alt="${escapeHtml(ownTitle)}" style="display:block;width:150px;height:200px;object-fit:cover;border-radius:8px;background:#f1f5f6;"></a>`)
    .join("")}</p>`
      : "";
  const html = `<div style="margin:0 auto;max-width:560px;padding:28px 20px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#36434b;">
  <p style="color:#f35353;font-weight:bold;letter-spacing:0.08em;">SANTAMORE</p>
  <h1 style="font-size:22px;line-height:1.25;">${escapeHtml(t("subject", { event: input.eventName }))}</h1>
  <p>${escapeHtml(greeting)}</p>
  <p>${escapeHtml(lines[0])}</p>
  ${ownHtml}
  <p style="margin:22px 0;"><a href="${input.url}" style="display:inline-block;background:#f35353;color:#ffffff;font-weight:bold;text-decoration:none;border-radius:8px;padding:14px 26px;">${escapeHtml(t("link"))}</a></p>
  <p>${escapeHtml(lines[1])}</p>
  <p style="color:rgba(54,67,75,0.75);font-size:13px;">${escapeHtml(lines[2])}</p>
</div>`;
  return { to: input.email, subject: t("subject", { event: input.eventName }), html, text };
}
