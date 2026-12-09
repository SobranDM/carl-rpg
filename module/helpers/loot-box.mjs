import { generateLoot, lootItemData, partyRecipient, postLootCard } from "./loot.mjs";
import { askGM, registerAskHandler, tellUser } from "./chat-socket.mjs";
import { queueForActor } from "./actor-queue.mjs";
import { esc } from "./html.mjs";
import { formatList } from "./lists.mjs";
import { copyData } from "./packs.mjs";
import { stackOrCreate } from "./stacking.mjs";

/**
 * Treasure Chest (the `lootBox` Actor type, module/data/loot-box.mjs;
 * ruled 2026-12-02): found loot the party opens and shares out.
 *  - The GM prepares it (Prepare Contents: the Loot Forge, rolled for the
 *    party - its Skills, its average Stats) while it's closed and hidden.
 *  - Anyone who can see it opens it: its contents become Items in it and the
 *    reveal card is posted.
 *  - Then the party takes Items (by the Take link, or by dragging) and gold
 *    (an amount, or split evenly), as it decides among itself. Items move as
 *    they are - nothing is filled in for the taker.
 *
 * Players only hold Observer on a chest. Opening it and taking gold go
 * through the active GM (askGM), who re-checks the server-supplied sender;
 * taking an Item does too when the user can't write the chest, on the
 * socket channel below, told apart by the `action` field.
 */

const SOCKET = "system.carl-rpg";
const TAKE_ACTION = "takeLootItem";
const OPEN = "lootBoxOpen";
const TAKE_GOLD = "lootBoxTakeGold";
const SPLIT_GOLD = "lootBoxSplitGold";

/** Register once, from the `ready` hook (needs game.users/game.socket live). */
export function registerLootBoxSocket() {
  game.socket.on(SOCKET, async (payload, senderId) => {
    if (payload?.action !== TAKE_ACTION) return;
    if (!game.users.activeGM?.isSelf) return;
    // The server-supplied sender, not a client-claimed id - a player could
    // otherwise claim to be the GM and pass both permission checks below.
    const user = game.users.get(senderId);
    const item = await fromUuid(payload.itemUuid);
    const actor = await fromUuid(payload.actorUuid);
    if (!user || !item || !actor) return;
    // Re-check on the GM side: the relay must not let a player pull an item
    // off anything but an opened chest (e.g. another crawler they can
    // observe), pull from a chest they can't see, or push loot into someone
    // else's Character.
    if (!isLootBoxItem(item) || !(actor instanceof Actor)) return;
    if (!item.parent.system.opened) return;
    if (actor.uuid === item.parent.uuid) return;
    if (!item.parent.testUserPermission(user, "OBSERVER")) return;
    if (!actor.testUserPermission(user, "OWNER")) return;
    await moveLootItem(item, actor);
  });
}

/**
 * Is this a Treasure Chest?
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function isChest(actor) {
  return actor?.documentName === "Actor" && actor.type === "lootBox";
}

/**
 * Is this Item sitting in a Treasure Chest?
 * @param {Item} item
 * @returns {boolean}
 */
export function isLootBoxItem(item) {
  return isChest(item?.parent);
}

/**
 * Take one Item out of an opened chest and give it to an Actor.
 * @param {Item} item   An Item embedded in a chest.
 * @param {Actor} actor The receiving Actor; the current user must own it.
 * @returns {Promise<Item|null>} The new Item when moved locally; null when
 *   relayed to the GM, or refused.
 */
export async function takeLootItem(item, actor) {
  if (!isLootBoxItem(item) || !actor || actor.uuid === item.parent.uuid) return null;
  if (!actor.isOwner) {
    ui.notifications.warn(game.i18n.format("CARLRPG.LootBox.NotYourActor", { name: actor.name }));
    return null;
  }
  if (!item.parent.system.opened) {
    ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.NotOpen"));
    return null;
  }
  if (item.parent.isOwner) return moveLootItem(item, actor);
  if (!game.users.activeGM) {
    ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.NoGMOnline"));
    return null;
  }
  game.socket.emit(SOCKET, {
    action: TAKE_ACTION,
    itemUuid: item.uuid,
    actorUuid: actor.uuid,
  });
  return null;
}

/**
 * Delete from the chest first, then give it to the receiver: if two players
 * grab the same item at once, the second delete fails and stops there
 * instead of handing out a copy. It stacks onto a matching item the
 * receiver has (helpers/stacking.mjs, #44). If giving it fails, the item
 * goes back into the chest (same id) rather than being lost.
 * @param {Item} item
 * @param {Actor} actor
 * @returns {Promise<Item|null>}
 */
