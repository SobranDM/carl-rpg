/**
 * Injuries from Evades, added when the combat ends (p.80; module/helpers/
 * combat-injuries.mjs, ruled 2026-11-27): a Major Fail gives a Minor
 * Injury, a Critical Fail a Major Injury - from the Reaction card (phased)
 * and from an Attack card's rows - listed on the Combat Over card; two of
 * the same become the Long-Term one; a row's Injury button is hidden while
 * its fight is on, and one it already added isn't added again.
 */
import CarlDice from "../../dice/dice.mjs";
import { decorateTargetRows } from "../../chat/attack-targets-card.mjs";
import { applyOp, reactionCardFor } from "../../chat/reaction-card.mjs";
import { addRowInjury, rowInjuryFight } from "../../chat/row-evade.mjs";
import { hitList } from "../../helpers/reaction-state.mjs";
import {
  injuryResults,
  pendingCombatInjuries,
  unmarkRows,
} from "../../helpers/combat-injuries.mjs";
import { whileFightEnds } from "../../helpers/fights.mjs";
import { processCombatEnd } from "../../helpers/round-end.mjs";
import {
  createTestCharacter,
  createTestMob,
  deleteTestActor,
  deleteTestCombat,
  settle,
  useQuenchTimeout,
  waitFor,
  withFakeTargets,
  withSetting,
} from "../helpers.mjs";

/** An unstarted combat with these actors as combatants. */
async function combatOf(...actors) {
  const combat = await Combat.create({});
  await combat.createEmbeddedDocuments(
    "Combatant",
    actors.map((a) => ({ actorId: a.id })),
  );
  return combat;
}

/** The keys of an actor's Conditions, fresh. */
const keysOf = (actor) => (game.actors.get(actor.id)?.system.conditions ?? []).map((c) => c.key);

