/**
 * Light from held gear and toggled Spells (Vision & Light, p.69;
 * helpers/held-light.mjs; ruled 2026-11-27): a held Torch lights its
 * holder's token, putting it away gives the token back its own light, and
 * the largest of several wins.
 */
import {
  PRIOR_LIGHT_FLAG,
  heldLight,
  largestLight,
  tokenLightFor,
} from "../../helpers/held-light.mjs";
import { assignItemToSlot, unwearItem } from "../../helpers/equip-slots.mjs";
import { heldLightUpdate } from "../../helpers/migration.mjs";
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  useQuenchTimeout,
  waitFor,
} from "../helpers.mjs";

const MAIN_HAND = { slotType: "gear", slotKey: "mainHand" };
const OFF_HAND = { slotType: "gear", slotKey: "offHand" };

/** A crawler with a linked token whose own light is bright 5 / dim 10. */
async function crawlerOnScene(label) {
  const actor = await createTestCharacter(label);
  const scene = await Scene.create({ name: `Quench light ${foundry.utils.randomID()}` });
  const [token] = await scene.createEmbeddedDocuments("Token", [
    { actorId: actor.id, actorLink: true, light: { bright: 5, dim: 10 } },
  ]);
  return { actor, scene, token };
}

/** A light-giving gear item held in a hand. */
function lightItem(actor, label, light) {
  return createTestItem(actor, "item", label, { system: { slots: ["held"], light } });
}

