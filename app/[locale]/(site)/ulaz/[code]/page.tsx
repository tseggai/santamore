import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";

import { EntryPass } from "@/components/events/EntryPass";
import { entryPath } from "@/lib/entry";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { isStaffRole } from "@/lib/roles";
import { findEntry } from "@/lib/server/entry";
import { siteOrigin } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { htmlLang, routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

/** A person's own pass: never indexed, never followed, no preview card. */
export const metadata: Metadata = {
  title: "Santamore",
  robots: { index: false, follow: false, noimageindex: true, nocache: true },
};

/**
 * The page an entry code opens, reachable only with the code. To the person
 * it is their pass. To staff signed in on the phone that scanned it, it is
 * the door: the same booking, with the buttons that check people in.
 */
export default async function EntryPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const entry = await findEntry(code).catch(() => null);
  if (!entry) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
  const staff = isStaffRole(profile?.role);

  const when = entry.event.startsAt
    ? new Intl.DateTimeFormat(htmlLang(locale as Locale), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: EVENT_TIME_ZONE }).format(new Date(entry.event.startsAt))
    : null;

  return (
    <EntryPass
      eventName={entry.event.name}
      when={when}
      venue={entry.event.venue}
      cancelled={entry.status === "cancelled"}
      people={entry.people}
      url={`${siteOrigin()}${entryPath(entry.code)}`}
      sharePath={entryPath(entry.code)}
      door={staff ? { amountDueCents: entry.amountDueCents, amountPaidCents: entry.amountPaidCents } : null}
    />
  );
}
