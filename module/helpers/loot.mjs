import { createCardMessage } from "../chat/chat-card.mjs";
import { copyData, overridableTable } from "./packs.mjs";
import { currentFloor } from "./floor.mjs";
import { esc } from "./html.mjs";
import { stackOrCreate, undoStackOrCreate } from "./stacking.mjs";
import { changeEntry } from "../pdf-import/shared.mjs";
import { enchantmentKind, itemTypeKind, lootRowQuantity, lootRowSpecial } from "./enchantments.mjs";

/** Table 38's name (Randomized Magic Items, p.219). */
const ITEM_TYPE_TABLE_NAME = "Item Type";
/** Table 39: a weapon's enchantments (a Weapon Box's magic item). */
const WEAPON_EFFECTS_TABLE_NAME = "Enchanted Mundane Item or Weapon";

/* -------------------------------------------- */
/*  The loot generator (0.8.0)                  */
/* -------------------------------------------- */

/**
 * What a loot box holds, rolled (docs/loot-and-achievements.md; Loot,
 * pp.215-220). One draft serves every way loot is made - the GM Toolbox's
 * Roll Loot, a Box item's contents, opening a box, a Treasure Chest:
 *
 * LootDraft = {tierKey, gold, entries: LootEntry[]}, where a LootEntry is
 *  - {kind: "item", uuid, name, img, quantity, data?}: a compendium or world
 *    item (`data`: a copy of it, kept by a chest - loot-box.mjs addChestEntry);
 *  - {kind: "spellScroll"|"spellbook", spellUuid, spellName, rank, img}: of a
 *    random Spell (Table 27);
 *  - {kind: "text", name, img, quantity, description}: a table row naming
 *    no item - a simple item of that name, its description the row's;
 *  - {kind: "magic", ...}: a magic item draft (generateMagicDraft).
 * Turned into Item data by lootItemData. Tables are read by name: the
 * world's own copy first, then the world's compendiums, then the system's
 * (packs.mjs overridableTable), so a GM's edits win.
 */

/**
 * A loot Roll Table by name (Random Spells, the magic item's Tables 38-42):
 * the world's own copy first, then the world's compendiums, then the
 * system's (packs.mjs overridableTable; ruled 2026-12-04, as for the box
 * tables and character creation's).
 * @param {string} name
 * @returns {Promise<RollTable|null>}
 */
export function lootTable(name) {
  return overridableTable(name);
}

/**
 * A box-contents Roll Table by name ("Bronze Box: Mundane"): the world's own
 * first, then the world's compendiums (the first one the world lists - the
 * order they were made, not the sidebar's),
 * then the system's (ruled 2026-11-20). What a box holds besides its magic
 * item is our own call, not the book's, so a GM who imports one of these
 * tables into the world or a compendium of their own and changes it gets
 * theirs. The same lookup as lootTable.
 * @param {string} name
 * @returns {Promise<RollTable|null>}
 */
export function boxTable(name) {
  return overridableTable(name);
}

/** A tier key as the tables name it ("bronze" -> "Bronze"). */
function tierName(tierKey) {
  return tierKey.charAt(0).toUpperCase() + tierKey.slice(1);
}

/**
 * The table names a box's draw from `slot` ("Mundane", "Consumables",
 * "Weak Magic") tries, first found wins (ruled 2026-11-27): a themed box
 * ("Bronze Goblin Box", reward-text.mjs boxTheme) tries "Bronze Goblin Box:
 * Mundane", then "Goblin Box: Mundane" - each also with the theme's "'s"
 * added or dropped ("Crafter" / "Crafter's") - then the tier's own "Bronze
 * Box: Mundane". Each name is looked up as boxTable does (the world's own,
 * a world compendium's, then the system's), so a GM's copy of a themed
 * table wins over the system's. No theme, or one with no table: the
 * tier's.
 * @param {string} tierKey
 * @param {string} theme  "" for none.
 * @param {string} slot
 * @returns {string[]}
 */
