/**
 * Inventory folders (helpers/inventory-folders.mjs; items-list.hbs): named,
 * collapsible groups of gear on an actor's Inventory tab, kept in flags -
 * the actor's folders, each item's folder id. Also: gear has no Weight.
 */
import {
  createFolder,
  deleteFolder,
  fileItem,
  folderOf,
  inventoryFolders,
  renameFolder,
} from "../../helpers/inventory-folders.mjs";
import { assignItemToSlot, clearSlot } from "../../helpers/equip-slots.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  deleteTestActor,
  dropOnSheet,
  pressDialog,
  useQuenchTimeout,
  waitFor,
  withDialog,
} from "../helpers.mjs";

const SCOPE = "carl-rpg";

/** The Inventory list of a rendered sheet. */
const inventoryList = (sheet) =>
  sheet.element?.querySelector(
    'section.tab[data-tab="items"] .carl-inventory-layout > ol.items-list',
  );

/** Ids of the loose rows (direct children of the list). */
const looseIds = (sheet) =>
  [...(inventoryList(sheet)?.querySelectorAll(":scope > li.item[data-item-id]") ?? [])].map(
    (li) => li.dataset.itemId,
  );

/** A folder's group on the sheet. */
const folderEl = (sheet, id) =>
  inventoryList(sheet)?.querySelector(`li.carl-inventory-folder[data-folder-id="${id}"]`);

/** Ids of a folder's rows on the sheet. */
const folderIds = (sheet, id) =>
  [...(folderEl(sheet, id)?.querySelectorAll("li.item[data-item-id]") ?? [])].map(
    (li) => li.dataset.itemId,
  );

