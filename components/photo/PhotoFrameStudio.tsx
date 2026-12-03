"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { deleteMyPhoto } from "@/app/[locale]/(site)/foto/actions";
import { Link } from "@/i18n/navigation";
import { FRAME_DESIGNS, FRAME_SHAPES, type FrameDesign, type FrameShape } from "@/lib/photo-booth";
import { FRAME_LOGOS, drawFrame, type FrameFonts } from "@/lib/photo-frame";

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

/**
 * The person's own page for a booth photograph: the picture in a Santamore
 * frame, three designs and two shapes to choose from, then share, download
 * or delete. The frame is drawn here in the browser, so changing the design
 * is instant and what is shared is exactly what is shown.
 */
export function PhotoFrameStudio({
  code,
  slogan,
  eventLine,
  eventName,
  eventHref,
}: {
  code: string;
  slogan: string;
  eventLine: string;
  eventName: string;
  /** The event's public page, when it has one. */
  eventHref: string | null;
}) {
  const t = useTranslations("photo");
  const locale = useLocale();
  const [design, setDesign] = useState<FrameDesign>("colour");
  const [shape, setShape] = useState<FrameShape>("story");
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "deleted">("loading");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const assets = useRef<{ photo: HTMLImageElement; logos: Record<FrameDesign, HTMLImageElement>; fonts: FrameFonts } | null>(null);
  const blob = useRef<Blob | null>(null);

  const render = useCallback(
    async (nextDesign: FrameDesign, nextShape: FrameShape) => {
      const loaded = assets.current;
      if (!loaded) return;
      const canvas = document.createElement("canvas");
      drawFrame(canvas, { photo: loaded.photo, logo: loaded.logos[nextDesign], design: nextDesign, shape: nextShape, slogan, eventLine, fonts: loaded.fonts, locale });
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
        const [photo, colour, white, icon, fonts] = await Promise.all([
          load(`/api/foto/${code}`),
          load(FRAME_LOGOS.colour.src),
          load(FRAME_LOGOS.white.src),
          load(FRAME_LOGOS.icon.src),
          siteFonts(`${slogan} ${eventLine}`),
        ]);
        if (!alive) return;
        assets.current = { photo, logos: { colour, white, icon }, fonts };
        await render("colour", "story");
        if (alive) setState("ready");
      } catch {
        if (alive) setState("missing");
      }
    })();
    return () => {
      alive = false;
    };
  }, [code, slogan, eventLine, render]);

  const choose = (nextDesign: FrameDesign, nextShape: FrameShape) => {
    setDesign(nextDesign);
    setShape(nextShape);
    setNote(null);
    void render(nextDesign, nextShape);
  };

  const fileName = `santamore-${code.toLowerCase()}-${shape}.jpg`;

  const share = async () => {
    const picture = blob.current;
    if (!picture) return;
    const file = new File([picture], fileName, { type: "image/jpeg" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: eventName, text: slogan });
        return;
      }
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as DOMException)?.name === "AbortError") return;
    }
    setNote(t("shareUnavailable"));
  };

  const remove = async () => {
    setBusy(true);
    const result = await deleteMyPhoto({ code }).catch(() => ({ ok: false }));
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
  const chip = (active: boolean) =>
    `rounded-lg px-4 py-2.5 text-[15px] font-semibold transition-colors ${active ? "bg-sea text-paper" : "bg-mist hover:bg-mist-2"}`;

  return (
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-start">
      <div className="flex justify-center rounded-lg bg-mist p-3">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a blob drawn in this browser; an <img> so a long press saves it
          <img src={url} alt={t("frameAlt", { slogan, event: eventName })} width={size.width} height={size.height} className="h-auto max-h-[70vh] w-auto max-w-full rounded-lg" />
        ) : (
          <div aria-busy className="aspect-[9/16] w-full max-w-[20rem] animate-pulse rounded-lg bg-mist-2 motion-reduce:animate-none" />
        )}
      </div>

      <div>
        <fieldset>
          <legend className="text-[14px] font-semibold">{t("designLabel")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {FRAME_DESIGNS.map((key) => (
              <button key={key} type="button" aria-pressed={design === key} onClick={() => choose(key, shape)} className={chip(design === key)}>
                {t(`design.${key}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-4">
          <legend className="text-[14px] font-semibold">{t("shapeLabel")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(FRAME_SHAPES) as FrameShape[]).map((key) => (
              <button key={key} type="button" aria-pressed={shape === key} onClick={() => choose(design, key)} className={chip(shape === key)}>
                {t(`shape.${key}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-6 flex flex-col gap-2">
          <button type="button" disabled={!url} onClick={() => void share()} className="rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
            {t("share")}
          </button>
          {url ? (
            <a href={url} download={fileName} className="rounded-lg bg-mist px-6 py-3.5 text-center text-[16px] font-semibold transition-colors hover:bg-mist-2">
              {t("download")}
            </a>
          ) : null}
        </div>
        {note ? <p role="status" className="mt-3 text-[14px] leading-relaxed text-black/70">{note}</p> : null}
        <p className="mt-3 text-[14px] leading-relaxed text-black/60">{t("privateNote")}</p>

        {eventHref ? (
          <p className="mt-5 border-t-[0.5px] border-line pt-4 text-[15px]">
            <Link href={eventHref} className="font-semibold text-sea underline decoration-black/30 underline-offset-2 hover:text-sea-2">
              {eventName} →
            </Link>
          </p>
        ) : null}

        <div className="mt-5 border-t-[0.5px] border-line pt-4">
          {confirming ? (
            <div className="rounded-lg bg-mist px-4 py-3">
              <p className="text-[14.5px] font-semibold">{t("deleteConfirm")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg bg-ink px-4 py-2.5 text-[14.5px] font-bold text-paper disabled:opacity-60">
                  {t("deleteYes")}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg bg-paper px-4 py-2.5 text-[14.5px] font-semibold hover:bg-mist-2">
                  {t("deleteNo")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="text-[14.5px] font-semibold text-black/65 underline decoration-black/30 underline-offset-2 hover:text-red-dark">
              {t("delete")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
