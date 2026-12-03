/**
 * Size on an Attack (Size, p.85; helpers/size-advantage.mjs; ruled
 * 2026-11-27): Advantage against a target 4+ size classes larger,
 * Disadvantage against one 4+ smaller, the bigger attacker's size added to
 * a Melee hit's damage, and nothing when several targets disagree.
 */
import CarlDice from "../../dice/dice.mjs";
import {
  creatureSize,
  isMeleeAttack,
  sizeComparison,
  sizeResultForTargets,
} from "../../helpers/size-advantage.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  deleteTestActor,
  useQuenchTimeout,
  withFakeTargets,
  withPinnedDice,
  withSetting,
  PIN_D20_MID,
} from "../helpers.mjs";

/** A hand-to-hand Attack Skill (no weapon needed), trained. */
function punchOf(actor) {
  return createTestItem(actor, "skill", "Thump", {
    name: "Thump",
    system: {
      category: "attack",
      attackType: "melee",
      isHandToHand: true,
      rank: 3,
      governingStat: "",
      baseDamage: { dice: "1d6" },
    },
  });
}

/** Roll an Attack at these Mobs with no dialog. */
function attackAt(actor, skill, mobs) {
  return withSetting("currentFloor", 1, () =>
    withPinnedDice(PIN_D20_MID, () =>
      withFakeTargets(
        mobs.map((actor) => ({ actor })),
        () => CarlDice.rollAttack(actor, skill, { skipDialog: true }),
      ),
    ),
  );
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.size-advantage",
    (context) => {
      const { describe, it, assert } = context;

      describe("Size on an Attack: the comparison (p.85)", function () {
        it("4+ classes larger is Advantage, 4+ smaller Disadvantage, 3 apart nothing", function () {
          assert.equal(sizeComparison(4, 8), "advantage");
          assert.equal(sizeComparison(2, 6), "advantage");
          assert.equal(sizeComparison(8, 4), "disadvantage");
          assert.equal(sizeComparison(5, 1), "disadvantage");
          assert.isNull(sizeComparison(4, 7), "3 larger");
          assert.isNull(sizeComparison(4, 1), "3 smaller");
          assert.isNull(sizeComparison(4, 4));
        });

        it("an unknown size gives nothing", function () {
          assert.isNull(sizeComparison(4, null));
          assert.isNull(sizeComparison(null, 8));
          assert.isNull(creatureSize({ type: "mob", system: { size: null } }));
          assert.equal(creatureSize({ type: "character", system: { details: { size: 6 } } }), 6);
          assert.equal(creatureSize({ type: "pet", system: { size: 2 } }), 2);
        });

        it("several targets count only when they all agree (ruled 2026-11-27)", function () {
          const none = { result: null, mixed: false, unknown: false };
          assert.deepEqual(sizeResultForTargets(4, [8, 8]), { ...none, result: "advantage" });
          assert.deepEqual(sizeResultForTargets(8, [4, 1]), { ...none, result: "disadvantage" });
          assert.deepEqual(sizeResultForTargets(4, [8, 5]), { ...none, mixed: true });
          assert.deepEqual(sizeResultForTargets(4, [5, 6]), none);
          assert.deepEqual(sizeResultForTargets(4, []), none);
          // A target with no size (ruled 2026-12-02): none, and that's why.
          assert.deepEqual(sizeResultForTargets(4, [8, null]), {
            ...none,
            mixed: true,
            unknown: true,
          });
          assert.deepEqual(
            sizeResultForTargets(4, [8, 1, null]),
            { ...none, mixed: true },
            "the known sizes disagree anyway",
          );
          assert.deepEqual(sizeResultForTargets(4, [null, null]), none);
        });

        it("Melee is a range of 10ft or less (ruled 2026-11-27: reach weapons count)", function () {
          assert.isTrue(isMeleeAttack({ system: { attackType: "melee", range: "" } }));
          assert.isTrue(isMeleeAttack({ system: { attackType: "melee", range: "10 feet" } }));
          assert.isTrue(isMeleeAttack({ system: { range: "Touch" } }));
          assert.isTrue(isMeleeAttack({ system: { range: "5ft" } }));
          assert.isFalse(isMeleeAttack({ system: { attackType: "ranged", range: "30 feet" } }));
          assert.isFalse(isMeleeAttack({ system: { attackType: "ranged", range: "" } }));
          assert.isFalse(isMeleeAttack({ system: { attackType: "melee", range: "15 feet" } }));
          // An area isn't a range; nor is a Spell's blank one (ruled 2026-12-02).
          assert.isFalse(isMeleeAttack({ type: "spell", system: { range: "5ft Burst radius" } }));
          assert.isFalse(isMeleeAttack({ type: "spell", system: { range: "10ft Cone" } }));
          assert.isFalse(isMeleeAttack({ type: "spell", system: { range: "" } }));
          assert.isTrue(isMeleeAttack({ type: "spell", system: { range: "Touch" } }));
          assert.isTrue(isMeleeAttack({ type: "skill", system: { range: "" } }));
        });
      });

      describe("Size on a crawler's rolled Attack", function () {
        useQuenchTimeout(this, 30000);

        it("a Medium crawler's Attack at a Gargantuan Mob rolls with Advantage", async function () {
          const actor = await createTestCharacter("size small attacker");
          const mob = await createTestMob("size huge target", { system: { size: 8 } });
          let message;
          try {
            assert.equal(creatureSize(actor), 4, "test setup: a Character starts Medium");
            const skill = await punchOf(actor);
            message = await attackAt(actor, skill, [mob]);
            assert.exists(message);
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.formula, "2d20kh");
            assert.include(
              message.content,
              game.i18n.localize("CARLRPG.SizeAttack.Larger"),
              "the card says why",
            );
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("a Gargantuan crawler's Melee Attack at a Medium Mob: Disadvantage, and +8 Size damage", async function () {
          const actor = await createTestCharacter("size big attacker", {
            system: { details: { size: 8 } },
          });
          const mob = await createTestMob("size small target", { system: { size: 4 } });
          let message;
          try {
            const skill = await punchOf(actor);
            message = await attackAt(actor, skill, [mob]);
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.formula, "2d20kl");
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.sizeDamage, 8);
            const meta = message.getFlag("carl-rpg", "attackDice")?.damageRollMeta ?? [];
            const label = game.i18n.localize("CARLRPG.SizeAttack.DamageLabel");
            assert.isTrue(
              meta.some((m) => String(m.breakdown).includes(`8 (${label})`)),
              "the damage breakdown shows the Size term",
            );
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("the Size damage is added when all the damage is the Damage Effect's", async function () {
          const actor = await createTestCharacter("size big effect", {
            system: { details: { size: 8 } },
          });
          const mob = await createTestMob("size effect target", { system: { size: 4 } });
          let message;
          try {
            const skill = await createTestItem(actor, "skill", "Bare Thump", {
              system: {
                category: "attack",
                attackType: "melee",
                isHandToHand: true,
                rank: 3,
                governingStat: "",
                baseDamage: { dice: "", stat: "" },
              },
            });
            const effect = await createTestItem(actor, "damageEffect", "Crush", {
              system: { rank: 1, parentSkills: [skill.name], baseDamage: { dice: "2d6" } },
            });
            message = await withSetting("currentFloor", 1, () =>
              withPinnedDice(PIN_D20_MID, () =>
                withFakeTargets([{ actor: mob }], () =>
                  CarlDice.rollAttack(actor, skill, {
                    skipDialog: true,
                    damageEffectItem: effect,
                  }),
                ),
              ),
            );
            const meta = message.getFlag("carl-rpg", "attackDice")?.damageRollMeta ?? [];
            const label = game.i18n.localize("CARLRPG.SizeAttack.DamageLabel");
            assert.isTrue(
              meta.some((m) => String(m.breakdown).includes(`8 (${label})`)),
              `the Size term is in: ${meta.map((m) => m.breakdown).join(" | ")}`,
            );
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("a ranged Attack at a much smaller target: Disadvantage but no Size damage", async function () {
          const actor = await createTestCharacter("size big archer", {
            system: { details: { size: 8 } },
          });
          const mob = await createTestMob("size tiny target", { system: { size: 1 } });
          let message;
          try {
            const skill = await punchOf(actor);
            await skill.update({ "system.attackType": "ranged", "system.range": "100 feet" });
            message = await attackAt(actor, skill, [mob]);
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.formula, "2d20kl");
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.sizeDamage, 0);
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("targets that disagree: no size row, and the dialog says why", async function () {
          const actor = await createTestCharacter("size mixed attacker");
          const big = await createTestMob("size mixed big", { system: { size: 8 } });
          const same = await createTestMob("size mixed same", { system: { size: 4 } });
          let message;
          try {
            const skill = await punchOf(actor);
            const args = await withFakeTargets([{ actor: big }, { actor: same }], () =>
              CarlDice.rollAttack(actor, skill, { promptArgsOnly: true }),
            );
            assert.notOk(
              args.debuffRows.some((r) => r.size),
              "no size row",
            );
            assert.equal(args.sizeNote, game.i18n.localize("CARLRPG.SizeAttack.MixedNote"));
            message = await attackAt(actor, skill, [big, same]);
            assert.equal(message.getFlag("carl-rpg", "aiReroll")?.formula, "1d20");
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
            await deleteTestActor(big);
            await deleteTestActor(same);
          }
        });

        it("the dialog shows it as a pre-ticked row", async function () {
          const actor = await createTestCharacter("size dialog attacker");
          const mob = await createTestMob("size dialog target", { system: { size: 8 } });
          try {
            const skill = await punchOf(actor);
            const args = await withFakeTargets([{ actor: mob }], () =>
              CarlDice.rollAttack(actor, skill, { promptArgsOnly: true }),
            );
            const row = args.debuffRows.find((r) => r.size);
            assert.exists(row);
            assert.equal(row.kind, "advantage");
            assert.isTrue(row.defaultOn);
            assert.notOk(args.sizeNote);
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });
      });
    },
    { displayName: "CarlRPG: Size on Attacks" },
  );
}
