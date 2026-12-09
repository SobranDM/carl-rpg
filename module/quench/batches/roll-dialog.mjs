import CarlDice, { checkSubtitle, rollD20Check } from "../../dice/dice.mjs";
import { promptRollOptions } from "../../dice/roll-prompt.mjs";
import { cancelButton, showCarlDialog } from "../../apps/carl-dialog.mjs";
import { buildDifficultyPresets } from "../../helpers/rules.mjs";
import { decorateRows } from "../../helpers/debuff-effects.mjs";
import { evadeModeRows } from "../../helpers/evade-mode.mjs";
import { addConditionToActor } from "../../helpers/conditions.mjs";
import {
  buildSituationalRows,
  calcSituational,
  compareRollWith,
  conditionalToSituational,
} from "../../dice/situational.mjs";
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  pressDialog as press,
  settle,
  useQuenchTimeout,
  withDialog as withAnyDialog,
} from "../helpers.mjs";

const ROLL = "carl-roll-dialog";

/** A Debuff-style row for the table: Advantage, Disadvantage or a penalty. */
const row = (id, kind, value = 0, extra = {}) => ({
  id,
  key: id,
  conditionId: null,
  kind,
  value,
  defaultOn: true,
  consume: false,
  label: `Quench ${id}`,
  ...extra,
});