const lightOf = (token) => ({ bright: token.light.bright, dim: token.light.dim });
const lightIs = (token, bright, dim) => token.light.bright === bright && token.light.dim === dim;

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.gear-light",
    (context) => {
      const { describe, it, assert } = context;

      describe("The largest held light (pure)", function () {
        it("picks the widest lit circle, then the most bright light", function () {
          assert.isNull(largestLight([]));
          assert.isNull(largestLight([{ bright: 0, dim: 0 }, null]));
          assert.deepEqual(
            largestLight([
              { bright: 20, dim: 20 },
              { bright: 30, dim: 30 },
              { bright: 10, dim: 0 },
            ]),
            { bright: 30, dim: 30 },
          );
          assert.deepEqual(
            largestLight([
              { bright: 10, dim: 30 },
              { bright: 20, dim: 20 },
            ]),
            { bright: 20, dim: 20 },
            "same circle: the brighter one",
          );
        });

        it("a token's dim radius counts from its center: a Torch's 20/20 is 20 and 40", function () {
          assert.deepEqual(tokenLightFor({ bright: 20, dim: 20 }), { bright: 20, dim: 40 });
        });
      });

      describe("A held light on the holder's token", function () {
        useQuenchTimeout(this, 30000);

        it("holding a Torch lights the token 20/40; putting it away restores its own light", async function () {
          const { actor, scene, token } = await crawlerOnScene("torch bearer");
          try {
            const torch = await lightItem(actor, "Brand", { bright: 20, dim: 20 });
            assert.isNull(heldLight(actor), "carried, not held: no light");
            await assignItemToSlot(actor, MAIN_HAND, torch);
            await waitFor(() => lightIs(token, 20, 40), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 20/40`,
            });
            assert.deepEqual(token.getFlag("carl-rpg", PRIOR_LIGHT_FLAG), {
              bright: 5,
              dim: 10,
            });

            await unwearItem(actor, torch);
            await waitFor(() => lightIs(token, 5, 10), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 5/10 back`,
            });
            await waitFor(() => !token.getFlag("carl-rpg", PRIOR_LIGHT_FLAG), {
              message: "the kept light is cleared",
            });
          } finally {
            await scene.delete();
            await deleteTestActor(actor);
          }
        });

        it("an unlinked token lights up when its world actor's hand takes a Torch", async function () {
          const actor = await createTestCharacter("unlinked bearer");
          const scene = await Scene.create({ name: `Quench light ${foundry.utils.randomID()}` });
          try {
            const [token] = await scene.createEmbeddedDocuments("Token", [
              { actorId: actor.id, actorLink: false, light: { bright: 0, dim: 0 } },
            ]);
            const torch = await lightItem(actor, "Shared Brand", { bright: 20, dim: 20 });
            await assignItemToSlot(actor, MAIN_HAND, torch);
            await waitFor(() => lightIs(token, 20, 40), {
              message: `unlinked token light ${JSON.stringify(lightOf(token))}, wanted 20/40`,
            });
          } finally {
            await scene.delete();
            await deleteTestActor(actor);
          }
        });

        it("every Spell's sheet has the on/off box and the Light field, so an old Torch can be fixed", async function () {
          const spell = await Item.create({ name: "Quench Old Torch", type: "spell" });
          try {
            assert.isFalse(spell.system.isToggled, "test setup: an old copy, not marked");
            await spell.sheet.render({ force: true });
            await waitFor(() => spell.sheet.rendered);
            const el = spell.sheet.element;
            assert.isNotNull(el.querySelector('input[name="system.isToggled"]'));
            assert.isNotNull(el.querySelector('input[name="system.light.bright"]'));
            assert.isNotNull(el.querySelector('input[name="system.light.dim"]'));
          } finally {
            await spell.sheet.close();
            await spell.delete();
          }
        });

        it("two held: the larger one; deleting it falls back to the other, then to none", async function () {
          const { actor, scene, token } = await crawlerOnScene("two lights");
          try {
            const torch = await lightItem(actor, "Brand", { bright: 20, dim: 20 });
            const lamp = await lightItem(actor, "Big Lamp", { bright: 30, dim: 30 });
            await assignItemToSlot(actor, MAIN_HAND, torch);
            await assignItemToSlot(actor, OFF_HAND, lamp);
            await waitFor(() => lightIs(token, 30, 60), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 30/60`,
            });
            await lamp.delete();
            await waitFor(() => lightIs(token, 20, 40), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 20/40`,
            });
            await torch.delete();
            await waitFor(() => lightIs(token, 5, 10), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 5/10 back`,
            });
          } finally {
            await scene.delete();
            await deleteTestActor(actor);
          }
        });

        it("a toggled light Spell lights the caster while it's on", async function () {
          const { actor, scene, token } = await crawlerOnScene("glow caster");
          try {
            const spell = await createTestItem(actor, "spell", "Glow", {
              system: { isToggled: true, rank: 1, light: { bright: 20, dim: 20 } },
            });
            await spell.update({ "system.active": true });
            await waitFor(() => lightIs(token, 20, 40), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 20/40`,
            });
            await spell.update({ "system.active": false });
            await waitFor(() => lightIs(token, 5, 10), {
              message: `token light ${JSON.stringify(lightOf(token))}, wanted 5/10 back`,
            });
          } finally {
            await scene.delete();
            await deleteTestActor(actor);
          }
        });
      });

      describe("Updating to 0.8.6", function () {
        it("copies of the Torch, Lantern and Torch Spell made before get their Light", function () {
          const SYS = "Compendium.carl-rpg";
          // The compendium's, as the migration reads them.
          const torch = {
            id: "torchGear00000000",
            type: "item",
            name: "Torch",
            system: { light: { bright: 20, dim: 20 } },
          };
          const spell = {
            id: "torchSpell0000000",
            type: "spell",
            name: "Torch",
            system: { light: { bright: 20, dim: 20 }, isToggled: true },
          };
          const sources = [torch, spell];
          const copy = (type, name, system, origin) => ({
            id: `copy${foundry.utils.randomID(12)}`,
            type,
            name,
            system: { light: { bright: 0, dim: 0 }, ...system },
            _stats: { compendiumSource: origin ?? null },
          });

          const held = copy("item", "Torch", {}, `${SYS}.gear.Item.${torch.id}`);
          assert.deepEqual(heldLightUpdate(held, sources), {
            _id: held.id,
            "system.light": { bright: 20, dim: 20 },
          });
          const cast = copy(
            "spell",
            "Torch",
            { isToggled: false },
            `${SYS}.skills-and-spells.Item.${spell.id}`,
          );
          assert.deepEqual(heldLightUpdate(cast, sources), {
            _id: cast.id,
            "system.light": { bright: 20, dim: 20 },
            "system.isToggled": true,
          });
          // Renamed, it's still the compendium's; with no source, by name.
          assert.exists(
            heldLightUpdate(copy("item", "Old Torch", {}, `${SYS}.gear.Item.${torch.id}`), sources),
          );
          assert.exists(heldLightUpdate(copy("item", "Torch", {}), sources), "by name");
          assert.isNull(
            heldLightUpdate(copy("item", "Torch", { light: { bright: 10, dim: 5 } }), sources),
            "a Light the GM set is kept",
          );
          assert.isNull(heldLightUpdate(copy("item", "Rope", {}), sources), "not a light source");
          assert.isNull(
            heldLightUpdate(
              copy("item", "Torch", {}, "Compendium.other-module.gear.Item.x"),
              sources,
            ),
            "another compendium's Torch is its own",
          );
          assert.isNull(
            heldLightUpdate(copy("skill", "Torch", {}), sources),
            "only gear and Spells",
          );
        });
      });
    },
    { displayName: "CarlRPG: Light from Held Gear" },
  );
}
