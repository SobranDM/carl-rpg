/**
 * Inherent Spells (Table 41, p.219-220; issue #31, ruled 2026-12-02): a gear
 * item can hold one Spell (`system.inherentSpell`: name, uuid, Rank,
 * cooldown - module/data/item.mjs) that its wearer casts at that fixed Rank
 * with no Mana.
 *  - Only while the item is worn or held (gear.mjs givesBonuses), like its
 *    other enchantments. A worn item can't be in the Hotlist, so the "a
 *    Spell ain't in your Hotlist" rule (p.86) doesn't apply to it.
 *  - Casting builds the Spell as a stand-in at that Rank (scroll-cast.mjs)
 *    and runs the usual cast: an Attack, a Heal, a Spell with no Check
 *    (rollPassiveSpell) or a Skill Check.
 *  - Its cooldown is its own box (blank: 2 hours per Rank, the book's
 *    usual) plus the Spell's own cooldown when that is a time - "once per
 *    round/scene" adds nothing. A box of once per round or per scene works
 *    as a Skill's does (the Spell's own then isn't added). Kept on the gear item beside the item's
 *    own cooldown (cooldowns.mjs INHERENT_COOLDOWN_PATH).
 *  - A Spell you switch on and off (Shield, Oakhide): switching it on puts
 *    a copy of it on the actor, flagged `inherentOf` the gear item, so its
 *    Bonuses, Shield slots, light and timer work as a learned one's do.
 *    Switched off - by hand, by its timer, by an undo, or by the item
 *    being taken off, or its Spell changed - the copy goes (and undoing
 *    the Action that took the item off brings it back). It costs no Mana
 *    (not even a Favored Class's +1) and its card notes an early cast.
 */
import CarlDice from "../dice/dice.mjs";
import { noteUndo, takeAction } from "./actions.mjs";
import { sameSkillName } from "./modifiers.mjs";
import {
  INHERENT_NAME_FLAG,
  INHERENT_OF_FLAG,
  INHERENT_PENDING_FLAG,
  copyRecord,
  isInherentCopy,
  isPendingCopy,
} from "./inherent-copy.mjs";
import { buildScrollCast } from "./scroll-cast.mjs";
import { enrichDescription } from "./rich-text.mjs";
import { esc } from "./html.mjs";
import { findSkillLikeItem } from "./race-class-grants.mjs";
import { givesBonuses } from "./gear.mjs";
import { parseTimerText, resolveTimerSeconds } from "./timer-text.mjs";
import {
  INHERENT_COOLDOWN_PATH,
  activeCooldown,
  cooldownChipHtml,
  intelligenceScore,
  passCooldown,
  roundSeconds,
  cooldownToStart,
  startCooldownState,
  startTimedCooldown,
} from "./cooldowns.mjs";

const SCOPE = "carl-rpg";
export { INHERENT_OF_FLAG, isInherentCopy };

/** Gear items whose Spell is being cast here right now (a double-click casts once). */
const casting = new Set();

/** Hours of cooldown per Rank when the box is blank (p.220). */
export const HOURS_PER_RANK = 2;

/**
 * A gear item's Inherent Spell, or null when it has none.
 * @param {Item|null|undefined} item
 * @returns {{name: string, uuid: string, rank: number, cooldown: string}|null}
 */
export function inherentSpellOf(item) {
  if (item?.type !== "item") return null;
  const spec = item.system?.inherentSpell;
  const rank = Number(spec?.rank) || 0;
  if (!spec?.name || rank < 1) return null;
  return { name: spec.name, uuid: spec.uuid ?? "", rank, cooldown: spec.cooldown ?? "" };
}

/**
 * The item's own cooldown text: the box, or the book's usual 2 hours per Rank.
 * @param {{rank: number, cooldown: string}} spec
 * @returns {string}
 */
export function inherentCooldownText(spec) {
  return spec.cooldown?.trim() || `${HOURS_PER_RANK * spec.rank} hours`;
}

/**
 * A gear item's Inherent Spell as a line under its tooltip (Inventory and
 * Equipment Doll), so a worn item says what it casts.
 * @param {Item} item
 * @returns {string}  HTML, or "" when it has none.
 */
