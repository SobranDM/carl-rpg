/**
 * Grinding (Crawler Advancement, p.170): hours accrue toward a Skill until
 * they equal its current Rank, then an Advancement Check is rolled at once
 * ("Any penalties from Debuffs (Fatigued is common) apply to this check").
 *
 *  - "If you've been grinding for more hours than needed for a particular
 *    Skill, apply any additional hours to another Skill (you can't bank
 *    hours for the same Skill)" - the surplus is returned to the caller,
 *    which offers it via module/chat/grind-surplus-card.mjs.
 *  - "You cannot grind the same Skill more than once per day" is left to
 *    the GM (by the project owner's choice) - nothing here tracks days.
 *  - The grinding check is not an end-of-floor check: it gets no Race/Class
 *    "at the end of each floor, add 1" bonus, and it leaves the Skill's
 *    use-mark alone so that end-of-floor check still happens.
 *
 * Accrued hours live in the item's `grindHours` flag between grinds ("They
 * may accumulate from one day or even one floor to the next").
 *
 * Errata (ruled 2026-12-17, docs/release-0.8.10.md): Passive Skills can be
 * ground too, unless their "only increase by magical means" limitation (the
 * Advancement Gate) covers the Rank they're at. Only an innate Rank counts
 * (the Skill's own Rank, Race and Class grants included; not gear), and a
 * Passive Skill gains its Rank at once, with no Advancement Check.
 */
import CarlDice from "../dice/dice.mjs";
import { skillRankCap } from "./modifiers.mjs";
import { createCardMessage } from "../chat/chat-card.mjs";
import { isInherentCopy } from "./inherent-copy.mjs";

const SCOPE = "carl-rpg";
const GRINDABLE_TYPES = new Set(["skill", "spell", "damageEffect"]);

/**
 * Whether grinding hours may go into this item: a Skill/Spell/Damage Effect
 * the actor has at least Rank 1 in of its own (`system.rank`: Race and
 * Class grants are in it, gear bonuses aren't - a Skill only gear gives is
 * a Rank 0 copy), below its Rank cap, that can advance through use
 * (CarlDice.isAdvancedByUse - not a Passive Spell, and not past its
 * Advancement Gate). An Inherent Spell's copy has an item's fixed Rank
 * (p.220), so it isn't one.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {boolean}
 */
export function isGrindTarget(actor, item) {
  if (!item || !GRINDABLE_TYPES.has(item.type)) return false;
  if (isInherentCopy(item)) return false;
  const rank = item.system.rank ?? 0;
  if (rank < 1) return false;
  const cap = skillRankCap(actor.system, item.name);
  if (rank >= cap) return false;
  return CarlDice.isAdvancedByUse(item);
}

/**
 * Whether a grind target gains its Rank without an Advancement Check: a
 * Passive Skill (the errata, ruled 2026-12-17). Passive Damage Effects and
 * Spells still roll.
 * @param {Item} item
 * @returns {boolean}
 */
export function ranksUpWithoutCheck(item) {
  return item?.type === "skill" && !!item.system?.isPassive;
}

/**
 * `<option>` markup for a grind-target picker, labelled with each item's
 * Rank and accrued hours - shared by the GM Toolbox's Grind dialog and the
 * surplus card's dialog.
 * @param {Item[]} items
 * @returns {string}
 */
export function grindTargetOptions(items) {
  return items
    .map((item) => {
      const label = game.i18n.format("CARLRPG.Grind.TargetOption", {
        name: item.name,
        rank: item.system.rank,
        accrued: item.getFlag(SCOPE, "grindHours") ?? 0,
      });
      return `<option value="${item.id}">${foundry.utils.escapeHTML(label)}</option>`;
    })
    .join("");
}

/**
 * Put grinding hours into one Skill. Below its Rank threshold the hours are
 * just stored; at the threshold the stored hours reset, the Advancement
 * Check is rolled (with Debuff penalties) - or a Passive Skill simply gains
 * the Rank (ranksUpWithoutCheck) - and any hours beyond the threshold are
 * returned as surplus for another Skill.
 * @param {Actor} actor
 * @param {Item} item
 * @param {number} hours
 * @returns {Promise<{rolled: boolean, rankedUp: boolean, accrued: number, surplus: number}>}
 *   `rolled`: the threshold was reached (a check rolled, or a Passive Skill's
 *   Rank gained); `rankedUp`: the Rank rose.
 */
export async function applyGrindHours(actor, item, hours) {
  const rank = item.system.rank ?? 0;
  const accrued =
    (item.getFlag(SCOPE, "grindHours") ?? 0) + Math.max(0, Math.floor(Number(hours) || 0));

  if (accrued < rank) {
    await item.setFlag(SCOPE, "grindHours", accrued);
    ui.notifications.info(
      game.i18n.format("CARLRPG.Toolbox.GrindProgress", { name: item.name, accrued, rank }),
    );
    return { rolled: false, rankedUp: false, accrued, surplus: 0 };
  }

  await item.setFlag(SCOPE, "grindHours", 0);
  if (ranksUpWithoutCheck(item)) {
    const rankedUp = await rankUpPassive(actor, item);
    return { rolled: true, rankedUp, accrued: rank, surplus: accrued - rank };
  }
  ui.notifications.info(
    game.i18n.format("CARLRPG.Toolbox.GrindThresholdReached", { name: item.name }),
  );
  const check = await CarlDice.rollAdvancementCheck(actor, item, {
    debuffs: true,
    floorBonus: false,
    clearMark: false,
  });
  return { rolled: true, rankedUp: !!check?.success, accrued: rank, surplus: accrued - rank };
}

