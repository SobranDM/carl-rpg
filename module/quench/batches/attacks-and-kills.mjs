/**
 * 0.9.0 (ruled 2026-12-18, docs/release-0.9.0.md):
 *  - AI Favor for the most-used attack (helpers/attack-tally.mjs; p.175,
 *    p.179, p.202): counted from the fight's stamped Attack cards, the most
 *    uses winning and a tie going to the most AI Favor; a hand-to-hand
 *    Attack with a Damage Effect is its own entry worth nothing; the fight
 *    must reach round 3; one card, once.
 *  - Killing blows (helpers/mob-kills.mjs): a crawler's hit, or a Debuff they
 *    put on, that takes a Mob to 0 HB adds it to Mob Kills (a Boss to
 *    Important Kills); a Pet's, a Mob's or nobody's kill is no one's.
 *  - Spells' AI Favor field and the 0.9.0 migration's update.
 *  - 0.9.1: sorting Mob Kills on the sheet by when added, name, or kills
 *    (only the view; the stored list keeps the order the Mobs were added).
 */
import CarlDice from "../../dice/dice.mjs";
import { applyDamageWithResult } from "../../chat/damage-card.mjs";
import {
  attackUseStamp,
  attackUsesIn,
  awardMostUsedAttacks,
  mostUsedAttack,
  MIN_FAVOR_ROUNDS,
} from "../../helpers/attack-tally.mjs";
import {
  addMobKill,
  appendImportantKill,
  creditKillingBlow,
  debuffApplier,
  mobKillName,
  sortedMobKills,
} from "../../helpers/mob-kills.mjs";
import { addConditionToActor, buildConditionEntry } from "../../helpers/conditions.mjs";
import { landDebuffs } from "../../helpers/land-debuffs.mjs";
import { processActorRoundEnd, processCombatEnd } from "../../helpers/round-end.mjs";
import { aiFavorUpdate } from "../../helpers/migration.mjs";
import { aiFavorFromText } from "../../pdf-import/parse-spells.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  createTestPet,
  deleteTestActor,
  deleteTestCombat,
  PIN_D20_MID,
  settle,
  waitFor,
  withPinnedDice,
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

/** A Mob one hit from death: CON 10 (4 damage a slot), 1 HB slot left. */
const dyingMob = (label, system = {}) =>
  createTestMob(label, {
    system: { level: 3, hb: { value: 1 }, stats: { con: { value: 10 } }, ...system },
  });

