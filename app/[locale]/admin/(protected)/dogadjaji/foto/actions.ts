"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { PHOTO_BUCKET, SLOGAN_KEYS, SLOGAN_MAX, generatePhotoCode } from "@/lib/photo-booth";
import { revalidatePublic } from "@/lib/public-data";
import { isStaffRole } from "@/lib/roles";
import { sendAlbumLinks, type AlbumSendResult } from "@/lib/server/photo-album";
import { photoOpened, publishEventPhotos, removePhotoById } from "@/lib/server/photo-booth";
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
  /** A child is in the photograph: it stays out of the public gallery. */
  isMinor: z.boolean().default(false),
});

/**
 * Records a photograph the console has just uploaded and hands back its
 * code. The picture must sit under the event it is recorded for. Nobody
 * ticks an agreement: the person scans the code, holds the photograph and
 * may delete it. A photograph nobody scans is kept (owner decision
 * 2026-12-08, replacing the removal of 2026-12-04): it stays in the booth's
 * list, where staff can show its code again or delete it. It joins the
 * event's public gallery as it is recorded (owner decision 2026-12-11,
 * replacing "only a scan publishes"), and leaves it when the person deletes
 * it from their page, when someone named in it deletes it from their album
 * link, or when staff act on a request. A photograph with a child in it is
 * marked by the volunteer and stays out (Child Safeguarding Policy: a
 * child's photograph is published only with the parent's consent). If the
 * gallery copy fails the photograph is still kept; the booth can add it.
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
      if (!isMinor) {
        const added = await publishEventPhotos(eventId, [row.id]).catch((cause) => {
          console.error("[photo] gallery copy failed:", cause);
          return null;
        });
        if (added && added.published > 0) revalidatePublic();
      }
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

/**
 * Staff put photographs in the event's public gallery without a scan: one
 * (`ids`), or every one of the event not there yet. A child's photograph
 * stays out. The work is done a few at a time: `remaining` says how many
 * are left, and the booth calls again until none are.
 */
export async function addPhotosToGallery(input: unknown): Promise<{ ok: boolean; published: number; remaining: number }> {
  const none = { ok: false, published: 0, remaining: 0 };
  const parsed = z.object({ eventId: z.string().uuid(), ids: z.array(z.string().uuid()).max(300).optional() }).safeParse(input);
  if (!parsed.success) return none;
  const auth = await staffUser();
  if (!auth) return none;
  try {
    const result = await publishEventPhotos(parsed.data.eventId, parsed.data.ids);
    if (result.published > 0) revalidatePublic();
    revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
    return { ok: true, ...result };
  } catch (error) {
    console.error("[photo] add to gallery failed:", error);
    return none;
  }
}

/**
 * "Send the album link now": everyone who came to this event and has not
 * been sent it yet gets the link to the event's photographs. The daily job
 * does the same by itself the morning after an event; this is for sooner,
 * or for an event that ended before the job existed.
 */
export async function sendAlbumNow(input: unknown): Promise<AlbumSendResult & { ok: boolean }> {
  const none = { ok: false, sent: 0, events: 0 };
  const parsed = z.object({ eventId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return none;
  const auth = await staffUser();
  if (!auth) return none;
  try {
    const result = await sendAlbumLinks({ eventId: parsed.data.eventId });
    revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
    return { ok: true, ...result };
  } catch (error) {
    console.error("[album] send failed:", error);
    return none;
  }
}

/**
 * Name someone in a photograph, or take the name back. The person is one
 * of the event's guests; their own photographs come first in their album
 * email. The photograph and the guest must belong to the same event.
 */
export async function setPhotoPerson(input: unknown): Promise<BoothResult> {
  const parsed = z.object({ photoId: z.string().uuid(), registrationId: z.string().uuid(), named: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const auth = await staffUser();
  if (!auth) return { ok: false, error: "forbidden" };
  const { photoId, registrationId, named } = parsed.data;

  if (!named) {
    const { error } = await auth.supabase.from("event_photo_people").delete().eq("photo_id", photoId).eq("registration_id", registrationId);
    if (error) return { ok: false, error: "server" };
    revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
    return { ok: true };
  }
  const [{ data: photo }, { data: guest }] = await Promise.all([
    auth.supabase.from("event_photos").select("event_id").eq("id", photoId).maybeSingle(),
    auth.supabase.from("registrations").select("event_id").eq("id", registrationId).maybeSingle(),
  ]);
  if (!photo || !guest || photo.event_id !== guest.event_id) return { ok: false, error: "invalid" };
  const { error } = await auth.supabase.from("event_photo_people").upsert({ photo_id: photoId, registration_id: registrationId }, { onConflict: "photo_id,registration_id", ignoreDuplicates: true });
  if (error) {
    console.error("[photo] naming failed:", error.code);
    return { ok: false, error: "server" };
  }
  revalidatePath("/[locale]/admin/dogadjaji/foto", "page");
  return { ok: true };
}
