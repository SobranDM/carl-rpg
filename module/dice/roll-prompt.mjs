/**
 * Roll-options dialog. Its situational sources - Debuffs, vehicle rows, the
 * target's Held or size, gear and Skill conditions (ChangeEntry.conditions,
 * modifiers.mjs: NEVER auto-evaluated; this dialog is the only place
 * they're applied, as the player/GM ticks them), and locked rows
 * (untrained, day/night, the Nat 20 Evade bonus) - are one table
 * (dice/situational.mjs, #49). "Roll with" (Difficulty, Modifier,
 * Normal/Advantage/Disadvantage) is filled from it and is what's rolled.
 */
import { showCarlDialog, rollButton, cancelButton } from "../apps/carl-dialog.mjs";
import { slugifySkillName } from "../helpers/modifiers.mjs";
import { opposedFieldsHtml, readOpposed, wireOpposed } from "./opposed.mjs";
import { evadeModeChoices, evadeModeOf } from "../helpers/evade-mode.mjs";
import {
  TO_HIT_TYPES,
  buildSituationalRows,
  calcSituational,
  compareRollWith,
} from "./situational.mjs";

/**
 * When a Damage Effect with more than one `parentSkills` entry is rolled
 * directly (CarlDice.rollDamageEffect), the player must pick which owned
 * Skill/Spell candidate to attack with - one button per candidate, plus
 * Cancel. Not needed (and never called) when there's only one candidate.
 * @param {Item} damageEffectItem
 * @param {Item[]} candidates  Owned Skill/Spell items matching parentSkills.
 * @returns {Promise<string|null>} The chosen candidate's id, or null if cancelled.
 */
export async function promptParentSkillChoice(damageEffectItem, candidates) {
  const buttons = candidates.map((c) => ({
    action: c.id,
    label: c.name,
    callback: () => c.id,
  }));
  buttons.push(cancelButton());
  return showCarlDialog({
    title: game.i18n.format("CARLRPG.Dialog.ChooseParentSkillTitle", {
      name: damageEffectItem.name,
    }),
    content: `<p>${game.i18n.format("CARLRPG.Dialog.ChooseParentSkillBody", { name: damageEffectItem.name })}</p>`,
    buttons,
  });
}

/**
 * Conditional modifiers relevant to rolling a specific skill/spell/damage
 * effect: every conditionalModifier targeting that skill by name
 * (skillRank/skillDamage), plus every non-skill-scoped one
 * (stat/resource/rollMode/custom), which are offered on any roll for this
 * actor, plus - for an Attack roll - every skillRank/skillDamage-targeted
 * conditionalModifier sourced from one of `extraSourceItemIds` (a Damage
 * Effect candidate for this Attack). A Damage Effect's own conditions
 * target ITSELF, not the parent Skill (e.g. Choke Out/Smush/Skullcracker's
 * grapple-check bonuses), so without this they'd never surface at all when
 * rolling the Skill they're attached to. Surfacing every CANDIDATE's
 * conditions here (not just the one that ends up chosen) is deliberate -
 * CarlDice.rollAttack narrows to only the actually-chosen Damage Effect's
 * conditions once it's known, after the dialog resolves.
 * @param {foundry.abstract.TypeDataModel} actorSystem
 * @param {string|null} skillName
 * @param {string[]} [extraSourceItemIds]
 * @returns {object[]}
 */
export function collectApplicableConditionalModifiers(
  actorSystem,
  skillName = null,
  extraSourceItemIds = [],
) {
  const list = actorSystem?.conditionalModifiers ?? [];
  const skillKey = skillName ? slugifySkillName(skillName) : null;
  return list.filter((cm) => {
    if (cm.targetType === "skillRank" || cm.targetType === "skillDamage") {
      if (skillKey && slugifySkillName(cm.target) === skillKey) return true;
      return extraSourceItemIds.includes(cm.sourceItemId);
    }
    return true;
  });
}

/**
 * The Stat dropdown for a Skill Check or Attack (Off-Stat, "Determine the
 * Approach", p.58 - Survival rolled with INT instead of CON, p.77): every
 * Stat, the Skill's governing one picked. A Skill with none also offers
 * "None" (no Stat Mod), picked.
 * @param {string} governing  The Skill's governingStat ("" for none).
 * @returns {{selected: string, governing: string, options: {key: string, label: string, selected: boolean}[]}}
 */
export function buildStatChoice(governing = "") {
  const stats = CONFIG.CARLRPG.stats ?? {};
  const keys = [...(governing && !(governing in stats) ? [governing] : []), ...Object.keys(stats)];
  const options = keys.map((key) => ({
    key,
    label: game.i18n.localize(stats[key] ?? key),
    selected: key === governing,
  }));
  if (!governing)
    options.unshift({
      key: "",
      label: game.i18n.localize("CARLRPG.Dialog.NoStat"),
      selected: true,
    });
  return { selected: governing, governing, options };
}

