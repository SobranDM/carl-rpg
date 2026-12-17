/**
 * Identical gear stacks (#44, ruled 2026-12-07): an item that lands on an
 * actor - out of an opened Box, taken from a Treasure Chest, dropped on a
 * sheet from the sidebar, a compendium or another actor - adds its quantity
 * to a matching item already there instead of making a second entry.
 *
 * Matching: both gear (type "item"), the same name and image, and `system`
 * the same apart from `quantity` and `equipped`. Flags and sort don't count
 * (a chest's items carry `flags.carl-rpg.lootTier`). So a magic item (its
 * enchantments are in its system data), a damaged Shield or a light with
 * less fuel only stacks with one just like it. An item with Active Effects
 * never stacks. The target is never one worn on the Equipment Doll; a
 * Hotlisted stack is fine (up to 999 of an item share a Hotlist slot,
 * p.~111), though a loose one is preferred.
 */

/** System fields that don't make two items different. */
const IGNORED_FIELDS = ["quantity", "equipped"];

/** An item's system data, without the fields that don't matter here. */
function comparable(system) {
  const copy = foundry.utils.deepClone(system ?? {});
  for (const key of IGNORED_FIELDS) delete copy[key];
  return copy;
}

/** Item data as it would be stored: defaults filled in, as an Item's source. */
function storedForm(data) {
  try {
    return new CONFIG.Item.documentClass(foundry.utils.deepClone(data)).toObject();
  } catch (err) {
    return null;
  }
}

/** Worn on the Equipment Doll (a gear, accessory or tattoo slot), or equipped. */
function isWorn(actor, item) {
  const { gearSlots, accessories, tattoos } = actor.system ?? {};
  return (
    !!item.system.equipped ||
    Object.values(gearSlots ?? {}).includes(item.id) ||
    (accessories ?? []).includes(item.id) ||
    (tattoos ?? []).includes(item.id)
  );
}

/**
 * The item on this actor that incoming item data would stack onto, if any.
 * @param {Actor} actor
 * @param {object} data  Item data (toObject() or compendium data).
 * @returns {Item|null}
 */
export function findStack(actor, data) {
  if (!actor || data?.type !== "item") return null;
  if ((data.effects ?? []).length) return null;
  const incoming = storedForm(data);
  if (!incoming) return null;
  const want = comparable(incoming.system);
  const matches = actor.items.filter(
    (item) =>
      item.type === "item" &&
      item.name === incoming.name &&
      item.img === incoming.img &&
      !item.effects.size &&
      !isWorn(actor, item) &&
      foundry.utils.objectsEqual(comparable(item._source.system), want),
  );
  if (!matches.length) return null;
  const hotlist = actor.system?.hotlist ?? [];
  return matches.find((item) => !hotlist.includes(item.id)) ?? matches[0];
}

/** How many an item's data holds (at least 1). */
export function quantityOf(data) {
  return Math.max(1, Math.floor(Number(data?.system?.quantity) || 1));
}

/**
 * Add an item to an actor: onto a matching stack, else as a new item.
 * @param {Actor} actor
 * @param {object} data  Item data.
 * @param {object} [createOptions]  For a new item (keepId, ...).
 * @returns {Promise<{item: Item|null, stacked: boolean, added: number}>}
 *   added: the quantity this added to an existing stack (0 when created).
 */
export async function stackOrCreate(actor, data, createOptions = {}) {
  const stack = findStack(actor, data);
  if (stack) {
    const added = quantityOf(data);
    const had = Math.max(0, Math.floor(Number(stack.system.quantity) || 0));
    await stack.update({ "system.quantity": had + added });
    return { item: stack, stacked: true, added };
  }
  const [item] = (await actor.createEmbeddedDocuments("Item", [data], createOptions)) ?? [];
  return { item: item ?? null, stacked: false, added: 0 };
}

/**
 * Take back what stackOrCreate added (a failed move): the quantity off the
 * stack, or the new item deleted.
 * @param {{item: Item|null, stacked: boolean, added: number}} result
 * @returns {Promise<void>}
 */
export async function undoStackOrCreate(result) {
  const item = result?.item;
  if (!item?.parent?.items.has(item.id)) return;
  if (!result.stacked) {
    await item.delete();
    return;
  }
  const left = (Number(item.system.quantity) || 0) - result.added;
  if (left > 0) await item.update({ "system.quantity": left });
  else await item.delete();
}
