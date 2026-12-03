import "server-only";

import { PHOTO_BUCKET, boothSettings, cleanPhotoCode, type BoothSettings } from "@/lib/photo-booth";
import { createServiceClient } from "@/lib/supabase/admin";

export interface PhotoRecord {
  id: string;
  code: string;
  storagePath: string;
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
  const { data: photo } = await service.from("event_photos").select("id, code, storage_path, event_id").eq("code", code).maybeSingle();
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
    event: { id: event.id, name: event.name, slug: event.slug, kind: event.kind, startsAt: event.starts_at, isPublished: Boolean(event.is_published) },
    settings: boothSettings(booth, event.kind),
  };
}

/** The picture itself, for the route that serves it; null when the object is gone. */
export async function readPhoto(record: PhotoRecord): Promise<Blob | null> {
  const { data, error } = await createServiceClient().storage.from(PHOTO_BUCKET).download(record.storagePath);
  return error ? null : data;
}

/** Removes the picture and its row: the person's own "delete my photo", and nothing else. */
export async function removePhoto(record: PhotoRecord): Promise<boolean> {
  const service = createServiceClient();
  await service.storage.from(PHOTO_BUCKET).remove([record.storagePath]);
  const { error } = await service.from("event_photos").delete().eq("id", record.id);
  return !error;
}
