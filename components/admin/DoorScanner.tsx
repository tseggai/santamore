"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { scanEntry, setCheckedIn, type ScanResult } from "@/app/[locale]/admin/(protected)/prijave/actions";
import { arrivedCount, entryCodeFromScan, usedAt, type EntryPerson } from "@/lib/entry";
import { EVENT_TIME_ZONE } from "@/lib/events";
import { formatCents } from "@/lib/money";
import { htmlLang, type Locale } from "@/i18n/routing";

export interface DoorEvent {
  id: string;
  name: string;
  starts_at: string | null;
}

/** A QR code is read again only after this long, so one held in front of the camera is not scanned in a loop. */
const SAME_CODE_MS = 4000;
/** Frames are looked at about this often: enough to feel instant, light enough for a phone to keep up all evening. */
const SCAN_EVERY_MS = 160;

/**
 * The door, on a phone: the camera stays open and reads entry codes one
 * after another. A booking of one is let in by the scan itself; a party
 * comes up with its names, to let in whoever is there. Each result fills
 * the card under the camera in a colour that can be read at a glance:
 * in, already used, wrong event, cancelled, not one of ours.
 *
 * The browser's own QR reader is used where there is one; elsewhere
 * (Safari on an iPhone) a small reader is loaded the first time.
 */
