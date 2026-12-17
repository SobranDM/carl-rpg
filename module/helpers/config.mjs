export const CARLRPG = {};

/**
 * The Five Core Stats (Playing the Game, p. 56). No Wisdom - DCC uses
 * Strength, Dexterity, Constitution, Intelligence, Charisma.
 * @type {Object}
 */
CARLRPG.stats = {
  str: "CARLRPG.Stat.Str.long",
  dex: "CARLRPG.Stat.Dex.long",
  con: "CARLRPG.Stat.Con.long",
  int: "CARLRPG.Stat.Int.long",
  cha: "CARLRPG.Stat.Cha.long",
};

CARLRPG.statAbbreviations = {
  str: "CARLRPG.Stat.Str.abbr",
  dex: "CARLRPG.Stat.Dex.abbr",
  con: "CARLRPG.Stat.Con.abbr",
  int: "CARLRPG.Stat.Int.abbr",
  cha: "CARLRPG.Stat.Cha.abbr",
};

/**
 * Table 2: Stat Mods (Playing the Game, p. 57). Stepped lookup, not a linear
 * formula - verified directly against the source PDF (non -layout extraction
 * of book page 57 / PDF page 59).
 * Each entry is [minValue, maxValue, modifier]. maxValue may be Infinity.
 * @type {Array<[number, number, number]>}
 */
CARLRPG.statModTable = [
  [1, 2, 1],
  [3, 5, 2],
  [6, 9, 3],
  [10, 19, 4],
  [20, 49, 5],
  [50, 99, 6],
  [100, 149, 7],
  [150, 199, 8],
  [200, 299, 9],
  [300, Infinity, 10],
];

/**
 * Table 37: Rank Damage Dice (Skills, Spells & Gear, p. 174ish). Used by
 * Upgrades that say "Add 1 Rank damage die" instead of a literal die.
 * Explicitly NOT doubled on a Critical Hit, unlike base damage dice.
 * Each entry is [minRank, maxRank, formula].
 * @type {Array<[number, number, string]>}
 */
CARLRPG.rankDamageDiceTable = [
  [1, 1, "1"],
  [2, 3, "1d2"],
  [4, 5, "1d4"],
  [6, 7, "1d6"],
  [8, 9, "1d8"],
  [10, 11, "1d10"],
  [12, 13, "1d12"],
  [14, 15, "1d8 + 1d6"],
  [16, 17, "2d8"],
  [18, 19, "1d10 + 1d8"],
  [20, 20, "2d10"],
];

/**
 * Table 10: Damage Types (Playing the Game, p. 93).
 * @type {Object}
 */
CARLRPG.damageTypes = {
  acid: "CARLRPG.DamageType.Acid",
  bludgeoning: "CARLRPG.DamageType.Bludgeoning",
  electric: "CARLRPG.DamageType.Electric",
  fire: "CARLRPG.DamageType.Fire",
  force: "CARLRPG.DamageType.Force",
  holy: "CARLRPG.DamageType.Holy",
  ice: "CARLRPG.DamageType.Ice",
  necrotic: "CARLRPG.DamageType.Necrotic",
  piercing: "CARLRPG.DamageType.Piercing",
  poison: "CARLRPG.DamageType.Poison",
  psychic: "CARLRPG.DamageType.Psychic",
  slashing: "CARLRPG.DamageType.Slashing",
  sonic: "CARLRPG.DamageType.Sonic",
};

/**
 * Table 10's Resistance/Vulnerability/Immunity states (Playing the Game,
 * p. 93), keyed per damage type on an Actor's `system.resistances` (see
 * module/data/actor-base.mjs). "none" is the default - most damage types on
 * most actors. See module/helpers/damage-pipeline.mjs for how these combine
 * with the flat `dr` field into the actual damage-reduction pipeline.
 */
CARLRPG.resistanceStates = {
  none: "CARLRPG.ResistanceState.None",
  resist: "CARLRPG.ResistanceState.Resist",
  vulnerable: "CARLRPG.ResistanceState.Vulnerable",
  immune: "CARLRPG.ResistanceState.Immune",
};
/** The same, short, for the Resistances dropdowns (resistances-grid.hbs),
 * where the full text doesn't fit; the full one is the dropdown's tooltip. */
CARLRPG.resistanceStatesShort = {
  none: "CARLRPG.ResistanceState.None",
  resist: "CARLRPG.ResistanceState.Short.Resist",
  vulnerable: "CARLRPG.ResistanceState.Short.Vulnerable",
  immune: "CARLRPG.ResistanceState.Short.Immune",
};

/**
 * Size categories, keyed by their numeric size value (the same 1-8 scale
 * the Roll20 sheet's Size select uses, e.g. "Medium (4)").
 * @type {Object}
 */
CARLRPG.sizes = {
  1: "CARLRPG.Size.Tiny",
  2: "CARLRPG.Size.Small",
  3: "CARLRPG.Size.Petite",
  4: "CARLRPG.Size.Medium",
  5: "CARLRPG.Size.Large",
  6: "CARLRPG.Size.Huge",
  7: "CARLRPG.Size.Colossal",
  8: "CARLRPG.Size.Gargantuan",
};

/**
 * The rulebook's Weapon Skills (pp.177-179): an Attack with one needs a
 * matching weapon in hand or in the Hotlist (module/helpers/weapons.mjs).
 * The suggestions for a gear item's Weapon Skill field; homebrew names
 * work too.
 */
CARLRPG.weaponSkills = [
  "Axe",
  "Bow",
  "Club",
  "Crossbow",
  "Dagger",
  "Handgun",
  "Javelin",
  "Lance",
  "Longsword",
  "Polearm",
  "Quarterstaff",
  "Rapier",
  "Shotgun",
  "Shuriken",
  "Slingshot",
  "Warhammer",
];

/**
 * Worn gear slots - the Inventory's Equipment Doll (items-list.hbs). Each
 * holds an owned Item's id (system.gearSlots.<key>, helpers/equip-slots.mjs);
 * `icon` is the empty-slot art (game-icons.net, assets/gear-slots/
 * CREDITS.md). The doll places each slot by its key as a CSS grid-area
 * (_crawler-pages.scss's .carl-gear-grid), so this order is only the
 * order other lists use.
 */
CARLRPG.gearSlots = {
  mainHand: { label: "CARLRPG.GearSlot.MainHand", icon: gearIcon("mainHand") },
  offHand: { label: "CARLRPG.GearSlot.OffHand", icon: gearIcon("offHand") },
  head: { label: "CARLRPG.GearSlot.Head", icon: gearIcon("head") },
  torso: { label: "CARLRPG.GearSlot.Torso", icon: gearIcon("torso") },
  arms: { label: "CARLRPG.GearSlot.Arms", icon: gearIcon("arms") },
  gloves: { label: "CARLRPG.GearSlot.Gloves", icon: gearIcon("gloves") },
  legs: { label: "CARLRPG.GearSlot.Legs", icon: gearIcon("legs") },
  feet: { label: "CARLRPG.GearSlot.Feet", icon: gearIcon("feet") },
};

/**
 * Where a piece of gear can be worn (its `system.slots`; module/helpers/
 * gear.mjs; Gear Slots, p.98-99). The Equipment Doll's Main and Off Hand are
 * both Held; Accessories are the doll's ten Accessory slots. Keys as
 * gear-text.mjs WEAR_SLOT_KEYS (the PDF parsers can't read CONFIG).
 */
CARLRPG.wearSlots = {
  head: "CARLRPG.WearSlot.head",
  torso: "CARLRPG.WearSlot.torso",
  arms: "CARLRPG.WearSlot.arms",
  held: "CARLRPG.WearSlot.held",
  gloves: "CARLRPG.WearSlot.gloves",
  legs: "CARLRPG.WearSlot.legs",
  feet: "CARLRPG.WearSlot.feet",
  accessory: "CARLRPG.WearSlot.accessory",
  // Not an Accessory: the Doll's Tattoos (ruled 2026-12-17, docs/release-0.8.10.md).
  tattoo: "CARLRPG.WearSlot.tattoo",
};