/** Tick or untick a table row, as a click would. */
const tick = (el, name, on) => {
  const box = el.querySelector(`input[name="${name}"]`);
  box.checked = on;
  box.dispatchEvent(new Event("change", { bubbles: true }));
};
/** The roll dialog, unless another class is named. */
const withDialog = (start, fn, cssClass = ROLL) => withAnyDialog(start, fn, cssClass);

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.roll-dialog",
    (context) => {
      const { describe, it, assert } = context;

      describe("System dialogs", function () {
        useQuenchTimeout(this);

        const plainDialog = (buttons) => () =>
          showCarlDialog({
            title: "buttons",
            content: "<p>x</p>",
            classes: ["carl-test-dialog"],
            buttons,
          });

        it("Cancel resolves null", async function () {
          const result = await withDialog(
            plainDialog([{ action: "go", label: "Go", callback: () => 1 }, cancelButton()]),
            (dialog) => press(dialog, "cancel"),
            "carl-test-dialog",
          );
          assert.isNull(result);
        });

        it("a callback that returns nothing resolves null, not its action", async function () {
          const result = await withDialog(
            plainDialog([{ action: "read", label: "Read", callback: () => null }]),
            (dialog) => press(dialog, "read"),
            "carl-test-dialog",
          );
          assert.isNull(result);
        });

        it("a falsy answer (0) and a button with no callback still come through", async function () {
          const zero = await withDialog(
            plainDialog([{ action: "first", label: "First", callback: () => 0 }]),
            (dialog) => press(dialog, "first"),
            "carl-test-dialog",
          );
          assert.strictEqual(zero, 0);
          const bare = await withDialog(
            plainDialog([{ action: "self", label: "Self" }]),
            (dialog) => press(dialog, "self"),
            "carl-test-dialog",
          );
          assert.equal(bare, "self");
        });
      });

      describe("The roll dialog", function () {
        useQuenchTimeout(this);

        it("Cancel rolls nothing", async function () {
          const actor = await createTestCharacter("cancel");
          try {
            const skill = await createTestItem(actor, "skill", "climb", { system: { rank: 2 } });
            const before = game.messages.size;
            const result = await withDialog(
              () => CarlDice.rollSkillCheck(actor, skill),
              (dialog) => press(dialog, "cancel"),
            );
            assert.isNull(result, "cancelled");
            await settle(100);
            assert.equal(game.messages.size, before, "no card posted");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("an Evade's Difficulty is open to change, and a Modifier typed by hand is rolled and named on the card (#49 rulings 7, 14)", async function () {
          const actor = await createTestCharacter("combat modifier");
          try {
            const first = await withDialog(
              () => CarlDice.rollEvadeCheck(actor, { difficulty: 15, post: false }),
              (dialog) => {
                const difficulty = dialog.element.querySelector('input[name="difficulty"]');
                assert.isFalse(difficulty.disabled, "open, in combat too");
                assert.equal(difficulty.value, "15");
                dialog.element.querySelector('input[name="modifier"]').value = "3";
                press(dialog, "roll");
              },
            );
            assert.equal(first.options.modifier, 3);
            assert.equal(first.options.difficulty, 15);
            assert.isTrue(first.options.final.changed.modifier);
            assert.include(
              first.debuffNote,
              game.i18n.localize("CARLRPG.Dialog.ChangedByHand"),
              "the card says so",
            );
            assert.include(first.breakdown, game.i18n.localize("CARLRPG.Roll.ChangedByHand"));
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("with no Difficulty given, an Evade's stays empty to type in", async function () {
          const actor = await createTestCharacter("combat open");
          try {
            await withDialog(
              () => CarlDice.rollEvadeCheck(actor, { post: false }),
              (dialog) => {
                const difficulty = dialog.element.querySelector('input[name="difficulty"]');
                assert.isFalse(difficulty.disabled);
                assert.equal(difficulty.value, "");
                press(dialog, "cancel");
              },
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Skill Check card shows the Difficulty it was rolled against", async function () {
          const actor = await createTestCharacter("difficulty");
          let message;
          try {
            const skill = await createTestItem(actor, "skill", "climb", { system: { rank: 2 } });
            message = await withDialog(
              () => CarlDice.rollSkillCheck(actor, skill),
              (dialog) => {
                dialog.element.querySelector('input[name="difficulty"]').value = "17";
                press(dialog, "roll");
              },
            );
            assert.exists(message);
            assert.include(
              message.content,
              game.i18n.format("CARLRPG.Roll.VsDifficulty", { difficulty: 17 }),
            );
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
          }
        });

        it("Roll with: a Roll dropdown, a Modifier, a help icon citing p.59, and the Difficulty's source as a hint", async function () {
          const difficultyPresets = buildDifficultyPresets({
            floor: 3,
            selected: "unopposed",
            opposed: { name: "Mordecai", stat: "DEX", mod: 2 },
          });
          await withDialog(
            () => promptRollOptions({ title: "layout", difficulty: 16, difficultyPresets }),
            (dialog) => {
              const el = dialog.element;
              const advantage = el.querySelector('.carl-roll-with select[name="advantage"]');
              assert.deepEqual(
                [...advantage.options].map((o) => o.value),
                ["normal", "advantage", "disadvantage"],
                "a dropdown",
              );
              assert.equal(
                advantage.closest("label")?.querySelector("span")?.textContent.trim(),
                game.i18n.localize("CARLRPG.Dialog.RollMode"),
              );
              assert.equal(advantage.value, "normal");
              assert.equal(
                el.querySelector('.carl-roll-with input[name="modifier"]')?.value,
                "0",
                "a Modifier, every dialog (#49 ruling 7)",
              );
              const help = el.querySelector(".carl-dialog-help");
              assert.include(help?.dataset.tooltipHtml ?? "", "p.59");
              assert.equal(help?.getAttribute("tabindex"), "0", "reachable from the keyboard");
              assert.include(
                help?.getAttribute("aria-label") ?? "",
                "10 + 2 x Floor",
                "the formulas, without hovering",
              );
              assert.isNull(
                el.querySelector('select[name="difficultyPreset"]'),
                "no Difficulty type dropdown",
              );
              assert.equal(
                el.querySelector(".carl-dialog-difficulty-basis")?.textContent.trim(),
                game.i18n.format("CARLRPG.Dialog.Preset.Unopposed", { value: 16 }),
                "the hint names the formula used",
              );
              assert.isNull(el.querySelector(".carl-situational"), "no sources, no table");
              press(dialog, "cancel");
            },
          );
        });

        it("offers Damage Effects as radios, None by default", async function () {
          const damageEffectChoices = [
            { id: "smush", name: "Smush", rank: 2 },
            { id: "choke", name: "Choke Out", rank: 1 },
          ];
          const start = () =>
            promptRollOptions({ title: "effects", showDifficulty: false, damageEffectChoices });

          const none = await withDialog(start, (dialog) => {
            assert.isNull(
              dialog.element.querySelector('select[name="damageEffectId"]'),
              "not a dropdown",
            );
            const radios = [
              ...dialog.element.querySelectorAll('input[type="radio"][name="damageEffectId"]'),
            ];
            assert.lengthOf(radios, 3);
            assert.equal(radios.find((r) => r.checked)?.value, "", "None");
            press(dialog, "roll");
          });
          assert.isNull(none?.damageEffectId);

          const choke = await withDialog(start, (dialog) => {
            dialog.element.querySelector('input[name="damageEffectId"][value="choke"]').checked =
              true;
            press(dialog, "roll");
          });
          assert.equal(choke?.damageEffectId, "choke");
        });

        it("a Damage Effect and Mana cost marked selected open picked (the Attack! button's area)", async function () {
          const result = await withDialog(
            () =>
              promptRollOptions({
                title: "kept",
                showDifficulty: false,
                damageEffectChoices: [
                  { id: "smush", name: "Smush", rank: 2 },
                  { id: "choke", name: "Choke Out", rank: 1, selected: true },
                ],
                manaCostChoices: [
                  { manaCost: 2, shownCost: 2, description: "Base", isBase: true },
                  {
                    manaCost: 5,
                    shownCost: 5,
                    description: "bigger",
                    isBase: false,
                    selected: true,
                  },
                ],
              }),
            (dialog) => {
              const picked = (name) =>
                dialog.element.querySelector(`input[name="${name}"]:checked`)?.value;
              assert.equal(picked("damageEffectId"), "choke", "not None");
              assert.equal(picked("manaCostChoice"), "1", "not the base cost");
              press(dialog, "roll");
            },
          );
          assert.equal(result?.damageEffectId, "choke");
          assert.equal(result?.manaCostChoice, 1);
        });

        it("a ticked x2 is listed on Calculated, not in the Modifier, and kept with a typed formula", async function () {
          const cm = {
            id: "double",
            targetType: "skillRank",
            mode: "multiply",
            value: "2",
            label: "Doubler",
            conditions: [{ id: "a", label: "doubled", default: true }],
          };
          const rows = conditionalToSituational(cm);
          const calc = calcSituational(rows, (r) => r.checked, 10);
          assert.deepEqual(calc.scales, ["x2"]);
          assert.equal(calc.roll, 0, "no number to add");
          await withDialog(
            () => promptRollOptions({ title: "x2", difficulty: 10, conditionalModifiers: [cm] }),
            (dialog) => {
              const cell = dialog.element.querySelector('[data-carl-calc-cell="roll"]');
              assert.include(cell?.textContent ?? "", "x2", "on the Calculated row");
              press(dialog, "cancel");
            },
          );
          // "Roll with" Modifier typed as a formula: the x2 still applies.
          const { total, naturalRoll } = await rollD20Check({
            rollData: {},
            effect: { penalties: [] },
            conditionals: { modifiers: [cm], checked: new Set(["double"]), types: ["skillRank"] },
            difficulty: 10,
            final: { mode: "normal", override: "5" },
          });
          assert.equal(total, (naturalRoll + 5) * 2);
        });

        it("an emptied Difficulty box means no Difficulty, not 0", async function () {
          const result = await withDialog(
            () => promptRollOptions({ title: "empty", difficulty: 12 }),
            (dialog) => {
              dialog.element.querySelector('input[name="difficulty"]').value = "";
              press(dialog, "roll");
            },
          );
          assert.isNull(result.difficulty);
        });

        it("the dropdown is the final result: untrained and two Advantages calculate Advantage; Normal picked rolls Normal (#49)", async function () {
          const debuffRows = decorateRows(
            [row("held", "advantage"), row("size", "advantage")],
            "roll",
          );
          const result = await withDialog(
            () => promptRollOptions({ title: "net", untrained: true, debuffRows, difficulty: 12 }),
            (dialog) => {
              const el = dialog.element;
              assert.exists(el.querySelector(".carl-sit-lock"), "untrained: a locked row");
              const mode = el.querySelector('select[name="advantage"]');
              assert.equal(mode.value, "advantage", "2 Adv, 1 Disadv: Advantage (p.60)");
              tick(el, "debuffs.size", false);
              assert.equal(mode.value, "normal", "recalculated on the tick");
              tick(el, "debuffs.size", true);
              assert.equal(mode.value, "advantage");
              assert.isTrue(el.querySelector("[data-carl-changed]").hidden);
              mode.value = "normal";
              mode.dispatchEvent(new Event("change", { bubbles: true }));
              assert.isFalse(el.querySelector("[data-carl-changed]").hidden, "Changed by hand");
              press(dialog, "roll");
            },
          );
          assert.equal(result.advantage, "normal");
          assert.equal(result.final.mode, "normal");
          assert.isTrue(result.final.changed.mode);
          assert.include(result.final.note, game.i18n.localize("CARLRPG.Dialog.Untrained"));
        });

        it("an untrained Skill Check rolls what Roll with says: Normal picked, 1d20 rolled (#49)", async function () {
          const actor = await createTestCharacter("final mode");
          let message;
          try {
            const skill = await createTestItem(actor, "skill", "sneak", {
              system: { rank: 0, category: "utility" },
            });
            message = await withDialog(
              () => CarlDice.rollSkillCheck(actor, skill),
              (dialog) => {
                const mode = dialog.element.querySelector('select[name="advantage"]');
                assert.equal(mode.value, "disadvantage", "untrained: Disadvantage, calculated");
                mode.value = "normal";
                press(dialog, "roll");
              },
            );
            assert.exists(message);
            const formula = message.rolls[0].formula;
            assert.match(formula, /^1d20/, formula);
            assert.include(message.content, game.i18n.localize("CARLRPG.Dialog.ChangedByHand"));
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
          }
        });

        it("a quick roll (no dialog) still nets untrained: 2d20kl (#49)", async function () {
          const actor = await createTestCharacter("quick untrained");
          let message;
          try {
            const skill = await createTestItem(actor, "skill", "sneak", {
              system: { rank: 0, category: "utility" },
            });
            message = await CarlDice.rollSkillCheck(actor, skill, { skipDialog: true });
            assert.match(message.rolls[0].formula, /^2d20kl/);
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
          }
        });

        it("a target's Debuffs change the Difficulty field; ticking one off recalculates over a hand edit (#49 ruling 5)", async function () {
          const debuffRows = decorateRows(
            [row("injured", "penalty", -2), row("dazed", "disadvantage")],
            "difficulty",
          );
          const result = await withDialog(
            () => promptRollOptions({ title: "target", difficulty: 15, debuffRows }),
            (dialog) => {
              const el = dialog.element;
              const difficulty = el.querySelector('input[name="difficulty"]');
              assert.equal(difficulty.value, "8", "15 - 2 - 5");
              difficulty.value = "20";
              tick(el, "debuffs.injured", false);
              assert.equal(difficulty.value, "10", "recalculated, the hand edit gone");
              press(dialog, "roll");
            },
          );
          assert.equal(result.difficulty, 15, "the base, for the caller to add the rows back to");
          assert.isFalse(result.final.changed.difficulty);
        });

        it("an Evade answering two Attacks: a Roll with line each, with its own Attack's row (#49)", async function () {
          const actor = await createTestCharacter("two attacks");
          try {
            const attacks = [
              {
                id: "h1",
                label: "Bite",
                difficulty: 14,
                attackRows: evadeModeRows("disadvantage", "Gnoll"),
              },
              { id: "h2", label: "Javelin", difficulty: 16, attackRows: [] },
            ];
            const first = await withDialog(
              () =>
                CarlDice.rollEvadeCheck(actor, {
                  difficulty: 14,
                  post: false,
                  attackRows: attacks[0].attackRows,
                  attacks,
                }),
              (dialog) => {
                const el = dialog.element;
                const line = (id) => el.querySelector(`[data-carl-line="${id}"]`);
                assert.exists(line("h1"));
                assert.exists(line("h2"));
                assert.equal(line("h1").querySelector("select").value, "disadvantage");
                assert.equal(line("h2").querySelector("select").value, "normal");
                assert.equal(line("h2").querySelector('[data-carl-with="difficulty"]').value, "16");
                press(dialog, "roll");
              },
            );
            assert.match(first.formula, /^2d20kl/, "the Bite, with Disadvantage");
            const second = await CarlDice.rollEvadeCheck(actor, {
              difficulty: 16,
              post: false,
              isAction: false,
              preset: first.options.presetFor("h2"),
            });
            assert.match(second.formula, /^1d20/, "the Javelin, Normal");
            assert.equal(second.difficulty, 16);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("calcSituational: Advantage nets 1:1, a target's net Advantage is Difficulty +/-5, a conditional counts once", function () {
          const conditional = {
            id: "cm1",
            targetType: "skillRank",
            mode: "add",
            value: "2",
            label: "Ring",
            conditions: [
              { id: "a", label: "from behind", default: true },
              { id: "b", label: "flanking", default: true },
            ],
          };
          const rows = buildSituationalRows({
            lockedRows: [{ key: "untrained", label: "Untrained", adv: -1 }],
            debuffRows: [
              ...decorateRows(
                [row("h", "advantage"), row("s", "advantage"), row("p", "penalty", -3)],
                "roll",
              ),
              ...decorateRows(
                [row("t1", "advantage"), row("t2", "advantage"), row("t3", "penalty", 1)],
                "difficulty",
              ),
            ],
            conditionalModifiers: [
              conditional,
              { ...conditional, id: "dmg", targetType: "skillDamage", value: "1d6" },
            ],
          });
          assert.notOk(
            rows.some((r) => r.cmId === "dmg"),
            "damage keeps its own list",
          );
          const calc = calcSituational(rows, (r) => r.checked, 15);
          assert.deepInclude(calc, { adv: 2, dis: 1, mode: "advantage" });
          assert.equal(calc.roll, -1, "-3 + 2, the Ring once");
          assert.equal(calc.diff, 6, "+1, and +5 for the target's net Advantage (not +10)");
          assert.equal(calc.difficulty, 21);
          assert.equal(calc.modifier, "-1");
          const same = compareRollWith(calc, { difficulty: 21, modifier: "-1", mode: "advantage" });
          assert.deepEqual(same.changed, { difficulty: false, modifier: false, mode: false });
          const plus = compareRollWith(calc, { difficulty: 21, modifier: "+1", mode: "advantage" });
          assert.equal(plus.modifier, 2, "a hand change of +2");
          const dice = compareRollWith(calc, {
            difficulty: 21,
            modifier: "1d4",
            mode: "advantage",
          });
          assert.equal(dice.override, "1d4", "a formula is rolled instead");
        });

        it("a next-Action Disadvantage is left out while Uses an Action is unticked (#49)", async function () {
          const debuffRows = decorateRows(
            [row("queasy", "disadvantage", 0, { actionOnly: true })],
            "roll",
          );
          const result = await withDialog(
            () => promptRollOptions({ title: "action", debuffRows, usesAction: false }),
            (dialog) => {
              const el = dialog.element;
              const mode = el.querySelector('select[name="advantage"]');
              assert.isTrue(el.querySelector("[data-carl-action-only]").hidden);
              assert.equal(mode.value, "normal", "not an Action: no Disadvantage");
              tick(el, "usesAction", true);
              assert.isFalse(el.querySelector("[data-carl-action-only]").hidden);
              assert.equal(mode.value, "disadvantage");
              tick(el, "usesAction", false);
              assert.equal(mode.value, "normal");
              press(dialog, "roll");
            },
          );
          assert.equal(result.final.mode, "normal");
          assert.isFalse(result.final.changed.mode, "not a change by hand");
        });

        it("an Attack's Difficulty emptied reads as calculated, not as none (#49)", async function () {
          const result = await withDialog(
            () => promptRollOptions({ title: "keep", difficulty: 14, keepDifficulty: true }),
            (dialog) => {
              const field = dialog.element.querySelector('input[name="difficulty"]');
              field.value = "";
              field.dispatchEvent(new Event("input", { bubbles: true }));
              assert.isTrue(dialog.element.querySelector("[data-carl-changed]").hidden);
              press(dialog, "roll");
            },
          );
          assert.equal(result.difficulty, 14);
          assert.isFalse(result.final.changed.difficulty);
        });

        it("an Evade answering two Attacks: a Debuff the first Check uses up is only on the first line (#49)", async function () {
          const actor = await createTestCharacter("stunned evade");
          try {
            await addConditionToActor(actor, "stunned");
            const attacks = [
              { id: "h1", label: "Bite", difficulty: 14, attackRows: [] },
              { id: "h2", label: "Javelin", difficulty: 16, attackRows: [] },
            ];
            const first = await withDialog(
              () => CarlDice.rollEvadeCheck(actor, { difficulty: 14, post: false, attacks }),
              (dialog) => {
                const line = (id) => dialog.element.querySelector(`[data-carl-line="${id}"]`);
                assert.equal(line("h1").querySelector("select").value, "disadvantage", "Stunned");
                assert.equal(line("h2").querySelector("select").value, "normal", "used up");
                press(dialog, "roll");
              },
            );
            assert.equal(first.options.presetFor("h2").final.mode, "normal");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("checkSubtitle adds the Difficulty only when there is one", function () {
          const success = game.i18n.localize(CONFIG.CARLRPG.degreesOfSuccess.standardSuccess);
          assert.equal(checkSubtitle("standardSuccess", null), success);
          assert.equal(checkSubtitle("standardSuccess", Number.NaN), success, "a bad flag value");
          assert.include(
            checkSubtitle("standardSuccess", 12),
            game.i18n.format("CARLRPG.Roll.VsDifficulty", { difficulty: 12 }),
          );
        });
      });
    },
    { displayName: "CarlRPG: Roll Dialog" },
  );
}
