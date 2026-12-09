/**
 * The roll dialog's Situational table (#49, ruled 2026-12-07; docs/
 * release-0.8.9.md): every situational source of a roll as one row - a
 * Debuff, a vehicle row, the target's Held or size, a gear or Skill
 * conditional modifier, and the locked ones (untrained, day/night, the Nat
 * 20 Evade bonus) - with what it does to the Roll, to the Difficulty, and to
 * Advantage. calcSituational adds the ticked rows up; the dialog shows that
 * as the Calculated row and fills "Roll with" from it. What "Roll with"
 * says is what is rolled.
 *
 * Pure: no DOM, no documents. The dialog (roll-prompt.mjs), its result and
 * the tests share it, so the numbers can't drift apart.
 */

/** Conditional modifier target types that change a to-hit or Check roll. */
export const TO_HIT_TYPES = ["skillRank", "stat", "rollMode", "custom"];

/** What a target-side Advantage or Disadvantage does to the Difficulty (p.60). */
const TARGET_ADVANTAGE_DIFFICULTY = 5;

/**
 * @typedef {object} SituationalRow
 * @property {string} key       Unique in the dialog.
 * @property {string|null} field  The checkbox's form name; null for a locked row.
 * @property {string} label
 * @property {string} detail    What it does, or where it comes from.
 * @property {string} group     "" for every Check the dialog rolls; an Attack's id for that one only.
 * @property {number} roll      Added to the roll (numbers only).
 * @property {{sign: 1|-1, formula: string}|null} dice  A formula added to the roll ("1d4").
 * @property {string} rollText  The Roll cell ("+2", "+1d4", "x2"); "" for none.
 * @property {number} diff      Added to the Difficulty.
 * @property {-1|0|1} targetAdv  The target's own Advantage (+1) or Disadvantage (-1):
 *   Difficulty +/-5, by the net of all such rows (debuff-effects.mjs resolveDifficultyRows).
 * @property {-1|0|1} adv       Advantage (+1) or Disadvantage (-1) on the d20.
 * @property {boolean} locked   Always applies: no checkbox.
 * @property {boolean} checked  Ticked to start.
 * @property {boolean} dexOnly  Woozy's "no DEX Mod": only while DEX is the Stat.
 * @property {boolean} actionOnly  A "next Action" Disadvantage: only while the
 *   Check uses an Action (dice.mjs checkActionRows).
 * @property {string|null} cmId  A conditional modifier's id: its several
 *   condition rows count once, whichever are ticked.
 * @property {string} [scale]  A multiply or override modifier's "x2" / "= 5":
 *   no number to add, so it's listed on the Calculated row and rolled by
 *   name (dice.mjs rollD20Check), a Modifier typed by hand included.
 */

const signed = (n) => (n > 0 ? `+${n}` : String(n));

/** A formula needs brackets to follow a sign: anything with an operator or a space. */
const bracket = (formula) => (/^[\w@.]+$/.test(formula) ? formula : `(${formula})`);

/**
 * A Debuff row (debuff-effects.mjs, decorated) as a table row. In "roll"
 * mode it changes the roller's d20 roll; in "difficulty" mode (a Mob
 * target's, or a Mob Attack's own) its Difficulty.
 * @param {object} row  A decorated DebuffRow, with `mode`.
 * @returns {SituationalRow}
 */
export function debuffRowToSituational(row) {
  const onDifficulty = row.mode === "difficulty";
  const value = Number(row.value) || 0;
  const numeric = row.kind === "penalty" || row.kind === "noDex";
  const adv = row.kind === "advantage" ? 1 : row.kind === "disadvantage" ? -1 : 0;
  return {
    key: `d:${row.id}`,
    field: `debuffs.${row.id}`,
    label: row.label,
    detail: row.detail ?? "",
    group: row.group ?? "",
    roll: numeric && !onDifficulty ? value : 0,
    dice: null,
    rollText: numeric && !onDifficulty && value ? signed(value) : "",
    diff: numeric && onDifficulty ? value : 0,
    targetAdv: onDifficulty ? adv : 0,
    adv: onDifficulty ? 0 : adv,
    locked: false,
    checked: !!row.defaultOn,
    dexOnly: !!row.dexOnly,
    actionOnly: !!row.actionOnly,
    cmId: null,
  };
}

