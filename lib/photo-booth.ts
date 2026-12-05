/**
 * The photo booth: a framed photograph for someone who took part in an
 * event. Plain data and rules, shared by the console, the public page and
 * the canvas that draws the frame.
 */

export const PHOTO_BUCKET = "event-photos";

/** The ready slogans, in the first person and the present tense so no language needs a gender. */
export const SLOGAN_KEYS = ["run", "give", "here"] as const;
export type SloganKey = (typeof SLOGAN_KEYS)[number];
export type SloganChoice = SloganKey | "custom";

export const SLOGAN_MAX = 40;

/** The slogan an event starts with: a race or a challenge is run, a gathering is attended. */
export function defaultSlogan(kind: string | null | undefined): SloganKey {
  return kind === "social" ? "here" : "run";
}

export interface BoothSettings {
  sloganKey: SloganChoice;
  sloganText: string | null;
}

/** What is stored, made safe: an unknown key or an empty custom line falls back to the event's default. */
export function boothSettings(row: { slogan_key?: string | null; slogan_text?: string | null } | null | undefined, kind: string | null | undefined): BoothSettings {
  const text = row?.slogan_text?.trim() || null;
  if (row?.slogan_key === "custom" && text) return { sloganKey: "custom", sloganText: text.slice(0, SLOGAN_MAX) };
  const key = SLOGAN_KEYS.find((candidate) => candidate === row?.slogan_key);
  return { sloganKey: key ?? defaultSlogan(kind), sloganText: null };
}

/** Codes are read off a screen and typed by nobody, but stay free of look-alikes (no I, O, 0, 1) all the same. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const PHOTO_CODE = /^[A-HJ-NP-Z2-9]{10}$/;

/** Ten characters from 32: about 10^15 codes, drawn from the platform's secure random source. */
export function generatePhotoCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/** The code as stored, from whatever the URL carried; null when it cannot be one. */
export function cleanPhotoCode(value: string): string | null {
  const code = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return PHOTO_CODE.test(code) ? code : null;
}

/**
 * The frames. "white" sets the slogan over the picture, "icon" on a red
 * band at its foot; both lead with the white Santamore icon. "hat" shows the
 * photograph through the icon itself, and "stack" is a pile of instant
 * prints with the hat on its corner.
 */
export const FRAME_DESIGNS = ["white", "icon", "hat", "stack"] as const;
export type FrameDesign = (typeof FRAME_DESIGNS)[number];

/** Story (9:16) and post (4:5), in pixels. */
export const FRAME_SHAPES = { story: { width: 1080, height: 1920 }, post: { width: 1080, height: 1350 } } as const;
export type FrameShape = keyof typeof FRAME_SHAPES;

/**
 * Break a line into at most `maxLines` lines no wider than `maxWidth`, as
 * measured by `measure`. Words are never split; a line that still does not
 * fit is reported so the caller can try a smaller size.
 */
export function wrapLines(text: string, maxWidth: number, maxLines: number, measure: (line: string) => number): { lines: string[]; fits: boolean } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return { lines, fits: lines.length <= maxLines && lines.every((candidate) => measure(candidate) <= maxWidth) };
}

/**
 * A slogan on two lines of about the same width: the break between words
 * that leaves the longer line shortest. A single word stays on one line.
 */
export function balanceTwoLines(text: string, measure: (line: string) => number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words.length === 1 ? [words[0]!] : [];
  let best: string[] = [];
  let bestWidth = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const lines = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
    const width = Math.max(measure(lines[0]!), measure(lines[1]!));
    if (width < bestWidth) {
      best = lines;
      bestWidth = width;
    }
  }
  return best;
}

/** Where a photograph is cut so it covers a box: the source rectangle, centred. */
export function coverCrop(sourceWidth: number, sourceHeight: number, boxWidth: number, boxHeight: number): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight);
  const sw = boxWidth / scale;
  const sh = boxHeight / scale;
  return { sx: (sourceWidth - sw) / 2, sy: (sourceHeight - sh) / 2, sw, sh };
}