export function DoorScanner({ events, selectedId, arrived, expected }: { events: DoorEvent[]; selectedId: string; arrived: number; expected: number }) {
  const t = useTranslations("admin");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const working = useRef(false);

  // `running` is the tap that starts the camera; `camera` is what came of it.
  const [running, setRunning] = useState(false);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "denied" | "none">("off");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState({ arrived, expected });
  const clock = new Intl.DateTimeFormat(htmlLang(locale), { hour: "2-digit", minute: "2-digit", timeZone: EVENT_TIME_ZONE });
  const time = (iso: string) => clock.format(new Date(iso));
  const money = (cents: number) => formatCents(cents, locale, { trimWholeCents: true });

  const take = useCallback(
    async (text: string) => {
      const code = entryCodeFromScan(text);
      const now = Date.now();
      const key = code ?? `?${text}`;
      if (working.current || (last.current.code === key && now - last.current.at < SAME_CODE_MS)) return;
      last.current = { code: key, at: now };
      if (!code) {
        setResult({ status: "notFound" });
        return;
      }
      working.current = true;
      const scanned = await scanEntry({ code, eventId: selectedId }).catch((): ScanResult => ({ status: "failed" }));
      working.current = false;
      last.current = { code: key, at: Date.now() };
      setResult(scanned);
      if (scanned.arrived !== undefined && scanned.expected !== undefined) setCount({ arrived: scanned.arrived, expected: scanned.expected });
      if (scanned.status === "checkedIn" && "vibrate" in navigator) navigator.vibrate(80);
    },
    [selectedId],
  );

  // The camera and the reading loop: started by a tap (browsers want one), stopped when the page is left.
  useEffect(() => {
    if (!running) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let alive = true;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera("none");
        setRunning(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      } catch (cause) {
        if (alive) {
          setCamera(cause instanceof DOMException && cause.name === "NotFoundError" ? "none" : "denied");
          setRunning(false);
        }
        return;
      }
      if (!alive || !video.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      setCamera("on");

      type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
      const Native = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = Native ? new Native({ formats: ["qr_code"] }) : null;
      const jsQR = native ? null : (await import("jsqr")).default;
      canvas.current ??= document.createElement("canvas");

      const read = async () => {
        const element = video.current;
        if (!alive || !element) return;
        if (element.readyState >= 2 && element.videoWidth > 0 && !working.current) {
          try {
            if (native) {
              const found = await native.detect(element);
              if (found[0]?.rawValue) void take(found[0].rawValue);
            } else if (jsQR && canvas.current) {
              // A frame no wider than 640 is plenty for our codes and keeps an older phone cool.
              const scale = Math.min(1, 640 / element.videoWidth);
              const width = Math.round(element.videoWidth * scale);
              const height = Math.round(element.videoHeight * scale);
              canvas.current.width = width;
              canvas.current.height = height;
              const context = canvas.current.getContext("2d", { willReadFrequently: true });
              if (context) {
                context.drawImage(element, 0, 0, width, height);
                const found = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" });
                if (found?.data) void take(found.data);
              }
            }
          } catch {
            // A frame that could not be read is simply skipped.
          }
        }
        timer = window.setTimeout(() => void read(), SCAN_EVERY_MS);
      };
      void read();
    };
    void start();

    return () => {
      alive = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [running, take]);

  const mark = async (ids: string[]) => {
    if (!result?.people) return;
    setBusy(true);
    const done = await setCheckedIn({ ids, present: true }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!done.ok) {
      setResult({ ...result, status: "failed" });
      return;
    }
    const at = new Date().toISOString();
    const people = result.people.map((person) => (ids.includes(person.id) && !person.checkedInAt ? { ...person, checkedInAt: at } : person));
    setResult({ ...result, people, status: people.every((person) => person.checkedInAt) ? "checkedIn" : "open" });
    setCount((current) => ({ ...current, arrived: current.arrived + ids.length }));
    router.refresh();
  };

  const people = result?.people ?? [];
  const waiting = people.filter((person) => !person.checkedInAt);
  const nameOf = (person: EntryPerson, index: number) => person.name ?? t("doorUnnamed", { number: index + 1 });
  const used = usedAt(people);
  const tone =
    result?.status === "checkedIn" ? "bg-sea text-paper" : result?.status === "open" ? "bg-mist-2" : result?.status === "used" || result?.status === "otherEvent" || result?.status === "cancelled" ? "bg-red text-paper" : "bg-ink text-paper";
  const headline =
    result?.status === "checkedIn"
      ? t("doorIn")
      : result?.status === "open"
        ? t("doorParty", { arrived: arrivedCount(people), count: people.length })
        : result?.status === "used"
          ? t("doorUsed", { time: used ? time(used) : "" })
          : result?.status === "otherEvent"
            ? t("doorOtherEvent", { event: result.eventName ?? "" })
            : result?.status === "cancelled"
              ? t("doorCancelled")
              : result?.status === "failed"
                ? t("doorFailed")
                : t("doorNotOurs");

  return (
    <div className="max-w-xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="min-w-0 flex-1">
          <span className="text-[14px] font-semibold">{t("doorEvent")}</span>
          <select value={selectedId} onChange={(event) => router.push(`?event=${event.target.value}`)} className="mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea">
            {events.map((event) => (
              <option key={event.id} value={event.id}>{event.name}</option>
            ))}
          </select>
        </label>
        <p className="rounded-lg bg-mist px-4 py-2.5 text-center">
          <span className="block font-mono text-[22px] font-bold leading-none tabular-nums">{count.arrived}/{count.expected}</span>
          <span className="mt-1 block text-[13.5px] text-black/60">{t("doorCount")}</span>
        </p>
      </div>

      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink">
        <video ref={video} playsInline muted className={`h-full w-full object-cover ${camera === "on" ? "" : "opacity-0"}`} />
        {camera === "on" ? (
          <span aria-hidden className="pointer-events-none absolute inset-[14%] rounded-lg border-2 border-paper/80" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-paper">
            {camera === "denied" || camera === "none" ? <p role="alert" className="text-[15px] leading-relaxed">{t(camera === "denied" ? "doorCameraDenied" : "doorCameraNone")}</p> : null}
            <button type="button" disabled={camera === "starting"} onClick={() => { setCamera("starting"); setRunning(true); }} className="rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
              {camera === "starting" ? t("doorStarting") : t("doorStart")}
            </button>
          </div>
        )}
      </div>

      <div aria-live="assertive" className="min-h-[5.5rem]">
        {result ? (
          <div className={`rounded-lg px-4 py-4 ${tone}`}>
            <p className="text-[19px] font-bold leading-snug">{headline}</p>
            {people.length > 0 && result.status !== "notFound" ? (
              <>
                <ul className={`mt-3 divide-y-[0.5px] ${result.status === "open" ? "divide-line" : "divide-paper/25"}`}>
                  {people.map((person, index) => (
                    <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block text-[16px] font-bold leading-snug">{nameOf(person, index)}</span>
                        {person.tierLabel ? <span className="block text-[14px] opacity-75">{person.tierLabel}</span> : null}
                      </span>
                      {person.checkedInAt ? (
                        <span className="shrink-0 text-[14.5px] font-semibold">✓ {time(person.checkedInAt)}</span>
                      ) : result.status === "open" ? (
                        <button type="button" disabled={busy} onClick={() => void mark([person.id])} className="shrink-0 rounded-lg bg-paper px-4 py-2 text-[14.5px] font-bold text-black transition-colors hover:bg-mist disabled:opacity-60">
                          {t("regCheckIn")}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {result.status === "open" && waiting.length > 1 ? (
                  <button type="button" disabled={busy} onClick={() => void mark(waiting.map((person) => person.id))} className="mt-3 w-full rounded-lg bg-red px-6 py-3.5 text-[16px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-60">
                    {t("regCheckInAll", { count: waiting.length })}
                  </button>
                ) : null}
                {result.amountDueCents !== undefined && result.status !== "otherEvent" ? (
                  <p className="mt-3 font-mono text-[14px] tabular-nums opacity-80">{t("doorContribution", { pledged: money(result.amountDueCents), received: money(result.amountPaidCents ?? 0) })}</p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : camera === "on" ? (
          <p className="rounded-lg bg-mist px-4 py-4 text-[15.5px] text-black/70">{t("doorReady")}</p>
        ) : null}
      </div>
    </div>
  );
}