async function moveLootItem(item, actor) {
  const box = item.parent;
  const data = item.toObject();
  delete data._id;
  let deleted;
  try {
    deleted = await box.deleteEmbeddedDocuments("Item", [item.id]);
  } catch (err) {
    // Already taken (a double grab) - nothing to hand out.
    return null;
  }
  if (!deleted?.length) return null;
  let created;
  try {
    ({ item: created } = await stackOrCreate(actor, data));
  } catch (err) {
    console.error("CarlRPG | Treasure Chest: could not give the item, returning it", err);
  }
  if (!created) {
    await box.createEmbeddedDocuments("Item", [item.toObject()], { keepId: true });
    ui.notifications.warn(game.i18n.format("CARLRPG.LootBox.TakeFailed", { item: data.name }));
    return null;
  }
  ChatMessage.create({
    content: game.i18n.format("CARLRPG.LootBox.Taken", {
      actor: esc(actor.name),
      item: esc(data.name),
      box: esc(box.name),
    }),
    speaker: ChatMessage.getSpeaker({ actor }),
  });
  return created ?? null;
}

/* -------------------------------------------------- */
/*  Preparing (GM)                                    */
/* -------------------------------------------------- */

/**
 * Roll a chest's contents: `crawlers` boxes' worth at its tier and theme,
 * filled in for the party (partyRecipient), gold and entries together.
 * @param {Actor} chest
 * @param {{tierKey?: string}} [options]  tierKey: the tier to roll at (the
 *   Loot Forge's, if the GM changed it there); default the chest's.
 * @returns {Promise<{tierKey: string, theme: string, gold: number, entries: object[]}|null>}
 */
export async function rollChestContents(chest, { tierKey = chest.system.tier } = {}) {
  const tier = tierKey;
  const { theme } = chest.system;
  const recipient = partyRecipient();
  const draft = { tierKey: tier, theme, gold: 0, entries: [] };
  for (let i = 0; i < chest.system.crawlers; i++) {
    const loot = await generateLoot(tier, { recipient, theme });
    if (!loot) return null;
    draft.gold += loot.gold;
    draft.entries.push(...loot.entries);
  }
  return draft;
}

/**
 * A closed chest's contents as a LootDraft for the Loot Forge: what's in
 * it, or - nothing yet - a fresh roll.
 * @param {Actor} chest
 * @returns {Promise<object|null>}
 */
export async function chestDraftForForge(chest) {
  const sys = chest.system;
  if (sys.entries.length || sys.gold) {
    return {
      tierKey: sys.contentsTier || sys.tier,
      theme: sys.theme,
      gold: sys.gold,
      entries: foundry.utils.deepClone(sys.entries),
    };
  }
  return rollChestContents(chest);
}

/**
 * Store a LootDraft as a closed chest's contents (GM); the draft's tier
 * becomes the chest's, and the contents' (`contentsTier`: what opening it
 * labels them, even if the chest's Tier is changed after). Refused once the
 * chest is open - a Loot Forge left open while the party opened it and took
 * the gold would otherwise put it all back.
 * @param {Actor} chest
 * @param {{tierKey: string, gold?: number, entries: object[]}} draft
 * @returns {Promise<Actor|null>}
 */
export async function prepareChest(chest, draft) {
  if (chest.system.opened) {
    ui.notifications.warn(game.i18n.format("CARLRPG.LootBox.AlreadyOpened", { name: chest.name }));
    return null;
  }
  return chest.update({
    "system.tier": draft.tierKey,
    "system.contentsTier": draft.tierKey,
    "system.gold": Math.max(0, Math.floor(Number(draft.gold) || 0)),
    "system.entries": draft.entries,
  });
}

/**
 * Put an Item into a closed chest's contents (the GM dropping one on it):
 * an entry, made into an Item when it's opened. It keeps a copy of the
 * Item as dropped (`data`), so the chest still opens if the original is
 * later used up, moved or deleted; an owned one keeps its own compendium
 * source. (Entries from before 0.8.6 hold only the uuid.)
 * @param {Actor} chest
 * @param {Item} item
 * @returns {Promise<Actor>}
 */
export function addChestEntry(chest, item) {
  if (item?.type === "box") return Promise.resolve(chest);
  const quantity = Math.max(1, Math.floor(Number(item.system?.quantity) || 1));
  const data = copyData(item);
  const source = item.parent ? item._stats?.compendiumSource : null;
  if (source) data._stats.compendiumSource = source;
  return chest.update({
    // The first thing in an empty chest sets its contents' tier.
    "system.contentsTier": chest.system.entries.length
      ? chest.system.contentsTier || chest.system.tier
      : chest.system.tier,
    "system.entries": [
      ...chest.system.entries,
      { kind: "item", uuid: item.uuid, name: item.name, img: item.img, quantity, data },
    ],
  });
}

