/**
 * Draws a booth photograph inside one of the three Santamore frames, on a
 * canvas in the browser. Each frame carries the event's slogan, the event's
 * name and one treatment of the Santamore logo: the full-colour wordmark on
 * paper, the white wordmark over the picture, or the white icon on red.
 */
import { FRAME_SHAPES, coverCrop, wrapLines, type FrameDesign, type FrameShape } from "@/lib/photo-booth";

const RED = "#F35353";

/** The logo files in /public/brand, with the rectangle the artwork occupies inside each (they carry wide margins). */
export const FRAME_LOGOS = {
  colour: { src: "/brand/SantamoreLogo-Color.png", x: 256, y: 265, w: 2122, h: 575 },
  white: { src: "/brand/SantamoreLogo-White.png", x: 256, y: 276, w: 2122, h: 554 },
  icon: { src: "/brand/SantamoreIcon-White.png", x: 192, y: 200, w: 725, h: 704 },
} as const;

export interface FrameFonts {
  /** Julius Sans One: capitals by design, Latin only. */
  display: string;
  /** Nunito: everything else, and the slogan when it is not in Latin script. */
  body: string;
}

export interface FrameInput {
  photo: CanvasImageSource & { width: number; height: number };
  logo: CanvasImageSource;
  design: FrameDesign;
  shape: FrameShape;
  slogan: string;
  /** The event's name, and its date when there is room. */
  eventLine: string;
  fonts: FrameFonts;
  locale: string;
}

/** Julius has no Cyrillic: a slogan outside Latin script is set in Nunito, heavy, so the frame keeps one face. */
function sloganFont(text: string, size: number, fonts: FrameFonts): string {
  return /[Ѐ-ӿ]/.test(text) ? `800 ${size}px ${fonts.body}` : `400 ${size}px ${fonts.display}`;
}

/** The largest size, from `max` down to `min`, at which the slogan fits the width in `maxLines` lines. */
function fitSlogan(ctx: CanvasRenderingContext2D, text: string, fonts: FrameFonts, maxWidth: number, maxLines: number, max: number, min: number) {
  for (let size = max; size >= min; size -= 2) {
    ctx.font = sloganFont(text, size, fonts);
    const wrapped = wrapLines(text, maxWidth, maxLines, (line) => ctx.measureText(line).width);
    if (wrapped.fits) return { size, lines: wrapped.lines };
  }
  ctx.font = sloganFont(text, min, fonts);
  return { size: min, lines: wrapLines(text, maxWidth, maxLines + 1, (line) => ctx.measureText(line).width).lines };
}

function drawLogo(ctx: CanvasRenderingContext2D, image: CanvasImageSource, design: FrameDesign, x: number, y: number, width: number): number {
  const box = FRAME_LOGOS[design];
  const height = (width * box.h) / box.w;
  ctx.drawImage(image, box.x, box.y, box.w, box.h, x, y, width, height);
  return height;
}

function drawPhoto(ctx: CanvasRenderingContext2D, photo: FrameInput["photo"], width: number, height: number) {
  const crop = coverCrop(photo.width, photo.height, width, height);
  ctx.drawImage(photo, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
}

/** One line cut to a width with an ellipsis, for an event name that runs long. */
function clip(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

export function drawFrame(canvas: HTMLCanvasElement, input: FrameInput): void {
  const { width: W, height: H } = FRAME_SHAPES[input.shape];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const story = input.shape === "story";
  // Instagram lays its own controls over the foot of a story: nothing that must be read goes there.
  const foot = story ? 170 : 0;
  const slogan = input.slogan.toLocaleUpperCase(input.locale === "me" ? "sr-Latn" : input.locale);
  ctx.textBaseline = "alphabetic";

  if (input.design === "colour") {
    // Paper under the picture: slogan, a red rule, the event, the full-colour wordmark.
    const panel = story ? 560 : 400;
    drawPhoto(ctx, input.photo, W, H - panel);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, H - panel, W, panel);
    const fitted = fitSlogan(ctx, slogan, input.fonts, 920, 2, 74, 40);
    const lineHeight = fitted.size * 1.16;
    const logoWidth = 300;
    const logoHeight = (logoWidth * FRAME_LOGOS.colour.h) / FRAME_LOGOS.colour.w;
    const block = fitted.lines.length * lineHeight + 26 + 4 + 44 + 30 + 40 + logoHeight;
    let y = H - panel + (panel - foot - block) / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = "#000000";
    ctx.font = sloganFont(slogan, fitted.size, input.fonts);
    for (const line of fitted.lines) {
      y += lineHeight;
      ctx.fillText(line, W / 2, y - fitted.size * 0.2);
    }
    y += 26;
    ctx.fillStyle = RED;
    ctx.fillRect(W / 2 - 48, y, 96, 4);
    y += 4 + 44;
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    ctx.font = `600 30px ${input.fonts.body}`;
    ctx.fillText(clip(ctx, input.eventLine, 920), W / 2, y);
    y += 40;
    drawLogo(ctx, input.logo, "colour", (W - logoWidth) / 2, y, logoWidth);
    return;
  }

  drawPhoto(ctx, input.photo, W, H);

  if (input.design === "white") {
    // The picture to every edge, darkened where the words sit: white wordmark above, slogan and event below.
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.26);
    top.addColorStop(0, "rgba(0,0,0,0.5)");
    top.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, H * 0.26);
    const bottom = ctx.createLinearGradient(0, H * 0.42, 0, H);
    bottom.addColorStop(0, "rgba(0,0,0,0)");
    bottom.addColorStop(0.55, "rgba(0,0,0,0.62)");
    bottom.addColorStop(1, "rgba(0,0,0,0.86)");
    ctx.fillStyle = bottom;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);
    drawLogo(ctx, input.logo, "white", 64, story ? 170 : 64, 330);
    const fitted = fitSlogan(ctx, slogan, input.fonts, 952, 3, 92, 44);
    const lineHeight = fitted.size * 1.14;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `600 32px ${input.fonts.body}`;
    const eventY = H - foot - 84;
    ctx.fillText(clip(ctx, input.eventLine, 952), 64, eventY);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = sloganFont(slogan, fitted.size, input.fonts);
    let y = eventY - 58 - (fitted.lines.length - 1) * lineHeight;
    for (const line of fitted.lines) {
      ctx.fillText(line, 64, y);
      y += lineHeight;
    }
    return;
  }

  // A red band at the foot: the white icon, the slogan, the event.
  const band = (story ? 300 : 260) + foot;
  ctx.fillStyle = RED;
  ctx.fillRect(0, H - band, W, band);
  const icon = 148;
  const live = band - foot;
  drawLogo(ctx, input.logo, "icon", 60, H - band + (live - icon) / 2, icon);
  const left = 60 + icon + 36;
  const room = W - left - 60;
  const fitted = fitSlogan(ctx, slogan, input.fonts, room, 2, 62, 34);
  const lineHeight = fitted.size * 1.16;
  const block = fitted.lines.length * lineHeight + 14 + 28;
  let y = H - band + (live - block) / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = sloganFont(slogan, fitted.size, input.fonts);
  for (const line of fitted.lines) {
    y += lineHeight;
    ctx.fillText(line, left, y - fitted.size * 0.2);
  }
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `600 28px ${input.fonts.body}`;
  ctx.fillText(clip(ctx, input.eventLine, room), left, y + 14 + 22);
}
