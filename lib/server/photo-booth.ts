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
 * The person opened their page: that is the scan, and it happens once.
 * The first time, the photograph joins the event's public gallery (a copy
 * in the public bucket, published), unless it is a child's. Returns whether
 * the photograph is in the gallery now, for the page to say so.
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
  if (record.isMinor) return { inGallery: false };

  try {
    const picture = await readPhoto(record);
    if (!picture) return { inGallery: false };
    const path = `photos/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await service.storage.from(GALLERY_BUCKET).upload(path, picture, { contentType: "image/jpeg" });
    if (uploadError) throw uploadError;
    const { data: last } = await service.from("gallery_items").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const { data: item, error: itemError } = await service
      .from("gallery_items")
      .insert({ event_id: record.event.id, storage_path: path, sort_order: (last?.sort_order ?? 0) + 1, is_published: true })
      .select("id")
      .single();
    if (itemError || !item) {
      await service.storage.from(GALLERY_BUCKET).remove([path]);
      throw itemError ?? new Error("gallery item not created");
    }
    await service.from("event_photos").update({ gallery_item_id: item.id }).eq("id", record.id);
    return { inGallery: true };
  } catch (cause) {
    console.error("[photo] gallery publish failed:", cause);
    return { inGallery: false };
  }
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
 * the booth's clearing of photographs nobody opened.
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

/** How long a photograph nobody opened is kept after the booth has moved on. */
const UNOPENED_MINUTES = 30;

/**
 * Clears an event's photographs that nobody opened: taken by mistake, or
 * never scanned. `olderThanMinutes` 0 clears them all (the volunteer moved
 * to the next photograph); the default clears the ones left behind when
 * the booth was closed. Returns how many went.
 */
export async function clearUnopened(eventId: string, options: { takenBy?: string; olderThanMinutes?: number; except?: string } = {}): Promise<number> {
  const service = createServiceClient();
  const minutes = options.olderThanMinutes ?? UNOPENED_MINUTES;
  let query = service.from("event_photos").select("id").eq("event_id", eventId).is("opened_at", null).lte("created_at", new Date(Date.now() - minutes * 60_000).toISOString());
  if (options.takenBy) query = query.eq("taken_by", options.takenBy);
  if (options.except) query = query.neq("id", options.except);
  const { data, error } = await query.limit(200);
  if (error || !data) return 0;
  let removed = 0;
  for (const row of data) if (await removePhotoById(row.id)) removed += 1;
  return removed;
}
