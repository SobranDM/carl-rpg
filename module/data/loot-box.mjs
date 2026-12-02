/**
 * Treasure Chest (the `lootBox` Actor type; module/helpers/loot-box.mjs):
 * found loot on the map that the party opens and shares out (ruled
 * 2026-12-02). Unlike a Box (data/box.mjs) - a System reward bonded to one
 * crawler - a chest is a physical thing anyone can open.
 *  - `tier`, `theme` and `crawlers` (its size: how many boxes' worth it
 *    holds) are what Prepare Contents rolls (helpers/loot.mjs generateLoot).
 *  - Closed, `entries` holds its contents as a LootDraft's entries - prepared
 *    by the GM in the Loot Forge, finished (Skills and Stats filled in for
 *    the party), hidden from players - and `gold` its gold.
 *  - Opening it (openChest) makes the entries Items in the chest and empties
 *    `entries`; `gold` stays as the pile the party takes from.
 * Not built on actor-base.mjs - a chest has no Health Bar, Mana or defenses.
 */
export default class CarlRPGLootBox extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;
    const requiredInteger = { required: true, nullable: false, integer: true };
    const schema = {};

    schema.tier = new fields.StringField({
      required: true,
      blank: false,
      initial: "bronze",
      choices: () => Object.keys(CONFIG.CARLRPG.lootBoxTiers),
    });
    // A box theme ("Weapon", "Goblin"), as in a Box's title: its tables
    // (helpers/loot.mjs boxTableNames). Blank for none.
    schema.theme = new fields.StringField({ required: true, blank: true, initial: "" });
    // How many boxes' worth Prepare Contents rolls. Defaults to 1 so a solo
    // test doesn't spawn a pile.
    schema.crawlers = new fields.NumberField({ ...requiredInteger, initial: 1, min: 1, max: 20 });
    // Opened chests show their Items and gold. A chest made before 0.8.6 had
    // no closed state - its Items were always on show - so a missing value
    // is opened; _preCreate closes a new one.
    schema.opened = new fields.BooleanField({ required: true, initial: true });
    // Closed: the prepared gold. Opened: the pile left to take.
    schema.gold = new fields.NumberField({ ...requiredInteger, min: 0, initial: 0 });
    // Closed: the tier the contents were rolled at (prepareChest), which
    // opening labels them with even if `tier` is changed after. Blank:
    // `tier`.
    schema.contentsTier = new fields.StringField({ required: true, blank: true, initial: "" });
    // Closed: the contents, as LootDraft entries (helpers/loot.mjs).
    schema.entries = new fields.ArrayField(new fields.ObjectField(), {
      required: true,
      initial: [],
    });
    // Rich text (loot-box.hbs's editor): also in system.json's htmlFields.
    schema.description = new fields.HTMLField({ required: true, blank: true });

    return schema;
  }

  /**
   * Every player can see the chest, and the chest keeps its own contents (a
   * linked token), so taking an item from a token on the map empties the
   * same chest the sidebar shows. Players only get Observer: opening and
   * taking go through the GM (helpers/loot-box.mjs), so they can't edit or
   * delete loot directly. A new chest starts closed, unless its data says
   * otherwise (a copy of an opened one).
   * @override
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    const updates = { prototypeToken: { actorLink: true } };
    if (data.ownership?.default === undefined) {
      updates.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
    }
    if (!data.img) updates.img = "icons/svg/chest.svg";
    if (data.system?.opened === undefined) updates.system = { opened: false };
    this.parent.updateSource(updates);
  }
}
