/**
 * Casting a Spell with no Check to roll (issue #30; module/dice/dice.mjs
 * rollPassiveSpell): its Mana is spent, its cooldown starts, and a card
 * states its Rank, description and the Upgrades it has reached. A Passive
 * Skill still can't be used.
 */
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  useQuenchTimeout,
} from "../helpers.mjs";

const cooldownOf = (item) => foundry.utils.getProperty(item, "flags.carl-rpg.cooldown") ?? null;

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.passive-spells",
    (context) => {
      const { describe, it, assert } = context;

      describe("Casting a Spell with no Check", function () {
        useQuenchTimeout(this, 30000);

        /** A crawler with full Mana (Int 6 gives some room). */
        async function caster(label) {
          const actor = await createTestCharacter(label, {
            system: { stats: { int: { value: 6 } } },
          });
          await actor.update({ "system.mana.value": actor.system.mana.max });
          return actor;
        }

        it("spends its Mana, starts its cooldown and posts its Rank, text and reached Upgrades", async function () {
          const actor = await caster("hopper");
          let message;
          try {
            const max = actor.system.mana.max;
            assert.isAtLeast(max, 3, "test setup: room to spend");
            const spell = await createTestItem(actor, "spell", "Skip Along", {
              system: {
                rank: 5,
                manaCost: 3,
                isPassive: true,
                cooldown: "5 hours",
                description: "<p>Quench hop text.</p>",
                upgrades: [
                  { rankThreshold: 5, description: "Quench hop farther." },
                  { rankThreshold: 10, description: "Quench hop anywhere." },
                ],
              },
            });
            message = await spell.roll();
            assert.exists(message, "it was cast");
            assert.equal(actor.system.mana.value, max - 3, "its Mana is spent");
            assert.equal(cooldownOf(spell)?.kind, "time", "its cooldown runs");
            assert.include(message.content, "Quench hop text.");
            assert.include(message.content, "Quench hop farther.", "the Rank 5 Upgrade");
            assert.notInclude(message.content, "Quench hop anywhere.", "not the Rank 10 one");
            assert.include(
              message.content,
              game.i18n.format("CARLRPG.Spell.CastAtRank", { rank: 5 }),
            );
          } finally {
            await message?.delete();
            await deleteTestActor(actor);
          }
        });

        it("an untrained (Rank 0) one is refused and spends nothing", async function () {
          const actor = await caster("untrained hopper");
          try {
            const before = actor.system.mana.value;
            const spell = await createTestItem(actor, "spell", "Unlearned Skip", {
              system: { manaCost: 3, isPassive: true },
            });
            await spell.update({ "system.rank": 0 }); // a new Spell arrives at Rank 1 (CarlRPGItem#_preCreate)
            assert.notExists(await spell.roll());
            assert.equal(actor.system.mana.value, before);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Passive Skill still has no use", async function () {
          const actor = await caster("passive skill");
          try {
            const skill = await createTestItem(actor, "skill", "Quiet Knack", {
              system: { rank: 3, isPassive: true },
            });
            assert.notExists(await skill.roll());
          } finally {
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: casting Spells with no Check" },
  );
}
