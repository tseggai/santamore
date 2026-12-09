import { readAlbumPhoto } from "@/lib/server/photo-album";

export const dynamic = "force-dynamic";

/**
 * One picture of an event's album, for the album page and the frame studio.
 * Served from our own origin so the browser may draw it on a canvas;
 * private, never indexed, and a wrong album code or a photograph from
 * another event is simply not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string; photo: string }> }) {
  const { code, photo } = await params;
  const missing = () => new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  try {
    const picture = await readAlbumPhoto(code, photo);
    if (!picture) return missing();
    return new Response(picture, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600", "X-Robots-Tag": "noindex, noimageindex" },
    });
  } catch (error) {
    console.error("[album] read failed:", error);
    return missing();
  }
}