/**
 * Close an emptied chest again (GM), so it can be prepared and hidden anew;
 * its gold stays, as the prepared gold. Refused while it still holds Items -
 * they're made already, and contents are prepared, not made, while closed.
 * @param {Actor} chest
 * @returns {Promise<boolean>}  Closed.
 */
export async function closeChest(chest) {
  if (!game.user.isGM || !isChest(chest) || !chest.system.opened) return false;
  if (chest.items.size) {
    ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.CloseNotEmpty"));
    return false;
  }
  await chest.update({ "system.opened": false, "system.entries": [], "system.contentsTier": "" });
  return true;
}

/* -------------------------------------------------- */
/*  Opening and gold (anyone; written by the GM)      */
/* -------------------------------------------------- */

/** Who's doing it, for a card: the user's Character, or the user. */
function whoFor(user) {
  return user?.character?.name ?? user?.name ?? "";
}

/**
 * Open a chest: ask the GM, who makes its contents Items and posts the card.
 * @param {Actor} chest
 * @returns {Promise<boolean>}  Opened.
 */
export async function openChest(chest) {
  if (!isChest(chest) || chest.system.opened) return false;
  return !!(await askGM(OPEN, { chestUuid: chest.uuid }));
}

/**
 * Take gold from an opened chest's pile into a Character.
 * @param {Actor} chest
 * @param {Actor} actor  A Character the user owns.
 * @param {number} amount  At most the pile.
 * @returns {Promise<number>}  The gold taken.
 */
export async function takeChestGold(chest, actor, amount) {
  if (!isChest(chest) || !actor) return 0;
  return (await askGM(TAKE_GOLD, { chestUuid: chest.uuid, actorUuid: actor.uuid, amount })) ?? 0;
}

/**
 * Split an opened chest's gold evenly between Characters; what doesn't
 * divide stays in the pile.
 * @param {Actor} chest
 * @param {Actor[]} actors  Characters.
 * @returns {Promise<number>}  Each one's share.
 */
export async function splitChestGold(chest, actors) {
  if (!isChest(chest) || !actors?.length) return 0;
  return (
    (await askGM(SPLIT_GOLD, {
      chestUuid: chest.uuid,
      actorUuids: actors.map((a) => a.uuid),
    })) ?? 0
  );
}

/** The chest a relayed question names, if `user` can see it. */
async function chestFor(chestUuid, user) {
  const chest = await fromUuid(String(chestUuid ?? ""));
  if (!isChest(chest) || !user || !chest.testUserPermission(user, "OBSERVER")) return null;
  return chest;
}

/** A Character that can hold gold. */
const holdsGold = (actor) =>
  actor instanceof Actor &&
  actor.type === "character" &&
  foundry.utils.hasProperty(actor.system ?? {}, "details.gold");

/**
 * Open a chest (the GM's side). Runs in the chest's queue and checks it's
 * still closed, so it can't be opened twice. If anything in it can't be
 * found (a dropped item deleted since), nothing happens and it stays closed.
 */
registerAskHandler(OPEN, async ({ chestUuid } = {}, user) => {
  const chest = await chestFor(chestUuid, user);
  if (!chest) return false;
  return queueForActor(chest.uuid, async () => {
    if (chest.system.opened) return false;
    const sys = chest.system;
    // The tier the contents were rolled at, not a Tier changed since.
    const tierKey = sys.contentsTier || sys.tier;
    const draft = {
      tierKey,
      gold: sys.gold,
      entries: foundry.utils.deepClone(sys.entries),
    };
    const itemData = await lootItemData(draft);
    const missing = () => {
      tellUser(user, "CARLRPG.LootBox.MissingContents", { name: chest.name });
      if (!user?.isSelf) tellUser(null, "CARLRPG.LootBox.MissingContents", { name: chest.name });
      return false;
    };
    if (itemData.length !== draft.entries.length) return missing();
    for (const data of itemData) {
      foundry.utils.setProperty(data, "flags.carl-rpg.lootTier", tierKey);
    }
    // All of it or none: anything that couldn't be made (an item the chest
    // can't hold) is taken back out, and the chest stays closed.
    if (itemData.length) {
      const created = (await chest.createEmbeddedDocuments("Item", itemData)) ?? [];
      if (created.length !== itemData.length) {
        if (created.length) {
          await chest.deleteEmbeddedDocuments(
            "Item",
            created.map((i) => i.id),
          );
        }
        return missing();
      }
    }
    await chest.update({ "system.opened": true, "system.entries": [], "system.contentsTier": "" });
    await postLootCard(draft, {
      title: game.i18n.format("CARLRPG.LootBox.OpenedTitle", {
        name: whoFor(user),
        chest: chest.name,
      }),
    });
    return true;
  });
});

