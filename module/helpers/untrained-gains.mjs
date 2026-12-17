/**
 * Skills tried untrained on the Tutorial Floors (Checks Without Skill
 * Ranks; corrected 2026-12-17, docs/release-0.8.11.md): "At the end of a
 * 2-hour session, gain 1 Rank in one Skill you attempted untrained during
 * that session. Then erase the Skills you wrote down. You cannot 'save'
 * them to be gained during subsequent sessions."
 *
 * Trying one adds it to the sheet at Rank 0, marked (CarlDice.learnByUse; a
 * later try marks it again): the mark is the book's note. The 2-Hour Tick
 * (apps/gm-toolbox.mjs) resolves them (chat/untrained-gain-card.mjs): every
 * one is unmarked, and the crawler gains Rank 1 in one of them. They never
 * roll an Advancement Check (documents/actor.mjs).
 */
import { isGearSkillCopy } from "./gear-skills.mjs";

/**
 * Whether this Skill is one tried untrained, still to be gained: at Rank 0
 * of its own, and not a copy from gear (that one is used with the gear's
 * Ranks, so it rolls its Advancement Check as before). By its own Rank, not
 * the live one: gear put on after the try doesn't make it a second Skill
 * to gain (code review, 2026-12-17).
 * @param {Item} item
 * @returns {boolean}
 */
export function isUntrainedTry(item) {
  return item?.type === "skill" && (Number(item.system?.rank) || 0) === 0 && !isGearSkillCopy(item);
}

/**
 * Whether this is a Skill tried untrained this session: one still to be
 * gained (isUntrainedTry), marked.
 * @param {Item} item
 * @returns {boolean}
 */
export function isTriedUntrained(item) {
  return isUntrainedTry(item) && !!item.system?.marked;
}

/**
 * The Skills the actor tried untrained this session, by name.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function triedUntrained(actor) {
  return actor.items.filter(isTriedUntrained).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Gain the Rank: the Skill is no longer untrained.
 * @param {Item} item
 * @returns {Promise<Item>}
 */
export async function gainTriedSkill(item) {
  await item.update({ "system.rank": 1, "system.marked": false });
  return item;
}