/** An Accessory's kind: a crawler wears at most one Belt and one Cape (p.99). */
CARLRPG.accessoryKinds = {
  "": "CARLRPG.AccessoryKind.other",
  belt: "CARLRPG.AccessoryKind.belt",
  cape: "CARLRPG.AccessoryKind.cape",
};

/** Empty accessory slot art, the same set as CARLRPG.gearSlots. */
CARLRPG.accessoryIcon = gearIcon("accessory");

/** Empty tattoo slot art. */
CARLRPG.tattooIcon = gearIcon("tattoo");

/**
 * Where a tattoo can go (helpers/tattoo-placement.mjs): "each part of the
 * body can have a maximum of one magical tattoo" (p.228). The dialog adds
 * Custom last, for a body these don't fit.
 */
CARLRPG.tattooPlacements = Object.fromEntries(
  [
    "head",
    "face",
    "neck",
    "chest",
    "back",
    "stomach",
    "leftArm",
    "rightArm",
    "leftHand",
    "rightHand",
    "leftLeg",
    "rightLeg",
    "leftFoot",
    "rightFoot",
  ].map((key) => [key, `CARLRPG.Tattoo.Parts.${key}`]),
);

function gearIcon(name) {
  return `systems/carl-rpg/assets/gear-slots/${name}.svg`;
}

/**
 * Fixed slot counts for the Character's free-text list fields, matching the
 * printed/Roll20 sheet ("Accessories (Max 10)", "External Buffs (Max 3)"...).
 * The sheet always renders exactly this many inputs per list. (The Details
 * tab's notes are rich text boxes instead - data/character.mjs.)
 * @type {Object<string, number>}
 */
CARLRPG.characterListSlots = {
  externalBuffs: 3,
  hotlist: 10,
  accessories: 10,
};

/** Modifier application modes, mirroring Foundry core's ActiveEffect/DataField#applyChange type enum. */
CARLRPG.changeModes = {
  add: "CARLRPG.ChangeMode.Add",
  subtract: "CARLRPG.ChangeMode.Subtract",
  multiply: "CARLRPG.ChangeMode.Multiply",
  override: "CARLRPG.ChangeMode.Override",
  upgrade: "CARLRPG.ChangeMode.Upgrade",
  downgrade: "CARLRPG.ChangeMode.Downgrade",
};

/**
 * Per-targetType allow-list of which CARLRPG.changeModes options the Change
 * Entry editor's Mode dropdown actually offers (see
 * templates/item/parts/changes-editor.hbs and module/helpers/modifiers.mjs's
 * accumulateBonus doc comment for the full reasoning).
 *
 * "skillRank" is the only targetType where a ChangeEntry's `current` is the
 * real, live value (the owned Skill/Spell/Damage-Effect item's actual
 * system.rank), not a per-render bonus-bag accumulator that starts at 0
 * every aggregation pass - so Override ("set Rank to exactly X"), Upgrade
 * ("at least Rank X"), and Downgrade ("at most Rank X") are all semantically
 * sound there. For "stat"/"resource"/"rollMode"/"custom", those same three
 * modes only ever look like they work when exactly one item contributes to
 * that key (Override then equals what Add would've produced against a
 * zeroed accumulator) - with two contributing items the second Override
 * silently clobbers the first item's contribution instead of "overriding the
 * effective value" the way the label implies. Add/Subtract stay correct for
 * any number of contributors regardless; Multiply is now ALSO correct for
 * any number of contributors wherever a real base value is available to
 * scale (currently: "stat" targets, and "resource" target "dr" only - see
 * accumulateBonus's doc comment and applyOneChange's "resource" case for
 * exactly why "hb.max"/"mana.max" don't qualify) and is otherwise left as
 * the pre-existing current*value no-op-for-a-first-contributor arithmetic
 * for "rollMode"/"custom" (no real base exists for an arbitrary bag key) and
 * for "hb.max"/"mana.max" specifically - unchanged by this fix either way,
 * but still offered since it's genuinely computed, just not always useful.
 * Add/Subtract/Multiply are offered as a group for all of "stat"/"resource"/
 * "rollMode"/"custom" regardless of which of those get Multiply's real fix,
 * since none of the three ever mis-fires the way Override/Upgrade/Downgrade
 * do on this path.
 *
 * "advancementBonus" is narrower still: applyOneChange's own "advancementBonus"
 * case (module/helpers/modifiers.mjs) never even reads `change.mode` - it
 * unconditionally does `advancementBonuses[key] += value`, so Subtract and
 * Multiply are ALSO no-ops there today (Subtract only "works" if the author
 * manually types a negative value; Multiply does nothing), not just
 * Override/Upgrade/Downgrade. That's a separate, pre-existing gap from the
 * one this fix targets (not the zeroed-accumulator issue - mode is ignored
 * entirely, not miscomputed) and out of scope to fix here, but the dropdown
 * should not offer options that visibly do nothing, so only Add is listed.
 *
 * A targetType absent from this map (currently just "skillDamage") gets the
 * full CARLRPG.changeModes list unfiltered - skillDamage implements Multiply
 * and Override itself, entirely separately from accumulateBonus (see
 * applyOneChange's "skillDamage" case pushing into entry.damage.multipliers/
 * .overrides), so its dropdown is deliberately left alone here.
 *
 * NOT applied to "resistance": that targetType's Mode dropdown is already a
 * pre-existing, separate oddity (applyOneChange's "resistance" case is pure
 * SET semantics and never reads change.mode at all, for any of the six
 * options) - out of scope for this fix, left as-is.
 *
 * Also NOT applied to a Class/Race item's "stat" ChangeEntry specifically -
 * see the `changeModeChoices` Handlebars helper (module/carl-rpg.mjs) for why
 * (those bake into the actor's real base value via race-class-grants.mjs,
 * never through accumulateBonus at all, so all six modes are correct there).
 */
CARLRPG.changeModesByTarget = {
  stat: ["add", "subtract", "multiply"],
  resource: ["add", "subtract", "multiply"],
  rollMode: ["add", "subtract", "multiply"],
  custom: ["add", "subtract", "multiply"],
  advancementBonus: ["add"],
  skillRank: ["add", "subtract", "multiply", "override", "upgrade", "downgrade"],
};

/** Only meaningful when a ChangeEntry.targetType is "skillDamage" - see change-entry.mjs. */
CARLRPG.damageDiceKinds = {
  base: "CARLRPG.DamageDiceKind.Base",
  rankDie: "CARLRPG.DamageDiceKind.RankDie",
  flat: "CARLRPG.DamageDiceKind.Flat",
  multiplier: "CARLRPG.DamageDiceKind.Multiplier",
};

/** What kind of thing a ChangeEntry.target points at. */
CARLRPG.changeTargetTypes = {
  stat: "CARLRPG.ChangeTarget.Stat",
  skillRank: "CARLRPG.ChangeTarget.SkillRank",
  skillDamage: "CARLRPG.ChangeTarget.SkillDamage",
  resource: "CARLRPG.ChangeTarget.Resource",
  rollMode: "CARLRPG.ChangeTarget.RollMode",
  custom: "CARLRPG.ChangeTarget.Custom",
  resistance: "CARLRPG.ChangeTarget.Resistance",
  advancementBonus: "CARLRPG.ChangeTarget.AdvancementBonus",
};

/**
 * The fixed, known set of ChangeEntry.target values for targetType
 * "resource" - the resource-bonus keys consumed by prepareDerivedData
 * (data/shared/derive-creature.mjs). Unlike Skill Rank/Skill Damage targets
 * (arbitrary homebrew skill names with no master list), this is a genuinely
 * closed, enumerable set, so it gets a real dropdown. Move and Step are a
 * Character's (system.details.move/step, in feet).
 */
CARLRPG.resourceTargets = {
  "hb.max": "CARLRPG.ResourceTarget.HbMax",
  "mana.max": "CARLRPG.ResourceTarget.ManaMax",
  dr: "CARLRPG.ResourceTarget.Dr",
  move: "CARLRPG.ResourceTarget.Move",
  step: "CARLRPG.ResourceTarget.Step",
};

