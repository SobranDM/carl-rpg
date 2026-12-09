/**
 * Identical gear stacks (#44, ruled 2026-12-07; helpers/stacking.mjs): an
 * opened Box, a Treasure Chest take and a drop on a sheet add to a matching
 * item instead of making a second entry.
 */
import { findStack, stackOrCreate, undoStackOrCreate } from "../../helpers/stacking.mjs";
import { takeLootItem } from "../../helpers/loot-box.mjs";
import { grantLoot } from "../../helpers/loot.mjs";
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  useQuenchTimeout,
  waitFor,
} from "../helpers.mjs";

/** Plain gear data, as a compendium or another sheet would give it. */
const torch = (name, system = {}) => ({
  name,
  type: "item",
  img: "icons/sundries/lights/torch-brown.webp",
  system: { quantity: 1, description: "<p>A torch.</p>", ...system },
});

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.stacking",
    (context) => {
      const { describe, it, assert } = context;

      describe("Matching (helpers/stacking.mjs)", function () {
        useQuenchTimeout(this, 30000);

        it("an identical item stacks: one entry, quantities added", async function () {
          const actor = await createTestCharacter("stack");
          const name = `Quench Torch ${foundry.utils.randomID()}`;
          try {
            await stackOrCreate(actor, torch(name, { quantity: 2 }));
            const second = await stackOrCreate(actor, torch(name, { quantity: 3 }));
            assert.isTrue(second.stacked);
            const all = actor.items.filter((i) => i.name === name);
            assert.lengthOf(all, 1);
            assert.equal(all[0].system.quantity, 5);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a different item of the same name doesn't (a magic one, an edited one)", async function () {
          const actor = await createTestCharacter("no stack");
          const name = `Quench Sword ${foundry.utils.randomID()}`;
          try {
            await stackOrCreate(actor, torch(name));
            const magic = await stackOrCreate(
              actor,
              torch(name, {
                changes: [{ targetType: "resource", target: "dr", mode: "add", value: "1" }],
              }),
            );
            assert.isFalse(magic.stacked);
            assert.lengthOf(
              actor.items.filter((i) => i.name === name),
              2,
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("never onto worn gear: a new loose entry instead", async function () {
          const actor = await createTestCharacter("worn");
          try {
            const worn = await createTestItem(actor, "item", "helmet", {
              system: { equipped: true, slots: ["head"] },
            });
            const data = worn.toObject();
            delete data._id;
            assert.isNull(findStack(actor, data));
            const result = await stackOrCreate(actor, data);
            assert.isFalse(result.stacked);
            assert.equal(actor.items.get(worn.id).system.quantity, 1);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("undoStackOrCreate takes back only what was added", async function () {
          const actor = await createTestCharacter("undo stack");
          const name = `Quench Rope ${foundry.utils.randomID()}`;
          try {
            const first = await stackOrCreate(actor, torch(name, { quantity: 2 }));
            const second = await stackOrCreate(actor, torch(name, { quantity: 4 }));
            await undoStackOrCreate(second);
            assert.equal(actor.items.get(first.item.id).system.quantity, 2);
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("Where items arrive", function () {
        useQuenchTimeout(this, 30000);

        it("an opened Box's loot stacks, two of the same in one Box too", async function () {
          const actor = await createTestCharacter("box stack");
          const name = `Quench Coupon ${foundry.utils.randomID()}`;
          const entry = { kind: "text", name, img: "icons/svg/item-bag.svg", quantity: 2 };
          try {
            await grantLoot({ tierKey: "bronze", gold: 0, entries: [entry, { ...entry }] }, actor);
            await grantLoot({ tierKey: "bronze", gold: 0, entries: [{ ...entry }] }, actor);
            const all = actor.items.filter((i) => i.name === name);
            assert.lengthOf(all, 1);
            assert.equal(all[0].system.quantity, 6);
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a box whose items can't all be given gives none of them: the box can be opened again", async function () {
          const actor = await createTestCharacter("loot rollback");
          try {
            const [kept] = await actor.createEmbeddedDocuments("Item", [
              torch("Quench kept torch", { quantity: 2 }),
            ]);
            assert.exists(findStack(actor, torch("Quench kept torch")), "a match, to stack on");
            // The second new item's create fails (a server error, say): Foundry
            // skips invalid data without throwing, so it's made to throw here.
            let creates = 0;
            actor.createEmbeddedDocuments = async function (...args) {
              if (++creates === 2) throw new Error("Quench: refused");
              return Actor.implementation.prototype.createEmbeddedDocuments.apply(this, args);
            };
            let failed = false;
            try {
              await grantLoot({ gold: 0, entries: [] }, actor, {
                itemData: [
                  torch("Quench kept torch"),
                  torch("Quench new torch"),
                  torch("Quench third torch"),
                ],
              });
            } catch (err) {
              failed = true;
            } finally {
              delete actor.createEmbeddedDocuments;
            }
            assert.isTrue(failed, "the failure comes through");
            assert.equal(actor.items.get(kept.id).system.quantity, 2, "the stack taken back");
            assert.notExists(
              actor.items.find((i) => i.name === "Quench new torch"),
              "the new item taken back",
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Treasure Chest take stacks onto the taker's matching item", async function () {
          const chest = await Actor.create({
            name: `Quench chest ${foundry.utils.randomID()}`,
            type: "lootBox",
            system: { opened: true },
          });
          const actor = await createTestCharacter("chest stack");
          try {
            const inChest = await createTestItem(chest, "item", "arrows", {
              system: { quantity: 3 },
            });
            const data = inChest.toObject();
            delete data._id;
            const mine = (await actor.createEmbeddedDocuments("Item", [data]))[0];
            await mine.update({ "system.quantity": 2 });
            await takeLootItem(inChest, actor);
            await waitFor(() => chest.items.size === 0);
            await waitFor(() => actor.items.get(mine.id)?.system.quantity === 5);
            assert.lengthOf(
              actor.items.filter((i) => i.name === inChest.name),
              1,
            );
          } finally {
            await deleteTestActor(chest);
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: Stacking identical gear (#44)" },
  );
}
