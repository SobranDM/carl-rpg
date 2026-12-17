/**
 * Cooldowns (docs/rules-fixes.md B, rulings Q3 and Q4): a Skill's, Spell's,
 * Damage Effect's, gear item's or Mob Attack's free-text `cooldown`, read
 * by module/helpers/timer-text.mjs, starts when the item is used:
 *  - "N minutes/hours": on the world clock (a combat round moves it 10
 *    seconds, p.62);
 *  - "Once per round": until the next round of the fight it was used in.
 *    Outside a fight there are no rounds, so nothing is counted;
 *  - "Once per scene": until the fight it was used in ends - or, outside a
 *    fight, until the GM's "New scene" (the GM Toolbox), which ends every
 *    scene cooldown at once by moving a world counter on (`sceneEpoch`);
 *  - text with no time in it ("Once per Floor") isn't tracked.
 *
 * The state is stamped on the item (`flags.carl-rpg.cooldown`) by whoever
 * used it - its owner - and read lazily: whether it still runs is worked
 * out from the clock, the fight and the scene counter whenever it's asked,
 * so nothing has to sweep it away. Using an item that is still cooling
 * down warns and asks (Q3); going ahead puts "Used before cooldown." on its
 * card so the GM can see it. Every use path in module/dice/dice.mjs runs
 * through passCooldown before anything is spent, and startCooldown once it
 * was used.
 *
 * A cooldown on the clock (minutes, hours, days) is started with `notify`
 * set; when the clock passes its end, the active GM's world-time sweep
 * (module/helpers/expiry.mjs) whispers its owners and the GM that it's
 * ready again, and clears `notify` so it's told once (ruled 2026-12-02,
 * issue #33). Round and scene cooldowns stay silent.
 *
 * A gear item's Inherent Spell (module/helpers/inherent-spells.mjs) keeps
 * its own state beside the item's (INHERENT_COOLDOWN_PATH), so the item's
 * other uses and its Spell don't share one timer (ruled 2026-12-02).
 */
import { parseTimerText, resolveTimerSeconds, ROUND_SECONDS } from "./timer-text.mjs";
import { showCarlDialog, cancelButton } from "../apps/carl-dialog.mjs";
import { noteUndo } from "./actions.mjs";
import { ownedRank } from "./modifiers.mjs";
import { esc } from "./html.mjs";
import { formatList } from "./lists.mjs";
import { fightOf } from "./fights.mjs";

const SCOPE = "carl-rpg";
const FLAG_PATH = "flags.carl-rpg.cooldown";
/** Where an item's own cooldown state is kept. */
export const COOLDOWN_PATH = FLAG_PATH;
/** A gear item's Inherent Spell's cooldown (module/helpers/inherent-spells.mjs). */
export const INHERENT_COOLDOWN_PATH = "flags.carl-rpg.inherentCooldown";
/** The world setting "New scene" moves on. */
export const SCENE_EPOCH_SETTING = "sceneEpoch";

/** The item types that carry a `cooldown` text. */
const COOLDOWN_TYPES = new Set(["skill", "spell", "damageEffect", "item", "mobAttack"]);

/**
 * Every cooldown an item can have running: its own, and a gear item's
 * Inherent Spell's - each with the name it's told by.
 * @param {Item} item
 * @returns {{path: string, name: string}[]}
 */
function cooldownSlots(item) {
  const slots = [{ path: FLAG_PATH, name: item.name }];
  const spell = item.type === "item" ? item.system?.inherentSpell : null;
  if (spell?.name) slots.push({ path: INHERENT_COOLDOWN_PATH, name: spell.name });
  return slots;
}

/** Seconds in a round (CONFIG.time.roundTime, p.62). */
export function roundSeconds() {
  return CONFIG.time?.roundTime || ROUND_SECONDS;
}

/**
 * The Intelligence score ("the full name ... refers to the score", p.57).
 * @param {Actor|null|undefined} actor
 * @returns {number}
 */
export function intelligenceScore(actor) {
  const int = actor?.system?.stats?.int;
  return Number(int?.effective ?? int?.value ?? 0) || 0;
}

/** The current "New scene" counter. */
export function sceneEpoch() {
  return Number(game.settings.get(SCOPE, SCENE_EPOCH_SETTING)) || 0;
}