/**
 * The Stat a roll uses: the dialog's choice when it offered one, else the
 * Skill's own.
 * @param {{statKey?: string}} options  promptRollOptions' result (or the defaults used without a dialog).
 * @param {string} governing
 * @returns {string}
 */
export function chosenStat(options, governing = "") {
  return typeof options?.statKey === "string" ? options.statKey : (governing ?? "");
}

/**
 * The card's note when a roll used another Stat than its Skill's (Off-Stat,
 * p.58): "Rolled with INT instead of CON (Off-Stat)". "" when it didn't.
 * @param {string} statKey
 * @param {string} governing
 * @returns {string}  Trusted HTML.
 */
export function offStatNote(statKey, governing = "") {
  if ((statKey ?? "") === (governing ?? "")) return "";
  const abbr = (key) =>
    key
      ? game.i18n.localize(CONFIG.CARLRPG.statAbbreviations?.[key] ?? key)
      : game.i18n.localize("CARLRPG.Dialog.NoStat");
  const text = governing
    ? game.i18n.format("CARLRPG.Dialog.OffStatNote", {
        stat: abbr(statKey),
        governing: abbr(governing),
      })
    : game.i18n.format("CARLRPG.Dialog.OffStatNoteNoGoverning", { stat: abbr(statKey) });
  return `<p class="carl-off-stat-note"><i class="fas fa-shuffle" aria-hidden="true"></i> ${foundry.utils.escapeHTML(text)}</p>`;
}

/**
 * @param {object} options
 * @param {string} options.title
 * @param {number|null} [options.difficulty]  The Difficulty before the
 *   table's rows (a Mob target's Debuffs, ...): "Roll with" starts at it
 *   plus theirs.
 * @param {boolean} [options.untrained]  A locked Disadvantage row (Rank 0, p.58).
 * @param {{key: string, label: string, detail?: string, adv: number}[]} [options.lockedRows]
 *   Other rows that always apply (day/night, the Nat 20 Evade bonus).
 * @param {"advantage"|null} [options.defaultAdvantage]  A locked Advantage
 *   row with the Nat 20 Evade bonus's label (older callers).
 * @param {Array<[number|string, string]>} [options.baseTerms]  The roll's
 *   standing terms after the d20, without the Stat (rollD20Check's terms):
 *   the "Base roll" line. With a statChoice, `statMods` adds the Stat picked.
 * @param {Object<string, number>} [options.statMods]  Each Stat's Mod.
 * @param {boolean} [options.showDifficulty]
 * @param {object[]} [options.conditionalModifiers]  From collectApplicableConditionalModifiers():
 *   the ones of `toHitTypes` are table rows, the rest (damage) a list of their own.
 * @param {string[]} [options.toHitTypes]  Defaults to dice/situational.mjs TO_HIT_TYPES.
 * @param {{id: string, name: string, rank: number}[]} [options.damageEffectChoices]  Rank-0
 *   entries are expected to already be filtered out by the caller (docs/known-gaps.md 1.5).
 * @param {{manaCost: number, description: string, isBase: boolean}[]} [options.manaCostChoices]
 *   Spell Mana-cost variants (docs/known-gaps.md 1.6) - index 0 is always the base cost
 *   (`isBase: true`). Built by the caller (module/dice/dice.mjs's buildManaCostChoices).
 * @param {object[]} [options.debuffRows]  Decorated DebuffRows (module/helpers/
 *   debuff-effects.mjs's decorateRows): table rows, ticked per defaultOn, so
 *   the roller can untick a debuff the fiction says doesn't apply. A row
 *   with a `group` is that Attack's alone (`attacks`).
 * @param {{id: string, label: string, difficulty: number|null}[]} [options.attacks]
 *   An Evade answering several Attacks (p.81; the Reaction card): the
 *   table groups rows "Every Attack" / "<Attack> only", and "Roll with"
 *   has a line per Attack. The result's `perAttack` has each one's.
 * @param {string} [options.sizeNote]  An Attack's note that its targets'
 *   sizes disagree, so no size Advantage/Disadvantage row (p.85;
 *   helpers/size-advantage.mjs).
 * @param {boolean} [options.showRollMode]  false: no d20 (a Mob Attack,
 *   CarlDice.rollMobAttack) - no Roll or Adv/Disadv columns, no Modifier
 *   or dropdown.
 * @param {string|null} [options.evadeMode]  A Mob Attack's "Target's Evade"
 *   select (helpers/evade-mode.mjs), set to this; null: no select. The
 *   result's `evadeMode` is the one picked.
 * @param {string|null} [options.difficultyLabel]  Overrides the Difficulty
 *   field's label (a Mob Attack's "To-Hit").
 * @param {{key: string, label: string, value: number|null, selected?: boolean}[]} [options.difficultyPresets]
 *   p.59's formulas (module/helpers/rules.mjs's buildDifficultyPresets): the
 *   selected one names where the Difficulty came from.
 * @param {{name: string}[]} [options.areaTargets]  The targeted tokens, in
 *   order - shown as Splash checkboxes for an Area Attack (p.83).
 * @param {boolean} [options.isArea]  Pre-ticks "Area Attack".
 * @param {string} [options.weaponNote]  A note that the weapon is swapped in
 *   from the Hotlist for this Attack (module/helpers/weapons.mjs).
 * @param {boolean|null} [options.usesAction]  In a fight: show a "Uses an
 *   Action" box, ticked or not (helpers/actions.mjs). null: no box.
 * @param {{selected: string, governing: string, options: object[]}|null} [options.statChoice]
 *   A Skill Check's or Attack's Stat dropdown (buildStatChoice) - Off-Stat.
 *   The result's `statKey` is the Stat picked. A row marked `dexOnly` (Woozy's
 *   "no DEX Mod") shows only while DEX is picked.
 * @param {{choices: {id: string, label: string}[], selected: string|null,
 *   load: (id: string) => Promise<object|null>, select?: boolean,
 *   label?: string, placeholder?: string}} [options.skillPicker]
 *   The Attack! button's Attack Skill choice (CarlDice.chooseAttack), first
 *   in the dialog, as radios - or, with `select`, a dropdown for a long list
 *   (the Untrained Check's, CarlDice.chooseUntrainedCheck), `placeholder`
 *   first while nothing is picked. `label`: its label's lang key.
 *   `selected` is drawn picked, with its options
 *   (these same arguments); picking another calls load(id) for its options
 *   and redraws the rest of the dialog for it, calculated afresh. With
 *   nothing selected only the choice shows.
 * @param {object|null} [options.opposedChoice]  The Opposed controls (dice/
 *   opposed.mjs buildOpposedChoice): its Difficulty is the dialog's base to
 *   start; the result's `opposed` is who opposed it (readOpposed), or null.
 * @returns {Promise<object|null>} null if the dialog was cancelled/closed. Else:
 *   - advantage: the dropdown, final ("normal"|"advantage"|"disadvantage").
 *   - difficulty: the Difficulty entered, less what the ticked Difficulty
 *     rows add - so a caller that adds them back (resolveDifficultyRows)
 *     gets what was entered (null: none).
 *   - modifier: a hand change to the modifier, as a number (0: none).
 *   - final: {mode, override, changed, note} - rollD20Check's `final`: the
 *     d20 is `mode`, not netted again; `override` (a formula typed by hand)
 *     replaces the sources' to-hit terms; `note` is the card's line naming
 *     what was changed by hand ("" for nothing).
 *   - checked, checkedDebuffs: the ticked conditional and Debuff rows (each
 *     still applies its own effects: consumption, a free Evade).
 *   - perAttack (with `attacks`): {[id]: {advantage, difficulty, modifier, final}}.
 *   - damageEffectId, manaCostChoice, isArea, splash, usesAction, statKey,
 *     skillId, evadeMode, opposed: as before.
 */