/**
 * The fixed, known set of ChangeEntry.target values for targetType
 * "rollMode", read by CarlDice.rollEvadeCheck - a genuinely closed set,
 * unlike "custom" (kept free text - it's deliberately the escape hatch for
 * anything not covered by the other categories):
 *  - evadeBonus: a number added to Evade (sys.bonuses.evadeBonus);
 *  - evadeDice: a dice formula added to Evade Checks ("Add 1d4 to Evade
 *    Checks", Elf (High)) - collected as a list (sys.evadeDice), not summed.
 */
CARLRPG.rollModeTargets = {
  evadeBonus: "CARLRPG.RollModeTarget.EvadeBonus",
  evadeDice: "CARLRPG.RollModeTarget.EvadeDice",
};

CARLRPG.skillCategories = {
  attack: "CARLRPG.SkillCategory.Attack",
  utility: "CARLRPG.SkillCategory.Utility",
  passive: "CARLRPG.SkillCategory.Passive",
};

CARLRPG.attackTypes = {
  melee: "CARLRPG.AttackType.Melee",
  ranged: "CARLRPG.AttackType.Ranged",
};

/**
 * Whether a Skill's Ranks can rise through use - marking it, or grinding it
 * (CarlDice.isAdvancedByUse; Crawler Advancement, p.169-171). "Ranks in this
 * Skill only increase by magical means" closes it for the whole Skill
 * (Determine Value: magic-only) or past Rank 5 (Dodge, Cockroach:
 * passive-until-5). Set from the Limitation (helpers/advancement-gate.mjs);
 * the grinding errata (ruled 2026-12-17) made it what keeps a Passive Skill
 * from being ground.
 */
CARLRPG.advancementGates = {
  normal: "CARLRPG.AdvancementGate.Normal",
  "passive-until-5": "CARLRPG.AdvancementGate.PassiveUntil5",
  "magic-only": "CARLRPG.AdvancementGate.MagicOnly",
};

CARLRPG.castingKeywords = {
  attack: "CARLRPG.CastingKeyword.Attack",
  passive: "CARLRPG.CastingKeyword.Passive",
  interrupt: "CARLRPG.CastingKeyword.Interrupt",
  areaOfEffect: "CARLRPG.CastingKeyword.AreaOfEffect",
  mindControl: "CARLRPG.CastingKeyword.MindControl",
  heal: "CARLRPG.CastingKeyword.Heal",
};

// Who a heal can take (ranked-item-base.mjs `heals`; helpers/heal-targets.mjs).
// "" goes by the Range: "Self only" is Self, anything else Anyone.
CARLRPG.healsChoices = {
  "": "CARLRPG.Heals.ByRange",
  self: "CARLRPG.Heals.self",
  others: "CARLRPG.Heals.others",
  pets: "CARLRPG.Heals.pets",
  anyone: "CARLRPG.Heals.anyone",
};

CARLRPG.mobTiers = {
  neighborhood: "CARLRPG.MobTier.Neighborhood",
  borough: "CARLRPG.MobTier.Borough",
  city: "CARLRPG.MobTier.City",
  province: "CARLRPG.MobTier.Province",
  country: "CARLRPG.MobTier.Country",
  floor: "CARLRPG.MobTier.Floor",
};

/**
 * "Building a Mob" (p.270-272): a plain (non-Boss) Mob's stat-point budget -
 * a base of 1 in each Stat, and 3 points to spend per Level (e.g. a Level 6
 * Mob has 18 points to distribute). This is a DISTINCT rule from
 * bossSeverity below, not an implicit "tier 0" row of it - the book only
 * tabulates Boss severity in Table 50; a blank mobTier always uses these two
 * constants instead, never a bossSeverity lookup. See mob.mjs#prepareDerivedData.
 */
CARLRPG.mobBaseStat = 1;
CARLRPG.mobStatPointsPerLevel = 3;

/**
 * Table 51: Mob Level, Floor & Damage Dice (p.271-272) - the damage dice a
 * Mob's main Attack typically gets at its Level, lowest Level of each row
 * first. A Boss reads one row further down (p.271). Shown as a hint by the
 * Mob sheet's Attacks (helpers/mob-attacks.mjs typicalAttackDice) - never
 * enforced.
 */
CARLRPG.mobDamageDice = [
  { minLevel: 1, dice: 1 },
  { minLevel: 5, dice: 2 },
  { minLevel: 10, dice: 3 },
  { minLevel: 30, dice: 5 },
  { minLevel: 60, dice: 7 },
  { minLevel: 100, dice: 9 },
  { minLevel: 160, dice: 12 },
  { minLevel: 250, dice: 15 },
];

/**
 * Pets (p.228-232) - see module/data/pet.mjs and docs/companions-and-vehicles.md.
 *  - petBaseStats: "Pet, Level 1" (p.231); every Mod is +1.
 *  - petAttitudes: the taming ladder (p.230).
 *  - petRoles / petSpecialAbilityAllowance: chosen once Bonded (p.231) -
 *    Tank picks one Special Ability, Utility two, Aggressive none.
 *  - petAltMoves / petAltMoveFeet: the "swim or burrow with Move of 30ft, or
 *    flight or jump with Move 50ft" Special Ability.
 *  - petStartingSkills: every Pet's Slice Attack; petRoleSkills: Aggressive's
 *    "Gain the Back Claw and Bite Skills (Rank = Floor)".
 *  - petCommandStates: the Command Pet results (p.232, module/helpers/
 *    pet-command.mjs), each with the token status that shows it.
 *  - petLevelStepCap: Pets "level up twice as fast as crawlers do until they
 *    reach level 15".
 */
CARLRPG.petBaseStats = { str: 2, dex: 2, con: 2, int: 1, cha: 1 };
CARLRPG.petAttitudes = {
  hostile: "CARLRPG.Pet.Attitudes.hostile",
  calm: "CARLRPG.Pet.Attitudes.calm",
  friendly: "CARLRPG.Pet.Attitudes.friendly",
  bonded: "CARLRPG.Pet.Attitudes.bonded",
};
CARLRPG.petRoles = {
  tank: "CARLRPG.Pet.Roles.tank",
  aggressive: "CARLRPG.Pet.Roles.aggressive",
  utility: "CARLRPG.Pet.Roles.utility",
};
CARLRPG.petSpecialAbilityAllowance = { tank: 1, aggressive: 0, utility: 2 };
CARLRPG.petAltMoves = {
  swim: "CARLRPG.Pet.AltMoves.swim",
  burrow: "CARLRPG.Pet.AltMoves.burrow",
  flight: "CARLRPG.Pet.AltMoves.flight",
  jump: "CARLRPG.Pet.AltMoves.jump",
};
CARLRPG.petAltMoveFeet = { swim: 30, burrow: 30, flight: 50, jump: 50 };
CARLRPG.petStartingSkills = ["Slice Attack"];
CARLRPG.petRoleSkills = { aggressive: ["Back Claw", "Bite"] };
CARLRPG.petCommandStates = {
  free: {
    label: "CARLRPG.Pet.Command.States.free",
    status: "carlPetFree",
    img: "icons/svg/upgrade.svg",
  },
  restricted: {
    label: "CARLRPG.Pet.Command.States.restricted",
    status: "carlPetRestricted",
    img: "icons/svg/target.svg",
  },
  stayingOut: {
    label: "CARLRPG.Pet.Command.States.stayingOut",
    status: "carlPetStayingOut",
    img: "icons/svg/downgrade.svg",
  },
  hiding: {
    label: "CARLRPG.Pet.Command.States.hiding",
    status: "carlPetHiding",
    img: "icons/svg/invisible.svg",
  },
};
CARLRPG.petLevelStepCap = 15;

