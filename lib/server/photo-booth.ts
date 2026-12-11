import "server-only";

import { PHOTO_BUCKET, boothSettings, cleanPhotoCode, type BoothSettings } from "@/lib/photo-booth";
import { createServiceClient } from "@/lib/supabase/admin";

const GALLERY_BUCKET = "gallery";

export interface PhotoRecord {
  id: string;
  code: string;
  storagePath: string;
  isMinor: boolean;
  event: { id: string; name: string; slug: string; kind: string; startsAt: string; isPublished: boolean };
  settings: BoothSettings;
}

/**
 * One photograph by its code. The code is the whole of the access check:
 * the tables and the bucket are closed to the public, so this server-side
 * read is the only door, and it opens on an exact code or not at all.
 */
export async function findPhoto(rawCode: string): Promise<PhotoRecord | null> {
  const code = cleanPhotoCode(rawCode);
  if (!code) return null;
  const service = createServiceClient();
  const { data: photo } = await service.from("event_photos").select("id, code, storage_path, event_id, is_minor").eq("code", code).maybeSingle();
  if (!photo) return null;
  const [{ data: event }, { data: booth }] = await Promise.all([
    service.from("events").select("id, name, slug, kind, starts_at, is_published").eq("id", photo.event_id).maybeSingle(),
    service.from("event_photo_booths").select("slogan_key, slogan_text").eq("event_id", photo.event_id).maybeSingle(),
  ]);
  if (!event) return null;
  return {
    id: photo.id,
    code: photo.code,
    storagePath: photo.storage_path,
    isMinor: Boolean(photo.is_minor),
    event: { id: event.id, name: event.name, slug: event.slug, kind: event.kind, startsAt: event.starts_at, isPublished: Boolean(event.is_published) },
    settings: boothSettings(booth, event.kind),
  };
}

/** The picture itself, for the route that serves it; null when the object is gone. */
export async function readPhoto(record: PhotoRecord): Promise<Blob | null> {
  const { data, error } = await createServiceClient().storage.from(PHOTO_BUCKET).download(record.storagePath);
  return error ? null : data;
}

/**
 * Puts a photograph in its event's public gallery: a copy in the public
 * bucket, published, linked back through gallery_item_id so deleting one
 * removes the other. A child's photograph never goes (Child Safeguarding
 * Policy). Safe to call twice, and from two places at once: the link is
 * claimed with "is null", and the copy that lost the claim is taken back.
 * Returns whether the photograph is in the gallery afterwards.
 */
