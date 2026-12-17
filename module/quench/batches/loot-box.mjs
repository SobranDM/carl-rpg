/**
 * Treasure Chest (the `lootBox` Actor; helpers/loot-box.mjs, ruled
 * 2026-12-02): prepared closed for the party, opened by anyone, shared out
 * as finished items and a gold pile.
 */
import {
  addChestEntry,
  closeChest,
  openChest,
  prepareChest,
  rollChestContents,
  splitChestGold,
  takeChestGold,
  takeLootItem,
} from "../../helpers/loot-box.mjs";
import { generateMagicDraft, partyRecipient, statBonus } from "../../helpers/loot.mjs";
import LootForge from "../../apps/loot-forge.mjs";
import {
  createTestCharacter,
  createTestItem,
  deleteTestActor,
  useQuenchTimeout,
  waitFor,
  withSetting,
} from "../helpers.mjs";

async function createTestLootBox(system = {}) {
  return Actor.create({
    name: `Quench chest ${foundry.utils.randomID()}`,
    type: "lootBox",
    system,
  });
}

/** A character with these Stats (and gold 0). */
const withStats = (label, stats) =>
  createTestCharacter(label, {
    system: {
      stats: Object.fromEntries(Object.entries(stats).map(([k, value]) => [k, { value }])),
    },
  });

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.loot-box",
    (context) => {
      const { describe, it, assert, before, after } = context;

      // The cards and chat lines these tests post.
      let messagesBefore;
      before(function () {
        messagesBefore = new Set(game.messages.map((m) => m.id));
      });
      after(async function () {
        const ids = game.messages.filter((m) => !messagesBefore.has(m.id)).map((m) => m.id);
        if (ids.length) await ChatMessage.deleteDocuments(ids);
      });

      describe("Treasure Chest: the actor", function () {
        useQuenchTimeout(this);

        it("every player sees it, its token is linked, and a new one starts closed", async function () {
          const box = await createTestLootBox();
          try {
            assert.equal(box.ownership.default, CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
            assert.isTrue(box.prototypeToken.actorLink);
            assert.equal(box.system.tier, "bronze");
            assert.isFalse(box.system.opened);
            assert.equal(game.i18n.localize("TYPES.Actor.lootBox"), "Treasure Chest");
          } finally {
            await deleteTestActor(box);
          }
        });

        it("a chest from before 0.8.6 (no opened field) loads opened, its items on show", function () {
          const old = new Actor.implementation({ name: "Old box", type: "lootBox" });
          assert.isTrue(old.system.opened);
          assert.deepEqual(old.system.entries, []);
          assert.equal(old.system.gold, 0);
        });
      });

      describe("Treasure Chest: filled in for the party", function () {
        useQuenchTimeout(this, 60000);

        it("partyRecipient pools the Skills and averages the Stats; a percentage Stat is a plain number", async function () {
          const a = await withStats("party a", { str: 10 });
          const b = await withStats("party b", { str: 15 });
          try {
            const skillA = await createTestItem(a, "skill", "party skill a");
            const skillB = await createTestItem(b, "skill", "party skill b");
            const party = partyRecipient([a, b]);
            assert.isTrue(party.isParty);
            const names = party.items.map((i) => i.name);
            assert.includeMembers(names, [skillA.name, skillB.name]);
            assert.equal(party.system.stats.str.value, 12.5);
            const bonus = statBonus({ percent: 20, min: 1 }, party, "str");
            assert.equal(bonus.value, 2, "20% of 12.5, rounded down");
            assert.isNull(bonus.percent, "not 'of their Stat' - no one's");
            assert.isNull(partyRecipient([]), "no Characters: nothing to fill in from");
          } finally {
            await deleteTestActor(a);
            await deleteTestActor(b);
          }
        });

        it("rolls its size in boxes' worth at its tier, gold and all", async function () {
          const box = await createTestLootBox({ tier: "gold", crawlers: 2 });
          try {
            // Past the First Floor, where boxes hold no gold (#54).
            const draft = await withSetting("currentFloor", 3, () => rollChestContents(box));
            assert.equal(draft.tierKey, "gold");
            assert.isAtLeast(draft.gold, 2000, "two Gold boxes' gold (1d6×1000 each)");
            assert.lengthOf(
              draft.entries.filter((e) => e.kind === "magic"),
              2,
              "a magic item a box",
            );
            assert.lengthOf(box.items, 0, "rolling doesn't make anything yet");
          } finally {
            await deleteTestActor(box);
          }
        });

        it("the Loot Forge suggests the compendium's Skills when the loot is no one crawler's", async function () {
          const app = await LootForge.open({
            draft: { tierKey: "silver", gold: 0, entries: [] },
            recipient: partyRecipient([]) ?? null,
          });
          try {
            const options = app.element.querySelectorAll(
              `#carl-forge-skills-${app.id} option, datalist[id^="carl-forge-skills"] option`,
            );
            assert.isAbove(options.length, 50, "the system's Skills and Spells");
          } finally {
            await app.close();
          }
        });
      });

      describe("Treasure Chest: opening it", function () {
        useQuenchTimeout(this, 60000);

        it("makes its contents Items, keeps its gold as the pile, and only opens once", async function () {
          const box = await createTestLootBox({ tier: "silver" });
          try {
            const magic = await generateMagicDraft("silver", { recipient: null });
            magic.enchantments = [{ kind: "stat", target: "str", value: 3, percent: null }];
            await prepareChest(box, {
              tierKey: "silver",
              gold: 50,
              entries: [
                { kind: "text", name: "Quench Rope", img: "icons/svg/item-bag.svg", quantity: 2 },
                magic,
              ],
            });
            assert.isTrue(await openChest(box));
            assert.isTrue(box.system.opened);
            assert.deepEqual(box.system.entries, []);
            assert.equal(box.system.gold, 50);
            assert.lengthOf(box.items, 2);
            const rope = box.items.getName("Quench Rope");
            assert.equal(rope.system.quantity, 2);
            assert.equal(rope.getFlag("carl-rpg", "lootTier"), "silver");
            const forged = box.items.find((i) => i.getFlag("carl-rpg", "magicDraft"));
            assert.equal(
              forged.system.changes.find((c) => c.targetType === "stat")?.value,
              "3",
              "the GM's Stat, as prepared - nothing filled in again",
            );
            assert.isFalse(await openChest(box), "already open");
            assert.lengthOf(box.items, 2);
          } finally {
            await deleteTestActor(box);
          }
        });

        it("its loot keeps the tier it was rolled at, even if the chest's Tier changes after", async function () {
          const box = await createTestLootBox();
          try {
            await prepareChest(box, {
              tierKey: "bronze",
              gold: 0,
              entries: [
                { kind: "text", name: "Quench Twine", img: "icons/svg/item-bag.svg", quantity: 1 },
              ],
            });
            await box.update({ "system.tier": "gold" });
            assert.isTrue(await openChest(box));
            assert.equal(
              box.items.getName("Quench Twine").getFlag("carl-rpg", "lootTier"),
              "bronze",
            );
          } finally {
            await deleteTestActor(box);
          }
        });

        it("an opened chest's contents can't be saved over (a Loot Forge left open)", async function () {
          const box = await createTestLootBox({ opened: true, gold: 0 });
          try {
            assert.isNull(await prepareChest(box, { tierKey: "silver", gold: 300, entries: [] }));
            assert.equal(box.system.gold, 0, "the taken gold doesn't come back");
          } finally {
            await deleteTestActor(box);
          }
        });

        it("stays closed if something in it can't be found", async function () {
          const box = await createTestLootBox();
          try {
            await prepareChest(box, {
              tierKey: "bronze",
              gold: 0,
              entries: [
                {
                  kind: "item",
                  uuid: "Item.missingQuenchItem",
                  name: "Gone",
                  img: "",
                  quantity: 1,
                },
              ],
            });
            assert.isFalse(await openChest(box));
            assert.isFalse(box.system.opened);
            assert.lengthOf(box.system.entries, 1);
            assert.lengthOf(box.items, 0);
          } finally {
            await deleteTestActor(box);
          }
        });

        it("an Item dropped on a closed chest joins its contents", async function () {
          const box = await createTestLootBox();
          const source = await Item.create({ name: "Quench Lantern", type: "item" });
          try {
            await addChestEntry(box, source);
            assert.lengthOf(box.items, 0);
            assert.deepInclude(box.system.entries[0], { kind: "item", uuid: source.uuid });
            assert.isTrue(await openChest(box));
            assert.exists(box.items.getName("Quench Lantern"));
          } finally {
            await deleteTestActor(box);
            await source.delete();
          }
        });

        it("a chest keeps a copy of what was dropped, so it opens after the original is gone", async function () {
          const box = await createTestLootBox();
          const owner = await createTestCharacter("chest stocker");
          try {
            const [potion] = await owner.createEmbeddedDocuments("Item", [
              { name: "Quench Potion", type: "item", system: { quantity: 3 } },
            ]);
            await addChestEntry(box, potion);
            await potion.delete();
            assert.isTrue(await openChest(box), "opens though the potion was drunk");
            const made = box.items.getName("Quench Potion");
            assert.exists(made);
            assert.equal(made.system.quantity, 3);
          } finally {
            await deleteTestActor(box);
            await deleteTestActor(owner);
          }
        });
      });

      describe("Treasure Chest: sharing it out", function () {
        useQuenchTimeout(this, 30000);

        it("Take Gold moves gold to the Character, at most the pile", async function () {
          const box = await createTestLootBox({ opened: true, gold: 50 });
          const actor = await createTestCharacter("gold taker");
          try {
            assert.equal(await takeChestGold(box, actor, 30), 30);
            assert.equal(actor.system.details.gold, 30);
            assert.equal(box.system.gold, 20);
            assert.equal(await takeChestGold(box, actor, 100), 20, "clamped to what's left");
            assert.equal(actor.system.details.gold, 50);
            assert.equal(box.system.gold, 0);
          } finally {
            await deleteTestActor(box);
            await deleteTestActor(actor);
          }
        });

        it("a closed chest's gold can't be taken", async function () {
          const box = await createTestLootBox({ gold: 50 });
          const actor = await createTestCharacter("early taker");
          try {
            assert.equal(await takeChestGold(box, actor, 10), 0);
            assert.equal(box.system.gold, 50);
            assert.equal(actor.system.details.gold, 0);
          } finally {
            await deleteTestActor(box);
            await deleteTestActor(actor);
          }
        });

        it("Split Evenly gives each an equal share; what doesn't divide stays", async function () {
          const box = await createTestLootBox({ opened: true, gold: 10 });
          const crawlers = [
            await createTestCharacter("split a"),
            await createTestCharacter("split b"),
            await createTestCharacter("split c"),
          ];
          try {
            assert.equal(await splitChestGold(box, crawlers), 3);
            for (const c of crawlers) assert.equal(c.system.details.gold, 3);
            assert.equal(box.system.gold, 1);
          } finally {
            await deleteTestActor(box);
            for (const c of crawlers) await deleteTestActor(c);
          }
        });

        it("taking an item moves it from the chest to the character, as it is", async function () {
          const box = await createTestLootBox({ opened: true });
          const actor = await createTestCharacter("looter");
          try {
            const item = await createTestItem(box, "item", "edited loot", {
              system: { description: "<p>GM rebalanced this</p>" },
            });
            await takeLootItem(item, actor);
            await waitFor(() => actor.items.getName(item.name));
            assert.equal(box.items.size, 0);
            assert.equal(
              actor.items.getName(item.name).system.description,
              "<p>GM rebalanced this</p>",
            );
          } finally {
            await deleteTestActor(box);
            await deleteTestActor(actor);
          }
        });

        it("a taken item arrives unequipped (in no doll slot, it'd still give its bonuses)", async function () {
          const box = await createTestLootBox({ opened: true });
          const actor = await createTestCharacter("looter");
          try {
            const item = await createTestItem(box, "item", "worn loot", {
              system: {
                equipped: true,
                slots: ["head"],
                changes: [{ targetType: "resource", target: "dr", mode: "add", value: "2" }],
              },
            });
            assert.isTrue(item.system.equipped, "test setup: equipped in the chest");
            await takeLootItem(item, actor);
            await waitFor(() => actor.items.getName(item.name));
            assert.isFalse(actor.items.getName(item.name).system.equipped);
            assert.equal(actor.system.drEffective, 0);
          } finally {
            await deleteTestActor(box);
            await deleteTestActor(actor);
          }
        });
      });

      describe("Treasure Chest: closing it again (GM)", function () {
        useQuenchTimeout(this, 30000);

        it("an emptied chest closes, keeping its gold as the prepared gold", async function () {
          const box = await createTestLootBox({ opened: true, gold: 7 });
          try {
            assert.isTrue(await closeChest(box));
            assert.isFalse(box.system.opened);
            assert.equal(box.system.gold, 7);
            assert.deepEqual(box.system.entries, []);
          } finally {
            await deleteTestActor(box);
          }
        });

        it("a chest with Items still in it doesn't close", async function () {
          const box = await createTestLootBox({ opened: true });
          try {
            await createTestItem(box, "item", "left behind");
            assert.isFalse(await closeChest(box));
            assert.isTrue(box.system.opened);
          } finally {
            await deleteTestActor(box);
          }
        });
      });

      describe("Treasure Chest: the sheet", function () {
        useQuenchTimeout(this);

        it("closed: the GM gets Prepare Contents and Open, and no item list", async function () {
          const box = await createTestLootBox();
          const sheet = box.sheet;
          try {
            await sheet.render({ force: true });
            await waitFor(() => sheet.rendered);
            const el = sheet.element;
            assert.isNotNull(el.querySelector('[data-action="prepareContents"]'));
            assert.isNotNull(el.querySelector('[data-action="openChest"]'));
            assert.isNotNull(el.querySelector('select[name="system.tier"]'));
            assert.isNotNull(el.querySelector('input[name="system.theme"]'));
            assert.isNull(el.querySelector(".carl-loot-list"));
          } finally {
            await sheet.close();
            await deleteTestActor(box);
          }
        });

        it("opened and empty: the GM can set the gold and close it", async function () {
          const box = await createTestLootBox({ opened: true });
          const sheet = box.sheet;
          try {
            await sheet.render({ force: true });
            await waitFor(() => sheet.rendered);
            const el = sheet.element;
            assert.isNotNull(el.querySelector('input[name="system.gold"]'));
            assert.isNotNull(el.querySelector('[data-action="closeChest"]'));
            assert.isNull(el.querySelector('[data-action="takeGold"]'), "no gold to take");
          } finally {
            await sheet.close();
            await deleteTestActor(box);
          }
        });

        it("opened with gold: Take Gold and Split Evenly, and no Prepare", async function () {
          const box = await createTestLootBox({ opened: true, gold: 5 });
          const sheet = box.sheet;
          try {
            await sheet.render({ force: true });
            await waitFor(() => sheet.rendered);
            const el = sheet.element;
            assert.isNotNull(el.querySelector('[data-action="takeGold"]'));
            assert.isNotNull(el.querySelector('[data-action="splitGold"]'));
            assert.isNull(el.querySelector('[data-action="prepareContents"]'));
          } finally {
            await sheet.close();
            await deleteTestActor(box);
          }
        });
      });
    },
    { displayName: "CarlRPG: Treasure Chest" },
  );
}