/**
 * Vehicles (p.72-73) - see module/data/vehicle.mjs and docs/companions-and-vehicles.md.
 *  - vehiclePresets: Table 7 (Move, Size, DR, Occupancy, cargo), plus the
 *    name of the Skill that drives it: Chopper Pilot for two wheels, Driving
 *    for "three or more wheels or tracks" (a skateboard has four). Any Skill
 *    can drive a vehicle; what its Ranks give the driver are its own Upgrade
 *    tiers' vehicle fields (module/data/shared/upgrade-tier.mjs).
 *  - drivingOutcomes: Table 6, per Degree - this round's Move (a factor of
 *    full Move, or feet lost), HB slots of damage (10% = 1 slot, 30% = 3,
 *    ignoring DR), Advantage on the next operating Check, the Critical Hit
 *    choice, and the stall.
 *  Mounted-only weapons (a Lance) are marked on the Skill (system.mounted).
 */
CARLRPG.vehiclePresets = {
  skateboard: {
    label: "CARLRPG.Vehicle.Presets.skateboard",
    move: 30,
    size: 2,
    dr: 0,
    occupancy: 1,
    cargo: 0,
    driveSkill: "Driving",
  },
  bicycle: {
    label: "CARLRPG.Vehicle.Presets.bicycle",
    move: 40,
    size: 3,
    dr: 0,
    occupancy: 2,
    cargo: 0,
    driveSkill: "Chopper Pilot",
  },
  tank: {
    label: "CARLRPG.Vehicle.Presets.tank",
    move: 50,
    size: 6,
    dr: 10,
    occupancy: 4,
    cargo: 0,
    driveSkill: "Driving",
  },
  eighteenWheeler: {
    label: "CARLRPG.Vehicle.Presets.eighteenWheeler",
    move: 60,
    size: 7,
    dr: 4,
    occupancy: 4,
    cargo: 50,
    driveSkill: "Driving",
  },
  largeTruck: {
    label: "CARLRPG.Vehicle.Presets.largeTruck",
    move: 70,
    size: 6,
    dr: 4,
    occupancy: 3,
    cargo: 5,
    driveSkill: "Driving",
  },
  sedan: {
    label: "CARLRPG.Vehicle.Presets.sedan",
    move: 80,
    size: 5,
    dr: 3,
    occupancy: 6,
    cargo: 0,
    driveSkill: "Driving",
  },
  sportscar: {
    label: "CARLRPG.Vehicle.Presets.sportscar",
    move: 100,
    size: 5,
    dr: 2,
    occupancy: 2,
    cargo: 0,
    driveSkill: "Driving",
  },
  motorcycle: {
    label: "CARLRPG.Vehicle.Presets.motorcycle",
    move: 120,
    size: 4,
    dr: 1,
    occupancy: 2,
    cargo: 0,
    driveSkill: "Chopper Pilot",
  },
};
CARLRPG.vehicleRoles = {
  driver: "CARLRPG.Vehicle.Roles.driver",
  passenger: "CARLRPG.Vehicle.Roles.passenger",
};
CARLRPG.drivingOutcomes = {
  criticalHit: {
    factor: 1,
    delta: 0,
    damageSlots: 0,
    advantageNext: false,
    critChoice: true,
    stall: false,
  },
  amazingSuccess: {
    factor: 1,
    delta: 0,
    damageSlots: 0,
    advantageNext: true,
    critChoice: false,
    stall: false,
  },
  standardSuccess: {
    factor: 1,
    delta: 0,
    damageSlots: 0,
    advantageNext: false,
    critChoice: false,
    stall: false,
  },
  nearMissFail: {
    factor: 1,
    delta: -5,
    damageSlots: 0,
    advantageNext: false,
    critChoice: false,
    stall: false,
  },
  standardFail: {
    factor: 0.5,
    delta: 0,
    damageSlots: 0,
    advantageNext: false,
    critChoice: false,
    stall: false,
  },
  majorFail: {
    factor: 0.5,
    delta: 0,
    damageSlots: 1,
    advantageNext: false,
    critChoice: false,
    stall: false,
  },
  criticalFail: {
    factor: 0,
    delta: 0,
    damageSlots: 3,
    advantageNext: false,
    critChoice: false,
    stall: true,
  },
};
/** Degrees in order, worst to best - Shock Absorbers step a Fail up one. */
CARLRPG.degreeOrder = [
  "criticalFail",
  "majorFail",
  "standardFail",
  "nearMissFail",
  "standardSuccess",
  "amazingSuccess",
  "criticalHit",
];
/** Nitrous Oxide: "Double Move for 3 rounds" (p.73). */
CARLRPG.nitrousRounds = 3;

/**
 * Table 50: Boss Severity (p.270). Every Boss tier shares the same base of 5
 * in each Stat (statBase, vs. a plain Mob's 1 above) - keyed per-tier here
 * anyway so a lookup never has to special-case it separately. hbSlotsBase is
 * added to the current Floor for a Boss's total HB slot count; a plain Mob
 * instead uses min(Level, 10) - see mob.mjs#prepareDerivedData.
 */
CARLRPG.bossSeverity = {
  neighborhood: { statBase: 5, statsPerLevel: 3, hbSlotsBase: 10 },
  borough: { statBase: 5, statsPerLevel: 4, hbSlotsBase: 15 },
  city: { statBase: 5, statsPerLevel: 5, hbSlotsBase: 20 },
  province: { statBase: 5, statsPerLevel: 6, hbSlotsBase: 25 },
  country: { statBase: 5, statsPerLevel: 8, hbSlotsBase: 30 },
  floor: { statBase: 5, statsPerLevel: 10, hbSlotsBase: 40 },
};

/**
 * The highest Rank a Skill/Spell reaches by Advancement, grinding or potions
 * unless a Race/Class raises it ("X Skill can be raised to Rank 20" -
 * the actor's rankCaps). See modifiers.mjs's skillRankCap.
 */
CARLRPG.skillRankCap = 15;

/**
 * Consumables (Item Rules, p.99 - module/helpers/consumables.mjs): the item
 * sheet's choices for a gear item's system.consumable.
 */
CARLRPG.consumableKinds = {
  "": "CARLRPG.Consumable.Kind.none",
  potion: "CARLRPG.Consumable.Kind.potion",
  scroll: "CARLRPG.Consumable.Kind.scroll",
  spellbook: "CARLRPG.Consumable.Kind.spellbook",
  other: "CARLRPG.Consumable.Kind.other",
};
CARLRPG.consumableMend = {
  "": "CARLRPG.Consumable.Mend.none",
  minor: "CARLRPG.Consumable.Mend.minor",
  any: "CARLRPG.Consumable.Mend.any",
  all: "CARLRPG.Consumable.Mend.all",
};
CARLRPG.consumablePermanent = {
  "": "CARLRPG.Consumable.Permanent.none",
  stat: "CARLRPG.Consumable.Permanent.stat",
  skill: "CARLRPG.Consumable.Permanent.skill",
};
CARLRPG.consumableUnits = {
  rounds: "CARLRPG.Consumable.Unit.rounds",
  minutes: "CARLRPG.Consumable.Unit.minutes",
  hours: "CARLRPG.Consumable.Unit.hours",
};

/**
 * Loot box tiers, Bronze to Celestial (p.21), and what a box of each holds
 * (Loot, pp.215-220; docs/loot-and-achievements.md, ruled 2026-11-19).
 *  - rolls: how many times a magic item's effect table is rolled (p.219);
 *    Bronze 0 - its item is mundane.
 *  - gold: "And almost always ... Gold" (pp.216-218), a Roll formula; ""
 *    for none (Celestial: "Sorry, no Gold").
 *  - The book's shape (p.216, ruled 2026-11-27): one item, "a consumable
 *    or two", plus gold. Bronze's item is mundane (p.219); from Silver up
 *    it's the magic item, and there's no mundane item besides.
 *  - magicItems: magic items per box (Tables 38-42); weakMagicChance: the
 *    chance each mundane item is a "weak magic" item from the "<Tier> Box:
 *    Weak Magic" table instead (it replaces the mundane item, not added).
 *  - consumables / mundane: how many rows to draw from the tier's
 *    "<Tier> Box: Consumables" / "<Tier> Box: Mundane" tables (a formula or
 *    a number; 0 for none) - or a themed box's (helpers/loot.mjs
 *    boxTableNames).
 *  - spellRank: a Spell Scroll's or Spellbook's Rank (Table 25, p.116 for
 *    Bronze to Platinum; Legendary and Celestial provisional).
 *  - skillX / statX: what "+X Skill/Stat Bonus" is worth (p.220). A
 *    percentage Stat bonus is of the recipient's Stat, rounded down and
 *    fixed when gained. `min` is the least it gives: Platinum +4 (the
 *    p.218 sample), rising with the tier - Legendary +5, Celestial +6 - so
 *    a rarer box never gives less than a Gold box's +3-5 (ruled 2026-11-19).
 *  - img / achievementImg: the tier's box art and achievement icon.
 *  - xValues: the p.220 text, shown with a rolled item.
 */
