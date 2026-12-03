"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { PHOTO_BUCKET, SLOGAN_KEYS, SLOGAN_MAX, generatePhotoCode } from "@/lib/photo-booth";
import { revalidatePublic } from "@/lib/public-data";
import { isStaffRole } from "@/lib/roles";
import { clearUnopened, photoOpened, removePhotoById } from "@/lib/server/photo-booth";
import { createClient } from "@/lib/supabase/server";

export interface BoothResult {
  ok: boolean;
  error?: "invalid" | "forbidden" | "server";
  code?: string;
  /** The photograph's id, for the booth to ask about it afterwards. */
  id?: string;
}

async function staffUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return isStaffRole(profile?.role) ? { supabase, user } : null;
}

const settingsSchema = z
  .object({
    eventId: z.string().uuid(),
    sloganKey: z.enum([...SLOGAN_KEYS, "custom"]),
    sloganText: z.string().trim().max(SLOGAN_MAX).default(""),
  })
  .refine((data) => data.sloganKey !== "custom" || data.sloganText.length > 0, { path: ["sloganText"] });

/** Which slogan the event's frames carry: a ready one, or the organiser's own line. */
export async function saveBoothSettings(input: unknown): Promise<BoothResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const auth = await staffUser();
  if (!auth) return { ok: false, error: "forbidden" };
  const { eventId, sloganKey, sloganText } = parsed.data;
  const { error } = await auth.supabase
    .from("event_photo_booths")
    .upsert({ event_id: eventId, slogan_key: sloganKey, slogan_text: sloganKey === "custom" ? sloganText : null, updated_at: new Date().toISOString() }, { onConflict: "event_id" });
  if (error) {
    console.error("[photo] settings save failed:", error.code);
    return { ok: false, error: error.code === "42501" ? "forbidden" : "server" };
  }
  revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
  return { ok: true };
}

const photoSchema = z.object({
  eventId: z.string().uuid(),
  /** Where the console put the picture: <event id>/<uuid>.jpg in the private bucket. */
  path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/),
  /** A child's photograph stays out of the public gallery. */
  isMinor: z.boolean().default(false),
});

/**
 * Records a photograph the console has just uploaded and hands back its
 * code. The picture must sit under the event it is recorded for. Nobody
 * ticks an agreement: the person scans the code, holds the photograph and
 * may delete it, and a photograph nobody opens is removed (owner decision
 * 2026-12-04). Taking the next one clears this volunteer's unopened ones.
 */
export async function recordEventPhoto(input: unknown): Promise<BoothResult> {
  const parsed = photoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const auth = await staffUser();
  if (!auth) return { ok: false, error: "forbidden" };
  const { eventId, path, isMinor } = parsed.data;
  if (!path.startsWith(`${eventId}/`)) return { ok: false, error: "invalid" };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generatePhotoCode();
    const { data: row, error } = await auth.supabase
      .from("event_photos")
      .insert({ event_id: eventId, code, storage_path: path, consent: true, is_minor: isMinor, taken_by: auth.user.id })
      .select("id")
      .single();
    if (!error && row) {
      await clearUnopened(eventId, { takenBy: auth.user.id, olderThanMinutes: 0, except: row.id }).catch(() => 0);
      revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
      return { ok: true, code, id: row.id };
    }
    if (!error) return { ok: false, error: "server" };
    // 23505: the code is taken, draw another. Anything else will not get better by trying again.
    if (error.code !== "23505") {
      console.error("[photo] record failed:", error.code);
      await auth.supabase.storage.from(PHOTO_BUCKET).remove([path]);
      return { ok: false, error: error.code === "42501" ? "forbidden" : "server" };
    }
  }
  return { ok: false, error: "server" };
}

/** Whether the person has opened their page: the booth shows it, so the volunteer knows the scan worked. */
export async function photoWasOpened(input: unknown): Promise<{ opened: boolean; gone: boolean }> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { opened: false, gone: true };
  const auth = await staffUser();
  if (!auth) return { opened: false, gone: true };
  const opened = await photoOpened(parsed.data.id).catch(() => true);
  return { opened: opened === true, gone: opened === null };
}

/**
 * The volunteer moves on. A photograph nobody opened is removed: it was
 * taken by mistake, or the person did not want it.
 */
export async function leavePhoto(input: unknown): Promise<{ removed: boolean }> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { removed: false };
  const auth = await staffUser();
  if (!auth) return { removed: false };
  const opened = await photoOpened(parsed.data.id).catch(() => true);
  if (opened !== false) return { removed: false };
  const removed = await removePhotoById(parsed.data.id).catch(() => false);
  if (removed) revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
  return { removed };
}

/** Staff remove a photograph: the picture, its row and its gallery copy, so the code stops working. */
export async function deleteEventPhoto(input: unknown): Promise<BoothResult> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const auth = await staffUser();
  if (!auth) return { ok: false, error: "forbidden" };
  const removed = await removePhotoById(parsed.data.id).catch(() => false);
  if (!removed) return { ok: false, error: "server" };
  revalidatePublic();
  revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
  return { ok: true };
}
