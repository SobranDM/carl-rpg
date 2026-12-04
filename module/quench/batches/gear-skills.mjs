/**
 * Skills from gear (issue #37; ruled 2026-12-03, docs/release-0.8.7.md;
 * helpers/gear-skills.mjs): worn gear giving Ranks in a Skill a Character
 * lacks puts a flagged Rank 0 copy of it on the Character while worn; a
 * marked copy's Advancement Check makes it the Character's own; and a Skill
 * at a live Rank of 1+ is marked by use on any Floor.
 */
import CarlDice from "../../dice/dice.mjs";
import {
  GEAR_SKILL_FLAG,
  gearSkillSources,
  isGearSkillCopy,
  migrateGearSkills,
  syncGearSkills,
} from "../../helpers/gear-skills.mjs";
import { effectiveRank, gearSkillGrants, slugifySkillName } from "../../helpers/modifiers.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  deleteTestActor,
  useQuenchTimeout,
  waitFor,
  withSetting,
} from "../helpers.mjs";

/** A Skill name no compendium has, so its copy is a bare Utility Skill. */
const homebrew = () => `Quench Gear Skill ${foundry.utils.randomID(6)}`;

/** One "skillRank" Bonus. */
const rankBonus = (target, value, extra = {}) => ({
  targetType: "skillRank",
  target,
  mode: "add",
  value: String(value),
  ...extra,
});

/** Gear worn (equipped, in no hand) with these Bonuses. */
function wornGear(actor, label, changes, equipped = true) {
  return createTestItem(actor, "item", label, { name: label, system: { equipped, changes } });
}

