import { findPhoto, readPhoto } from "@/lib/server/photo-booth";

export const dynamic = "force-dynamic";

/**
 * The photograph behind a booth code, for the page that frames it. Served
 * from our own origin so the browser may draw it on a canvas; private,
 * never indexed, and a wrong code is simply not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  try {
    const record = await findPhoto(code);
    const picture = record ? await readPhoto(record) : null;
    if (!picture) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
    return new Response(picture, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=3600",
        "X-Robots-Tag": "noindex, noimageindex",
      },
    });
  } catch (error) {
    console.error("[photo] read failed:", error);
    return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  }
}