export async function promptRollOptions(options = {}) {
  const { title, skillPicker = null } = options;
  // The options the dialog currently shows - a picked Attack Skill's.
  let current = withDefaults(options);
  let selected = skillPicker?.selected ?? null;
  // Its table and lines, for the live recalculation and the result.
  let model = situationalModel(current);

  const result = await showCarlDialog({
    title,
    template: ROLL_OPTIONS_TEMPLATE,
    context: rollContext(current, model, { skillPicker, selected }),
    buttons: [rollButton(), cancelButton()],
    // Wide enough for the Situational table's four columns.
    position: { width: 540 },
    classes: ["carl-roll-dialog"],
    onRender: (event, dialog) => {
      const root = dialog.element ?? dialog;
      wireRollOptions(root, current, () => model);
      if (!skillPicker || !(root instanceof HTMLElement)) return;
      setRollEnabled(root, !!selected);
      // A newer pick supersedes a load still in flight.
      let pending = 0;
      root.addEventListener("change", async (changeEvent) => {
        if (!changeEvent.target.matches?.("[data-carl-attack-skill]")) return;
        const id = changeEvent.target.value || null;
        const ticket = ++pending;
        setRollEnabled(root, false);
        const args = id ? await skillPicker.load(id) : null;
        if (ticket !== pending) return;
        selected = args ? id : null;
        // Another Skill is calculated afresh (#49 ruling 5): untrained or
        // not, its own rows - nothing typed is carried over.
        current = withDefaults({ ...(args ?? {}), title });
        model = situationalModel(current);
        const html = await foundry.applications.handlebars.renderTemplate(
          ROLL_OPTIONS_TEMPLATE,
          rollContext(current, model, { skillPicker, selected }),
        );
        if (ticket !== pending) return;
        root.querySelector(".carl-dialog-body")?.replaceWith(htmlToElement(html));
        wireRollOptions(root, current, () => model);
        setRollEnabled(root, !!selected);
        dialog.setPosition?.({ height: "auto" });
      });
    },
  });
  if (!result) return null;
  if (skillPicker && !selected) return null;

  const {
    conditionalModifiers,
    debuffRows,
    areaTargets,
    usesAction,
    statChoice,
    opposedChoice,
    evadeMode,
  } = current;
  // Each conditionalModifier may list multiple alternative conditions (e.g.
  // "attacking from behind OR flanking"); checking any one of them applies
  // the change once (OR logic, no double-counting).
  const checked = new Set();
  for (const cm of conditionalModifiers) {
    const changeConditions = result.conditions?.[cm.id] ?? {};
    if (Object.values(changeConditions).some(Boolean)) checked.add(cm.id);
  }

  const checkedDebuffs = new Set(
    debuffRows.filter((row) => result.debuffs?.[row.id]).map((row) => row.id),
  );

  // "Roll with" against the Calculated rows: what's rolled, and what was
  // changed by hand.
  // Woozy's "no DEX Mod" row is hidden, not off, while another Stat is picked.
  const pickedStat = statChoice
    ? typeof result.stat === "string"
      ? result.stat
      : statChoice.selected
    : "dex";
  // A "next Action" row is off while "Uses an Action" is unticked.
  const isOn = (row) =>
    !!foundry.utils.getProperty(result, row.field) &&
    (!row.dexOnly || pickedStat === "dex") &&
    (!row.actionOnly || usesAction === null || !!result.usesAction);
  const lines = model.lines.map((line) => {
    const calc = calcSituational(line.rows, isOn, line.base);
    const entered = readLine(result, line, current, calc);
    const compared = compareRollWith(calc, entered);
    // A formula Foundry can't roll: warn, and roll the calculated modifier.
    if (compared.override && !Roll.validate(compared.override)) {
      ui.notifications.warn(
        game.i18n.format("CARLRPG.Dialog.BadModifier", { formula: compared.override }),
      );
      compared.override = null;
      compared.changed.modifier = false;
    }
    return { line, calc, compared };
  });
  const lineResult = ({ line, calc, compared }) => ({
    advantage: compared.mode,
    // The caller adds the ticked Difficulty rows back (resolveDifficultyRows).
    difficulty: compared.difficulty === null ? null : compared.difficulty - calc.diff,
    modifier: compared.modifier,
    final: {
      mode: compared.mode,
      override: compared.override,
      changed: compared.changed,
      note: lockedNote(line.rows) + changedNote(calc, compared, current),
      locked: line.rows.filter((r) => r.locked),
    },
  });
  const main = lineResult(lines[0]);

  return {
    checkedDebuffs,
    ...main,
    checked,
    ...(model.grouped
      ? { perAttack: Object.fromEntries(lines.map((l) => [l.line.id, lineResult(l)])) }
      : {}),
    damageEffectId: result.damageEffectId || null,
    manaCostChoice:
      result.manaCostChoice !== undefined && result.manaCostChoice !== ""
        ? Number(result.manaCostChoice)
        : 0,
    isArea: areaTargets.length ? !!result.isArea : false,
    splash: new Set(
      areaTargets.map((_, i) => i).filter((i) => result.isArea && result.splash?.[i]),
    ),
    // null when the box wasn't offered (not in a fight).
    usesAction: usesAction === null ? null : !!result.usesAction,
    // The Stat picked (Off-Stat), when the dialog offered one.
    ...(statChoice
      ? { statKey: typeof result.stat === "string" ? result.stat : statChoice.selected }
      : {}),
    ...(skillPicker ? { skillId: selected } : {}),
    // A Mob Attack's "Target's Evade" picked, when the dialog offered it.
    ...(evadeMode === null ? {} : { evadeMode: evadeModeOf(result.evadeMode) }),
    // Who opposed it (dice/opposed.mjs), or null.
    opposed: readOpposed(result, opposedChoice),
  };
}

