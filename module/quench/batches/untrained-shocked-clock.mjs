/**
 * 0.8.7 follow-ups (docs/release-0.8.7.md):
 *  - an Attack with a weapon whose Skill the crawler lacks (p.58, p.181):
 *    the Attack! button offers it untrained, with a stand-in Skill that
 *    isn't added to the sheet (helpers/weapons.mjs untrainedAttackChoices);
 *  - a Debuff measured in rounds, put on out of a fight, runs on the clock
 *    (helpers/conditions.mjs buildConditionEntry);
 *  - Shocked's "lose your next Action" is spent by the tracker
 *    (helpers/shocked.mjs);
 *  - a Skill used untrained on Floors 1-2 is noted, at Rank 0 and marked
 *    (CarlDice.learnByUse; p.58, ruled 2026-12-03), and the 2-Hour Tick
 *    gains one of them (chat/untrained-gain-card.mjs; corrected 2026-12-17);
 *  - an Upgrade's text can give a toggled Spell a new duration
 *    (timer-text.mjs upgradeDurationText, spell-timers.mjs spellDurationText).
 */
import CarlDice from "../../dice/dice.mjs";
import {
  actionBubbles,
  actionRecord,
  adjustActions,
  spendBubble,
  undoAction,
} from "../../helpers/actions.mjs";
import { addConditionToActor, buildConditionEntry } from "../../helpers/conditions.mjs";
import { assignItemToSlot } from "../../helpers/equip-slots.mjs";
import { placeInHotlist } from "../../helpers/hotlist.mjs";
import { isStandIn, untrainedAttackChoices } from "../../helpers/weapons.mjs";
import { slugifySkillName } from "../../helpers/modifiers.mjs";
import { skillOrUntrainedCopy } from "../../helpers/race-class-grants.mjs";
import { runRecords } from "../../helpers/action-undo.mjs";
import { processCombatEnd } from "../../helpers/round-end.mjs";
import { rerollMessage } from "../../chat/ai-favor-reroll.mjs";
import { upgradeDurationText } from "../../helpers/timer-text.mjs";
import { spellDurationText, spellTimerFor } from "../../helpers/spell-timers.mjs";
import { untrainedCheckChoices } from "../../helpers/untrained-checks.mjs";
import { learnedOnlyByGrant } from "../../helpers/advancement-gate.mjs";
import { isTriedUntrained } from "../../helpers/untrained-gains.mjs";
import {
  chooseUntrainedGainNow,
  resolveTriedSkills,
  untrainedGainActionEntries,
  untrainedGainChoices,
} from "../../chat/untrained-gain-card.mjs";
import {
  PIN_D20_MID,
  createTestCharacter,
  createTestItem,
  createTestMob,
  deleteTestActor,
  deleteTestCombat,
  openDialog,
  pressDialog,
  settle,
  useQuenchTimeout,
  waitFor,
  withFakeTargets,
  withPinnedDice,
  withSetting,
} from "../helpers.mjs";

/** A gear item that's a weapon for this Skill name. */
const weapon = (actor, label, weaponSkill) =>
  createTestItem(actor, "item", label, { system: { weaponSkill } });

const MAIN_HAND = { slotType: "gear", slotKey: "mainHand" };

const keys = (actor) => (actor.system.conditions ?? []).map((c) => c.key);
const entryOf = (actor, key) => (actor.system.conditions ?? []).find((c) => c.key === key);

/** An unstarted combat with these actors as combatants. */
async function combatOf(...actors) {
  const combat = await Combat.create({});
  await combat.createEmbeddedDocuments(
    "Combatant",
    actors.map((a) => ({ actorId: a.id })),
  );
  return combat;
}