export function inherentTooltipHtml(item) {
  const spec = inherentSpellOf(item);
  if (!spec) return "";
  const text = game.i18n.format("CARLRPG.InherentSpell.TooltipLine", {
    spell: spec.name,
    rank: spec.rank,
  });
  return `<p class="carl-tooltip-inherent"><i class="fas fa-wand-sparkles"></i> ${foundry.utils.escapeHTML(text)}</p>`;
}

/**
 * How long casting it puts it on cooldown: the item's cooldown plus the
 * Spell's own, when that is a time (ruled 2026-12-02).
 * @param {Actor} actor
 * @param {{rank: number, cooldown: string}} spec
 * @param {Item|object|null} spell  The Spell (its data will do).
 * @returns {number}  Seconds.
 */
export function inherentCooldownSeconds(actor, spec, spell) {
  const context = {
    rank: spec.rank,
    intelligence: intelligenceScore(actor),
    roundSeconds: roundSeconds(),
  };
  const own = resolveTimerSeconds(parseTimerText(inherentCooldownText(spec)), context) ?? 0;
  const parsed = parseTimerText(spell?.system?.cooldown ?? "");
  const spells = parsed?.perRound || parsed?.perScene ? 0 : resolveTimerSeconds(parsed, context);
  return own + (spells ?? 0);
}

/**
 * Start the item's Inherent Spell cooldown once it's been cast: its box
 * once per round or per scene works as a Skill's does; otherwise the clock
 * time, plus the Spell's own (inherentCooldownSeconds).
 * @param {Actor} actor
 * @param {Item} gear
 * @param {{rank: number, cooldown: string}} spec
 * @param {Item|object} spell  The Spell (its data will do).
 * @returns {Promise<object|null>}
 */
async function startInherentCooldown(actor, gear, spec, spell) {
  const text = inherentCooldownText(spec);
  const parsed = parseTimerText(text);
  if (parsed?.perRound || parsed?.perScene)
    return startCooldownState(gear, cooldownToStart(gear, { text }), {
      path: INHERENT_COOLDOWN_PATH,
    });
  return startTimedCooldown(gear, inherentCooldownSeconds(actor, spec, spell), {
    path: INHERENT_COOLDOWN_PATH,
    text,
  });
}

/**
 * The switched-on copy of a gear item's Spell, if it's on.
 * @param {Actor} actor
 * @param {Item} gear
 * @returns {Item|undefined}
 */
export function inherentCopyOf(actor, gear) {
  return actor?.items?.find(
    (i) => i.type === "spell" && i.getFlag(SCOPE, INHERENT_OF_FLAG) === gear.id,
  );
}

/**
 * The Spells tab's "From Items" rows: every worn or held item's Inherent
 * Spell.
 * @param {Actor} actor
 * @returns {{gearId: string, gearName: string, img: string, name: string, rank: number, active: boolean, cooldown: string, chip: string}[]}
 */
