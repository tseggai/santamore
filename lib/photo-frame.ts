/**
 * Draws a booth photograph inside one of the Santamore frames, on a canvas
 * in the browser. Every frame carries the event's slogan, the event's name
 * and a treatment of the Santamore mark:
 *
 *   white  — the picture to every edge; the white icon and the slogan on two lines over a shade
 *   icon   — the same icon and two lines, on a red band at the foot
 *   hat    — the picture showing through the icon itself, on the pale winter blue
 *   stack  — a pile of instant prints, the hat sitting on the top one's corner
 */
import { FRAME_SHAPES, balanceTwoLines, coverCrop, wrapLines, type FrameDesign, type FrameShape } from "@/lib/photo-booth";

const RED = "#F35353";
const SEA = "#0E3A46";
const SEA_2 = "#15505F";
const SKY = "#DDEBF0";

/**
 * The artwork in /public/brand. The logos carry wide margins, so each names
 * the rectangle its artwork occupies. `hat` is the icon without its S, cut
 * from the icon file. `iconMask` is the whole icon as a window for the
 * photograph: its own file when there is one, else the white icon, and its
 * rectangle is measured from the image so either works.
 */
export const FRAME_ART = {
  logoColour: { src: "/brand/SantamoreLogo-Color.png", x: 256, y: 265, w: 2122, h: 575 },
  logoWhite: { src: "/brand/SantamoreLogo-White.png", x: 256, y: 276, w: 2122, h: 554 },
  iconWhite: { src: "/brand/SantamoreIcon-White.png", x: 192, y: 200, w: 725, h: 704 },
  hat: { src: "/brand/SantamoreHat-Color.png", x: 0, y: 0, w: 635, h: 712 },
  iconMask: { src: "/brand/SantamoreIcon-White-Mask.png", fallback: "/brand/SantamoreIcon-White.png", x: 0, y: 0, w: 0, h: 0 },
} as const;
export type FrameArtKey = keyof typeof FRAME_ART;
export type FrameArt = Record<FrameArtKey, HTMLImageElement>;

/** The point on the white band, as fractions of the hat's canvas, that sits on a print's corner when the print wears the hat. */
const HAT_SEAT = { x: 0.795, y: 0.274 };

export interface FrameFonts {
  /** Julius Sans One: capitals by design, Latin only. */
  display: string;
  /** Nunito: everything else, and the slogan when it is not in Latin script. */
  body: string;
}

type Photo = CanvasImageSource & { width: number; height: number };

export interface FrameInput {
  photo: Photo;
  art: FrameArt;
  design: FrameDesign;
  shape: FrameShape;
  slogan: string;
  /** The event's name and date on one line. */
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

function drawArt(ctx: CanvasRenderingContext2D, art: FrameArt, key: FrameArtKey, x: number, y: number, width: number): number {
  const box = FRAME_ART[key];
  const height = (width * box.h) / box.w;
  ctx.drawImage(art[key], box.x, box.y, box.w, box.h, x, y, width, height);
  return height;
}

function artHeight(key: FrameArtKey, width: number): number {
  return (width * FRAME_ART[key].h) / FRAME_ART[key].w;
}

function drawPhoto(ctx: CanvasRenderingContext2D, photo: Photo, x: number, y: number, width: number, height: number) {
  const crop = coverCrop(photo.width, photo.height, width, height);
  ctx.drawImage(photo, crop.sx, crop.sy, crop.sw, crop.sh, x, y, width, height);
}

/** One line cut to a width with an ellipsis, for an event name that runs long. */
function clip(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Centred lines from `top` down; returns where the next thing may start. */
function centredLines(ctx: CanvasRenderingContext2D, lines: string[], size: number, centre: number, top: number, lineHeight: number): number {
  let y = top;
  for (const line of lines) {
    y += lineHeight;
    ctx.fillText(line, centre, y - size * 0.2);
  }
  return y;
}

/** A six-armed snowflake in thin white strokes, as on the Santamore Week material. */
function flake(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, alpha: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = Math.max(3, radius * 0.045);
  ctx.lineCap = "round";
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -radius);
    for (const at of [0.42, 0.7]) {
      ctx.moveTo(0, -radius * at);
      ctx.lineTo(-radius * 0.2, -radius * (at + 0.2));
      ctx.moveTo(0, -radius * at);
      ctx.lineTo(radius * 0.2, -radius * (at + 0.2));
    }
    ctx.stroke();
  }
  ctx.restore();
}

const boxes = new WeakMap<HTMLImageElement, { x: number; y: number; w: number; h: number }>();

/** The rectangle the artwork occupies in an image, from its alpha: measured once per image. */
function artBox(image: HTMLImageElement): { x: number; y: number; w: number; h: number } {
  const known = boxes.get(image);
  if (known) return known;
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  let box = { x: 0, y: 0, w: width, h: height };
  const probe = document.createElement("canvas");
  probe.width = width;
  probe.height = height;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, width, height).data;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3]! > 8) {
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
    }
    if (right >= left && bottom >= top) box = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
  }
  boxes.set(image, box);
  return box;
}