/**
 * A conditional modifier's condition rows (modifiers.mjs conditionalModifiers),
 * one per condition, each counting the modifier once.
 * @param {object} cm
 * @returns {SituationalRow[]}
 */
export function conditionalToSituational(cm) {
  const raw = String(cm.value ?? "").trim();
  const n = Number(raw);
  const isNumber = raw !== "" && Number.isFinite(n);
  let roll = 0;
  let dice = null;
  let rollText = "";
  if (cm.mode === "multiply") rollText = `x${raw}`;
  else if (cm.mode === "override") rollText = `= ${raw}`;
  else {
    const sign = cm.mode === "subtract" ? -1 : 1;
    if (isNumber) {
      roll = sign * n;
      rollText = roll ? signed(roll) : "";
    } else if (raw) {
      dice = { sign, formula: raw };
      rollText = `${sign < 0 ? "-" : "+"}${raw}`;
    }
  }
  return (cm.conditions ?? []).map((cond) => ({
    key: `c:${cm.id}:${cond.id}`,
    field: `conditions.${cm.id}.${cond.id}`,
    label: cond.label,
    detail: cm.label ?? "",
    group: "",
    roll,
    dice,
    rollText,
    diff: 0,
    targetAdv: 0,
    adv: 0,
    locked: false,
    checked: !!cond.default,
    dexOnly: false,
    actionOnly: false,
    cmId: cm.id,
    scale: cm.mode === "multiply" || cm.mode === "override" ? rollText : "",
  }));
}

/**
 * A locked row: untrained, day/night, the Nat 20 Evade bonus.
 * @param {{key: string, label: string, detail?: string, adv?: number, group?: string}} row
 * @returns {SituationalRow}
 */
export function lockedToSituational(row) {
  const adv = Math.sign(Number(row.adv) || 0);
  return {
    key: `l:${row.key}`,
    field: null,
    label: row.label,
    detail: row.detail ?? "",
    group: row.group ?? "",
    roll: 0,
    dice: null,
    rollText: "",
    diff: 0,
    targetAdv: 0,
    adv,
    locked: true,
    checked: true,
    dexOnly: false,
    actionOnly: false,
    cmId: null,
  };
}

/**
 * Every row of a dialog: locked rows first, then the Debuff rows, then the
 * to-hit conditional modifiers (the rest of the conditionals - damage -
 * keep their own list).
 * @param {{lockedRows?: object[], debuffRows?: object[], conditionalModifiers?: object[], toHitTypes?: string[]}} args
 * @returns {SituationalRow[]}
 */
export function buildSituationalRows({
  lockedRows = [],
  debuffRows = [],
  conditionalModifiers = [],
  toHitTypes = TO_HIT_TYPES,
} = {}) {
  return [
    ...lockedRows.map(lockedToSituational),
    ...debuffRows.map(debuffRowToSituational),
    ...conditionalModifiers
      .filter((cm) => toHitTypes.includes(cm.targetType))
      .flatMap(conditionalToSituational),
  ];
}

/**
 * The roll's modifier as the Modifier field shows it: "-3", "0",
 * "-3 + 1d4".
 * @param {number} roll
 * @param {{sign: 1|-1, formula: string}[]} dice
 * @returns {string}
 */
export function modifierText(roll, dice = []) {
  let text = roll || !dice.length ? String(roll) : "";
  for (const { sign, formula } of dice) {
    if (!text) text = sign < 0 ? `-${bracket(formula)}` : formula;
    else text += ` ${sign < 0 ? "-" : "+"} ${bracket(formula)}`;
  }
  return text;
}

