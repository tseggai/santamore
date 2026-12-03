"use server";

import { z } from "zod";

import { revalidatePublic } from "@/lib/public-data";
import { findPhoto, removePhotoById } from "@/lib/server/photo-booth";

/**
 * "Delete my photo": whoever holds the code may remove the photograph, as
 * the person in it is the one who was handed the code. It goes from our
 * storage and from the event's gallery. Removing twice is not an error.
 */
export async function deleteMyPhoto(input: unknown): Promise<{ ok: boolean }> {
  const parsed = z.object({ code: z.string().trim().min(10).max(20) }).safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const record = await findPhoto(parsed.data.code);
    if (!record) return { ok: true };
    const ok = await removePhotoById(record.id);
    // The gallery is read through the one-minute public cache: the photograph leaves the site now.
    if (ok) revalidatePublic();
    return { ok };
  } catch (error) {
    console.error("[photo] delete failed:", error);
    return { ok: false };
  }
}