/** The photograph showing through the whole icon: wherever the mask has ink, the picture; elsewhere, nothing. */
function drawMaskedPhoto(ctx: CanvasRenderingContext2D, input: FrameInput, x: number, y: number, width: number, height: number) {
  const mask = input.art.iconMask;
  const box = artBox(mask);
  const layer = document.createElement("canvas");
  layer.width = Math.round(width);
  layer.height = Math.round(height);
  const inner = layer.getContext("2d");
  if (!inner) return;
  inner.drawImage(mask, box.x, box.y, box.w, box.h, 0, 0, layer.width, layer.height);
  inner.globalCompositeOperation = "source-in";
  drawPhoto(inner, input.photo, 0, 0, layer.width, layer.height);
  ctx.drawImage(layer, x, y, width, height);
}

/**
 * The white icon, then the slogan on two lines beside it, the icon as tall
 * as the two lines; the event underneath. Shared by the frame that sets it
 * over the picture and the one that sets it on red. Measured first, so the
 * caller can place it from its height; `draw` puts its top at `top`.
 */
function leadBlock(ctx: CanvasRenderingContext2D, input: FrameInput, slogan: string, left: number, width: number, maxSize: number) {
  const iconRatio = FRAME_ART.iconWhite.w / FRAME_ART.iconWhite.h;
  const gap = 34;
  // The capitals stand 0.74 of the size: the icon runs from the top of the first line to the foot of the last.
  const tallAt = (size: number, count: number) => (count - 1) * size * 1.14 + 0.74 * size;
  let size = maxSize;
  let lines: string[] = [];
  for (; size >= 30; size -= 2) {
    ctx.font = sloganFont(slogan, size, input.fonts);
    lines = balanceTwoLines(slogan, (line) => ctx.measureText(line).width);
    const room = width - tallAt(size, lines.length) * iconRatio - gap;
    if (lines.every((line) => ctx.measureText(line).width <= room)) break;
  }
  const lineHeight = size * 1.14;
  const tall = tallAt(size, lines.length);
  const iconWidth = tall * iconRatio;
  const eventSize = 30;
  const height = tall + 26 + eventSize;
  const draw = (top: number) => {
    drawArt(ctx, input.art, "iconWhite", left, top, iconWidth);
    const textLeft = left + iconWidth + gap;
    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = sloganFont(slogan, size, input.fonts);
    lines.forEach((line, index) => ctx.fillText(line, textLeft, top + 0.74 * size + index * lineHeight));
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = `600 ${eventSize}px ${input.fonts.body}`;
    ctx.fillText(clip(ctx, input.eventLine, width - iconWidth - gap), textLeft, top + tall + 26 + eventSize * 0.8);
  };
  return { height, draw };
}

/** An instant print: white card, the picture, a deeper white foot. Drawn around its own centre so it can be turned. */
function drawPrint(ctx: CanvasRenderingContext2D, photo: Photo, cx: number, cy: number, width: number, height: number, turn: number, border: number, footHeight: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(turn);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(-width / 2, -height / 2, width, height);
  ctx.shadowColor = "transparent";
  drawPhoto(ctx, photo, -width / 2 + border, -height / 2 + border, width - border * 2, height - border - footHeight);
  ctx.restore();
}

