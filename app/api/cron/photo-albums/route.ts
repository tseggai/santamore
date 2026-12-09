import { sendAlbumLinks } from "@/lib/server/photo-album";

export const dynamic = "force-dynamic";

/**
 * The daily job (vercel.json): the morning after an event, everyone who
 * came is sent the link to its photo album. Vercel calls this with the
 * project's CRON_SECRET as a bearer token; without the secret set, or with
 * another token, nothing runs.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  try {
    const result = await sendAlbumLinks();
    return Response.json(result);
  } catch (error) {
    console.error("[album] daily send failed:", error);
    return new Response("Failed", { status: 500 });
  }
}