/** The Combat Over card a combat posted, once it lands. */
async function combatEndCard(combatId) {
  let card = null;
  await waitFor(
    () => {
      card = game.messages.find((m) => m.getFlag("carl-rpg", "combatEnd") === combatId) ?? null;
      return !!card;
    },
    { message: "no Combat Over card" },
  );
  return card;
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.combat-injuries",
    (context) => {
      const { describe, it, assert, beforeEach, afterEach } = context;

      describe("What adding Injuries in order does (pure)", function () {
        it("one Minor Injury is gained", function () {
          assert.deepEqual(injuryResults([], ["minorInjury"]), [
            { key: "minorInjury", from: null },
          ]);
        });

        it("two Minor Injuries: only the Long-Term one is reported", function () {
          assert.deepEqual(injuryResults([], ["minorInjury", "minorInjury"]), [
            { key: "longTermMinorInjury", from: "minorInjury" },
          ]);
        });

        it("one held before the fight is made Long-Term by a new one", function () {
          assert.deepEqual(injuryResults([{ key: "majorInjury" }], ["majorInjury"]), [
            { key: "longTermMajorInjury", from: "majorInjury" },
          ]);
        });

        it("three Minor Injuries: a Long-Term one and a fresh one; a Major Injury apart", function () {
          assert.deepEqual(
            injuryResults([], ["minorInjury", "majorInjury", "minorInjury", "minorInjury"]),
            [
              { key: "majorInjury", from: null },
              { key: "longTermMinorInjury", from: "minorInjury" },
              { key: "minorInjury", from: null },
            ],
          );
        });
      });

      describe("Injuries from the Reaction card (phased)", function () {
        useQuenchTimeout(this);

        /** A rolled-Check payload, as a client sends it. */
        const rolled = (total, naturalRoll, difficulty) => ({
          total,
          naturalRoll,
          difficulty,
          formula: "1d20",
          breakdown: "",
          roll: null,
        });
        const preset = { advantage: "normal", modifier: 0, checked: [], checkedDebuffs: null };

        let mob;
        let pc;
        let combat;
        let before;
        beforeEach(async function () {
          before = new Set(game.messages.keys());
          mob = await createTestMob("injury-mob", {
            system: {
              attacks: [
                { name: "Maul", toHit: "16", damage: "1", damageType: "", range: "", effect: "" },
                { name: "Bite", toHit: "16", damage: "1", damageType: "", range: "", effect: "" },
              ],
              actionsPerRound: 6,
            },
          });
          pc = await createTestCharacter("injury-pc");
          combat = await combatOf(mob, pc);
          await combat.startCombat();
        });
        afterEach(async function () {
          await deleteTestCombat(combat);
          await settle(100);
          const ids = game.messages.filter((m) => !before.has(m.id)).map((m) => m.id);
          if (ids.length) await ChatMessage.deleteDocuments(ids);
          for (const actor of [mob, pc]) await deleteTestActor(actor);
        });

        const declareOn = (target, index = 0) =>
          withSetting("currentFloor", 1, () =>
            withFakeTargets([{ actor: target }], () =>
              CarlDice.rollMobAttack(mob, index, { skipDialog: true }),
            ),
          );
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
        /** pc Evades every hit on them, with these rolls in hit order. */
        const evadeWith = async (card, ...checks) => {
          const hits = hitList(card.getFlag("carl-rpg", "reaction"));
          assert.lengthOf(hits, checks.length);
          assert.isTrue(
            await applyOp(
              card.id,
              "evade",
              {
                uuid: pc.uuid,
                checks: Object.fromEntries(hits.map((h, i) => [h.id, checks[i]])),
                preset,
              },
              game.user,
            ),
          );
        };
        /** End the fight the way the GM does, and wait for its card. */
        const endFight = async () => {
          const id = combat.id;
          await deleteTestCombat(combat);
          return combatEndCard(id);
        };

        it("a Major Fail Evade: a Minor Injury at the combat's end, listed on its card", async function () {
          await declareOn(pc);
          const card = await startReaction();
          await evadeWith(card, rolled(5, 3, 16)); // short by 11
          assert.notInclude(keysOf(pc), "minorInjury", "nothing during the fight");
          const end = await endFight();
          assert.include(keysOf(pc), "minorInjury");
          const listed = end.getFlag("carl-rpg", "injuries");
          assert.deepEqual(listed, [
            { uuid: pc.uuid, name: pc.name, injuries: [{ key: "minorInjury", from: null }] },
          ]);
          assert.include(end.content, pc.name, "a line for the crawler");
        });

        it("two Major Fails: a Long-Term Minor Injury", async function () {
          await declareOn(pc, 0);
          await declareOn(pc, 1);
          const card = await startReaction();
          await evadeWith(card, rolled(5, 3, 16), rolled(4, 2, 16));
          const end = await endFight();
          assert.include(keysOf(pc), "longTermMinorInjury");
          assert.notInclude(keysOf(pc), "minorInjury");
          assert.deepEqual(end.getFlag("carl-rpg", "injuries")[0].injuries, [
            { key: "longTermMinorInjury", from: "minorInjury" },
          ]);
        });

        it("a Critical Fail (Natural 1): a Major Injury", async function () {
          await declareOn(pc);
          const card = await startReaction();
          await evadeWith(card, rolled(15, 1, 16));
          await endFight();
          assert.include(keysOf(pc), "majorInjury");
        });

        it("a normal Fail: no Injury", async function () {
          await declareOn(pc);
          const card = await startReaction();
          await evadeWith(card, rolled(10, 8, 16)); // short by 6
          const id = combat.id;
          assert.lengthOf(pendingCombatInjuries(combat), 0);
          await deleteTestCombat(combat);
          await settle(300);
          assert.notInclude(keysOf(pc), "minorInjury");
          assert.notInclude(keysOf(pc), "majorInjury");
          const end = game.messages.find((m) => m.getFlag("carl-rpg", "combatEnd") === id);
          assert.notExists(end?.getFlag("carl-rpg", "injuries"), "no Injuries listed");
        });
      });

      describe("Injuries from an Attack card's rows", function () {
        useQuenchTimeout(this);

        let mob;
        let pc;
        let combat;
        let before;
        beforeEach(async function () {
          before = new Set(game.messages.keys());
          mob = await createTestMob("row-injury-mob");
          pc = await createTestCharacter("row-injury-pc");
          combat = await combatOf(mob, pc);
          await combat.startCombat();
        });
        afterEach(async function () {
          await deleteTestCombat(combat);
          await settle(100);
          const ids = game.messages.filter((m) => !before.has(m.id)).map((m) => m.id);
          if (ids.length) await ChatMessage.deleteDocuments(ids);
          for (const actor of [mob, pc]) await deleteTestActor(actor);
        });

        /** An Evade Check as row-evade.mjs records it, stamped with a fight (or none). */
        const check = (which, total, natural, degree, success, fight) => ({
          kind: which,
          natural,
          base: total,
          total,
          difficulty: 16,
          degree,
          success,
          breakdown: "",
          roll: null,
          interventions: [],
          aiRerolled: null,
          id: foundry.utils.randomID(),
          actorUuid: pc.uuid,
          fight,
        });
        const inFight = () => ({ combatId: combat.id, round: combat.round });
        /** A Mob Attack card with one row on pc, decided by this Evade. */
        const attackCard = (evade, extra = {}) =>
          ChatMessage.create({
            content: '<div class="carl-chat-card"></div>',
            speaker: { actor: mob.id },
            flags: {
              "carl-rpg": {
                floor: 3,
                isArea: false,
                attackerType: "mob",
                attackTotal: 16,
                targetRows: {
                  t0: {
                    id: "t0",
                    uuid: pc.uuid,
                    name: pc.name,
                    isCharacter: true,
                    isVehicle: false,
                    zone: "full",
                    difficulty: 16,
                    hit: true,
                    amazing: false,
                    degree: null,
                    natural: null,
                    freeEvade: false,
                    freeUsed: false,
                    applied: false,
                    replaced: false,
                    checks: { evade },
                    evade: { degree: evade.degree, success: evade.success },
                    ...extra,
                  },
                },
              },
            },
          });
        const draw = (message) => {
          const html = document.createElement("div");
          html.innerHTML =
            '<div class="carl-chat-card"><header class="carl-chat-header"></header><div class="carl-target-rows"></div></div>';
          decorateTargetRows(game.messages.get(message.id), html);
          return html;
        };
        const injuryButton = (message) => draw(message).querySelector('[data-action="rowInjury"]');
        const rowOf = (message) =>
          game.messages.get(message.id).getFlag("carl-rpg", "targetRows").t0;
        const endFight = async () => {
          const id = combat.id;
          await deleteTestCombat(combat);
          return combatEndCard(id);
        };

        it("in a fight the button is hidden; the fight's end adds the Injury and marks the row", async function () {
          const message = await attackCard(check("evade", 5, 3, "majorFail", false, inFight()));
          assert.exists(rowInjuryFight(rowOf(message)), "waiting on the fight");
          assert.notExists(injuryButton(message), "no Add Injury button during the fight");
          const end = await endFight();
          assert.include(keysOf(pc), "minorInjury");
          assert.isTrue(rowOf(message).injuryAdded, "the row is marked");
          assert.equal(end.getFlag("carl-rpg", "injuries")[0].uuid, pc.uuid);
          assert.notExists(injuryButton(message), "still no button after the fight");
        });

        it("outside a fight the button stays, and a fight's end leaves the row alone", async function () {
          const message = await attackCard(check("evade", 5, 3, "majorFail", false, null));
          assert.isNull(rowInjuryFight(rowOf(message)));
          assert.exists(injuryButton(message), "the button is the only way");
          await deleteTestCombat(combat);
          await settle(300);
          assert.notInclude(keysOf(pc), "minorInjury");
          assert.notOk(rowOf(message).injuryAdded);
        });

        it("the button can't add a fight's Injury while the fight is on or ending: only its end does", async function () {
          const message = await attackCard(check("evade", 5, 3, "majorFail", false, inFight()));
          assert.isFalse(await addRowInjury(game.messages.get(message.id), "t0"));
          assert.notInclude(keysOf(pc), "minorInjury");
          assert.lengthOf(pendingCombatInjuries(combat), 1, "still the fight's end's to add");
          // A combat already deleted, its end still running: no button.
          const fight = { combatId: "quenchEndingFight", round: 1 };
          const ending = await attackCard(check("evade", 5, 3, "majorFail", false, fight));
          await whileFightEnds(fight.combatId, async () => {
            assert.notExists(injuryButton(ending));
            assert.isFalse(await addRowInjury(game.messages.get(ending.id), "t0"));
          });
          await deleteTestCombat(combat);
          await settle(300);
          assert.include(keysOf(pc), "minorInjury");
          assert.notInclude(keysOf(pc), "longTermMinorInjury", "added once, not doubled");
        });

        it("a fight that ended without adding the Injury (before 0.8.6) leaves the button", async function () {
          const old = await attackCard(
            check("evade", 5, 3, "majorFail", false, { combatId: "quenchOldFight", round: 1 }),
          );
          assert.exists(injuryButton(old), "the button is the only way now");
          assert.isTrue(await addRowInjury(game.messages.get(old.id), "t0"));
          assert.include(keysOf(pc), "minorInjury");
        });

        it("a row whose Injury couldn't be written at the fight's end gets its button back", async function () {
          const message = await attackCard(
            check("evade", 5, 3, "majorFail", false, { combatId: "quenchFailedFight", round: 1 }),
          );
          await game.messages
            .get(message.id)
            .update({ flags: { "carl-rpg": { targetRows: { t0: { injuryAdded: true } } } } });
          assert.notExists(injuryButton(message), "marked: no button");
          await unmarkRows([{ message: game.messages.get(message.id), rowId: "t0" }]);
          assert.notOk(rowOf(message).injuryAdded);
          assert.exists(injuryButton(message), "unmarked: the button is back");
        });

        it("a Shield Block after a Major Fail Evade still gives the Injury", async function () {
          const block = {
            ...check("block", 20, 15, "standardSuccess", true, inFight()),
            shieldId: "x",
            shieldName: "Bin Lid",
            rank: 1,
          };
          const message = await attackCard(check("evade", 5, 3, "majorFail", false, inFight()), {
            checks: {
              evade: check("evade", 5, 3, "majorFail", false, inFight()),
              block,
            },
            block: { degree: "standardSuccess", success: true },
          });
          assert.lengthOf(pendingCombatInjuries(combat), 1);
          await endFight();
          assert.include(keysOf(pc), "minorInjury");
          assert.isTrue(rowOf(message).injuryAdded);
        });

        it("a Critical Fail on a row and one on another card: Major, then Long-Term Major", async function () {
          await attackCard(check("evade", 15, 1, "criticalFail", false, inFight()));
          await attackCard(check("evade", 12, 1, "criticalFail", false, inFight()));
          const end = await endFight();
          assert.include(keysOf(pc), "longTermMajorInjury");
          assert.notInclude(keysOf(pc), "majorInjury");
          assert.deepEqual(end.getFlag("carl-rpg", "injuries")[0].injuries, [
            { key: "longTermMajorInjury", from: "majorInjury" },
          ]);
        });

        it("ending the combat twice adds nothing twice", async function () {
          await attackCard(check("evade", 5, 3, "majorFail", false, inFight()));
          await processCombatEnd(combat);
          assert.include(keysOf(pc), "minorInjury");
          // The real deletion runs it again (documents/combat.mjs _onDelete).
          await deleteTestCombat(combat);
          await settle(300);
          assert.include(keysOf(pc), "minorInjury");
          assert.notInclude(keysOf(pc), "longTermMinorInjury");
        });
      });
    },
    { displayName: "CarlRPG: Injuries from Evades at the end of combat" },
  );
}
