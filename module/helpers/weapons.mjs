/**
 * Weapons and Attacks. A crawler's Attack with a Weapon Skill needs a
 * matching weapon: one in hand (the Main or Off Hand), or one in the
 * Hotlist, which is swapped into the Main Hand for free as part of the
 * Attack Action ("Drawing or swapping a weapon from a Hotlist is free as
 * part of that Action", p.64; p.98). Hand-to-hand Skills, and Skills with
 * the Needs no weapon box (system.noWeapon: Improvised Weapons and natural
 * attacks in the book, or a GM's homebrew one), need none. A gear item
 * names the Skill it's wielded with in its Weapon Skill field
 * (system.weaponSkill).
 *
 * Only Characters are checked: a Pet fights with what it is, a Mob with its
 * printed Attacks, and Spells and Scroll casts need no weapon.
 */
import { isCrawler } from "./actor-kinds.mjs";
import { isHandToHand, withoutOutclassedUnarmed } from "./hand-to-hand.mjs";
import { isTwoHanded, isWeapon, isWeaponFor } from "./gear.mjs";
import { slugifySkillName } from "./modifiers.mjs";
import {
  findOwnedSkillLike,
  findSkillLikeItem,
  skillOrUntrainedCopy,
} from "./race-class-grants.mjs";

// What gear is lives in gear.mjs; re-exported for this module's callers.
export { isWeaponFor };

/**
 * Does this Attack need a weapon?
 * @param {Actor} actor
 * @param {Item} skill
 * @returns {boolean}
 */
export function needsWeapon(actor, skill) {
  if (!isCrawler(actor) || skill?.type !== "skill" || skill.system?.category !== "attack")
    return false;
  return !isHandToHand(skill) && !skill.system?.noWeapon;
}

/**
 * Can this crawler make this Attack, and with what?
 *  - no weapon needed, or a matching one in either hand: ready.
 *  - a matching one in the Hotlist: ready once it's swapped into the Main
 *    Hand (`swap`: its Hotlist slot and the item).
 *  - neither: not ready.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {{mainHand?: Item|null}} [options]  mainHand: treat this item as
 *   the one in the Main Hand (a swap about to happen).
 * @returns {{ready: boolean, weapon: Item|null, swap: {index: number, item: Item}|null}}
 */
export function attackReadiness(actor, skill, { mainHand } = {}) {
  if (!needsWeapon(actor, skill)) return { ready: true, weapon: null, swap: null };
  const slots = actor.system.gearSlots ?? {};
  const inMain =
    mainHand !== undefined ? mainHand : slots.mainHand ? actor.items.get(slots.mainHand) : null;
  // A two-handed item about to go in the Main Hand takes the Off Hand too.
  const inOff =
    mainHand && isTwoHanded(mainHand)
      ? null
      : slots.offHand
        ? actor.items.get(slots.offHand)
        : null;
  const held = [inMain, inOff].find((item) => isWeaponFor(item, skill));
  if (held) return { ready: true, weapon: held, swap: null };
  const hotlist = actor.system.hotlist ?? [];
  for (let index = 0; index < hotlist.length; index++) {
    const item = hotlist[index] ? actor.items.get(hotlist[index]) : null;
    if (item && item !== mainHand && isWeaponFor(item, skill))
      return { ready: true, weapon: item, swap: { index, item } };
  }
  return { ready: false, weapon: null, swap: null };
}

/**
 * The Attack! button's choices: the crawler's Attack Skills it can use now
 * (an outranked Unarmed Combat left out, as before), by name, each with the
 * weapon it would use and whether that's swapped in from the Hotlist.
 * @param {Actor} actor
 * @returns {{skill: Item, weapon: Item|null, swap: {index: number, item: Item}|null}[]}
 */
export function attackChoices(actor) {
  const skills = actor.items
    .filter((i) => i.type === "skill" && i.system.category === "attack")
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang, { sensitivity: "base" }));
  return withoutOutclassedUnarmed(actor, skills)
    .map((skill) => ({ skill, ...attackReadiness(actor, skill) }))
    .filter((choice) => choice.ready)
    .map(({ skill, weapon, swap }) => ({ skill, weapon, swap }));
}

/**
 * The Attack! button's untrained choices: the Attack Skill of each weapon
 * in hand or in the Hotlist that the crawler has no Ranks in. "Zero Ranks
 * means using it untrained" (p.181), so the Attack is rolled at Rank 0 with
 * Disadvantage (p.58). Each is a stand-in copy of the compendium Skill,
 * not added to the sheet (race-class-grants.mjs skillOrUntrainedCopy). A
 * Weapon Skill with no Attack Skill of that name anywhere is left out: its
 * Stat and damage aren't known.
 * @param {Actor} actor
 * @returns {Promise<{skill: Item, weapon: Item|null, swap: {index: number, item: Item}|null, untrained: true}[]>}
 */
export async function untrainedAttackChoices(actor) {
  if (!isCrawler(actor)) return [];
  const slots = actor.system.gearSlots ?? {};
  const carried = [slots.mainHand, slots.offHand, ...(actor.system.hotlist ?? [])]
    .map((id) => (id ? actor.items.get(id) : null))
    .filter(isWeapon);
  const seen = new Set();
  const choices = [];
  for (const weapon of carried) {
    const name = String(weapon.system.weaponSkill).trim();
    const slug = slugifySkillName(name);
    if (seen.has(slug)) continue;
    seen.add(slug);
    if (findOwnedSkillLike(actor, name, ["skill"])) continue;
    const source = await findSkillLikeItem(name, ["skill"]);
    if (source?.system?.category !== "attack") continue;
    const { skill } = await skillOrUntrainedCopy(actor, name, { types: ["skill"] });
    const readiness = attackReadiness(actor, skill);
    if (readiness.ready)
      choices.push({ skill, weapon: readiness.weapon, swap: readiness.swap, untrained: true });
  }
  return choices.sort((a, b) =>
    a.skill.name.localeCompare(b.skill.name, game.i18n.lang, { sensitivity: "base" }),
  );
}

/**
 * Whether this Skill is a stand-in that isn't on the actor's sheet (an
 * untrained Attack's, a Scroll's Spell): nothing may be written to it.
 * @param {Item|null|undefined} item
 * @returns {boolean}
 */
export function isStandIn(item) {
  const actor = item?.parent;
  return !!actor?.items && actor.items.get(item.id) !== item;
}

/**
 * Warn that this Attack has no weapon to use.
 * @param {Item} skill
 */
export function warnNoWeapon(skill) {
  ui.notifications.warn(game.i18n.format("CARLRPG.Weapon.NoWeapon", { skill: skill.name }));
}
