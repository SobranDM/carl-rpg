/**
 * A Mob Attack's "Target's Evade" (helpers/evade-mode.mjs): Advantage or
 * Disadvantage on the target's Evade against that one Attack. Kept on the
 * Attack card's rows and in a phased fight's declaration, and applied as a
 * pre-ticked row to every Evade against it - netting with the crawler's own
 * rows - but not to the sheet's own Evade.
 */
import CarlDice from "../../dice/dice.mjs";
import { evadeRow } from "../../chat/attack-targets-card.mjs";
import { applyOp, reactionCardFor } from "../../chat/reaction-card.mjs";
import { addConditionToActor } from "../../helpers/conditions.mjs";
import { declaredAttacks } from "../../helpers/declarations.mjs";
import { evadeModeOf, evadeModeRows } from "../../helpers/evade-mode.mjs";
import { mobAttackData } from "../../helpers/mob-attacks.mjs";
import { hitList } from "../../helpers/reaction-state.mjs";
import {
  createTestCharacter,
  createTestMob,
  deleteTestActor,
  deleteTestCombat,
  pressDialog,
  settle,
  useQuenchTimeout,
  waitFor,
  withDialog,
  withFakeTargets,
  withPinnedDice,
  withSetting,
  PIN_D20_MID,
} from "../helpers.mjs";

/** The roll dialog's class (module/dice/roll-prompt.mjs). */
const ROLL_DIALOG = "carl-roll-dialog";

/** A Mob with one Attack, its "Target's Evade" set; the Attack item too. */
async function mobWith(label, evadeMode, data = {}) {
  const mob = await createTestMob(label, data);
  const [attack] = await mob.createEmbeddedDocuments("Item", [
    {
      name: "Gnash",
      type: "mobAttack",
      system: { toHit: "14", damage: "1d4", evadeMode },
    },
  ]);
  return { mob, attack };
}

/** The Mob's Attack at these crawlers, with no dialog. */
function attackAt(mob, attack, targets) {
  return withSetting("currentFloor", 1, () =>
    withFakeTargets(
      targets.map((actor) => ({ actor })),
      () => CarlDice.rollMobAttack(mob, attack.id, { skipDialog: true }),
    ),
  );
}

/** A card's row, fresh. */
const rowOf = (message, rowId = "t0") =>
  game.messages.get(message.id)?.getFlag("carl-rpg", "targetRows")?.[rowId] ?? null;