const ROLL_OPTIONS_TEMPLATE = "systems/carl-rpg/templates/dialog/roll-options.hbs";

/** promptRollOptions' arguments with their defaults filled in. */
function withDefaults({
  title,
  difficulty = null,
  showDifficulty = true,
  defaultAdvantage = null,
  untrained = false,
  lockedRows = [],
  baseTerms = null,
  statMods = {},
  conditionalModifiers = [],
  toHitTypes = TO_HIT_TYPES,
  damageEffectChoices = [],
  manaCostChoices = [],
  debuffRows = [],
  attacks = [],
  sizeNote = "",
  showRollMode = true,
  evadeMode = null,
  difficultyLabel = null,
  difficultyPresets = [],
  areaTargets = [],
  isArea = false,
  weaponNote = "",
  usesAction = null,
  statChoice = null,
  opposedChoice = null,
  keepDifficulty = false,
} = {}) {
  const locked = [...lockedRows];
  if (untrained)
    locked.unshift({
      key: "untrained",
      label: game.i18n.localize("CARLRPG.Dialog.Untrained"),
      detail: game.i18n.localize("CARLRPG.Dialog.UntrainedDetail"),
      adv: -1,
    });
  if (defaultAdvantage === "advantage")
    locked.push({
      key: "auto",
      label: game.i18n.localize("CARLRPG.Dialog.AdvantageAutoApplied"),
      adv: 1,
    });
  return {
    title,
    difficulty: opposedChoice ? opposedChoice.difficulty : difficulty,
    showDifficulty,
    lockedRows: locked,
    baseTerms,
    statMods,
    conditionalModifiers,
    toHitTypes,
    damageEffectChoices,
    manaCostChoices,
    debuffRows,
    attacks: attacks.length > 1 ? attacks : [],
    sizeNote,
    showRollMode,
    evadeMode,
    difficultyLabel,
    difficultyPresets,
    areaTargets,
    isArea,
    weaponNote,
    usesAction,
    statChoice,
    opposedChoice,
    keepDifficulty,
  };
}

