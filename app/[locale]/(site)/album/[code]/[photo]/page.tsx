import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PhotoFrameStudio } from "@/components/photo/PhotoFrameStudio";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { albumPath, cleanPhotoId } from "@/lib/photo-album";
import { findAlbum } from "@/lib/server/photo-album";
import { Link } from "@/i18n/navigation";
import { htmlLang, routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Santamore",
  robots: { index: false, follow: false, noimageindex: true, nocache: true },
};

/**
 * One photograph of an event's album, in the frame studio: the same frames
 * and sharing as a photograph opened by its own code. What differs is the
 * way out: from the album a photograph can only be asked to be removed.
 * Opening it here does not put it in the public gallery; only the person's
 * own scan at the booth does that.
 */
export default async function AlbumPhotoPage({ params }: { params: Promise<{ locale: string; code: string; photo: string }> }) {
  const { locale, code, photo } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("photo");

  const photoId = cleanPhotoId(photo);
  const album = photoId ? await findAlbum(code).catch(() => null) : null;
  const found = album?.photos.find((candidate) => candidate.id === photoId);
  if (!album || !found) notFound();

  const slogan = album.settings.sloganKey === "custom" ? (album.settings.sloganText ?? "") : t(`slogan.${album.settings.sloganKey}`);
  const date = album.event.startsAt
    ? new Intl.DateTimeFormat(htmlLang(locale as Locale), { day: "numeric", month: "long", year: "numeric", timeZone: EVENT_TIME_ZONE }).format(new Date(album.event.startsAt))
    : "";

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      <Link href={albumPath(album.code)} className="inline-block text-[14.5px] font-semibold text-sea transition-colors hover:text-sea-2">
        ← {t("albumBack")}
      </Link>
      <p className="type-eyebrow mt-4 text-sea/80">{album.event.name}</p>
      <h1 className="type-display mt-2 text-3xl sm:text-4xl">{t("title")}</h1>
      <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-black/75">{t("intro")}</p>
      <div className="mt-6">
        <PhotoFrameStudio
          code={found.id.slice(0, 8)}
          slogan={slogan}
          eventLine={[album.event.name, date].filter(Boolean).join(" · ")}
          eventName={album.event.name}
          eventHref={null}
          inGallery={false}
          defaultCaption={t("caption", { slogan, event: album.event.name })}
          album={{ code: album.code, photoId: found.id, requested: found.removalRequested }}
        />
      </div>
    </div>
  );
}