/** The row's Evade (free or paid), rolled with no dialog. */
async function evadeOn(message, rowId = "t0") {
  await withPinnedDice(PIN_D20_MID, () => evadeRow(message, rowId, { skipDialog: true }));
  await settle();
  return rowOf(message, rowId);
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.mob-evade-mode",
    (context) => {
      const { describe, it, assert, beforeEach, afterEach } = context;

      describe("The mode and its Evade row (pure)", function () {
        it("only Advantage and Disadvantage are modes; anything else is Normal", function () {
          assert.equal(evadeModeOf("advantage"), "advantage");
          assert.equal(evadeModeOf("disadvantage"), "disadvantage");
          assert.equal(evadeModeOf(""), "");
          assert.equal(evadeModeOf("sideways"), "");
          assert.equal(evadeModeOf(undefined), "");
        });

        it("Normal adds no row; a mode adds one pre-ticked row of its kind", function () {
          assert.deepEqual(evadeModeRows("", "Grubber"), []);
          assert.deepEqual(evadeModeRows(undefined, "Grubber"), []);
          const [row] = evadeModeRows("disadvantage", "Grubber");
          assert.equal(row.kind, "disadvantage");
          assert.isTrue(row.defaultOn);
          assert.isFalse(row.consume);
          assert.isTrue(row.attackEvade, "noted on its own line, not as a Debuff");
          assert.equal(row.label, game.i18n.format("CARLRPG.EvadeMode.Row", { mob: "Grubber" }));
          assert.equal(evadeModeRows("advantage", "Grubber")[0].kind, "advantage");
        });
      });

      describe("The Mob Attack's field", function () {
        useQuenchTimeout(this);

        it("defaults to Normal, and saves a mode", async function () {
          const mob = await createTestMob("evade-mode field");
          try {
            const [attack] = await mob.createEmbeddedDocuments("Item", [
              { name: "Swipe", type: "mobAttack", system: { toHit: "12" } },
            ]);
            assert.equal(attack.system.evadeMode, "");
            assert.equal(mobAttackData(attack).evadeMode, "");
            await attack.update({ "system.evadeMode": "disadvantage" });
            const saved = mob.items.get(attack.id);
            assert.equal(saved.system.evadeMode, "disadvantage");
            assert.equal(mobAttackData(saved).evadeMode, "disadvantage", "what a roll reads");
          } finally {
            await deleteTestActor(mob);
          }
        });
      });

      describe("An Attack card's rows (not phased)", function () {
        useQuenchTimeout(this, 30000);

        let made = [];
        afterEach(async function () {
          for (const actor of made) await deleteTestActor(actor);
          made = [];
        });

        it("a skip-dialog Attack keeps the Attack's mode on its rows", async function () {
          const { mob, attack } = await mobWith("evade-mode keeper", "disadvantage");
          const pcA = await createTestCharacter("evade-mode target A");
          const pcB = await createTestCharacter("evade-mode target B");
          made = [mob, pcA, pcB];
          const message = await attackAt(mob, attack, [pcA, pcB]);
          assert.exists(message);
          assert.equal(message.getFlag("carl-rpg", "evadeMode"), "disadvantage");
          assert.equal(rowOf(message, "t0").evadeMode, "disadvantage");
          assert.equal(rowOf(message, "t1").evadeMode, "disadvantage", "every target's row");
        });

        it("an Evade against a Disadvantage Attack rolls 2d20kl, and says why", async function () {
          const { mob, attack } = await mobWith("evade-mode dis", "disadvantage");
          const pc = await createTestCharacter("evade-mode dis target");
          made = [mob, pc];
          const message = await attackAt(mob, attack, [pc]);
          const row = await evadeOn(message);
          assert.equal(row.checks.evade.formula, "2d20kl");
          // The note is HTML: the label as it's escaped there.
          assert.include(
            row.checks.evade.note,
            foundry.utils.escapeHTML(
              game.i18n.format("CARLRPG.EvadeMode.Row", { mob: message.speaker.alias }),
            ),
            "the row is noted on the Evade",
          );
        });

        it("an Evade against an Advantage Attack rolls 2d20kh", async function () {
          const { mob, attack } = await mobWith("evade-mode adv", "advantage");
          const pc = await createTestCharacter("evade-mode adv target");
          made = [mob, pc];
          const message = await attackAt(mob, attack, [pc]);
          const row = await evadeOn(message);
          assert.equal(row.checks.evade.formula, "2d20kh");
        });

        it("Normal changes nothing", async function () {
          const { mob, attack } = await mobWith("evade-mode normal", "");
          const pc = await createTestCharacter("evade-mode normal target");
          made = [mob, pc];
          const message = await attackAt(mob, attack, [pc]);
          assert.notExists(message.getFlag("carl-rpg", "evadeMode"));
          assert.equal(rowOf(message).evadeMode, "");
          const row = await evadeOn(message);
          assert.equal(row.checks.evade.formula, "1d20");
          assert.notInclude(row.checks.evade.note ?? "", "fa-crosshairs");
        });

        it("the Attack's Advantage nets against the crawler's own Disadvantage", async function () {
          const { mob, attack } = await mobWith("evade-mode net", "advantage");
          const pc = await createTestCharacter("evade-mode net target");
          made = [mob, pc];
          await addConditionToActor(pc, "shitFaced");
          const message = await attackAt(mob, attack, [pc]);
          const row = await evadeOn(message);
          assert.equal(row.checks.evade.formula, "1d20");
        });

        it("a Disadvantaged Attack's free Evade gets the mode too", async function () {
          const { mob, attack } = await mobWith("evade-mode free", "disadvantage");
          const pc = await createTestCharacter("evade-mode free target");
          made = [mob, pc];
          // Terrified: the Mob's own Disadvantage - a free Evade (p.96).
          await addConditionToActor(mob, "terrified");
          const message = await attackAt(mob, attack, [pc]);
          assert.isTrue(rowOf(message).freeEvade);
          const row = await evadeOn(message);
          assert.exists(row.checks.free, "the free Evade was rolled");
          assert.equal(row.checks.free.formula, "2d20kl");
        });

        it("the Attack's dialog starts at its mode, and the GM can change it for this one", async function () {
          const { mob, attack } = await mobWith("evade-mode dialog", "disadvantage");
          const pc = await createTestCharacter("evade-mode dialog target");
          made = [mob, pc];
          const message = await withSetting("currentFloor", 1, () =>
            withFakeTargets([{ actor: pc }], () =>
              withDialog(
                () => CarlDice.rollMobAttack(mob, attack.id),
                (dialog) => {
                  const select = dialog.element.querySelector('select[name="evadeMode"]');
                  assert.exists(select, "the Target's Evade select");
                  assert.equal(select.value, "disadvantage", "set from the Attack");
                  select.value = "advantage";
                  pressDialog(dialog, "roll");
                },
                ROLL_DIALOG,
              ),
            ),
          );
          assert.exists(message);
          assert.equal(rowOf(message).evadeMode, "advantage", "this Attack's choice");
          assert.equal(
            mob.items.get(attack.id).system.evadeMode,
            "disadvantage",
            "the item's kept",
          );
        });

        it("the Evade dialog's row is pre-ticked, and can be unticked", async function () {
          const { mob, attack } = await mobWith("evade-mode untick", "disadvantage");
          const pc = await createTestCharacter("evade-mode untick target");
          made = [mob, pc];
          const message = await attackAt(mob, attack, [pc]);
          await withPinnedDice(PIN_D20_MID, () =>
            withDialog(
              () => evadeRow(message, "t0"),
              (dialog) => {
                const [row] = evadeModeRows("disadvantage", "");
                const box = dialog.element.querySelector(`input[name="debuffs.${row.id}"]`);
                assert.exists(box, "the Attack's row");
                assert.isTrue(box.checked, "pre-ticked");
                // As a click: the change recalculates "Roll with" (#49).
                box.checked = false;
                box.dispatchEvent(new Event("change", { bubbles: true }));
                pressDialog(dialog, "roll");
              },
              ROLL_DIALOG,
            ),
          );
          await settle();
          assert.equal(rowOf(message).checks.evade.formula, "1d20", "unticked: a plain d20");
        });

        it("the dialog's row unticked is kept with the choices, for the rest of the Evades", async function () {
          const pc = await createTestCharacter("evade-mode untick kept");
          made = [pc];
          const result = await withPinnedDice(PIN_D20_MID, () =>
            withDialog(
              () =>
                CarlDice.rollEvadeCheck(pc, {
                  difficulty: 15,
                  post: false,
                  isAction: false,
                  attackRows: evadeModeRows("disadvantage", "Grubber"),
                }),
              (dialog) => {
                const [row] = evadeModeRows("disadvantage", "");
                const box = dialog.element.querySelector(`input[name="debuffs.${row.id}"]`);
                box.checked = false;
                box.dispatchEvent(new Event("change", { bubbles: true }));
                pressDialog(dialog, "roll");
              },
              ROLL_DIALOG,
            ),
          );
          assert.isTrue(result.options.attackEvadeOff);
        });

        it("the sheet's own Evade isn't against an Attack: no row", async function () {
          const pc = await createTestCharacter("evade-mode sheet");
          made = [pc];
          const result = await withPinnedDice(PIN_D20_MID, () =>
            CarlDice.rollEvadeCheck(pc, { difficulty: 15, skipDialog: true, post: false }),
          );
          assert.equal(result.formula, "1d20");
        });
      });

      describe("rollEvadeCheck's attackRows with another Attack's choices (preset)", function () {
        useQuenchTimeout(this);

        let pc;
        beforeEach(async function () {
          pc = await createTestCharacter("evade-mode preset");
        });
        afterEach(async function () {
          await deleteTestActor(pc);
        });

        /** An Evade rolled with a preset whose ticks didn't include this Attack's row. */
        const presetEvade = (mode, attackEvadeOff = false) =>
          withPinnedDice(PIN_D20_MID, () =>
            CarlDice.rollEvadeCheck(pc, {
              difficulty: 15,
              post: false,
              isAction: false,
              preset: {
                advantage: "normal",
                modifier: 0,
                checked: new Set(),
                checkedDebuffs: new Set(),
                attackEvadeOff,
              },
              attackRows: evadeModeRows(mode, "Grubber"),
            }),
          );

        it("this Attack's own Disadvantage is applied on top of the preset", async function () {
          assert.equal((await presetEvade("disadvantage")).formula, "2d20kl");
        });

        it("and its Advantage", async function () {
          assert.equal((await presetEvade("advantage")).formula, "2d20kh");
        });

        it("a Normal Attack keeps the preset as it was", async function () {
          assert.equal((await presetEvade("")).formula, "1d20");
        });

        it("the first dialog's row unticked: it's off for this Attack too", async function () {
          assert.equal((await presetEvade("disadvantage", true)).formula, "1d20");
        });
      });

      describe("Declared (phased): the mode waits for the Reaction card", function () {
        useQuenchTimeout(this, 30000);

        let mob;
        let attack;
        let pc1;
        let pc2;
        let combat;
        let before;
        beforeEach(async function () {
          before = new Set(game.messages.keys());
          ({ mob, attack } = await mobWith("evade-mode declarer", "disadvantage", {
            system: { actionsPerRound: 6 },
          }));
          pc1 = await createTestCharacter("evade-mode declared pc1");
          pc2 = await createTestCharacter("evade-mode declared pc2");
          combat = await Combat.create({});
          await combat.createEmbeddedDocuments(
            "Combatant",
            [mob, pc1, pc2].map((a) => ({ actorId: a.id })),
          );
          await combat.startCombat();
        });
        afterEach(async function () {
          await deleteTestCombat(combat);
          await settle(100);
          const ids = game.messages.filter((m) => !before.has(m.id)).map((m) => m.id);
          if (ids.length) await ChatMessage.deleteDocuments(ids);
          for (const actor of [mob, pc1, pc2]) await deleteTestActor(actor);
        });

        const startReaction = async () => {
          await waitFor(
            () =>
              game.messages.some(
                (m) => m.getFlag("carl-rpg", "phaseNotice")?.combatId === combat.id,
              ),
            { message: "no round-start notice" },
          );
          await combat.nextTurn();
          return reactionCardFor(combat);
        };
        const state = (card) => game.messages.get(card.id).getFlag("carl-rpg", "reaction");

        it("the declaration and its rows keep the mode, and so does the Reaction card", async function () {
          const result = await attackAt(mob, attack, [pc1]);
          assert.isNull(result, "declared, not rolled");
          const [d] = declaredAttacks(combat);
          assert.exists(d);
          assert.equal(d.evadeMode, "disadvantage");
          assert.equal(Object.values(d.targetRows)[0].evadeMode, "disadvantage");
          const card = await startReaction();
          assert.exists(card, "a Reaction card");
          assert.equal(state(card).attacks[d.id].evadeMode, "disadvantage");
          assert.equal(hitList(state(card))[0].row.evadeMode, "disadvantage");
        });

        it("the free Evade rolled when the card is posted gets the mode", async function () {
          await addConditionToActor(mob, "terrified");
          await attackAt(mob, attack, [pc1]);
          const card = await startReaction();
          const [hit] = hitList(state(card));
          assert.isTrue(hit.row.freeEvade);
          assert.exists(hit.free, "rolled when the card was posted");
          assert.equal(hit.free.formula, "2d20kl");
        });

        it("a Taunt's pulled Attack keeps its mode", async function () {
          await attackAt(mob, attack, [pc1]);
          const card = await startReaction();
          const hitId = hitList(state(card))[0].id;
          const taunted = await applyOp(
            card.id,
            "taunt",
            {
              byUuid: pc2.uuid,
              byName: pc2.name,
              mobUuid: mob.uuid,
              rank: 1,
              check: {
                total: 25,
                naturalRoll: 12,
                difficulty: 20,
                formula: "1d20",
                breakdown: "",
                roll: null,
              },
            },
            game.user,
          );
          assert.isTrue(taunted, "the Taunt pulled it");
          const pulled = state(card).hits[hitId];
          assert.equal(pulled.targetUuid, pc2.uuid);
          assert.equal(pulled.row.evadeMode, "disadvantage");
        });
      });
    },
    { displayName: "CarlRPG: A Mob Attack's Advantage/Disadvantage on Evade" },
  );
}
