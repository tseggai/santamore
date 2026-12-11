import { ImageResponse } from "next/og";

import { ogClient, photoCard, siteSharePhoto, OG_SIZE } from "@/lib/og-card";
import { ogFonts } from "@/lib/og-fonts";
import { siteOrigin } from "@/lib/site";
import { galleryImageUrl } from "@/lib/storage";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Santamore";

interface CauseRow {
  title: string;
  cover_path: string | null;
}

/**
 * A cause's share card: its own cover with its name, so a shared cause
 * looks like the cause. A cause without a cover stands on the site's share
 * picture. Anon key, public view only (v_public_campaigns).
 */
export default async function OpengraphImage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { slug } = await params;
  const supabase = ogClient();
  let cause: CauseRow | null = null;
  if (supabase) {
    try {
      const { data } = await supabase.from("v_public_campaigns").select("title, cover_path").eq("slug", slug).maybeSingle();
      cause = (data as CauseRow | null) ?? null;
    } catch {
      // the site's own card
    }
  }
  // A cover shipped with the site is a site path: the card needs the full address.
  const cover = galleryImageUrl(cause?.cover_path ?? null);
  const photo = (cover?.startsWith("/") ? `${siteOrigin()}${cover}` : cover) ?? (await siteSharePhoto(supabase));
  return new ImageResponse(photoCard({ photo, title: cause?.title ?? "Santamore" }), { ...size, fonts: await ogFonts() });
}