/**
 * Whether this item's cooldown is tracked: a Skill, Spell or Damage Effect
 * the actor really owns - not a Scroll's stand-in Spell or a made-up Skill
 * for an untrained roll, which aren't saved.
 * @param {Item|null|undefined} item
 * @returns {boolean}
 */
export function tracksCooldown(item) {
  if (!item || !COOLDOWN_TYPES.has(item.type)) return false;
  return item.parent?.items?.get?.(item.id) === item;
}

/**
 * The cooldown that starts if the item is used now, or null if it has
 * none that can be counted. Every key is always set, so a new state
 * written over an old one (a flag update merges) leaves nothing behind.
 * @param {Item} item
 * @param {{now?: number, fight?: Combat|null, text?: string}} [context]
 *   text: another cooldown than the item's own (its Inherent Spell's).
 * @returns {object|null}
 */
export function cooldownToStart(
  item,
  {
    now = game.time.worldTime,
    fight = fightOf(item?.actor),
    text = item?.system?.cooldown ?? "",
  } = {},
) {
  const parsed = parseTimerText(text);
  if (!parsed || parsed.manual) return null;
  const base = {
    kind: null,
    endsAt: null,
    combatId: null,
    round: null,
    epoch: null,
    notify: false,
    notified: null,
    // Which use started it: two uses at the same moment (a phased fight's
    // declarations) still differ (helpers/declarations.mjs).
    id: foundry.utils.randomID(),
    text,
  };
  if (parsed.perRound)
    return fight ? { ...base, kind: "round", combatId: fight.id, round: fight.round } : null;
  if (parsed.perScene)
    return { ...base, kind: "scene", combatId: fight?.id ?? null, epoch: sceneEpoch() };
  const actor = item.actor;
  const seconds = resolveTimerSeconds(parsed, {
    rank: actor ? ownedRank(actor, item) : (item.system.rank ?? 0),
    intelligence: intelligenceScore(actor),
    roundSeconds: roundSeconds(),
  });
  if (!seconds) return null;
  return { ...base, kind: "time", endsAt: now + seconds, notify: true };
}

/**
 * The item's cooldown, if it is still running.
 * @param {Item|null|undefined} item
 * @param {string} [path]  Where it's kept: the item's own (default) or its
 *   Inherent Spell's (INHERENT_COOLDOWN_PATH).
 * @returns {object|null}  The stored state, plus `left` (seconds) for a timed one.
 */
export function activeCooldown(item, path = FLAG_PATH) {
  const state = item ? foundry.utils.getProperty(item, path) : null;
  if (!state?.kind) return null;
  if (state.kind === "time") {
    const left = Number(state.endsAt) - game.time.worldTime;
    return left > 0 ? { ...state, left } : null;
  }
  if (state.kind === "round") {
    const combat = game.combats.get(state.combatId);
    return combat?.started && combat.round === state.round ? state : null;
  }
  if (state.kind === "scene") {
    if (state.epoch !== sceneEpoch()) return null;
    if (state.combatId && !game.combats.has(state.combatId)) return null;
    return state;
  }
  return null;
}

/**
 * What the cooldown chip says: "Cooldown 4 min", "Until next round", "This scene".
 * @param {object} state  activeCooldown's result.
 * @returns {string}
 */
export function cooldownLabel(state) {
  if (!state) return "";
  if (state.kind === "round") return game.i18n.localize("CARLRPG.Cooldown.Chip.Round");
  if (state.kind === "scene") return game.i18n.localize("CARLRPG.Cooldown.Chip.Scene");
  const left = Math.max(0, Number(state.left) || 0);
  let amount;
  let unit;
  if (left < 60) {
    amount = Math.ceil(left);
    unit = "Seconds";
  } else if (left < 3600) {
    amount = Math.ceil(left / 60);
    unit = "Minutes";
  } else {
    amount = Math.round(left / 360) / 10;
    unit = "Hours";
  }
  return game.i18n.format(`CARLRPG.Cooldown.Chip.${unit}`, { amount });
}

/**
 * The chip for an item's row (the Skill, Spell and Damage Effect lists, the
 * Hotlist), or "" when it isn't cooling down.
 * @param {Item} item
 * @returns {string}  HTML.
 */