CARLRPG.lootBoxTiers = {
  bronze: {
    label: "CARLRPG.LootBox.Bronze.Label",
    rolls: 0,
    gold: "1d10",
    magicItems: 0,
    weakMagicChance: 1 / 3,
    consumables: "1d2",
    mundane: 1,
    spellRank: "1d4",
    skillX: null,
    statX: null,
    img: "systems/carl-rpg/assets/loot-boxes/bronze-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/bronze-achievement.svg",
  },
  silver: {
    label: "CARLRPG.LootBox.Silver.Label",
    rolls: 1,
    xValues: "CARLRPG.LootBox.Silver.XValues",
    gold: "1d10*100",
    magicItems: 1,
    weakMagicChance: 0,
    consumables: "1d2",
    mundane: 0,
    spellRank: "2d4",
    skillX: { min: 1, max: 1 },
    statX: { min: 2, max: 2 },
    img: "systems/carl-rpg/assets/loot-boxes/silver-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/silver-achievement.svg",
  },
  gold: {
    label: "CARLRPG.LootBox.Gold.Label",
    rolls: 2,
    xValues: "CARLRPG.LootBox.Gold.XValues",
    gold: "1d6*1000",
    magicItems: 1,
    weakMagicChance: 0,
    consumables: "1d2",
    mundane: 0,
    spellRank: "1d4",
    skillX: { min: 1, max: 3 },
    statX: { min: 3, max: 5 },
    img: "systems/carl-rpg/assets/loot-boxes/gold-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/gold-achievement.svg",
  },
  platinum: {
    label: "CARLRPG.LootBox.Platinum.Label",
    rolls: 3,
    xValues: "CARLRPG.LootBox.Platinum.XValues",
    gold: "2d6*1000",
    magicItems: 1,
    weakMagicChance: 0,
    consumables: "1d2",
    mundane: 0,
    spellRank: "2d4",
    skillX: { min: 2, max: 4 },
    statX: { percent: 5, min: 4 },
    img: "systems/carl-rpg/assets/loot-boxes/platinum-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/platinum-achievement.svg",
  },
  legendary: {
    label: "CARLRPG.LootBox.Legendary.Label",
    rolls: 4,
    xValues: "CARLRPG.LootBox.Legendary.XValues",
    gold: "1d10*10000",
    magicItems: 1,
    weakMagicChance: 0,
    consumables: "1d2",
    mundane: 0,
    spellRank: "3d4",
    skillX: { min: 5, max: 5 },
    statX: { percent: 10, min: 5 },
    img: "systems/carl-rpg/assets/loot-boxes/legendary-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/legendary-achievement.svg",
  },
  celestial: {
    label: "CARLRPG.LootBox.Celestial.Label",
    rolls: 5,
    xValues: "CARLRPG.LootBox.Celestial.XValues",
    gold: "",
    magicItems: 1,
    weakMagicChance: 0,
    consumables: "1d2",
    mundane: 0,
    spellRank: "4d4",
    skillX: { min: 6, max: 6 },
    statX: { percent: 20, min: 6 },
    img: "systems/carl-rpg/assets/loot-boxes/celestial-box.webp",
    achievementImg: "systems/carl-rpg/assets/achievements/celestial-achievement.svg",
  },
};

/**
 * Damage types Table 10 (p.93) lists as Uncommon - what Enchanted
 * Clothing's "Resistance to an uncommon damage type" (Table 40) picks from.
 */
CARLRPG.uncommonDamageTypes = [
  "acid",
  "electric",
  "force",
  "holy",
  "ice",
  "necrotic",
  "psychic",
  "sonic",
];

/**
 * Words a rolled magic item's name is made from (p.220: "The [thing] of the
 * [adjective] [creator/mob/deity/boss]", with "Enchanted" in front at Gold,
 * Platinum and Legendary) - the GM renames it at will. A thing names where
 * it's worn: `slot` (a CARLRPG.wearSlots key) and, for an Accessory, its
 * `accessoryKind`. Table 38 says to choose "based on what the PCs wear or
 * what viewers would find funny".
 *
 * The lists (0.8.10, docs/release-0.8.10.md) are things the dungeon gives
 * in the novels, filled out with more of the same kind. The dungeon mixes
 * modern and fantasy things, so each kind is one mixed list, not separate
 * modern and fantasy tables. Carl's own boxes lean Neutral and Modern, but
 * boxes are themed to the crawler, and the gear seen on other crawlers is
 * mostly Fantasy - so the lists are about a third each of Neutral, Modern
 * and Fantasy. `flavor` ("modern", "fantasy" or "neutral") records which
 * each is. Clothing is picked by body
 * slot first (pickMagicThing), so every slot is as likely as another
 * however long its list.
 */
