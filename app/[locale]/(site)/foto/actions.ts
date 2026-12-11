"use server";

import { z } from "zod";

import { revalidatePublic } from "@/lib/public-data";
import { removeOwnAlbumPhoto, requestAlbumRemoval } from "@/lib/server/photo-album";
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

/**
 * "Remove this photo", from an event's album. The album is everyone's, so
 * nothing is deleted here: the photograph is marked, and staff take it down
 * from the booth console. Asking again changes nothing.
 */
export async function requestPhotoRemoval(input: unknown): Promise<{ ok: boolean }> {
  const parsed = z.object({ album: z.string().trim().length(32), photo: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    return { ok: await requestAlbumRemoval(parsed.data.album, parsed.data.photo) };
  } catch (error) {
    console.error("[album] removal request failed:", error);
    return { ok: false };
  }
}

/**
 * "Delete this photo", from the album link a person named in the
 * photograph was emailed: unlike everyone else in the album they do not
 * have to ask. The server checks the entry code against the names on the
 * photograph before anything is removed.
 */
export async function deleteOwnAlbumPhoto(input: unknown): Promise<{ ok: boolean }> {
  const parsed = z.object({ album: z.string().trim().length(32), photo: z.string().uuid(), entry: z.string().trim().min(8).max(64) }).safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const ok = await removeOwnAlbumPhoto(parsed.data.album, parsed.data.photo, parsed.data.entry);
    if (ok) revalidatePublic();
    return { ok };
  } catch (error) {
    console.error("[album] own delete failed:", error);
    return { ok: false };
  }
}
