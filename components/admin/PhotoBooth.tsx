"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { deleteEventPhoto, leavePhoto, photoWasOpened, recordEventPhoto, saveBoothSettings } from "@/app/[locale]/admin/(protected)/dogadjaji/foto/actions";
import { QrImage } from "@/components/QrImage";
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
  /** A short-lived signed URL for the thumbnail; null when the object is gone. */
  url: string | null;
}

const fieldClass = "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea";

/**
 * The booth as a volunteer uses it on a phone, top to bottom: the event,
 * its slogan, one big button for the camera, then the QR code for the
 * person just photographed. Nobody ticks an agreement: the scan is the
 * agreement, and a photograph nobody scans is removed on moving on.
 */
export function PhotoBooth({
  events,
  selectedId,
  settings,
  photos,
  ready,
  linkBase,
}: {
  events: BoothEvent[];
  selectedId: string | null;
  settings: BoothSettings;
  photos: BoothPhoto[];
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
  const [isMinor, setIsMinor] = useState(false);
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);
  /** The photograph whose code is on screen: the one just taken, or one reopened from the list. */
  const [shown, setShown] = useState<{ id: string; code: string; opened: boolean } | null>(null);

  // While a code is on screen, ask now and then whether it has been scanned, so the volunteer sees it land.
  const waitingFor = shown && !shown.opened ? shown.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      const status = await photoWasOpened({ id: waitingFor }).catch(() => null);
      if (!alive || !status) return;
      if (status.gone) setShown((current) => (current?.id === waitingFor ? null : current));
      else if (status.opened) setShown((current) => (current?.id === waitingFor ? { ...current, opened: true } : current));
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [waitingFor]);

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
      const result = await recordEventPhoto({ eventId: selectedId, path, isMinor });
      if (!result.ok || !result.code || !result.id) throw new Error(result.error ?? "server");
      setShown({ id: result.id, code: result.code, opened: false });
      setIsMinor(false);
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

  // Moving on: a photograph nobody scanned goes (the server decides, from whether the page was opened).
  const next = async () => {
    const leaving = shown;
    setShown(null);
    if (!leaving) return;
    const result = await leavePhoto({ id: leaving.id }).catch(() => ({ removed: false }));
    if (result.removed) router.refresh();
  };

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

          {shown ? (
            <section aria-live="polite" className="rounded-lg bg-mist px-4 py-5 text-center">
              <p className="type-eyebrow text-sea/80">{t("boothScanTitle")}</p>
              <div className="mt-3 flex justify-center">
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
              <button type="button" onClick={() => void next()} className="mt-4 rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark">
                {t("boothNext")}
              </button>
            </section>
          ) : (
            <section className="rounded-lg bg-mist px-4 py-4">
              <p className="text-[14px] font-semibold">{t("boothTakeTitle")}</p>
              <label className="mt-3 flex items-start gap-2.5 text-[15.5px]">
                <input type="checkbox" checked={isMinor} onChange={(e) => setIsMinor(e.target.checked)} className="mt-0.5 h-5 w-5 accent-sea" />
                <span>{t("boothMinor")}</span>
              </label>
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
                className="mt-4 w-full rounded-lg bg-red px-6 py-4 text-[17px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60"
              >
                {state === "busy" ? t("boothSending") : t("boothTake")}
              </button>
            </section>
          )}
          {error ? <p role="alert" className="text-[14.5px] font-semibold text-red-dark">{error}</p> : null}

          <section>
            <h2 className="type-display text-xl">{t("boothTaken", { count: photos.length })}</h2>
            {photos.length === 0 ? (
              <p className="mt-2 text-[15px] text-black/60">{t("boothNone")}</p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((photo) => (
                  <li key={photo.id} className="rounded-lg bg-mist p-2">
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
                    <div className="mt-1.5 flex gap-1.5">
                      <button type="button" onClick={() => { setShown({ id: photo.id, code: photo.code, opened: photo.opened }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="flex-1 rounded-lg bg-paper px-2 py-2 text-[14px] font-semibold hover:bg-mist-2">
                        {t("boothShowQr")}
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