CARLRPG.magicItemNames = {
  enchantedTiers: ["gold", "platinum", "legendary"],
  things: {
    mundane: [
      { name: "Frying Pan", slot: "held", flavor: "neutral" },
      { name: "Umbrella", slot: "held", flavor: "modern" },
      { name: "Tire Iron", slot: "held", flavor: "modern" },
      { name: "Garden Gnome", slot: "held", flavor: "modern" },
      { name: "Selfie Stick", slot: "held", flavor: "modern" },
      { name: "Lunchbox", slot: "held", flavor: "modern" },
      { name: "Fireplace Poker", slot: "held", flavor: "neutral" },
      { name: "Baseball Bat", slot: "held", flavor: "modern" },
      { name: "Rolling Pin", slot: "held", flavor: "neutral" },
      { name: "Golf Club", slot: "held", flavor: "modern" },
      { name: "Ball Peen Hammer", slot: "held", flavor: "modern" },
      { name: "Hairbrush", slot: "held", flavor: "neutral" },
      { name: "Bagpipes", slot: "held", flavor: "neutral" },
      { name: "Slingshot", slot: "held", flavor: "neutral" },
      { name: "Boomerang", slot: "held", flavor: "neutral" },
      { name: "Spatula", slot: "held", flavor: "neutral" },
      { name: "Garden Sprayer", slot: "held", flavor: "modern" },
      { name: "Police Baton", slot: "held", flavor: "modern" },
      { name: "Plunger", slot: "held", flavor: "modern" },
      { name: "Walking Stick", slot: "held", flavor: "neutral" },
      { name: "Lantern", slot: "held", flavor: "fantasy" },
      { name: "Wand", slot: "held", flavor: "fantasy" },
      { name: "Scepter", slot: "held", flavor: "fantasy" },
      { name: "Tambourine", slot: "held", flavor: "neutral" },
      { name: "Cooking Pot", slot: "held", flavor: "neutral" },
      { name: "Broom", slot: "held", flavor: "neutral" },
      { name: "Torch", slot: "held", flavor: "fantasy" },
      { name: "Lute", slot: "held", flavor: "fantasy" },
      { name: "Goblet", slot: "held", flavor: "fantasy" },
      { name: "Candelabra", slot: "held", flavor: "fantasy" },
      { name: "Hourglass", slot: "held", flavor: "fantasy" },
      { name: "Crystal Ball", slot: "held", flavor: "fantasy" },
      { name: "Censer", slot: "held", flavor: "fantasy" },
      { name: "Shepherd's Crook", slot: "held", flavor: "fantasy" },
      { name: "Spyglass", slot: "held", flavor: "fantasy" },
    ],
    clothing: [
      { name: "Cap", slot: "head", flavor: "modern" },
      { name: "Cowboy Hat", slot: "head", flavor: "modern" },
      { name: "Top Hat", slot: "head", flavor: "neutral" },
      { name: "Bowler Hat", slot: "head", flavor: "neutral" },
      { name: "Beret", slot: "head", flavor: "neutral" },
      { name: "Knit Beanie", slot: "head", flavor: "modern" },
      { name: "Bandana", slot: "head", flavor: "neutral" },
      { name: "Sunglasses", slot: "head", flavor: "modern" },
      { name: "Tiara", slot: "head", flavor: "fantasy" },
      { name: "Crown", slot: "head", flavor: "fantasy" },
      { name: "Helmet", slot: "head", flavor: "fantasy" },
      { name: "Wizard Hat", slot: "head", flavor: "fantasy" },
      { name: "Sailor Cap", slot: "head", flavor: "modern" },
      { name: "Headband", slot: "head", flavor: "neutral" },
      { name: "Straw Hat", slot: "head", flavor: "neutral" },
      { name: "Mask", slot: "head", flavor: "neutral" },
      { name: "Traffic Cone Hat", slot: "head", flavor: "modern" },
      { name: "Boonie Hat", slot: "head", flavor: "modern" },
      { name: "Circlet", slot: "head", flavor: "fantasy" },
      { name: "Hood", slot: "head", flavor: "fantasy" },
      { name: "Horned Helm", slot: "head", flavor: "fantasy" },
      { name: "Hoodie", slot: "torso", flavor: "modern" },
      { name: "T-Shirt", slot: "torso", flavor: "modern" },
      { name: "Graphic Tee", slot: "torso", flavor: "modern" },
      { name: "Leather Jacket", slot: "torso", flavor: "modern" },
      { name: "Patch Jacket", slot: "torso", flavor: "modern" },
      { name: "Tuxedo Jacket", slot: "torso", flavor: "modern" },
      { name: "Sweater", slot: "torso", flavor: "modern" },
      { name: "Robe", slot: "torso", flavor: "fantasy" },
      { name: "Breastplate", slot: "torso", flavor: "fantasy" },
      { name: "Chain Shirt", slot: "torso", flavor: "fantasy" },
      { name: "Jerkin", slot: "torso", flavor: "fantasy" },
      { name: "Tunic", slot: "torso", flavor: "fantasy" },
      { name: "Ghillie Suit", slot: "torso", flavor: "modern" },
      { name: "Corset", slot: "torso", flavor: "neutral" },
      { name: "Waistcoat", slot: "torso", flavor: "neutral" },
      { name: "Poncho", slot: "torso", flavor: "neutral" },
      { name: "Vest", slot: "torso", flavor: "neutral" },
      { name: "Shirt", slot: "torso", flavor: "neutral" },
      { name: "Coat", slot: "torso", flavor: "neutral" },
      { name: "Apron", slot: "torso", flavor: "neutral" },
      { name: "Brigandine", slot: "torso", flavor: "fantasy" },
      { name: "Gambeson", slot: "torso", flavor: "fantasy" },
      { name: "Doublet", slot: "torso", flavor: "fantasy" },
      { name: "Bracers", slot: "arms", flavor: "fantasy" },
      { name: "Vambraces", slot: "arms", flavor: "fantasy" },
      { name: "Elbow Pads", slot: "arms", flavor: "modern" },
      { name: "Arm Warmers", slot: "arms", flavor: "modern" },
      { name: "Sleeves", slot: "arms", flavor: "neutral" },
      { name: "Armband", slot: "arms", flavor: "neutral" },
      { name: "Pauldrons", slot: "arms", flavor: "fantasy" },
      { name: "Shoulder Pads", slot: "arms", flavor: "modern" },
      { name: "Arm Guards", slot: "arms", flavor: "neutral" },
      { name: "Sweatbands", slot: "arms", flavor: "modern" },
      { name: "Spaulders", slot: "arms", flavor: "fantasy" },
      { name: "Arm Wraps", slot: "arms", flavor: "neutral" },
      { name: "Mittens", slot: "gloves", flavor: "neutral" },
      { name: "Gauntlets", slot: "gloves", flavor: "fantasy" },
      { name: "Fingerless Gloves", slot: "gloves", flavor: "modern" },
      { name: "Gardening Gloves", slot: "gloves", flavor: "modern" },
      { name: "Boxing Gloves", slot: "gloves", flavor: "modern" },
      { name: "Leather Gloves", slot: "gloves", flavor: "neutral" },
      { name: "Work Gloves", slot: "gloves", flavor: "modern" },
      { name: "Silk Gloves", slot: "gloves", flavor: "neutral" },
      { name: "Hand Wraps", slot: "gloves", flavor: "neutral" },
      { name: "Gloves", slot: "gloves", flavor: "neutral" },
      { name: "Long Gloves", slot: "gloves", flavor: "neutral" },
      { name: "Mail Gloves", slot: "gloves", flavor: "fantasy" },
      { name: "Falconer's Gloves", slot: "gloves", flavor: "fantasy" },
      { name: "Archer's Glove", slot: "gloves", flavor: "fantasy" },
      { name: "Sweatpants", slot: "legs", flavor: "modern" },
      { name: "Jeans", slot: "legs", flavor: "modern" },
      { name: "Cargo Shorts", slot: "legs", flavor: "modern" },
      { name: "Boxer Shorts", slot: "legs", flavor: "modern" },
      { name: "Kilt", slot: "legs", flavor: "neutral" },
      { name: "Greaves", slot: "legs", flavor: "fantasy" },
      { name: "Kneepads", slot: "legs", flavor: "modern" },
      { name: "Leggings", slot: "legs", flavor: "neutral" },
      { name: "Skirt", slot: "legs", flavor: "neutral" },
      { name: "Lederhosen", slot: "legs", flavor: "neutral" },
      { name: "Trousers", slot: "legs", flavor: "neutral" },
      { name: "Shorts", slot: "legs", flavor: "neutral" },
      { name: "Chainmail Trousers", slot: "legs", flavor: "fantasy" },
      { name: "Loincloth", slot: "legs", flavor: "fantasy" },
      { name: "Breeches", slot: "legs", flavor: "fantasy" },
      { name: "Tassets", slot: "legs", flavor: "fantasy" },
      { name: "Sneakers", slot: "feet", flavor: "modern" },
      { name: "Boots", slot: "feet", flavor: "neutral" },
      { name: "Slippers", slot: "feet", flavor: "neutral" },
      { name: "Sandals", slot: "feet", flavor: "neutral" },
      { name: "Flip-Flops", slot: "feet", flavor: "modern" },
      { name: "High Heels", slot: "feet", flavor: "modern" },
      { name: "Combat Boots", slot: "feet", flavor: "modern" },
      { name: "Clogs", slot: "feet", flavor: "neutral" },
      { name: "Socks", slot: "feet", flavor: "neutral" },
      { name: "Sabatons", slot: "feet", flavor: "fantasy" },
      { name: "Cowboy Boots", slot: "feet", flavor: "modern" },
      { name: "Moccasins", slot: "feet", flavor: "neutral" },
      { name: "Riding Boots", slot: "feet", flavor: "neutral" },
      { name: "Pointed Shoes", slot: "feet", flavor: "fantasy" },
      { name: "Hobnailed Boots", slot: "feet", flavor: "fantasy" },
      { name: "Pilgrim's Sandals", slot: "feet", flavor: "fantasy" },
      { name: "Jester's Shoes", slot: "feet", flavor: "fantasy" },
    ],
    accessory: [
      { name: "Ring", slot: "accessory", flavor: "neutral" },
      { name: "Toe Ring", slot: "accessory", flavor: "neutral" },
      { name: "Amulet", slot: "accessory", flavor: "fantasy" },
      { name: "Necklace", slot: "accessory", flavor: "neutral" },
      { name: "Gold Chain", slot: "accessory", flavor: "modern" },
      { name: "Pendant", slot: "accessory", flavor: "neutral" },
      { name: "Bracelet", slot: "accessory", flavor: "neutral" },
      { name: "Anklet", slot: "accessory", flavor: "neutral" },
      { name: "Patch", slot: "accessory", flavor: "modern" },
      { name: "Pinback Button", slot: "accessory", flavor: "modern" },
      { name: "Badge", slot: "accessory", flavor: "neutral" },
      { name: "Nipple Ring", slot: "accessory", flavor: "modern" },
      { name: "Earring", slot: "accessory", flavor: "neutral" },
      { name: "Brooch", slot: "accessory", flavor: "fantasy" },
      { name: "Signet Ring", slot: "accessory", flavor: "fantasy" },
      { name: "Talisman", slot: "accessory", flavor: "fantasy" },
      { name: "Torc", slot: "accessory", flavor: "fantasy" },
      { name: "Collar Charm", slot: "accessory", flavor: "neutral" },
      { name: "Lanyard", slot: "accessory", flavor: "modern" },
      { name: "Belt", slot: "accessory", flavor: "neutral", accessoryKind: "belt" },
      { name: "Cape", slot: "accessory", flavor: "fantasy", accessoryKind: "cape" },
      { name: "Cloak", slot: "accessory", flavor: "fantasy", accessoryKind: "cape" },
      { name: "Tattoo", slot: "tattoo", flavor: "neutral" },
    ],
  },
  adjectives: [
    "Bewildered",
    "Sweaty",
    "Furious",
    "Overconfident",
    "Slippery",
    "Forgotten",
    "Smug",
    "Hungry",
  ],
  creators: ["Goblin", "Gnome", "Bopca", "Llama", "Raccoon", "Hobgoblin", "Fairy", "Troll"],
};

