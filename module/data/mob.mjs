import CarlRPGActorBase from "./actor-base.mjs";
import { opposedDifficulty, staticEvade } from "../helpers/rules.mjs";
import { aggregateActorBonuses } from "../helpers/modifiers.mjs";
import { defineConditionsField } from "./shared/condition-entry.mjs";
import {
  defineStatsField,
  deriveStats,
  deriveDefenses,
  deriveResourceCaps,
  creatureRollData,
} from "./shared/derive-creature.mjs";
import { collectDebuffRows, resolveDifficultyRows } from "../helpers/debuff-effects.mjs";
import { legacyAttackItems } from "../helpers/mob-attacks.mjs";
import { parseSize } from "../helpers/size.mjs";
import { currentFloor } from "../helpers/floor.mjs";
import { dayNightMobStats } from "../helpers/day-night.mjs";

/**
 * Mob actor ("Building a Mob", p.270-272) - a GM-built monster/NPC stat
 * block. Covers both a plain trash Mob (`mobTier` blank) and a Boss
 * (`mobTier` one of Table 50's severity tiers) with the same schema; which
 * one an instance is only changes the stat-point budget and HB-slot count
 * formulas (see prepareDerivedData), not the fields available.
 */
export default class CarlRPGMob extends CarlRPGActorBase {
  /** @override */
  static migrateData(source) {
    // Size was free text before 0.7.0 ("Large (5)", "Huge"): read as its
    // Table 9 value (p.92), or null if it names none - in memory on every
    // load, so world Mobs, tokens and compendiums all read it. The 0.7.0
    // migration saves it (migration.mjs migrateMobSizes).
    if (typeof source.size === "string") source.size = parseSize(source.size);
    return super.migrateData(source);
  }