/**
 * The dialog's table rows and its "Roll with" lines: one, or one per Attack
 * (each with the every-Attack rows and its own).
 * @param {object} args  withDefaults' result.
 */
function situationalModel(args) {
  const rows = buildSituationalRows(args);
  const grouped = args.attacks.length > 1;
  const lines = grouped
    ? args.attacks.map((attack) => ({
        id: attack.id,
        label: attack.label,
        base: attack.difficulty ?? null,
        rows: rows.filter((r) => !r.group || r.group === attack.id),
        names: {
          difficulty: `with.${attack.id}.difficulty`,
          modifier: `with.${attack.id}.modifier`,
          advantage: `with.${attack.id}.advantage`,
        },
      }))
    : [
        {
          id: "main",
          label: "",
          base: args.difficulty,
          rows,
          names: { difficulty: "difficulty", modifier: "modifier", advantage: "advantage" },
        },
      ];
  return { rows, grouped, lines };
}

/** The template's context for these arguments. */
function rollContext(args, model, { skillPicker, selected }) {
  const ticked = (row) =>
    row.checked &&
    (!row.dexOnly || statIsDex(args)) &&
    (!row.actionOnly || args.usesAction !== false);
  return {
    // Unique per dialog, for a label's `for` (two dialogs may be open).
    idPrefix: `carl-roll-${foundry.utils.randomID()}`,
    // The help icon's tooltip as plain text, for screen readers.
    difficultyHelpText: game.i18n
      .localize("CARLRPG.Dialog.DifficultyPresetHelp")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    showDifficulty: args.showDifficulty,
    situational: situationalContext(args, model, ticked),
    otherConditions: args.conditionalModifiers.filter(
      (cm) => !args.toHitTypes.includes(cm.targetType),
    ),
    damageEffectChoices: args.damageEffectChoices,
    manaCostChoices: args.manaCostChoices,
    // A choice marked `selected` is drawn picked, in place of None or the
    // base cost (CarlDice.chooseAttack keeps its first dialog's picks).
    damageEffectPicked: args.damageEffectChoices.some((de) => de.selected),
    manaCostPicked: args.manaCostChoices.some((mc) => mc.selected),
    // Why an Attack has no size row (helpers/size-advantage.mjs), or "".
    sizeNote: args.sizeNote,
    showRollMode: args.showRollMode,
    // A Mob Attack's Advantage/Disadvantage on its target's Evade, or null.
    evadeModeChoices: args.evadeMode === null ? null : evadeModeChoices(args.evadeMode),
    difficultyLabel: args.difficultyLabel,
    // Where the pre-filled Difficulty came from ("Unopposed: 16"), or nothing.
    difficultyBasis: args.opposedChoice
      ? args.opposedChoice.label
      : difficultyBasisOf(args.difficultyPresets),
    // The Opposed controls (dice/opposed.mjs), trusted HTML.
    opposedHtml: opposedFieldsHtml(args.opposedChoice),
    baseLine: baseLine(args, args.statChoice?.selected),
    areaTargets: args.areaTargets,
    isArea: args.isArea,
    weaponNote: args.weaponNote,
    // In a fight: whether this roll spends one of the roller's Actions.
    showUsesAction: args.usesAction !== null,
    usesAction: !!args.usesAction,
    statChoice: args.statChoice,
    // Woozy's "no DEX Mod" row only matters while DEX is picked.
    statIsDex: statIsDex(args),
    // A "next Action" Disadvantage row only shows while the Check uses one.
    actionShown: args.usesAction !== false,
    skillPicker: skillPicker
      ? {
          choices: skillPicker.choices,
          selected,
          select: !!skillPicker.select,
          label: skillPicker.label ?? "CARLRPG.Weapon.AttackSkill",
          placeholder: skillPicker.placeholder ?? "",
        }
      : null,
    // With a picker, nothing else shows until an Attack Skill is picked.
    hideOptions: !!skillPicker && !selected,
  };
}

const statIsDex = (args) => (args.statChoice?.selected ?? "dex") === "dex";