export function inherentSpellRows(actor) {
  const rows = [];
  for (const gear of actor?.items ?? []) {
    const spec = inherentSpellOf(gear);
    if (!spec || !givesBonuses(gear)) continue;
    rows.push({
      gearId: gear.id,
      gearName: gear.name,
      img: gear.img,
      name: spec.name,
      rank: spec.rank,
      active: !!inherentCopyOf(actor, gear)?.system.active,
      cooldown: inherentCooldownText(spec),
      chip: activeCooldown(gear, INHERENT_COOLDOWN_PATH)
        ? cooldownChipHtml(gear, INHERENT_COOLDOWN_PATH)
        : "",
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Give the From Items rows the Spell itself (ruled 2026-12-02): its image,
 * and a tooltip of the item it comes from, the Spell's name as a heading
 * and its full text. A Spell that can't be found keeps the item's image,
 * and its tooltip has no text.
 * @param {Actor} actor
 * @param {ReturnType<typeof inherentSpellRows>} rows  Changed in place.
 * @returns {Promise<void>}
 */
export async function addInherentSpellDetails(actor, rows) {
  await Promise.all(
    rows.map(async (row) => {
      const spec = inherentSpellOf(actor.items.get(row.gearId));
      const spell = spec ? await sourceSpell(spec).catch(() => null) : null;
      if (spell?.img) row.img = spell.img;
      const from = game.i18n.format("CARLRPG.InherentSpell.FromItem", { item: row.gearName });
      const text = String(spell?.system?.description ?? "").trim();
      row.tooltip =
        `<p class="carl-tooltip-from">${esc(from)}</p>` +
        `<h3 class="carl-tooltip-spell">${esc(row.name)}</h3>` +
        (text ? await enrichDescription(text, spell) : "");
    }),
  );
}

/**
 * The Spell an Inherent Spell names: its linked one while that still has
 * the name (a name retyped on the sheet wins), else the compendium's (or
 * the world's) Spell of that name.
 * @param {{name: string, uuid: string}} spec
 * @returns {Promise<Item|null>}
 */
async function sourceSpell(spec) {
  let source = spec.uuid ? await fromUuid(spec.uuid).catch(() => null) : null;
  if (source?.type !== "spell" || !sameSkillName(source.name, spec.name))
    source = await findSkillLikeItem(spec.name, ["spell"]);
  return source?.type === "spell" ? source : null;
}

/**
 * Cast a worn or held item's Inherent Spell - or, for one that's switched
 * on, switch it off.
 * @param {Actor} actor
 * @param {Item} gear
 * @returns {Promise<ChatMessage|null>}
 */
export async function castInherentSpell(actor, gear) {
  const spec = inherentSpellOf(gear);
  if (!spec || casting.has(gear.uuid)) return null;
  casting.add(gear.uuid);
  try {
    return await castNow(actor, gear, spec);
  } finally {
    casting.delete(gear.uuid);
  }
}

/** castInherentSpell, once per item at a time. */
async function castNow(actor, gear, spec) {
  const on = inherentCopyOf(actor, gear);
  if (on?.system.active) return CarlDice.rollToggleSpell(actor, on);
  // Being switched on (by another client): leave it be.
  if (on && isPendingCopy(on)) return null;
  // Left switched off (a tidy-up that didn't happen): gone before it's cast.
  if (on) await on.delete().catch(() => null);
  if (!givesBonuses(gear)) {
    ui.notifications.warn(game.i18n.format("CARLRPG.InherentSpell.NotWorn", { item: gear.name }));
    return null;
  }
  const source = await sourceSpell(spec);
  if (!source) {
    ui.notifications.warn(
      game.i18n.format("CARLRPG.Consumable.NoSpell", { item: gear.name, spell: spec.name }),
    );
    return null;
  }
  const data = source.toObject();
  if (data.system?.isToggled) return switchOn(actor, gear, spec, data);

  // An Attack Spell is an Attack Action, as from a Scroll (helpers/consumables.mjs).
  const isAttack = (data.system?.castingKeywords ?? []).includes("attack");
  return takeAction(
    actor,
    isAttack ? "attack" : "other",
    game.i18n.format("CARLRPG.Actions.Label.Cast", { name: spec.name }),
    async (ctx) => {
      // Still cooling down: warn and ask, before anything is spent.
      const pass = await passCooldown(gear, { path: INHERENT_COOLDOWN_PATH, name: spec.name });
      if (!pass.ok) return null;
      const { item: spell, castAs } = buildScrollCast(actor, data, spec.rank);
      castAs.early = pass.early;
      const keywords = spell.system.castingKeywords ?? [];
      let message;
      if (keywords.includes("attack"))
        message = await CarlDice.rollAttack(actor, spell, {
          castAs,
          within: ctx,
          cooldownAsked: pass,
        });
      else if (keywords.includes("heal"))
        message = await CarlDice.rollHeal(actor, spell, { castAs, within: ctx });
      else if (spell.system.isPassive)
        message = await CarlDice.rollPassiveSpell(actor, spell, { castAs, within: ctx });
      else message = await CarlDice.rollSkillCheck(actor, spell, { castAs, within: ctx });
      if (!message) return null;
      await startInherentCooldown(actor, gear, spec, spell);
      return message;
    },
  );
}

/**
 * Switch a toggled Inherent Spell on: its copy goes on the actor at the
 * item's Rank, with no Mana and no cooldown of its own, and is switched on
 * the usual way (CarlDice._toggleSpell, free). A refused or cancelled cast
 * takes the copy away again.
 * @param {Actor} actor
 * @param {Item} gear
 * @param {{name: string, rank: number}} spec
 * @param {object} data  The Spell's data.
 * @returns {Promise<ChatMessage|null>}
 */
async function switchOn(actor, gear, spec, data) {
  if (refuseKnown(actor, data.name)) return null;
  return takeAction(
    actor,
    "other",
    game.i18n.format("CARLRPG.Actions.Label.Cast", { name: spec.name }),
    async () => {
      const pass = await passCooldown(gear, { path: INHERENT_COOLDOWN_PATH, name: spec.name });
      if (!pass.ok) return null;
      // Asked again: another client may have switched it on meanwhile.
      if (refuseKnown(actor, data.name)) return null;
      const copyData = foundry.utils.mergeObject(foundry.utils.deepClone(data), {
        // No Mana: no cost, and no Favored Class to add +1 for.
        system: { rank: spec.rank, manaCost: 0, favoredClasses: [], cooldown: "", active: false },
        // Marked as being switched on, so no client's tidy-up takes it
        // before _toggleSpell has.
        flags: {
          [SCOPE]: {
            [INHERENT_OF_FLAG]: gear.id,
            [INHERENT_NAME_FLAG]: spec.name,
            [INHERENT_PENDING_FLAG]: Date.now(),
          },
        },
      });
      delete copyData._id;
      delete copyData.folder;
      let message = null;
      let copy = null;
      try {
        [copy] = await actor.createEmbeddedDocuments("Item", [copyData]);
        if (!copy) return null;
        message = await CarlDice._toggleSpell(actor, copy, { free: true, early: pass.early });
        if (message && copy.system.active)
          await copy.update({ [`flags.${SCOPE}.${INHERENT_PENDING_FLAG}`]: null });
      } finally {
        if (copy && (!message || !copy.system.active)) await copy.delete().catch(() => null);
      }
      if (!message) return null;
      // The Spell's own cooldown counts, not the copy's (it has none).
      await startInherentCooldown(actor, gear, spec, data);
      return message;
    },
  );
}

/**
 * Refuse switching on a Spell the actor already has: learned, or another
 * item's switched on - two would share one Skill entry. Warns.
 * @param {Actor} actor
 * @param {string} name
 * @returns {boolean}  true: refused.
 */
function refuseKnown(actor, name) {
  if (!actor.items.some((i) => i.type === "spell" && sameSkillName(i.name, name))) return false;
  ui.notifications.warn(game.i18n.format("CARLRPG.InherentSpell.KnownAlready", { spell: name }));
  return true;
}

/**
 * The copies that should go: switched off (unless still being switched
 * on), or their item no longer worn or held, gone, or holding another Spell.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function staleInherentCopies(actor) {
  return (actor?.items ?? []).filter((item) => {
    if (!isInherentCopy(item)) return false;
    const gear = actor.items.get(item.getFlag(SCOPE, INHERENT_OF_FLAG));
    const spec = inherentSpellOf(gear);
    const madeFor = item.getFlag(SCOPE, INHERENT_NAME_FLAG) ?? item.name;
    if (!gear || !spec || !givesBonuses(gear) || !sameSkillName(madeFor, spec.name)) return true;
    return !item.system.active && !isPendingCopy(item);
  });
}

/**
 * Take away the copies that should go. Only the user whose change it was
 * does it, so it's done once. One switched on that goes with an Action
 * under way (its item taken off) comes back if that Action is undone -
 * noted now, before anything is awaited, while the Action is still open.
 * @param {Actor|null|undefined} actor
 */
async function tidyCopies(actor) {
  const stale = staleInherentCopies(actor);
  if (!stale.length) return;
  for (const copy of stale)
    if (copy.system.active) noteUndo(actor, copyRecord(actor, copy), { undoneLast: true });
  try {
    await actor.deleteEmbeddedDocuments(
      "Item",
      stale.map((i) => i.id),
    );
  } catch (err) {
    console.error(`CarlRPG | Switching off ${actor.name}'s Inherent Spells failed`, err);
  }
}

/** Register the hooks that switch an Inherent Spell off with its item (call once, from init). */
export function registerInherentSpells() {
  const mine = (userId) => userId === game.user.id;
  Hooks.on("updateItem", (item, changed, options, userId) => {
    if (mine(userId) && item.parent instanceof Actor) void tidyCopies(item.parent);
  });
  Hooks.on("deleteItem", (item, options, userId) => {
    if (mine(userId) && item.parent instanceof Actor) void tidyCopies(item.parent);
  });
  Hooks.on("updateActor", (actor, changed, options, userId) => {
    if (mine(userId) && "system" in changed) void tidyCopies(actor);
  });
}