/** Wind the clock back to `before` (a test moved it). */
async function clockBack(before) {
  const back = before - game.time.worldTime;
  if (back) await game.time.advance(back);
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.untrained-shocked-clock",
    (context) => {
      const { describe, it, assert } = context;

      describe("an untrained Attack (p.58, p.181)", function () {
        useQuenchTimeout(this);

        it("a held weapon whose Skill the crawler lacks is offered at Rank 0, not added to the sheet", async function () {
          const actor = await createTestCharacter("untrained choices");
          try {
            const knife = await weapon(actor, "knife", "Dagger");
            await assignItemToSlot(actor, MAIN_HAND, knife);
            const choices = await untrainedAttackChoices(actor);
            assert.lengthOf(choices, 1);
            const [choice] = choices;
            assert.equal(slugifySkillName(choice.skill.name), "dagger");
            assert.equal(choice.skill.system.category, "attack");
            assert.equal(choice.skill.system.rank, 0);
            assert.equal(choice.weapon, knife, "in hand");
            assert.isNull(choice.swap);
            assert.isTrue(isStandIn(choice.skill), "a stand-in");
            assert.isFalse(
              actor.items.some((i) => i.type === "skill" && slugifySkillName(i.name) === "dagger"),
              "nothing added to the sheet",
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("from the Hotlist it's swapped in; an owned Skill or one no compendium has isn't offered", async function () {
          const actor = await createTestCharacter("untrained hotlist");
          try {
            const knife = await weapon(actor, "knife", "Dagger");
            await placeInHotlist(actor, 0, knife);
            const [choice] = await untrainedAttackChoices(actor);
            assert.equal(choice?.swap?.item, knife, "swapped in from the Hotlist");

            const odd = await weapon(
              actor,
              "odd thing",
              `Quench Weapon ${foundry.utils.randomID(6)}`,
            );
            await placeInHotlist(actor, 1, odd);
            assert.lengthOf(await untrainedAttackChoices(actor), 1, "an unknown Skill is left out");

            await createTestItem(actor, "skill", "Dagger", {
              name: "Dagger",
              system: { category: "attack", rank: 2 },
            });
            assert.lengthOf(await untrainedAttackChoices(actor), 0, "owned: offered as usual");
          } finally {
            await deleteTestActor(actor);
          }
        });

        for (const floor of [1, 3]) {
          it(`Attack! rolls it with Disadvantage and rolls damage, and AI Favor rerolls it; the Skill is gained on Floor 1 only (Floor ${floor})`, async function () {
            const actor = await createTestCharacter(`untrained roll ${floor}`, {
              system: { details: { aiFavor: 2 } },
            });
            const mob = await createTestMob(`untrained target ${floor}`);
            const made = [];
            const hook = Hooks.on("createChatMessage", (message) => made.push(message));
            try {
              const knife = await weapon(actor, "knife", "Dagger");
              await assignItemToSlot(actor, MAIN_HAND, knife);
              const itemsBefore = actor.items.size;
              const result = await withSetting("currentFloor", floor, () =>
                withFakeTargets([{ actor: mob }], () =>
                  withPinnedDice(PIN_D20_MID, async () => {
                    const pending = CarlDice.chooseAttack(actor);
                    const dialog = await openDialog("carl-roll-dialog");
                    const radios = [
                      ...dialog.element.querySelectorAll("input[data-carl-attack-skill]"),
                    ];
                    const label = game.i18n.format("CARLRPG.Weapon.Untrained", {
                      skill: "Dagger",
                    });
                    const untrained = radios.find((r) =>
                      (r.closest("label")?.textContent ?? "").includes(label),
                    );
                    assert.exists(untrained, "offered, marked untrained");
                    untrained.checked = true;
                    untrained.dispatchEvent(new Event("change", { bubbles: true }));
                    await settle(150);
                    pressDialog(dialog, "roll");
                    return pending;
                  }),
                ),
              );
              await settle(150);
              assert.exists(result, "the Attack was made");
              const dagger = actor.items.find(
                (i) => i.type === "skill" && slugifySkillName(i.name) === "dagger",
              );
              if (floor < 3) {
                assert.exists(dagger, "a Tutorial Floor: the Skill is gained");
                assert.equal(dagger.system.rank, 0, "at Rank 0");
                assert.isTrue(
                  dagger.system.marked,
                  "marked: tried this session, for the 2-Hour Tick",
                );
                assert.equal(dagger.system.category, "attack");
              } else {
                assert.notExists(dagger, "the Third Floor: not gained");
                assert.equal(actor.items.size, itemsBefore, "nothing added");
              }
              const card = made.find((m) => m.flags?.["carl-rpg"]?.aiReroll?.kind === "attack");
              assert.exists(card, "an Attack card");
              assert.match(card.rolls[0].formula, /2d20kl/, "rolled with Disadvantage");
              assert.isAbove(card.rolls.length, 1, "its damage rolled (on a target, hit or miss)");
              assert.equal(
                slugifySkillName(card.flags["carl-rpg"].aiReroll.skillData?.name),
                "dagger",
                "the stand-in is kept for a reroll",
              );
              assert.exists(
                await CarlDice.reviseAttack(card, { interventions: [] }),
                "a revision rebuilds the stand-in",
              );
              assert.isTrue(
                await withSetting("currentFloor", floor, () =>
                  withFakeTargets([{ actor: mob }], () =>
                    withPinnedDice(PIN_D20_MID, () => rerollMessage(card)),
                  ),
                ),
                "AI Favor rerolls it, from the stand-in kept on the card",
              );
              if (floor < 3) {
                // A later Attack with the Skill gained, then the first use undone
                // (which deletes it): the later card can still be rerolled.
                const second = await withSetting("currentFloor", floor, () =>
                  withFakeTargets([{ actor: mob }], () =>
                    withPinnedDice(PIN_D20_MID, () =>
                      CarlDice.rollAttack(actor, dagger, { skipDialog: true }),
                    ),
                  ),
                );
                assert.exists(second, "the second Attack was made");
                await settle(150);
                const later = made.findLast(
                  (m) => m.id !== card.id && m.flags?.["carl-rpg"]?.aiReroll?.kind === "attack",
                );
                assert.exists(
                  later?.flags["carl-rpg"].aiReroll.skillData,
                  "a Rank 0 Skill is kept",
                );
                await dagger.delete();
                assert.isTrue(
                  await withSetting("currentFloor", floor, () =>
                    withFakeTargets([{ actor: mob }], () =>
                      withPinnedDice(PIN_D20_MID, () => rerollMessage(later)),
                    ),
                  ),
                  "rerolled after the Skill was taken away",
                );
              }
            } finally {
              Hooks.off("createChatMessage", hook);
              for (const message of made) await message.delete().catch(() => null);
              await deleteTestActor(mob);
              await deleteTestActor(actor);
            }
          });
        }
      });

      describe("a Skill used untrained on the Tutorial Floors is gained (p.58)", function () {
        useQuenchTimeout(this);

        it("any stand-in: gained once, at Rank 0 and marked; a second use marks the one gained; its undo takes it away", async function () {
          const actor = await createTestCharacter("learn by use");
          try {
            await withSetting("currentFloor", 2, async () => {
              const { skill, trained } = await skillOrUntrainedCopy(actor, "Dagger", {
                types: ["skill"],
              });
              assert.isFalse(trained);
              const learned = await CarlDice.learnByUse(skill);
              assert.exists(learned);
              assert.equal(learned.system.rank, 0);
              assert.isTrue(learned.system.marked);
              await learned.update({ "system.marked": false });
              assert.isNull(await CarlDice.learnByUse(skill), "already gained: none added");
              const daggers = actor.items.filter((i) => slugifySkillName(i.name) === "dagger");
              assert.lengthOf(daggers, 1);
              assert.isTrue(daggers[0].system.marked, "the one gained is marked again");
              await runRecords([{ t: "unlearn", uuid: learned.uuid }]);
              assert.notExists(actor.items.get(learned.id), "undone: taken away at Rank 0");
            });
            await withSetting("currentFloor", 3, async () => {
              const { skill } = await skillOrUntrainedCopy(actor, "Dagger", { types: ["skill"] });
              await CarlDice.markForAdvancement(skill);
              assert.isFalse(
                actor.items.some((i) => slugifySkillName(i.name) === "dagger"),
                "the Third Floor: not gained",
              );
            });
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("the 2-Hour Tick: one Skill tried is gained; more go on a card to pick one; none roll", async function () {
          const actor = await createTestCharacter("tried untrained");
          const made = [];
          const hook = Hooks.on("createChatMessage", (m) => made.push(m));
          try {
            const tried = async (name, system) =>
              createTestItem(actor, "skill", name, {
                name,
                system: { category: "utility", ...system },
              });
            const juggling = await tried("Juggling", { rank: 0, marked: true });
            const stealth = await tried("Stealth", { rank: 0, marked: true });
            const climbing = await tried("Climbing", { rank: 2, marked: true });
            const dancing = await tried("Dancing", { rank: 0, marked: false });
            // A copy from gear, as plain data: on a real actor with no gear
            // giving it, the gear sync would take it away mid-test.
            const fromGear = {
              type: "skill",
              system: { rank: 0, marked: true },
              flags: { "carl-rpg": { gearSkill: true } },
            };
            assert.isTrue(isTriedUntrained(juggling));
            assert.isFalse(isTriedUntrained(climbing), "has Ranks: rolls as before");
            assert.isFalse(isTriedUntrained(dancing), "not tried this session");
            assert.isFalse(isTriedUntrained(fromGear), "a copy from gear rolls as before");

            const rolled = await actor.rollMarkedAdvancementChecks({ rankFilter: "lte4" });
            assert.deepEqual(
              rolled.map((r) => r.item.name),
              ["Climbing"],
              "a Skill tried untrained never rolls",
            );

            const { gained, offered } = await resolveTriedSkills(actor);
            assert.isNull(gained);
            assert.sameMembers(
              offered.map((i) => i.id),
              [juggling.id, stealth.id],
            );
            assert.isFalse(juggling.system.marked, "the session's list is erased");
            assert.isFalse(stealth.system.marked);
            assert.equal(juggling.system.rank, 0, "nothing gained before the pick");
            const card = made.find((m) => m.getFlag("carl-rpg", "untrainedGain"));
            assert.exists(card, "a card to pick one");
            const { itemIds } = card.getFlag("carl-rpg", "untrainedGain");
            assert.lengthOf(untrainedGainChoices(actor, itemIds), 2);

            const choose = untrainedGainActionEntries[0].onClick({ preventDefault() {} }, card);
            const dialog = await openDialog("carl-untrained-gain-dialog");
            dialog.element.querySelector('select[name="itemId"]').value = stealth.id;
            pressDialog(dialog, "roll");
            await choose;
            assert.equal(stealth.system.rank, 1, "the one picked is gained");
            assert.isFalse(stealth.system.marked);
            assert.equal(juggling.system.rank, 0, "the other stays untrained");
            await waitFor(() => card.getFlag("carl-rpg", "untrainedGainChosen") === stealth.id, {
              message: "card not spent",
            });

            // Two picks at once (the GM and the player): only one is gained.
            const dice = await tried("Dice Games", { rank: 0, marked: true });
            const cards = await tried("Card Games", { rank: 0, marked: true });
            const second = await resolveTriedSkills(actor);
            assert.lengthOf(
              second.offered,
              2,
              "Juggling, unmarked at the last tick, isn't offered again",
            );
            const card2 = made.filter((m) => m.getFlag("carl-rpg", "untrainedGain")).at(-1);
            const [a, b] = await Promise.all([
              chooseUntrainedGainNow({ cardId: card2.id, itemId: dice.id }),
              chooseUntrainedGainNow({ cardId: card2.id, itemId: cards.id }),
            ]);
            assert.lengthOf([a, b].filter(Boolean), 1, "one pick wins");
            assert.equal(dice.system.rank + cards.system.rank, 1, "one Skill gained");

            await juggling.update({ "system.marked": true });
            const single = await resolveTriedSkills(actor);
            assert.equal(single.gained?.id, juggling.id, "one tried: gained at once");
            assert.equal(juggling.system.rank, 1);
            assert.isFalse(juggling.system.marked);
            assert.lengthOf(single.offered, 0);
          } finally {
            Hooks.off("createChatMessage", hook);
            for (const m of made) await m.delete().catch(() => null);
            await deleteTestActor(actor);
          }
        });

        it("an undo leaves a Skill that has advanced since", async function () {
          const actor = await createTestCharacter("keep advanced");
          try {
            const skill = await createTestItem(actor, "skill", "Dagger", {
              name: "Dagger",
              system: { category: "attack", rank: 1 },
            });
            await runRecords([{ t: "unlearn", uuid: skill.uuid }]);
            assert.exists(actor.items.get(skill.id));
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("the Skills tab's Untrained Check (0.8.10)", function () {
        useQuenchTimeout(this, 30000);

        /** Pick a Skill in the Untrained Check's dropdown and roll it. */
        const untrainedCheck = async (actor, name) => {
          const pending = CarlDice.chooseUntrainedCheck(actor);
          const dialog = await openDialog("carl-roll-dialog");
          const select = dialog.element.querySelector("select[data-carl-attack-skill]");
          assert.exists(select, "a dropdown of Skills");
          const option = [...select.options].find((o) => o.textContent.trim() === name);
          assert.exists(option, `${name} offered`);
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          await waitFor(
            () => !dialog.element.querySelector('button[data-action="roll"]')?.disabled,
            {
              message: "the Skill's options never loaded",
            },
          );
          pressDialog(dialog, "roll");
          return pending;
        };

        it("offers the Utility Skills the crawler doesn't have: not Passive, not Attack Skills, not one on the sheet", async function () {
          const actor = await createTestCharacter("untrained choices");
          try {
            const names = async () => (await untrainedCheckChoices(actor)).map((c) => c.name);
            const before = await names();
            assert.include(before, "Alchemy");
            assert.notInclude(before, "Dagger", "an Attack Skill: the Attack! button's");
            assert.notInclude(before, "Dodge", "Passive: can't be tried untrained");
            assert.notInclude(before, "Acute Ears", "a Utility Skill marked Passive: no Check");
            assert.notInclude(before, "Catcher", "the same");
            // Only a Race, Class, item, or potion gives these (ruled 2026-12-17).
            for (const name of [
              "Backfire",
              "Cockroach",
              "Catlike Reflexes",
              "Light on Your Feet",
              "Cesta Punta",
            ])
              assert.notInclude(before, name, `${name}: only by a grant`);
            assert.include(before, "Tactics", "a limit on how it's used, not who learns it");
            assert.isTrue(
              learnedOnlyByGrant(
                "<p>This Limited Skill can only be learned via a Race, Class, or item.</p>",
              ),
            );
            assert.isFalse(
              learnedOnlyByGrant("A crawler may attempt this Skill Check only once per combat."),
            );
            assert.deepEqual(
              before,
              [...before].sort((a, b) => a.localeCompare(b)),
              "by name",
            );
            await createTestItem(actor, "skill", "Alchemy", {
              name: "Alchemy",
              system: { category: "utility", rank: 0 },
            });
            assert.notInclude(await names(), "Alchemy", "on the sheet, even at Rank 0");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("rolls the picked Skill at Rank 0 with Disadvantage; on Floor 1 the crawler gains it, on Floor 3 not", async function () {
          const actor = await createTestCharacter("untrained check");
          try {
            const alchemy = () =>
              actor.items.find((i) => i.type === "skill" && slugifySkillName(i.name) === "alchemy");
            const first = await withSetting("currentFloor", 3, () =>
              withPinnedDice(PIN_D20_MID, () => untrainedCheck(actor, "Alchemy")),
            );
            assert.exists(first, "rolled");
            assert.match(first.rolls[0].formula, /2d20kl/, "Disadvantage");
            assert.notExists(alchemy(), "the Third Floor: not gained");
            const second = await withSetting("currentFloor", 1, () =>
              withPinnedDice(PIN_D20_MID, () => untrainedCheck(actor, "Alchemy")),
            );
            assert.exists(second, "rolled");
            await waitFor(() => alchemy(), { message: "not gained on Floor 1" });
            assert.equal(alchemy().system.rank, 0);
            assert.isTrue(alchemy().system.marked);
            for (const m of [first, second]) await m.delete();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("in a fight its dialog has the Uses an Action box; the button tops a crawler's Skills tab", async function () {
          const actor = await createTestCharacter("untrained fight");
          const mob = await createTestMob("untrained fight mob");
          const combat = await combatOf(actor, mob);
          try {
            const { skill } = await skillOrUntrainedCopy(actor, "Alchemy", { types: ["skill"] });
            const args = () => CarlDice.rollSkillCheck(actor, skill, { promptArgsOnly: true });
            assert.isNull((await args()).usesAction, "out of a fight: no box");
            await combat.startCombat();
            assert.isTrue((await args()).usesAction, "in a fight: ticked");
            assert.isTrue((await args()).untrained);
            await actor.sheet.render({ force: true });
            await actor.sheet.changeTab("skills", "primary");
            const tab = actor.sheet.element.querySelector('.tab[data-tab="skills"]');
            assert.isTrue(
              tab.firstElementChild.matches('button[data-action="untrainedCheck"]'),
              "first on the tab",
            );
          } finally {
            await actor.sheet.close();
            await deleteTestCombat(combat);
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });
      });

      describe("an Upgrade that changes a Spell's duration", function () {
        useQuenchTimeout(this);

        it("reads the ways the book words it, and nothing else", function () {
          const cases = [
            ["Duration is 2 minutes per Rank.", "2 minutes per Rank"],
            ["The fog fills a 50ft x 50ft area, and its duration is 1 minute.", "1 minute"],
            ["The fog fills a 100ft x 100ft area and lasts for 5 minutes.", "5 minutes"],
            ["Grants an additional +2 DR, and the duration increases to 3 minutes.", "3 minutes"],
            ["Duration increases to 10 seconds, and it also blocks attacks.", "10 seconds"],
            ["Duration increases to 20 seconds (2 rounds).", "20 seconds"],
            ["The Mob can be up to 10 levels higher, with a duration of 15 minutes.", "15 minutes"],
            ["+5ft Cone. Duration is 5 rounds.", "5 rounds"],
            ["Duration: 1 hour and 30 minutes", "1 hour and 30 minutes"],
            ["<p>Duration is <strong>5 rounds</strong>.</p>", "5 rounds"],
            ["+1d8 damage, and end all Buffs for the duration of the combat.", null],
            ["The pet or minion has Move x3 for the duration.", null],
            ["Your leap may last up to your Rank in seconds.", null],
            ["+5ft Blast radius.", null],
            ["The wall lasts 1 round longer.", null],
            ["Duration increases by 2 minutes.", null],
          ];
          for (const [text, expected] of cases)
            assert.equal(upgradeDurationText(text), expected, text);
        });

        it("a toggled Spell's timer uses the highest unlocked Upgrade's duration (Oakhide)", async function () {
          const actor = await createTestCharacter("oakhide");
          try {
            const oak = await createTestItem(actor, "spell", "Oakhide", {
              system: {
                isToggled: true,
                active: false,
                rank: 4,
                manaCost: 0,
                duration: "2 minutes",
                upgrades: [
                  {
                    rankThreshold: 15,
                    description: "+2 DR, and the duration increases to 4 minutes.",
                    changes: [],
                  },
                  {
                    rankThreshold: 5,
                    description: "+2 DR, and the duration increases to 3 minutes.",
                    changes: [],
                  },
                  { rankThreshold: 10, description: "Bark grows thicker.", changes: [] },
                ],
              },
            });
            const now = game.time.worldTime;
            const ends = () => spellTimerFor(actor, oak, { now, fight: null }).endsAt - now;
            assert.equal(ends(), 120, "Rank 4: its own Duration");
            await oak.update({ "system.rank": 5 });
            assert.equal(ends(), 180, "Rank 5");
            await oak.update({ "system.rank": 12 });
            assert.equal(ends(), 180, "Rank 12: Rank 10's Upgrade says nothing about it");
            await oak.update({ "system.rank": 15 });
            assert.equal(ends(), 240, "Rank 15");
            assert.equal(spellDurationText(oak, 15), "4 minutes");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a per-Rank Upgrade duration counts the caster's Rank (Clockwork Triplicate)", async function () {
          const actor = await createTestCharacter("clockwork");
          try {
            const spell = await createTestItem(actor, "spell", "Clockwork", {
              system: {
                isToggled: true,
                active: false,
                rank: 10,
                manaCost: 0,
                duration: "1 minute per Rank",
                upgrades: [
                  { rankThreshold: 5, description: "Duration is 2 minutes per Rank.", changes: [] },
                  {
                    rankThreshold: 10,
                    description: "Duration is 3 minutes per Rank.",
                    changes: [],
                  },
                ],
              },
            });
            const now = game.time.worldTime;
            assert.equal(spellTimerFor(actor, spell, { now, fight: null }).endsAt - now, 1800);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("a Debuff measured in rounds, out of a fight (p.62)", function () {
        useQuenchTimeout(this);

        it("out of a fight it runs on the clock: 2 rounds is 20 seconds", async function () {
          const actor = await createTestCharacter("enraged clock");
          const before = game.time.worldTime;
          try {
            await addConditionToActor(actor, "enraged");
            const entry = entryOf(actor, "enraged");
            assert.isNull(entry.remaining, "no round count");
            assert.equal(entry.expiresAt, game.time.worldTime + 20);
            await game.time.advance(20);
            await waitFor(() => !keys(actor).includes("enraged"), {
              message: "Enraged never ran out on the clock",
            });
          } finally {
            await deleteTestActor(actor);
            await clockBack(before);
          }
        });

        it("in a fight it counts rounds, as before; the entry builder defaults to that", async function () {
          const actor = await createTestCharacter("blinded fight");
          const combat = await combatOf(actor);
          try {
            await combat.startCombat();
            await addConditionToActor(actor, "blinded");
            const entry = entryOf(actor, "blinded");
            assert.equal(entry.remaining, CONFIG.CARLRPG.debuffs.blinded.durationValue);
            assert.notExists(entry.expiresAt);
            assert.notExists(buildConditionEntry("woozy").expiresAt);
          } finally {
            await deleteTestCombat(combat);
            await deleteTestActor(actor);
          }
        });

        it("one already on the clock outlasts a fight that ends first", async function () {
          const actor = await createTestCharacter("woozy outlasts");
          const before = game.time.worldTime;
          let combat = null;
          try {
            await addConditionToActor(actor, "woozy");
            combat = await combatOf(actor);
            await combat.startCombat();
            // What deleting the combat runs, unawaited (CarlRPGCombat#_onDelete):
            // awaited here, so the assertion can't come first.
            await processCombatEnd(combat);
            assert.include(keys(actor), "woozy", "still on, on its clock");
            await deleteTestCombat(combat);
            combat = null;
          } finally {
            if (combat) await deleteTestCombat(combat);
            await deleteTestActor(actor);
            await clockBack(before);
          }
        });
      });

      describe("Shocked: lose your next Action (p.97)", function () {
        useQuenchTimeout(this);

        const of = (combat, actor) => combat.combatants.find((c) => c.actor === actor);
        const shockedSpends = (combat, actor) =>
          actionRecord(combat, of(combat, actor).id).spent.filter((e) => e.tag === "shocked");

        it("in a fight, the tracker spends an Action and Shocked ends; its undo is refused", async function () {
          const pc = await createTestCharacter("shocked pc");
          // A crawler-only fight is PvP, unphased and untracked: a Mob makes it phased.
          const foe = await createTestMob("shocked foe");
          const combat = await combatOf(pc, foe);
          try {
            await combat.startCombat();
            await addConditionToActor(pc, "shocked");
            await waitFor(() => shockedSpends(combat, pc).length === 1, {
              message: "no Action was spent for Shocked",
            });
            await waitFor(() => !keys(pc).includes("shocked"), { message: "Shocked never ended" });
            const free = actionBubbles(combat, of(combat, pc)).filter((b) => !b.spent);
            assert.lengthOf(free, 1, "one of two left");
            const [entry] = shockedSpends(combat, pc);
            assert.equal(entry.pool, "action");
            await undoAction(combat, of(combat, pc).id, entry.id);
            await settle(100);
            assert.lengthOf(shockedSpends(combat, pc), 1, "the undo was refused");
            assert.notInclude(keys(pc), "shocked", "and Shocked wasn't given back");
          } finally {
            await deleteTestCombat(combat);
            await deleteTestActor(foe);
            await deleteTestActor(pc);
          }
        });

        it("with no Action left it waits for the next round; a Mob's Move is never taken", async function () {
          const mob = await createTestMob("shocked mob");
          const combat = await combatOf(mob);
          const before = game.time.worldTime;
          try {
            await combat.startCombat();
            const combatant = of(combat, mob);
            await spendBubble(combat, combatant.id, "action");
            await waitFor(
              () => actionBubbles(combat, combatant).some((b) => b.pool === "action" && b.spent),
              { message: "the Action was never spent" },
            );
            await addConditionToActor(mob, "shocked");
            await settle(150);
            assert.include(keys(mob), "shocked", "still Shocked");
            assert.lengthOf(shockedSpends(combat, mob), 0, "its Move-only Action untouched");

            const round = combat.round;
            // A round only ends from the Crawler Action Phase: declare -> react -> act.
            await combat.nextTurn();
            await combat.nextTurn();
            await combat.nextRound();
            await waitFor(() => combat.round === round + 1, { message: "the round never moved" });
            await waitFor(() => shockedSpends(combat, mob).length === 1, {
              message: "the new round's Action was never taken",
            });
            await waitFor(() => !keys(mob).includes("shocked"), { message: "Shocked never ended" });
          } finally {
            await deleteTestCombat(combat);
            await deleteTestActor(mob);
            await clockBack(before);
          }
        });

        it("an Action the GM adds mid-round is the one taken", async function () {
          const mob = await createTestMob("shocked extra");
          const combat = await combatOf(mob);
          try {
            await combat.startCombat();
            const combatant = of(combat, mob);
            await spendBubble(combat, combatant.id, "action");
            await addConditionToActor(mob, "shocked");
            await settle(150);
            assert.lengthOf(shockedSpends(combat, mob), 0, "nothing to take yet");
            await adjustActions(combat, combatant.id, 1);
            await waitFor(() => shockedSpends(combat, mob).length === 1, {
              message: "the added Action was never taken",
            });
            await waitFor(() => !keys(mob).includes("shocked"), { message: "Shocked never ended" });
          } finally {
            await deleteTestCombat(combat);
            await deleteTestActor(mob);
          }
        });

        it("out of a fight nothing is counted: Shocked stays for the GM", async function () {
          const pc = await createTestCharacter("shocked alone");
          try {
            await addConditionToActor(pc, "shocked");
            await settle(100);
            assert.include(keys(pc), "shocked");
          } finally {
            await deleteTestActor(pc);
          }
        });
      });
    },
    {
      displayName:
        "CarlRPG: Untrained Attacks and Skills, Round Debuffs on the Clock, Shocked, and Upgrade Durations (0.8.7)",
    },
  );
}
