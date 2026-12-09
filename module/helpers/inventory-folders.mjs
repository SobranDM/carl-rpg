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
 *
 * Order (#45, ruled 2026-12-07): the Inventory is one list of loose items
 * and folders, each folder holding its items. By default both levels are
 * by name. Dragging gives the actor a manual order (`flags.carl-rpg.
 * manualGearOrder`): folders' and loose items' `sort` share one number
 * space, and a folder's items have their own. The column sort works on top
 * of either (inventoryEntries).
 */

const SCOPE = "carl-rpg";

/** The actor flag holding its folders. */
export const FOLDERS_FLAG = "inventoryFolders";

/** The item flag holding its folder's id. */
export const ITEM_FOLDER_FLAG = "folder";

/** The actor flag set by the first drag: the Inventory has a manual order. */
export const MANUAL_ORDER_FLAG = "manualGearOrder";

/** Gap between sort values written by a drag. */
const SORT_STEP = CONST.SORT_INTEGER_DENSITY;

/** Names as the Inventory sorts them ("Arrow 2" before "Arrow 10"). */
const compareNames = (a, b) =>
  String(a ?? "").localeCompare(String(b ?? ""), game.i18n.lang, {
    numeric: true,
    sensitivity: "base",
  });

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
  // In a manual order it goes at the end of the list, after loose items too.
  const sort = isManualOrder(actor)
    ? endSort(actor)
    : folders.reduce((max, f) => Math.max(max, f.sort), 0) + 1;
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
 * Hotlisted ones too - becomes loose; in a manual order, where the folder
 * was, in its order.
 * @param {Actor} actor
 * @param {string} id
 * @returns {Promise<boolean>}  Whether it was deleted.
 */
export async function deleteFolder(actor, id) {
  const folders = inventoryFolders(actor);
  if (!folders.some((f) => f.id === id)) return false;
  const { ForcedDeletion } = foundry.data.operators;
  const manual = isManualOrder(actor);
  const at = folders.find((f) => f.id === id).sort;
  const updates = actor.items
    .filter((item) => item.getFlag(SCOPE, ITEM_FOLDER_FLAG) === id)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || compareNames(a.name, b.name))
    .map((item, index) => ({
      _id: item.id,
      flags: { [SCOPE]: { [ITEM_FOLDER_FLAG]: new ForcedDeletion() } },
      ...(manual ? { sort: at + index } : {}),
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

/**
 * Whether the actor's Inventory has a manual order (someone dragged in it).
 * @param {Actor} actor
 * @returns {boolean}
 */
export function isManualOrder(actor) {
  return !!actor?.getFlag?.(SCOPE, MANUAL_ORDER_FLAG);
}

/**
 * A sort value after everything at one level of the Inventory: the top
 * (folders and loose gear) or one folder's items.
 * @param {Actor} actor
 * @param {string} [folderId]  "" for the top level.
 * @returns {number}
 */
export function endSort(actor, folderId = "") {
  const level = hasFolder(actor, folderId) ? folderId : "";
  let max = 0;
  if (!level) for (const f of inventoryFolders(actor)) max = Math.max(max, f.sort);
  for (const item of actor?.items ?? []) {
    if (item.type === "item" && folderOf(item) === level) max = Math.max(max, item.sort ?? 0);
  }
  return max + SORT_STEP;
}

/**
 * The Inventory's entries in the order shown: loose items and folders,
 * each folder with its items.
 *  - Default: both levels by name. Manual order: by `sort`, then name.
 *  - Name sort: by name at both levels (a folder by its own name), `dir`
 *    reversing both.
 *  - Quantity sort: folders keep their place; the loose items around them
 *    and each folder's items are sorted by quantity.
 * @param {Actor} actor
 * @param {Item[]} items  The gear listed (a Character's worn and Hotlisted
 *   gear isn't).
 * @param {{key: string, dir: 1|-1}|null} [sort]  The column sort, if on.
 * @returns {({kind: "item", item: Item}|{kind: "folder", id: string, name: string, sort: number, items: Item[]})[]}
 */
export function inventoryEntries(actor, items, sort = null) {
  const { loose, folders } = groupByFolder(actor, items);
  const top = [
    ...folders.map((f) => ({ kind: "folder", ...f })),
    ...loose.map((item) => ({ kind: "item", item })),
  ];
  const nameOf = (e) => (e.kind === "folder" ? e.name : e.item.name);
  const sortOf = (e) => (e.kind === "folder" ? e.sort : (e.item.sort ?? 0));
  const byName = (dir) => (a, b) => dir * compareNames(a.name, b.name);
  const quantity = (item) => Number(item.system?.quantity) || 0;
  const byQuantity = (dir) => (a, b) =>
    dir * (quantity(a) - quantity(b)) || compareNames(a.name, b.name);

  if (sort?.key === "name") {
    top.sort((a, b) => sort.dir * compareNames(nameOf(a), nameOf(b)));
    for (const f of folders) f.items.sort(byName(sort.dir));
    return top;
  }
  const manual = isManualOrder(actor);
  if (manual) top.sort((a, b) => sortOf(a) - sortOf(b) || compareNames(nameOf(a), nameOf(b)));
  else top.sort((a, b) => compareNames(nameOf(a), nameOf(b)));
  const inFolder = manual
    ? (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || compareNames(a.name, b.name)
    : byName(1);
  if (sort?.key === "quantity") {
    const slots = top.flatMap((e, i) => (e.kind === "item" ? [i] : []));
    const sorted = slots.map((i) => top[i].item).sort(byQuantity(sort.dir));
    slots.forEach((slot, n) => (top[slot] = { kind: "item", item: sorted[n] }));
    for (const f of folders) f.items.sort(byQuantity(sort.dir));
  } else {
    for (const f of folders) f.items.sort(inFolder);
  }
  return top;
}

/**
 * Move a folder or a loose or filed item within the Inventory (a drag),
 * starting from the order shown (`entries`, from inventoryEntries). That
 * order becomes the actor's manual order, with the move applied.
 *  - `{before: itemId}`: before that row; an item takes the row's folder,
 *    and a folder goes before the row's folder if it's in one.
 *  - `{folder: id}` (its header): an item at the end of the folder, a
 *    folder before it.
 *  - `{}` (free space): at the end of the top level, an item loose.
 * @param {Actor} actor
 * @param {ReturnType<typeof inventoryEntries>} entries
 * @param {{kind: "item"|"folder", id: string}} moving
 * @param {{before?: string, folder?: string}} target
 * @returns {Promise<boolean>}  Whether anything was written.
 */
export async function moveInventoryEntry(actor, entries, moving, target) {
  const top = entries.map((e) =>
    e.kind === "folder"
      ? { kind: "folder", id: e.id, items: e.items.map((i) => i.id) }
      : { kind: "item", id: e.item.id },
  );
  const folderHolding = (itemId) =>
    top.find((t) => t.kind === "folder" && t.items.includes(itemId));
  // Onto itself: nothing to do.
  if (moving.kind === "item" && target.before === moving.id) return false;
  if (moving.kind === "folder") {
    if (target.folder === moving.id) return false;
    if (target.before && folderHolding(target.before)?.id === moving.id) return false;
  }

  // Take it out of where it is.
  const index = top.findIndex((t) => t.kind === moving.kind && t.id === moving.id);
  let token = index >= 0 ? top.splice(index, 1)[0] : null;
  if (!token && moving.kind === "item") {
    const holder = folderHolding(moving.id);
    if (holder) {
      holder.items.splice(holder.items.indexOf(moving.id), 1);
      token = { kind: "item", id: moving.id };
    }
  }
  if (!token) return false;

  // Put it where it was dropped.
  const topIndexOf = (kind, id) => top.findIndex((t) => t.kind === kind && t.id === id);
  if (target.before) {
    const row = topIndexOf("item", target.before);
    const holder = folderHolding(target.before);
    if (row >= 0) top.splice(row, 0, token);
    else if (holder && moving.kind === "item")
      holder.items.splice(holder.items.indexOf(target.before), 0, moving.id);
    else if (holder) top.splice(top.indexOf(holder), 0, token);
    else top.push(token);
  } else if (target.folder) {
    const at = topIndexOf("folder", target.folder);
    if (at < 0) top.push(token);
    else if (moving.kind === "item") top[at].items.push(moving.id);
    else top.splice(at, 0, token);
  } else {
    top.push(token);
  }

  // Write the order: sort values a step apart at each level.
  const { ForcedDeletion } = foundry.data.operators;
  const updates = [];
  const folderSorts = new Map();
  const place = (id, sort, folder) => {
    const item = actor.items.get(id);
    if (!item) return;
    const update = {};
    if (item.sort !== sort) update.sort = sort;
    if ((item.getFlag(SCOPE, ITEM_FOLDER_FLAG) ?? "") !== folder) {
      update.flags = { [SCOPE]: { [ITEM_FOLDER_FLAG]: folder || new ForcedDeletion() } };
    }
    if (Object.keys(update).length) updates.push({ _id: id, ...update });
  };
  const placed = new Set();
  const levelSize = new Map([["", top.length]]);
  top.forEach((t, i) => {
    const sort = (i + 1) * SORT_STEP;
    placed.add(t.id);
    if (t.kind === "item") return place(t.id, sort, "");
    folderSorts.set(t.id, sort);
    levelSize.set(t.id, t.items.length);
    t.items.forEach((id, j) => {
      placed.add(id);
      place(id, (j + 1) * SORT_STEP, t.id);
    });
  });
  // On the first drag, gear not shown (a Character's worn and Hotlisted
  // gear) goes at the end of its level, where it'll be when it's back -
  // its old sort value means nothing in the new order.
  if (!isManualOrder(actor)) {
    for (const item of actor.items) {
      if (item.type !== "item" || placed.has(item.id)) continue;
      const folder = folderOf(item);
      const next = (levelSize.get(folder) ?? 0) + 1;
      levelSize.set(folder, next);
      place(item.id, next * SORT_STEP, folder);
    }
  }
  const folders = inventoryFolders(actor).map((f) => ({
    ...f,
    sort: folderSorts.get(f.id) ?? f.sort,
  }));
  await actor.update({
    [`flags.${SCOPE}.${FOLDERS_FLAG}`]: folders,
    [`flags.${SCOPE}.${MANUAL_ORDER_FLAG}`]: true,
  });
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  return true;
}
