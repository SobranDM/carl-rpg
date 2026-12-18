import { enrichDescription } from "../helpers/rich-text.mjs";
import { crawlerAiText } from "../helpers/crawler-ai-text.mjs";
import { petAiText, vehicleAiText } from "../helpers/companion-ai-text.mjs";

const SCOPE = "carl-rpg";
const SETTING = "aiTextTooltips";
/** A map pin (Note) that's an AI Tooltip: flags.carl-rpg.aiTooltip. */
export const AI_TOOLTIP_FLAG = "aiTooltip";
const ANCHOR_ID = "carl-ai-text-anchor";
// A little under the tooltip's max-width (CSS), plus its margin: whether it
// fits to the token's right.
const ROOM_PX = 380;

/**
 * A Mob's AI Text (system.aiText) - or, since 0.8.10, the HUD's line on a
 * crawler (helpers/crawler-ai-text.mjs), and since 0.9.1 on a Pet or a
 * Vehicle (helpers/companion-ai-text.mjs) - beside its token while it's hovered
 * (ruled 2026-11-21): Foundry's own tooltip, "AI" in its upper left, after
 * the usual tooltip delay; to the token's right, or its left by the screen's
 * edge. Anyone who can hover the token sees it - the AI tells a crawler
 * what they're looking at, so it shows even when the token's name is
 * hidden. Gone when the pointer leaves the token, a button is pressed
 * (a drag), or the canvas pans. A GM's world setting turns it off.
 *
 * An AI Tooltip map pin (#22, ruled 2026-12-02) shows its linked journal
 * page's text the same way (canvas/ai-tooltip-note.mjs).
 *
 * The tooltip is anchored to an invisible element laid over the token on
 * screen: Foundry's tooltips anchor to page elements, not canvas objects.
 */
export function registerAiTextTooltipSetting() {
  game.settings.register(SCOPE, SETTING, {
    name: "CARLRPG.AiText.Setting.Name",
    hint: "CARLRPG.AiText.Setting.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (on) => {
      if (!on) hideAiText();
      // AI Tooltip pins show to everyone only while it's on.
      for (const note of canvas?.ready ? (canvas.notes?.placeables ?? []) : []) {
        note.renderFlags.set({ refreshVisibility: true, refreshState: true });
      }
    },
  });
}

/** Whether the GM's AI Text setting is on. */
export function aiTextOn() {
  return !!game.settings.get(SCOPE, SETTING);
}

/** The token and map pin hover hooks: once, at `ready`. */
export function registerAiTextTooltipHooks() {
  // By document: a token redrawn while hovered (a new image) is a new
  // Token object for the same token.
  const ours = (doc) => !!doc && [shownFor, pendingFor].some((t) => t?.document === doc);
  for (const kind of ["Token", "Note"]) {
    Hooks.on(`hover${kind}`, (placeable, hovered) => {
      if (hovered) scheduleAiText(placeable);
      else if (ours(placeable.document)) hideAiText();
    });
    // Only its own token's or pin's deletion, not any.
    Hooks.on(`delete${kind}`, (doc) => {
      if (ours(doc)) hideAiText();
    });
  }
  for (const hook of ["canvasPan", "canvasTearDown"]) Hooks.on(hook, hideAiText);
  // A token that moves while hovered (arrow keys, another user) leaves it.
  Hooks.on("updateToken", (doc, changes) => {
    const moved = "x" in changes || "y" in changes || "width" in changes || "height" in changes;
    if (moved && ours(doc)) hideAiText();
  });
  // A pin that moves, resizes or changes what it shows.
  Hooks.on("updateNote", (doc, changes) => {
    const keys = ["x", "y", "iconSize", "entryId", "pageId", "flags"];
    if (keys.some((k) => k in changes) && ours(doc)) hideAiText();
  });
  // A press on the board (a drag starting, a click) clears it.
  document.addEventListener("pointerdown", () => hideAiText(), { capture: true, passive: true });
}

/**
 * The AI Text a token or map pin shows on hover, or "" for none: a Mob's,
 * or an AI Tooltip pin's page, while the setting is on.
 * @param {Token|Note|null} placeable
 * @returns {string}
 */
export function aiTextOf(placeable) {
  return aiTextSource(placeable)?.html ?? "";
}

/**
 * What a token or pin shows, and the document its links and secrets are
 * read against: the Mob, crawler, Pet or Vehicle, or the pin's page.
 * @param {Token|Note|null} placeable
 * @returns {{html: string, doc: foundry.abstract.Document}|null}
 */
function aiTextSource(placeable) {
  if (!aiTextOn()) return null;
  const doc = placeable?.document;
  if (doc?.documentName === "Note") {
    const page = isAiPin(doc) ? aiTooltipPage(doc) : null;
    const html = String(page?.text?.content ?? "");
    return page && hasText(html) ? { html, doc: page } : null;
  }
  const actor = placeable?.actor;
  const made = { character: crawlerAiText, pet: petAiText, vehicle: vehicleAiText }[actor?.type];
  if (made) {
    const html = made(actor);
    return html ? { html, doc: actor } : null;
  }
  if (actor?.type !== "mob") return null;
  const html = String(actor.system.aiText ?? "");
  return hasText(html) ? { html, doc: actor } : null;
}

