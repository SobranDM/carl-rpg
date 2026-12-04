/**
 * Grinding extras (p.170-171): an Endurance Check for each hour past 5 -
 * a Fail doesn't count and adds Fatigued - and a Neighborhood Map's or
 * Borough Field Guide's bonus hours, toward the Skill and the Level
 * (helpers/grinding.mjs productiveGrindHours, helpers/grind-session.mjs
 * runGrind; ruled 2026-11-27).
 */
import { grindEnduranceChecks, productiveGrindHours } from "../../helpers/grinding.mjs";
import { runGrind } from "../../helpers/grind-session.mjs";
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  PIN_D20_MID,
  useQuenchTimeout,
  withPinnedDice,
  withSetting,
} from "../helpers.mjs";

/**
 * A Level 20 crawler (so a grind doesn't level them and reset the total),
 * with a Skill at Rank 12 to grind (well short of its Advancement Check)
 * and, unless told not to, Endurance at Rank 3.
 */
async function grinder({ endurance = true, skill = true } = {}) {
  const actor = await createTestCharacter("grinder", {
    system: { attributes: { level: { value: 20 } } },
  });
  const target = skill
    ? await createTestItem(actor, "skill", "Grind Target", {
        system: { rank: 12, governingStat: "str" },
      })
    : null;
  if (endurance) {
    await createTestItem(actor, "skill", "Endurance", {
      name: "Endurance",
      system: { rank: 3, governingStat: "con" },
    });
  }
  return { actor, target };
}

const fatigued = (actor) =>
  (actor.system.conditions ?? [])
    .filter((c) => c.key === "fatigued")
    .reduce((n, c) => n + (Number(c.stacks) || 1), 0);

