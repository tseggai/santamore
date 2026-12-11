"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { addPhotosToGallery, deleteEventPhoto, photoWasOpened, recordEventPhoto, saveBoothSettings, sendAlbumNow, setPhotoPerson } from "@/app/[locale]/admin/(protected)/dogadjaji/foto/actions";
import { QrImage } from "@/components/QrImage";
import { findGuest, type GuestOption } from "@/lib/photo-people";
import { describeUploadError, downscaleToJpeg } from "@/lib/images";
import { PHOTO_BUCKET, SLOGAN_KEYS, SLOGAN_MAX, type BoothSettings, type SloganChoice } from "@/lib/photo-booth";
import { createClient } from "@/lib/supabase/client";
import { htmlLang, type Locale } from "@/i18n/routing";

export interface BoothEvent {
  id: string;
  name: string;
  kind: string;
  starts_at: string;
}

export interface BoothPhoto {
  id: string;
  code: string;
  isMinor: boolean;
  createdAt: string;
  /** The person scanned the code and opened their page. */
  opened: boolean;
  /** It is in the event's public gallery. */
  inGallery: boolean;
  /** Someone asked, from the album, for it to be taken down. */
  removalRequested: boolean;
  /** The guests named in it. */
  people: { id: string; label: string }[];
  /** A short-lived signed URL for the thumbnail; null when the object is gone. */
  url: string | null;
}

/** The event's album: the one link with all its photographs, sent to everyone who came. */
export interface BoothAlbum {
  url: string;
  /** People who came and have not been sent the link yet. */
  waiting: number;
  /** Bookings already sent it. */
  sent: number;
}

const fieldClass = "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea";

/**
 * The booth as a volunteer uses it on a phone, top to bottom: the event,
 * its slogan, one big button for the camera, then the photographs taken.
 * A photograph's QR code opens over the page, wherever the volunteer is
 * in the list: right after it is taken, or from its tile later. Nobody
 * ticks an agreement: every photograph joins the event's gallery as it is
 * taken, unless the volunteer marks a child in it, and the person can
 * delete it from the page their code opens.
 */
