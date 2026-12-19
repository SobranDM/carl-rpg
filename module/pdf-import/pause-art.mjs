/**
 * The Game Paused banner's art (apps/game-pause.mjs): Princess Donut on her
 * pillow, Core Rulebook page 132 (PDF page; printed 130), taken out of the
 * GM's own PDF as it is stored (with its transparency), trimmed to her, saved
 * as a WebP (a PNG where the browser can't make WebP) under the Data folder
 * (carl-rpg/core/art/) and named in the pauseArt world setting.
 * Nothing is bundled with the system or downloaded.
 *
 * The picture is found by place, size and shape (maps.mjs pickArtDraw): the
 * one drawn wholly on that page, stored at her size, in her proportions. If it isn't there nothing
 * is saved, and the banner stays Foundry's.
 */

import { canvasToBlob, mapImageCanvas, pickArtDraw, uploadMap } from "./maps.mjs";

/** Where she is: the book, its PDF page (1-based) and her stored size. */
export const PAUSE_ART = Object.freeze({ book: "core", page: 132, width: 771, height: 729 });

/** The world setting holding the saved art's path ("" when none). */
export const PAUSE_ART_SETTING = "pauseArt";

/** The setting, at init: a change redraws the banner on every client. */
export function registerPauseArtSetting() {
  game.settings.register("carl-rpg", PAUSE_ART_SETTING, {
    scope: "world",
    config: false,
    type: String,
    default: "",
    onChange: () => ui.pause?.retryArt?.() ?? ui.pause?.render(),
  });
}

/**
 * The saved file's name: a WebP, or a PNG where the browser can't make WebP
 * (Safari) - her picture is small, and the import still works there.
 */
export function pauseArtFilename(type) {
  return `princess-donut-p132.${type === "image/webp" ? "webp" : "png"}`;
}
// Alpha at or under this is the edge of her shadow: trimmed away.
const TRIM_ALPHA = 4;

/** Whether this book has the banner's art. */
export function hasPauseArt(bookId) {
  return bookId === PAUSE_ART.book;
}

/**
 * The smallest box holding every pixel more opaque than `threshold`.
 * @param {Uint8ClampedArray} data  RGBA.
 * @returns {{x: number, y: number, width: number, height: number}|null}
 */
export function opaqueBounds(data, width, height, threshold = TRIM_ALPHA) {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

function trimmed(canvas) {
  const { width, height } = canvas;
  const box = opaqueBounds(
    canvas.getContext("2d").getImageData(0, 0, width, height).data,
    width,
    height,
  );
  if (!box) return null;
  const out = document.createElement("canvas");
  out.width = box.width;
  out.height = box.height;
  out.getContext("2d").drawImage(canvas, -box.x, -box.y);
  return out;
}

/**
 * Save the art from an open Core Rulebook and point the banner at it.
 * @param {object} pdfDoc  pdf.js document.
 * @param {object} OPS     pdf.js OPS table.
 * @param {string} bookId
 * @returns {Promise<{created: number, updated: number}>}  updated when the
 *   banner already had this art; both 0 when it wasn't found.
 */
export async function importPauseArt(pdfDoc, OPS, bookId) {
  const none = { created: 0, updated: 0 };
  if (!hasPauseArt(bookId) || pdfDoc.numPages < PAUSE_ART.page) return none;
  const page = await pdfDoc.getPage(PAUSE_ART.page);
  let canvas;
  try {
    canvas = await mapImageCanvas(page, OPS, {
      choose: (draws, view) => pickArtDraw(draws, view, PAUSE_ART),
    });
  } finally {
    page.cleanup();
  }
  canvas = canvas && trimmed(canvas);
  if (!canvas) return none;
  let blob = await canvasToBlob(canvas);
  if (blob?.type !== "image/webp") blob = await canvasToBlob(canvas, "image/png");
  if (!blob) throw new Error(game.i18n.localize("CARLRPG.PdfImport.NoWebp"));
  const path = await uploadMap(blob, bookId, pauseArtFilename(blob.type), "art");
  if (!path) return none;
  const had = game.settings.get("carl-rpg", PAUSE_ART_SETTING) === path;
  await game.settings.set("carl-rpg", PAUSE_ART_SETTING, path);
  // Saved again where a missing file was: show it.
  if (had) ui.pause?.retryArt?.();
  return had ? { created: 0, updated: 1 } : { created: 1, updated: 0 };
}