/** The table's rows (with section rows when grouped) and its lines, for the template. */
function situationalContext(args, model, ticked) {
  const loc = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
  const shown = model.rows.map((row, index) => ({ ...row, index, ...rowView(row) }));
  let rows = shown;
  if (model.grouped) {
    rows = [
      { section: loc("CARLRPG.Dialog.EveryAttack") },
      ...shown.filter((r) => !r.group),
      ...args.attacks.flatMap((attack) => {
        const own = shown.filter((r) => r.group === attack.id);
        return own.length
          ? [{ section: loc("CARLRPG.Dialog.AttackOnly", { name: attack.label }) }, ...own]
          : [];
      }),
    ];
  }
  return {
    rows: model.rows.length ? rows : [],
    grouped: model.grouped,
    columns: args.showRollMode ? 4 : 2,
    lines: model.lines.map((line) => {
      const calc = calcSituational(line.rows, ticked, line.base);
      return {
        ...line,
        calc,
        calcLabel: model.grouped
          ? loc("CARLRPG.Dialog.CalculatedFor", { name: line.label })
          : loc("CARLRPG.Dialog.Calculated"),
        view: calcView(calc, args),
      };
    }),
  };
}

const signedText = (n) => (n > 0 ? `+${n}` : String(n));

/** A row's cells: text and color (good helps the roller, bad hurts). */
function rowView(row) {
  const rollGood = row.roll > 0 || row.dice?.sign > 0;
  const rollBad = row.roll < 0 || row.dice?.sign < 0;
  const diff = row.diff + row.targetAdv * 5;
  return {
    rollClass: rollGood ? "carl-sit-good" : rollBad ? "carl-sit-bad" : "",
    diffText: diff ? signedText(diff) : "",
    diffClass: diff < 0 ? "carl-sit-good" : diff > 0 ? "carl-sit-bad" : "",
    advText:
      row.adv > 0
        ? game.i18n.localize("CARLRPG.Dialog.Adv")
        : row.adv < 0
          ? game.i18n.localize("CARLRPG.Dialog.Disadv")
          : "",
    advClass: row.adv > 0 ? "carl-sit-good" : row.adv < 0 ? "carl-sit-bad" : "",
  };
}

/** The Calculated row's cells and the summary under the table. */
function calcView(calc, args) {
  const i18n = game.i18n;
  const modeName = i18n.localize(
    {
      normal: "CARLRPG.Dialog.Normal",
      advantage: "CARLRPG.Dialog.Advantage",
      disadvantage: "CARLRPG.Dialog.Disadvantage",
    }[calc.mode],
  );
  const added = calc.dice.length
    ? calc.modifier.startsWith("-")
      ? calc.modifier
      : `+${calc.modifier}`
    : signedText(calc.roll);
  // A ticked "x2" or "= 5" has no number to add: it's listed after the sum.
  const scales = calc.scales ?? [];
  const rollText = scales.length
    ? [calc.roll || calc.dice.length ? added : "", ...scales].filter(Boolean).join(" ")
    : added;
  const parts = [];
  if (args.showRollMode && (calc.roll || calc.dice.length || scales.length))
    parts.push(i18n.format("CARLRPG.Dialog.ToRoll", { value: rollText }));
  if (calc.diff)
    parts.push(i18n.format("CARLRPG.Dialog.DifficultyChange", { value: signedText(calc.diff) }));
  if (args.showRollMode) parts.push(modeName);
  return {
    rollText,
    rollClass:
      calc.roll < 0 ? "carl-sit-bad" : calc.roll > 0 || calc.dice.length ? "carl-sit-good" : "",
    diffText: signedText(calc.diff),
    diffClass: calc.diff < 0 ? "carl-sit-good" : calc.diff > 0 ? "carl-sit-bad" : "",
    advText: i18n.format("CARLRPG.Dialog.AdvCount", { n: calc.adv }),
    disText: i18n.format("CARLRPG.Dialog.DisadvCount", { n: calc.dis }),
    summary: parts.length ? parts.join(", ") : i18n.localize("CARLRPG.Dialog.NoChange"),
  };
}

/**
 * The "Base roll" line: "d20 + Rank 4 + DEX +3 = d20 +7" - every standing
 * term, then the plain numbers added up (a formula term stays as it is).
 * @param {object} args
 * @param {string|undefined} statKey  The Stat picked, with a statChoice.
 * @returns {string}  "" with no terms given.
 */
function baseLine(args, statKey) {
  if (!args.baseTerms) return "";
  const terms = [...args.baseTerms];
  if (args.statChoice && statKey) {
    const option = args.statChoice.options.find((o) => o.key === statKey);
    terms.push([args.statMods?.[statKey] ?? 0, option?.label ?? statKey]);
  }
  let sum = 0;
  const formulas = [];
  const named = terms.map(([value, label]) => {
    const n = Number(value);
    if (Number.isFinite(n)) {
      sum += n;
      return `${label} ${signedText(n)}`;
    }
    formulas.push(String(value));
    return `${label} ${value}`;
  });
  const total = ["d20", sum ? signedText(sum) : "", ...formulas.map((f) => `+ ${f}`)]
    .filter(Boolean)
    .join(" ");
  return named.length ? `d20 + ${named.join(" + ")} = ${total}` : "d20";
}

