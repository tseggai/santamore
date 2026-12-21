"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export interface GalleryImage {
  id: string;
  src: string;
  caption: string | null;
  credit: string | null;
  eventSlug: string | null;
  eventName: string | null;
  year: number | null;
}

export interface GalleryLabels {
  filterAll: string;
  credit: string;
  close: string;
  prev: string;
  next: string;
  counter: string; // "{current} / {total}" pre-formatted pattern with {current}/{total}
}

const overlayButton =
  "flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-[26px] leading-none text-paper hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper";

/**
 * The picture is fitted whole inside its box, so the box is larger than the
 * picture: was this point on the bars beside it, not on the picture itself?
 */
function besidePhoto(img: HTMLImageElement | null, x: number, y: number) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return true;
  if (getComputedStyle(img).objectFit === "cover") return false; // it covers its box: nothing is beside it
  const box = img.getBoundingClientRect();
  const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
  const width = img.naturalWidth * scale;
  const height = img.naturalHeight * scale;
  const left = box.left + (box.width - width) / 2;
  const top = box.top + (box.height - height) / 2;
  return x < left || x > left + width || y < top || y > top + height;
}

/**
 * Filterable grid + hand-built photo viewer (brief §12: keyboard, swipe,
 * lazy — no library). The viewer is the whole screen and nothing but the
 * photo: the count, close and the two arrows sit on it. The photos are one
 * strip the finger scrolls sideways, a photo at a time, as in a phone's
 * own photo app; the browser does the following and the settling, so it
 * stays smooth. A portrait photo on an upright screen fills the height,
 * trimmed at the sides; any other is shown whole. A tap on the photo puts
 * the controls away and brings them back. A pull down, Esc or a click
 * beside the photo closes it; the arrow keys step. With
 * prefers-reduced-motion a step is a cut.
 */
