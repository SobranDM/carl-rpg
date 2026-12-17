import CarlRPGItemBase from "./item-base.mjs";
import { EVADE_MODES } from "../helpers/evade-mode.mjs";

/**
 * A Mob's Attack (docs/mob-sheet.md): one line of a stat block (p.267) -
 * "Lava Spit: 13+F to hit, 1d8+3 Fire, 30ft range", with the effect printed
 * under it. Mobs never roll (p.267): the to-hit is the Difficulty of the
 * crawlers' Evades, and the GM rolls only the damage.
 *  - `toHit`, `damage`: as printed ("13+F", "1d8+3"); "F" is the Floor.
 *  - `range`: as printed ("30ft range", "20ft Cone") - nothing reads its shape.
 *  - `isArea` / `splash`: an Area Attack (p.83), and whether it has a Splash zone.
 *  - `areaOverride`: its area on the map, by hand ("20ft Cone +10ft Splash");
 *    blank, it's read from the Range and the effect (helpers/mob-attacks.mjs
 *    mobAreaSpec).
 *  - `armorPiercing`: its damage ignores DR, but Anti-Piercing gear's (p.225).
 *  - `evadeMode`: the target's Evade against it, when the stat block gives
 *    them Advantage or Disadvantage on it - "" (Normal), "advantage" or
 *    "disadvantage" (helpers/evade-mode.mjs). Not the Mob's own (p.60).
 *  - `targetEffects`: the Debuffs it gives, each with the moment it lands
 *    (`trigger`, CONFIG.CARLRPG.mobAttackTriggers): on a hit, on an Evade
 *    Major Fail or worse, or on a Critical Fail - "often when crawlers fail
 *    spectacularly at Evading an Attack" (p.267).
 *  - `description` (CarlRPGItemBase): the printed effect.
 *  - `skill`, `stat`: only for a Vehicle's built-in weapon (the same item
 *    type, owned by the vehicle - helpers/vehicle-weapons.mjs). A crawler
 *    gunner rolls d20 + their Rank in `skill` + their `stat` Mod; a Mob
 *    gunner's to-hit is 10 + its `stat` Mod + F (docs/release-0.8.10.md
 *    #57, ruling 2). A weapon has no to-hit of its own.
 * Its own entry shape, not the Skills' (whose crit-only / Amazing-Success-
 * only flags are the attacker's roll; a Mob doesn't roll).
 */
export default class CarlRPGMobAttack extends CarlRPGItemBase {
  static defineSchema() {
    const fields = foundry.data.fields;
    const schema = super.defineSchema();

    schema.toHit = new fields.StringField({ required: true, blank: true, initial: "" });
    schema.damage = new fields.StringField({ required: true, blank: true, initial: "" });
    schema.damageType = new fields.StringField({
      required: true,
      blank: true,
      initial: "",
      choices: ["", ...Object.keys(CONFIG.CARLRPG.damageTypes)],
    });
    schema.range = new fields.StringField({ required: true, blank: true, initial: "" });
    // How long before it can be used again (issue #33 - module/helpers/
    // cooldowns.mjs), free text ("Once per day", "Once per round").
    schema.cooldown = new fields.StringField({ required: true, blank: true, initial: "" });
    schema.isArea = new fields.BooleanField({ required: true, initial: false });
    schema.splash = new fields.BooleanField({ required: true, initial: false });
    schema.areaOverride = new fields.StringField({ required: false, blank: true, initial: "" });
    // "..., Armor-Piercing" in the stat block: ignores DR, except DR from
    // gear marked Anti-Piercing (p.95, p.225).
    schema.armorPiercing = new fields.BooleanField({ required: true, initial: false });
    // The target's Evade against it: a pre-ticked row in their Evade dialog.
    schema.evadeMode = new fields.StringField({
      required: true,
      blank: true,
      initial: "",
      choices: ["", ...EVADE_MODES],
    });
    schema.targetEffects = new fields.ArrayField(
      new fields.SchemaField({
        id: new fields.StringField({
          required: true,
          blank: false,
          initial: () => foundry.utils.randomID(),
        }),
        /** Key into CONFIG.CARLRPG.debuffs. */
        debuffKey: new fields.StringField({ required: true, blank: true, initial: "" }),
        stacks: new fields.NumberField({
          required: true,
          nullable: false,
          integer: true,
          initial: 1,
          min: 1,
        }),
        trigger: new fields.StringField({
          required: true,
          blank: false,
          initial: "hit",
          choices: () => Object.keys(CONFIG.CARLRPG.mobAttackTriggers),
        }),
        label: new fields.StringField({ required: true, blank: true, initial: "" }),
      }),
      { required: true, initial: [] },
    );

    // A Vehicle's built-in weapon only: who can fire it, and with what.
    schema.skill = new fields.StringField({ required: true, blank: true, initial: "" });
    schema.stat = new fields.StringField({
      required: true,
      blank: false,
      initial: "dex",
      choices: () => Object.keys(CONFIG.CARLRPG.stats),
    });

    return schema;
  }
}
