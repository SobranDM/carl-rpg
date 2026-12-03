/**
 * A switched-on Inherent Spell's copy (helpers/inherent-spells.mjs): the
 * Spell put on the actor while its gear item's Spell is on. It isn't a
 * Spell the actor knows - the Spells list, the Hotlist, Spellbooks, Skill
 * potions and "a Skill you own" all pass it by. No imports, so any helper
 * can ask.
 */

const SCOPE = "carl-rpg";

/** The flag on a copy naming its gear item's id. */
export const INHERENT_OF_FLAG = "inherentOf";

/**
 * The flag on a copy still being switched on: when it was made (ms). The
 * tidy-up leaves such a copy alone for a while, even on another client.
 */
export const INHERENT_PENDING_FLAG = "inherentPending";

/**
 * The flag on a copy holding the item's Spell name it was made for (the
 * Spell found may be spelled a little differently): another name on the
 * item since, and the copy goes.
 */
export const INHERENT_NAME_FLAG = "inherentName";

/** How long a copy being switched on is left alone (ms). */
export const PENDING_MS = 2 * 60 * 1000;

/**
 * Is this Spell an Inherent Spell's copy? Plain data will do.
 * @param {Item|object|null|undefined} item
 * @returns {boolean}
 */
export function isInherentCopy(item) {
  return (
    item?.type === "spell" &&
    !!foundry.utils.getProperty(item, `flags.${SCOPE}.${INHERENT_OF_FLAG}`)
  );
}

/**
 * Is this copy still being switched on (made a moment ago, not yet on)?
 * @param {Item} item
 * @returns {boolean}
 */
export function isPendingCopy(item) {
  const since = Number(foundry.utils.getProperty(item, `flags.${SCOPE}.${INHERENT_PENDING_FLAG}`));
  return !!since && Date.now() - since < PENDING_MS;
}

/**
 * Undo records that put back these gear items' switched-on copies, for an
 * Action that takes the items off (helpers/action-undo.mjs `copy`). Run
 * after the gear is back, so they go first in the Action's list.
 * @param {Actor} actor
 * @param {string[]} gearIds
 * @returns {object[]}
 */
export function inherentCopyRecords(actor, gearIds) {
  return (actor?.items ?? [])
    .filter(
      (i) =>
        isInherentCopy(i) &&
        i.system.active &&
        gearIds.includes(foundry.utils.getProperty(i, `flags.${SCOPE}.${INHERENT_OF_FLAG}`)),
    )
    .map((i) => copyRecord(actor, i));
}

/**
 * The undo record that puts one copy back, switched on.
 * @param {Actor} actor
 * @param {Item} copy
 * @returns {object}
 */
export function copyRecord(actor, copy) {
  const data = copy.toObject();
  data.system.active = true;
  delete data.flags?.[SCOPE]?.[INHERENT_PENDING_FLAG];
  return { t: "copy", actorUuid: actor.uuid, data };
}
