import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PhotoFrameStudio } from "@/components/photo/PhotoFrameStudio";
import { isPledgeMode } from "@/lib/org";
import { findPhoto } from "@/lib/server/photo-booth";
import { Link } from "@/i18n/navigation";
import { htmlLang, routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

/** A person's own photograph: never indexed, never followed, no preview card. */
export const metadata: Metadata = {
  title: "Santamore",
  robots: { index: false, follow: false, noimageindex: true, nocache: true },
};

/**
 * The page a booth code opens: the photograph in a Santamore frame, to
 * share or download, and the way to remove it. Reachable only with the
 * code the volunteer showed.
 */
export default async function PhotoPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, tDonate] = await Promise.all([getTranslations("photo"), getTranslations("donate")]);

  const record = await findPhoto(code).catch(() => null);
  if (!record) notFound();

  const slogan = record.settings.sloganKey === "custom" ? (record.settings.sloganText ?? "") : t(`slogan.${record.settings.sloganKey}`);
  const date = new Intl.DateTimeFormat(htmlLang(locale as Locale), { day: "numeric", month: "long", year: "numeric" }).format(new Date(record.event.startsAt));
  const eventLine = `${record.event.name} · ${date}`;

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      <p className="type-eyebrow text-sea/80">{record.event.name}</p>
      <h1 className="type-display mt-2 text-3xl sm:text-4xl">{t("title")}</h1>
      <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-black/75">{t("intro")}</p>
      <div className="mt-6">
        <PhotoFrameStudio
          code={record.code}
          slogan={slogan}
          eventLine={eventLine}
          eventName={record.event.name}
          eventHref={record.event.isPublished ? `/dogadjaji/${record.event.slug}` : null}
        />
      </div>
      <div className="mt-10 rounded-lg bg-mist p-5 sm:p-6">
        <p className="text-[16px] font-bold">{t("giveTitle")}</p>
        <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-black/70">{t("giveBody")}</p>
        <Link href="/podrzi" className="mt-4 inline-flex h-12 items-center justify-center rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark">
          {tDonate(isPledgeMode() ? "pledgeVerb" : "payVerb")}
        </Link>
      </div>
    </div>
  );
}
