"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { messagePledgers } from "@/app/[locale]/admin/(protected)/novac/priliv/actions";
import { MessageComposer } from "@/components/admin/MessageComposer";
import { SidePanel } from "@/components/console/SidePanel";
import { MailIcon } from "@/components/Icons";
import { formatCents } from "@/lib/money";
import type { MessageDraft } from "@/lib/registrations";
import type { Locale } from "@/i18n/routing";

export interface PledgeRecipient {
  id: string;
  name: string | null;
  email: string | null;
  amountCents: number;
  /** The fundraiser's page or the cause the pledge was made to. */
  page: string;
}

/**
 * Write to people whose pledge is still open: an ask to make the gift they
 * promised, or more. The panel lists every open pledge, all ticked; staff
 * untick whoever should not get it, change the message, and send. One
 * email per pledge. A pledge without an address cannot be ticked.
 */
export function PledgeMessenger({ pledges, draft }: { pledges: PledgeRecipient[]; draft: MessageDraft }) {
  const t = useTranslations("admin");
  const locale = useLocale() as Locale;
  const reachableIds = pledges.filter((pledge) => pledge.email).map((pledge) => pledge.id);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(reachableIds);
  if (pledges.length === 0) return null;
  const chosen = picked.filter((id) => reachableIds.includes(id));

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPicked(reachableIds);
          setOpen(true);
        }}
        className="inline-flex h-11 items-center gap-2 rounded-lg bg-ink px-4 text-[14.5px] font-bold text-paper transition-opacity hover:opacity-90"
      >
        <MailIcon />
        {t("pledgeMessageOpen")}
      </button>
      <SidePanel open={open} title={t("regMessageTitle", { count: chosen.length })} onClose={() => setOpen(false)}>
        <MessageComposer
          total={chosen.length}
          reachable={chosen.length}
          who={t("regMessageWho", { count: chosen.length })}
          templates={[{ key: "ask", label: "", ...draft }]}
          hint={t("pledgeMessageHint")}
          send={(message) => messagePledgers({ ids: chosen, ...message, locale })}
          onClose={() => setOpen(false)}
        >
          <fieldset>
            <legend className="text-[14px] font-semibold">{t("pledgeMessageRecipients")}</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              <button type="button" onClick={() => setPicked(reachableIds)} className="rounded-lg bg-paper px-3 py-1.5 text-[14px] font-semibold transition-colors hover:bg-mist-2">
                {t("pledgeMessageAll")}
              </button>
              <button type="button" onClick={() => setPicked([])} className="rounded-lg bg-paper px-3 py-1.5 text-[14px] font-semibold transition-colors hover:bg-mist-2">
                {t("pledgeMessageNone")}
              </button>
            </div>
            <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
              {pledges.map((pledge) => (
                <li key={pledge.id}>
                  <label className={`flex items-start gap-3 rounded-lg bg-paper px-3 py-2.5 ${pledge.email ? "cursor-pointer" : "opacity-60"}`}>
                    <input
                      type="checkbox"
                      disabled={!pledge.email}
                      checked={chosen.includes(pledge.id)}
                      onChange={(event) => setPicked(event.target.checked ? [...chosen, pledge.id] : chosen.filter((id) => id !== pledge.id))}
                      className="mt-1 h-4 w-4 shrink-0 accent-sea"
                    />
                    <span className="min-w-0 flex-1 text-[15px] leading-snug">
                      <span className="font-semibold">{pledge.name || pledge.email || "—"}</span>
                      <span className="ml-2 font-mono font-semibold tabular-nums">{formatCents(pledge.amountCents, locale, { trimWholeCents: true })}</span>
                      <span className="block truncate text-[14px] text-black/60">
                        {pledge.page}
                        {pledge.email ? ` · ${pledge.email}` : ` · ${t("regNoEmail")}`}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </MessageComposer>
      </SidePanel>
    </>
  );
}