/** A line's "Roll with" fields as entered (with no Difficulty field, the calculated one). */
function readLine(result, line, args, calc) {
  const get = (name) => foundry.utils.getProperty(result, name);
  const rawDifficulty = args.showDifficulty ? get(line.names.difficulty) : calc.difficulty;
  const difficulty =
    rawDifficulty === null || rawDifficulty === undefined || rawDifficulty === ""
      ? null
      : Number.isFinite(Number(rawDifficulty))
        ? Number(rawDifficulty)
        : null;
  return {
    // An Attack's or Opposed Check's emptied: the calculated one (it has to
    // be rolled against something).
    difficulty: difficulty === null && args.keepDifficulty ? calc.difficulty : difficulty,
    modifier: args.showRollMode ? String(get(line.names.modifier) ?? "") : "0",
    mode: args.showRollMode ? (get(line.names.advantage) ?? null) : null,
  };
}

/**
 * The chat card's line naming the rows that always applied ("Untrained
 * (Disadvantage)"), "" for none. (Debuff rows have their own note.)
 * @returns {string} Trusted HTML.
 */
function lockedNote(rows) {
  const locked = rows.filter((r) => r.locked);
  if (!locked.length) return "";
  const esc = foundry.utils.escapeHTML;
  const what = (r) =>
    game.i18n.localize(r.adv > 0 ? "CARLRPG.Dialog.Advantage" : "CARLRPG.Dialog.Disadvantage");
  const parts = locked.map((r) => `${esc(r.label)} (${esc(what(r))})`);
  return `<p class="carl-locked-note"><i class="fas fa-lock" aria-hidden="true"></i> ${parts.join("; ")}</p>`;
}

/**
 * The chat card's "Changed by hand" line: each field that differs from the
 * Calculated row, with what it was. "" when nothing was changed.
 * @returns {string} Trusted HTML.
 */
function changedNote(calc, compared, args) {
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const modeName = (mode) =>
    i18n.localize(
      {
        normal: "CARLRPG.Dialog.Normal",
        advantage: "CARLRPG.Dialog.Advantage",
        disadvantage: "CARLRPG.Dialog.Disadvantage",
      }[mode],
    );
  const parts = [];
  if (compared.changed.difficulty)
    parts.push(
      i18n.format("CARLRPG.Dialog.ChangedDifficulty", {
        value: compared.difficulty ?? "-",
        calculated: calc.difficulty ?? "-",
      }),
    );
  if (compared.changed.modifier)
    parts.push(
      i18n.format("CARLRPG.Dialog.ChangedModifier", {
        value: compared.override ?? signedText(calc.roll + compared.modifier),
        calculated: calc.modifier,
      }),
    );
  if (args.showRollMode && compared.changed.mode)
    parts.push(
      i18n.format("CARLRPG.Dialog.ChangedMode", {
        value: modeName(compared.mode),
        calculated: modeName(calc.mode),
      }),
    );
  if (!parts.length) return "";
  return `<p class="carl-changed-note"><i class="fas fa-hand" aria-hidden="true"></i> ${esc(i18n.localize("CARLRPG.Dialog.ChangedByHand"))}: ${esc(parts.join("; "))}</p>`;
}

/** The dialog's Roll button on or off (off until an Attack Skill is picked). */
function setRollEnabled(root, enabled) {
  const button = root.querySelector('button[data-action="roll"]');
  if (button) button.disabled = !enabled;
}

