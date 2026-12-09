import CarlDice, { lacksMana } from "../../dice/dice.mjs";
import { rowOutcome } from "../../helpers/attack-targets.mjs";
import { addConditionToActor } from "../../helpers/conditions.mjs";
import {
  createTestCharacter,
  createTestMob,
  createTestPet,
  createTestItem,
  deleteTestActor,
  settle,
  withFakeTargets,
  withPinnedDice,
  PIN_D20_MID,
  withSetting,
  useQuenchTimeout,
} from "../helpers.mjs";

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.dice-integration",
    (context) => {
      const { describe, it, assert } = context;

      describe("rollAttack: Amazing Success (p.79)", function () {
        useQuenchTimeout(this);

        it("adds untyped damage equal to the current Floor Number on an Amazing Success", async function () {
          const actor = await createTestCharacter();
          const target = await createTestMob("target", {
            system: { stats: { dex: { value: 3 } } },
          }); // dex mod 2
          try {
            const skill = await createTestItem(actor, "skill", "Attack Skill", {
              name: "Attack Skill",
              system: { category: "attack", isHandToHand: true, rank: 15, governingStat: "" },
            });
            await settle();
            // Pinned to floor 1 regardless of the GM's real world state, so the
            // margin math below (and the asserted +1 bonus) stays deterministic.
            // total = pinned d20 (10) + rank (15) = 25; difficulty = 10 + dexMod(2) + floor(1) = 13; margin 12 -> amazingSuccess.
            const message = await withSetting("currentFloor", 1, () =>
              withPinnedDice(PIN_D20_MID, () =>
                withFakeTargets([{ actor: target }], () =>
                  CarlDice.rollAttack(actor, skill, { skipDialog: true }),
                ),
              ),
            );
            assert.exists(message);
            // The +Floor is per target now: the row records the Amazing
            // Success and adds it when applied (module/helpers/attack-targets.mjs).
            const row = message.getFlag("carl-rpg", "targetRows").t0;
            assert.isTrue(row.amazing);
            const outcome = rowOutcome(row, {
              damageByType: message.getFlag("carl-rpg", "damageByType") ?? {},
              isArea: false,
              floor: 1,
            });
            assert.equal(
              outcome.damage[""],
              1,
              "the skill has no base damage of its own, so only the +Floor bonus should appear",
            );
            // Not covered here: a GM's dialog-entered Difficulty override
            // surviving onto this same flag (the A3 regression fix) - that
            // needs simulating promptRollOptions' own dialog resolution, which
            // isn't practical to script through Quench; left as a manual-QA
            // gap (see the plan's Category-A verification notes).
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(target);
          }
        });
      });

      describe("rollAdvancementCheck: at-cap short-circuit", function () {
        useQuenchTimeout(this);

        it("does not roll, does not change Rank, and reports 'at cap' once Rank meets its cap", async function () {
          const actor = await createTestCharacter();
          try {
            const skill = await createTestItem(actor, "skill", "Capped Skill", {
              name: "Capped Skill",
              system: { rank: 15 },
            }); // default rankCap 15
            const result = await actor.rollAdvancementCheck(skill.id, { silent: true });
            assert.isFalse(result.success);
            assert.isNull(result.roll);
            assert.equal(result.newRank, 15);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("an advancementBonus grant participates in the roll and can turn a failure into a success", async function () {
          const actor = await createTestCharacter();
          try {
            const skill = await createTestItem(actor, "skill", "Almost Capped", {
              name: "Almost Capped",
              system: { rank: 14 },
            });
            await createTestItem(actor, "race", "race", {
              system: {
                changes: [
                  {
                    targetType: "advancementBonus",
                    target: "Almost Capped",
                    mode: "add",
                    value: "10",
                  },
                ],
              },
            });
            await settle();
            // Pinned d20 (10) alone is below currentRank (14) - would fail
            // without the +10 bonus; 10+10=20 >= 14 succeeds. newRank lands
            // exactly at the cap (14+1=15), the boundary the clamp exists for.
            const result = await withPinnedDice(PIN_D20_MID, () =>
              actor.rollAdvancementCheck(skill.id, { silent: true }),
            );
            assert.isTrue(result.success);
            assert.equal(result.newRank, 15);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("rollSkillCheck: untrained gating", function () {
        useQuenchTimeout(this);

        it("blocks an untrained (Rank 0) Spell from being Checked at all", async function () {
          const actor = await createTestCharacter();
          try {
            const spell = await createTestItem(actor, "spell", "spell", { system: { rank: 0 } });
            await spell.update({ "system.rank": 0 }); // a new Spell arrives at Rank 1 (CarlRPGItem#_preCreate)
            const result = await CarlDice.rollSkillCheck(actor, spell, { skipDialog: true });
            assert.isNull(result);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("still allows an untrained (Rank 0) non-Spell Skill to roll", async function () {
          const actor = await createTestCharacter();
          try {
            const skill = await createTestItem(actor, "skill", "skill", { system: { rank: 0 } });
            const result = await CarlDice.rollSkillCheck(actor, skill, { skipDialog: true });
            assert.exists(result);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("blocks a Passive Skill from being Checked regardless of Rank", async function () {
          const actor = await createTestCharacter();
          try {
            const skill = await createTestItem(actor, "skill", "skill", {
              system: { isPassive: true, rank: 5 },
            });
            const result = await CarlDice.rollSkillCheck(actor, skill, { skipDialog: true });
            assert.isNull(result);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("rollHeal", function () {
        useQuenchTimeout(this);

        it("a healToFull tier skips dice and sets flags.healFull", async function () {
          const actor = await createTestCharacter("caster", { system: { mana: { value: 20 } } });
          try {
            const spell = await createTestItem(actor, "spell", "Heal Self", {
              system: {
                rank: 15,
                castingKeywords: ["heal"],
                upgrades: [{ rankThreshold: 15, healToFull: true }],
              },
            });
            const message = await CarlDice.rollHeal(actor, spell, { skipDialog: true });
            assert.isTrue(message.getFlag("carl-rpg", "healFull"));
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a dice tier rolls healDice and sets flags.healAmount", async function () {
          const actor = await createTestCharacter("caster", { system: { mana: { value: 20 } } });
          try {
            const spell = await createTestItem(actor, "spell", "Heal Self", {
              system: {
                rank: 5,
                castingKeywords: ["heal"],
                upgrades: [{ rankThreshold: 5, healDice: "1d6" }],
              },
            });
            const message = await CarlDice.rollHeal(actor, spell, { skipDialog: true });
            assert.isNumber(message.getFlag("carl-rpg", "healAmount"));
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("rollToggleSpell", function () {
        useQuenchTimeout(this);

        it("blocks turning on an untrained (Rank 0) toggle Spell", async function () {
          const actor = await createTestCharacter();
          try {
            const spell = await createTestItem(actor, "spell", "spell", {
              system: { isToggled: true, active: false, rank: 0 },
            });
            await spell.update({ "system.rank": 0 }); // a new Spell arrives at Rank 1 (CarlRPGItem#_preCreate)
            const result = await CarlDice.rollToggleSpell(actor, spell);
            assert.isNull(result);
            assert.isFalse(spell.system.active);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("turning on a shield-granting toggle Spell fills shield.value to its effective max", async function () {
          const actor = await createTestCharacter("caster", { system: { mana: { value: 20 } } });
          try {
            const spell = await createTestItem(actor, "spell", "Shield", {
              system: { isToggled: true, active: false, rank: 5, shieldSlots: 4 },
            });
            await CarlDice.rollToggleSpell(actor, spell);
            await settle();
            assert.equal(actor.system.shield.value, 4);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("Figure 3 with targets: only as an Area Attack", function () {
        useQuenchTimeout(this);

        it("the dialog's Area box unticked: single-target, no scatter; ticked: it scatters", async function () {
          const pc = await createTestCharacter("bomber", { system: { mana: { value: 20 } } });
          const mob = await createTestMob("bombed");
          const made = [];
          try {
            const bomb = await createTestItem(pc, "spell", "bomb", {
              system: {
                rank: 1,
                manaCost: 0,
                castingKeywords: ["attack"],
                range: "80 feet",
                description:
                  "1d6 Fire damage, 10ft Blast radius. On Fail, roll 1d8 for direction (see Figure 3).",
              },
            });
            const cast = (isArea) =>
              withFakeTargets([{ actor: mob }], () =>
                CarlDice.rollAttack(pc, bomb, {
                  scatterD8: 3,
                  presetOptions: {
                    advantage: "normal",
                    difficulty: 30,
                    modifier: 0,
                    checked: new Set(),
                    manaCostChoice: 0,
                    checkedDebuffs: null,
                    isArea,
                  },
                }),
              );
            const single = await cast(false);
            made.push(single);
            assert.notProperty(single?.flags?.["carl-rpg"] ?? {}, "scatters");
            const area = await cast(true);
            made.push(area);
            assert.isTrue(area?.flags?.["carl-rpg"]?.scatters);
          } finally {
            for (const m of made) if (m && game.messages.get(m.id)) await m.delete();
            await deleteTestActor(pc);
            await deleteTestActor(mob);
          }
        });
      });

      describe("Mana: a Spell needs enough to cast (ruling 2026-12-08)", function () {
        useQuenchTimeout(this);

        const healSpell = (actor, manaCost) =>
          createTestItem(actor, "spell", "Heal Self", {
            system: {
              rank: 5,
              manaCost,
              castingKeywords: ["heal"],
              upgrades: [{ rankThreshold: 5, healDice: "1d6" }],
            },
          });

        it("too little: refused, nothing spent, no card", async function () {
          const actor = await createTestCharacter("short", { system: { mana: { value: 2 } } });
          try {
            const spell = await healSpell(actor, 3);
            const before = game.messages.size;
            const result = await CarlDice.rollHeal(actor, spell, { skipDialog: true });
            assert.isNull(result);
            assert.equal(actor.system.mana.value, 2, "no Mana spent");
            assert.equal(game.messages.size, before, "no card");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("exactly enough: cast, down to 0", async function () {
          const actor = await createTestCharacter("exact", { system: { mana: { value: 3 } } });
          try {
            const spell = await healSpell(actor, 3);
            const message = await CarlDice.rollHeal(actor, spell, { skipDialog: true });
            assert.isNumber(message.getFlag("carl-rpg", "healAmount"));
            assert.equal(actor.system.mana.value, 0);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Scroll's cast pays none, so 0 Mana is enough", async function () {
          const actor = await createTestCharacter("scroll");
          try {
            const spell = await healSpell(actor, 3);
            const message = await CarlDice.rollHeal(actor, spell, {
              skipDialog: true,
              castAs: { rank: 5 },
            });
            assert.isNumber(message.getFlag("carl-rpg", "healAmount"));
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a toggle Spell: refused on at 0 Mana; off is free", async function () {
          const actor = await createTestCharacter("toggle");
          try {
            const spell = await createTestItem(actor, "spell", "Toggle", {
              system: { isToggled: true, active: false, rank: 5, manaCost: 2 },
            });
            assert.isNull(await CarlDice.rollToggleSpell(actor, spell));
            assert.isFalse(spell.system.active, "not turned on");
            await spell.update({ "system.active": true });
            await CarlDice.rollToggleSpell(actor, spell);
            await settle();
            assert.isFalse(spell.system.active, "turned off at 0 Mana");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("lacksMana: a Mob has no Mana and is never refused; a Pet is", async function () {
          const mob = await createTestMob("caster");
          const pet = await createTestPet("caster");
          try {
            const mobSpell = await createTestItem(mob, "spell", "Bolt", {
              system: { manaCost: 3 },
            });
            const petSpell = await createTestItem(pet, "spell", "Bolt", {
              system: { manaCost: 99 },
            });
            assert.notProperty(mob.system, "mana", "a Mob has no Mana");
            assert.isFalse(lacksMana(mob, mobSpell), "so its Spells are never refused");
            assert.isTrue(lacksMana(pet, petSpell));
          } finally {
            await deleteTestActor(mob);
            await deleteTestActor(pet);
          }
        });

        it("a Mob's toggle Spell turns on, and its card names no Mana", async function () {
          const mob = await createTestMob("toggle");
          try {
            const spell = await createTestItem(mob, "spell", "Toggle", {
              system: { isToggled: true, active: false, rank: 5, manaCost: 2 },
            });
            const message = await CarlDice.rollToggleSpell(mob, spell);
            await settle();
            assert.isTrue(spell.system.active, "turned on");
            const mana = game.i18n.format("CARLRPG.Dialog.ManaCostSpent", { cost: 2 });
            assert.notInclude(message.content, mana, "no Mana spent");
            assert.notProperty(mob.system, "mana");
          } finally {
            await deleteTestActor(mob);
          }
        });

        it("lacksMana: the cheapest cost opens the dialog; the one picked is checked", async function () {
          const actor = await createTestCharacter("variants", { system: { mana: { value: 2 } } });
          try {
            const spell = await createTestItem(actor, "spell", "Bolt", {
              system: { manaCost: 2, manaCostVariants: [{ manaCost: 5, description: "bigger" }] },
            });
            assert.isFalse(lacksMana(actor, spell), "the base cost can be paid");
            assert.isFalse(lacksMana(actor, spell, { manaCostChoice: 0 }));
            assert.isTrue(lacksMana(actor, spell, { manaCostChoice: 1 }), "the bigger one can't");
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("rollEvadeCheck / rollOpposedSkillCheck: post:false raw shape", function () {
        useQuenchTimeout(this);

        it("rollEvadeCheck returns raw roll data instead of posting a ChatMessage", async function () {
          const actor = await createTestCharacter();
          try {
            const result = await CarlDice.rollEvadeCheck(actor, {
              difficulty: 10,
              skipDialog: true,
              post: false,
            });
            assert.containsAllKeys(result, ["roll", "total", "breakdown", "naturalRoll", "degree"]);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("rollOpposedSkillCheck returns raw roll data instead of posting a ChatMessage", async function () {
          const actor = await createTestCharacter();
          try {
            const skill = await createTestItem(actor, "skill", "Taunt", { system: { rank: 5 } });
            const result = await CarlDice.rollOpposedSkillCheck(actor, skill, {
              difficulty: 10,
              skipDialog: true,
              post: false,
            });
            assert.containsAllKeys(result, ["roll", "total", "breakdown", "naturalRoll", "degree"]);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("an opponent Mob's Debuffs lower the Difficulty; a Pet's don't (it rolls its own side)", async function () {
          const actor = await createTestCharacter();
          const mob = await createTestMob("fatigued");
          const pet = await createTestPet("fatigued");
          try {
            const skill = await createTestItem(actor, "skill", "Taunt", { system: { rank: 5 } });
            await addConditionToActor(mob, "fatigued");
            await addConditionToActor(pet, "fatigued");
            const vs = async (opponent) =>
              (
                await CarlDice.rollOpposedSkillCheck(actor, skill, {
                  difficulty: 10,
                  opponent,
                  skipDialog: true,
                  post: false,
                })
              ).difficulty;
            assert.equal(await vs(mob), 9, "Fatigued (-1) lowers a Mob's static Difficulty");
            assert.equal(await vs(pet), 10, "a Pet's Debuffs stay on its own rolls");
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(mob);
            await deleteTestActor(pet);
          }
        });
      });
    },
    { displayName: "CarlRPG: dice.mjs (full roll flows)" },
  );
}