export function drawFrame(canvas: HTMLCanvasElement, input: FrameInput): void {
  const { width: W, height: H } = FRAME_SHAPES[input.shape];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const story = input.shape === "story";
  // Instagram lays its own controls over the head and the foot of a story: nothing that must be read goes there.
  const foot = story ? 170 : 0;
  const head = story ? 170 : 0;
  const slogan = input.slogan.toLocaleUpperCase(input.locale === "me" ? "sr-Latn" : input.locale);
  ctx.textBaseline = "alphabetic";

  if (input.design === "hat") {
    // The pale winter blue, the photograph showing through the whole icon, the words in sea beneath.
    ctx.fillStyle = SKY;
    ctx.fillRect(0, 0, W, H);
    flake(ctx, W - 70, head + 90, 170, 0.75);
    flake(ctx, 60, H - foot - 330, 120, 0.6);
    flake(ctx, 150, head + 70, 34, 0.85);
    const fitted = fitSlogan(ctx, slogan, input.fonts, 940, 2, story ? 78 : 64, 38);
    const lineHeight = fitted.size * 1.16;
    const logoWidth = story ? 290 : 240;
    const words = fitted.lines.length * lineHeight + 22 + 4 + 42 + 36 + artHeight("logoColour", logoWidth);
    const top = head + (story ? 40 : 46);
    const bottom = H - foot - (story ? 60 : 50);
    const gap = story ? 54 : 34;
    const mask = artBox(input.art.iconMask);
    const iconWidth = Math.min(story ? 940 : 800, ((bottom - top - words - gap) * mask.w) / mask.h);
    const iconHeight = (iconWidth * mask.h) / mask.w;
    drawMaskedPhoto(ctx, input, (W - iconWidth) / 2, top + (bottom - top - words - gap - iconHeight) / 2, iconWidth, iconHeight);
    ctx.textAlign = "center";
    ctx.fillStyle = SEA;
    ctx.font = sloganFont(slogan, fitted.size, input.fonts);
    let y = centredLines(ctx, fitted.lines, fitted.size, W / 2, bottom - words, lineHeight);
    y += 22;
    ctx.fillStyle = RED;
    ctx.fillRect(W / 2 - 48, y, 96, 4);
    y += 4 + 42;
    ctx.fillStyle = "rgba(14,58,70,0.8)";
    ctx.font = `600 ${story ? 30 : 28}px ${input.fonts.body}`;
    ctx.fillText(clip(ctx, input.eventLine, 940), W / 2, y);
    drawArt(ctx, input.art, "logoColour", (W - logoWidth) / 2, y + 36, logoWidth);
    return;
  }

  if (input.design === "stack") {
    // A dark sea ground lit from the middle, two instant prints, the hat on the top one's corner.
    const light = ctx.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H * 0.42, H * 0.75);
    light.addColorStop(0, SEA_2);
    light.addColorStop(1, "#08262E");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
    const cardWidth = story ? 760 : 650;
    const border = story ? 34 : 30;
    const cardFoot = story ? 165 : 140;
    const pictureHeight = story ? 900 : 690;
    const cardHeight = border + pictureHeight + cardFoot;
    const logoWidth = story ? 270 : 230;
    const below = 30 + 60 + artHeight("logoWhite", logoWidth);
    const top = head + (story ? 130 : 110);
    const bottom = H - foot - (story ? 60 : 44);
    // The pile leans clockwise and sits a little right of centre, leaving room at its top-left corner for the hat.
    const cx = W / 2 + 26;
    const cy = top + (bottom - top - below - cardHeight) / 2 + cardHeight / 2;
    const turn = (5 * Math.PI) / 180;
    drawPrint(ctx, input.photo, cx + 30, cy + 22, cardWidth, cardHeight, (8.5 * Math.PI) / 180, border, cardFoot);
    drawPrint(ctx, input.photo, cx, cy, cardWidth, cardHeight, turn, border, cardFoot);
    // The slogan is written on the print's foot, turned with it.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(turn);
    const fitted = fitSlogan(ctx, slogan, input.fonts, cardWidth - border * 2 - 20, 2, story ? 54 : 46, 30);
    const lineHeight = fitted.size * 1.14;
    ctx.textAlign = "center";
    ctx.fillStyle = "#000000";
    ctx.font = sloganFont(slogan, fitted.size, input.fonts);
    centredLines(ctx, fitted.lines, fitted.size, 0, cardHeight / 2 - cardFoot + (cardFoot - fitted.lines.length * lineHeight) / 2, lineHeight);
    ctx.restore();
    // The hat, upright as in the icon, worn on the print's top-left corner: the corner sits under the white band
    // and the print comes out from its right edge only, never below the hat.
    const cornerX = cx - (cardWidth / 2) * Math.cos(turn) + (cardHeight / 2) * Math.sin(turn);
    const cornerY = cy - (cardWidth / 2) * Math.sin(turn) - (cardHeight / 2) * Math.cos(turn);
    const hatWidth = Math.min(story ? 290 : 250, (cornerX - 20) / HAT_SEAT.x);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    drawArt(ctx, input.art, "hat", cornerX - HAT_SEAT.x * hatWidth, cornerY - HAT_SEAT.y * artHeight("hat", hatWidth), hatWidth);
    ctx.restore();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `600 ${story ? 30 : 28}px ${input.fonts.body}`;
    const eventY = bottom - artHeight("logoWhite", logoWidth) - 60 + 28;
    ctx.fillText(clip(ctx, input.eventLine, 940), W / 2, eventY);
    drawArt(ctx, input.art, "logoWhite", (W - logoWidth) / 2, bottom - artHeight("logoWhite", logoWidth), logoWidth);
    return;
  }

  drawPhoto(ctx, input.photo, 0, 0, W, H);

  if (input.design === "white") {
    // The picture to every edge, darkened where the words sit: white wordmark above; icon, slogan and event below.
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.26);
    top.addColorStop(0, "rgba(0,0,0,0.5)");
    top.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, H * 0.26);
    const shade = ctx.createLinearGradient(0, H * 0.42, 0, H);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(0.55, "rgba(0,0,0,0.62)");
    shade.addColorStop(1, "rgba(0,0,0,0.86)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);
    drawArt(ctx, input.art, "logoWhite", 64, head || 64, 330);
    const lead = leadBlock(ctx, input, slogan, 64, W - 128, 92);
    lead.draw(H - foot - 64 - lead.height);
    return;
  }

  // A red band at the foot: the same icon, two lines and event, on Santamore red.
  const lead = leadBlock(ctx, input, slogan, 64, W - 128, 92);
  const band = 56 + lead.height + 56 + foot;
  ctx.fillStyle = RED;
  ctx.fillRect(0, H - band, W, band);
  lead.draw(H - band + 56);
}
