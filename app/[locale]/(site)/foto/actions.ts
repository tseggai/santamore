"use server";

import { z } from "zod";

import { findPhoto, removePhoto } from "@/lib/server/photo-booth";

/**
 * "Delete my photo": whoever holds the code may remove the photograph, as
 * the person in it is the one who was handed the code. Removing twice is
 * not an error.
 */
export async function deleteMyPhoto(input: unknown): Promise<{ ok: boolean }> {
  const parsed = z.object({ code: z.string().trim().min(10).max(20) }).safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const record = await findPhoto(parsed.data.code);
    if (!record) return { ok: true };
    return { ok: await removePhoto(record) };
  } catch (error) {
    console.error("[photo] delete failed:", error);
    return { ok: false };
  }
}
