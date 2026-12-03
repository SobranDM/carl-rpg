import CarlRPGItemBase from "./item-base.mjs";

/**
 * Benefits: Race/Class perks, titles and patron-deity church benefits.
 * Supports the Acolyte/Devotee/Zealot-style tiered-benefit pattern (Crawler
 * Advancement, p. 168) via `tier` without building a full Race/Class
 * system. Labelled "Benefit", not "Boon": a Boon is the Table 63 worship
 * roll (p.164), a timed Buff (helpers/worship.mjs). The Item type id stays
 * "feature" (matches system.json/compendium data already using it).
 */
export default class CarlRPGFeature extends CarlRPGItemBase {
  static defineSchema() {
    const fields = foundry.data.fields;
    const schema = super.defineSchema();

    schema.tier = new fields.StringField({
      required: false,
      blank: true,
      initial: "",
      choices: () => ["", ...Object.keys(CONFIG.CARLRPG.featureTiers)],
    });

    return schema;
  }
}