/**
 * Add gold to a Character (negative takes it back), or false if the write
 * failed.
 * @param {Actor} actor
 * @param {number} gold
 * @returns {Promise<boolean>}
 */
async function addGold(actor, gold) {
  try {
    await actor.update({ "system.details.gold": (actor.system.details.gold ?? 0) + gold });
    return true;
  } catch (err) {
    console.error(`CarlRPG | Treasure Chest: couldn't change ${actor.name}'s gold`, err);
    return false;
  }
}

/**
 * Take gold off the chest's pile once it's been paid out; if that fails, the
 * payments are taken back, so gold is never lost or doubled.
 * @param {Actor} chest
 * @param {number} gold  The total paid out.
 * @param {{actor: Actor, gold: number}[]} paid
 * @returns {Promise<boolean>}
 */
async function debitChest(chest, gold, paid) {
  try {
    await chest.update({ "system.gold": chest.system.gold - gold });
    return true;
  } catch (err) {
    console.error(`CarlRPG | Treasure Chest: couldn't take gold off ${chest.name}`, err);
    for (const p of paid) await addGold(p.actor, -p.gold);
    return false;
  }
}

/**
 * Take gold (the GM's side): clamped to the pile, in the chest's queue. The
 * Character is paid first, then the pile goes down (debitChest).
 */
registerAskHandler(TAKE_GOLD, async ({ chestUuid, actorUuid, amount } = {}, user) => {
  const chest = await chestFor(chestUuid, user);
  const actor = await fromUuid(String(actorUuid ?? ""));
  if (!chest || !holdsGold(actor) || !actor.testUserPermission(user, "OWNER")) return 0;
  return queueForActor(chest.uuid, async () => {
    if (!chest.system.opened) return 0;
    const gold = Math.min(chest.system.gold, Math.max(0, Math.floor(Number(amount) || 0)));
    if (!gold) return 0;
    if (!(await addGold(actor, gold))) return 0;
    if (!(await debitChest(chest, gold, [{ actor, gold }]))) return 0;
    await ChatMessage.create({
      content: game.i18n.format("CARLRPG.LootBox.GoldTaken", {
        actor: esc(actor.name),
        gold,
        box: esc(chest.name),
      }),
      speaker: ChatMessage.getSpeaker({ actor }),
    });
    return gold;
  });
});

/**
 * Split the gold (the GM's side): an equal share each, rounded down, to
 * Characters only; the rest stays in the pile. Each one is paid first; one
 * that can't be paid is left out, and the pile only goes down by what was
 * paid (debitChest).
 */
registerAskHandler(SPLIT_GOLD, async ({ chestUuid, actorUuids } = {}, user) => {
  const chest = await chestFor(chestUuid, user);
  if (!chest || !Array.isArray(actorUuids)) return 0;
  const actors = [];
  for (const uuid of new Set(actorUuids.map(String))) {
    const actor = await fromUuid(uuid);
    // Any Character: sharing out is giving, and the picker only lists the
    // ones the user can see.
    if (holdsGold(actor)) actors.push(actor);
  }
  if (!actors.length) return 0;
  return queueForActor(chest.uuid, async () => {
    if (!chest.system.opened) return 0;
    const share = Math.floor(chest.system.gold / actors.length);
    if (!share) return 0;
    const paid = [];
    for (const actor of actors) {
      if (await addGold(actor, share)) paid.push({ actor, gold: share });
    }
    if (!paid.length) return 0;
    if (!(await debitChest(chest, share * paid.length, paid))) return 0;
    const left = chest.system.gold;
    const lines = [
      game.i18n.format("CARLRPG.LootBox.GoldSplit", {
        gold: share * paid.length,
        box: esc(chest.name),
        names: formatList(paid.map((p) => esc(p.actor.name))),
        share,
      }),
    ];
    if (left) lines.push(game.i18n.format("CARLRPG.LootBox.GoldLeft", { gold: left }));
    await ChatMessage.create({ content: lines.map((l) => `<p>${l}</p>`).join("") });
    return share;
  });
});