async function publishToGallery(photo: { id: string; eventId: string; storagePath: string; isMinor: boolean }): Promise<boolean> {
  if (photo.isMinor) return false;
  const service = createServiceClient();
  const { data: current } = await service.from("event_photos").select("gallery_item_id").eq("id", photo.id).maybeSingle();
  if (!current) return false;
  if (current.gallery_item_id) return true;
  try {
    const { data: picture, error: readError } = await service.storage.from(PHOTO_BUCKET).download(photo.storagePath);
    if (readError || !picture) return false;
    const path = `photos/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await service.storage.from(GALLERY_BUCKET).upload(path, picture, { contentType: "image/jpeg" });
    if (uploadError) throw uploadError;
    const { data: last } = await service.from("gallery_items").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const { data: item, error: itemError } = await service
      .from("gallery_items")
      .insert({ event_id: photo.eventId, storage_path: path, sort_order: (last?.sort_order ?? 0) + 1, is_published: true })
      .select("id")
      .single();
    if (itemError || !item) {
      await service.storage.from(GALLERY_BUCKET).remove([path]);
      throw itemError ?? new Error("gallery item not created");
    }
    const { data: linked } = await service.from("event_photos").update({ gallery_item_id: item.id }).eq("id", photo.id).is("gallery_item_id", null).select("id");
    if (!linked || linked.length === 0) {
      // Someone else published it in the meantime (or it was deleted): one copy is enough.
      await service.from("gallery_items").delete().eq("id", item.id);
      await service.storage.from(GALLERY_BUCKET).remove([path]);
      const { data: after } = await service.from("event_photos").select("gallery_item_id").eq("id", photo.id).maybeSingle();
      return Boolean(after?.gallery_item_id);
    }
    return true;
  } catch (cause) {
    console.error("[photo] gallery publish failed:", cause);
    return false;
  }
}

/**
 * The person opened their page: that is the scan, and it happens once.
 * The first time, the photograph joins the event's public gallery, unless
 * it is a child's or staff put it there already. Returns whether the
 * photograph is in the gallery now, for the page to say so.
 *
 * Claiming opened_at with "is null" makes the first open the only one that
 * publishes, however many times the page loads. Before migration 0094 the
 * column is missing: the claim fails, nothing is published, the page works.
 */
export async function markOpened(record: PhotoRecord): Promise<{ inGallery: boolean }> {
  const service = createServiceClient();
  const { data: claimed, error } = await service
    .from("event_photos")
    .update({ opened_at: new Date().toISOString() })
    .eq("id", record.id)
    .is("opened_at", null)
    .select("id");
  if (error) return { inGallery: false };
  if (!claimed || claimed.length === 0) {
    const { data: current } = await service.from("event_photos").select("gallery_item_id").eq("id", record.id).maybeSingle();
    return { inGallery: Boolean(current?.gallery_item_id) };
  }
  return { inGallery: await publishToGallery({ id: record.id, eventId: record.event.id, storagePath: record.storagePath, isMinor: record.isMinor }) };
}

/** How many photographs one call publishes: each is a download and an upload, and a request has a time limit. */
export const GALLERY_BATCH = 8;

/**
 * Staff put an event's photographs in its public gallery without waiting
 * for a scan (owner request 2026-12-11): the ones named in `ids`, or every
 * one not there yet. A child's photograph is never published. Works through
 * at most GALLERY_BATCH a call and says how many are left, so the console
 * can call again until none are.
 */
export async function publishEventPhotos(eventId: string, ids?: string[]): Promise<{ published: number; remaining: number }> {
  const service = createServiceClient();
  let query = service.from("event_photos").select("id, storage_path, is_minor").eq("event_id", eventId).eq("is_minor", false).is("gallery_item_id", null).order("created_at", { ascending: true }).limit(1000);
  if (ids && ids.length > 0) query = query.in("id", ids);
  const { data: rows, error } = await query;
  if (error || !rows) throw new Error(error?.message ?? "photos not read");
  let published = 0;
  let failed = 0;
  for (const row of rows.slice(0, GALLERY_BATCH)) {
    if (await publishToGallery({ id: row.id, eventId, storagePath: row.storage_path, isMinor: Boolean(row.is_minor) })) published += 1;
    else failed += 1;
  }
  // A photograph that would not publish is not counted as left, or the console would ask for it forever.
  return { published, remaining: Math.max(0, rows.length - published - failed) };
}

/** Whether the person has opened their page yet; null when the photograph is gone. */
export async function photoOpened(photoId: string): Promise<boolean | null> {
  const { data, error } = await createServiceClient().from("event_photos").select("opened_at").eq("id", photoId).maybeSingle();
  if (error) return true; // before migration 0094 nothing can be told apart: treat every photograph as kept
  return data ? Boolean(data.opened_at) : null;
}

/**
 * Removes a photograph everywhere: the private picture, its row, and the
 * gallery copy when there is one. The person's own "Delete my photo", and
 * staff deleting one from the booth's list.
 */
export async function removePhotoById(photoId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data: photo } = await service.from("event_photos").select("*").eq("id", photoId).maybeSingle();
  if (!photo) return true;
  const galleryItemId = (photo as { gallery_item_id?: string | null }).gallery_item_id ?? null;
  if (galleryItemId) {
    const { data: item } = await service.from("gallery_items").select("id, storage_path").eq("id", galleryItemId).maybeSingle();
    if (item) {
      await service.storage.from(GALLERY_BUCKET).remove([item.storage_path]);
      await service.from("gallery_items").delete().eq("id", item.id);
    }
  }
  await service.storage.from(PHOTO_BUCKET).remove([photo.storage_path]);
  const { error } = await service.from("event_photos").delete().eq("id", photo.id);
  return !error;
}