/**
 * Whether a map pin is an AI Tooltip.
 * @param {foundry.documents.NoteDocument|null} note
 * @returns {boolean}
 */
export function isAiPin(note) {
  return note?.getFlag?.(SCOPE, AI_TOOLTIP_FLAG) === true;
}

/**
 * The journal page whose text an AI Tooltip pin shows: its linked page if
 * that's a text page, or - linked to a whole entry - the entry's first text
 * page. Null for none.
 * @param {foundry.documents.NoteDocument} note
 * @returns {foundry.documents.JournalEntryPage|null}
 */
export function aiTooltipPage(note) {
  const entry = note?.entry;
  if (!entry) return null;
  if (note.pageId) {
    const page = entry.pages.get(note.pageId);
    return page?.type === "text" ? page : null;
  }
  const pages = entry.pages.contents.sort((a, b) => a.sort - b.sort);
  return pages.find((p) => p.type === "text") ?? null;
}

/** Whether HTML holds any text: "<p> </p>" doesn't. */
function hasText(html) {
  return !!String(html).replace(/<[^>]*>|&nbsp;|\s/g, "");
}

/**
 * Which side of the token the tooltip opens on: right, unless there's no
 * room there.
 * @param {{left: number, right: number}} rect  The token on screen.
 * @param {number} screenWidth
 * @returns {string}  A TooltipManager.TOOLTIP_DIRECTIONS value.
 */
export function aiTextDirection(rect, screenWidth) {
  const dirs = foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS;
  return rect.right + ROOM_PX > screenWidth && rect.left - ROOM_PX >= 0 ? dirs.LEFT : dirs.RIGHT;
}

/**
 * The tooltip's content: the "AI" badge, then the enriched text.
 * @param {string} enriched
 * @returns {HTMLElement}
 */
export function aiTextContent(enriched) {
  const body = document.createElement("div");
  body.className = "carl-ai-tooltip-body";
  const badge = document.createElement("span");
  badge.className = "carl-ai-badge";
  badge.textContent = game.i18n.localize("CARLRPG.AiText.Badge");
  const text = document.createElement("div");
  text.className = "carl-ai-tooltip-text";
  text.innerHTML = enriched;
  body.append(badge, text);
  return body;
}

/** The token whose AI Text is showing, or waiting to. */
let shownFor = null;
let pendingFor = null;
let timer = null;

/**
 * Show a token's (or pin's) AI Text after the tooltip delay, if it's still
 * hovered then.
 * @param {Token|Note} token
 */
function scheduleAiText(token) {
  hideAiText();
  if (!aiTextOf(token)) return;
  pendingFor = token;
  const delay = foundry.helpers.interaction.TooltipManager.TOOLTIP_ACTIVATION_MS;
  timer = setTimeout(() => {
    timer = null;
    if (pendingFor === token && token.hover) {
      showAiText(token).catch((err) => {
        if (pendingFor === token) pendingFor = null;
        console.warn("carl-rpg | couldn't show AI Text", err);
      });
    }
  }, delay);
}

/**
 * Show a token's (or pin's) AI Text now.
 * @param {Token|Note} token
 * @returns {Promise<boolean>}  Whether it's showing.
 */
export async function showAiText(token) {
  const source = aiTextSource(token);
  if (!source || !canvas?.ready) return false;
  pendingFor = token;
  const enriched = await enrichDescription(source.html, source.doc);
  if (pendingFor !== token) return false; // moved on while enriching
  // All of it a GM secret this user can't see: nothing to show.
  if (!hasText(enriched)) {
    pendingFor = null;
    return false;
  }
  const anchor = placeAnchor(token);
  game.tooltip.activate(anchor, {
    html: aiTextContent(enriched),
    cssClass: "carl-ai-tooltip",
    direction: aiTextDirection(anchor.getBoundingClientRect(), window.innerWidth),
  });
  pendingFor = null;
  shownFor = token;
  return true;
}

/** Hide the AI Text, if it's showing or waiting to. */
export function hideAiText() {
  clearTimeout(timer);
  timer = null;
  pendingFor = null;
  if (!shownFor) return;
  shownFor = null;
  if (game.tooltip.element?.id === ANCHOR_ID) game.tooltip.deactivate();
}

/**
 * The invisible anchor, laid over the token (or pin) as it is on screen.
 * @param {Token|Note} token
 * @returns {HTMLElement}
 */
function placeAnchor(token) {
  let anchor = document.getElementById(ANCHOR_ID);
  if (!anchor) {
    anchor = document.createElement("div");
    anchor.id = ANCHOR_ID;
    anchor.setAttribute("aria-hidden", "true");
    document.body.append(anchor);
  }
  const { x, y, width, height } = token.bounds;
  const topLeft = canvas.clientCoordinatesFromCanvas({ x, y });
  const scale = canvas.stage.scale.x;
  Object.assign(anchor.style, {
    left: `${topLeft.x}px`,
    top: `${topLeft.y}px`,
    width: `${width * scale}px`,
    height: `${height * scale}px`,
  });
  return anchor;
}