  static defineSchema() {
    const fields = foundry.data.fields;
    const requiredInteger = { required: true, nullable: false, integer: true };
    const schema = super.defineSchema();
    // No Mana: the book never gives a Mob any. Its Spells are Attack lines
    // with no cost, limited by cooldowns ("once per round") instead (ruled
    // 2026-12-08, docs/release-0.8.9.md ruling 10). Left on an old Mob's
    // stored data, it's dropped when the data is read.
    delete schema.mana;

    schema.mobTier = new fields.StringField({
      required: false,
      blank: true,
      initial: "",
      choices: () => ["", ...Object.keys(CONFIG.CARLRPG.mobTiers)],
    });

    // Plain GM-set number, no XP/leveling-up mechanism (Mobs don't accrue
    // Levels through play like Characters and Pets do - see actor.mjs's
    // _preUpdate, which only ever fires off system.attributes.level.value, a
    // path Mobs don't have). Feeds the stat-point budget and HB-slot-count formulas
    // below - see CONFIG.CARLRPG.mobBaseStat/mobStatPointsPerLevel/
    // bossSeverity (module/helpers/config.mjs).
    schema.level = new fields.NumberField({ ...requiredInteger, initial: 1, min: 1 });

    // Table 9: Creature Size (p.92) - a value 1-8 (Tiny to Gargantuan), as a
    // Character's, Pet's and Vehicle's; null when not set. It was free text
    // ("Colossal (7)") before 0.7.0: migrateData reads that as its value.
    schema.size = new fields.NumberField({
      required: false,
      nullable: true,
      integer: true,
      initial: null,
      choices: () => Object.keys(CONFIG.CARLRPG.sizes).map(Number),
    });
    // Flavor text (e.g. "Humanoid", "Undead"). Named creatureType, not type,
    // to avoid colliding with actor.type/system.type in templates.
    schema.creatureType = new fields.StringField({ required: false, blank: true, initial: "" });
    // Free text (e.g. "20+S") - the book gives no fixed Move formula ("20+S
    // is typical... higher or lower works fine"), so this is GM-typed prose,
    // not a computed value.
    schema.move = new fields.StringField({ required: false, blank: true, initial: "" });

    // Explicit GM override of the computed HB-slot count (see
    // prepareDerivedData's hbSlotsRule). null (default) means "use the
    // formula"; set once a GM wants to deviate from it, or preserved by the
    // one-time actor-type migration for a Mob that already had a hand-set
    // hb.max before this field existed (see carl-rpg.mjs's ready hook).
    schema.hbSlotsOverride = new fields.NumberField({
      required: false,
      nullable: true,
      integer: true,
      initial: null,
      min: 1,
    });

    // Actions a round (helpers/actions.mjs). An Elite, like a Boss (any
    // mobTier), gets "1 Action per crawler each round, unless their Stat
    // Block says otherwise" (p.81); a plain Mob 1 Move + 1 Action (p.270).
    // actionsPerRound: a stat block's own count, used instead of either.
    schema.isElite = new fields.BooleanField({ required: true, initial: false });
    schema.actionsPerRound = new fields.NumberField({
      required: false,
      nullable: true,
      integer: true,
      initial: null,
      min: 0,
    });

    // The OLD Attacks list (printed text: name, to-hit, damage + type, range,
    // effect). A Mob's Attacks are `mobAttack` items now (module/data/
    // mob-attack.mjs; docs/mob-sheet.md). The field stays only so old data
    // can be read and converted: a Mob created with a list has it turned
    // into items (_preCreate), and the 0.7.0 migration converts existing
    // ones (module/helpers/mob-attacks.mjs). Nothing reads it otherwise.
    schema.attacks = new fields.ArrayField(
      new fields.SchemaField({
        name: new fields.StringField({ required: false, blank: true, initial: "" }),
        toHit: new fields.StringField({ required: false, blank: true, initial: "" }),
        damage: new fields.StringField({ required: false, blank: true, initial: "" }),
        damageType: new fields.StringField({
          required: true,
          blank: true,
          initial: "",
          choices: ["", ...Object.keys(CONFIG.CARLRPG.damageTypes)],
        }),
        range: new fields.StringField({ required: false, blank: true, initial: "" }),
        effect: new fields.StringField({ required: false, blank: true, initial: "" }),
      }),
      { required: false, initial: [] },
    );

    // Shape shared with Characters and Pets (data/shared/derive-creature.mjs).
    // initial 1 (not a Character's 3) matches "Mobs have a base of 1 in each
    // stat" (p.270) - a freshly-created Mob starts at the plain (non-Boss)
    // base. Switching mobTier from blank to a Boss tier raises the Stats to
    // the Boss base of 5 only while all five are still untouched at 1
    // (ruled 2026-11-27 - _preUpdate below); once any Stat was set,
    // they're left alone and only the stat-point budget the Spend Stat
    // Points dialog computes against changes.
    schema.stats = defineStatsField(1);

    // Active Debuffs/Buffs (Table 11) - same shape as character.mjs. Needed
    // here too since Mobs are the far more common target of an Attack's
    // "Apply to Target(s)" button (module/chat/target-effects-card.mjs) than
    // other player characters.
    schema.conditions = defineConditionsField();

    // What the System AI tells crawlers who look at it - the book's short
    // blurb by the stat block, "<Name>. Level <n>." then a few lines
    // (ruled 2026-11-21). Shown on the Notes tab and when its token is
    // hovered (apps/ai-text-tooltip.mjs).
    schema.aiText = new fields.HTMLField({ required: true, blank: true });

    return schema;
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    if (!this.stats) return;

    // See CarlRPGCharacter#prepareDerivedData - aggregateActorBonuses never
    // mutates this.stats[*].value directly, only the derived-only bonus/mod.
    aggregateActorBonuses(this);

    deriveStats(this);
    // A Gobblin' Hog's Int and Dex Mods swap at night (helpers/day-night.mjs),
    // and its Surprise and Evade below with them.
    dayNightMobStats(this);
    // Shared DR/Resistance derivation - a Mob can own a feature granting either.
    deriveDefenses(this);

    // Surprise/Evade (p.271): "10 + Stat Mod", with +Floor appended live at
    // display time only (see abilities-mob.hbs) - never baked into these
    // values, since Floor changes without this Mob being re-saved.
    // This Mob's Debuffs adjust both (p.96: Disadvantage -5, "-X" -X, Woozy
    // drops the DEX Mod) through the same helper dice.mjs's rollAttack and
    // rollOpposedSkillCheck use for the live roll-time Difficulty
    // (module/helpers/debuff-effects.mjs), so the sheet's number and the
    // roll's can't drift apart. Only rows that are on by default count here;
    // the roll dialog is where a per-roll call (e.g. sight-based Blinded on
    // a Surprise check) gets made. *DebuffDelta lets the sheet flag a
    // debuffed value.
    const evade = resolveDifficultyRows(
      staticEvade(this),
      collectDebuffRows(this, "evade", { ownAction: false }),
    );
    const surprise = resolveDifficultyRows(
      opposedDifficulty(this.stats.int?.mod, 0),
      collectDebuffRows(this, "check", { ownAction: false }),
    );
    this.evadeBase = evade.difficulty;
    this.evadeDebuffDelta = evade.delta;
    this.surpriseBase = surprise.difficulty;
    this.surpriseDebuffDelta = surprise.delta;

    // Stat-point budget (p.270-272) - guidance only, never enforced beyond
    // the Spend Stat Points dialog's own UI (module/apps/spend-stat-points-
    // dialog.mjs), which is where this is actually read/spent from. A plain
    // Mob (mobTier blank) uses CARLRPG.mobBaseStat/mobStatPointsPerLevel;
    // a Boss tier uses Table 50's statBase/statsPerLevel instead - these are
    // two DISTINCT rules in the book (Table 50 only tabulates Boss tiers),
    // never conflated here.
    const tier = this.mobTier ? CONFIG.CARLRPG.bossSeverity[this.mobTier] : null;
    this.statPointsBase = tier ? tier.statBase : CONFIG.CARLRPG.mobBaseStat;
    this.statPointsPerLevel = tier ? tier.statsPerLevel : CONFIG.CARLRPG.mobStatPointsPerLevel;
    this.statPointsAvailable = this.level * this.statPointsPerLevel;
    const statTotal = Object.values(this.stats).reduce((sum, s) => sum + (s.value ?? 0), 0);
    this.statPointsSpent = statTotal - 5 * this.statPointsBase;

    // HB slots (p.270): a plain Mob's slot count equals its Level, capped at
    // 10; a Boss instead uses Table 50's per-tier base + the current Floor.
    // hbSlotsOverride lets the GM hand-set a different count (null, the
    // default, means "use the formula"). hb.max is a real schema field
    // (actor-base.mjs) that gets overwritten every derived-data pass here,
    // the same pattern a Character's mana.max uses for a fully-derived
    // resource.
    const floor = currentFloor();
    this.hbSlotsRule = tier ? tier.hbSlotsBase + floor : Math.min(this.level, 10);
    this.hb.max = this.hbSlotsOverride ?? this.hbSlotsRule;

    deriveResourceCaps(this);
    // Against the effective max, so bonus slots from gear can be filled.
    if (this.hb.value > this.hb.effectiveMax) this.hb.value = this.hb.effectiveMax;
  }

