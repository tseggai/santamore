import QRCode from "qrcode";

import { cleanEntryCode, entryPath } from "@/lib/entry";
import { siteOrigin } from "@/lib/site";

/**
 * The QR picture of an entry code, for the email that carries it: mail
 * clients show a hosted image and little else. It only draws the link the
 * code already is, so it reads nothing and tells nothing; a text that is
 * not a code is not found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanEntryCode((await params).code);
  if (!code) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const picture = await QRCode.toBuffer(`${siteOrigin()}${entryPath(code)}`, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: 2,
    width: 600,
    color: { dark: "#000000", light: "#ffffff" },
  });
  return new Response(new Uint8Array(picture), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Robots-Tag": "noindex, noimageindex",
    },
  });
}