/**
 * Church tiers (Acolyte/Devotee/Zealot, pp.163-164): a crawler's worship
 * Tier (system.deity.tier) and the Tier a deity's benefit `feature` needs.
 */
CARLRPG.featureTiers = {
  acolyte: "CARLRPG.FeatureTier.Acolyte",
  devotee: "CARLRPG.FeatureTier.Devotee",
  zealot: "CARLRPG.FeatureTier.Zealot",
};

/**
 * Required tithe (percent of looted gold) by worship Tier: 5% as an
 * Acolyte (p.163), 10% as a Devotee and 20% as a Zealot (p.164). Penance
 * doubles it, a second offense quadruples it (p.312) - see
 * module/helpers/worship.mjs.
 */
CARLRPG.titheByTier = {
  acolyte: 5,
  devotee: 10,
  zealot: 20,
};

/**
 * Table 11: Debuffs (Playing the Game, p. 96-97). Each entry carries:
 *  - `label` / `effect` / `mobEffect` - localized display text. `mobEffect`,
 *    where present, is the p.96 "Debuffs on Mobs or NPCs" rewording for a
 *    creature that never rolls its own d20 (shown on the Conditions tab
 *    tooltip via module/carl-rpg.mjs's `debuffEffectHint` helper).
 *  - `durationType` / `durationValue` - the default duration. For
 *    "rounds", `durationValue` counts END-OF-ROUND ticks, not rounds started:
 *    "until the end of the next round" is 2 (the end of the round it was
 *    applied in, then the end of the next one). Ticked down automatically by
 *    module/helpers/round-end.mjs.
 *  - `stackable` - whether a second application adds a second entry.
 *  - `mechanics` - the structured hooks the automation reads. Interpreted by
 *    module/helpers/debuff-effects.mjs (roll-time effects) and
 *    module/helpers/round-end.mjs (end-of-round/end-of-combat effects):
 *      penalty: N           "-N to all Checks" (per stack for a Stackable debuff).
 *      disadvantage: scope  "all" (every Check) | "sight" (sight-based Checks
 *                           only - surfaced as a dialog toggle) | "attack"
 *                           (Attacks only) | "nextAttack" (the next Attack,
 *                           then consumed) | "nextCheck" (the next Check of
 *                           any kind, then consumed) | "nextAction" (any roll
 *                           that is the creature's own Action, then consumed).
 *      endsAfterAction: true  Removed at the end of the creature's next
 *                           Action, whatever it is (Queasy, Staggered).
 *      noDexMod: true       Can't add DEX Mod to Attack or Evade.
 *      attackersGainAdvantage: true  Attacks against this creature have Advantage.
 *      dot: {formula, damageType}    Damage at the end of each round (p.96:
 *                           bypasses DR; Resistances/Immunities still apply).
 *      countdown: true      Dying's "CON Mod rounds until death" countdown;
 *                           each instance of damage also takes 1 off it.
 *      endsOnHealing: true  Removed when the creature regains >=1 HB slot.
 *      endsOnRest: kind     Removed by a rest of at least this length: "short" (2h),
 *                           "long" (8h) or "fullDay" (30h) - module/helpers/rest.mjs.
 *      endsWithCombat: true Removed when the Combat ends ("end of combat or
 *                           5 minutes").
 *      endsOnHbLoss: true   Removed when the creature loses >=1 HB slot.
 *      noHealing: true      Healing can't be applied.
 *      noSpells: true       Can't cast Spells.
 *      noActions: true      Can't take any Actions (rolls are blocked).
 *      halveMove: true      Move halved (once, however many stacks).
 *      noMove: true         Can't take Move Actions.
 *      noStep: true         Can't take a 10ft Step.
 *                           (These three only change what the Combat tab
 *                           shows - data/shared/derive-creature.mjs.)
 *      alsoApplies: [key]   Applying this debuff also applies these.
 *
 * On a Mob, every d20-shaped penalty becomes a change to the Mob's static
 * Difficulty instead (p.60/p.96): Disadvantage is -5 (Advantage +5; they
 * cancel, and two of the same don't combine), a "-X" penalty is -X, and a
 * Disadvantaged Mob Attack gives the target a free Evade Check. See
 * module/helpers/debuff-effects.mjs for both halves.
 * @type {Object}
 */
/**
 * When a Mob Attack's Debuff lands (module/data/mob-attack.mjs): "Some
 * attacks have additional effects... often when crawlers fail spectacularly
 * at Evading an Attack" (p.267) - "On an Evade Major Fail or worse, the
 * target gains the Burning Debuff."
 */
CARLRPG.mobAttackTriggers = {
  hit: "CARLRPG.MobAttack.Trigger.hit",
  majorFail: "CARLRPG.MobAttack.Trigger.majorFail",
  criticalFail: "CARLRPG.MobAttack.Trigger.criticalFail",
};

/** A Mob Attack's kind, for its chip on the sheet (module/helpers/mob-attacks.mjs attackKind). */
CARLRPG.mobAttackKinds = {
  melee: "CARLRPG.MobAttack.Kind.melee",
  ranged: "CARLRPG.MobAttack.Kind.ranged",
  area: "CARLRPG.MobAttack.Kind.area",
};

