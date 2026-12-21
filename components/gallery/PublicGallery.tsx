"use client";

import { useTranslations } from "next-intl";

import { GalleryGrid, type GalleryImage } from "@/components/gallery/GalleryGrid";

/**
 * An event's or a cause's photos on its own page, with the shared viewer.
 * Under a heading at the foot of a page, or bare as the whole of a tab.
 */
export function PublicGallery({ images, heading }: { images: GalleryImage[]; heading?: string }) {
  const t = useTranslations("gallery");
  if (images.length === 0) return null;
  return (
    <div id={heading ? "photos" : undefined} className={heading ? "mt-8 scroll-mt-24" : ""}>
      {heading ? <p className="type-eyebrow text-sea/80">{heading}</p> : null}
      <div className={heading ? "mt-3" : "-mt-5"}>
        <GalleryGrid
          images={images}
          labels={{
            filterAll: t("filterAll"),
            credit: t("credit"),
            close: t("close"),
            prev: t("prev"),
            next: t("next"),
            counter: t.raw("counter") as string,
          }}
        />
      </div>
    </div>
  );
}
