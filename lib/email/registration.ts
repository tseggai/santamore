import "server-only";

import { getTranslations } from "next-intl/server";

import { bankLines } from "@/lib/email/donation";
import { entryBlock, entryLinks, entryShare } from "@/lib/email/entry";
import { formatCents, type Cents } from "@/lib/money";
import { isPledgeMode } from "@/lib/org";
import type { Locale } from "@/i18n/routing";
import type { EmailMessage } from "@/lib/email/send";

export interface RegistrationEmailInput {
  locale: Locale;
  name: string;
  email: string;
  eventName: string;
  distance: string | null;
  tierLabel: string | null;
  reference: string;
  amountDueCents: Cents;
  /** A gathering: the code to show at the door, and how many people it admits. */
  entry?: { code: string; people: number } | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Registration confirmation. Entry is by voluntary contribution: when the
 * participant pledged one, the transfer details follow; when they pledged
 * nothing, the place is simply confirmed. The copy says where the money
 * goes, keeping the 100%-to-the-cause promise clean. A gathering's email
 * also carries the entry code, as a QR picture, to be scanned at the door.
 */
export async function buildRegistrationEmail(
  input: RegistrationEmailInput,
): Promise<EmailMessage> {
  const t = await getTranslations({ locale: input.locale, namespace: "email.registration" });
  const bank = bankLines();
  const amount = formatCents(input.amountDueCents, input.locale);

  const pledged = input.amountDueCents > 0;
  // No bank account yet: the pledge is recorded and the transfer details follow once it opens.
  const awaitingAccount = isPledgeMode();
  const rows: Array<[string, string]> = [
    [t("event"), input.eventName],
    ...(input.distance ? [[t("distance"), input.distance] as [string, string]] : []),
    ...(pledged
      ? ([
          ...(awaitingAccount ? [] : ([[t("beneficiary"), bank.name], [t("iban"), bank.iban]] as Array<[string, string]>)),
          [t("amount"), amount],
          [t("reference"), input.reference],
        ] as Array<[string, string]>)
      : []),
  ];
  const intro = pledged ? t(awaitingAccount ? "introPledge" : "intro", { event: input.eventName }) : t("introFree", { event: input.eventName });
  const entry = input.entry
    ? entryBlock(
        { title: t("entryTitle"), body: t("entryBody", { count: input.entry.people }), link: t("entryLink") },
        entryLinks(input.entry.code, input.locale),
        input.entry.people > 1 ? await entryShare(input.locale, input.eventName, input.entry.code) : null,
      )
    : null;

  const text = [
    t("greeting", { name: input.name }),
    "",
    intro,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    ...(pledged ? [t(awaitingAccount ? "whatNextPledge" : "whatNext")] : []),
    ...(entry ? ["", ...entry.text, ""] : []),
    t("opsNote"),
  ].join("\n");

  const html = `<div style="margin:0 auto;max-width:560px;padding:28px 20px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#36434b;">
  <p style="color:#f35353;font-weight:bold;letter-spacing:0.08em;">SANTAMORE</p>
  <h1 style="font-size:22px;line-height:1.25;">${escapeHtml(t("subject", { event: input.eventName }))}</h1>
  <p>${escapeHtml(t("greeting", { name: input.name }))}</p>
  <p>${escapeHtml(intro)}</p>
  <div style="background:#f1f5f6;border:1.5px dashed #0e3a46;border-radius:14px;padding:16px 18px;margin:18px 0;">
    ${rows
      .map(
        ([label, value]) =>
          `<p style="margin:6px 0;"><span style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#15505f;">${escapeHtml(label)}</span><br><span style="font-family:'DM Mono',Menlo,Consolas,monospace;font-size:15px;">${escapeHtml(value)}</span></p>`,
      )
      .join("\n    ")}
  </div>
  ${pledged ? `<p>${escapeHtml(t(awaitingAccount ? "whatNextPledge" : "whatNext"))}</p>` : ""}
  ${entry ? entry.html : ""}
  <p style="color:rgba(54,67,75,0.75);font-size:13px;">${escapeHtml(t("opsNote"))}</p>
</div>`;

  return {
    to: input.email,
    subject: t("subject", { event: input.eventName }),
    html,
    text,
  };
}