  getRollData() {
    return creatureRollData(this, this.level);
  }

  /**
   * Made a Boss: a Mob whose mobTier goes from blank to a Boss tier while
   * all five Stats still sit at the plain base of 1 gets them raised to the
   * Boss base of 5 ("Bosses have a base of 5 in each stat", p.272; ruled
   * 2026-11-27) in the same update. Any Stat already set - or set to
   * something else by this same update - leaves them all alone: the GM's
   * numbers win.
   * @override
   */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if (allowed === false) return false;
    if (options.carlMigration) return;
    const tier = foundry.utils.getProperty(changes, "system.mobTier");
    const severity = tier ? CONFIG.CARLRPG.bossSeverity[tier] : null;
    if (!severity || this.parent._source.system.mobTier) return;
    // A sheet submit sends every Stat along, unchanged: what counts is the
    // value each Stat ends up with.
    const stats = this.parent._source.system.stats ?? {};
    const base = CONFIG.CARLRPG.mobBaseStat;
    const after = (key) =>
      Number(foundry.utils.getProperty(changes, `system.stats.${key}.value`) ?? stats[key]?.value);
    if (!Object.keys(stats).every((key) => after(key) === base)) return;
    for (const key of Object.keys(stats))
      foundry.utils.setProperty(changes, `system.stats.${key}.value`, severity.statBase);
  }

  /**
   * A new blank Mob starts with DR equal to the current Floor ("A Mob's base
   * DR is equal to the Floor Number", p.272; ruled 2026-11-27) - a starting
   * value the GM edits, not a live formula. Only when the creation data
   * gives no DR: an imported, duplicated or compendium Mob keeps its own.
   * Read off the raw creation data, not this.dr, which already holds the
   * field's initial 0 either way.
   * A Mob created with the old Attacks list (the PDF importer, a macro, an
   * old compendium's Mob) gets them as `mobAttack` items instead.
   * @override
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    if (!foundry.utils.hasProperty(data, "system.dr"))
      this.parent.updateSource({ "system.dr": currentFloor() });
    const attacks = data.system?.attacks;
    if (!Array.isArray(attacks) || !attacks.length) return;
    const startSort = Math.max(0, ...(data.items ?? []).map((i) => i.sort ?? 0));
    this.parent.updateSource({
      items: [...(data.items ?? []), ...legacyAttackItems(attacks, { startSort })],
      system: { attacks: [] },
    });
  }
}