export function GalleryGrid({
  images,
  labels,
}: {
  images: GalleryImage[];
  labels: GalleryLabels;
}) {
  const [filter, setFilter] = useState<string>("all");
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Only the photo: the count, close and the arrows are put away by a tap on it.
  const [bare, setBare] = useState(false);
  // Width over height of each photo once it has loaded, and of the screen it is shown on.
  const [shapes, setShapes] = useState<Record<string, number>>({});
  const [screenShape, setScreenShape] = useState<number | null>(null);

  // One filter chip per event (ordered by year desc), plus "all".
  const filters = useMemo(() => {
    const seen = new Map<string, { slug: string; label: string; year: number }>();
    for (const image of images) {
      if (image.eventSlug && image.eventName && !seen.has(image.eventSlug)) {
        seen.set(image.eventSlug, {
          slug: image.eventSlug,
          label: image.year ? `${image.eventName} · ${image.year}` : image.eventName,
          year: image.year ?? 0,
        });
      }
    }
    return [...seen.values()].sort((a, b) => b.year - a.year);
  }, [images]);

  const visible = useMemo(
    () => (filter === "all" ? images : images.filter((i) => i.eventSlug === filter)),
    [images, filter],
  );

  const close = useCallback(() => {
    setOpenIndex(null);
    lastTriggerRef.current?.focus();
  }, []);

  /** Slide to a neighbour; the strip's own scrolling moves the photo and reports where it settled. */
  const step = useCallback((delta: number) => {
    const strip = stripRef.current;
    if (!strip) return;
    const target = Math.round(strip.scrollLeft / strip.clientWidth) + delta;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: target * strip.clientWidth, behavior: reduced ? "auto" : "smooth" });
  }, []);

  // Keyboard: Esc closes, arrows navigate. Bound only while open.
  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") step(1);
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "Tab") setBare(false); // the controls are there for whoever goes looking for them
    };
    window.addEventListener("keydown", onKey);
    dialogRef.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [openIndex === null, close, step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open on the photo that was tapped, and stay on it when the screen turns.
  const shown = useRef(0);
  shown.current = openIndex ?? 0;
  useLayoutEffect(() => {
    if (openIndex === null) return;
    const strip = stripRef.current;
    if (!strip) return;
    const align = () => {
      strip.scrollLeft = shown.current * strip.clientWidth;
    };
    align();
    window.addEventListener("resize", align);
    const observer = new ResizeObserver(() => {
      if (strip.clientHeight > 0) setScreenShape(strip.clientWidth / strip.clientHeight);
    });
    observer.observe(strip);
    return () => {
      window.removeEventListener("resize", align);
      observer.disconnect();
    };
  }, [openIndex === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = openIndex === null ? null : visible[openIndex];
  const chrome = `transition-[opacity,background-color] duration-200 motion-reduce:transition-none ${bare ? "pointer-events-none opacity-0" : "opacity-100"}`;

  return (
    <div>
      {filters.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group">
          {[{ slug: "all", label: labels.filterAll, year: 0 }, ...filters].map((f) => (
            <button
              key={f.slug}
              type="button"
              aria-pressed={filter === f.slug}
              onClick={() => {
                setFilter(f.slug);
                setOpenIndex(null);
              }}
              className={
                filter === f.slug
                  ? "rounded-full bg-sea px-4 py-1.5 text-[13.5px] font-semibold text-paper"
                  : "rounded-full border-[1.5px] border-line px-4 py-1.5 text-[13.5px] font-semibold text-black/70 hover:border-sea hover:text-sea"
              }
            >
              {f.label}
            </button>
          ))}
        </div>
      ) : null}

      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {visible.map((image, index) => (
          <li key={image.id}>
            <button
              type="button"
              onClick={(event) => {
                lastTriggerRef.current = event.currentTarget;
                setBare(false);
                setOpenIndex(index);
              }}
              className="group block w-full overflow-hidden rounded-brand bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sea"
              aria-label={image.caption ?? image.eventName ?? undefined}
            >
              <Image
                src={image.src}
                alt={image.caption ?? ""}
                width={480}
                height={360}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover transition-opacity group-hover:opacity-90"
              />
            </button>
          </li>
        ))}
      </ul>

      {current && openIndex !== null ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={current.caption ?? current.eventName ?? undefined}
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-black outline-none"
        >
          <div
            ref={stripRef}
            className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onScroll={(event) => {
              const strip = event.currentTarget;
              if (strip.clientWidth === 0) return;
              const index = Math.min(visible.length - 1, Math.max(0, Math.round(strip.scrollLeft / strip.clientWidth)));
              if (index !== openIndex) setOpenIndex(index);
            }}
            onTouchStart={(event) => {
              const touch = event.touches.length === 1 ? event.touches[0] : null;
              touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              const end = event.changedTouches[0];
              if (!start || !end) return;
              const down = end.clientY - start.y;
              // A pull down puts the photo away, as it does in a phone's photo app.
              if (down > 90 && down > Math.abs(end.clientX - start.x) * 2) close();
            }}
          >
            {visible.map((image, index) => (
              <div
                key={image.id}
                className="relative h-full w-full shrink-0 snap-center snap-always"
                // A click beside the photo closes the viewer; one on the photo puts the controls away, or brings them back.
                onClick={(event) => {
                  if (besidePhoto(event.currentTarget.querySelector("img"), event.clientX, event.clientY)) close();
                  else setBare((hidden) => !hidden);
                }}
              >
                {/* only the photo on screen and its two neighbours are loaded */}
                {Math.abs(index - openIndex) <= 1 ? (
                  // A portrait photo on a screen narrower than it fills the height and loses a little at the sides;
                  // any other is as large as the screen takes it whole (a landscape one edge to edge).
                  <Image
                    src={image.src}
                    alt={image.caption ?? ""}
                    fill
                    sizes="100vw"
                    priority={index === openIndex}
                    loading={index === openIndex ? undefined : "eager"}
                    draggable={false}
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (naturalWidth && naturalHeight) setShapes((known) => (known[image.id] ? known : { ...known, [image.id]: naturalWidth / naturalHeight }));
                    }}
                    className={`select-none ${
                      shapes[image.id] !== undefined && shapes[image.id] < 1 && screenShape !== null && screenShape < shapes[image.id] ? "object-cover" : "object-contain"
                    }`}
                  />
                ) : null}
              </div>
            ))}
          </div>

          {/* on the photo: where we are, the way out, and a step either way */}
          <span
            aria-live="polite"
            className={`pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full bg-black/45 px-3 py-1.5 font-mono text-[14px] tabular-nums text-paper ${chrome}`}
          >
            {labels.counter
              .replace("{current}", String(openIndex + 1))
              .replace("{total}", String(visible.length))}
          </span>
          <button
            type="button"
            onClick={close}
            aria-label={labels.close}
            className={`${overlayButton} ${chrome} absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))]`}
          >
            ×
          </button>
          {openIndex > 0 ? (
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label={labels.prev}
              className={`${overlayButton} ${chrome} absolute left-2 top-1/2 -translate-y-1/2`}
            >
              ‹
            </button>
          ) : null}
          {openIndex < visible.length - 1 ? (
            <button
              type="button"
              onClick={() => step(1)}
              aria-label={labels.next}
              className={`${overlayButton} ${chrome} absolute right-2 top-1/2 -translate-y-1/2`}
            >
              ›
            </button>
          ) : null}
          {current.credit ? (
            <p className={`pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 rounded-full bg-black/45 px-3 py-1.5 text-[14px] text-paper ${chrome}`}>
              {labels.credit} {current.credit}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
