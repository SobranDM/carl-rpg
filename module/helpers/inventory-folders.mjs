/**
 * Inventory folders: named, collapsible groups on an actor's Inventory tab
 * (templates/actor/parts/items-list.hbs), for sorting out loot. Stored
 * without a schema change:
 *  - the actor's folders: `flags.carl-rpg.inventoryFolders`, a list of
 *    `{id, name, sort}`, shown by sort then name;
 *  - an item's folder: `flags.carl-rpg.folder`, a folder id.
 * Only gear (type "item") is filed. An item whose folder id isn't one of
 * its actor's folders is loose - a copy on another actor drops the id when
 * it's created (CarlRPGItem#_preCreate). Worn and Hotlisted gear isn't
 * listed (actor-sheet.mjs _prepareItems) but keeps its folder, so it's back
 * in it when taken off.
 */

const SCOPE = "carl-rpg";

/** The actor flag holding its folders. */
export const FOLDERS_FLAG = "inventoryFolders";

/** The item flag holding its folder's id. */
export const ITEM_FOLDER_FLAG = "folder";

/** Folders by sort, then name. */
const byOrder = (a, b) =>
  (a.sort ?? 0) - (b.sort ?? 0) ||
  String(a.name).localeCompare(String(b.name), game.i18n.lang, { sensitivity: "base" });

/**
 * An actor's Inventory folders, in display order. Malformed entries
 * (no id) are skipped.
 * @param {Actor} actor
 * @returns {{id: string, name: string, sort: number}[]}
 */
export function inventoryFolders(actor) {
  const stored = actor?.getFlag?.(SCOPE, FOLDERS_FLAG);
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((f) => f && typeof f.id === "string" && f.id)
    .map((f) => ({ id: f.id, name: String(f.name ?? ""), sort: Number(f.sort) || 0 }))
    .sort(byOrder);
}

/**
 * Whether the actor has a folder with this id.
 * @param {Actor} actor
 * @param {string} id
 * @returns {boolean}
 */
export function hasFolder(actor, id) {
  return !!id && inventoryFolders(actor).some((f) => f.id === id);
}

/**
 * The folder an item is filed in, or "" when it's loose (or its folder is
 * gone).
 * @param {Item} item
 * @returns {string}
 */
export function folderOf(item) {
  if (item?.type !== "item") return "";
  const id = item.getFlag?.(SCOPE, ITEM_FOLDER_FLAG);
  return typeof id === "string" && hasFolder(item.parent, id) ? id : "";
}

/**
 * Split listed gear into the loose items and each folder's items, keeping
 * the order it's in (the list's current sort).
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {{loose: Item[], folders: {id: string, name: string, sort: number, items: Item[]}[]}}
 */
export function groupByFolder(actor, items) {
  const folders = inventoryFolders(actor).map((f) => ({ ...f, items: [] }));
  const byId = new Map(folders.map((f) => [f.id, f]));
  const loose = [];
  for (const item of items) {
    const id = item.getFlag?.(SCOPE, ITEM_FOLDER_FLAG);
    const folder = typeof id === "string" ? byId.get(id) : null;
    if (folder) folder.items.push(item);
    else loose.push(item);
  }
  return { loose, folders };
}

/**
 * Add a folder (after the others).
 * @param {Actor} actor
 * @param {string} name
 * @returns {Promise<{id: string, name: string, sort: number}|null>}  The new folder.
 */
export async function createFolder(actor, name) {
  const trimmed = String(name ?? "").trim();
  if (!actor || !trimmed) return null;
  const folders = inventoryFolders(actor);
  const sort = folders.reduce((max, f) => Math.max(max, f.sort), 0) + 1;
  const folder = { id: foundry.utils.randomID(), name: trimmed, sort };
  await actor.setFlag(SCOPE, FOLDERS_FLAG, [...folders, folder]);
  return folder;
}

/**
 * Rename a folder. A blank name leaves it as it is.
 * @param {Actor} actor
 * @param {string} id
 * @param {string} name
 * @returns {Promise<boolean>}  Whether it was renamed.
 */
export async function renameFolder(actor, id, name) {
  const trimmed = String(name ?? "").trim();
  const folders = inventoryFolders(actor);
  const folder = folders.find((f) => f.id === id);
  if (!folder || !trimmed || folder.name === trimmed) return false;
  folder.name = trimmed;
  await actor.setFlag(SCOPE, FOLDERS_FLAG, folders);
  return true;
}

/**
 * Delete a folder. Its items stay: every item filed in it - worn and
 * Hotlisted ones too - becomes loose.
 * @param {Actor} actor
 * @param {string} id
 * @returns {Promise<boolean>}  Whether it was deleted.
 */
export async function deleteFolder(actor, id) {
  const folders = inventoryFolders(actor);
  if (!folders.some((f) => f.id === id)) return false;
  const { ForcedDeletion } = foundry.data.operators;
  const updates = actor.items
    .filter((item) => item.getFlag(SCOPE, ITEM_FOLDER_FLAG) === id)
    .map((item) => ({
      _id: item.id,
      flags: { [SCOPE]: { [ITEM_FOLDER_FLAG]: new ForcedDeletion() } },
    }));
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  await actor.setFlag(
    SCOPE,
    FOLDERS_FLAG,
    folders.filter((f) => f.id !== id),
  );
  return true;
}

/**
 * The flags to file new item data in a folder ("" for loose): set for one of
 * the actor's folders, removed otherwise. Mutates and returns `data`.
 * @param {Actor} actor
 * @param {object} data  Item creation data.
 * @param {string} folderId
 * @returns {object}
 */
export function fileItemData(actor, data, folderId) {
  if (hasFolder(actor, folderId)) {
    foundry.utils.setProperty(data, `flags.${SCOPE}.${ITEM_FOLDER_FLAG}`, folderId);
  } else if (data.flags?.[SCOPE]) {
    delete data.flags[SCOPE][ITEM_FOLDER_FLAG];
  }
  return data;
}

/**
 * File an owned gear item in one of its actor's folders, or make it loose
 * ("" or an unknown id). Does nothing when it's already there.
 * @param {Item} item
 * @param {string} folderId
 * @returns {Promise<boolean>}  Whether it moved.
 */
export async function fileItem(item, folderId) {
  if (item?.type !== "item" || !item.parent) return false;
  const target = hasFolder(item.parent, folderId) ? folderId : "";
  if ((item.getFlag(SCOPE, ITEM_FOLDER_FLAG) ?? "") === target) return false;
  if (target) await item.setFlag(SCOPE, ITEM_FOLDER_FLAG, target);
  else await item.unsetFlag(SCOPE, ITEM_FOLDER_FLAG);
  return true;
}
