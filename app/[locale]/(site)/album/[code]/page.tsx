import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { EVENT_TIME_ZONE } from "@/lib/events";
import { cleanEntryCode } from "@/lib/entry";
import { albumPath } from "@/lib/photo-album";
import { albumOwnPhotos, findAlbum, type AlbumPhoto } from "@/lib/server/photo-album";
import { Link } from "@/i18n/navigation";
import { htmlLang, routing, type Locale } from "@/i18n/routing";

export const dynamic = "force-dynamic";

/** An event's album is for the people who came: never indexed, never followed, no preview card. */
export const metadata: Metadata = {
  title: "Santamore",
  robots: { index: false, follow: false, noimageindex: true, nocache: true },
};

/**
 * The page the album link opens: every booth photograph of the event, for
 * the people who were there to find their own. A photograph opens in the
 * frame studio, to share or save; it cannot be deleted from here, only
 * asked to be removed. Reachable only with the link we emailed.
 */
export default async function AlbumPage({ params, searchParams }: { params: Promise<{ locale: string; code: string }>; searchParams: Promise<{ moje?: string }> }) {
  const [{ locale, code }, { moje }] = await Promise.all([params, searchParams]);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("photo");

  const album = await findAlbum(code).catch(() => null);
  if (!album) notFound();
  // Opened from the person's own email: the photographs they were named in come first.
  const ownIds = await albumOwnPhotos(album, moje).catch((): string[] => []);
  const own = album.photos.filter((photo) => ownIds.includes(photo.id));
  // Their own photographs open with who they are, so they can delete one themselves.
  const entry = own.length > 0 ? cleanEntryCode(moje) : null;
  const photoHref = (photo: AlbumPhoto) => `${albumPath(album.code, photo.id)}${entry && ownIds.includes(photo.id) ? `?moje=${entry}` : ""}`;
  const grid = (photos: AlbumPhoto[], eager: number) => (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <Link href={photoHref(photo)} aria-label={t("albumOpen", { number: album.photos.length - album.photos.indexOf(photo) })} className="group relative block overflow-hidden rounded-lg bg-mist">
            <Image
              src={`/api/album/${album.code}/${photo.id}`}
              alt=""
              width={480}
              height={640}
              sizes="(min-width: 1024px) 240px, (min-width: 640px) 33vw, 50vw"
              loading={index < eager ? "eager" : "lazy"}
              className="aspect-[3/4] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
  const date = album.event.startsAt
    ? new Intl.DateTimeFormat(htmlLang(locale as Locale), { day: "numeric", month: "long", year: "numeric", timeZone: EVENT_TIME_ZONE }).format(new Date(album.event.startsAt))
    : null;

  return (
    <div className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
      <p className="type-eyebrow text-sea/80">{[album.event.name, date].filter(Boolean).join(" · ")}</p>
      <h1 className="type-display mt-2 text-3xl sm:text-4xl">{t("albumTitle")}</h1>
      <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-black/75">{t("albumIntro")}</p>

      {album.photos.length === 0 ? (
        <p className="mt-8 rounded-lg bg-mist px-5 py-6 text-[16px]">{t("albumEmpty")}</p>
      ) : (
        <>
          {own.length > 0 ? (
            <section className="mt-8">
              <h2 className="type-display text-2xl">{t("albumYours")}</h2>
              <div className="mt-3">{grid(own, own.length)}</div>
              <h2 className="type-display mt-10 text-2xl">{t("albumAll")}</h2>
            </section>
          ) : null}
          <div className={own.length > 0 ? "mt-3" : "mt-8"}>{grid(album.photos, own.length > 0 ? 0 : 8)}</div>
        </>
      )}
      <p className="mt-8 max-w-2xl text-[14.5px] leading-relaxed text-black/60">{t("albumNote")}</p>
    </div>
  );
}