export function cooldownChipHtml(item, path = FLAG_PATH) {
  const state = activeCooldown(item, path);
  if (!state) return "";
  const tip = `${game.i18n.localize("CARLRPG.Cooldown.Label")}: ${state.text ?? ""}`;
  return `<span class="carl-cooldown-chip" data-tooltip="${esc(tip)}"><i class="fas fa-hourglass-half"></i> ${esc(cooldownLabel(state))}</span>`;
}

/**
 * A gear item's cooldown as a line under its tooltip (the Inventory and
 * Equipment Doll show it there, not as a chip - their rows are tight).
 * @param {Item} item
 * @returns {string}  HTML, or "" when it isn't cooling down.
 */
export function cooldownTooltipHtml(item) {
  const state = activeCooldown(item);
  if (!state) return "";
  // A time's label says "Cooldown" already; a round's or scene's doesn't.
  const label = cooldownLabel(state);
  const text =
    state.kind === "time" ? label : `${game.i18n.localize("CARLRPG.Cooldown.Label")}: ${label}`;
  return `<p class="carl-tooltip-cooldown"><i class="fas fa-hourglass-half"></i> ${esc(text)}</p>`;
}

/**
 * Before an item is used: if it's still cooling down, ask whether to use
 * it anyway (Q3). Nothing has been spent yet when this is called, so a
 * "no" spends nothing.
 * @param {Item|null|undefined} item
 * @param {{path?: string, name?: string}} [options]  A gear item's Inherent
 *   Spell: its own state (INHERENT_COOLDOWN_PATH) and the Spell's name.
 * @returns {Promise<{ok: boolean, early: boolean}>}  ok false: refused.
 */
export async function passCooldown(item, { path = FLAG_PATH, name: label = item?.name } = {}) {
  if (!tracksCooldown(item)) return { ok: true, early: false };
  const state = activeCooldown(item, path);
  if (!state) return { ok: true, early: false };
  const name = esc(label);
  const ok = await showCarlDialog({
    title: game.i18n.format("CARLRPG.Cooldown.AskTitle", { name: label }),
    content: `<div class="carl-dialog-body"><p>${game.i18n.format("CARLRPG.Cooldown.AskBody", { name, left: esc(cooldownLabel(state)) })}</p></div>`,
    classes: ["carl-cooldown-confirm"],
    buttons: [
      {
        action: "useAnyway",
        icon: "fa-solid fa-hourglass-end",
        label: "CARLRPG.Cooldown.UseAnyway",
        callback: () => true,
      },
      { ...cancelButton(), default: true },
    ],
  });
  return ok ? { ok: true, early: true } : { ok: false, early: false };
}

/**
 * Several items used together (an Attack's Skill and its Damage Effect):
 * asked one at a time, stopping at the first "no".
 * @param {Array<Item|null|undefined>} items
 * @returns {Promise<{ok: boolean, early: boolean}>}
 */
export async function passCooldowns(items) {
  let early = false;
  for (const item of items) {
    const result = await passCooldown(item);
    if (!result.ok) return result;
    early ||= result.early;
  }
  return { ok: true, early };
}

/**
 * The item was used: start its cooldown (a fresh one, even if it was used
 * early). An undone Action puts the old state back (helpers/action-undo.mjs).
 * Only the item's owner writes it - the one who used it.
 * @param {Item|null|undefined} item
 * @param {{by?: Actor|null}} [options]
 *   by: who used it, when that isn't the item's owner - a Mob firing its
 *   vehicle's built-in weapon (dice.mjs _mobAttackAt). A per-round cooldown
 *   counts in their fight, and their Action undoes it.
 * @returns {Promise<object|null>}  The state started.
 */
export async function startCooldown(item, { by = item?.actor ?? null } = {}) {
  if (!tracksCooldown(item) || !item.isOwner) return null;
  const state = cooldownToStart(item, { fight: fightOf(by) });
  const prior = foundry.utils.getProperty(item, FLAG_PATH) ?? null;
  if (!state && !prior) return null;
  noteCooldownUndo(item, FLAG_PATH, prior, state, by);
  await item.update({ [FLAG_PATH]: state });
  return state;
}

/**
 * Note how to undo starting a cooldown (helpers/action-undo.mjs `cooldown`):
 * the one before put back - only while the one started is still there, so
 * undoing an earlier use doesn't wipe a later one's.
 * @param {Item} item
 * @param {string} path
 * @param {object|null} prior
 * @param {object|null} state  The one started (null: cleared).
 * @param {Actor|null} [actor]  Whose Action it's undone with: who used it.
 */
