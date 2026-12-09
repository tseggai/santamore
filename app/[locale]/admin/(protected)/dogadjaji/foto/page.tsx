import { getTranslations } from "next-intl/server";

import { PhotoBooth, type BoothAlbum, type BoothEvent, type BoothPhoto } from "@/components/admin/PhotoBooth";
import { albumPath, albumRecipients, type AlbumBooking } from "@/lib/photo-album";
import { albumCodeFor } from "@/lib/server/photo-album";
import { PHOTO_BUCKET, boothSettings } from "@/lib/photo-booth";
import { siteOrigin } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { routing } from "@/i18n/routing";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

/**
 * The photo booth, for a volunteer's phone: choose the event, photograph
 * someone who took part, show them the QR code. Below, the photographs
 * taken so far, each with its code and a way to remove it, and the
 * event's album: the one link everyone who came is sent afterwards.
 */
export default async function AdminPhotoBoothPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { event: eventParam } = await searchParams;
  const t = await getTranslations("admin");
  const supabase = await createClient();

  const { data: eventRows } = await supabase.from("events").select("id, name, kind, starts_at, ends_at").order("starts_at", { ascending: true });
  const events = (eventRows ?? []) as (BoothEvent & { ends_at: string | null })[];
  // Open on the event of the day: the first that has not ended more than a day ago, else the latest.
  const now = Date.now();
  const current = events.find((e) => new Date(e.ends_at ?? e.starts_at).getTime() > now - DAY) ?? events[events.length - 1] ?? null;
  const selected = events.find((e) => e.id === eventParam) ?? current;

  let ready = true;
  let photos: BoothPhoto[] = [];
  let settings = boothSettings(null, selected?.kind);
  let album: BoothAlbum | null = null;
  if (selected) {
    const [{ data: booth, error: boothError }, { data: photoRows, error: photoError }] = await Promise.all([
      supabase.from("event_photo_booths").select("slogan_key, slogan_text").eq("event_id", selected.id).maybeSingle(),
      supabase.from("event_photos").select("*").eq("event_id", selected.id).order("created_at", { ascending: false }).limit(300),
    ]);
    // 42P01 / PGRST205: the tables are not there yet (migration 0093 not applied).
    ready = !boothError && !photoError;
    settings = boothSettings(booth, selected.kind);
    const rows = (photoRows ?? []) as { id: string; code: string; storage_path: string; is_minor: boolean; created_at: string; opened_at?: string | null; gallery_item_id?: string | null; removal_requested_at?: string | null }[];
    const { data: signed } = rows.length > 0 ? await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(rows.map((row) => row.storage_path), 3600) : { data: [] };
    const urlOf = new Map((signed ?? []).map((entry) => [entry.path ?? "", entry.signedUrl]));
    photos = rows.map((row) => ({ id: row.id, code: row.code, isMinor: row.is_minor, createdAt: row.created_at, opened: Boolean(row.opened_at), inGallery: Boolean(row.gallery_item_id), removalRequested: Boolean(row.removal_requested_at), url: urlOf.get(row.storage_path) ?? null }));

    // The album: its link, and who has still to be sent it. Null before migration 0098.
    const code = ready && rows.length > 0 ? await albumCodeFor(selected.id).catch(() => null) : null;
    if (code) {
      const { data: bookingRows } = await supabase.from("registrations").select("*").eq("event_id", selected.id).limit(5000);
      const bookings: AlbumBooking[] = ((bookingRows ?? []) as Record<string, unknown>[]).map((row) => ({
        id: row.id as string,
        partyOf: (row.party_of as string | null) ?? null,
        email: (row.participant_email as string | null) ?? null,
        name: (row.participant_name as string | null) ?? null,
        locale: (row.locale as string | null) ?? null,
        status: row.status as string,
        checkedInAt: (row.checked_in_at as string | null) ?? null,
        albumSentAt: (row.album_sent_at as string | null) ?? null,
      }));
      album = {
        url: `${siteOrigin()}/${routing.defaultLocale}${albumPath(code)}`,
        waiting: albumRecipients(bookings).length,
        sent: bookings.filter((row) => row.albumSentAt && !row.partyOf).length,
      };
    }
  }

  return (
    <div>
      <h1 className="type-display text-3xl">{t("boothTitle")}</h1>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-black/65">{t("boothIntro")}</p>
      <div className="mt-6">
        <PhotoBooth
          events={events.map(({ id, name, kind, starts_at }) => ({ id, name, kind, starts_at }))}
          selectedId={selected?.id ?? null}
          settings={settings}
          photos={photos}
          album={album}
          ready={ready}
          linkBase={`${siteOrigin()}/${routing.defaultLocale}/foto/`}
        />
      </div>
    </div>
  );
}