/** Render a sheet and wait for its Inventory list. */
async function openSheet(actor) {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  await waitFor(() => sheet.rendered && inventoryList(sheet), { message: "no Inventory list" });
  return sheet;
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.inventory-folders",
    (context) => {
      const { describe, it, assert } = context;

      describe("gear has no Weight", function () {
        useQuenchTimeout(this);

        it("a new item has none, and one given in its data is dropped", async function () {
          const actor = await createTestCharacter("no weight");
          try {
            const plain = await createTestItem(actor, "item", "plain");
            assert.notProperty(plain.toObject().system, "weight");
            assert.isUndefined(plain.system.weight);
            const old = await createTestItem(actor, "item", "old", { system: { weight: 3 } });
            assert.notProperty(old.toObject().system, "weight", "not stored");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("the sheets show no Weight", async function () {
          const actor = await createTestCharacter("no weight sheet");
          try {
            const gear = await createTestItem(actor, "item", "rope");
            const sheet = await openSheet(actor);
            assert.notExists(
              inventoryList(sheet).querySelector('[data-sort-key="weight"]'),
              "no Weight column",
            );
            await sheet.close();
            await gear.sheet.render({ force: true });
            await waitFor(() => gear.sheet.rendered);
            assert.notExists(gear.sheet.element.querySelector('[name="system.weight"]'));
            await gear.sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("folders on an actor", function () {
        useQuenchTimeout(this);

        it("are created after the others, renamed and listed by sort then name", async function () {
          const actor = await createTestCharacter("folders");
          try {
            assert.deepEqual(inventoryFolders(actor), [], "none to start");
            const loot = await createFolder(actor, "  Quench Loot  ");
            const junk = await createFolder(actor, "Quench Junk");
            assert.equal(loot.name, "Quench Loot", "the name is trimmed");
            assert.isNull(await createFolder(actor, "   "), "a blank name makes none");
            assert.deepEqual(
              inventoryFolders(actor).map((f) => f.id),
              [loot.id, junk.id],
              "in the order made",
            );
            assert.isTrue(await renameFolder(actor, loot.id, "Quench Treasure"));
            assert.isFalse(await renameFolder(actor, loot.id, " "), "not to a blank name");
            assert.equal(inventoryFolders(actor)[0].name, "Quench Treasure");
            // Equal sort: by name.
            await actor.setFlag(SCOPE, "inventoryFolders", [
              { id: "quenchFolderBbb1", name: "Quench B", sort: 0 },
              { id: "quenchFolderAaa1", name: "Quench A", sort: 0 },
            ]);
            assert.deepEqual(
              inventoryFolders(actor).map((f) => f.name),
              ["Quench A", "Quench B"],
            );
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("file and unfile an item; an unknown folder means loose", async function () {
          const actor = await createTestCharacter("filing");
          try {
            const folder = await createFolder(actor, "Quench Sacks");
            const rope = await createTestItem(actor, "item", "rope");
            assert.equal(folderOf(rope), "", "loose to start");
            assert.isTrue(await fileItem(rope, folder.id));
            assert.equal(folderOf(actor.items.get(rope.id)), folder.id);
            assert.isFalse(await fileItem(rope, folder.id), "already there");
            assert.isTrue(await fileItem(rope, ""));
            assert.equal(folderOf(actor.items.get(rope.id)), "");
            assert.isUndefined(actor.items.get(rope.id).getFlag(SCOPE, "folder"), "flag removed");
            assert.isFalse(await fileItem(rope, "noSuchFolder0000"), "loose already");
            const skill = await createTestItem(actor, "skill", "skill");
            assert.isFalse(await fileItem(skill, folder.id), "only gear is filed");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("deleting a folder keeps its items, loose - worn ones too", async function () {
          const actor = await createTestCharacter("delete folder");
          try {
            const folder = await createFolder(actor, "Quench Doomed");
            const keep = await createFolder(actor, "Quench Kept");
            const rope = await createTestItem(actor, "item", "rope");
            const helm = await createTestItem(actor, "item", "helm", {
              system: { slots: ["head"] },
            });
            const other = await createTestItem(actor, "item", "other");
            await fileItem(rope, folder.id);
            await fileItem(helm, folder.id);
            await fileItem(other, keep.id);
            await assignItemToSlot(actor, { slotType: "gear", slotKey: "head" }, helm);
            assert.isTrue(await deleteFolder(actor, folder.id));
            assert.deepEqual(
              inventoryFolders(actor).map((f) => f.id),
              [keep.id],
            );
            assert.equal(actor.items.size, 3, "no item deleted");
            for (const item of [rope, helm]) {
              assert.isUndefined(
                actor.items.get(item.id).getFlag(SCOPE, "folder"),
                `${item.name} is loose`,
              );
            }
            assert.equal(folderOf(actor.items.get(other.id)), keep.id, "the other folder's stay");
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a copy on another actor drops a folder id that isn't one of its own", async function () {
          const giver = await createTestCharacter("folder giver");
          const taker = await createTestMob("folder taker");
          try {
            const folder = await createFolder(giver, "Quench Pouch");
            const coin = await createTestItem(giver, "item", "coin");
            await fileItem(coin, folder.id);
            const [copy] = await taker.createEmbeddedDocuments("Item", [
              giver.items.get(coin.id).toObject(),
            ]);
            assert.notOk(copy.getFlag(SCOPE, "folder"), "no dangling folder id");
            assert.equal(folderOf(giver.items.get(coin.id)), folder.id, "the giver's stays filed");
            // The same id on an actor that has it is kept.
            await taker.setFlag(SCOPE, "inventoryFolders", [{ ...folder }]);
            const [second] = await taker.createEmbeddedDocuments("Item", [
              giver.items.get(coin.id).toObject(),
            ]);
            assert.equal(second.getFlag(SCOPE, "folder"), folder.id);
          } finally {
            await deleteTestActor(giver);
            await deleteTestActor(taker);
          }
        });
      });

      describe("the Inventory tab", function () {
        useQuenchTimeout(this);

        it("lists loose gear, then each folder with its items; a folder collapses", async function () {
          const actor = await createTestCharacter("folder sheet");
          let sheet;
          try {
            const folder = await createFolder(actor, "Quench Bag");
            const rope = await createTestItem(actor, "item", "rope", { system: { slots: [] } });
            const torch = await createTestItem(actor, "item", "torch", {
              system: { slots: [] },
              flags: { [SCOPE]: { folder: folder.id } },
            });
            sheet = await openSheet(actor);
            assert.deepEqual(looseIds(sheet), [rope.id], "only the rope is loose");
            const group = folderEl(sheet, folder.id);
            assert.exists(group, "the folder is shown");
            assert.include(group.querySelector("h4").textContent, "Quench Bag");
            assert.deepEqual(folderIds(sheet, folder.id), [torch.id], "the torch is in it");
            assert.exists(
              group.querySelector('[data-action="renameInventoryFolder"]'),
              "an owner can rename it",
            );
            assert.exists(
              inventoryList(sheet).querySelector('[data-action="createInventoryFolder"]'),
              "New Folder",
            );

            group.querySelector('[data-action="toggleInventoryFolder"]').click();
            await waitFor(() => folderEl(sheet, folder.id)?.classList.contains("is-collapsed"), {
              message: "never collapsed",
            });
            assert.deepEqual(folderIds(sheet, folder.id), [], "its rows are hidden");
            assert.equal(folderOf(actor.items.get(torch.id)), folder.id, "still filed");
            folderEl(sheet, folder.id)
              .querySelector('[data-action="toggleInventoryFolder"]')
              .click();
            await waitFor(() => folderIds(sheet, folder.id).length === 1, {
              message: "never reopened",
            });
          } finally {
            await sheet?.close();
            await deleteTestActor(actor);
          }
        });

        it("New Folder asks for a name; delete (Shift-click) keeps the items", async function () {
          const actor = await createTestCharacter("folder controls");
          let sheet;
          try {
            const rope = await createTestItem(actor, "item", "rope", { system: { slots: [] } });
            sheet = await openSheet(actor);
            await withDialog(
              async () => {
                inventoryList(sheet).querySelector('[data-action="createInventoryFolder"]').click();
                await waitFor(() => inventoryFolders(actor).length === 1, {
                  message: "no folder made",
                });
              },
              (dialog) => {
                dialog.element.querySelector('input[name="name"]').value = "Quench Satchel";
                pressDialog(dialog, "ok");
              },
              "carl-inventory-folder-name",
            );
            const [folder] = inventoryFolders(actor);
            assert.equal(folder.name, "Quench Satchel");
            await fileItem(rope, folder.id);
            await waitFor(() => folderIds(sheet, folder.id).length === 1, {
              message: "the rope never shown in the folder",
            });

            folderEl(sheet, folder.id)
              .querySelector('[data-action="deleteInventoryFolder"]')
              .dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
            await waitFor(() => !inventoryFolders(actor).length, { message: "never deleted" });
            await waitFor(() => looseIds(sheet).includes(rope.id), {
              message: "the rope never back in the loose list",
            });
            assert.isTrue(actor.items.has(rope.id), "the rope is kept");
          } finally {
            await sheet?.close();
            await deleteTestActor(actor);
          }
        });

        it("worn gear isn't listed but keeps its folder, and is back in it when taken off", async function () {
          const actor = await createTestCharacter("worn folder");
          let sheet;
          try {
            const folder = await createFolder(actor, "Quench Armor");
            const helm = await createTestItem(actor, "item", "helm", {
              system: { slots: ["head"] },
              flags: { [SCOPE]: { folder: folder.id } },
            });
            await assignItemToSlot(actor, { slotType: "gear", slotKey: "head" }, helm);
            sheet = await openSheet(actor);
            assert.deepEqual(folderIds(sheet, folder.id), [], "worn: not listed");
            assert.notInclude(looseIds(sheet), helm.id);
            assert.equal(folderOf(actor.items.get(helm.id)), folder.id, "still filed");
            await clearSlot(actor, { slotType: "gear", slotKey: "head" });
            await waitFor(() => folderIds(sheet, folder.id).includes(helm.id), {
              message: "never back in its folder",
            });
          } finally {
            await sheet?.close();
            await deleteTestActor(actor);
          }
        });

        it("dragging a row onto a folder files it; onto the loose list unfiles it", async function () {
          const actor = await createTestCharacter("drag folder");
          let sheet;
          try {
            const folder = await createFolder(actor, "Quench Crate");
            const rope = await createTestItem(actor, "item", "rope", { system: { slots: [] } });
            const torch = await createTestItem(actor, "item", "torch", {
              system: { slots: [] },
              flags: { [SCOPE]: { folder: folder.id } },
            });
            sheet = await openSheet(actor);

            // Onto the folder's header.
            await dropOnSheet(
              sheet,
              folderEl(sheet, folder.id).querySelector(".carl-inventory-folder-header"),
              actor.items.get(rope.id).toDragData(),
            );
            await waitFor(() => folderOf(actor.items.get(rope.id)) === folder.id, {
              message: "the rope never filed",
            });
            await fileItem(actor.items.get(rope.id), "");
            await waitFor(() => looseIds(sheet).includes(rope.id));

            // Onto one of the folder's rows.
            const torchRow = () =>
              folderEl(sheet, folder.id)?.querySelector(`li.item[data-item-id="${torch.id}"]`);
            await waitFor(torchRow, { message: "no torch row" });
            await dropOnSheet(sheet, torchRow(), actor.items.get(rope.id).toDragData());
            await waitFor(() => folderOf(actor.items.get(rope.id)) === folder.id, {
              message: "the rope never filed beside the torch",
            });

            // Onto the list's free space: loose again.
            await waitFor(() => inventoryList(sheet));
            await dropOnSheet(sheet, inventoryList(sheet), actor.items.get(torch.id).toDragData());
            await waitFor(() => folderOf(actor.items.get(torch.id)) === "", {
              message: "the torch never unfiled",
            });
            assert.equal(actor.items.size, 2, "moved, not copied");
          } finally {
            await sheet?.close();
            await deleteTestActor(actor);
          }
        });

        it("an item dragged from another actor onto a folder is created in it", async function () {
          const giver = await createTestCharacter("drag giver");
          const taker = await createTestCharacter("drag taker");
          let sheet;
          try {
            const theirs = await createFolder(giver, "Quench Theirs");
            const gem = await createTestItem(giver, "item", "gem", {
              system: { slots: [] },
              flags: { [SCOPE]: { folder: theirs.id } },
            });
            const mine = await createFolder(taker, "Quench Mine");
            sheet = await openSheet(taker);
            await dropOnSheet(
              sheet,
              folderEl(sheet, mine.id).querySelector(".carl-inventory-folder-header"),
              giver.items.get(gem.id).toDragData(),
            );
            const copy = taker.items.find((i) => i.name === gem.name);
            assert.exists(copy, "the copy arrived");
            assert.equal(folderOf(copy), mine.id, "in the folder it was dropped on");

            // Dropped on the loose list: loose, not the giver's folder id.
            await dropOnSheet(sheet, inventoryList(sheet), giver.items.get(gem.id).toDragData());
            const loose = taker.items.filter((i) => i.name === gem.name).find((i) => i !== copy);
            assert.exists(loose, "a second copy arrived");
            assert.notOk(loose.getFlag(SCOPE, "folder"));
          } finally {
            await sheet?.close();
            await deleteTestActor(giver);
            await deleteTestActor(taker);
          }
        });
      });
    },
    { displayName: "CarlRPG: Inventory folders" },
  );
}