/** The actor's copy of this Skill from gear, if any. */
const copyOf = (actor, name) =>
  actor.items.find(
    (i) => isGearSkillCopy(i) && slugifySkillName(i.name) === slugifySkillName(name),
  );

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.gear-skills",
    (context) => {
      const { describe, it, assert } = context;

      describe("a Skill from gear (p.58)", function () {
        useQuenchTimeout(this);

        it("worn: a flagged Rank 0 copy at the gear's live Rank, naming its gear", async function () {
          const actor = await createTestCharacter("gear skill");
          try {
            const name = homebrew();
            const pads = await wornGear(actor, "Enchanted Hockey Pads", [rankBonus(name, 1)]);
            await syncGearSkills(actor);
            const copy = copyOf(actor, name);
            assert.exists(copy, "the copy is on the crawler");
            assert.equal(copy.type, "skill");
            assert.isTrue(copy.getFlag("carl-rpg", GEAR_SKILL_FLAG));
            assert.equal(copy.system.rank, 0, "its own Rank is 0");
            assert.equal(effectiveRank(copy), 1, "the gear makes it Rank 1");
            assert.equal(copy.system.category, "utility", "a bare Utility Skill");
            assert.include(gearSkillSources(actor)[copy.id], pads.name);
            await syncGearSkills(actor);
            assert.lengthOf(
              actor.items.filter((i) => isGearSkillCopy(i)),
              1,
              "syncing again makes no second copy",
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("taken off: the copy goes, its mark with it", async function () {
          const actor = await createTestCharacter("gear skill off");
          try {
            const name = homebrew();
            const charm = await wornGear(actor, "charm", [rankBonus(name, 2)]);
            await syncGearSkills(actor);
            const copy = copyOf(actor, name);
            await copy.update({ "system.marked": true });
            await charm.update({ "system.equipped": false });
            await syncGearSkills(actor);
            assert.notExists(actor.items.get(copy.id));
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("marked, its Advancement Check makes it the crawler's own Skill, which gear then raises", async function () {
          const actor = await createTestCharacter("gear skill learned");
          try {
            const name = homebrew();
            const charm = await wornGear(actor, "charm", [rankBonus(name, 1)]);
            await syncGearSkills(actor);
            const copy = copyOf(actor, name);
            await copy.update({ "system.marked": true });
            const result = await actor.rollAdvancementCheck(copy.id, { silent: true });
            assert.isTrue(result.success, "1d20 vs Rank 0 always succeeds");
            const own = actor.items.get(copy.id);
            assert.equal(own.system.rank, 1);
            assert.isFalse(isGearSkillCopy(own), "no longer a copy");
            assert.isFalse(own.system.marked, "the mark is spent");
            assert.equal(effectiveRank(own), 2, "Rank 1 + the gear's 1");
            await charm.update({ "system.equipped": false });
            await syncGearSkills(actor);
            assert.exists(actor.items.get(copy.id), "kept with the gear off");
            assert.equal(effectiveRank(actor.items.get(copy.id)), 1);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("any rise of its own Rank keeps it (a potion, a grant, a GM's edit)", async function () {
          const actor = await createTestCharacter("gear skill raised");
          try {
            const name = homebrew();
            await wornGear(actor, "charm", [rankBonus(name, 1)]);
            await syncGearSkills(actor);
            const copy = copyOf(actor, name);
            await copy.update({ "system.marked": true });
            assert.isTrue(
              isGearSkillCopy(actor.items.get(copy.id)),
              "an update that doesn't raise its Rank leaves it a copy",
            );
            await copy.update({ "system.rank": 2 });
            assert.isFalse(isGearSkillCopy(actor.items.get(copy.id)), "raised: its own");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("the 0.8.7 migration gives gear already worn its copy", async function () {
          const actor = await createTestCharacter("gear skill migration");
          try {
            const name = homebrew();
            // Worn before 0.8.7: no hook made its copy.
            await actor.createEmbeddedDocuments(
              "Item",
              [
                {
                  name: "old charm",
                  type: "item",
                  system: {
                    equipped: true,
                    slots: Object.keys(CONFIG.CARLRPG.wearSlots),
                    changes: [rankBonus(name, 1)],
                  },
                },
              ],
              { carlKeepEquipped: true, carlNoGearSkills: true },
            );
            assert.notExists(copyOf(actor, name), "test setup: no copy yet");
            const { changed, errors } = await migrateGearSkills({ actors: [actor] });
            assert.equal(errors, 0);
            assert.equal(changed, 1);
            assert.exists(copyOf(actor, name));
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a looser compendium match isn't taken: the copy keeps the gear's name", async function () {
          const actor = await createTestCharacter("gear skill name");
          const name = homebrew();
          // A world Skill the importer's loose match would take for "Name (Variant)".
          const loose = await Item.create({ name, type: "skill", system: { rank: 0 } });
          try {
            await wornGear(actor, "charm", [rankBonus(`${name} (Variant)`, 1)]);
            await syncGearSkills(actor);
            const copy = copyOf(actor, `${name} (Variant)`);
            assert.exists(copy);
            assert.equal(effectiveRank(copy), 1, "the gear's +1 lands on it");
            await syncGearSkills(actor);
            assert.equal(copy.name, `${name} (Variant)`, "not the loose match's name");
            await syncGearSkills(actor);
            assert.exists(actor.items.get(copy.id), "a second sync keeps it");
          } finally {
            await deleteTestActor(actor);
            await loose?.delete();
          }
        });

        it("a Character made with its gear on (a pregen, a duplicate) gets its copy", async function () {
          const name = homebrew();
          const actor = await createTestCharacter("gear skill pregen", {
            items: [
              {
                name: "pregen pads",
                type: "item",
                system: {
                  equipped: true,
                  slots: Object.keys(CONFIG.CARLRPG.wearSlots),
                  changes: [rankBonus(name, 1)],
                },
              },
            ],
          });
          try {
            await waitFor(() => copyOf(actor, name), { message: "no copy made" });
          } finally {
            await deleteTestActor(actor);
          }
        });

        it('a "+@floor" Bonus: the copy comes and goes with the Floor', async function () {
          const actor = await createTestCharacter("gear skill floor");
          const name = homebrew();
          try {
            await withSetting("currentFloor", 0, async () => {
              await wornGear(actor, "floor charm", [rankBonus(name, "@floor")]);
              await syncGearSkills(actor);
              assert.notExists(copyOf(actor, name), "Floor 0: +0, no copy");
              await withSetting("currentFloor", 1, () =>
                waitFor(() => copyOf(actor, name), { message: "Floor 1: no copy" }),
              );
              await waitFor(() => !copyOf(actor, name), { message: "back on Floor 0: kept" });
            });
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("no copy for: a Skill it owns, a penalty or a multiplier, a conditional Bonus, unworn gear, a Mob", async function () {
          const actor = await createTestCharacter("gear skill none");
          const mob = await createTestMob("gear skill mob");
          try {
            const owned = homebrew();
            await createTestItem(actor, "skill", owned, { name: owned, system: { rank: 2 } });
            const [minus, times, iffy, stowed] = [homebrew(), homebrew(), homebrew(), homebrew()];
            await wornGear(actor, "mixed charm", [
              rankBonus(owned, 1),
              rankBonus(minus, -1),
              rankBonus(times, 2, { mode: "multiply" }),
              rankBonus(iffy, 1, { conditions: [{ id: "flank", label: "Flanking" }] }),
            ]);
            await wornGear(actor, "stowed charm", [rankBonus(stowed, 1)], false);
            await syncGearSkills(actor);
            for (const name of [owned, minus, times, iffy, stowed])
              assert.notExists(copyOf(actor, name), name);
            assert.equal(
              actor.items.filter((i) => slugifySkillName(i.name) === slugifySkillName(owned))
                .length,
              1,
              "the owned Skill isn't doubled",
            );
            const mobSkill = homebrew();
            await wornGear(mob, "mob charm", [rankBonus(mobSkill, 1)]);
            assert.equal(gearSkillGrants(mob).size, 0, "Characters only");
            assert.notExists(copyOf(mob, mobSkill));
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });
      });

      describe("Compendium content (after npm run build:packs)", function () {
        useQuenchTimeout(this);

        it('"+1 Dodge" gear gives Dodge, with its +1 Evade; "+1 Torch" (a Spell) gives no Skill', async function () {
          const actor = await createTestCharacter("gear dodge");
          try {
            const evade = actor.system.bonuses?.evadeBonus ?? 0;
            await wornGear(actor, "Dodgy Boots", [rankBonus("Dodge", 1), rankBonus("Torch", 1)]);
            await syncGearSkills(actor);
            const dodge = copyOf(actor, "Dodge");
            assert.exists(dodge, "a copy of the compendium's Dodge");
            assert.isTrue(dodge.system.isPassive);
            assert.equal(effectiveRank(dodge), 1);
            assert.equal(actor.system.bonuses.evadeBonus, evade + 1, "its Rank 1 Bonus applies");
            assert.notExists(
              actor.items.find((i) => slugifySkillName(i.name) === "torch"),
              "Spells come from gear as Inherent Spells",
            );
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("marked by use at a live Rank of 1+ (ruled 2026-12-03)", function () {
        useQuenchTimeout(this);

        it("on Floor 3, a Rank 0 Skill raised to 1 by gear is marked; without the gear it isn't", async function () {
          const actor = await createTestCharacter("gear skill mark");
          const made = [];
          try {
            const name = homebrew();
            const skill = await createTestItem(actor, "skill", name, {
              name,
              system: { category: "utility", rank: 0 },
            });
            const charm = await wornGear(actor, "charm", [rankBonus(name, 1)]);
            made.push(
              await withSetting("currentFloor", 3, () =>
                CarlDice.rollSkillCheck(actor, skill, { skipDialog: true }),
              ),
            );
            assert.isTrue(actor.items.get(skill.id).system.marked, "used with Ranks");
            await skill.update({ "system.marked": false });
            await charm.update({ "system.equipped": false });
            made.push(
              await withSetting("currentFloor", 3, () =>
                CarlDice.rollSkillCheck(actor, skill, { skipDialog: true }),
              ),
            );
            assert.isFalse(actor.items.get(skill.id).system.marked, "untrained on Floor 3");
          } finally {
            for (const m of made) await m?.delete();
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: Skills from Gear" },
  );
}