/**
 * The ticked rows added up: the Calculated row, and what "Roll with" starts at.
 * @param {SituationalRow[]} rows  One Check's rows (every-Check rows and its own).
 * @param {(row: SituationalRow) => boolean} isOn  Whether a row is ticked (locked rows always are).
 * @param {number|null} [base]  The Difficulty before these rows.
 * @returns {{roll: number, dice: object[], modifier: string, diff: number, difficulty: number|null, adv: number, dis: number, mode: "normal"|"advantage"|"disadvantage"}}
 */
export function calcSituational(rows, isOn, base = null) {
  let roll = 0;
  let diff = 0;
  let adv = 0;
  let dis = 0;
  let targetNet = 0;
  const dice = [];
  const scales = [];
  const counted = new Set();
  for (const row of rows) {
    if (!row.locked && !isOn(row)) continue;
    // A conditional modifier counts once, whichever of its conditions is ticked.
    if (row.cmId) {
      if (counted.has(row.cmId)) continue;
      counted.add(row.cmId);
    }
    roll += row.roll || 0;
    if (row.dice) dice.push(row.dice);
    if (row.scale) scales.push(row.scale);
    diff += row.diff || 0;
    if (row.adv > 0) adv += 1;
    else if (row.adv < 0) dis += 1;
    targetNet += row.targetAdv || 0;
  }
  diff += Math.sign(targetNet) * TARGET_ADVANTAGE_DIFFICULTY;
  return {
    roll,
    dice,
    // Ticked multiply/override modifiers ("x2"): shown, not in `modifier`.
    scales,
    modifier: modifierText(roll, dice),
    diff,
    difficulty: base === null || base === undefined ? null : base + diff,
    adv,
    dis,
    mode: adv > dis ? "advantage" : adv < dis ? "disadvantage" : "normal",
  };
}

/**
 * A modifier typed as whole numbers only ("-3", "+2 - 1"): its value, else
 * null (a formula: "1d4", "@str").
 * @param {string} text
 * @returns {number|null}
 */
export function plainNumber(text) {
  const compact = String(text ?? "").replace(/\s+/g, "");
  if (!compact) return 0;
  if (!/^[+-]?\d+([+-]\d+)*$/.test(compact)) return null;
  return compact.match(/[+-]?\d+/g).reduce((sum, n) => sum + Number(n), 0);
}

/**
 * "Roll with" against the Calculated row: what was changed by hand, and how
 * to roll it.
 *  - difficulty: the Difficulty as entered (null: none).
 *  - modifier: the hand change to add when the entered modifier and the
 *    calculated one are both plain numbers (the sources stay on the roll,
 *    each by name); else `override` is the entered formula, rolled instead
 *    of the sources' to-hit terms.
 * @param {ReturnType<typeof calcSituational>} calc
 * @param {{difficulty: number|null, modifier: string, mode: string|null}} entered
 *   mode null: no dropdown (a Mob Attack).
 * @returns {{mode: string, modifier: number, override: string|null, difficulty: number|null, changed: {difficulty: boolean, modifier: boolean, mode: boolean}}}
 */
export function compareRollWith(calc, entered) {
  const mode = entered.mode ?? calc.mode;
  const typed = String(entered.modifier ?? "").trim() || "0";
  const same = typed.replace(/\s+/g, "") === calc.modifier.replace(/\s+/g, "");
  const typedNumber = plainNumber(typed);
  let modifier = 0;
  let override = null;
  if (!same) {
    if (typedNumber !== null && !calc.dice.length) modifier = typedNumber - calc.roll;
    else override = typed;
  }
  const difficulty = entered.difficulty;
  return {
    mode,
    modifier,
    override,
    difficulty,
    changed: {
      difficulty: difficulty !== calc.difficulty,
      modifier: !same && (override !== null || modifier !== 0),
      mode: mode !== calc.mode,
    },
  };
}