export function PhotoBooth({
  events,
  selectedId,
  settings,
  photos,
  album = null,
  guests = null,
  ready,
  linkBase,
}: {
  events: BoothEvent[];
  selectedId: string | null;
  settings: BoothSettings;
  photos: BoothPhoto[];
  /** Null until the event has photographs, and before migration 0098. */
  album?: BoothAlbum | null;
  /** The event's guest list, to name who is in a photograph; null before migration 0099. */
  guests?: GuestOption[] | null;
  /** False until migration 0093 is applied: the booth explains instead of failing on the first photograph. */
  ready: boolean;
  /** https://…/me/foto/ — the code is appended. */
  linkBase: string;
}) {
  const t = useTranslations("admin");
  const tPhoto = useTranslations("photo");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);

  const [sloganKey, setSloganKey] = useState<SloganChoice>(settings.sloganKey);
  const [sloganText, setSloganText] = useState(settings.sloganText ?? "");
  const [saving, setSaving] = useState<"idle" | "busy" | "saved" | "error">("idle");
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);
  /** The photograph whose code is on screen: the one just taken, or one reopened from the list. */
  const [shown, setShown] = useState<{ id: string; code: string; opened: boolean; fresh: boolean } | null>(null);
  const overlay = useRef<HTMLDialogElement>(null);
  /** Photographs going into the gallery: how many are done, of how many. */
  const [adding, setAdding] = useState<{ done: number; total: number } | null>(null);
  /** A child is in the next photograph: it stays out of the public gallery. Asked for every photograph afresh. */
  const [child, setChild] = useState(false);
  const [galleryNote, setGalleryNote] = useState<{ text: string; failed: boolean } | null>(null);
  const [nameText, setNameText] = useState("");
  const [nameNote, setNameNote] = useState<string | null>(null);
  const [albumNote, setAlbumNote] = useState<string | null>(null);
  const [sendingAlbum, setSendingAlbum] = useState(false);

  // While a code is on screen, ask now and then whether it has been scanned, so the volunteer sees it land.
  const waitingFor = shown && !shown.opened ? shown.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      const status = await photoWasOpened({ id: waitingFor }).catch(() => null);
      if (!alive || !status) return;
      if (status.gone) setShown((current) => (current?.id === waitingFor ? null : current));
      else if (status.opened) {
        setShown((current) => (current?.id === waitingFor ? { ...current, opened: true } : current));
        // the scan put it in the gallery: fetch the list again so the booth says so
        router.refresh();
      }
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [waitingFor, router]);

  // The code opens over the page (a native dialog: focus stays inside, Escape closes).
  const shownId = shown?.id ?? null;
  useEffect(() => {
    const dialog = overlay.current;
    if (!dialog) return;
    if (shownId && !dialog.open) dialog.showModal();
    if (!shownId && dialog.open) dialog.close();
  }, [shownId]);

  const time = new Intl.DateTimeFormat(htmlLang(locale), { hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat(htmlLang(locale), { day: "numeric", month: "short" });
  const customOk = sloganKey !== "custom" || sloganText.trim().length > 0;
  const dirty = sloganKey !== settings.sloganKey || (sloganKey === "custom" && sloganText.trim() !== (settings.sloganText ?? ""));

  if (!selectedId) return <p className="rounded-lg bg-mist px-4 py-3 text-[15px]">{t("boothNoEvents")}</p>;

  const saveSlogan = async () => {
    setSaving("busy");
    const result = await saveBoothSettings({ eventId: selectedId, sloganKey, sloganText: sloganKey === "custom" ? sloganText : "" }).catch(() => ({ ok: false }));
    setSaving(result.ok ? "saved" : "error");
    if (result.ok) router.refresh();
  };

  const take = async (file: File) => {
    setState("busy");
    setError(null);
    try {
      const picture = await downscaleToJpeg(file, 2000);
      const path = `${selectedId}/${crypto.randomUUID()}.jpg`;
      const { error: uploadError } = await createClient().storage.from(PHOTO_BUCKET).upload(path, picture, { contentType: "image/jpeg" });
      if (uploadError) throw uploadError;
      const result = await recordEventPhoto({ eventId: selectedId, path, isMinor: child });
      if (!result.ok || !result.code || !result.id) throw new Error(result.error ?? "server");
      setShown({ id: result.id, code: result.code, opened: false, fresh: true });
      setChild(false);
      router.refresh();
    } catch (cause) {
      const why = describeUploadError(cause);
      setError(why.key === "uploadFailed" ? t(why.key, { detail: why.detail }) : t(why.key));
    } finally {
      setState("idle");
      if (camera.current) camera.current.value = "";
    }
  };

  const remove = async (photo: BoothPhoto) => {
    if (!window.confirm(t("boothDeleteConfirm"))) return;
    const result = await deleteEventPhoto({ id: photo.id }).catch(() => ({ ok: false }));
    if (result.ok) {
      if (shown?.id === photo.id) setShown(null);
      router.refresh();
    } else {
      setError(t("boothDeleteFailed"));
    }
  };

  // Moving on keeps the photograph, scanned or not: it stays in the list below, where its code can be shown again.
  const next = () => {
    setShown(null);
    setNameText("");
    setNameNote(null);
  };

  // Putting photographs in the event's public gallery without a scan: one, or all that are not there yet.
  // The server works through a few at a time, so this asks again until none are left.
  const addToGallery = async (ids: string[]) => {
    if (adding || ids.length === 0) return;
    if (ids.length > 1 && !window.confirm(t("boothGalleryConfirm", { count: ids.length }))) return;
    setGalleryNote(null);
    setAdding({ done: 0, total: ids.length });
    let done = 0;
    let failed = false;
    for (let round = 0; round < 200; round += 1) {
      const result = await addPhotosToGallery({ eventId: selectedId, ids }).catch(() => null);
      if (!result?.ok) {
        failed = true;
        break;
      }
      done += result.published;
      setAdding({ done, total: ids.length });
      if (result.remaining === 0 || result.published === 0) break;
    }
    setAdding(null);
    setGalleryNote(failed || done === 0 ? { text: t("boothGalleryFailed"), failed: true } : { text: t("boothGalleryAdded", { count: done }), failed: false });
    router.refresh();
  };

  const sendAlbum = async () => {
    if (!window.confirm(t("boothAlbumConfirm", { count: album?.waiting ?? 0 }))) return;
    setSendingAlbum(true);
    const result = await sendAlbumNow({ eventId: selectedId }).catch(() => null);
    setSendingAlbum(false);
    setAlbumNote(!result?.ok ? t("boothAlbumFailed") : result.notReady ? t("boothAlbumNotReady") : t("boothAlbumSentNow", { count: result.sent }));
    router.refresh();
  };
  const copyAlbum = async () => {
    if (!album) return;
    await navigator.clipboard.writeText(album.url).then(() => setAlbumNote(t("boothAlbumCopied")), () => setAlbumNote(album.url));
  };
  // Naming who is in the photograph on screen: a name from the guest list, as many as are in the picture.
  const shownPhoto = shown ? (photos.find((photo) => photo.id === shown.id) ?? null) : null;
  const name = async (photoId: string, registrationId: string, named: boolean) => {
    const result = await setPhotoPerson({ photoId, registrationId, named }).catch(() => ({ ok: false }));
    setNameNote(result.ok ? null : t("boothPeopleFailed"));
    if (result.ok) router.refresh();
  };
  const addName = async () => {
    if (!shown || !guests) return;
    const guest = findGuest(nameText, guests);
    if (!guest) {
      setNameNote(t("boothPeopleNoMatch"));
      return;
    }
    setNameText("");
    await name(shown.id, guest.id, true);
  };

  // Requests to take a photograph down come first: they are waiting on staff.
  const listed = [...photos].sort((a, b) => Number(b.removalRequested) - Number(a.removalRequested));
  const requests = photos.filter((photo) => photo.removalRequested).length;
  // Not in the gallery yet, and allowed there: a child's photograph never is.
  const outside = photos.filter((photo) => !photo.inGallery && !photo.isMinor);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <label htmlFor="boothEvent" className="text-[14px] font-semibold">{t("boothEvent")}</label>
        <select id="boothEvent" value={selectedId} onChange={(e) => router.push(`?event=${e.target.value}`)} className={fieldClass}>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name} · {day.format(new Date(event.starts_at))}
            </option>
          ))}
        </select>
      </div>

      {!ready ? (
        <p role="alert" className="rounded-lg bg-sand px-4 py-3 text-[15px] leading-relaxed">{t("boothNotReady")}</p>
      ) : (
        <>
          <fieldset className="rounded-lg bg-mist px-4 py-4">
            <legend className="px-1 text-[14px] font-semibold">{t("boothSlogan")}</legend>
            <p className="text-[14px] leading-relaxed text-black/60">{t("boothSloganHint")}</p>
            <div className="mt-3 space-y-2">
              {SLOGAN_KEYS.map((key) => (
                <label key={key} className="flex cursor-pointer items-center gap-2.5 text-[15.5px]">
                  <input type="radio" name="boothSlogan" checked={sloganKey === key} onChange={() => { setSloganKey(key); setSaving("idle"); }} className="h-4 w-4 accent-sea" />
                  {tPhoto(`slogan.${key}`)}
                </label>
              ))}
              <label className="flex cursor-pointer items-center gap-2.5 text-[15.5px]">
                <input type="radio" name="boothSlogan" checked={sloganKey === "custom"} onChange={() => { setSloganKey("custom"); setSaving("idle"); }} className="h-4 w-4 accent-sea" />
                {t("boothSloganCustom")}
              </label>
              {sloganKey === "custom" ? (
                <div>
                  <input
                    type="text"
                    value={sloganText}
                    maxLength={SLOGAN_MAX}
                    onChange={(e) => { setSloganText(e.target.value); setSaving("idle"); }}
                    aria-label={t("boothSloganCustom")}
                    placeholder={tPhoto("slogan.run")}
                    className={`${fieldClass} bg-paper`}
                  />
                  <p className="mt-1 text-[13.5px] text-black/55">{t("boothSloganCustomHint", { count: SLOGAN_MAX - sloganText.length })}</p>
                </div>
              ) : null}
            </div>
            {dirty || saving !== "idle" ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" disabled={saving === "busy" || !customOk || !dirty} onClick={() => void saveSlogan()} className="rounded-lg bg-ink px-4 py-2.5 text-[14.5px] font-bold text-paper disabled:opacity-60">
                  {t("boothSloganSave")}
                </button>
                {saving === "saved" ? <span role="status" className="text-[14px] text-sea">{t("boothSaved")}</span> : null}
                {saving === "error" ? <span role="alert" className="text-[14px] font-semibold text-red-dark">{t("boothSaveFailed")}</span> : null}
              </div>
            ) : null}
          </fieldset>

          <section className="rounded-lg bg-mist px-4 py-4">
            <p className="text-[14px] font-semibold">{t("boothTakeTitle")}</p>
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void take(file);
              }}
            />
            <button
              type="button"
              disabled={state === "busy"}
              onClick={() => camera.current?.click()}
              className="mt-3 w-full rounded-lg bg-red px-6 py-4 text-[17px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60"
            >
              {state === "busy" ? t("boothSending") : t("boothTake")}
            </button>
            <p className="mt-3 text-[14px] leading-relaxed text-black/65">{t("boothAutoGallery")}</p>
            <label className="mt-2 flex cursor-pointer items-start gap-2.5 text-[15px] leading-snug">
              <input type="checkbox" checked={child} onChange={(event) => setChild(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-sea" />
              {t("boothChild")}
            </label>
          </section>

          <dialog
            ref={overlay}
            aria-label={t("boothScanTitle")}
            onClose={next}
            onCancel={(event) => {
              event.preventDefault();
              next();
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) next();
            }}
            className="m-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-md overflow-y-auto rounded-lg bg-paper p-0 text-black shadow-none ring-[100vmax] ring-ink/60"
          >
            {shown ? (
              <div aria-live="polite" className="px-4 pb-5 pt-3 text-center">
                <div className="flex items-center justify-between gap-3">
                  <p className="type-eyebrow text-sea/80">{t("boothScanTitle")}</p>
                  <button type="button" onClick={next} aria-label={t("boothClose")} title={t("boothClose")} className="flex h-10 w-10 items-center justify-center rounded-lg bg-mist text-[20px] leading-none hover:bg-mist-2">
                    ×
                  </button>
                </div>
                <div className="mt-2 flex justify-center">
                  <QrImage value={`${linkBase}${shown.code}`} alt={t("boothScanAlt")} size={260} />
                </div>
                {shown.opened ? (
                  <p role="status" className="mt-3 text-[16px] font-bold text-sea">✓ {t("boothOpened")}</p>
                ) : (
                  <>
                    <p className="mt-3 text-[15px] leading-relaxed text-black/70">{t("boothScanHint")}</p>
                    <p role="status" className="mt-1 text-[14px] text-black/55">{t("boothWaiting")} {t("boothUnopenedNote")}</p>
                  </>
                )}
                {/* the gallery: there already, or one tap away without a scan */}
                {shownPhoto ? (
                  <div className="mt-4 rounded-lg bg-mist px-3 py-3 text-left text-[14.5px]">
                    {shownPhoto.isMinor ? (
                      <p className="text-black/70">{t("boothGalleryChild")}</p>
                    ) : shownPhoto.inGallery ? (
                      <p className="font-semibold text-sea">✓ {t("boothGalleryIn")}</p>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-black/70">{t("boothGalleryNotYet")}</p>
                        <button type="button" disabled={Boolean(adding)} onClick={() => void addToGallery([shown.id])} className="rounded-lg bg-ink px-4 py-2.5 text-[14.5px] font-bold text-paper disabled:opacity-50">
                          {adding ? t("boothSending") : t("boothGalleryAddOne")}
                        </button>
                      </div>
                    )}
                    {galleryNote?.failed ? <p role="alert" className="mt-1.5 font-semibold text-red-dark">{galleryNote.text}</p> : null}
                  </div>
                ) : null}
                {guests && guests.length > 0 ? (
                  <div className="mt-5 border-t-[0.5px] border-line pt-4 text-left">
                    <p className="text-[15px] font-bold">{t("boothPeopleTitle")}</p>
                    <p className="mt-0.5 text-[14px] leading-relaxed text-black/60">{t("boothPeopleHint")}</p>
                    {shownPhoto && shownPhoto.people.length > 0 ? (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {shownPhoto.people.map((person) => (
                          <li key={person.id} className="inline-flex items-center gap-1 rounded-lg bg-paper py-1 pl-3 pr-1 text-[14.5px] font-semibold">
                            {person.label}
                            <button type="button" onClick={() => void name(shown.id, person.id, false)} aria-label={t("boothPeopleRemove", { name: person.label })} title={t("boothPeopleRemove", { name: person.label })} className="flex h-7 w-7 items-center justify-center rounded-md text-[16px] leading-none hover:bg-mist-2 hover:text-red-dark">
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void addName();
                      }}
                    >
                      <input
                        list="boothGuests"
                        value={nameText}
                        onChange={(event) => {
                          setNameText(event.target.value);
                          setNameNote(null);
                        }}
                        placeholder={t("boothPeoplePlaceholder")}
                        aria-label={t("boothPeoplePlaceholder")}
                        autoComplete="off"
                        className={`${fieldClass} mt-0 min-w-0 flex-1`}
                      />
                      <datalist id="boothGuests">
                        {guests.map((guest) => (
                          <option key={guest.id} value={guest.label} />
                        ))}
                      </datalist>
                      <button type="submit" disabled={!nameText.trim()} className="shrink-0 rounded-lg bg-ink px-5 text-[15px] font-bold text-paper disabled:opacity-40">
                        {t("boothPeopleAdd")}
                      </button>
                    </form>
                    {nameNote ? <p role="alert" className="mt-1.5 text-[14px] font-semibold text-red-dark">{nameNote}</p> : null}
                  </div>
                ) : null}
                <button type="button" onClick={next} className="mt-4 w-full rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark">
                  {shown.fresh ? t("boothNext") : t("boothClose")}
                </button>
              </div>
            ) : null}
          </dialog>
          {error ? <p role="alert" className="text-[14.5px] font-semibold text-red-dark">{error}</p> : null}

          {album ? (
            <section className="rounded-lg bg-mist px-4 py-4">
              <p className="text-[15.5px] font-bold">{t("boothAlbumTitle")}</p>
              <p className="mt-1 text-[14.5px] leading-relaxed text-black/70">{t("boothAlbumBody")}</p>
              <p className="mt-2 text-[14.5px] text-black/70">{t("boothAlbumCounts", { waiting: album.waiting, sent: album.sent })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={sendingAlbum || album.waiting === 0} onClick={() => void sendAlbum()} className="rounded-lg bg-red px-5 py-2.5 text-[15px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-50">
                  {sendingAlbum ? t("boothSending") : t("boothAlbumSend")}
                </button>
                <a href={album.url} target="_blank" rel="noopener" className="rounded-lg bg-paper px-4 py-2.5 text-[15px] font-semibold transition-colors hover:bg-mist-2">{t("boothAlbumOpen")} ↗</a>
                <button type="button" onClick={() => void copyAlbum()} className="rounded-lg bg-paper px-4 py-2.5 text-[15px] font-semibold transition-colors hover:bg-mist-2">{t("boothAlbumCopy")}</button>
              </div>
              {albumNote ? <p role="status" className="mt-2 break-all text-[14.5px] text-sea">{albumNote}</p> : null}
            </section>
          ) : null}

          <section>
            <h2 className="type-display text-xl">{t("boothTaken", { count: photos.length })}</h2>
            {requests > 0 ? <p role="status" className="mt-2 rounded-lg bg-red px-4 py-3 text-[15px] font-bold text-paper">{t("boothRemovalRequests", { count: requests })}</p> : null}
            {outside.length > 0 ? (
              <div className="mt-3 rounded-lg bg-mist px-4 py-3.5">
                <p className="text-[14.5px] leading-relaxed text-black/75">
                  <span className="font-bold text-black">{t("boothGalleryOutside", { count: outside.length })}</span> {t("boothGalleryHint")}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  <button type="button" disabled={Boolean(adding)} onClick={() => void addToGallery(outside.map((photo) => photo.id))} className="rounded-lg bg-ink px-4 py-2.5 text-[14.5px] font-bold text-paper disabled:opacity-50">
                    {t("boothGalleryAddAll")}
                  </button>
                  {adding ? <span role="status" className="font-mono text-[14px] tabular-nums text-black/70">{t("boothGalleryAdding", { done: adding.done, total: adding.total })}</span> : null}
                </div>
              </div>
            ) : null}
            {galleryNote && !adding ? (
              <p role={galleryNote.failed ? "alert" : "status"} className={`mt-2 text-[14.5px] font-semibold ${galleryNote.failed ? "text-red-dark" : "text-sea"}`}>{galleryNote.text}</p>
            ) : null}
            {photos.length === 0 ? (
              <p className="mt-2 text-[15px] text-black/60">{t("boothNone")}</p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {listed.map((photo) => (
                  <li key={photo.id} className={`rounded-lg p-2 ${photo.removalRequested ? "bg-mist-2 ring-2 ring-inset ring-red" : "bg-mist"}`}>
                    {photo.url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL from a private bucket
                      <img src={photo.url} alt="" loading="lazy" className="aspect-[3/4] w-full rounded-lg bg-mist-2 object-cover" />
                    ) : (
                      <div className="aspect-[3/4] w-full rounded-lg bg-mist-2" />
                    )}
                    <p className="mt-2 font-mono text-[14px] tabular-nums text-black/70">
                      {time.format(new Date(photo.createdAt))}
                      <span className="ml-2 text-black/55">· {photo.isMinor ? t("boothMinorTag") : photo.inGallery ? t("boothTagGallery") : photo.opened ? "✓" : t("boothTagUnopened")}</span>
                    </p>
                    {photo.removalRequested ? <p className="mt-1 text-[14px] font-bold text-red-dark">{t("boothTagRemoval")}</p> : null}
                    {photo.people.length > 0 ? <p className="mt-1 truncate text-[14px] font-semibold" title={photo.people.map((person) => person.label).join(", ")}>{photo.people.map((person) => person.label).join(", ")}</p> : null}
                    <div className="mt-1.5 flex gap-1.5">
                      <button type="button" onClick={() => { setGalleryNote(null); setShown({ id: photo.id, code: photo.code, opened: photo.opened, fresh: false }); }} className="flex-1 rounded-lg bg-paper px-2 py-2 text-[14px] font-semibold hover:bg-mist-2">
                        {guests && guests.length > 0 ? t("boothShowQrNames") : t("boothShowQr")}
                      </button>
                      <button type="button" onClick={() => void remove(photo)} aria-label={t("boothDelete")} title={t("boothDelete")} className="rounded-lg bg-paper px-3 py-2 text-[16px] leading-none hover:bg-mist-2 hover:text-red-dark">
                        ×
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
