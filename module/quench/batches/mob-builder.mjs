/**
 * Building a Mob (p.270-272; ruled 2026-11-27): a new blank Mob's DR starts
 * at the current Floor, becoming a Boss raises untouched Stats to the Boss
 * base of 5, and the sheet's Table 51 hint for the main Attack's dice.
 */
import { typicalAttackDice } from "../../helpers/mob-attacks.mjs";
import { createTestMob, deleteTestActor, useQuenchTimeout, withSetting } from "../helpers.mjs";

const STAT_KEYS = () => Object.keys(CONFIG.CARLRPG.stats);
const statValues = (mob) => STAT_KEYS().map((key) => mob.system.stats[key].value);

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.mob-builder",
    (context) => {
      const { describe, it, assert } = context;

      describe("A new Mob's DR (p.272: base DR is the Floor Number)", function () {
        useQuenchTimeout(this);

        it("a blank Mob starts at the current Floor's DR", async function () {
          await withSetting("currentFloor", 4, async () => {
            const mob = await createTestMob("builder blank");
            try {
              assert.equal(mob.system.dr, 4);
              assert.equal(mob._source.system.dr, 4, "stored, not a live formula");
            } finally {
              await deleteTestActor(mob);
            }
          });
        });

        it("a Mob created with its own DR keeps it, even 0", async function () {
          await withSetting("currentFloor", 4, async () => {
            const armored = await createTestMob("builder armored", { system: { dr: 6 } });
            const soft = await createTestMob("builder soft", { system: { dr: 0 } });
            try {
              assert.equal(armored.system.dr, 6);
              assert.equal(soft.system.dr, 0);
            } finally {
              await deleteTestActor(armored);
              await deleteTestActor(soft);
            }
          });
        });

        it("the Floor changing later leaves it be", async function () {
          await withSetting("currentFloor", 2, async () => {
            const mob = await createTestMob("builder later");
            try {
              await game.settings.set("carl-rpg", "currentFloor", 5);
              assert.equal(mob.system.dr, 2);
            } finally {
              await deleteTestActor(mob);
            }
          });
        });
      });

      describe("Becoming a Boss (p.272: Bosses have a base of 5 in each stat)", function () {
        useQuenchTimeout(this);

        it("untouched Stats go from 1 to 5", async function () {
          const mob = await createTestMob("builder boss");
          try {
            assert.deepEqual(
              statValues(mob),
              STAT_KEYS().map(() => 1),
              "test setup",
            );
            await mob.update({ "system.mobTier": "neighborhood" });
            assert.deepEqual(
              statValues(mob),
              STAT_KEYS().map(() => 5),
            );
          } finally {
            await deleteTestActor(mob);
          }
        });

        it("the same Stats sent along unchanged (a sheet submit) still count as untouched", async function () {
          const mob = await createTestMob("builder boss form");
          try {
            const sent = Object.fromEntries(STAT_KEYS().map((k) => [`system.stats.${k}.value`, 1]));
            await mob.update({ ...sent, "system.mobTier": "city" });
            assert.deepEqual(
              statValues(mob),
              STAT_KEYS().map(() => 5),
            );
          } finally {
            await deleteTestActor(mob);
          }
        });

        it("an edited Stat leaves them all alone", async function () {
          const mob = await createTestMob("builder boss edited", {
            system: { stats: { str: { value: 7 } } },
          });
          try {
            await mob.update({ "system.mobTier": "borough" });
            assert.equal(mob.system.stats.str.value, 7);
            assert.equal(mob.system.stats.dex.value, 1);
          } finally {
            await deleteTestActor(mob);
          }
        });

        it("one Boss tier to another doesn't raise them again", async function () {
          const mob = await createTestMob("builder boss tier", {
            system: { mobTier: "neighborhood" },
          });
          try {
            await mob.update({ "system.mobTier": "country" });
            assert.deepEqual(
              statValues(mob),
              STAT_KEYS().map(() => 1),
            );
          } finally {
            await deleteTestActor(mob);
          }
        });
      });

      describe("Table 51: a main Attack's typical dice (p.271-272)", function () {
        it("by Level", function () {
          assert.equal(typicalAttackDice(1), 1);
          assert.equal(typicalAttackDice(4), 1);
          assert.equal(typicalAttackDice(5), 2);
          assert.equal(typicalAttackDice(12), 3);
          assert.equal(typicalAttackDice(29), 3);
          assert.equal(typicalAttackDice(30), 5);
          assert.equal(typicalAttackDice(99), 7);
          assert.equal(typicalAttackDice(100), 9);
          assert.equal(typicalAttackDice(200), 12);
          assert.equal(typicalAttackDice(250), 15);
        });

        it("a Boss reads one row down, and the last row stays the last", function () {
          assert.equal(typicalAttackDice(12, { boss: true }), 5);
          assert.equal(typicalAttackDice(3, { boss: true }), 2);
          assert.equal(typicalAttackDice(300, { boss: true }), 15);
        });
      });
    },
    { displayName: "CarlRPG: Building a Mob" },
  );
}