/** A stamp as an Attack card carries it. */
const use = (name, aiFavor = 0, extra = {}) => ({
  name,
  aiFavor,
  handToHand: false,
  damageEffect: false,
  ...extra,
});

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.attacks-and-kills",
    (context) => {
      const { describe, it, assert, beforeEach, afterEach } = context;

      describe("The most-used attack (pure)", function () {
        it("no attacks: nothing", function () {
          assert.isNull(mostUsedAttack([]));
        });

        it("the attack used most wins, with its AI Favor", function () {
          const pick = mostUsedAttack([use("Pugilism", 2), use("Longsword"), use("Pugilism", 2)]);
          assert.equal(pick.count, 2);
          assert.equal(pick.aiFavor, 2);
          assert.deepEqual(pick.attacks, [{ name: "Pugilism", damageEffect: false }]);
        });

        it("a wimpy attack used less than another gives nothing", function () {
          const pick = mostUsedAttack([use("Longsword"), use("Dagger", 1), use("Longsword")]);
          assert.equal(pick.aiFavor, 0);
          assert.deepEqual(pick.attacks, [{ name: "Longsword", damageEffect: false }]);
        });

        it("a tie goes to the one with the most AI Favor", function () {
          const pick = mostUsedAttack([
            use("Dagger", 1),
            use("Slingshot", 2),
            use("Longsword"),
            use("Dagger", 1),
            use("Slingshot", 2),
            use("Longsword"),
          ]);
          assert.equal(pick.aiFavor, 2);
          assert.deepEqual(pick.attacks, [{ name: "Slingshot", damageEffect: false }]);
        });

        it("a tie where none gives AI Favor lists them all", function () {
          const pick = mostUsedAttack([use("Longsword"), use("Axe")]);
          assert.equal(pick.aiFavor, 0);
          assert.sameMembers(
            pick.attacks.map((a) => a.name),
            ["Longsword", "Axe"],
          );
        });

        it("hand-to-hand with a Damage Effect is its own entry, worth nothing (p.179)", function () {
          const punch = (damageEffect) => use("Pugilism", 2, { handToHand: true, damageEffect });
          const pick = mostUsedAttack([
            punch(true),
            punch(true),
            punch(true),
            punch(false),
            punch(false),
          ]);
          assert.equal(pick.count, 3);
          assert.equal(pick.aiFavor, 0);
          assert.deepEqual(pick.attacks, [{ name: "Pugilism", damageEffect: true }]);
        });

        it("without the Damage Effect most of the time, hand-to-hand gives its AI Favor", function () {
          const punch = (damageEffect) => use("Pugilism", 2, { handToHand: true, damageEffect });
          const pick = mostUsedAttack([punch(false), punch(false), punch(true)]);
          assert.equal(pick.aiFavor, 2);
        });

        it("a Damage Effect on an attack that isn't hand-to-hand still gives AI Favor", function () {
          const pick = mostUsedAttack([use("Dagger", 1, { damageEffect: true })]);
          assert.equal(pick.aiFavor, 1);
          assert.isFalse(pick.attacks[0].damageEffect);
        });

        it("the same attack counts together whatever its case", function () {
          assert.equal(mostUsedAttack([use("Dagger", 1), use("dagger", 1)]).count, 2);
        });

        it("a fight must reach round 3", function () {
          assert.equal(MIN_FAVOR_ROUNDS, 3);
        });
      });

      describe("Mob Kills and Important Kills (pure)", function () {
        it("a new Mob gets a line at 1", function () {
          assert.deepEqual(addMobKill([], "Goblin"), [{ name: "Goblin", count: 1 }]);
        });

        it("a Mob already there counts one more, whatever its case, and the list isn't changed in place", function () {
          const list = [
            { name: "Goblin", count: 2 },
            { name: "Rat", count: 1 },
          ];
          assert.deepEqual(addMobKill(list, "goblin"), [
            { name: "Goblin", count: 3 },
            { name: "Rat", count: 1 },
          ]);
          assert.equal(list[0].count, 2);
        });

        it("a Boss is the only line in an empty box, or a line of its own after what's there", function () {
          assert.equal(appendImportantKill("", "Grull"), "<p>Grull</p>");
          assert.equal(appendImportantKill("<p></p>", "Grull"), "<p>Grull</p>");
          assert.equal(
            appendImportantKill("<p>The Hoarder</p>", "Grull"),
            "<p>The Hoarder</p><p>Grull</p>",
          );
          assert.equal(appendImportantKill("", "<Lord>"), "<p>&lt;Lord&gt;</p>");
        });
      });

      describe("AI Favor in its field", function () {
        it("is read from a Skill's or Spell's text", function () {
          assert.equal(aiFavorFromText("<p><strong>AI Favor:</strong> 2.</p>"), 2);
          assert.equal(aiFavorFromText("AI Favor: 1 (only if no Damage Effect is used)"), 1);
          assert.equal(aiFavorFromText("Each time you roll a Critical Fail, gain 1 AI Favor."), 0);
        });

        it("the migration fills a Spell's or Skill's 0 from its text, and nothing else", function () {
          const text = "<p><strong>AI Favor:</strong> 2.</p>";
          const item = (type, aiFavor) => ({
            id: "x",
            type,
            system: { aiFavor, description: text },
          });
          assert.deepEqual(aiFavorUpdate(item("spell", 0)), { _id: "x", "system.aiFavor": 2 });
          assert.deepEqual(aiFavorUpdate(item("skill", 0)), { _id: "x", "system.aiFavor": 2 });
          assert.isNull(aiFavorUpdate(item("spell", 1)), "one already set is kept");
          assert.isNull(aiFavorUpdate(item("item", 0)), "not gear");
          assert.isNull(
            aiFavorUpdate({ id: "x", type: "spell", system: { aiFavor: 0, description: "" } }),
          );
        });

        it("a Spell has the field, and the compendium's Magic Missile is 1", async function () {
          const pack = game.packs.get("carl-rpg.skills-and-spells");
          const index = await pack.getIndex({ fields: ["system.aiFavor"] });
          const missile = index.find((e) => e.name === "Magic Missile");
          assert.exists(missile);
          assert.equal(foundry.utils.getProperty(missile, "system.aiFavor"), 1);
        });
      });

      describe("Stamping the fight's Attack cards", function () {
        let pc;
        let mob;
        let combat;
        let before;
        beforeEach(async function () {
          before = new Set(game.messages.keys());
          pc = await createTestCharacter("stamp-pc");
          mob = await createTestMob("stamp-mob");
          combat = null;
        });
        afterEach(async function () {
          if (combat) await deleteTestCombat(combat);
          await settle(100);
          const ids = game.messages.filter((m) => !before.has(m.id)).map((m) => m.id);
          if (ids.length) await ChatMessage.deleteDocuments(ids);
          await deleteTestActor(pc);
          await deleteTestActor(mob);
        });

        const punch = () =>
          createTestItem(pc, "skill", "Pugilism", {
            name: "Pugilism",
            system: {
              category: "attack",
              rank: 2,
              noWeapon: true,
              isHandToHand: true,
              aiFavor: 2,
              baseDamage: { dice: "1d2" },
            },
          });

        it("an Attack in a fight carries its attack, AI Favor and fight", async function () {
          const skill = await punch();
          combat = await combatOf(mob, pc);
          await combat.startCombat();
          const card = await CarlDice.rollAttack(pc, skill, { skipDialog: true });
          assert.exists(card, "the Attack was made");
          const stamp = card.getFlag("carl-rpg", "attackUse");
          assert.deepInclude(stamp, {
            combatId: combat.id,
            actorUuid: pc.uuid,
            name: "Pugilism",
            aiFavor: 2,
            handToHand: true,
            damageEffect: false,
          });
          assert.lengthOf(attackUsesIn(combat.id).get(pc.uuid), 1);
        });

        it("an Attack out of a fight carries none, so no later fight counts it", async function () {
          const skill = await punch();
          const card = await CarlDice.rollAttack(pc, skill, { skipDialog: true });
          assert.exists(card);
          assert.notExists(card.getFlag("carl-rpg", "attackUse"));
          combat = await combatOf(mob, pc);
          await combat.startCombat();
          assert.isFalse(attackUsesIn(combat.id).has(pc.uuid));
        });

        it("a Spell cast in a fight is stamped as that Spell (Magic Missile, 1)", async function () {
          const pack = game.packs.get("carl-rpg.skills-and-spells");
          const entry = pack?.index.find((e) => e.name === "Magic Missile");
          if (!entry) return this.skip();
          const source = (await pack.getDocument(entry._id)).toObject();
          const [spell] = await pc.createEmbeddedDocuments("Item", [
            { ...source, system: { ...source.system, rank: 1 } },
          ]);
          await pc.update({ "system.stats.int.value": 20 });
          await pc.update({ "system.mana.value": pc.system.mana.max });
          combat = await combatOf(mob, pc);
          await combat.startCombat();
          const card = await CarlDice.rollAttack(pc, spell, { skipDialog: true });
          assert.exists(card, "the Spell was cast");
          assert.deepInclude(card.getFlag("carl-rpg", "attackUse"), {
            name: "Magic Missile",
            aiFavor: 1,
            handToHand: false,
            damageEffect: false,
          });
        });

        it("a hand-to-hand Attack rolled with a Damage Effect is stamped with it", async function () {
          const skill = await punch();
          const de = await createTestItem(pc, "damageEffect", "Haymaker QA", {
            name: "Haymaker QA",
            system: { rank: 1, parentSkills: [skill.name] },
          });
          combat = await combatOf(mob, pc);
          await combat.startCombat();
          const card = await CarlDice.rollAttack(pc, skill, {
            skipDialog: true,
            damageEffectItem: de,
          });
          assert.exists(card);
          assert.deepInclude(card.getFlag("carl-rpg", "attackUse"), {
            name: "Pugilism",
            handToHand: true,
            damageEffect: true,
          });
        });

        it("a Damage Effect is noted; a Mob's or a Pet's Attack is never stamped", async function () {
          const skill = await punch();
          const pet = await createTestPet("stamp-pet");
          try {
            combat = await combatOf(mob, pc, pet);
            await combat.startCombat();
            assert.isTrue(attackUseStamp(pc, skill, { damageEffect: true }).damageEffect);
            assert.isNull(attackUseStamp(mob, skill));
            assert.isNull(attackUseStamp(pet, skill));
          } finally {
            await deleteTestActor(pet);
          }
        });
      });

      describe("Awarding AI Favor at the end of combat", function () {
        let pc;
        let other;
        let mob;
        let combat;
        let before;
        beforeEach(async function () {
          before = new Set(game.messages.keys());
          pc = await createTestCharacter("favor-pc", { system: { details: { aiFavor: 1 } } });
          other = await createTestCharacter("favor-other");
          mob = await createTestMob("favor-mob");
          combat = await combatOf(mob, pc, other);
          await combat.startCombat();
        });
        afterEach(async function () {
          if (combat) await deleteTestCombat(combat);
          await settle(100);
          const ids = game.messages.filter((m) => !before.has(m.id)).map((m) => m.id);
          if (ids.length) await ChatMessage.deleteDocuments(ids);
          for (const actor of [pc, other, mob]) await deleteTestActor(actor);
        });

        /** An Attack card stamped as CarlDice._attack stamps it. */
        const card = (actor, stamp, combatId = combat.id) =>
          ChatMessage.create({
            content: '<div class="carl-chat-card"></div>',
            speaker: { actor: actor.id },
            flags: {
              "carl-rpg": { attackUse: { combatId, actorUuid: actor.uuid, ...stamp } },
            },
          });
        const favorOf = (actor) => game.actors.get(actor.id).system.details.aiFavor;
        const theCard = () =>
          game.messages.find((m) => m.getFlag("carl-rpg", "mostUsedAttacks") === combat.id);

        it("at round 3, the most-used wimpy attack's AI Favor is gained, and the card lists every crawler", async function () {
          await combat.update({ round: 3 });
          await card(pc, use("Slingshot", 2));
          await card(pc, use("Slingshot", 2));
          await card(pc, use("Longsword"));
          const message = await awardMostUsedAttacks(combat);
          assert.equal(favorOf(pc), 3, "1 + 2");
          assert.equal(favorOf(other), 0, "no attacks, nothing");
          const rows = message.getFlag("carl-rpg", "mostUsed");
          const mine = rows.find((r) => r.actorUuid === pc.uuid);
          assert.deepInclude(mine, { attacks: ["Slingshot"], count: 2, gained: 2 });
          const theirs = rows.find((r) => r.actorUuid === other.uuid);
          assert.deepInclude(theirs, { attacks: [], count: 0, gained: 0 });
          assert.lengthOf(rows, 2, "the Mob isn't listed");
          assert.include(message.content, "carl-most-used");
        });

        it("before round 3 nothing is gained, and the card says why", async function () {
          await combat.update({ round: 2 });
          await card(pc, use("Slingshot", 2));
          const message = await awardMostUsedAttacks(combat);
          assert.equal(favorOf(pc), 1);
          assert.include(
            message.content,
            game.i18n.format("CARLRPG.MostUsed.TooShort", { rounds: MIN_FAVOR_ROUNDS }),
          );
        });

        it("another fight's attacks aren't counted", async function () {
          await combat.update({ round: 3 });
          await card(pc, use("Slingshot", 2), "someOtherCombat");
          await awardMostUsedAttacks(combat);
          assert.equal(favorOf(pc), 1);
        });

        it("hand-to-hand with a Damage Effect most of the time: no AI Favor, named on the card", async function () {
          await combat.update({ round: 3 });
          const punch = (damageEffect) => use("Pugilism", 2, { handToHand: true, damageEffect });
          await card(pc, punch(true));
          await card(pc, punch(true));
          await card(pc, punch(false));
          const message = await awardMostUsedAttacks(combat);
          assert.equal(favorOf(pc), 1);
          assert.include(
            message.content,
            game.i18n.format("CARLRPG.MostUsed.WithDamageEffect", { name: "Pugilism" }),
          );
        });

        it("ending the combat (twice) awards once", async function () {
          await combat.update({ round: 4 });
          await card(pc, use("Dagger", 1));
          await processCombatEnd(combat);
          assert.equal(favorOf(pc), 2);
          // The real deletion runs it again (documents/combat.mjs _onDelete).
          await deleteTestCombat(combat);
          const id = combat.id;
          combat = null;
          await settle(300);
          assert.equal(favorOf(pc), 2);
          assert.lengthOf(
            game.messages.filter((m) => m.getFlag("carl-rpg", "mostUsedAttacks") === id),
            1,
          );
        });

        it("a deleted card (an undone Attack) isn't counted", async function () {
          await combat.update({ round: 3 });
          const undone = await card(pc, use("Slingshot", 2));
          await card(pc, use("Longsword"));
          await undone.delete();
          await awardMostUsedAttacks(combat);
          assert.equal(favorOf(pc), 1, "Longsword was the most used");
          assert.exists(theCard());
        });

        it("no crawler attacked: no card", async function () {
          await combat.update({ round: 3 });
          assert.isNull(await awardMostUsedAttacks(combat));
          assert.notExists(theCard());
        });
      });

      describe("Killing blows", function () {
        let pc;
        let mob;
        beforeEach(async function () {
          pc = await createTestCharacter("killer");
          mob = await dyingMob("victim");
        });
        afterEach(async function () {
          await deleteTestActor(pc);
          await deleteTestActor(mob);
        });

        const killsOf = (actor) => game.actors.get(actor.id).system.mobKills;
        const hit = (target, by) => applyDamageWithResult(target, { "": 100 }, false, { by });

        it("a crawler's hit that takes a Mob to 0 HB adds it to Mob Kills", async function () {
          await hit(mob, pc.uuid);
          assert.equal(mob.system.hb.value, 0);
          assert.deepEqual(killsOf(pc), [{ name: mob.name, count: 1 }]);
        });

        it("another Mob of the same name counts on the same line", async function () {
          const twin = await dyingMob("twin");
          try {
            await twin.update({ name: mob.name });
            await hit(mob, pc.uuid);
            await hit(twin, pc.uuid);
            assert.deepEqual(killsOf(pc), [{ name: mob.name, count: 2 }]);
          } finally {
            await deleteTestActor(twin);
          }
        });

        it("hitting a Mob already dead adds nothing", async function () {
          await hit(mob, pc.uuid);
          await hit(mob, pc.uuid);
          assert.equal(killsOf(pc)[0].count, 1);
        });

        it("a hit that leaves the Mob standing adds nothing", async function () {
          await mob.update({ "system.hb.value": 3 });
          // One slot's worth through its DR (a Mob's base DR is 1).
          const oneSlot = mob.system.hb.slotValue + 1;
          await applyDamageWithResult(mob, { "": oneSlot }, false, { by: pc.uuid });
          assert.equal(mob.system.hb.value, 2, "one slot lost");
          assert.lengthOf(killsOf(pc), 0);
        });

        it("a Boss goes in Important Kills on a line of its own, with no Mob Kills line", async function () {
          const boss = await dyingMob("boss", { mobTier: Object.keys(CONFIG.CARLRPG.mobTiers)[0] });
          try {
            await pc.update({ "system.importantKills": "<p>The Hoarder</p>" });
            await hit(boss, pc.uuid);
            assert.equal(
              game.actors.get(pc.id).system.importantKills,
              `<p>The Hoarder</p><p>${foundry.utils.escapeHTML(boss.name)}</p>`,
            );
            assert.lengthOf(killsOf(pc), 0);
          } finally {
            await deleteTestActor(boss);
          }
        });

        it("a Pet's, a Mob's or nobody's kill is no one's", async function () {
          const pet = await createTestPet("pet-killer");
          const other = await dyingMob("other");
          const third = await dyingMob("third");
          try {
            await hit(mob, pet.uuid);
            await hit(other, mob.uuid);
            await hit(third, null);
            assert.equal(mob.system.hb.value, 0);
            assert.lengthOf(killsOf(pc), 0);
            assert.isFalse(await creditKillingBlow(pet.uuid, other, 1));
          } finally {
            await deleteTestActor(pet);
            await deleteTestActor(other);
            await deleteTestActor(third);
          }
        });

        it("two applies racing on one Mob credit its death once", async function () {
          // Both read HB 1 before either writes 0 (Apply All on one card,
          // Apply on another): the second credit is refused.
          await mob.update({ "system.hb.value": 0 });
          const [first, second] = await Promise.all([
            creditKillingBlow(pc.uuid, mob, 1),
            creditKillingBlow(pc.uuid, mob, 1),
          ]);
          assert.sameMembers([first, second], [true, false]);
          assert.equal(killsOf(pc)[0].count, 1);
        });

        it("a Mob healed and killed again is a new kill", async function () {
          await hit(mob, pc.uuid);
          await mob.update({ "system.hb.value": 1 });
          await hit(mob, pc.uuid);
          assert.equal(killsOf(pc)[0].count, 2);
        });

        it("a crawler is never a Mob kill", async function () {
          const crawler = await createTestCharacter("victim-crawler", {
            system: { hb: { value: 1 } },
          });
          try {
            await hit(crawler, pc.uuid);
            assert.lengthOf(killsOf(pc), 0);
          } finally {
            await deleteTestActor(crawler);
          }
        });

        it("a kill is recorded by the Mob's actor name", function () {
          assert.equal(mobKillName(mob), mob.name);
        });
      });

      describe("Debuffs keep who put them on, and their kills are theirs", function () {
        let pc;
        let ally;
        let mob;
        beforeEach(async function () {
          pc = await createTestCharacter("bleeder");
          ally = await createTestCharacter("ally");
          mob = await dyingMob("bleeding");
        });
        afterEach(async function () {
          for (const actor of [pc, ally, mob]) await deleteTestActor(actor);
        });

        const killsOf = (actor) => game.actors.get(actor.id).system.mobKills;

        it("an entry keeps the applier only when one is given", function () {
          assert.equal(
            buildConditionEntry("bloodTrail", { sourceUuid: pc.uuid }).sourceUuid,
            pc.uuid,
          );
          assert.notProperty(buildConditionEntry("bloodTrail"), "sourceUuid");
        });

        it("an Attack's Debuff lands with its attacker as the applier", async function () {
          await landDebuffs(
            mob,
            [
              {
                debuffKey: "bloodTrail",
                stacks: 1,
                label: "",
                sourceLabel: "Dagger",
                trigger: "onHit",
              },
            ],
            { hit: true, amazing: false, evade: null },
            { "": 1 },
            { by: pc.uuid },
          );
          const entry = mob.system.conditions.find((c) => c.key === "bloodTrail");
          assert.exists(entry, "Blood Trail landed");
          assert.equal(entry.sourceUuid, pc.uuid);
        });

        it("a Debuff that applies another passes the applier on (Sepsis: Staggered)", async function () {
          await addConditionToActor(mob, "sepsis", { sourceUuid: pc.uuid });
          for (const key of [
            "sepsis",
            ...(CONFIG.CARLRPG.debuffs.sepsis.mechanics.alsoApplies ?? []),
          ])
            assert.equal(mob.system.conditions.find((c) => c.key === key)?.sourceUuid, pc.uuid);
        });

        it("Blood Trail finishing a Mob at the end of the round is the applier's kill", async function () {
          await addConditionToActor(mob, "bloodTrail", { sourceUuid: pc.uuid });
          await withSetting("currentFloor", 5, () =>
            withPinnedDice(PIN_D20_MID, () => processActorRoundEnd(mob)),
          );
          assert.equal(mob.system.hb.value, 0);
          assert.deepEqual(killsOf(pc), [{ name: mob.name, count: 1 }]);
        });

        it("two crawlers' Blood Trails: the latest applier gets the kill, though the first tick killed it", async function () {
          await addConditionToActor(mob, "bloodTrail", { sourceUuid: pc.uuid });
          await addConditionToActor(mob, "bloodTrail", { sourceUuid: ally.uuid });
          await addConditionToActor(mob, "bloodTrail");
          const trails = mob.system.conditions.filter((c) => c.key === "bloodTrail");
          assert.lengthOf(trails, 3, "each application its own entry");
          await withSetting("currentFloor", 5, () =>
            withPinnedDice(PIN_D20_MID, () => processActorRoundEnd(mob)),
          );
          assert.lengthOf(killsOf(ally), 1, "the latest with an applier");
          assert.lengthOf(killsOf(pc), 0);
        });

        it("a non-stackable Debuff put on again is the latest applier's", async function () {
          await addConditionToActor(mob, "burned", { sourceUuid: pc.uuid });
          await addConditionToActor(mob, "burned", { sourceUuid: ally.uuid });
          const burned = mob.system.conditions.filter((c) => c.key === "burned");
          assert.lengthOf(burned, 1);
          assert.equal(burned[0].sourceUuid, ally.uuid);
        });

        it("a Pet's Debuff records no applier, so an earlier crawler's still kills", async function () {
          const pet = await createTestPet("bleeder-pet");
          try {
            const trail = [
              {
                debuffKey: "bloodTrail",
                stacks: 1,
                label: "",
                sourceLabel: "Bite",
                trigger: "onHit",
              },
            ];
            const row = { hit: true, amazing: false, evade: null };
            await landDebuffs(mob, trail, row, { "": 1 }, { by: pc.uuid });
            await landDebuffs(mob, trail, row, { "": 1 }, { by: pet.uuid });
            const trails = mob.system.conditions.filter((c) => c.key === "bloodTrail");
            assert.deepEqual(
              trails.map((c) => c.sourceUuid ?? ""),
              [pc.uuid, ""],
            );
            await withSetting("currentFloor", 5, () =>
              withPinnedDice(PIN_D20_MID, () => processActorRoundEnd(mob)),
            );
            assert.lengthOf(killsOf(pc), 1);
          } finally {
            await deleteTestActor(pet);
          }
        });

        it("an applier given as a linked token is kept as its Actor", async function () {
          assert.equal(debuffApplier(pc.uuid), pc.uuid);
          assert.equal(debuffApplier(""), "");
          assert.equal(debuffApplier(mob.uuid), "", "a Mob is no applier");
          const scene = game.scenes.viewed;
          if (!scene) return this.skip();
          const [token] = await scene.createEmbeddedDocuments("Token", [
            { ...(await pc.getTokenDocument({ actorLink: true })).toObject(), x: 0, y: 0 },
          ]);
          try {
            assert.equal(debuffApplier(token.uuid), pc.uuid, "the Actor, not the token");
          } finally {
            await token.delete();
          }
        });

        it("a non-stackable Debuff put on again by hand keeps its applier", async function () {
          await addConditionToActor(mob, "burned", { sourceUuid: pc.uuid });
          await addConditionToActor(mob, "burned");
          assert.equal(mob.system.conditions.find((c) => c.key === "burned").sourceUuid, pc.uuid);
        });

        it("a Debuff added by hand is no one's kill", async function () {
          await addConditionToActor(mob, "bloodTrail");
          await withSetting("currentFloor", 5, () =>
            withPinnedDice(PIN_D20_MID, () => processActorRoundEnd(mob)),
          );
          assert.equal(mob.system.hb.value, 0);
          assert.lengthOf(killsOf(pc), 0);
        });
      });

      describe("The Details tab's Mob Kills", function () {
        it("sits at the end of the tab; the GM gets inputs that save", async function () {
          const crawler = await createTestCharacter("mob kills sheet", {
            system: { mobKills: [{ name: "Goblin", count: 2 }] },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            const box = crawler.sheet.element.querySelector(".carl-mob-kills-box");
            assert.exists(box, "the Mob Kills section");
            assert.equal(box.parentElement.lastElementChild, box, "at the end");
            assert.exists(
              box.previousElementSibling?.querySelector(
                'prose-mirror[name="system.importantKills"]',
              ),
              "Important Kills just above it",
            );
            assert.isTrue(
              box.parentElement.firstElementChild.matches(".carl-kills-box"),
              "the skulls and stars stay at the top",
            );
            const name = box.querySelector('input[name="system.mobKills.0.name"]');
            const count = box.querySelector('input[name="system.mobKills.0.count"]');
            assert.exists(name);
            assert.exists(count);
            assert.exists(box.querySelector('[data-action="addArrayItem"]'));
            count.value = "5";
            await crawler.sheet.submit();
            assert.deepEqual(game.actors.get(crawler.id).system.mobKills, [
              { name: "Goblin", count: 5 },
            ]);
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });
      });

      describe("Sorting Mob Kills (0.9.1)", function () {
        const stored = [
          { name: "goblin", count: 2 },
          { name: "Rat 10", count: 5 },
          { name: "Bugbear", count: 5 },
          { name: "", count: 1 },
          { name: "Rat 2", count: 1 },
        ];
        const order = (sort) => sortedMobKills(stored, sort).map((k) => k.index);

        it("added: as stored, a line with no name included", function () {
          assert.deepEqual(order("added"), [0, 1, 2, 3, 4]);
        });

        it("name: alphabetical, case ignored, numbers in order, each row keeping its stored index", function () {
          assert.deepEqual(order("name"), [2, 0, 4, 1, 3]);
          assert.deepEqual(sortedMobKills(stored, "name")[0], {
            name: "Bugbear",
            count: 5,
            index: 2,
          });
        });

        it("name: spaces the GM typed around a name don't move it", function () {
          const typed = [{ name: "Bugbear" }, { name: " Rat" }, { name: "Aardvark " }];
          assert.deepEqual(
            sortedMobKills(typed, "name").map((k) => k.index),
            [2, 0, 1],
          );
        });

        it("kills: most first, then by name", function () {
          assert.deepEqual(order("count"), [2, 1, 0, 4, 3]);
        });

        it("sorted, a line with no name goes to the bottom; anything else is as added", function () {
          for (const sort of ["name", "count"]) assert.equal(order(sort).at(-1), 3);
          assert.deepEqual(order("bogus"), order("added"));
          assert.deepEqual(sortedMobKills(undefined, "name"), []);
        });

        /** The sheet's Mob Kills rows, top to bottom, by name. */
        const shownNames = (sheet) =>
          [...sheet.element.querySelectorAll(".carl-mob-kill .carl-mob-kill-name")].map(
            (el) => el.value ?? el.textContent,
          );
        const clickSort = async (sheet, sort) => {
          sheet.element.querySelector(`.carl-mob-kill-sort[data-sort="${sort}"]`).click();
          await waitFor(
            () =>
              sheet.element
                .querySelector(`.carl-mob-kill-sort[data-sort="${sort}"]`)
                ?.getAttribute("aria-pressed") === "true",
            { message: `the ${sort} button never lit` },
          );
        };

        it("one line has no sort buttons; more have three, Added lit", async function () {
          const crawler = await createTestCharacter("mob kill sorts", {
            system: { mobKills: [{ name: "Goblin", count: 2 }] },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            assert.notExists(crawler.sheet.element.querySelector(".carl-mob-kill-sorts"));
            await crawler.update({
              "system.mobKills": addMobKill(crawler.system.toObject().mobKills, "Rat"),
            });
            await waitFor(() => !!crawler.sheet.element.querySelector(".carl-mob-kill-sorts"));
            const buttons = [...crawler.sheet.element.querySelectorAll(".carl-mob-kill-sort")];
            assert.deepEqual(
              buttons.map((b) => b.dataset.sort),
              ["added", "name", "count"],
            );
            assert.deepEqual(
              buttons.map((b) => b.getAttribute("aria-pressed")),
              ["true", "false", "false"],
            );
            const box = crawler.sheet.element.querySelector(".carl-mob-kills-box");
            assert.ok(
              box
                .querySelector(".carl-mob-kill-sorts")
                .compareDocumentPosition(box.querySelector(".carl-mob-kills")) &
                Node.DOCUMENT_POSITION_FOLLOWING,
              "above the list",
            );
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });

        it("the list reads down the left column, then the right", async function () {
          const crawler = await createTestCharacter("mob kill columns", {
            system: {
              mobKills: ["Rat", "Goblin", "Bugbear", "Apeman"].map((name) => ({ name, count: 1 })),
            },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            await clickSort(crawler.sheet, "name");
            const rows = [...crawler.sheet.element.querySelectorAll(".carl-mob-kill")];
            const left = (row) => Math.round(row.getBoundingClientRect().left);
            assert.deepEqual(shownNames(crawler.sheet), ["Apeman", "Bugbear", "Goblin", "Rat"]);
            assert.equal(left(rows[0]), left(rows[1]), "Apeman and Bugbear on the left");
            assert.equal(left(rows[2]), left(rows[3]), "Goblin and Rat on the right");
            assert.isAbove(left(rows[2]), left(rows[0]));
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });

        it("sorted by name, the GM's edit and delete change the right Mob", async function () {
          const crawler = await createTestCharacter("mob kill sorted edits", {
            system: {
              mobKills: [
                { name: "Rat", count: 1 },
                { name: "Goblin", count: 2 },
                { name: "Bugbear", count: 3 },
              ],
            },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            await clickSort(crawler.sheet, "name");
            assert.deepEqual(shownNames(crawler.sheet), ["Bugbear", "Goblin", "Rat"]);
            const rows = crawler.sheet.element.querySelectorAll(".carl-mob-kill");
            // The top row is Bugbear, stored last.
            const count = rows[0].querySelector('input[name$=".count"]');
            assert.equal(count.name, "system.mobKills.2.count");
            count.value = "7";
            await crawler.sheet.submit();
            assert.deepEqual(game.actors.get(crawler.id).system.mobKills, [
              { name: "Rat", count: 1 },
              { name: "Goblin", count: 2 },
              { name: "Bugbear", count: 7 },
            ]);
            await waitFor(() => shownNames(crawler.sheet).length === 3);
            // Delete the middle row, Goblin (stored 2nd).
            crawler.sheet.element
              .querySelectorAll(".carl-mob-kill")[1]
              .querySelector('[data-action="deleteArrayItem"]')
              .click();
            await waitFor(() => crawler.system.mobKills.length === 2, {
              message: "the delete never landed",
            });
            assert.deepEqual(
              crawler.system.mobKills.map((k) => k.name),
              ["Rat", "Bugbear"],
            );
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });

        it("a kill recorded while sorted is stored last, and Added shows it last", async function () {
          const crawler = await createTestCharacter("mob kill sorted kill", {
            system: {
              mobKills: [
                { name: "Rat", count: 1 },
                { name: "Goblin", count: 4 },
              ],
            },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            await clickSort(crawler.sheet, "count");
            assert.deepEqual(shownNames(crawler.sheet), ["Goblin", "Rat"]);
            await crawler.update({
              "system.mobKills": addMobKill(crawler.system.toObject().mobKills, "Apeman"),
            });
            await waitFor(() => shownNames(crawler.sheet).length === 3);
            assert.deepEqual(shownNames(crawler.sheet), ["Goblin", "Apeman", "Rat"]);
            assert.deepEqual(
              crawler.system.mobKills.map((k) => k.name),
              ["Rat", "Goblin", "Apeman"],
              "stored in the order added",
            );
            await clickSort(crawler.sheet, "added");
            assert.deepEqual(shownNames(crawler.sheet), ["Rat", "Goblin", "Apeman"]);
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });

        it("on a sheet the user can only look at, sorting still works", async function () {
          const crawler = await createTestCharacter("mob kill read-only", {
            system: {
              mobKills: [
                { name: "Rat", count: 1 },
                { name: "Goblin", count: 4 },
              ],
            },
          });
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            // As Foundry leaves a sheet the user can't edit: the form's
            // controls off, this box's fieldset with them (a GM can always edit).
            crawler.sheet._toggleDisabled(true);
            assert.isTrue(
              crawler.sheet.element.querySelector(".carl-mob-kills-box").disabled,
              "the box is switched off",
            );
            await clickSort(crawler.sheet, "name");
            assert.deepEqual(shownNames(crawler.sheet), ["Goblin", "Rat"]);
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });
      });
    },
    { displayName: "CarlRPG: Most-used attack AI Favor and Mob Kills" },
  );
}