function noteCooldownUndo(item, path, prior, state, actor = item.actor) {
  noteUndo(actor ?? item.actor, {
    t: "cooldown",
    uuid: item.uuid,
    path,
    prior: prior ?? null,
    id: state?.id ?? null,
  });
}

/**
 * Start a worked-out cooldown on an item, kept at `path` (an Inherent
 * Spell's once per round or scene: module/helpers/inherent-spells.mjs).
 * Undone with the Action, like startCooldown.
 * @param {Item} item
 * @param {object|null} state  cooldownToStart's.
 * @param {{path?: string}} [options]
 * @returns {Promise<object|null>}
 */
export async function startCooldownState(item, state, { path = FLAG_PATH } = {}) {
  if (!tracksCooldown(item) || !item.isOwner || !state) return null;
  noteCooldownUndo(item, path, foundry.utils.getProperty(item, path) ?? null, state);
  await item.update({ [path]: state });
  return state;
}

/**
 * Start a clock cooldown of a given length on an item (an Inherent Spell's:
 * module/helpers/inherent-spells.mjs). Undone with the Action, like
 * startCooldown.
 * @param {Item} item
 * @param {number|null} seconds  None: nothing is started.
 * @param {{path?: string, text?: string}} [options]
 * @returns {Promise<object|null>}  The state started.
 */
export async function startTimedCooldown(item, seconds, { path = FLAG_PATH, text = "" } = {}) {
  if (!tracksCooldown(item) || !item.isOwner || !(seconds > 0)) return null;
  const state = {
    kind: "time",
    endsAt: game.time.worldTime + seconds,
    combatId: null,
    round: null,
    epoch: null,
    notify: true,
    notified: null,
    id: foundry.utils.randomID(),
    text,
  };
  noteCooldownUndo(item, path, foundry.utils.getProperty(item, path) ?? null, state);
  await item.update({ [path]: state });
  return state;
}

/**
 * The actor's items whose clock cooldown has run out by `worldTime` and
 * hasn't been told yet, marked told: `notified` is set to the `endsAt` it
 * was told about, so a cooldown started again meanwhile (a new `endsAt`)
 * is still told when it's over. The active GM's world-time sweep (module/
 * helpers/expiry.mjs), in the actor's queue - an actor it doesn't sweep (a
 * token on a scene not in play) is told the next time it is, since this
 * reads the marker, not the time that just passed.
 * @param {Actor} actor
 * @param {number} worldTime
 * @returns {Promise<string[]>}  The names of what's ready.
 */
export async function takeReadyCooldowns(actor, worldTime) {
  const names = [];
  const updates = [];
  // An unlinked token's items that it hasn't changed are its sidebar
  // actor's: that actor is told about them, once, not each token too.
  const own = actor?.isToken
    ? new Set((actor.token?.delta?._source?.items ?? []).map((i) => i._id))
    : null;
  for (const item of actor?.items ?? []) {
    if (!COOLDOWN_TYPES.has(item.type)) continue;
    if (own && !own.has(item.id)) continue;
    const update = {};
    for (const { path, name } of cooldownSlots(item)) {
      const state = foundry.utils.getProperty(item, path);
      if (state?.kind !== "time" || !state.notify || Number(state.endsAt) > worldTime) continue;
      if (state.notified === state.endsAt) continue;
      update[`${path}.notified`] = state.endsAt;
      names.push(name);
    }
    if (Object.keys(update).length) updates.push({ _id: item.id, ...update });
  }
  if (!updates.length) return [];
  await actor.updateEmbeddedDocuments("Item", updates);
  return names;
}

/**
 * Whisper an actor's owners and the GM that its cooldowns are over.
 * @param {Actor} actor
 * @param {string[]} names
 * @returns {Promise<ChatMessage|undefined>}
 */
export function whisperReadyCooldowns(actor, names) {
  if (!names.length) return;
  const whisper = game.users
    .filter((u) => u.isGM || actor.testUserPermission(u, "OWNER"))
    .map((u) => u.id);
  const content = game.i18n.format("CARLRPG.Cooldown.Ready", {
    name: esc(actor.name),
    items: formatList(names.map(esc)),
  });
  return ChatMessage.create({
    content: `<p class="carl-cooldown-ready"><i class="fas fa-hourglass-end"></i> ${content}</p>`,
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper,
  });
}