/** One element from an HTML string (a rendered template's single root). */
function htmlToElement(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

/**
 * The pre-filled Difficulty's source, for the hint under the field: the
 * selected preset's label ("Unopposed: 16", "Opposed vs. Goblin's CHA: 15",
 * "Set Difficulty: 14"), or "" when there's none (Custom, or no presets).
 * @param {{label: string, value: number|null, selected?: boolean}[]} [presets]
 * @returns {string}
 */
export function difficultyBasisOf(presets = []) {
  const picked = (presets ?? []).find((p) => p.selected);
  return picked && picked.value !== null && picked.value !== undefined ? picked.label : "";
}

/**
 * Dialog wiring: the Situational table's live recalculation (#49), the
 * Opposed controls, the Area Attack checkbox and the Off-Stat rows.
 * @param {HTMLElement} root
 * @param {object} args  withDefaults' result.
 * @param {() => object} getModel  The current situationalModel.
 */
function wireRollOptions(root, args, getModel) {
  if (!(root instanceof HTMLElement)) return;
  const model = getModel();
  const lineEl = (id) => root.querySelector(`[data-carl-line="${id}"]`);
  const field = (id, kind) => lineEl(id)?.querySelector(`[data-carl-with="${kind}"]`);
  // The Difficulty's base is each line's own `base`; the Opposed controls
  // set the main line's (below), and the result reads it from there too.
  const calcs = new Map();

  const isOn = (row) => {
    const box = root.querySelector(`[data-carl-sit="${model.rows.indexOf(row)}"]`);
    return !!box?.checked && !box.closest("[hidden]");
  };
  /** Is a line's "Roll with" what its Calculated row says? Shows the badge if not. */
  const markChanged = (line) => {
    const calc = calcs.get(line.id);
    const badge = lineEl(line.id)?.querySelector("[data-carl-changed]");
    if (!calc || !badge) return;
    const diffField = field(line.id, "difficulty");
    const entered = {
      difficulty:
        diffField && diffField.value !== "" && Number.isFinite(Number(diffField.value))
          ? Number(diffField.value)
          : diffField && !args.keepDifficulty
            ? null
            : calc.difficulty,
      modifier: field(line.id, "modifier")?.value ?? calc.modifier,
      mode: field(line.id, "mode")?.value ?? null,
    };
    const { changed } = compareRollWith(calc, entered);
    badge.hidden = !(changed.difficulty || changed.modifier || (args.showRollMode && changed.mode));
  };
  /** Every line recalculated: its Calculated row, summary and "Roll with" (ruling 5: always). */
  const recalc = () => {
    for (const line of model.lines) {
      const calc = calcSituational(line.rows, isOn, line.base);
      calcs.set(line.id, calc);
      const view = calcView(calc, args);
      const calcRow = root.querySelector(`[data-carl-calc="${line.id}"]`);
      for (const cell of calcRow?.querySelectorAll("[data-carl-calc-cell]") ?? []) {
        const kind = cell.dataset.carlCalcCell;
        if (kind === "roll") {
          cell.textContent = view.rollText;
          cell.className = view.rollClass;
        } else if (kind === "diff") {
          cell.textContent = view.diffText;
          cell.className = view.diffClass;
        } else if (kind === "adv") cell.textContent = view.advText;
        else if (kind === "dis") cell.textContent = view.disText;
      }
      const summary = root.querySelector(`[data-carl-summary="${line.id}"] strong`);
      if (summary) summary.textContent = view.summary;
      const diffField = field(line.id, "difficulty");
      if (diffField) diffField.value = calc.difficulty ?? "";
      const modField = field(line.id, "modifier");
      if (modField) modField.value = calc.modifier;
      const modeField = field(line.id, "mode");
      if (modeField) modeField.value = calc.mode;
      markChanged(line);
    }
  };
  for (const box of root.querySelectorAll("[data-carl-sit]"))
    box.addEventListener("change", recalc);
  for (const line of model.lines) {
    for (const kind of ["difficulty", "modifier", "mode"]) {
      const el = field(line.id, kind);
      el?.addEventListener("input", () => markChanged(line));
      el?.addEventListener("change", () => markChanged(line));
    }
  }

  // Opposed (dice/opposed.mjs) sets the Difficulty's base and its source
  // line; the rows' Difficulty changes go on top.
  const main = model.lines[0];
  wireOpposed(root, {
    difficulty: main
      ? {
          get value() {
            return main.base ?? "";
          },
          set value(v) {
            const n = v === "" || v === null ? null : Number(v);
            main.base = Number.isFinite(n) ? n : null;
            recalc();
          },
        }
      : null,
    basis: root.querySelector(".carl-dialog-difficulty-basis"),
    choice: args.opposedChoice,
  });
  // "Uses an Action": a "next Action" Disadvantage only while it's ticked.
  const actionBox = root.querySelector('input[name="usesAction"]');
  if (actionBox && root.querySelector("[data-carl-action-only]")) {
    actionBox.addEventListener("change", () => {
      for (const row of root.querySelectorAll("[data-carl-action-only]"))
        row.hidden = !actionBox.checked;
      recalc();
    });
  }
  const area = root.querySelector("[data-carl-area-toggle]");
  const splash = root.querySelector(".carl-splash-targets");
  if (area && splash)
    area.addEventListener("change", () => {
      splash.style.display = area.checked ? "" : "none";
    });
  // Off-Stat: Woozy's "no DEX Mod" row only while DEX is the Stat rolled;
  // the Base roll line names the Stat picked.
  const stat = root.querySelector('select[name="stat"]');
  if (stat) {
    stat.addEventListener("change", () => {
      const isDex = stat.value === "dex";
      for (const row of root.querySelectorAll("[data-carl-dex-only]")) {
        row.hidden = !isDex;
        const box = row.querySelector('input[type="checkbox"]');
        if (box) box.checked = isDex;
      }
      const line = root.querySelector("[data-carl-base-line]");
      if (line) line.textContent = baseLine(args, stat.value);
      // Only a Woozy row changes with the Stat - that's a tick, recalculated
      // (ruling 5). Otherwise a Difficulty typed by hand stays.
      if (root.querySelector("[data-carl-dex-only]")) recalc();
    });
  }
  recalc();
}
