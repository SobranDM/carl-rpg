/**
 * A Mob Attack's "Target's Evade" (module/data/mob-attack.mjs `evadeMode`):
 * some stat blocks give the crawler Disadvantage - or Advantage - on their
 * Evade against one Attack. Not the Mob's own Advantage/Disadvantage (p.60),
 * which moves its to-hit (debuff-effects.mjs resolveDifficultyRows).
 *  - Set on the Attack, and changeable in its roll dialog (CarlDice.rollMobAttack).
 *  - Kept with the Attack: on each of its card's target rows, and in a
 *    phased fight's declaration (helpers/declarations.mjs) - so a Taunt's
 *    or Catch's re-aimed row keeps it too.
 *  - Every Evade against it gets a pre-ticked row in the Evade dialog (a
 *    DebuffRow, as size's is - helpers/size-advantage.mjs), so it nets
 *    with the crawler's own rows and can be unticked. The sheet's own Evade
 *    button isn't against an Attack and never gets it.
 */

/** The modes besides Normal (""). */
export const EVADE_MODES = ["advantage", "disadvantage"];

/**
 * A stored or chosen mode, checked: "advantage", "disadvantage", or "" (Normal).
 * @param {*} value
 * @returns {string}
 */
export function evadeModeOf(value) {
  return EVADE_MODES.includes(value) ? value : "";
}

/**
 * The choices for a "Target's Evade" select (the roll dialog's), with the
 * current one picked.
 * @param {string} selected
 * @returns {{value: string, label: string, selected: boolean}[]}
 */
export function evadeModeChoices(selected = "") {
  const mode = evadeModeOf(selected);
  return [
    ["", "CARLRPG.Dialog.Normal"],
    ["advantage", "CARLRPG.Dialog.Advantage"],
    ["disadvantage", "CARLRPG.Dialog.Disadvantage"],
  ].map(([value, key]) => ({
    value,
    label: game.i18n.localize(key),
    selected: value === mode,
  }));
}

/**
 * The Evade dialog's row for the Attack being Evaded: none for Normal.
 * Marked `attackEvade`, so the card notes it on its own line
 * (debuff-effects.mjs buildDebuffNote).
 * @param {string} mode  The Attack's evadeMode.
 * @param {string} mobName  Who made the Attack.
 * @returns {object[]}  0 or 1 DebuffRow.
 */
export function evadeModeRows(mode, mobName) {
  const kind = evadeModeOf(mode);
  if (!kind) return [];
  return [
    {
      id: `attack-evade-${kind}`,
      key: "attackEvade",
      conditionId: null,
      kind,
      value: 0,
      defaultOn: true,
      consume: false,
      attackEvade: true,
      label: game.i18n.format("CARLRPG.EvadeMode.Row", {
        mob: mobName || game.i18n.localize("CARLRPG.MobAttack.Unnamed"),
      }),
    },
  ];
}