const skillHours = (item) => item.getFlag("carl-rpg", "grindHours") ?? 0;

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.grinding-extras",
    (context) => {
      const { describe, it, assert } = context;

      describe("Grinding: the hours that count (p.170-171)", function () {
        it("up to 5 hours count as they are; a map needs 5 hours or more", function () {
          assert.equal(productiveGrindHours(4), 4);
          assert.equal(productiveGrindHours(4, 0, "guide"), 4, "no bonus under 5 hours");
          assert.equal(productiveGrindHours(5), 5);
        });

        it("a Neighborhood Map adds 1 hour and a Borough Field Guide 2", function () {
          assert.equal(productiveGrindHours(5, 0, "map"), 6);
          assert.equal(productiveGrindHours(5, 0, "guide"), 7);
          assert.equal(productiveGrindHours(5, 0, "none"), 5);
          assert.equal(productiveGrindHours(5, 0, "nonsense"), 5, "an unknown choice adds nothing");
        });

        it("past 5 hours, only the hours whose Endurance Check passed count", function () {
          assert.equal(productiveGrindHours(7, 1, "guide"), 8, "5 + 1 success + 2");
          assert.equal(productiveGrindHours(7, 0), 5);
          assert.equal(productiveGrindHours(7, 2), 7);
          assert.equal(productiveGrindHours(8, 9), 8, "no more successes than checks");
        });

        it("one Endurance Check for each hour past 5", function () {
          assert.equal(grindEnduranceChecks(3), 0);
          assert.equal(grindEnduranceChecks(5), 0);
          assert.equal(grindEnduranceChecks(6), 1);
          assert.equal(grindEnduranceChecks(9), 4);
        });
      });

      describe("Grinding: a whole grind with the choices made", function () {
        useQuenchTimeout(this, 30000);

        it("4 hours: no Endurance Checks, no map, 4 hours to the Skill and the Level", async function () {
          const { actor, target } = await grinder();
          try {
            const [result] = await runGrind({
              actors: [actor],
              hours: 4,
              skills: { [actor.id]: target.id },
              maps: { [actor.id]: "guide" },
            });
            assert.lengthOf(result.endurance, 0);
            assert.equal(result.map, "none", "a map is ignored under 5 hours");
            assert.equal(result.productive, 4);
            assert.equal(skillHours(target), 4);
            assert.equal(actor.system.grindLevelHours, 4);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("5 hours with a Neighborhood Map: 6 hours to the Skill and the Level", async function () {
          const { actor, target } = await grinder();
          try {
            const [result] = await runGrind({
              actors: [actor],
              hours: 5,
              skills: { [actor.id]: target.id },
              maps: { [actor.id]: "map" },
            });
            assert.lengthOf(result.endurance, 0, "no checks at 5 hours");
            assert.equal(result.productive, 6);
            assert.equal(skillHours(target), 6);
            assert.equal(actor.system.grindLevelHours, 6);
            assert.equal(fatigued(actor), 0);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("7 hours, both Endurance Checks passed, with a Field Guide: 9 hours, no Fatigued", async function () {
          const { actor, target } = await grinder();
          try {
            const [result] = await withPinnedDice(PIN_D20_MID, () =>
              runGrind({
                actors: [actor],
                hours: 7,
                skills: { [actor.id]: target.id },
                maps: { [actor.id]: "guide" },
                difficulty: 2,
              }),
            );
            assert.lengthOf(result.endurance, 2);
            assert.isTrue(result.endurance.every((e) => e.rolled && e.success));
            assert.equal(result.productive, 9, "5 + 2 + 2");
            assert.equal(skillHours(target), 9);
            assert.equal(actor.system.grindLevelHours, 9);
            assert.equal(fatigued(actor), 0);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("7 hours, both Endurance Checks failed: 5 hours count and Fatigued twice", async function () {
          const { actor, target } = await grinder();
          try {
            const [result] = await withPinnedDice(PIN_D20_MID, () =>
              runGrind({
                actors: [actor],
                hours: 7,
                skills: { [actor.id]: target.id },
                difficulty: 99,
              }),
            );
            assert.lengthOf(result.endurance, 2);
            assert.isTrue(result.endurance.every((e) => e.rolled && !e.success));
            assert.equal(
              result.endurance[1].total,
              result.endurance[0].total - 1,
              "the first hour's Fatigued (-1) weighs on the second hour's Check",
            );
            assert.equal(result.productive, 5);
            assert.equal(skillHours(target), 5);
            assert.equal(actor.system.grindLevelHours, 5);
            assert.equal(fatigued(actor), 2, "a Fatigued for each failed hour");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("the hours that count match the Endurance results, whatever they roll", async function () {
          const { actor, target } = await grinder();
          try {
            const [result] = await runGrind({
              actors: [actor],
              hours: 8,
              skills: { [actor.id]: target.id },
              maps: { [actor.id]: "map" },
            });
            const passed = result.endurance.filter((e) => e.success).length;
            const failed = result.endurance.filter((e) => e.rolled && !e.success).length;
            assert.lengthOf(result.endurance, 3);
            assert.equal(result.productive, 5 + passed + 1);
            assert.equal(actor.system.grindLevelHours, result.productive);
            assert.equal(fatigued(actor), failed);
          } finally {
            await deleteTestActor(actor);
          }
        });

        for (const floor of [1, 3]) {
          it(`no Endurance Skill: the untrained check is rolled instead; gained on Floor 1 only (Floor ${floor})`, async function () {
            const { actor, target } = await grinder({ endurance: false });
            try {
              const [result] = await withSetting("currentFloor", floor, () =>
                withPinnedDice(PIN_D20_MID, () =>
                  runGrind({
                    actors: [actor],
                    hours: 6,
                    skills: { [actor.id]: target.id },
                    difficulty: 2,
                  }),
                ),
              );
              assert.lengthOf(result.endurance, 1);
              assert.isTrue(result.endurance[0].rolled);
              const endurance = actor.items.filter((i) => i.name === "Endurance");
              if (floor < 3) {
                assert.lengthOf(endurance, 1, "a Tutorial Floor: Endurance is gained (p.58)");
                assert.equal(endurance[0].system.rank, 0);
                assert.isTrue(endurance[0].system.marked);
              } else {
                assert.lengthOf(endurance, 0, "the stand-in isn't saved on the crawler");
              }
            } finally {
              await deleteTestActor(actor);
            }
          });
        }

        it("a crawler with no Skill to grind still gets the map's hours toward their Level", async function () {
          const { actor } = await grinder({ skill: false, endurance: false });
          try {
            const [result] = await runGrind({
              actors: [actor],
              hours: 5,
              maps: { [actor.id]: "guide" },
            });
            assert.isNull(result.item);
            assert.equal(result.productive, 7);
            assert.equal(actor.system.grindLevelHours, 7);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: grinding extras (Endurance, maps)" },
  );
}
