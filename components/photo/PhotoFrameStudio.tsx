"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { deleteMyPhoto, deleteOwnAlbumPhoto, requestPhotoRemoval } from "@/app/[locale]/(site)/foto/actions";
import { Link } from "@/i18n/navigation";
import { FRAME_DESIGNS, FRAME_SHAPES, type FrameDesign, type FrameShape } from "@/lib/photo-booth";
import { FRAME_ART, drawFrame, type FrameArt, type FrameArtKey, type FrameFonts } from "@/lib/photo-frame";

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`could not load ${src}`));
    image.src = src;
  });
}

/** The site's two faces as the browser knows them, read from the variables next/font sets on <html>. */
async function siteFonts(sample: string): Promise<FrameFonts> {
  const style = getComputedStyle(document.documentElement);
  const body = `${style.getPropertyValue("--font-nunito").trim() || "sans-serif"}, sans-serif`;
  const display = `${style.getPropertyValue("--font-display-face").trim() || body}, ${body}`;
  // A canvas draws with what is loaded at that moment; ask for both before the first frame.
  await Promise.all([
    document.fonts.load(`400 60px ${display}`, sample),
    document.fonts.load(`600 30px ${body}`, sample),
    document.fonts.load(`800 60px ${body}`, sample),
  ]).catch(() => undefined);
  return { display, body };
}

/** What each frame looks like, small: the buttons show the frame, they do not name it. */
function DesignIcon({ design }: { design: FrameDesign }) {
  const photo = "#8FAAB5";
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true" className="h-12 w-9">
      {design === "white" ? (
        <>
          <rect x="1" y="1" width="22" height="30" rx="2.5" fill={photo} />
          <path d="M1 17h22v11.500a2.500 2.500 0 0 1-2.500 2.500h-17A2.500 2.500 0 0 1 1 28.500z" fill="#243B44" />
          <path d="M4 26.200 6 21.500l2.300-0.400-1.100 4.300z" fill="#fff" />
          <rect x="10" y="21.200" width="9" height="1.800" rx="0.900" fill="#fff" />
          <rect x="10" y="24.400" width="7" height="1.800" rx="0.900" fill="#fff" />
        </>
      ) : design === "icon" ? (
        <>
          <rect x="1" y="1" width="22" height="30" rx="2.5" fill={photo} />
          <path d="M1 18h22v10.500a2.500 2.500 0 0 1-2.500 2.500h-17A2.500 2.500 0 0 1 1 28.500z" fill="#F35353" />
          <path d="M4 27 6 22.300l2.300-0.400-1.100 4.300z" fill="#fff" />
          <rect x="10" y="22" width="9" height="1.800" rx="0.900" fill="#fff" />
          <rect x="10" y="25.200" width="7" height="1.800" rx="0.900" fill="#fff" />
        </>
      ) : (
        <>
          <rect x="1" y="1" width="22" height="30" rx="2.5" fill="#0E3A46" />
          <rect x="7.500" y="8" width="13" height="17" rx="0.800" fill="#fff" opacity="0.55" transform="rotate(10 14 16.500)" />
          <rect x="6.500" y="7.500" width="13" height="17" rx="0.800" fill="#fff" transform="rotate(5 13 16)" />
          <rect x="7.800" y="8.800" width="10.400" height="11.500" fill={photo} transform="rotate(5 13 16)" />
          <path d="M2.500 8.400 5.300 4.300l3.400-0.600-1.500 5.700z" fill="#F35353" />
          <path d="M8.900 3l1.500 0.900-1.900 6.700-1.700-0.100z" fill="#fff" stroke="#000" strokeWidth="0.600" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** A post is squarer, a story is tall: the outline says which. */
function ShapeIcon({ shape }: { shape: FrameShape }) {
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true" className="h-12 w-9" fill="none" stroke="currentColor" strokeWidth="1.6">
      {shape === "story" ? <rect x="5.500" y="2" width="13" height="28" rx="2.500" /> : <rect x="3" y="7" width="18" height="20" rx="2.500" />}
    </svg>
  );
}

/** The Instagram glyph, drawn plainly: a rounded square, a lens, a dot. */
function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.200" />
      <circle cx="17.300" cy="6.700" r="0.600" fill="currentColor" />
    </svg>
  );
}

function SaveIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14" />
    </svg>
  );
}

/**
 * The person's own page for a booth photograph: the picture in a Santamore
 * frame, three designs and two shapes to choose from, then post, save or
 * delete. The frame is drawn here in the browser, so changing the design is
 * instant and what is posted is exactly what is shown.
 *
 * A web page cannot open Instagram or write its caption. Post hands the
 * picture to the phone's share sheet, where Instagram is, and copies the
 * caption so it can be pasted there. Save does the same on a phone, because
 * the sheet's "Save Image" is the only way into the photo library; elsewhere
 * it downloads the file.
 */
export function PhotoFrameStudio({
  code,
  slogan,
  eventLine,
  eventName,
  eventHref,
  inGallery,
  defaultCaption,
  album = null,
}: {
  /** The photograph's own code; in an album, a short name for the saved file. */
  code: string;
  slogan: string;
  eventLine: string;
  eventName: string;
  /** The event's public page, when it has one. */
  eventHref: string | null;
  /** The photograph is in the event's public gallery: the delete box says so. */
  inGallery: boolean;
  /** The caption copied on Post, ready to paste in Instagram: the slogan, the event and our handle. */
  defaultCaption: string;
  /**
   * Opened from an event's album, which everyone who came can see: the
   * picture is read through the album, and it cannot be deleted from here.
   * "Remove this photo" asks staff instead. With `ownEntry` the person was
   * named in the photograph and came through their own emailed link: they
   * delete it themselves.
   */
  album?: { code: string; photoId: string; requested: boolean; ownEntry?: string | null } | null;
}) {
  const t = useTranslations("photo");
  const locale = useLocale();
  const [design, setDesign] = useState<FrameDesign>("white");
  const [shape, setShape] = useState<FrameShape>("post");
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "deleted">("loading");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** "Caption copied": shown at the top of the screen, where the share sheet does not cover it. */
  const [copied, setCopied] = useState(false);
  const assets = useRef<{ photo: HTMLImageElement; art: FrameArt; fonts: FrameFonts } | null>(null);
  const blob = useRef<Blob | null>(null);

  const render = useCallback(
    async (nextDesign: FrameDesign, nextShape: FrameShape) => {
      const loaded = assets.current;
      if (!loaded) return;
      const canvas = document.createElement("canvas");
      drawFrame(canvas, { photo: loaded.photo, art: loaded.art, design: nextDesign, shape: nextShape, slogan, eventLine, fonts: loaded.fonts, locale });
      const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!picture) return;
      blob.current = picture;
      setUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return URL.createObjectURL(picture);
      });
    },
    [slogan, eventLine, locale],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const keys = Object.keys(FRAME_ART) as FrameArtKey[];
        const [photo, fonts, ...images] = await Promise.all([load(album ? `/api/album/${album.code}/${album.photoId}` : `/api/foto/${code}`), siteFonts(`${slogan} ${eventLine}`), ...keys.map((key) => load(FRAME_ART[key].src))]);
        if (!alive) return;
        assets.current = { photo, art: Object.fromEntries(keys.map((key, index) => [key, images[index]])) as FrameArt, fonts };
        await render("white", "post");
        if (alive) setState("ready");
      } catch {
        if (alive) setState("missing");
      }
    })();
    return () => {
      alive = false;
    };
  }, [code, album, slogan, eventLine, render]);

  const choose = (nextDesign: FrameDesign, nextShape: FrameShape) => {
    setDesign(nextDesign);
    setShape(nextShape);
    setNote(null);
    void render(nextDesign, nextShape);
  };

  const fileName = `santamore-${code.toLowerCase()}-${shape}.jpg`;

  const pictureFile = () => (blob.current ? new File([blob.current], fileName, { type: "image/jpeg" }) : null);
  const canHandOver = (file: File) => typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [file] }));
  const handOver = (file: File) =>
    navigator.share({ files: [file] }).catch((error: unknown) => {
      // Closing the share sheet is not a failure.
      if ((error as DOMException)?.name !== "AbortError") setNote(t("shareUnavailable"));
    });

  // Both calls are made in the tap itself: a browser refuses the clipboard and the share sheet once the tap has passed.
  const post = () => {
    const file = pictureFile();
    if (!file) return;
    setNote(null);
    navigator.clipboard?.writeText(defaultCaption).then(
      () => setCopied(true),
      () => undefined,
    );
    if (canHandOver(file)) void handOver(file);
    else setNote(t("shareUnavailable"));
  };

  const save = () => {
    const file = pictureFile();
    if (!file || !url) return;
    setNote(null);
    // On a phone a download lands in Files; the share sheet's "Save Image" puts it in the photo library.
    if (navigator.maxTouchPoints > 0 && canHandOver(file)) {
      void handOver(file);
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  // The notice stays long enough to be read beside the share sheet, then goes.
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 9000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const [asked, setAsked] = useState(Boolean(album?.requested));
  const askToRemove = async () => {
    if (!album) return;
    setBusy(true);
    const result = await requestPhotoRemoval({ album: album.code, photo: album.photoId }).catch(() => ({ ok: false }));
    setBusy(false);
    setConfirming(false);
    if (result.ok) setAsked(true);
    else setNote(t("removalFailed"));
  };

  const remove = async () => {
    setBusy(true);
    const result = await (album?.ownEntry
      ? deleteOwnAlbumPhoto({ album: album.code, photo: album.photoId, entry: album.ownEntry })
      : deleteMyPhoto({ code })
    ).catch(() => ({ ok: false }));
    setBusy(false);
    if (result.ok) {
      if (url) URL.revokeObjectURL(url);
      setUrl(null);
      setState("deleted");
    } else {
      setNote(t("deleteFailed"));
    }
  };

  if (state === "deleted") {
    return (
      <div className="rounded-lg bg-mist px-5 py-6">
        <p className="text-[16px] font-bold">{t("deletedTitle")}</p>
        <p className="mt-1 text-[15px] leading-relaxed text-black/70">{t("deletedBody")}</p>
      </div>
    );
  }
  if (state === "missing") {
    return (
      <div className="rounded-lg bg-mist px-5 py-6">
        <p className="text-[16px] font-bold">{t("missingTitle")}</p>
        <p className="mt-1 text-[15px] leading-relaxed text-black/70">{t("missingBody")}</p>
      </div>
    );
  }

  const size = FRAME_SHAPES[shape];
  const pick = (active: boolean) =>
    `flex h-16 w-[3.25rem] shrink-0 items-center justify-center rounded-lg transition-colors ${active ? "bg-mist-2 text-sea outline outline-2 -outline-offset-2 outline-sea" : "bg-mist text-black/55 hover:bg-mist-2"}`;

  return (
    <div>
      {copied ? (
        <p role="status" className="fixed inset-x-4 top-4 z-50 mx-auto max-w-sm rounded-lg bg-ink px-4 py-3 text-center text-[15.5px] font-semibold leading-snug text-paper">
          {t("captionCopied")}
        </p>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] sm:items-start">
        <div className="flex justify-center rounded-lg bg-mist p-3">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a blob drawn in this browser; an <img> so a long press saves it
            <img src={url} alt={t("frameAlt", { slogan, event: eventName })} width={size.width} height={size.height} className="h-auto max-h-[70vh] w-auto max-w-full rounded-lg" />
          ) : (
            <div aria-busy className="aspect-[4/5] w-full max-w-[24rem] animate-pulse rounded-lg bg-mist-2 motion-reduce:animate-none" />
          )}
        </div>

        <div>
          {/* frames on the left, shapes on the right: each button shows what it gives */}
          <div className="flex items-center justify-between gap-3">
            <div role="group" aria-label={t("designLabel")} className="flex gap-2">
              {FRAME_DESIGNS.map((key) => (
                <button key={key} type="button" aria-pressed={design === key} aria-label={t(`design.${key}`)} title={t(`design.${key}`)} onClick={() => choose(key, shape)} className={pick(design === key)}>
                  <DesignIcon design={key} />
                </button>
              ))}
            </div>
            <div role="group" aria-label={t("shapeLabel")} className="flex gap-2">
              {(Object.keys(FRAME_SHAPES) as FrameShape[]).map((key) => (
                <button key={key} type="button" aria-pressed={shape === key} aria-label={t(`shape.${key}`)} title={t(`shape.${key}`)} onClick={() => choose(design, key)} className={pick(shape === key)}>
                  <ShapeIcon shape={key} />
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-[4fr_1fr] gap-2">
            <button type="button" disabled={!url} onClick={post} className="flex h-14 items-center justify-center gap-2.5 rounded-lg bg-red px-6 text-[17px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
              <InstagramIcon />
              {t("post")}
            </button>
            <button type="button" disabled={!url} onClick={save} aria-label={t("download")} title={t("download")} className="flex h-14 items-center justify-center rounded-lg bg-mist transition-colors hover:bg-mist-2 disabled:opacity-60">
              <SaveIcon />
            </button>
          </div>
          {note ? <p role="status" className="mt-3 text-[14px] leading-relaxed text-black/70">{note}</p> : null}

          {eventHref ? (
            <p className="mt-5 border-t-[0.5px] border-line pt-4 text-[15px]">
              <Link href={eventHref} className="font-semibold text-sea underline decoration-black/30 underline-offset-2 hover:text-sea-2">
                {t("viewPhotos")} →
              </Link>
            </p>
          ) : null}
        </div>
      </div>

      {/* the way out, in plain sight. From an album, which is not the person's alone, it is a request to staff. */}
      {album && !album.ownEntry ? (
        <section className="mt-10 rounded-lg bg-mist p-5 sm:p-6">
          <h2 className="text-[16px] font-bold">{t("removalTitle")}</h2>
          {asked ? (
            <p role="status" className="mt-1 max-w-2xl text-[15px] leading-relaxed text-sea">{t("removalAsked")}</p>
          ) : (
            <>
              <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-black/70">{t("removalBody")}</p>
              {confirming ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void askToRemove()} className="inline-flex h-12 items-center justify-center rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
                    {t("removalYes")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="inline-flex h-12 items-center justify-center rounded-lg bg-paper px-6 text-[15.5px] font-semibold hover:bg-mist-2">
                    {t("deleteNo")}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirming(true)} className="mt-4 inline-flex h-12 items-center justify-center rounded-lg bg-paper px-6 text-[15.5px] font-bold transition-colors hover:bg-mist-2">
                  {t("removalAsk")}
                </button>
              )}
            </>
          )}
        </section>
      ) : (
        <section className="mt-10 rounded-lg bg-mist p-5 sm:p-6">
          <h2 className="text-[16px] font-bold">{t(album ? "ownDeleteTitle" : "deleteTitle")}</h2>
          <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-black/70">{t(album ? "ownDeleteBody" : inGallery ? "deleteBodyGallery" : "deleteBody")}</p>
          {confirming ? (
            <div className="mt-4">
              <p className="text-[14.5px] font-semibold">{t(album ? "ownDeleteConfirm" : "deleteConfirm")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void remove()} className="inline-flex h-12 items-center justify-center rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
                  {t("deleteYes")}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="inline-flex h-12 items-center justify-center rounded-lg bg-paper px-6 text-[15.5px] font-semibold hover:bg-mist-2">
                  {t("deleteNo")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="mt-4 inline-flex h-12 items-center justify-center rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark">
              {t(album ? "ownDeleteTitle" : "delete")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