CARLRPG.debuffs = {
  blinded: {
    label: "CARLRPG.Debuff.Blinded.Label",
    effect: "CARLRPG.Debuff.Blinded.Effect",
    mobEffect: "CARLRPG.Debuff.Blinded.MobEffect",
    durationType: "rounds",
    durationValue: 2,
    stackable: false,
    mechanics: { disadvantage: "sight" },
  },
  bloodTrail: {
    label: "CARLRPG.Debuff.BloodTrail.Label",
    effect: "CARLRPG.Debuff.BloodTrail.Effect",
    mobEffect: "CARLRPG.Debuff.BloodTrail.MobEffect",
    durationType: "until-condition",
    stackable: true,
    mechanics: { dot: { formula: "1d6 + @floor", damageType: "" } },
  },
  burned: {
    label: "CARLRPG.Debuff.Burned.Label",
    effect: "CARLRPG.Debuff.Burned.Effect",
    mobEffect: "CARLRPG.Debuff.Burned.MobEffect",
    durationType: "real-minutes",
    durationValue: 5,
    stackable: false,
    mechanics: { dot: { formula: "1d10 + @floor", damageType: "fire" }, endsWithCombat: true },
  },
  drowning: {
    label: "CARLRPG.Debuff.Drowning.Label",
    effect: "CARLRPG.Debuff.Drowning.Effect",
    mobEffect: "CARLRPG.Debuff.Drowning.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { dot: { formula: "1d6 + @floor", damageType: "" } },
  },
  dying: {
    label: "CARLRPG.Debuff.Dying.Label",
    effect: "CARLRPG.Debuff.Dying.Effect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { countdown: true, noActions: true, endsOnHealing: true },
  },
  enraged: {
    label: "CARLRPG.Debuff.Enraged.Label",
    effect: "CARLRPG.Debuff.Enraged.Effect",
    durationType: "rounds",
    durationValue: 2,
    stackable: false,
  },
  fatigued: {
    label: "CARLRPG.Debuff.Fatigued.Label",
    effect: "CARLRPG.Debuff.Fatigued.Effect",
    mobEffect: "CARLRPG.Debuff.Fatigued.MobEffect",
    durationType: "until-condition",
    stackable: true,
    mechanics: { penalty: 1, endsOnRest: "long", halveMove: true },
  },
  held: {
    label: "CARLRPG.Debuff.Held.Label",
    effect: "CARLRPG.Debuff.Held.Effect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { attackersGainAdvantage: true, noMove: true, noStep: true },
  },
  longTermMajorInjury: {
    label: "CARLRPG.Debuff.LongTermMajorInjury.Label",
    effect: "CARLRPG.Debuff.LongTermMajorInjury.Effect",
    mobEffect: "CARLRPG.Debuff.LongTermMajorInjury.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { penalty: 5, endsOnRest: "fullDay" },
  },
  longTermMinorInjury: {
    label: "CARLRPG.Debuff.LongTermMinorInjury.Label",
    effect: "CARLRPG.Debuff.LongTermMinorInjury.Effect",
    mobEffect: "CARLRPG.Debuff.LongTermMinorInjury.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { penalty: 2, endsOnRest: "long" },
  },
  majorInjury: {
    label: "CARLRPG.Debuff.MajorInjury.Label",
    effect: "CARLRPG.Debuff.MajorInjury.Effect",
    mobEffect: "CARLRPG.Debuff.MajorInjury.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { penalty: 5, endsOnRest: "long" },
  },
  minorInjury: {
    label: "CARLRPG.Debuff.MinorInjury.Label",
    effect: "CARLRPG.Debuff.MinorInjury.Effect",
    mobEffect: "CARLRPG.Debuff.MinorInjury.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { penalty: 2, endsOnRest: "short" },
  },
  muted: {
    label: "CARLRPG.Debuff.Muted.Label",
    effect: "CARLRPG.Debuff.Muted.Effect",
    durationType: "real-minutes",
    durationValue: 5,
    stackable: false,
    mechanics: { noSpells: true, endsWithCombat: true },
  },
  poisoned: {
    label: "CARLRPG.Debuff.Poisoned.Label",
    effect: "CARLRPG.Debuff.Poisoned.Effect",
    mobEffect: "CARLRPG.Debuff.Poisoned.MobEffect",
    durationType: "until-condition",
    stackable: true,
    mechanics: { dot: { formula: "1d8 + @floor", damageType: "poison" } },
  },
  paralyzed: {
    label: "CARLRPG.Debuff.Paralyzed.Label",
    effect: "CARLRPG.Debuff.Paralyzed.Effect",
    durationType: "rounds",
    durationValue: 2,
    stackable: false,
    mechanics: { noActions: true },
  },
  queasy: {
    label: "CARLRPG.Debuff.Queasy.Label",
    effect: "CARLRPG.Debuff.Queasy.Effect",
    mobEffect: "CARLRPG.Debuff.Queasy.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { disadvantage: "nextAction", endsAfterAction: true },
  },
  sepsis: {
    label: "CARLRPG.Debuff.Sepsis.Label",
    effect: "CARLRPG.Debuff.Sepsis.Effect",
    mobEffect: "CARLRPG.Debuff.Sepsis.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: {
      dot: { formula: "1d10 + @floor", damageType: "poison" },
      alsoApplies: ["staggered"],
      endsOnHealing: true,
    },
  },
  shitFaced: {
    label: "CARLRPG.Debuff.ShitFaced.Label",
    effect: "CARLRPG.Debuff.ShitFaced.Effect",
    mobEffect: "CARLRPG.Debuff.ShitFaced.MobEffect",
    durationType: "real-minutes",
    durationValue: 10,
    stackable: false,
    mechanics: { disadvantage: "all" },
  },
  shocked: {
    label: "CARLRPG.Debuff.Shocked.Label",
    effect: "CARLRPG.Debuff.Shocked.Effect",
    durationType: "until-condition",
    stackable: false,
    // "Once you forfeit that Action": spent by the tracker (helpers/shocked.mjs).
    mechanics: { losesNextAction: true },
  },
  soreAsShit: {
    label: "CARLRPG.Debuff.SoreAsShit.Label",
    effect: "CARLRPG.Debuff.SoreAsShit.Effect",
    mobEffect: "CARLRPG.Debuff.SoreAsShit.MobEffect",
    durationType: "real-minutes",
    durationValue: 60,
    stackable: false,
    mechanics: { penalty: 1 },
  },
  staggered: {
    label: "CARLRPG.Debuff.Staggered.Label",
    effect: "CARLRPG.Debuff.Staggered.Effect",
    mobEffect: "CARLRPG.Debuff.Staggered.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { disadvantage: "nextAttack", endsAfterAction: true, noStep: true },
  },
  stiffLegs: {
    label: "CARLRPG.Debuff.StiffLegs.Label",
    effect: "CARLRPG.Debuff.StiffLegs.Effect",
    durationType: "real-minutes",
    durationValue: 5,
    stackable: false,
    mechanics: { endsWithCombat: true, noStep: true },
  },
  stunned: {
    label: "CARLRPG.Debuff.Stunned.Label",
    effect: "CARLRPG.Debuff.Stunned.Effect",
    mobEffect: "CARLRPG.Debuff.Stunned.MobEffect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { disadvantage: "nextCheck" },
  },
  takeDown: {
    label: "CARLRPG.Debuff.TakeDown.Label",
    effect: "CARLRPG.Debuff.TakeDown.Effect",
    durationType: "until-condition",
    stackable: false,
    mechanics: { attackersGainAdvantage: true },
  },
  terrified: {
    label: "CARLRPG.Debuff.Terrified.Label",
    effect: "CARLRPG.Debuff.Terrified.Effect",
    mobEffect: "CARLRPG.Debuff.Terrified.MobEffect",
    durationType: "rounds",
    durationValue: 2,
    stackable: false,
    mechanics: { disadvantage: "attack", endsOnHbLoss: true, noMove: true, noStep: true },
  },
  theTaint: {
    label: "CARLRPG.Debuff.TheTaint.Label",
    effect: "CARLRPG.Debuff.TheTaint.Effect",
    durationType: "real-minutes",
    durationValue: 5,
    stackable: false,
    mechanics: { noHealing: true, endsWithCombat: true },
  },
  woozy: {
    label: "CARLRPG.Debuff.Woozy.Label",
    effect: "CARLRPG.Debuff.Woozy.Effect",
    mobEffect: "CARLRPG.Debuff.Woozy.MobEffect",
    durationType: "rounds",
    durationValue: 2,
    stackable: false,
    mechanics: { noDexMod: true },
  },
};

/** Degrees of success/failure for a d20 Check (Playing the Game, p. 60-61, 79-80). */
CARLRPG.degreesOfSuccess = {
  criticalHit: "CARLRPG.Degree.CriticalHit",
  amazingSuccess: "CARLRPG.Degree.AmazingSuccess",
  standardSuccess: "CARLRPG.Degree.StandardSuccess",
  nearMissFail: "CARLRPG.Degree.NearMissFail",
  standardFail: "CARLRPG.Degree.StandardFail",
  majorFail: "CARLRPG.Degree.MajorFail",
  criticalFail: "CARLRPG.Degree.CriticalFail",
};