export function boxTableNames(tierKey, theme, slot) {
  const tier = tierName(tierKey);
  const names = [];
  const t = String(theme ?? "").trim();
  if (t) {
    const toggled = /'s$/i.test(t) ? t.slice(0, -2) : `${t}'s`;
    for (const name of [t, toggled]) names.push(`${tier} ${name} Box: ${slot}`);
    for (const name of [t, toggled]) names.push(`${name} Box: ${slot}`);
  }
  names.push(`${tier} Box: ${slot}`);
  return names;
}

/**
 * The table a box's draw from `slot` uses: the first of boxTableNames
 * that's found.
 * @param {string} tierKey
 * @param {string} theme
 * @param {string} slot
 * @returns {Promise<RollTable|null>}
 */
export async function boxTableFor(tierKey, theme, slot) {
  for (const name of boxTableNames(tierKey, theme, slot)) {
    const table = await boxTable(name);
    if (table) return table;
  }
  return null;
}

/**
 * A number, or a Roll formula's total; "" or none is 0.
 * @param {number|string|null|undefined} formula
 * @returns {Promise<number>}
 */
async function rollTotal(formula) {
  if (typeof formula === "number") return formula;
  if (!formula) return 0;
  const roll = await new Roll(String(formula)).evaluate({ allowInteractive: false });
  return Math.max(0, Math.floor(roll.total));
}

/** A whole number in {min, max}, both included. */
function randomIn({ min, max }) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** A random member of a list, or null for an empty one. */
function pickFrom(list) {
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

/**
 * Roll a box's contents - the book's shape (p.216, ruled 2026-11-27): one
 * item, "a consumable or two", plus gold. Bronze's one item is its mundane
 * item (p.219: "Bronze: No rolls, item is mundane"), which a weak magic item
 * replaces `weakMagicChance` of the time; from Silver up it's the magic
 * item. A themed box draws from its theme's tables where there are some
 * (boxTableNames).
 * @param {string} tierKey  A key into CONFIG.CARLRPG.lootBoxTiers.
 * @param {{recipient?: Actor|null, floor?: number, theme?: string}} [options]
 *   recipient: whose box it is - a magic item's percentage Stat and Skill
 *   are worked out for them (autofillMagicDraft). floor: on the First
 *   Floor a box holds no gold (#54). theme: the box's
 *   (reward-text.mjs boxTheme of its title), "" for none.
 * @returns {Promise<{tierKey: string, theme: string, gold: number, entries: object[]}|null>}
 *   Null for an unknown tier.
 */
export async function generateLoot(
  tierKey,
  { recipient = null, floor = currentFloor(), theme = "" } = {},
) {
  const tier = CONFIG.CARLRPG.lootBoxTiers[tierKey];
  if (!tier) return null;
  const ctx = { tierKey, recipient, floor };
  const entries = [];
  const tables = new Map();
  const tableFor = async (slot) => {
    if (!tables.has(slot)) tables.set(slot, await boxTableFor(tierKey, theme, slot));
    return tables.get(slot);
  };
  const drawFrom = async (table) => {
    const { results } = await table.roll({ recursive: false });
    for (const result of results) {
      const entry = await rowEntry(result, ctx);
      if (entry) entries.push(entry);
    }
  };
  // No gold on the First Floor, the same as its Mobs (p.22; ruled
  // 2026-12-17 for boxes, #54).
  const gold = Number(floor) <= 1 ? 0 : await rollTotal(tier.gold);
  const mundane = await rollTotal(tier.mundane);
  for (let i = 0; i < mundane; i++) {
    // A weak magic item instead of the mundane one, not as well.
    const weak = tier.weakMagicChance && Math.random() < tier.weakMagicChance;
    const table = (weak ? await tableFor("Weak Magic") : null) ?? (await tableFor("Mundane"));
    if (table) await drawFrom(table);
  }
  const consumables = await rollTotal(tier.consumables);
  const consumableTable = consumables > 0 ? await tableFor("Consumables") : null;
  for (let i = 0; consumableTable && i < consumables; i++) await drawFrom(consumableTable);
  // A Weapon Box's magic item is a weapon from its own table, enchanted
  // (ruled 2026-11-27); with no weapon to draw, it's any magic item.
  const weaponBox = isWeaponTheme(theme);
  for (let i = 0; i < (tier.magicItems ?? 0); i++) {
    const base = weaponBox ? await drawWeaponBase(tierKey, theme) : null;
    const magic = await generateMagicDraft(tierKey, { recipient, floor, base });
    if (magic) entries.push(magic);
  }
  return { tierKey, theme: String(theme ?? ""), gold, entries };
}

/**
 * Whether a box's theme is Weapon ("Silver Weapon Box"), whose magic item
 * is built on a weapon (generateLoot).
 * @param {string} theme
 * @returns {boolean}
 */
export function isWeaponTheme(theme) {
  return /^weapons?$/i.test(String(theme ?? "").trim());
}

/**
 * A weapon to build a Weapon Box's magic item on: drawn from the box's
 * Mundane table (boxTableFor - "Weapon Box: Mundane", or the GM's copy),
 * keeping only linked Items with a weapon Skill. A few tries, then none.
 * @param {string} tierKey
 * @param {string} theme
 * @returns {Promise<object|null>}  A base for generateMagicDraft.
 */
export async function drawWeaponBase(tierKey, theme) {
  const table = await boxTableFor(tierKey, theme, "Mundane");
  if (!table) return null;
  for (let tries = 0; tries < 5; tries++) {
    const { results } = await table.roll({ recursive: false });
    for (const result of results) {
      if (result.type !== "document" || !result.documentUuid) continue;
      const doc = await fromUuid(result.documentUuid);
      if (doc?.documentName === "Item" && doc.system?.weaponSkill) return weaponBase(doc);
    }
  }
  return null;
}

/**
 * A weapon Item as the base of a magic item: what makes it that weapon.
 * @param {Item} doc
 * @returns {object}
 */
function weaponBase(doc) {
  const sys = doc.system;
  return {
    uuid: doc.uuid,
    name: doc.name,
    img: doc.img,
    description: sys.description ?? "",
    weaponSkill: sys.weaponSkill,
    twoHanded: !!sys.twoHanded,
    armorPiercing: !!sys.armorPiercing,
    targetEffects: foundry.utils.deepClone(doc._source?.system?.targetEffects ?? []),
  };
}

/**
 * A rolled magic weapon's base, again, from the draft itself (the Loot
 * Forge's Reroll Item): the same weapon, with what the GM has changed on it.
 * @param {object} entry  A magic draft.
 * @returns {object|null}  Null when it wasn't built on a weapon.
 */
export function baseOfDraft(entry) {
  if (!entry?.base?.name) return null;
  return {
    uuid: entry.base.uuid ?? "",
    name: entry.base.name,
    img: entry.img ?? "",
    description: entry.description ?? "",
    weaponSkill: entry.weaponSkill ?? "",
    twoHanded: !!entry.twoHanded,
    armorPiercing: !!entry.armorPiercing,
    targetEffects: foundry.utils.deepClone(entry.targetEffects ?? []),
  };
}

/**
 * One rolled table row as a LootEntry: its name's quantity ("Torch ×10",
 * "Bandages (1d6)"), and the rows that roll something - a Spell Scroll or
 * Spellbook of a random Spell, or a Magic Item (helpers/enchantments.mjs
 * lootRowSpecial).
 * @param {TableResult} result
 * @param {{tierKey: string, recipient: Actor|null, floor: number}} ctx
 * @returns {Promise<object|null>}
 */
async function rowEntry(result, ctx) {
  const { name, quantity } = lootRowQuantity(result.name);
  const special = lootRowSpecial(name);
  if (special === "magicItem") return generateMagicDraft(ctx.tierKey, ctx);
  if (special) return spellEntry(special, ctx.tierKey);
  const count = Math.max(1, await rollTotal(quantity));
  if (result.type === "document" && result.documentUuid) {
    return { kind: "item", uuid: result.documentUuid, name, img: result.img, quantity: count };
  }
  // A text row is a simple item of that name; the row's description, if
  // any, becomes the item's (a mundane item with nothing to track, ruled
  // 2026-11-27).
  return {
    kind: "text",
    name,
    img: result.img || "icons/svg/item-bag.svg",
    quantity: count,
    description: result.description ?? "",
  };
}

/**
 * A Spell Scroll or Spellbook of a random Spell (Table 27, Random Spells) at
 * the tier's Spell Rank.
 * @param {"spellScroll"|"spellbook"} kind
 * @param {string} tierKey
 * @returns {Promise<object|null>}
 */
async function spellEntry(kind, tierKey) {
  const spell = await randomSpell();
  if (!spell) return null;
  const rank = Math.max(1, await rollTotal(CONFIG.CARLRPG.lootBoxTiers[tierKey].spellRank));
  const img =
    kind === "spellScroll"
      ? "icons/sundries/scrolls/scroll-bound-blue-red.webp"
      : "icons/sundries/books/book-backed-wood-tan.webp";
  return { kind, spellUuid: spell.uuid, spellName: spell.name, rank, img };
}

/**
 * A random Spell from Table 27 (Random Spells).
 * @returns {Promise<{uuid: string, name: string}|null>}
 */
async function randomSpell() {
  const table = await lootTable("Random Spells");
  if (!table) return null;
  const { results } = await table.roll({ recursive: false });
  const linked = results.find((r) => r.type === "document" && r.documentUuid);
  return linked ? { uuid: linked.documentUuid, name: linked.name } : null;
}

/**
 * Roll a magic item (Randomized Magic Items, pp.219-220): Item Type (Table
 * 38), then its effect table (39-41) the tier's number of times - stopping
 * at Something Unique (Table 42), which is stronger for each roll it cut
 * short. Each effect becomes a typed enchantment
 * (helpers/enchantments.mjs enchantmentKind), then filled in
 * (autofillMagicDraft).
 * On a weapon (`base`, a Weapon Box's): no Item Type roll - its effects come
 * from Table 39, Enchanted Mundane Item or Weapon - and the item is that
 * weapon, named for it ("Enchanted Pool Cue of the...").
 * @param {string} tierKey
 * @param {{recipient?: Actor|null, floor?: number, base?: object|null}} [options]
 * @returns {Promise<object|null>}  A magic draft:
 *   {kind: "magic", tierKey, itemType: "mundane"|"clothing"|"accessory", typeLabel,
 *    enchantments: {kind, text, value?, target?, percent?, multiplier?}[], name, slots, accessoryKind}.
 *   Null for a tier with no rolls (Bronze) or missing tables.
 */
export async function generateMagicDraft(
  tierKey,
  { recipient = null, floor = currentFloor(), base = null } = {},
) {
  const tier = CONFIG.CARLRPG.lootBoxTiers[tierKey];
  if (!tier?.rolls) return null;
  let typeLabel = "";
  let effects = null;
  if (base) {
    effects = await lootTable(WEAPON_EFFECTS_TABLE_NAME);
    typeLabel = effects?.name ?? "";
  } else {
    const itemTypeTable = await lootTable(ITEM_TYPE_TABLE_NAME);
    if (!itemTypeTable) return null;
    const { results } = await itemTypeTable.roll({ recursive: false });
    typeLabel = results.find((r) => r.type === "text")?.name ?? "";
    const link = results.find((r) => r.type === "document")?.documentUuid;
    const linked = link ? await fromUuid(link) : null;
    // The world's own copy of the effect table, if the GM made one.
    effects = linked ? ((await lootTable(linked.name)) ?? linked) : null;
  }
  if (!effects) return null;

  const enchantments = [];
  for (let i = 1; i <= tier.rolls; i++) {
    const rolled = (await effects.roll({ recursive: false })).results;
    const unique = rolled.find((r) => r.type === "document" && r.documentUuid);
    if (unique) {
      const uniqueTable =
        (await lootTable((await fromUuid(unique.documentUuid))?.name ?? "")) ??
        (await fromUuid(unique.documentUuid));
      const text = uniqueTable
        ? ((await uniqueTable.roll({ recursive: false })).results[0]?.name ?? "")
        : "";
      enchantments.push({ kind: "unique", text, multiplier: uniqueMultiplier(tier.rolls, i) });
      break;
    }
    const text = rolled.find((r) => r.type === "text")?.name ?? "";
    enchantments.push({ kind: enchantmentKind(text), text });
  }
  const draft = {
    kind: "magic",
    tierKey,
    itemType: itemTypeKind(typeLabel),
    typeLabel,
    effectsTable: effects.name,
    enchantments,
    name: "",
    slots: [],
    accessoryKind: "",
  };
  if (base) {
    Object.assign(draft, {
      base: { uuid: base.uuid ?? "", name: base.name },
      name: magicItemName(tierKey, base.name),
      slots: ["held"],
      img: base.img ?? "",
      description: base.description ?? "",
      weaponSkill: base.weaponSkill,
      twoHanded: !!base.twoHanded,
      armorPiercing: !!base.armorPiercing,
      targetEffects: foundry.utils.deepClone(base.targetEffects ?? []),
    });
  }
  return autofillMagicDraft(draft, { recipient, floor });
}

/**
 * The thing a rolled magic item is (CONFIG.CARLRPG.magicItemNames.things):
 * for Clothing a body slot first, then a thing worn there, so a long list
 * of hats doesn't crowd out the boots; anything else straight from its list.
 * @param {string} itemType  "mundane", "clothing" or "accessory".
 * @param {Record<string, {name: string, slot: string}[]>} things
 * @returns {{name: string, slot: string, accessoryKind?: string}}
 */
export function pickMagicThing(itemType, things) {
  const list = things[itemType] ?? things.mundane;
  if (itemType !== "clothing") return pickFrom(list);
  const slot = pickFrom([...new Set(list.map((t) => t.slot))]);
  return pickFrom(list.filter((t) => t.slot === slot));
}

/**
 * How powerful a Something Unique is (p.220): "Stop rolling when you roll
 * 'Something Unique'... extra powerful for each roll you missed out on" -
 * this roll and every one skipped. On the first of a Platinum item's three
 * rolls it's x3; on the last roll (or an item's only one), x1.
 * @param {number} rolls  The item's rolls (its tier's).
 * @param {number} rollNumber  Which roll it came up on, from 1.
 * @returns {number}
 */
export function uniqueMultiplier(rolls, rollNumber) {
  return Math.max(1, rolls - rollNumber + 1);
}

/**
 * Fill in a magic draft's choices so it can be handed out as it is (ruled
 * 2026-11-19: auto-filled, the GM edits after): each X in the tier's range
 * (p.220); a Stat, a Skill the recipient owns, an uncommon damage type
 * (Table 10) - a repeat goes to a different one (p.219); a Passive Skill's
 * Rank is the Floor; an Inherent Spell is a random Spell at the Skill X;
 * a name and where it's worn (CONFIG.CARLRPG.magicItemNames). A percentage
 * Stat is worked out from the recipient's Stat, rounded down (p.220); with
 * no recipient it stays a percentage for the GM to set. The recipient can be
 * the whole party instead (partyRecipient: a Treasure Chest's loot). Choices
 * already made are kept.
 * @param {object} draft  A magic draft (changed in place).
 * @param {{recipient?: Actor|null, floor?: number}} [options]
 * @returns {Promise<object>}  The draft.
 */
export async function autofillMagicDraft(draft, { recipient = null, floor = currentFloor() } = {}) {
  const tier = CONFIG.CARLRPG.lootBoxTiers[draft.tierKey];
  const used = { stat: new Set(), skill: new Set(), resistance: new Set() };
  for (const e of draft.enchantments) if (e.target) used[e.kind]?.add(e.target);
  const fresh = (kind, list) => {
    const choice = pickFrom(list.filter((x) => !used[kind].has(x))) ?? pickFrom(list);
    if (choice) used[kind].add(choice);
    return choice ?? "";
  };
  const ownSkills = recipient
    ? recipient.items
        .filter((i) => i.type === "skill" && i.system.category !== "passive")
        .map((i) => i.name)
    : [];
  for (const e of draft.enchantments) {
    switch (e.kind) {
      case "stat":
        e.target ||= fresh("stat", Object.keys(CONFIG.CARLRPG.stats));
        if (e.value === undefined || e.value === null)
          Object.assign(e, statBonus(tier.statX, recipient, e.target));
        break;
      case "skill":
        e.target ||= fresh("skill", ownSkills);
        e.value ??= tier.skillX ? randomIn(tier.skillX) : 1;
        break;
      case "resistance":
        e.target ||= fresh("resistance", CONFIG.CARLRPG.uncommonDamageTypes);
        break;
      case "dr":
        e.value ??= 1;
        break;
      case "passiveSkill":
        e.value ??= Math.max(1, Number(floor) || 1);
        e.target ??= "";
        break;
      case "inherentSpell": {
        if (!e.target) {
          const spell = await randomSpell();
          e.target = spell?.name ?? "";
          e.spellUuid = spell?.uuid ?? "";
        }
        e.value ??= tier.skillX ? randomIn(tier.skillX) : 1;
        break;
      }
    }
  }
  if (!draft.name || !draft.slots?.length) {
    const names = CONFIG.CARLRPG.magicItemNames;
    const thing = pickMagicThing(draft.itemType, names.things);
    draft.slots = draft.slots?.length ? draft.slots : [thing.slot];
    draft.accessoryKind ||= thing.accessoryKind ?? "";
    draft.name ||= magicItemName(draft.tierKey, thing.name);
  }
  return draft;
}

/**
 * What "+X Stat Bonus" is worth at a tier (p.220): a number in the tier's
 * range, or a percentage of the recipient's Stat - rounded down, never under
 * the tier's `min` - fixed now. With no recipient a percentage stays one.
 * @param {{min?: number, max?: number, percent?: number}|null} statX
 * @param {Actor|null} recipient
 * @param {string} statKey
 * @returns {{value: number|null, percent: number|null}}
 */
export function statBonus(statX, recipient, statKey) {
  if (!statX) return { value: 2, percent: null };
  if (!statX.percent) return { value: randomIn(statX), percent: null };
  const stat = recipient?.system?.stats?.[statKey]?.value;
  if (!Number.isFinite(stat)) return { value: null, percent: statX.percent };
  // The party's average (a Treasure Chest, ruled 2026-12-02): a plain
  // number, since "of their Stat" would be no one's.
  if (recipient?.isParty) {
    return {
      value: Math.max(statX.min ?? 1, Math.floor((stat * statX.percent) / 100)),
      percent: null,
    };
  }
  return {
    value: Math.max(statX.min ?? 1, Math.floor((stat * statX.percent) / 100)),
    percent: statX.percent,
  };
}

/**
 * The party as one stand-in recipient, for loot no one crawler gets yet (a
 * Treasure Chest, ruled 2026-12-02): every Skill a player's Character has,
 * and each Stat as the party's average. autofillMagicDraft fills a Skill
 * bonus from those Skills and works a percentage Stat out from the average
 * (statBonus). Null with no player Characters: choices stay for the GM.
 * @param {Actor[]} [actors]  Default: every Character a player owns.
 * @returns {{isParty: true, name: string, items: object[], system: {stats: object}}|null}
 */
export function partyRecipient(
  actors = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner),
) {
  if (!actors.length) return null;
  const skills = new Map();
  for (const actor of actors) {
    for (const item of actor.items) {
      if (item.type !== "skill" || skills.has(item.name)) continue;
      skills.set(item.name, {
        name: item.name,
        type: "skill",
        system: { category: item.system.category },
      });
    }
  }
  const stats = {};
  for (const key of Object.keys(CONFIG.CARLRPG.stats)) {
    const values = actors.map((a) => Number(a.system.stats?.[key]?.value)).filter(Number.isFinite);
    stats[key] = {
      value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    };
  }
  return {
    isParty: true,
    name: game.i18n.localize("CARLRPG.LootBox.Party"),
    items: [...skills.values()],
    system: { stats },
  };
}

/**
 * A rolled item's name (p.220): "The [thing] of the [adjective] [creator]",
 * with "Enchanted" in front at Gold, Platinum and Legendary.
 * @param {string} tierKey
 * @param {string} thing
 * @returns {string}
 */
export function magicItemName(tierKey, thing) {
  const names = CONFIG.CARLRPG.magicItemNames;
  const enchanted = names.enchantedTiers.includes(tierKey) ? "Enchanted " : "";
  return `${enchanted}${thing} of the ${pickFrom(names.adjectives)} ${pickFrom(names.creators)}`;
}

/**
 * One enchantment as a line of the item's description.
 * @param {object} e
 * @returns {string}  Plain text.
 */
export function enchantmentLine(e) {
  const i18n = game.i18n;
  const stat = (key) => (key ? i18n.localize(CONFIG.CARLRPG.stats[key] ?? key) : "");
  const key = `CARLRPG.Loot.Enchantment.${e.kind}`;
  switch (e.kind) {
    case "stat":
      // A percentage is set as a number when the crawler gets the item
      // (p.220); the line says where the number came from.
      if (e.value === null || e.value === undefined) {
        return i18n.format(`${key}Percent`, { percent: e.percent, stat: stat(e.target) });
      }
      return e.percent
        ? i18n.format(`${key}FromPercent`, {
            value: e.value,
            percent: e.percent,
            stat: stat(e.target),
          })
        : i18n.format(key, { value: e.value, stat: stat(e.target) });
    case "skill":
      return e.target
        ? i18n.format(key, { value: e.value, skill: e.target })
        : i18n.format(`${key}Choice`, { value: e.value });
    case "passiveSkill":
      return e.target
        ? i18n.format(key, { value: e.value, skill: e.target })
        : i18n.format(`${key}Choice`, { value: e.value });
    case "resistance":
      return i18n.format(key, {
        type: i18n.localize(CONFIG.CARLRPG.damageTypes[e.target] ?? e.target ?? ""),
      });
    case "dr":
      return i18n.format(key, { value: e.value ?? 1 });
    case "inherentSpell":
      return i18n.format(key, {
        spell: e.target || "?",
        rank: e.value,
        hours: 2 * (Number(e.value) || 1),
      });
    case "unique":
      return i18n.format(key, { multiplier: e.multiplier ?? 1, text: e.text });
    default:
      return e.text ?? "";
  }
}

/** The default image of a magic item with none chosen. */
export const MAGIC_ITEM_IMG = "icons/svg/item-bag.svg";

/**
 * A magic draft's Inherent Spell (an item holds one at most, p.221) as the
 * gear item's `inherentSpell` (module/data/item.mjs): its Spell, link and
 * fixed Rank. None: a blank name and no Rank.
 * @param {object} draft  A magic draft.
 * @returns {{name: string, uuid: string, rank: number|null}}
 */
export function inherentSpellData(draft) {
  const e = (draft?.enchantments ?? []).find((x) => x.kind === "inherentSpell" && x.target);
  if (!e) return { name: "", uuid: "", rank: null };
  const rank = Math.min(20, Math.max(1, Math.floor(Number(e.value) || 1)));
  return { name: e.target, uuid: e.spellUuid ?? "", rank };
}

/**
 * A magic item's generated summary: its type, then every enchantment. Each
 * part carries a class, which the text editor keeps, so the GM's own words
 * can be told from it again (ownDescription).
 * @param {object} draft  A magic draft.
 * @returns {string}  HTML.
 */
export function magicSummaryHtml(draft) {
  const lines = draft.enchantments.map((e) => `<li>${esc(enchantmentLine(e))}</li>`).join("");
  return `<p class="carl-magic-type">${esc(draft.typeLabel)}</p><ul class="carl-magic-enchantments">${lines}</ul>`;
}

/**
 * The GM's own words in a magic item's description: all but its generated
 * summary (magicSummaryHtml) - whatever has been written around it on the
 * item's sheet since. An item made before 0.8.3 has the summary without its
 * classes: a paragraph reading its type, then a list of its enchantments,
 * is found by what they say - however the text editor has rewritten them.
 * @param {string} html  The item's description.
 * @param {object} draft  Its magic draft.
 * @returns {string}  HTML ("" for none).
 */
export function ownDescription(html, draft) {
  const text = String(html ?? "");
  const root = document.createElement("div");
  root.innerHTML = text;
  const marked = root.querySelectorAll(".carl-magic-type, .carl-magic-enchantments");
  if (marked.length) {
    marked.forEach((el) => el.remove());
    return root.innerHTML.trim();
  }
  const words = (el) => el.textContent.replace(/\s+/g, " ").trim();
  const lines = draft.enchantments.map((e) => enchantmentLine(e).replace(/\s+/g, " ").trim());
  for (const p of root.querySelectorAll("p")) {
    const list = p.nextElementSibling;
    if (words(p) !== String(draft.typeLabel ?? "").trim() || list?.tagName !== "UL") continue;
    const items = [...list.children].map(words);
    if (items.length === lines.length && items.every((line, i) => line === lines[i])) {
      p.remove();
      list.remove();
      break;
    }
  }
  return root.innerHTML.trim();
}

/**
 * A magic draft as gear Item data: its Bonuses (a Stat, a Skill's Rank, a
 * Passive Skill at its Rank, a Resistance, DR - module/data/shared/
 * change-entry.mjs); its description - the GM's own words (draft
 * `description`), then every enchantment listed (magicSummaryHtml); its
 * image; and, a weapon, whether it's Two-Handed or Armor-Piercing and its
 * on-hit Debuffs (ruled 2026-11-21: only a weapon keeps these). The draft
 * rides along (flags.carl-rpg.magicDraft) so the Item Forge can edit it
 * again.
 * @param {object} draft
 * @returns {object}  Item creation data.
 */
export function buildMagicItemData(draft) {
  const label = draft.name;
  const inherent = inherentSpellData(draft);
  const changes = [];
  for (const e of draft.enchantments) {
    const v = Number(e.value);
    if (e.kind === "stat" && e.target && Number.isFinite(v) && e.value !== null) {
      changes.push(changeEntry({ label, targetType: "stat", target: e.target, value: String(v) }));
    } else if (
      (e.kind === "skill" || e.kind === "passiveSkill") &&
      e.target &&
      Number.isFinite(v)
    ) {
      changes.push(
        changeEntry({ label, targetType: "skillRank", target: e.target, value: String(v) }),
      );
    } else if (e.kind === "resistance" && e.target) {
      changes.push(
        changeEntry({
          label,
          targetType: "resistance",
          target: e.target,
          mode: "override",
          value: "resist",
        }),
      );
    } else if (e.kind === "dr") {
      changes.push(
        changeEntry({
          label,
          targetType: "resource",
          target: "dr",
          value: String(Number.isFinite(v) ? v : 1),
        }),
      );
    }
  }
  const weapon = !!draft.weaponSkill;
  return {
    name: draft.name,
    type: "item",
    img: draft.img || MAGIC_ITEM_IMG,
    system: {
      description: `${draft.description ?? ""}${magicSummaryHtml(draft)}`,
      // A weapon is wielded with its Skill, and Held (gear.mjs slotsOf).
      weaponSkill: draft.weaponSkill ?? "",
      slots: weapon ? ["held"] : [...(draft.slots ?? [])],
      accessoryKind: draft.accessoryKind ?? "",
      twoHanded: weapon && !!draft.twoHanded,
      armorPiercing: weapon && !!draft.armorPiercing,
      targetEffects: weapon ? foundry.utils.deepClone(draft.targetEffects ?? []) : [],
      changes,
      // Its Inherent Spell, castable while worn or held (helpers/inherent-spells.mjs).
      inherentSpell: { ...inherent, cooldown: "" },
    },
    flags: {
      "carl-rpg": {
        lootTier: draft.tierKey,
        // Every key, so a merge into a stored draft leaves nothing of the old.
        magicDraft: {
          description: "",
          img: "",
          twoHanded: false,
          armorPiercing: false,
          targetEffects: [],
          ...foundry.utils.deepClone(draft),
        },
      },
    },
  };
}

/**
 * A LootDraft's entries as Item creation data, ready to put on an actor or
 * in the world.
 * @param {{entries: object[]}} draft
 * @returns {Promise<object[]>}
 */
export async function lootItemData(draft) {
  const out = [];
  for (const entry of draft?.entries ?? []) {
    const data = await entryItemData(entry);
    if (data) out.push(data);
  }
  return out;
}

/**
 * One LootEntry as Item creation data.
 * @param {object} entry
 * @returns {Promise<object|null>}  Null when its item can't be found.
 */
export async function entryItemData(entry) {
  switch (entry.kind) {
    case "magic":
      return buildMagicItemData(entry);
    case "item": {
      // A copy kept when it was put in (loot-box.mjs addChestEntry), else
      // the Item it links to.
      let data = entry.data ? foundry.utils.deepClone(entry.data) : null;
      if (!data) {
        const doc = await fromUuid(entry.uuid);
        if (!doc) return null;
        data = copyData(doc);
      }
      // The entry's quantity wins (the Loot Forge edits it), not the copy's.
      const quantity = Math.floor(Number(entry.quantity));
      if (quantity >= 1) foundry.utils.setProperty(data, "system.quantity", quantity);
      return data;
    }
    case "spellScroll":
    case "spellbook": {
      const scroll = entry.kind === "spellScroll";
      const name = game.i18n.format(
        scroll ? "CARLRPG.Loot.ScrollName" : "CARLRPG.Loot.SpellbookName",
        {
          spell: entry.spellName,
          rank: entry.rank,
        },
      );
      return {
        name,
        type: "item",
        img: entry.img,
        system: {
          description: `<p>${esc(
            game.i18n.format(scroll ? "CARLRPG.Loot.ScrollText" : "CARLRPG.Loot.SpellbookText", {
              spell: entry.spellName,
              rank: entry.rank,
            }),
          )}</p>`,
          consumable: {
            kind: scroll ? "scroll" : "spellbook",
            spell: { name: entry.spellName, uuid: entry.spellUuid, rank: entry.rank },
          },
        },
      };
    }
    case "text":
      return {
        name: entry.name,
        type: "item",
        img: entry.img,
        system: { description: entry.description ?? "", quantity: entry.quantity ?? 1 },
      };
    default:
      return null;
  }
}

/**
 * Roll one effect of a magic draft again (the Loot Forge's per-effect
 * reroll): its effect table once more (Tables 39-41); Something Unique here
 * is worth one roll (p.219). The new effect is filled in for the recipient
 * (autofillMagicDraft).
 * @param {object} draft  A magic draft (changed in place).
 * @param {number} index  Which enchantment.
 * @param {{recipient?: Actor|null, floor?: number}} [options]
 * @returns {Promise<object>}  The draft.
 */
export async function rerollEnchantment(
  draft,
  index,
  { recipient = null, floor = currentFloor() } = {},
) {
  const table = draft.effectsTable ? await lootTable(draft.effectsTable) : null;
  if (!table || !draft.enchantments[index]) return draft;
  const rolled = (await table.roll({ recursive: false })).results;
  const unique = rolled.find((r) => r.type === "document" && r.documentUuid);
  let next;
  if (unique) {
    const linked = await fromUuid(unique.documentUuid);
    const uniqueTable = (await lootTable(linked?.name ?? "")) ?? linked;
    const text = uniqueTable
      ? ((await uniqueTable.roll({ recursive: false })).results[0]?.name ?? "")
      : "";
    next = { kind: "unique", text, multiplier: 1 };
  } else {
    const text = rolled.find((r) => r.type === "text")?.name ?? "";
    next = { kind: enchantmentKind(text), text };
  }
  draft.enchantments.splice(index, 1, next);
  return autofillMagicDraft(draft, { recipient, floor });
}

/**
 * Give a LootDraft to an actor: its items created on them - or added to a
 * matching stack they have (helpers/stacking.mjs, #44) - and its gold added
 * to theirs (system.details.gold; an actor with none just gets the items).
 * @param {{gold?: number, entries: object[]}} draft
 * @param {Actor} actor
 * @param {{itemData?: object[]|null}} [options]  The draft's Item data, if
 *   already made (lootItemData).
 * @returns {Promise<{items: Item[], gold: number}>}
 */
export async function grantLoot(draft, actor, { itemData = null } = {}) {
  const data = itemData ?? (await lootItemData(draft));
  // One at a time, each onto a matching stack if the actor has one (#44):
  // two of the same in one box stack with each other too.
  // One failing takes back the ones before it, so the box isn't half given
  // (it stays unopened, to try again).
  const items = [];
  const done = [];
  try {
    for (const entry of data) {
      const result = await stackOrCreate(actor, entry);
      done.push(result);
      if (result.item && !items.includes(result.item)) items.push(result.item);
    }
  } catch (err) {
    for (const result of done.reverse()) {
      try {
        await undoStackOrCreate(result);
      } catch (undoErr) {
        console.error("CarlRPG | Couldn't take back loot", undoErr);
      }
    }
    throw err;
  }
  const gold = Math.max(0, Math.floor(Number(draft?.gold) || 0));
  const hasGold = foundry.utils.hasProperty(actor.system ?? {}, "details.gold");
  if (gold && hasGold)
    await actor.update({ "system.details.gold": (actor.system.details.gold ?? 0) + gold });
  return { items, gold: hasGold ? gold : 0 };
}

/**
 * A LootDraft as HTML: its gold, then each entry (a magic item with its
 * enchantments).
 * @param {{gold?: number, entries: object[]}} draft
 * @returns {string}
 */
export function describeLoot(draft) {
  const lines = [];
  if (draft.gold)
    lines.push(`<li>${esc(game.i18n.format("CARLRPG.Loot.Gold", { gold: draft.gold }))}</li>`);
  for (const entry of draft.entries ?? []) lines.push(`<li>${entryLine(entry)}</li>`);
  return lines.length
    ? `<ul class="carl-loot-lines">${lines.join("")}</ul>`
    : `<p>${esc(game.i18n.localize("CARLRPG.Loot.Nothing"))}</p>`;
}

/** One LootEntry as an HTML line. */
function entryLine(entry) {
  const qty = entry.quantity > 1 ? ` ×${entry.quantity}` : "";
  switch (entry.kind) {
    case "magic": {
      const effects = entry.enchantments.map((e) => `<li>${esc(enchantmentLine(e))}</li>`).join("");
      return `<strong>${esc(entry.name)}</strong><ul>${effects}</ul>`;
    }
    case "spellScroll":
    case "spellbook":
      return esc(
        game.i18n.format(
          entry.kind === "spellScroll" ? "CARLRPG.Loot.ScrollName" : "CARLRPG.Loot.SpellbookName",
          {
            spell: entry.spellName,
            rank: entry.rank,
          },
        ),
      );
    default:
      return `${esc(entry.name)}${qty}`;
  }
}

/**
 * Post a LootDraft to chat: what it holds, and who it went to.
 * @param {{tierKey: string, gold?: number, entries: object[]}} draft
 * @param {{actor?: Actor|null, title?: string|null}} [options]
 * @returns {Promise<ChatMessage>}
 */
export function postLootCard(draft, { actor = null, title = null } = {}) {
  const tier = CONFIG.CARLRPG.lootBoxTiers[draft.tierKey];
  return createCardMessage({
    title:
      title ??
      (actor
        ? game.i18n.format("CARLRPG.Loot.CardTitleFor", { name: actor.name })
        : game.i18n.localize("CARLRPG.Loot.CardTitle")),
    subtitle: tier ? game.i18n.localize(tier.label) : "",
    img: tier?.img,
    body: describeLoot(draft),
  });
}

/**
 * The update that makes an existing item a magic draft (the Loot Forge's
 * Reforge): its name, Bonuses, description and where
 * it's worn; a weapon's Two-Handed, Armor-Piercing and on-hit Debuffs (an
 * item that isn't one keeps whatever its sheet set); and its image when the
 * draft has one (cleared: the bag). Anything else is kept.
 * @param {object} draft  A magic draft.
 * @param {{previous?: object|null}} [options]  previous: the draft the item
 *   was made from. Its Inherent Spell is then written only if the Forge
 *   changed it - one typed on the sheet since is kept otherwise.
 * @returns {object}  An Item update.
 */
export function magicItemUpdate(draft, { previous = null } = {}) {
  const data = buildMagicItemData(draft);
  const spell = data.system.inherentSpell;
  const before = previous ? inherentSpellData(previous) : null;
  const spellChanged = before
    ? before.name !== spell.name || before.rank !== spell.rank || before.uuid !== spell.uuid
    : !!spell.name;
  return {
    name: data.name,
    "system.description": data.system.description,
    "system.slots": data.system.slots,
    "system.weaponSkill": data.system.weaponSkill,
    "system.accessoryKind": data.system.accessoryKind,
    ...(draft.weaponSkill
      ? {
          "system.twoHanded": data.system.twoHanded,
          "system.armorPiercing": data.system.armorPiercing,
          "system.targetEffects": data.system.targetEffects,
        }
      : {}),
    "system.changes": data.system.changes,
    // Its Spell and Rank follow the Forge's when it changed them (removed:
    // none); otherwise - and its cooldown always - what the GM typed is kept.
    ...(spellChanged
      ? {
          "system.inherentSpell.name": spell.name,
          "system.inherentSpell.uuid": spell.uuid,
          "system.inherentSpell.rank": spell.rank,
        }
      : {}),
    ...("img" in draft ? { img: draft.img || MAGIC_ITEM_IMG } : {}),
    "flags.carl-rpg.lootTier": draft.tierKey,
    // Every key is written (buildMagicItemData), and its arrays replaced
    // whole, so a merge leaves nothing of the old draft.
    "flags.carl-rpg.magicDraft": data.flags["carl-rpg"].magicDraft,
  };
}
