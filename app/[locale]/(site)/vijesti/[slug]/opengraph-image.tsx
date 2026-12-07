import { ImageResponse } from "next/og";
import { hasLocale } from "next-intl";

import { ogClient, photoCard, siteSharePhoto, OG_SIZE } from "@/lib/og-card";
import { ogFonts } from "@/lib/og-fonts";
import { galleryImageUrl } from "@/lib/storage";
import { routing, type Locale } from "@/i18n/routing";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Santamore";

interface PostRow {
  title: string;
  cover_path: string | null;
  locale: string;
}

/**
 * A news post's share card: its cover with its headline, in the reader's
 * language when the post has one. A post without a cover stands on the
 * site's share picture. Anon key, public view only (v_public_posts).
 */
export default async function OpengraphImage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale: rawLocale, slug } = await params;
  const locale: Locale = hasLocale(routing.locales, rawLocale) ? rawLocale : routing.defaultLocale;
  const supabase = ogClient();
  let post: PostRow | null = null;
  if (supabase) {
    try {
      const { data } = await supabase.from("v_public_posts").select("title, cover_path, locale").eq("slug", slug);
      const rows = (data ?? []) as PostRow[];
      post = rows.find((row) => row.locale === locale) ?? rows.find((row) => row.locale === routing.defaultLocale) ?? rows[0] ?? null;
    } catch {
      // the site's own card
    }
  }
  const photo = galleryImageUrl(post?.cover_path ?? null) ?? (await siteSharePhoto(supabase));
  return new ImageResponse(photoCard({ photo, title: post?.title ?? "Santamore" }), { ...size, fonts: await ogFonts() });
}
