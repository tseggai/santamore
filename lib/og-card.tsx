import "server-only";

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ReactElement } from "react";

import { OG_DISPLAY_FAMILY, OG_FONT_FAMILY } from "@/lib/og-fonts";
import { galleryImageUrl } from "@/lib/storage";

export const OG_SIZE = { width: 1200, height: 630 };

/** The anon client the share cards read with: public views only, never a session. Null when the site has no database configured. */
export function ogClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? createSupabaseClient(url, anonKey) : null;
}

/**
 * The site's own share picture: the one chosen in Settings → Photos, then
 * the home page photo. It stands behind the landing page and every page
 * that has no picture of its own.
 */
export async function siteSharePhoto(supabase: SupabaseClient | null): Promise<string | null> {
  if (!supabase) return null;
  try {
    const [share, home] = await Promise.all([
      supabase.rpc("public_setting", { p_key: "share_photo" }),
      supabase.rpc("public_setting", { p_key: "home_photo" }),
    ]);
    const path = [share.data, home.data].find((value) => typeof value === "string" && value.length > 0) as string | undefined;
    return galleryImageUrl(path ?? null);
  } catch {
    return null;
  }
}

/**
 * A page's own share card: its picture to every edge, and at the foot,
 * over a shade, the Santamore name, the page's title and up to two lines
 * about it. Without a picture the same words stand on the sea ground.
 */
export function photoCard({ photo, title, lines = [] }: { photo: string | null; title: string; lines?: (string | null | undefined)[] }): ReactElement {
  const shown = lines.filter((line): line is string => Boolean(line && line.trim()));
  // A long title is set smaller so it keeps to two lines.
  const titleSize = title.length > 46 ? 44 : title.length > 30 ? 52 : 60;
  const words = (
    <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
      <div style={{ display: "flex", color: "#F35353", fontSize: 28, fontWeight: 700, letterSpacing: "0.14em" }}>SANTAMORE</div>
      <div style={{ display: "flex", marginTop: 10, fontFamily: OG_DISPLAY_FAMILY, fontSize: titleSize, lineHeight: 1.12, color: "#FFFFFF", maxWidth: 1072 }}>{title}</div>
      {shown.map((line, index) => (
        <div key={index} style={{ display: "flex", marginTop: index === 0 ? 14 : 4, fontSize: 28, fontWeight: index === 0 ? 700 : 400, color: "rgba(255,255,255,0.9)", maxWidth: 1072 }}>
          {line}
        </div>
      ))}
    </div>
  );
  if (!photo) {
    return (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "flex-end", background: "#0E3A46", padding: "0 64px 48px", fontFamily: OG_FONT_FAMILY }}>
        {words}
      </div>
    );
  }
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#0E3A46", fontFamily: OG_FONT_FAMILY }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not by a browser */}
      <img src={photo} alt="" width={OG_SIZE.width} height={OG_SIZE.height} style={{ width: OG_SIZE.width, height: OG_SIZE.height, objectFit: "cover" }} />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          display: "flex",
          alignItems: "flex-end",
          height: 470,
          padding: "0 64px 44px",
          backgroundImage: "linear-gradient(to top, rgba(14,58,70,0.98) 0%, rgba(14,58,70,0.94) 42%, rgba(14,58,70,0.6) 68%, rgba(14,58,70,0) 100%)",
        }}
      >
        {words}
      </div>
    </div>
  );
}