/**
 * A Passive Skill's grinding hours reached its Rank: it gains a Rank, up to
 * its cap, with a card saying so (no Advancement Check, ruled 2026-12-17).
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<boolean>}  Whether the Rank rose.
 */
async function rankUpPassive(actor, item) {
  const rank = item.system.rank ?? 0;
  const cap = skillRankCap(actor.system, item.name);
  if (rank >= cap) return false;
  const newRank = rank + 1;
  await item.update({ "system.rank": newRank });
  await createCardMessage({
    title: game.i18n.format("CARLRPG.Roll.AdvancementTitle", { name: item.name }),
    subtitle: game.i18n.format("CARLRPG.Grind.PassiveSubtitle", { rank: newRank }),
    body: `<p>${game.i18n.format("CARLRPG.Grind.PassiveRankUp", {
      name: foundry.utils.escapeHTML(actor.name),
      skill: foundry.utils.escapeHTML(item.name),
      rank: newRank,
    })}</p>`,
    img: item.img,
    badge: { label: "+1", type: "hit" },
    actor,
  });
  return true;
}

/** The safe grinding length (p.170): past it, each hour needs an Endurance Check. */
export const GRIND_SAFE_HOURS = 5;

/**
 * Bonus grinding hours for a Neighborhood Map or Borough Field Guide
 * (p.170), for a grind of 5 hours or more.
 */
export const GRIND_MAP_BONUS = { none: 0, map: 1, guide: 2 };

/**
 * How many Endurance Checks a grind of this length needs (p.170): one for
 * each hour past 5. Only this grind's hours count - nothing tracks the day
 * (ruled 2026-11-27).
 * @param {number} hours
 * @returns {number}
 */
export function grindEnduranceChecks(hours) {
  return Math.max(0, Math.floor(Number(hours) || 0) - GRIND_SAFE_HOURS);
}

/**
 * The hours of a grind that count (p.170), toward both the Skill and
 * the Level: up to 5 hours count as they are; past 5, only the hours whose
 * Endurance Check succeeded; then a Neighborhood Map's 1 or a Borough Field
 * Guide's 2 bonus hours, when the grind was 5 hours or more (ruled
 * 2026-11-27: the bonus counts toward the Level too).
 * @param {number} hours  The hours ground.
 * @param {number} [successes]  Endurance Checks passed (those past 5 hours).
 * @param {string} [map]  A GRIND_MAP_BONUS key: "none", "map" or "guide".
 * @returns {number}
 */
export function productiveGrindHours(hours, successes = 0, map = "none") {
  const h = Math.max(0, Math.floor(Number(hours) || 0));
  const passed = Math.min(grindEnduranceChecks(h), Math.max(0, Math.floor(Number(successes) || 0)));
  const base = h <= GRIND_SAFE_HOURS ? h : GRIND_SAFE_HOURS + passed;
  const bonus = h >= GRIND_SAFE_HOURS ? (GRIND_MAP_BONUS[map] ?? 0) : 0;
  return base + bonus;
}

/**
 * Who among those grinding together is the lowest Level (p.171: "The party
 * member with the lowest Level gains 1d2 Levels when they level up this
 * way. If there is a tie for lowest, no one rolls 1d2."). The party is
 * whoever the GM picked to grind (ruled 2026-11-27).
 * @param {Actor[]} actors  The characters grinding, at their Levels before it.
 * @returns {string|null}  The lowest one's id; null on a tie, or for none.
 */
export function lowestGrinder(actors) {
  const levels = (actors ?? []).map((a) => ({
    id: a.id,
    level: a.system.attributes?.level?.value ?? 1,
  }));
  if (!levels.length) return null;
  const min = Math.min(...levels.map((l) => l.level));
  const lowest = levels.filter((l) => l.level === min);
  return lowest.length === 1 ? lowest[0].id : null;
}

/**
 * Grinding toward a Level (p.171): "Keep a running total of all your
 * grinding hours and erase it only when you level up... You gain a Level
 * when you grind a number of hours equal to your current Level." The total
 * resets in CarlRPGActor#_preUpdate on any Level gain. The lowest Level
 * grinding (lowestGrinder) gains 1d2 Levels instead.
 * @param {Actor} actor  A character.
 * @param {number} hours
 * @param {{lowest?: boolean}} [options]  Whether they're the lowest Level grinding.
 * @returns {Promise<{leveled: boolean, total: number, gained: number}>}
 */
export async function addGrindLevelHours(actor, hours, { lowest = false } = {}) {
  if (actor?.type !== "character") return { leveled: false, total: 0, gained: 0 };
  const level = actor.system.attributes?.level?.value ?? 1;
  const total = (actor.system.grindLevelHours ?? 0) + Math.max(0, Math.floor(Number(hours) || 0));
  if (total < level || level >= 250) {
    await actor.update({ "system.grindLevelHours": total });
    return { leveled: false, total, gained: 0 };
  }
  const roll = lowest ? await new Roll("1d2").evaluate() : null;
  const newLevel = Math.min(250, level + (roll?.total ?? 1));
  const gained = newLevel - level;
  await actor.update({ "system.attributes.level.value": newLevel });
  const name = foundry.utils.escapeHTML(actor.name);
  const body = roll
    ? game.i18n.format("CARLRPG.Grind.LevelBodyLowest", {
        name,
        roll: roll.total,
        gained,
        level: newLevel,
      })
    : game.i18n.format("CARLRPG.Grind.LevelBody", { name, level: newLevel });
  await createCardMessage({
    title: game.i18n.localize("CARLRPG.Grind.LevelTitle"),
    body: `<p>${body}</p>`,
    actor,
    rolls: roll ? [roll] : undefined,
  });
  return { leveled: true, total, gained };
}