/** The chat card's note for a use the cooldown didn't allow. */
export function earlyUseNote() {
  return `<p class="carl-cooldown-early"><i class="fas fa-hourglass-end"></i> ${esc(game.i18n.localize("CARLRPG.Cooldown.UsedEarly"))}</p>`;
}

/**
 * "New scene" (GM Toolbox): every "Once per scene" cooldown ends, for
 * every actor - world actors and tokens alike - by moving the scene
 * counter on. GM only.
 * @returns {Promise<number>}  The new counter.
 */
export async function startNewScene() {
  if (!game.user.isGM) return sceneEpoch();
  const next = sceneEpoch() + 1;
  await game.settings.set(SCOPE, SCENE_EPOCH_SETTING, next);
  return next;
}

/**
 * What the actor's chips say right now, in one string - a sheet is
 * redrawn when it changes (refreshCooldownSheets).
 * @param {Actor} actor
 * @returns {string}
 */
export function cooldownSignature(actor) {
  const parts = [];
  for (const item of actor?.items ?? []) {
    if (!COOLDOWN_TYPES.has(item.type)) continue;
    for (const { path } of cooldownSlots(item)) {
      const state = activeCooldown(item, path);
      if (state) parts.push(`${item.id}:${path}:${cooldownLabel(state)}`);
    }
  }
  return parts.join("|");
}

/**
 * The sheet parts that show cooldown chips: the Skills/Spells lists (and
 * their Inherent Spells), the Hotlist and a Mob's Attacks. Not the
 * Inventory: gear shows its cooldown in its tooltip, brought up to date
 * when the sheet is next drawn - redrawing it as the clock moves would
 * throw away whatever is being typed in it.
 */
const CHIP_PARTS = ["abilities", "skills"];

/**
 * Redraw the chip-carrying parts of open actor sheets whose chips changed
 * since they were drawn (every client): the clock moved, a round turned, a
 * fight ended, or a new scene began. Only sheets that recorded what they
 * drew (CarlRPGActorSheet) are touched.
 */
export function refreshCooldownSheets() {
  for (const app of foundry.applications.instances?.values?.() ?? []) {
    const doc = app.document;
    if (!app.rendered || !(doc instanceof Actor) || app._carlCooldownSig === undefined) continue;
    if (cooldownSignature(doc) === app._carlCooldownSig) continue;
    refreshGearTooltips(app.element, doc);
    const parts = CHIP_PARTS.filter((p) => app.parts?.[p]);
    if (parts.length) app.render({ parts });
  }
}

/** A tooltip's cooldown line (cooldownTooltipHtml), to swap out. */
const TOOLTIP_COOLDOWN_RE = /<p class="carl-tooltip-cooldown">[\s\S]*?<\/p>/g;

/**
 * Bring the cooldown line of gear tooltips (Inventory rows, Equipment Doll)
 * up to date where they are, without redrawing the Inventory - that would
 * throw away whatever is being typed in it.
 * @param {HTMLElement|null|undefined} root  The sheet's element.
 * @param {Actor} actor
 */
function refreshGearTooltips(root, actor) {
  for (const el of root?.querySelectorAll?.("[data-tooltip-html]") ?? []) {
    const item = actor.items.get(el.closest("[data-item-id]")?.dataset.itemId);
    if (item?.type !== "item") continue;
    const html = el.dataset.tooltipHtml.replace(TOOLTIP_COOLDOWN_RE, "");
    el.dataset.tooltipHtml = html + cooldownTooltipHtml(item);
  }
}

/** Register the setting, the chip helper and the redraw hooks (call once, from init). */
export function registerCooldowns() {
  game.settings.register(SCOPE, SCENE_EPOCH_SETTING, {
    scope: "world",
    config: false,
    type: Number,
    default: 0,
    onChange: () => refreshCooldownSheets(),
  });
  Handlebars.registerHelper(
    "cooldownChip",
    (item) => new Handlebars.SafeString(item ? cooldownChipHtml(item) : ""),
  );
  Hooks.on("updateWorldTime", () => refreshCooldownSheets());
  Hooks.on("updateCombat", (combat, changed) => {
    if (foundry.utils.hasProperty(changed, "round")) refreshCooldownSheets();
  });
  Hooks.on("deleteCombat", () => refreshCooldownSheets());
}
