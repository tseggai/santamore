"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { PHOTO_BUCKET, SLOGAN_KEYS, SLOGAN_MAX, generatePhotoCode } from "@/lib/photo-booth";
import { isStaffRole } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

export interface BoothResult {
  ok: boolean;
  error?: "invalid" | "forbidden" | "server";
  code?: string;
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
  /** The person agreed to the photograph; for a child, the parent did. */
  consent: z.literal(true),
  isMinor: z.boolean().default(false),
});

/**
 * Records a photograph the console has just uploaded and hands back its
 * code. The picture must sit under the event it is recorded for, and a row
 * without consent cannot be written.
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
    const { error } = await auth.supabase
      .from("event_photos")
      .insert({ event_id: eventId, code, storage_path: path, consent: true, is_minor: isMinor, taken_by: auth.user.id });
    if (!error) {
      revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
      return { ok: true, code };
    }
    // 23505: the code is taken, draw another. Anything else will not get better by trying again.
    if (error.code !== "23505") {
      console.error("[photo] record failed:", error.code);
      await auth.supabase.storage.from(PHOTO_BUCKET).remove([path]);
      return { ok: false, error: error.code === "42501" ? "forbidden" : "server" };
    }
  }
  return { ok: false, error: "server" };
}

/** Staff remove a photograph: the picture and its row, so the code stops working. */
export async function deleteEventPhoto(input: unknown): Promise<BoothResult> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const auth = await staffUser();
  if (!auth) return { ok: false, error: "forbidden" };
  const { data: photo } = await auth.supabase.from("event_photos").select("id, storage_path").eq("id", parsed.data.id).maybeSingle();
  if (!photo) return { ok: true };
  await auth.supabase.storage.from(PHOTO_BUCKET).remove([photo.storage_path]);
  const { error } = await auth.supabase.from("event_photos").delete().eq("id", photo.id);
  if (error) return { ok: false, error: error.code === "42501" ? "forbidden" : "server" };
  revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
  return { ok: true };
}
