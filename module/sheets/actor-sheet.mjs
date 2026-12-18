const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;
import { onAddArrayItem, onDeleteArrayItem } from "../helpers/array-editor.mjs";
import {
  addInherentSpellDetails,
  castInherentSpell,
  inherentSpellRows,
  inherentTooltipHtml,
  isInherentCopy,
} from "../helpers/inherent-spells.mjs";
import { onToggleDrawer } from "../helpers/drawer-toggle.mjs";
import {
  addConditionToActor,
  changeConditions,
  conditionOps,
  removeConditionFromActor,
} from "../helpers/conditions.mjs";
import { cooldownChipHtml, cooldownSignature, cooldownTooltipHtml } from "../helpers/cooldowns.mjs";
import DragDropMixin from "./mixins/drag-drop-mixin.mjs";
import CarlSpendStatPointsDialog from "../apps/spend-stat-points-dialog.mjs";
import CrawlerCreation from "../apps/crawler-creation.mjs";
import { injectBloodSplatter } from "../helpers/window-chrome.mjs";
import {
  assignItemToSlot,
  slotRefusal,
  clearSlot,
  isItemWorn,
  resolveSlotValue,
  tattooBonusCounts,
  TATTOO_BONUS_LIMIT,
  unwearItem,
} from "../helpers/equip-slots.mjs";
import CarlDice, { evaluateMobConstant } from "../dice/dice.mjs";
import {
  MOB_ATTACK_TYPE,
  attackKind,
  mobAttacksOf,
  typicalAttackDice,
} from "../helpers/mob-attacks.mjs";
import { isLootBoxItem, takeLootItem } from "../helpers/loot-box.mjs";
import { isCrawler, isPet, isVehicle } from "../helpers/actor-kinds.mjs";
import {
  BLANK_ROUND,
  resolveOccupant,
  roundStamp,
  vehicleOccupants,
  vehicleStatus,
} from "../helpers/vehicle-state.mjs";
import {
  activateNitrous,
  applyVehiclePreset,
  boardVehicle,
  exitVehicle,
  setDriver,
  toggleParked,
  updateVehicle,
} from "../helpers/vehicles.mjs";
import { canDrive, rollDrivingCheck } from "../helpers/vehicle-driving.mjs";
import {
  canHotlist,
  hotlistRows,
  isInHotlist,
  promptHotlistPick,
  refuseWhileSwapping,
  toggleHotlist,
  useHotlistSlot,
} from "../helpers/hotlist.mjs";
import { rollRam } from "../helpers/vehicle-ram.mjs";
import { fireAsMobCrew, fireVehicleWeapon, gunnersFor } from "../helpers/vehicle-weapons.mjs";
import { damageEffectFits, effectiveRank } from "../helpers/modifiers.mjs";
import { petOwner } from "../helpers/pets.mjs";
import { commandPet, describePetCommand, petFight } from "../helpers/pet-command.mjs";
import { showCarlDialog } from "../apps/carl-dialog.mjs";
import { PERMANENT_POTION_LIMIT } from "../helpers/consumables.mjs";
import { MOB_KILL_SORTS, sortedMobKills } from "../helpers/mob-kills.mjs";
import {
  boonAvailable,
  deityBenefitApplies,
  describeDeity,
  receiveBoon,
  tierRank,
  worshipSuspended,
} from "../helpers/worship.mjs";
import { degreeLabel, evadeModifier } from "../helpers/rules.mjs";
import { describeDefenses, describeEvade, describeRanks } from "../helpers/bonus-sources.mjs";
import { gearSkillSources } from "../helpers/gear-skills.mjs";
import { keepStoredForBlankNumbers, mergeSystemSubmit } from "../helpers/form-arrays.mjs";
import { attackDifficultyParts } from "../helpers/attack-targets.mjs";
import { resolveDifficultyRows } from "../helpers/debuff-effects.mjs";
import { currentFloor } from "../helpers/floor.mjs";
import {
  enrichDescription,
  itemDescriptions,
  rangeTooltipHtml,
  itemTooltips,
  namedItemTooltips,
} from "../helpers/rich-text.mjs";
import { esc, labelChoices } from "../helpers/html.mjs";
import { itemFor, itemRow } from "../helpers/sheet-rows.mjs";
import { boxTierRank } from "../helpers/boxes.mjs";
import { achievementsOf, awardAchievement, definitionFor } from "../helpers/achievements.mjs";
import { confirmUndoable, deleteItemAsking } from "../helpers/confirm.mjs";
import {
  createFolder,
  deleteFolder,
  fileItem,
  fileItemData,
  hasFolder,
  inventoryEntries,
  inventoryFolders,
  moveInventoryEntry,
  renameFolder,
} from "../helpers/inventory-folders.mjs";
import { findStack, stackOrCreate } from "../helpers/stacking.mjs";
import { effectiveManaCost } from "../helpers/mana-cost.mjs";
import { formatList } from "../helpers/lists.mjs";
import {
  askTattooPlacement,
  placementLabel,
  placementTooltipHtml,
  placementUpdate,
  tattooPlacement,
} from "../helpers/tattoo-placement.mjs";

/** Drag data type of an Inventory folder dragged by its header (#45). */
const FOLDER_DRAG = "CarlInventoryFolder";

/** Skill list order on the sheet (skill.mjs `category`); anything else sorts last. */
const SKILL_CATEGORY_ORDER = ["attack", "utility", "passive"];

/** Position of a Skill's category in SKILL_CATEGORY_ORDER (unknown last). */
const skillCategoryRank = (category) =>
  SKILL_CATEGORY_ORDER.indexOf(category) + 1 || SKILL_CATEGORY_ORDER.length + 1;

/**
 * A summary of an actor's effective Resistances for the Resistances button
 * (abilities.hbs / abilities-mob.hbs): one kind in words ("Resist 2"),
 * more than one as an icon and a count each, none as nothing.
 * @param {object} sys  The actor's system data.
 * @returns {{text?: string, parts?: {state: string, n: number, icon: string, tooltip: string}[]}}
 */
function resistanceSummary(sys) {
  const counts = { resist: 0, immune: 0, vulnerable: 0 };
  for (const state of Object.values(sys.resistancesEffective ?? {})) {
    if (state in counts) counts[state] += 1;
  }
  const label = (state, n) => game.i18n.format(`CARLRPG.Actor.ResistSummary.${state}`, { n });
  const kinds = Object.entries(counts).filter(([, n]) => n);
  if (!kinds.length) return {};
  if (kinds.length === 1) return { text: label(...kinds[0]) };
  // More than one kind doesn't fit the Defenses row as words (issue #38):
  // an icon and a count for each, named on hover.
  return {
    parts: kinds.map(([state, n]) => ({
      state,
      n,
      icon: RESIST_ICONS[state],
      tooltip: label(state, n),
    })),
  };
}

/** The Resistances chip's icon for each kind (resistanceSummary). */
const RESIST_ICONS = { resist: "fa-shield", immune: "fa-ban", vulnerable: "fa-heart-crack" };

/**
 * Extend the basic ActorSheet with some very simple modifications
 * @extends {ActorSheetV2}
 * @mixes {HandlebarsApplication}
 * @mixes {DragDropMixin}
 */
export class CarlRPGActorSheet extends DragDropMixin(HandlebarsApplicationMixin(ActorSheetV2)) {
  /**
   * A crawler's sheet: 8px wider than a Mob's or a Pet's, for its Defenses
   * row's three kinds of Resistance (#38).
   */
  static CHARACTER_WIDTH = 708;

  /**
   * A crawler's sheet opens wider (one class draws every Actor type),
   * unless the opener asked for a width.
   * @override
   */
  _initializeApplicationOptions(options) {
    const asked = options.position?.width;
    options = super._initializeApplicationOptions(options);
    if (options.document?.type === "character" && asked === undefined) {
      options.position.width = CarlRPGActorSheet.CHARACTER_WIDTH;
    }
    return options;
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["carl-rpg", "themed", "theme-dark", "sheet", "actor"],
    position: { width: 700, height: 750 },
    form: {
      submitOnChange: true,
    },
    actions: {
      editItem: CarlRPGActorSheet.#editItem,
      createItem: CarlRPGActorSheet.#createItem,
      deleteItem: CarlRPGActorSheet.#deleteItem,
      roll: CarlRPGActorSheet.#onRoll,
      rollEvade: CarlRPGActorSheet.#onRollEvade,
      chooseAttack: CarlRPGActorSheet.#onChooseAttack,
      untrainedCheck: CarlRPGActorSheet.#onUntrainedCheck,
      rollMobAttack: CarlRPGActorSheet.#onRollMobAttack,
      rollStat: CarlRPGActorSheet.#onRollStat,
      toggleMark: CarlRPGActorSheet.#onToggleMark,
      toggleEquipped: CarlRPGActorSheet.#onToggleEquipped,
      castInherent: CarlRPGActorSheet.#onCastInherent,
      addCondition: CarlRPGActorSheet.#onAddCondition,
      addArrayItem: CarlRPGActorSheet.#onAddArrayItem,
      deleteArrayItem: CarlRPGActorSheet.#onDeleteArrayItem,
      toggleDrawer: CarlRPGActorSheet.#onToggleDrawer,
      toggleBoxes: CarlRPGActorSheet.#onToggleBoxes,
      createInventoryFolder: CarlRPGActorSheet.#onCreateInventoryFolder,
      renameInventoryFolder: CarlRPGActorSheet.#onRenameInventoryFolder,
      deleteInventoryFolder: CarlRPGActorSheet.#onDeleteInventoryFolder,
      toggleInventoryFolder: CarlRPGActorSheet.#onToggleInventoryFolder,
      setHbValue: CarlRPGActorSheet.#onSetHbValue,
      setShieldValue: CarlRPGActorSheet.#onSetShieldValue,
      spendStatPoints: CarlRPGActorSheet.#onSpendStatPoints,
      createCrawler: CarlRPGActorSheet.#onCreateCrawler,
      clearSlot: CarlRPGActorSheet.#onClearSlot,
      tattooPlacement: CarlRPGActorSheet.#onTattooPlacement,
      sortList: CarlRPGActorSheet.#onSortList,
      sortMobKills: CarlRPGActorSheet.#onSortMobKills,
      commandPet: CarlRPGActorSheet.#onCommandPet,
      openPetOwner: CarlRPGActorSheet.#onOpenPetOwner,
      drivingCheck: CarlRPGActorSheet.#onDrivingCheck,
      stopCheck: CarlRPGActorSheet.#onStopCheck,
      ramVehicle: CarlRPGActorSheet.#onRamVehicle,
      boardVehicle: CarlRPGActorSheet.#onBoardVehicle,
      boardSelected: CarlRPGActorSheet.#onBoardSelected,
      exitVehicle: CarlRPGActorSheet.#onExitVehicle,
      setDriver: CarlRPGActorSheet.#onSetDriver,
      openOccupant: CarlRPGActorSheet.#onOpenOccupant,
      toggleParked: CarlRPGActorSheet.#onToggleParked,
      resetVehicleRound: CarlRPGActorSheet.#onResetVehicleRound,
      activateNitrous: CarlRPGActorSheet.#onActivateNitrous,
      fireVehicleWeapon: CarlRPGActorSheet.#onFireVehicleWeapon,
      useHotlist: CarlRPGActorSheet.#onUseHotlist,
      pickHotlist: CarlRPGActorSheet.#onPickHotlist,
      toggleHotlist: CarlRPGActorSheet.#onToggleHotlist,
      applyVehiclePreset: CarlRPGActorSheet.#onApplyVehiclePreset,
      resetUpgradeUse: CarlRPGActorSheet.#onResetUpgradeUse,
      showResistances: CarlRPGActorSheet.#onShowResistances,
      receiveBoon: CarlRPGActorSheet.#onReceiveBoon,
      addWorshipDay: CarlRPGActorSheet.#onAddWorshipDay,
      setMissedOfferings: CarlRPGActorSheet.#onSetMissedOfferings,
      toggleMobResistances: CarlRPGActorSheet.#onToggleMobResistances,
    },
  };

  /** Whether a Mob's Resistances grid is open under its Defenses (abilities-mob.hbs). */
  #mobResistancesOpen = false;

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "abilities", label: "CARLRPG.Tab.Abilities" },
        // Inventory before Skills (ruled 2026-11-18), for Characters and Mobs.
        { id: "items", label: "CARLRPG.Tab.Inventory" },
        { id: "skills", label: "CARLRPG.Tab.Skills" },
        { id: "features", label: "CARLRPG.Tab.Benefits" },
        { id: "conditions", label: "CARLRPG.Tab.Conditions" },
        { id: "defenses", label: "CARLRPG.Tab.Defenses" },
        { id: "pet", label: "CARLRPG.Tab.Pet" },
        { id: "description", label: "CARLRPG.Tab.Description" },
      ],
      initial: "abilities",
    },
  };

  /** @override */
  static PARTS = {
    header: {
      template: "systems/carl-rpg/templates/actor/parts/header.hbs",
    },
    tabs: {
      template: "templates/generic/tab-navigation.hbs",
    },
    abilities: {
      template: "systems/carl-rpg/templates/actor/parts/abilities.hbs",
      scrollable: [""],
    },
    items: {
      template: "systems/carl-rpg/templates/actor/parts/items-list.hbs",
      scrollable: [""],
    },
    skills: {
      template: "systems/carl-rpg/templates/actor/parts/skills-tab.hbs",
      scrollable: [""],
    },
    features: {
      template: "systems/carl-rpg/templates/actor/parts/features-list.hbs",
      scrollable: [""],
    },
    conditions: {
      template: "systems/carl-rpg/templates/actor/parts/conditions.hbs",
      scrollable: [""],
    },
    defenses: {
      template: "systems/carl-rpg/templates/actor/parts/defenses.hbs",
      scrollable: [""],
    },
    // A Pet's or Vehicle's Details tab (PART_TEMPLATES picks per type).
    pet: {
      template: "systems/carl-rpg/templates/actor/parts/pet-details.hbs",
      scrollable: [""],
    },
    description: {
      template: "systems/carl-rpg/templates/actor/parts/description.hbs",
      scrollable: [""],
    },
  };

  /**
   * Which primary tabs each actor type shows. A Pet's and a Vehicle's "pet"
   * slot is its Details tab - the setup it rarely needs in play
   * (pet-details.hbs, vehicle-details.hbs). A Character has none: its old
   * Pet page became Pet and Vehicle actors (helpers/companion-migration.mjs).
   * @type {Object<string, string[]>}
   */
  static TABS_BY_TYPE = {
    // A Character's first tab is Combat (Stats, Defenses, Hotlist,
    // Attacks), then Inventory, then Skills (and Spells). Its Defenses are
    // on the Combat tab's Stats column and Size is in the header, so it has
    // no Defenses tab. (The nav order is TABS' order; these say which show.)
    character: ["abilities", "items", "skills", "features", "conditions", "description"],
    // A Mob's (docs/mob-sheet.md) as the Character's, without Skills: Combat
    // (Stats, Defenses with its DR and Resistances, Attacks, then its Spells
    // and Mana), Inventory, Benefits, Debuffs, Notes. No Mob stat block has
    // Skills; the book's NPCs with "Additional Skills" are Bard patrons
    // (p.315), Character-sheet material (ruled 2026-11-18).
    mob: ["abilities", "items", "features", "conditions", "description"],
    pet: ["abilities", "items", "features", "conditions", "defenses", "pet", "description"],
    // An object: no Benefits, Debuffs or Defenses tab (Resistances are on its
    // Details tab). Its "abilities" slot is the Vehicle tab, "items" Cargo.
    vehicle: ["abilities", "items", "pet", "description"],
  };

  /**
   * Per-type templates for the parts whose layout differs by type. A Mob's
   * and a Pet's stat block (Level/Evade/Move/DR row, Attacks or Role
   * extras) is different enough from the PC-shaped Abilities tab (banked
   * stat points, class/race-driven bonuses) that branching inside one
   * template would fight the grid rather than reuse it.
   * @type {Object<string, Object<string, string>>}
   */
  static PART_TEMPLATES = {
    header: {
      character: "systems/carl-rpg/templates/actor/parts/header.hbs",
      mob: "systems/carl-rpg/templates/actor/parts/header-mob.hbs",
      pet: "systems/carl-rpg/templates/actor/parts/header-pet.hbs",
      vehicle: "systems/carl-rpg/templates/actor/parts/header-vehicle.hbs",
    },
    abilities: {
      character: "systems/carl-rpg/templates/actor/parts/abilities.hbs",
      mob: "systems/carl-rpg/templates/actor/parts/abilities-mob.hbs",
      pet: "systems/carl-rpg/templates/actor/parts/abilities-pet.hbs",
      vehicle: "systems/carl-rpg/templates/actor/parts/vehicle.hbs",
    },
    pet: {
      pet: "systems/carl-rpg/templates/actor/parts/pet-details.hbs",
      vehicle: "systems/carl-rpg/templates/actor/parts/vehicle-details.hbs",
    },
    // A Character's "features" slot is its Benefits tab: Race and Class
    // benefits, the Deity block and other perks.
    features: { character: "systems/carl-rpg/templates/actor/parts/benefits.hbs" },
    description: { character: "systems/carl-rpg/templates/actor/parts/details.hbs" },
  };

  /**
   * Per-type tab label overrides: a Character's "description" slot is its
   * Details tab (details.hbs, the printed sheet's notes); a Pet has no
   * Inventory of its own ("You have to hold on to all their stuff", p.232) -
   * only the gear it wears - and its "pet" slot is its Details tab.
   * @type {Object<string, Object<string, string>>}
   */
  static TAB_LABELS_BY_TYPE = {
    character: {
      abilities: "CARLRPG.Tab.Combat",
      features: "CARLRPG.Tab.Benefits",
      description: "CARLRPG.Tab.Details",
    },
    mob: {
      abilities: "CARLRPG.Tab.Combat",
      conditions: "CARLRPG.Tab.Debuffs",
      description: "CARLRPG.Tab.Notes",
    },
    pet: { items: "CARLRPG.Tab.PetGear", pet: "CARLRPG.Tab.Details" },
    vehicle: {
      abilities: "CARLRPG.Tab.Vehicle",
      items: "CARLRPG.Tab.Cargo",
      pet: "CARLRPG.Tab.Details",
    },
  };

  /**
   * The primary tabs this sheet's actor shows.
   * @returns {string[]}
   */
  get #tabIds() {
    return CarlRPGActorSheet.TABS_BY_TYPE[this.actor.type] ?? CarlRPGActorSheet.TABS_BY_TYPE.mob;
  }

  /**
   * Sortable columns per list: header `data-sort-key` -> item property path.
   * @type {Object<string, Object<string, string>>}
   */
  static LIST_SORT_KEYS = {
    skills: { name: "name", category: "system.category", rank: "liveRank" },
    spells: { name: "name", manaCost: "system.manaCost", rank: "liveRank" },
    gear: { name: "name", quantity: "system.quantity" },
  };

  /**
   * Active column sort per list, set by clicking a header (asc -> desc ->
   * off). Kept on the sheet rather than the actor: it's a view preference,
   * and "off" falls back to _prepareItems' fixed order.
   * @type {Object<string, {key: string, dir: 1|-1}>}
   */
  #listSort = {};

  /**
   * How the Details tab orders Mob Kills (helpers/mob-kills.mjs
   * sortedMobKills): a view preference like #listSort, kept by this
   * client's sheet (Foundry reuses it when reopened) until the page reloads.
   * @type {"added"|"name"|"count"}
   */
  #mobKillSort = "added";

  /** The Inventory's unopened loot boxes are shown (Show Loot Boxes). */
  #showBoxes = false;

  /**
   * The Inventory folders collapsed on this sheet (helpers/inventory-
   * folders.mjs), by id: a view preference, like the column sort, not
   * saved to the actor.
   * @type {Set<string>}
   */
  #collapsedFolders = new Set();

  /**
   * The Inventory's entries as last shown (helpers/inventory-folders.mjs
   * inventoryEntries): a drag starts from this order.
   * @type {object[]}
   */
  #shownInventory = [];

  /**
   * Rows of an array of objects (the Conditions tab) submit only the fields
   * they show, keyed by index ("system.conditions.0.label"). Foundry
   * replaces an array outright, so each submitted row is merged onto the
   * stored entry here, at any depth (module/helpers/form-arrays.mjs, as the
   * item sheet does) - otherwise an edit would drop the fields no input
   * shows (a condition's key and id, a timed Buff's changes and expiry).
   * Arrays of plain values (the Hotlist's text slots) are left to Foundry.
   * @override
   */
  _processFormData(event, form, formData) {
    // A cleared number input (Level, a Stat, Gold) keeps the stored value
    // rather than resetting to its initial (form-arrays.mjs).
    keepStoredForBlankNumbers(formData.object, this.actor.system, form);
    const data = super._processFormData(event, form, formData);
    const submitted = data.system;
    if (!submitted || typeof submitted !== "object") return data;
    if (isPet(this.actor) && submitted.command) this.#processCommandOverride(submitted);
    if (isVehicle(this.actor) && submitted.round) this.#processVehicleRoundOverride(submitted);
    data.system = mergeSystemSubmit(this.actor.system, submitted, { objectArraysOnly: true });
    return data;
  }

  /**
   * The Conditions tab's edits go through the one writer of the list
   * (helpers/conditions.mjs changeConditions), as the fields they change;
   * the rest of the form is saved as usual.
   * @override
   */
  async _processSubmitData(event, form, submitData, options = {}) {
    const conditions = submitData.system?.conditions;
    if (Array.isArray(conditions)) {
      delete submitData.system.conditions;
      const ops = conditionOps(this.actor.system.toObject().conditions ?? [], conditions);
      if (ops.length) await changeConditions(this.actor, ops);
    }
    return super._processSubmitData(event, form, submitData, options);
  }

  /**
   * The Pet header's GM override select (header-pet.hbs) submits with every
   * form change. Only an actual change counts: it's recorded for the
   * running fight, like a rolled result, and picking "none" clears it.
   * @param {object} submitted  The submitted system data.
   */
  #processCommandOverride(submitted) {
    const picked = submitted.command.state ?? "";
    if (picked === describePetCommand(this.actor).selected) {
      delete submitted.command;
      return;
    }
    const fight = picked ? petFight(this.actor) : null;
    submitted.command = fight
      ? { state: picked, combatId: fight.id, round: fight.round }
      : { state: "", combatId: "", round: null };
  }

  /**
   * A Vehicle's GM "This round" select (vehicle-details.hbs) submits with
   * every change; only an actual change counts. It's the round result for
   * the vehicle's current fight (or outside one) - how a Mob-driven vehicle,
   * whose driver doesn't roll, gets a Table 6 result.
   * @param {object} submitted
   */
  #processVehicleRoundOverride(submitted) {
    const picked = submitted.round.degree ?? "";
    const status = vehicleStatus(this.actor);
    if (picked === status.roundDegree) {
      delete submitted.round;
      return;
    }
    // Set by hand: no Driving Check card's buttons may change it now.
    submitted.round = roundStamp(this.actor, { checkId: "", degree: picked, critChoice: "" });
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    const type = this.actor.type;
    for (const [partId, byType] of Object.entries(CarlRPGActorSheet.PART_TEMPLATES)) {
      if (parts[partId] && byType[type]) parts[partId].template = byType[type];
    }
    const tabIds = this.#tabIds;
    for (const id of CarlRPGActorSheet.TABS.primary.tabs.map((t) => t.id)) {
      if (!tabIds.includes(id)) delete parts[id];
    }
    return parts;
  }

  /** @override */
  _getTabsConfig(group) {
    const config = super._getTabsConfig(group);
    if (!config || group !== "primary") return config;
    const tabIds = this.#tabIds;
    const labels = CarlRPGActorSheet.TAB_LABELS_BY_TYPE[this.actor.type] ?? {};
    return {
      ...config,
      tabs: config.tabs
        .filter((t) => tabIds.includes(t.id))
        .map((t) => (labels[t.id] ? { ...t, label: labels[t.id] } : t)),
    };
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    // For the tabs navigation part, convert tabs object to array. Must not
    // mutate `context.tabs` in place: core passes the SAME context object to
    // every part, so later tab parts would lose their `tabs[partId]` lookup,
    // render without "active", and lose their scroll position (see
    // item-sheet.mjs's _preparePartContext for the same fix).
    if (partId === "tabs" && context.tabs) {
      return { ...context, tabs: Object.values(context.tabs) };
    }
    // For tab content parts, provide the tab context
    else {
      const tab = context.tabs?.[partId];
      if (tab) {
        context.tab = tab;
      }
    }
    return context;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = context.document;
    const actorData = actor.system;
    // The cooldown chips as drawn now - redrawn when they change
    // (module/helpers/cooldowns.mjs refreshCooldownSheets).
    this._carlCooldownSig = cooldownSignature(actor);

    // Add the actor's data to context for easier access, as well as flags.
    context.actor = actor;
    context.data = actor.toObject(); // Legacy compatibility
    context.system = actorData;
    context.flags = actor.flags;
    context.config = CONFIG.CARLRPG;
    context.isCharacter = isCrawler(actor);
    context.isMob = actor.type === "mob";
    context.isPet = isPet(actor);
    context.isVehicle = isVehicle(actor);
    context.isGM = game.user.isGM;
    // The Create Crawler wizard (apps/crawler-creation.mjs): only until a
    // Character has been through it, for everyone (the GM too).
    context.canCreateCrawler =
      actor.type === "character" && actor.isOwner && !actor.getFlag("carl-rpg", "chargen")?.done;
    // An HB slot count the GM can hand-set over the rule (hb-bar.hbs). A
    // Pet's is set up once, on its Details tab.
    context.hbOverridable = context.isMob;
    // A dedicated mount never levels, so it has no Stat Points to spend.
    context.canSpendStatPoints = !(context.isPet && actorData.isMount);

    // Floor is a single world-wide value owned by the GM Toolbox, shown
    // read-only here for player visibility - never per-actor. See
    // module/data/character.mjs#getRollData.
    context.currentFloor = currentFloor();

    // Active Class/Race display (header.hbs) - resolved on Character actors
    // only, see module/data/character.mjs#prepareDerivedData. Undefined on
    // Mobs (no class/race fields there), which header-mob.hbs doesn't read.
    context.classId = actorData.classItem?.id ?? "";
    context.className = actorData.classItem?.name ?? "";
    context.raceId = actorData.raceItem?.id ?? "";
    context.raceName = actorData.raceItem?.name ?? "";

    // Read-only "remaining" display for stats-column.hbs's Spend Stat
    // Points fieldset on a Mob (a Character instead reads its own editable
    // system.bankedStatPoints directly - see mob.mjs's statPointsAvailable/
    // statPointsSpent docstring for why Mob has no equivalent stored pool).
    if (actor.type === "mob") {
      // Below 0: Stats over the Level's budget (a GM's Change Freely, #58).
      context.statPointsRemaining =
        (actorData.statPointsAvailable ?? 0) - (actorData.statPointsSpent ?? 0);
    }

    if (context.isPet) {
      context.pet = this.#preparePetContext(actor, context.currentFloor);
      // Its Evade button, as a Character's (the Evade Action, p.81).
      context.evadeTotal = evadeModifier(actor.system);
      context.defenses = { evade: describeEvade(actor.system) };
    }
    if (context.isVehicle)
      context.vehicle = this.#prepareVehicleContext(actor, context.currentFloor);

    // Template convenience variables
    context.cssClass = [...this.options.classes, actor.type].join(" ");
    context.owner = actor.isOwner;

    // Add items array for compatibility with legacy getData() structure;
    // _prepareItems sorts each list.
    context.items = Array.from(actor.items.values());

    // Each Skill, Spell and Damage Effect's live Rank and its sum (issue
    // #37), before _prepareItems sorts by it; a Skill copy from gear names
    // its gear (helpers/gear-skills.mjs).
    context.liveRanks = describeRanks(actor);
    context.gearSkillFrom = gearSkillSources(actor);
    this._prepareItems(context);
    // Worn or held items' Inherent Spells, under the Spells list
    // (inherent-spells-list.hbs; helpers/inherent-spells.mjs).
    context.inherentSpells = inherentSpellRows(actor);
    await addInherentSpellDetails(actor, context.inherentSpells);

    // Health Bar slot-pip visualization (whole slots, not raw HP, per the book).
    context.hbPips = this._buildHbPips(actorData.hb);
    // Shield-style pool (docs/known-gaps.md 1.4) - same pip shape as HB.
    context.shieldPips = this._buildHbPips(actorData.shield);

    // Fixed-length free-text lists (Hotlist, Accessories...) - see
    // CONFIG.CARLRPG.characterListSlots. Mobs have none of these fields.
    if (actor.type === "character") {
      context.textSlots = this._buildTextSlots(actorData);
      context.equipSlots = this._buildEquipSlots(actorData);
      // The Combat tab (abilities.hbs): the Hotlist. Attacks are made from
      // the Attack! button (CarlDice.chooseAttack).
      const rows = hotlistRows(actor);
      context.hotlist = { rows, used: rows.filter((r) => !r.empty).length, size: rows.length };
      this.#prepareCrawlerContext(context);
    }

    // Add roll data for TinyMCE editors.
    context.rollData = actor.getRollData();

    const enrich = (html) => enrichDescription(html, actor, { rollData: context.rollData });
    context.biographyHTML = await enrich(actor.system.biography);
    // A Mob's AI Text box, and a Pet's or Vehicle's flavor under the lines
    // made from its sheet (0.9.1, helpers/companion-ai-text.mjs).
    context.hasAiText = context.isMob || context.isPet || context.isVehicle;
    if (context.hasAiText) context.aiTextHTML = await enrich(actor.system.aiText);
    context.aiTextHint = context.isPet
      ? "CARLRPG.AiText.Pet.Hint"
      : context.isVehicle
        ? "CARLRPG.AiText.Vehicle.Hint"
        : "";
    const descriptions = await itemDescriptions(actor.items);
    // Under a gear item's tooltip: the Spell it holds
    // (helpers/inherent-spells.mjs) and its cooldown (helpers/cooldowns.mjs).
    const gearNotes = Object.fromEntries(
      actor.items
        .filter((i) => i.type === "item")
        .map((i) => [i.id, inherentTooltipHtml(i) + cooldownTooltipHtml(i)])
        .filter(([, html]) => html),
    );
    // Above a Skill's or Spell's description: its range (ruling 20); a
    // worn tattoo's: where it is (helpers/tattoo-placement.mjs).
    const rangeLeads = Object.fromEntries(
      actor.items
        .map((i) => [i.id, rangeTooltipHtml(i) + placementTooltipHtml(actor, i)])
        .filter(([, html]) => html),
    );
    context.itemTooltips = itemTooltips(actor.items, descriptions, gearNotes, rangeLeads);
    context.namedItemTooltips = namedItemTooltips(actor.items, descriptions, gearNotes, rangeLeads);
    // Each Spell's cost to this caster (helpers/mana-cost.mjs), by item id.
    context.manaCosts = Object.fromEntries(
      actor.items.filter((i) => i.type === "spell").map((i) => [i.id, effectiveManaCost(i, actor)]),
    );
    // A usable Hotlist row's tooltip: what clicking it does, then the item's
    // name and description (ruled 2026-11-21).
    for (const row of context.hotlist?.rows ?? []) {
      if (!row.action) continue;
      const hint = game.i18n.localize(`CARLRPG.Hotlist.Hint.${row.action}`);
      const named = context.namedItemTooltips[row.itemId] ?? "";
      row.tooltip = `<p class="carl-tooltip-hint">${foundry.utils.escapeHTML(hint)}</p>${named}`;
    }
    context.drawerHTML = await this.#prepareDrawerDescriptions(context);
    if (context.isMob) {
      context.mobAttacks = await this.#prepareMobAttacks(enrich, context.currentFloor);
      this.#prepareMobContext(context);
    }
    if (context.isVehicle) {
      // Its built-in weapons (mobAttack items it owns), in the Mob Attacks'
      // rows: who fires them with what, in place of a to-hit.
      const { statAbbreviations } = CONFIG.CARLRPG;
      const canFire = gunnersFor(actor).length > 0;
      context.vehicle.weapons = (await this.#prepareMobAttacks(enrich, context.currentFloor)).map(
        (w) => {
          const sys = actor.items.get(w.id)?.system ?? {};
          return {
            ...w,
            canFire,
            gunner: [game.i18n.localize(statAbbreviations[sys.stat] ?? ""), sys.skill]
              .filter(Boolean)
              .join(" · "),
          };
        },
      );
    }
    if (context.isCharacter) {
      await this.#prepareDetailsBoxes(context, enrich);
      await this.#prepareBenefits(context, enrich);
    }

    return context;
  }

  /**
   * The Skill and Spell detail drawers' descriptions (skills-section-body.hbs,
   * spells-section-body.hbs), enriched as the Item sheet does: links and
   * inline rolls drawn, GM Secret blocks only for an owner. Only open
   * drawers - opening one is an update, which re-renders the sheet.
   * @param {object} context
   * @returns {Promise<Record<string, string>>}  HTML by item id.
   */
  async #prepareDrawerDescriptions(context) {
    const open = [...(context.skills ?? []), ...(context.spells ?? [])].filter(
      (item) => item.system.detailsExpanded && item.system.description,
    );
    const html = await Promise.all(
      open.map((item) => enrichDescription(item.system.description, item)),
    );
    return Object.fromEntries(open.map((item, i) => [item.id, html[i]]));
  }

  /**
   * The Character Details tab's rich text boxes (details.hbs), in layout
   * order: Personal Space's notes sit in its own fieldset with Tier/Size.
   * Important Kills is apart (killBoxes), at the end beside Mob Kills.
   * @param {object} context
   * @param {(html: string) => Promise<string>} enrich
   */
  async #prepareDetailsBoxes(context, enrich) {
    const sys = context.system;
    context.detailsHTML = { personalSpace: await enrich(sys.personalSpace.notes) };
    const build = (boxes) =>
      Promise.all(
        boxes.map(async (box) => ({
          ...box,
          name: `system.${box.field}`,
          value: sys[box.field] ?? "",
          html: await enrich(sys[box.field]),
        })),
      );
    context.detailsBoxes = await build([
      { field: "sponsors", label: "CARLRPG.Actor.Sponsors", hint: "CARLRPG.Actor.SponsorsHint" },
      { field: "clubs", label: "CARLRPG.Actor.Clubs" },
      { field: "story", label: "CARLRPG.Actor.Story", wide: true },
    ]);
    context.killBoxes = await build([
      { field: "importantKills", label: "CARLRPG.Actor.ImportantKills", wide: true },
    ]);
    // Mob Kills in the chosen order, each row with its stored index (0.9.1).
    context.mobKills = sortedMobKills(sys.mobKills, this.#mobKillSort);
    context.mobKillSorts =
      context.mobKills.length > 1
        ? [
            { sort: "added", icon: "fa-clock-rotate-left" },
            { sort: "name", icon: "fa-arrow-down-a-z" },
            { sort: "count", icon: "fa-arrow-down-wide-short" },
          ].map((b) => ({
            ...b,
            label: `CARLRPG.Actor.MobKills.Sort.${b.sort}`,
            hint: `CARLRPG.Actor.MobKills.Sort.${b.sort}Hint`,
            active: b.sort === this.#mobKillSort,
          }))
        : [];
  }

  /**
   * A Character's header Mana bar (mana-bar.hbs), the Combat tab's
   * Defenses block (stats-column.hbs), the Details tab's Potions used and
   * whether the Skills tab shows its Spells section.
   * @param {object} context
   */
  #prepareCrawlerContext(context) {
    const sys = context.system;
    const mana = sys.mana;
    context.manaPercent =
      mana.max > 0 ? Math.round(Math.min(1, Math.max(0, mana.value / mana.max)) * 100) : 0;
    // The same terms CarlDice.rollEvadeCheck adds to the d20.
    context.evadeTotal = evadeModifier(sys);
    // Evade, DR, Move and Step with their source tooltips (bonus-sources.mjs).
    context.defenses = describeDefenses(sys);
    context.resistanceSummary = resistanceSummary(sys);
    context.potions = {
      limit: PERMANENT_POTION_LIMIT,
      stat: sys.permanentPotions.stat,
      skill: sys.permanentPotions.skill,
    };
    context.hasSpells = context.spells.length > 0;
  }

  /**
   * A Mob's Combat tab (abilities-mob.hbs; docs/mob-sheet.md): Surprise and
   * Evade at today's Floor beside the stat block's "+F" form, whether its
   * Resistances grid is open and their summary, the Attacks' heading, and
   * whether the Skills tab shows Spells.
   * @param {object} context
   */
  #prepareMobContext(context) {
    const sys = context.system;
    const floor = Number(context.currentFloor) || 0;
    // Evade today is the Difficulty an Attack on it rolls against - its
    // Debuffs and, riding a moving vehicle, the occupant's bonus (p.72) -
    // with the rows that are on by default, as the sheet's "+F" value.
    const evade = attackDifficultyParts(this.actor, floor);
    context.mobDefenses = {
      surprise: (Number(sys.surpriseBase) || 0) + floor,
      evade: resolveDifficultyRows(evade.base, evade.rows).difficulty,
      resistancesOpen: this.#mobResistancesOpen,
    };
    context.resistanceSummary = resistanceSummary(sys);
    context.hasSpells = (context.spells ?? []).length > 0;
    const areas = (context.mobAttacks ?? []).filter((a) => a.kind === "area").length;
    context.mobAttackSummary = areas
      ? game.i18n.format("CARLRPG.MobAttack.CountWithArea", {
          n: context.mobAttacks.length,
          area: areas,
        })
      : String((context.mobAttacks ?? []).length);
    // Table 51's typical main-Attack dice for its Level (a Boss one row on).
    context.mobTypicalDice = game.i18n.format("CARLRPG.MobAttack.TypicalDice", {
      dice: typicalAttackDice(sys.level, { boss: !!sys.mobTier }),
    });
  }

  /**
   * The Benefits tab (benefits.hbs): a panel per Race and Class showing its
   * description - its benefits list, the play reference - active ones
   * first; the Deity block with the deity's tiered benefit features; and
   * every other (untiered) feature.
   * @param {object} context
   * @param {(html: string) => Promise<string>} enrich
   */
  async #prepareBenefits(context, enrich) {
    const sys = context.system;
    const activeIds = new Set([context.raceId, context.classId].filter(Boolean));
    const ordered = [...context.raceAndClass].sort(
      (a, b) => (activeIds.has(a.id) ? 0 : 1) - (activeIds.has(b.id) ? 0 : 1),
    );
    context.benefitPanels = await Promise.all(
      ordered.map(async (item) => ({
        id: item.id,
        name: item.name,
        img: item.img,
        typeLabel: item.typeLabel,
        active: activeIds.has(item.id),
        expanded: sys.uiState[`${item.type}Expanded`] ?? true,
        togglePath: `system.uiState.${item.type}Expanded`,
        html: await enrichDescription(item.system.description, item),
      })),
    );

    // A tiered feature is one of the deity's church benefits. One that
    // doesn't apply - above the crawler's Tier, or while worship is
    // suspended - still lists, dimmed, so it can be opened or deleted; the
    // modifier engine skips it (aggregateActorBonuses).
    const inactiveHint = worshipSuspended(sys.deity)
      ? "CARLRPG.Deity.BenefitSuspended"
      : "CARLRPG.Deity.TierNotReached";
    const row = (item) => ({
      _id: item.id,
      name: item.name,
      img: item.img,
      tierLabel: item.system.tier ? CONFIG.CARLRPG.featureTiers[item.system.tier] : "",
      applies: deityBenefitApplies(item, sys.deity),
      inactiveHint,
    });
    const tiered = context.features.filter((f) => f.system.tier);
    tiered.sort((a, b) => tierRank(a.system.tier) - tierRank(b.system.tier));
    context.deity = {
      ...describeDeity(sys.deity),
      benefits: tiered.map(row),
      notesHTML: await enrich(sys.deity.notes),
    };
    context.perks = context.features.filter((f) => !f.system.tier).map(row);
  }

  /**
   * A Vehicle sheet's context (header-vehicle.hbs, vehicle.hbs,
   * vehicle-details.hbs): its motion this round, who is aboard and what
   * this user may do with them.
   * @param {Actor} vehicle
   * @param {number} floor
   * @returns {object}
   */
  #prepareVehicleContext(vehicle, floor) {
    const sys = vehicle.system;
    const cfg = CONFIG.CARLRPG;
    const isGM = game.user.isGM;
    const status = vehicleStatus(vehicle);
    const owns = (actor) => isGM || !!actor?.isOwner;
    const occupants = vehicleOccupants(vehicle).map((o) => ({
      uuid: o.uuid,
      role: o.role,
      roleLabel: cfg.vehicleRoles[o.role],
      name: o.actor?.name ?? o.name,
      img: o.actor?.img ?? null,
      missing: !o.actor,
      canExit: owns(o.actor) || vehicle.isOwner,
      canDrive: o.role !== "driver" && !!o.actor && owns(o.actor),
    }));
    const driver = status.driver;
    // Who "Board" puts in: this player's selected token or their crawler,
    // if it isn't aboard already. The GM boards selected tokens instead.
    let boarder = null;
    if (!isGM) {
      const token = (canvas.tokens?.controlled ?? []).find(
        (t) => t.actor?.isOwner && !isVehicle(t.actor),
      );
      boarder = token?.actor ?? game.user.character ?? null;
      if (boarder && sys.occupants.some((o) => o.uuid === boarder.uuid)) boarder = null;
    }
    const loc = (key) => game.i18n.localize(key);
    const roundDegreeLabel = status.roundDegree ? degreeLabel(status.roundDegree) : "";
    let roundLabel = "";
    if (!sys.parked && (status.roundDegree || (status.roundActive && sys.round.ramFactor < 1))) {
      roundLabel = [
        roundDegreeLabel
          ? game.i18n.format("CARLRPG.Vehicle.RoundResult", { result: roundDegreeLabel })
          : "",
        status.roundActive && sys.round.ramFactor < 1 ? loc("CARLRPG.Vehicle.Ram.MoveLost") : "",
      ]
        .filter(Boolean)
        .join(" - ");
    }
    const full = status.occupantCount >= status.capacity;
    return {
      status,
      driver,
      full,
      occupants,
      boarder,
      canBoard: !!boarder && !full,
      canDrive: canDrive(vehicle),
      // A Mob driver doesn't roll, but the GM can ram with it (vehicle-ram.mjs).
      mobRam: isGM && !!driver && !isCrawler(driver) && !isPet(driver),
      canControl: isGM || vehicle.isOwner || owns(driver),
      roundLabel,
      moveHint: game.i18n.format("CARLRPG.Vehicle.MoveHint", {
        max: status.maxMove,
        base: sys.move,
        bonus: status.driveBonus,
      }),
      nitrousReady: sys.upgrades.nitrous.installed && !status.nitrousActive,
      perFloor: ["shockAbsorbers", "fuzzyDice"]
        .filter((key) => sys.upgrades[key].installed)
        .map((key) => ({
          label: `CARLRPG.Vehicle.Upgrades.${key}`,
          available: sys.upgrades[key].usedFloor !== floor,
        })),
      presetChoices: labelChoices(cfg.vehiclePresets),
      // "Driven with" suggestions: Table 7's Skills and those its occupants have.
      driveSkillNames: [
        ...new Set([
          ...Object.values(cfg.vehiclePresets).map((p) => p.driveSkill),
          ...vehicleOccupants(vehicle).flatMap((o) =>
            (o.actor?.items ?? []).filter((i) => i.type === "skill").map((i) => i.name),
          ),
        ]),
      ]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
      degreeChoices: cfg.degreesOfSuccess,
    };
  }

  /**
   * The Pet header's owner link and Command Pet block (header-pet.hbs).
   * @param {Actor} pet
   * @param {number} floor
   * @returns {object}
   */
  #preparePetContext(pet, floor) {
    const owner = petOwner(pet);
    const ownerChoices = Object.fromEntries(
      game.actors
        .filter((a) => isCrawler(a) && a.testUserPermission(game.user, "LIMITED"))
        .map((a) => [a.id, a.name]),
    );
    // Keep a set owner selectable even if this user can't see it - or it's
    // gone (deleted): said so, not its id.
    if (pet.system.ownerId && !ownerChoices[pet.system.ownerId]) {
      ownerChoices[pet.system.ownerId] =
        owner?.name ?? game.i18n.localize("CARLRPG.Pet.MissingOwner");
    }
    const command = describePetCommand(pet);
    return {
      owner,
      ownerChoices,
      isBonded: pet.system.attitude === "bonded",
      traits: this.#petTraits(pet),
      command,
      commandDifficulty: pet.system.commandBase + floor,
      canCommand: command.canCommand,
      tauntOrCatcherChoices: {
        taunt: game.i18n.localize("CARLRPG.Pet.Taunt"),
        catcher: game.i18n.localize("CARLRPG.Pet.Catcher"),
      },
    };
  }

  /**
   * What a Pet's Role, Special Abilities and Level 15 benefit do, for the
   * Abilities tab's reference list (chosen on the Details tab).
   * @param {Actor} pet
   * @returns {{label: string, text?: string}[]}
   */
  #petTraits(pet) {
    const sys = pet.system;
    const loc = (key) => game.i18n.localize(key);
    const abilities = sys.specialAbilities;
    const traits = [];
    if (sys.role && !sys.isMount) {
      traits.push({
        label: loc(CONFIG.CARLRPG.petRoles[sys.role]),
        text: loc(`CARLRPG.Pet.RoleRules.${sys.role}`),
      });
    }
    if (abilities.move60) traits.push({ label: loc("CARLRPG.Pet.Move60") });
    if (abilities.altMove) {
      traits.push({
        label: `${loc(CONFIG.CARLRPG.petAltMoves[abilities.altMove])} ${sys.altMoveValue}ft`,
      });
    }
    if (abilities.tauntOrCatcher) {
      traits.push({
        label: loc(`CARLRPG.Pet.${abilities.tauntOrCatcher === "taunt" ? "Taunt" : "Catcher"}`),
        text: loc("CARLRPG.Pet.RankIsFloor"),
      });
    }
    if (abilities.heightenedSenses) {
      traits.push({
        label: loc("CARLRPG.Pet.HeightenedSenses"),
        text: loc("CARLRPG.Pet.HeightenedSensesHint"),
      });
    }
    if (abilities.resistance) {
      traits.push({
        label: loc("CARLRPG.Pet.Resistance"),
        text: loc(CONFIG.CARLRPG.damageTypes[abilities.resistance]),
      });
    }
    if (sys.matureBenefit)
      traits.push({ label: loc("CARLRPG.Pet.MatureBenefit"), text: sys.matureBenefit });
    return traits;
  }

  /**
   * Organize and classify Items for the actor sheet's list tabs.
   * @param {Object} context The context to prepare.
   * @return {undefined}
   */
  _prepareItems(context) {
    const gear = [];
    const features = [];
    const skills = [];
    const spells = [];
    const damageEffects = [];
    const raceAndClass = [];
    const boxes = [];
    const achievements = [];

    for (let i of context.items) {
      i.img = i.img || Item.DEFAULT_ICON;
      if (i.type === "item") gear.push(i);
      else if (i.type === "box") boxes.push(i);
      else if (i.type === "achievement") achievements.push(i);
      else if (i.type === "feature") features.push(i);
      else if (i.type === "skill") skills.push(i);
      // A switched-on Inherent Spell's copy is shown with its item, not here.
      else if (i.type === "spell" && !isInherentCopy(i)) spells.push(i);
      else if (i.type === "damageEffect") {
        // It works with any one of them.
        i.parentSkillsText = formatList(i.system.parentSkills, { type: "disjunction" });
        damageEffects.push(i);
      }
      // Shown on the Benefits tab (features-list.hbs) alongside Features, so a
      // Race/Class can be opened or deleted from the sheet - previously
      // only reachable via the header's single "active" link, with no
      // delete affordance and no visibility into a second, unlinked one
      // (e.g. mid Third-Floor re-selection). See _prepareContext's
      // classId/raceId for which one (if any) is the active reference.
      else if (i.type === "class" || i.type === "race") {
        i.typeLabel = game.i18n.localize(`TYPES.Item.${i.type}`);
        raceAndClass.push(i);
      }
    }

    // Fixed ordering for every list: Skills by category (Attack, Utility,
    // Passive) then name; everything else by name (Race before Class).
    const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang, { sensitivity: "base" });
    skills.sort(
      (a, b) =>
        skillCategoryRank(a.system.category) - skillCategoryRank(b.system.category) || byName(a, b),
    );
    for (const list of [gear, features, spells, damageEffects]) list.sort(byName);
    if (this.actor.type === "character") {
      for (const item of gear) {
        item.worn = item.system.equipped || isItemWorn(this.actor, item.id);
        item.inHotlist = isInHotlist(this.actor, item.id);
        // Worn gear can't be in the Hotlist (p.98: no benefits there).
        item.showHotlistPin = item.inHotlist || canHotlist(this.actor, item);
      }
      for (const spell of spells) {
        spell.inHotlist = isInHotlist(this.actor, spell.id);
        spell.showHotlistPin = spell.inHotlist || canHotlist(this.actor, spell);
      }
    }
    // On a Character, gear on the Equipment Doll isn't listed; the doll's
    // slots have their own edit control. Hotlisted gear stays listed, its
    // star filled (ruled 2026-12-08 for 0.8.9, reversing 2026-11-18: players
    // found it less confusing to still see it in the Inventory).
    // (Equipped with no slot - old data - stays listed, so it's reachable.)
    const listed =
      this.actor.type === "character"
        ? gear.filter((item) => !isItemWorn(this.actor, item.id))
        : gear;
    raceAndClass.sort(
      (a, b) => (a.type === b.type ? 0 : a.type === "race" ? -1 : 1) || byName(a, b),
    );

    context.gear = listed;
    context.features = features;
    context.skills = skills;
    context.spells = spells;
    context.damageEffects = damageEffects;
    context.raceAndClass = raceAndClass;
    // Awarded achievements (data/achievement.mjs), newest first.
    const order = achievementsOf(this.actor).map((i) => i.id);
    context.achievements = achievements.sort((a, b) => order.indexOf(a._id) - order.indexOf(b._id));
    context.showBoxes = this.#showBoxes;
    // Unopened loot boxes (data/box.mjs), Bronze to Celestial.
    context.boxes = boxes.sort(
      (a, b) => boxTierRank(a.system.tier) - boxTierRank(b.system.tier) || byName(a, b),
    );

    // Header-click column sort (see #onSortList) on top of the fixed order
    // above, which is what "off" falls back to. Damage Effects nest under
    // their Skill, so they move with it.
    context.listSort = {};
    for (const [list, keys] of Object.entries(CarlRPGActorSheet.LIST_SORT_KEYS)) {
      const sort = this.#listSort[list];
      // Gear is sorted with its folders, below.
      if (sort && list !== "gear") this._sortList(context[list], keys[sort.key], sort.dir);
      context.listSort[list] = Object.fromEntries(
        Object.keys(keys).map((key) => [
          key,
          sort?.key !== key ? "fa-sort" : sort.dir === 1 ? "fa-sort-up" : "fa-sort-down",
        ]),
      );
    }

    // The Inventory (helpers/inventory-folders.mjs, #45): one list of loose
    // gear and folders, in the default, manual, or column-sorted order. An
    // item filed in a folder the actor doesn't have is loose.
    this.#shownInventory = inventoryEntries(this.actor, context.gear, this.#listSort.gear ?? null);
    context.inventoryEntries = this.#shownInventory.map((entry) =>
      entry.kind === "folder"
        ? { ...entry, isFolder: true, collapsed: this.#collapsedFolders.has(entry.id) }
        : entry,
    );
    // The list's "nothing carried" line: no gear at all - not just none
    // loose (a Character's worn gear isn't listed).
    context.inventoryEmpty = !this.actor.items.some((i) => i.type === "item");

    // Many-to-one Skill<->Damage Effect nesting for the merged Abilities
    // tab (see abilities.hbs / skills-section-body.hbs). A Damage Effect
    // intentionally renders under EVERY owned Skill it matches (not
    // partitioned) - matches the "select at the moment of the attack roll"
    // mechanic and damage-effect.mjs's own many-to-one parentSkills model.
    // Matched by slug (modifiers.mjs damageEffectFits), as a roll offers
    // them - a Spell's nest under the Spell (spells-section-body.hbs).
    const matched = new Set();
    for (const parent of [...skills, ...spells]) {
      parent.damageEffects = damageEffects.filter((de) => damageEffectFits(de, parent));
      for (const de of parent.damageEffects) matched.add(de);
    }
    context.unmatchedDamageEffects = damageEffects.filter((de) => !matched.has(de));
  }

  /**
   * Sort a list of items in place by one property. Numbers compare as
   * numbers, everything else as text (numeric-aware, case-insensitive);
   * ties fall back to name. Skill category sorts in SKILL_CATEGORY_ORDER
   * (Attack, Utility, Passive), matching the default order.
   * @param {Item[]} items
   * @param {string} path Property path on the item, e.g. "system.rank".
   * @param {1|-1} dir 1 for ascending, -1 for descending.
   */
  _sortList(items, path, dir) {
    const value = (item) => {
      // A Spell's Mana as the column shows it: this caster's cost.
      if (path === "system.manaCost") return effectiveManaCost(item, this.actor);
      // A Rank as the column shows it: live, gear's "+1" included.
      if (path === "liveRank") return effectiveRank(item);
      const v = foundry.utils.getProperty(item, path);
      return path === "system.category" ? skillCategoryRank(v) : v;
    };
    const compare = (a, b) =>
      typeof a === "number" && typeof b === "number"
        ? a - b
        : String(a ?? "").localeCompare(String(b ?? ""), undefined, {
            numeric: true,
            sensitivity: "base",
          });
    items.sort((a, b) => dir * compare(value(a), value(b)) || compare(a.name, b.name));
  }

  /**
   * Build the Health Bar slot-pip array for the header (whole slots, not raw
   * HP, per the book, p.93-94). Each slot shows the creature's CON Mod (the
   * per-slot damage threshold) and its cumulative percentage - percentages
   * start at 100% on the rightmost slot and divide evenly per Table 50
   * (p.270)'s Mob/Boss HB-slot guidance, generalizing beyond the Crawler
   * default of 10. The pip container wraps (see _hb-pips.scss), so this
   * works for any slot count, including large Boss tiers.
   * @param {{value: number, effectiveMax: number, slotValue: number}} hb
   * @returns {{index: number, filled: boolean, slotValue: number, percent: number, hue: number}[]|null}
   */
  _buildHbPips(hb) {
    const max = Math.max(0, hb?.effectiveMax ?? 0);
    if (max === 0) return null;
    return Array.from({ length: max }, (_, i) => {
      const percent = Math.round(((i + 1) / max) * 100);
      return {
        index: i + 1,
        filled: i < hb.value,
        slotValue: hb.slotValue,
        percent,
        hue: Math.round(percent * 1.3),
      };
    });
  }

  /**
   * Pad each fixed-length free-text list out to its sheet slot count, so the
   * sheet always renders the full set of inputs. Keys are camelCased from
   * the field path ("external.buffs" -> "externalBuffs").
   * @param {object} system The Character's system data.
   * @returns {Object<string, {index: number, number: number, value: string, name: string}[]>}
   */
  _buildTextSlots(system) {
    const slots = {};
    for (const [path, count] of Object.entries(CONFIG.CARLRPG.characterListSlots)) {
      const current = foundry.utils.getProperty(system, path) ?? [];
      const key = path.replace(/\.(\w)/g, (_, c) => c.toUpperCase());
      slots[key] = Array.from({ length: Math.max(count, current.length) }, (_, i) => ({
        index: i,
        number: i + 1,
        value: current[i] ?? "",
        name: `system.${path}.${i}`,
      }));
    }
    return slots;
  }

  /**
   * The Inventory's Equipment Doll (items-list.hbs): each gear slot and
   * worn Accessory, resolved to the owned Item it holds - see
   * helpers/equip-slots.mjs. A drop on a slot wears the item there
   * (_onDropItem); its (x) takes it off (#onClearSlot).
   * @param {object} system The Character's system data.
   * The Tattoos (not Accessories, no cap; ruled 2026-12-17) count the Stat
   * and Skill bonuses they give against tattoos' 2 each (p.228) - shown,
   * never enforced: dungeon-created tattoos may go past it.
   * @returns {{gear: object[], accessories: object[], accessoryCount: number, accessoryMax: number, canAddAccessory: boolean, nextAccessoryIndex: number, tattoos: object[], nextTattooIndex: number, tattooBadges: {kind: string, label: string, full: boolean}[]}}
   */
  _buildEquipSlots(system) {
    const accessoryMax = CONFIG.CARLRPG.characterListSlots.accessories;
    const gear = Object.entries(CONFIG.CARLRPG.gearSlots).map(([key, { label, icon }]) => ({
      key,
      label,
      icon,
      ...resolveSlotValue(this.actor, system.gearSlots[key]),
    }));
    // Keep each Accessory's index in the list (clearSlot removes by it).
    const accessories = system.accessories
      .map((value, i) => ({ index: i, ...resolveSlotValue(this.actor, value) }))
      .filter((slot) => slot.name);
    const tattooIds = system.tattoos ?? [];
    // Each with its body part (helpers/tattoo-placement.mjs), for its
    // button: highlighted while there's none.
    const tattoos = tattooIds
      .map((value, i) => ({ index: i, ...resolveSlotValue(this.actor, value) }))
      .filter((slot) => slot.name)
      .map((slot) => {
        const part = slot.itemId ? placementLabel(tattooPlacement(this.actor, slot.itemId)) : "";
        return {
          ...slot,
          placed: !!part,
          placementHint: part
            ? game.i18n.format("CARLRPG.Tattoo.Placement.Change", { part })
            : game.i18n.localize("CARLRPG.Tattoo.Placement.Unset"),
        };
      });
    const counts = tattooBonusCounts(tattoos.map((slot) => this.actor.items.get(slot.itemId)));
    const badge = (kind, key) => ({
      kind,
      label: game.i18n.format(key, { count: counts[kind], max: TATTOO_BONUS_LIMIT }),
      full: counts[kind] >= TATTOO_BONUS_LIMIT,
    });
    return {
      gear,
      accessories,
      accessoryCount: accessories.length,
      accessoryMax,
      canAddAccessory: accessories.length < accessoryMax,
      nextAccessoryIndex: system.accessories.length,
      tattoos,
      nextTattooIndex: tattooIds.length,
      tattooBadges: [
        badge("stat", "CARLRPG.Actor.TattooStatBadge"),
        badge("skill", "CARLRPG.Actor.TattooSkillBadge"),
      ],
    };
  }

  /* -------------------------------------------- */

  /**
   * Dragging gear off a Character's own sheet: the Equipment Doll lights the
   * slots it can go in and dims the rest (docs/gear-slots.md;
   * equip-slots.mjs slotRefusal), until the drag ends.
   * @override
   */
  _onDragStart(event) {
    // A folder header (#45): the drag carries the folder, for this sheet's
    // _onDrop to place.
    const folderId = event.currentTarget?.closest?.("[data-folder-drag]")
      ? event.currentTarget.closest("[data-folder-id]")?.dataset.folderId
      : null;
    if (folderId) {
      event.dataTransfer.setData(
        "text/plain",
        JSON.stringify({ type: FOLDER_DRAG, actorUuid: this.actor.uuid, folderId }),
      );
      return;
    }
    super._onDragStart(event);
    if (this.actor.type !== "character") return;
    const item = itemFor(this.actor, event.target);
    const panel = this.element.querySelector(".carl-equip-panel");
    if (item?.type !== "item" || !panel) return;
    panel.classList.add("is-dragging");
    for (const slot of panel.querySelectorAll(".carl-equip-slot[data-slot-type]")) {
      slot.classList.toggle("is-fit", !slotRefusal(this.actor, slot.dataset, item));
    }
    const clear = () => {
      panel.classList.remove("is-dragging");
      for (const slot of panel.querySelectorAll(".is-fit")) slot.classList.remove("is-fit");
    };
    document.addEventListener("dragend", clear, { once: true });
  }

  /** A Mob's Resistances button: open or close the grid under its Defenses. */
  static #onToggleMobResistances(event) {
    event.preventDefault();
    this.#mobResistancesOpen = !this.#mobResistancesOpen;
    return this.render();
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    injectBloodSplatter(this);
    // A Character just made from the Actors sidebar (core renders its sheet
    // with renderContext "createActor") opens the Create Crawler wizard.
    if (
      options.renderContext === "createActor" &&
      context.canCreateCrawler &&
      !this.actor.items.size
    ) {
      CrawlerCreation.open(this.actor);
    }
  }

  /**
   * Handle editing an item.
   * @param {PointerEvent} event   The originating click event.
   * @param {HTMLElement} target   The capturing HTML element.
   * @private
   */
  static #editItem(event, target) {
    // [data-item-id], not .item: the Skill details drawer's Edit button
    // sits in the drawer below the row and carries the id itself.
    itemFor(this.actor, target)?.sheet.render(true);
  }

  /**
   * Handle creating a new Owned Item for the actor.
   * @param {PointerEvent} event   The originating click event.
   * @param {HTMLElement} target   The capturing HTML element.
   * @private
   */
  static async #createItem(event, target) {
    event.preventDefault();
    const type = target.dataset.type;
    const name = target.dataset.name
      ? game.i18n.localize(target.dataset.name)
      : `New ${type.capitalize()}`;
    const itemData = {
      name: name,
      type: type,
    };
    // The Benefits tab's Church Benefits list makes a Benefit at a Tier.
    if (target.dataset.tier) itemData.system = { tier: target.dataset.tier };
    // A new Attack goes last in the Mob's list.
    if (type === MOB_ATTACK_TYPE)
      itemData.sort = Math.max(0, ...mobAttacksOf(this.actor).map((i) => i.sort ?? 0)) + 1000;
    return await Item.create(itemData, { parent: this.actor });
  }

  /**
   * Handle deleting an item.
   * @param {PointerEvent} event   The originating click event.
   * @param {HTMLElement} target   The capturing HTML element.
   * @private
   */
  static async #deleteItem(event, target) {
    const li = itemRow(target);
    const item = itemFor(this.actor, target);
    if (!item) return;
    // Asks first; Shift-click deletes at once (helpers/confirm.mjs).
    if (!(await deleteItemAsking(item, event))) return;
    // Use native DOM to hide the element
    if (li) li.style.display = "none";
    this.render(false);
  }

  /**
   * Handle clickable rolls.
   * @param {PointerEvent} event   The originating click event.
   * @param {HTMLElement} target   The capturing HTML element.
   * @private
   */
  static #onRoll(event, target) {
    event.preventDefault();
    const dataset = target.dataset;

    // Handle item rolls (skill checks, attacks, spells, or a description card
    // for gear/features/damage effects - see CarlRPGItem#roll()).
    if (dataset.rollType) {
      if (dataset.rollType == "item") {
        const item = itemFor(this.actor, target);
        if (item) return item.roll();
      }
    }

    // Handle rolls that supply the formula directly.
    if (dataset.roll) {
      let label = dataset.label ? `[ability] ${dataset.label}` : "";
      let roll = new Roll(dataset.roll, this.actor.getRollData());
      roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: label,
        rollMode: game.settings.get("core", "rollMode"),
      });
      return roll;
    }
  }

  /**
   * Roll an Evade Check for this actor.
   * @private
   */
  static #onRollEvade(event, target) {
    event.preventDefault();
    return this.actor.rollEvadeCheck();
  }

  /**
   * The Combat tab's Attack! button: pick an Attack Skill the crawler can
   * use now, then the Attack dialog (CarlDice.chooseAttack).
   * @private
   */
  static #onChooseAttack(event, target) {
    event.preventDefault();
    return CarlDice.chooseAttack(this.actor);
  }

  /**
   * The Skills tab's Untrained Check button: pick a Utility Skill the
   * crawler doesn't have, then its Skill Check at Rank 0 with Disadvantage
   * (CarlDice.chooseUntrainedCheck).
   * @private
   */
  static #onUntrainedCheck(event, target) {
    event.preventDefault();
    return CarlDice.chooseUntrainedCheck(this.actor);
  }

  /**
   * Stat Check from the Stats column - CarlDice.rollStatCheck, so Debuffs
   * apply (templates/actor/parts/stats-column.hbs).
   * @private
   */
  static #onRollStat(event, target) {
    event.preventDefault();
    return CarlDice.rollStatCheck(this.actor, target.dataset.stat);
  }

  /**
   * Make one of a Mob's printed Attacks against the user's targets - see
   * CarlDice.rollMobAttack (templates/actor/parts/attacks-list.hbs).
   * @private
   */
  static #onRollMobAttack(event, target) {
    event.preventDefault();
    // A Mob's Attack by its item; a Vehicle's weapon is fired by a Mob
    // aboard, as its own Attack (helpers/vehicle-weapons.mjs).
    const itemId = itemRow(target)?.dataset.itemId;
    if (!itemId) return null;
    if (isVehicle(this.actor)) return fireAsMobCrew(this.actor, itemId);
    return CarlDice.rollMobAttack(this.actor, itemId);
  }

  /**
   * A Mob's Attacks as the Combat tab's rows (abilities-mob.hbs): the
   * chat cards' row shape - a kind chip, the name with its range, damage
   * type and Debuffs under it, the to-hit and damage on the right, and the
   * printed effect in the expander (docs/mob-sheet.md).
   * @param {(html: string) => Promise<string>} enrich
   * @param {number} floor
   * @returns {Promise<object[]>}
   */
  async #prepareMobAttacks(enrich, floor) {
    const { damageTypes, debuffs, mobAttackKinds } = CONFIG.CARLRPG;
    return Promise.all(
      mobAttacksOf(this.actor).map(async (item) => {
        const sys = item.system;
        const kind = attackKind(sys);
        return {
          id: item.id,
          name: item.name,
          // Cooling down (helpers/cooldowns.mjs): its chip.
          cooldownChip: cooldownChipHtml(item),
          img: item.img,
          kind,
          kindLabel: mobAttackKinds[kind],
          kindIcon: { melee: "fa-hand-fist", ranged: "fa-bullseye", area: "fa-burst" }[kind],
          toHit: sys.toHit,
          toHitValue: evaluateMobConstant(sys.toHit, floor),
          damage: sys.damage,
          notes: [
            sys.range,
            sys.damageType ? game.i18n.localize(damageTypes[sys.damageType] ?? sys.damageType) : "",
            sys.isArea && sys.splash ? game.i18n.localize("CARLRPG.MobAttack.Splash") : "",
          ].filter(Boolean),
          effects: (sys.targetEffects ?? [])
            .filter((te) => te.debuffKey)
            .map((te) => ({
              label: te.label || game.i18n.localize(debuffs[te.debuffKey]?.label ?? te.debuffKey),
              when: `CARLRPG.MobAttack.TriggerShort.${te.trigger || "hit"}`,
            })),
          descriptionHTML: await enrichDescription(sys.description, item),
        };
      }),
    );
  }

  /**
   * Toggle the Skill Advancement mark on an owned Skill/Spell/Damage Effect.
   * @private
   */
  static #onToggleMark(event, target) {
    event.preventDefault();
    // A Pet's Ranks are the Floor and never advance (p.231).
    if (isPet(this.actor)) return;
    const item = itemFor(this.actor, target);
    if (!item) return;
    return item.update({ "system.marked": !item.system.marked });
  }

  /**
   * Toggle an owned gear item's equipped state. An item sitting in an
   * Equipped gear/accessory slot is taken out of it instead.
   * @private
   */
  static #onToggleEquipped(event, target) {
    event.preventDefault();
    const item = itemFor(this.actor, target);
    if (!item) return;
    // In a fight either is the Retrieve Action (helpers/equip-slots.mjs,
    // CarlRPGItem#_preUpdate).
    if (this.actor.type === "character" && isItemWorn(this.actor, item.id))
      return unwearItem(this.actor, item);
    // Equipping takes it out of the Hotlist (CarlRPGItem#_preUpdate).
    return item.update({ "system.equipped": !item.system.equipped });
  }

  /**
   * Cast a worn or held item's Inherent Spell, or switch one off
   * (module/helpers/inherent-spells.mjs).
   * @private
   */
  static #onCastInherent(event, target) {
    event.preventDefault();
    const gear = this.actor.items.get(target.closest("[data-gear-id]")?.dataset.gearId);
    if (gear) return castInherentSpell(this.actor, gear);
  }

  /**
   * A Hotlist row's button: Cast, Roll, Use or Ready (module/helpers/hotlist.mjs).
   * @private
   */
  static #onUseHotlist(event, target) {
    event.preventDefault();
    const index = Number(target.closest("[data-slot-key]")?.dataset.slotKey);
    if (Number.isNaN(index)) return;
    return useHotlistSlot(this.actor, index);
  }

  /**
   * An empty Hotlist slot: pick something to put in it.
   * @private
   */
  static #onPickHotlist(event, target) {
    event.preventDefault();
    const index = Number(target.closest("[data-slot-key]")?.dataset.slotKey);
    if (Number.isNaN(index)) return;
    return promptHotlistPick(this.actor, index);
  }

  /**
   * The star on an Inventory or Spell row: pin it to the Hotlist, or unpin.
   * @private
   */
  static #onToggleHotlist(event, target) {
    event.preventDefault();
    const item = itemFor(this.actor, target);
    if (item) return toggleHotlist(this.actor, item);
  }

  /**
   * Empty one Hotlist or Equipment Doll slot (its (x) button).
   * @private
   */
  static #onClearSlot(event, target) {
    event.preventDefault();
    const slot = target.closest("[data-slot-type]").dataset;
    // Taking something out of the Hotlist is free; taking off gear is a
    // Retrieve (helpers/equip-slots.mjs).
    return clearSlot(this.actor, slot);
  }

  /**
   * A worn tattoo's body-part button (items-list.hbs): set or change where
   * it is - for one worn before it was asked (migrated, imported) or a
   * wrong pick (helpers/tattoo-placement.mjs). Only recorded: no Action.
   * @private
   */
  static async #onTattooPlacement(event, target) {
    event.preventDefault();
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (!item) return;
    const part = await askTattooPlacement(item.name, tattooPlacement(this.actor, item.id));
    if (part) await this.actor.update(placementUpdate(item.id, part));
  }

  /**
   * Click a list's column header to sort by it: ascending, then
   * descending, then back to the default order (_prepareItems).
   * @private
   */
  static #onSortList(event, target) {
    event.preventDefault();
    const { list, sortKey } = target.dataset;
    const current = this.#listSort[list];
    if (current?.key !== sortKey) this.#listSort[list] = { key: sortKey, dir: 1 };
    else if (current.dir === 1) current.dir = -1;
    else delete this.#listSort[list];
    return this.render();
  }

  /**
   * A Mob Kills sort button: show the list in that order (only the view;
   * the stored list keeps the order the Mobs were added).
   * @private
   */
  static #onSortMobKills(event, target) {
    event.preventDefault();
    const { sort } = target.dataset;
    if (!MOB_KILL_SORTS.includes(sort) || sort === this.#mobKillSort) return;
    this.#mobKillSort = sort;
    return this.render();
  }

  /**
   * Ask for an Inventory folder's name: the text, or null on Cancel.
   * @param {string} title  The dialog's title.
   * @param {string} value  The name it starts with.
   * @returns {Promise<string|null>}
   */
  async #promptFolderName(title, value) {
    const name = await foundry.applications.api.DialogV2.prompt({
      window: { title },
      classes: ["carl-inventory-folder-name"],
      content: `<div class="form-group"><label>${esc(game.i18n.localize("CARLRPG.InventoryFolder.Name"))}</label>
        <div class="form-fields"><input type="text" name="name" value="${esc(value)}" autofocus /></div></div>`,
      ok: {
        label: game.i18n.localize("CARLRPG.InventoryFolder.Save"),
        callback: (event, button) => button.form.elements.name.value,
      },
      rejectClose: false,
    });
    return typeof name === "string" ? name : null;
  }

  /** New Folder (the Inventory's header): name it, and it's added after the others. */
  static async #onCreateInventoryFolder(event) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const name = await this.#promptFolderName(
      game.i18n.localize("CARLRPG.InventoryFolder.New"),
      game.i18n.localize("CARLRPG.InventoryFolder.DefaultName"),
    );
    if (name) await createFolder(this.actor, name);
  }

  /** Rename an Inventory folder (its header's pencil). */
  static async #onRenameInventoryFolder(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const id = target.closest("[data-folder-id]")?.dataset.folderId;
    const folder = inventoryFolders(this.actor).find((f) => f.id === id);
    if (!folder) return;
    const name = await this.#promptFolderName(
      game.i18n.localize("CARLRPG.InventoryFolder.Rename"),
      folder.name,
    );
    if (name) await renameFolder(this.actor, id, name);
  }

  /**
   * Delete an Inventory folder (its header's bin), after asking
   * (helpers/confirm.mjs): its items stay, loose.
   */
  static async #onDeleteInventoryFolder(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const id = target.closest("[data-folder-id]")?.dataset.folderId;
    const folder = inventoryFolders(this.actor).find((f) => f.id === id);
    if (!folder) return;
    const ok = await confirmUndoable(event, {
      title: game.i18n.localize("CARLRPG.InventoryFolder.Delete"),
      content: `<p>${game.i18n.format("CARLRPG.InventoryFolder.DeleteConfirm", { name: esc(folder.name) })}</p>`,
    });
    if (!ok) return;
    this.#collapsedFolders.delete(id);
    await deleteFolder(this.actor, id);
  }

  /** Open or close an Inventory folder - on this sheet only. */
  static #onToggleInventoryFolder(event, target) {
    event.preventDefault();
    const id = target.closest("[data-folder-id]")?.dataset.folderId;
    if (!id) return;
    if (this.#collapsedFolders.has(id)) this.#collapsedFolders.delete(id);
    else this.#collapsedFolders.add(id);
    this.render();
  }

  /**
   * Add a Condition (Debuff/Buff) from the picker, or a blank custom one.
   * @private
   */
  static async #onAddCondition(event, target) {
    event.preventDefault();
    const select = this.element.querySelector('select[name="newConditionKey"]');
    const key = select?.value;
    if (!key) return;
    await addConditionToActor(this.actor, key);
  }

  /**
   * Generic add/delete for editable array fields (Conditions).
   * @private
   */
  static #onAddArrayItem(event, target) {
    return onAddArrayItem(event, target, this.actor);
  }

  static #onDeleteArrayItem(event, target) {
    // A Condition goes through the one writer of the list (helpers/conditions.mjs).
    if (target.dataset.path === "system.conditions") {
      event.preventDefault();
      return removeConditionFromActor(this.actor, Number(target.dataset.index));
    }
    return onDeleteArrayItem(event, target, this.actor);
  }

  /** Show Loot Boxes / Hide Loot Boxes (the Inventory). */
  static #onToggleBoxes() {
    this.#showBoxes = !this.#showBoxes;
    this.render();
  }

  /**
   * Toggle a drawer's open/closed state. `data-scope="actor"` (whole-section
   * drawers) targets the actor's own `system.uiState.*`; `data-scope="item"`
   * (per-skill nested Damage Effects drawer) targets the owning Skill item's
   * `system.damageEffectsExpanded`, resolved from the closest `[data-item-id]`.
   * @private
   */
  static #onToggleDrawer(event, target) {
    const scope = target.dataset.scope;
    const doc = scope === "item" ? itemFor(this.actor, target) : this.actor;
    return onToggleDrawer(event, target, doc);
  }

  /**
   * Click a Health Bar pip to set `hb.value` to that pip's position, unless
   * it's the currently last-filled pip - then decrement by one instead
   * (matches Foundry's own token resource-bar click convention).
   * @private
   */
  static #onSetHbValue(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const clicked = Number(target.dataset.value);
    const current = this.actor.system.hb.value;
    const next = clicked === current ? clicked - 1 : clicked;
    return this.actor.update({ "system.hb.value": Math.max(0, next) });
  }

  /**
   * Same click-to-set / click-last-pip-to-decrement convention as
   * #onSetHbValue, against the Shield pool instead (docs/known-gaps.md 1.4).
   * @private
   */
  static #onSetShieldValue(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const clicked = Number(target.dataset.value);
    const current = this.actor.system.shield.value;
    const next = clicked === current ? clicked - 1 : clicked;
    return this.actor.update({ "system.shield.value": Math.max(0, next) });
  }

  /**
   * Command Pet (p.232) - the owner's Animal Handling Check
   * (module/helpers/pet-command.mjs).
   * @private
   */
  static #onCommandPet(event, target) {
    event.preventDefault();
    return commandPet(this.actor);
  }

  /**
   * Open the bonded crawler's sheet from the Pet header.
   * @private
   */
  static #onOpenPetOwner(event, target) {
    event.preventDefault();
    return petOwner(this.actor)?.sheet.render({ force: true });
  }

  /* Vehicles (module/helpers/vehicles.mjs, vehicle-driving.mjs, vehicle-ram.mjs). */

  /** The driver's Driving Check (Table 6). @private */
  static #onDrivingCheck(event, target) {
    event.preventDefault();
    return rollDrivingCheck(this.actor);
  }

  /** Stopping in time: Driving vs 10 + Move ÷ 5 (p.72). @private */
  static #onStopCheck(event, target) {
    event.preventDefault();
    return rollDrivingCheck(this.actor, { mode: "stop" });
  }

  /** Ram the targeted token(s) (p.73). @private */
  static #onRamVehicle(event, target) {
    event.preventDefault();
    return rollRam(this.actor);
  }

  /** Board with this player's selected token or crawler. @private */
  static #onBoardVehicle(event, target) {
    event.preventDefault();
    const token = (canvas.tokens?.controlled ?? []).find(
      (t) => t.actor?.isOwner && !isVehicle(t.actor),
    );
    const actor = token?.actor ?? game.user.character;
    if (!actor) return ui.notifications.warn(game.i18n.localize("CARLRPG.Vehicle.NoBoarder"));
    return boardVehicle(this.actor, actor);
  }

  /** GM: board every selected token (the way to put unlinked Mobs aboard). @private */
  static async #onBoardSelected(event, target) {
    event.preventDefault();
    const actors = (canvas.tokens?.controlled ?? [])
      .map((t) => t.actor)
      .filter((a) => a && !isVehicle(a));
    if (!actors.length)
      return ui.notifications.warn(game.i18n.localize("CARLRPG.Vehicle.NoneSelected"));
    for (const actor of actors) await boardVehicle(this.actor, actor);
  }

  /** @private */
  static #onExitVehicle(event, target) {
    event.preventDefault();
    return exitVehicle(this.actor, target.dataset.uuid);
  }

  /** @private */
  static #onSetDriver(event, target) {
    event.preventDefault();
    return setDriver(this.actor, target.dataset.uuid);
  }

  /** @private */
  static #onOpenOccupant(event, target) {
    event.preventDefault();
    return resolveOccupant(target.dataset.uuid)?.sheet.render({ force: true });
  }

  /** @private */
  static #onToggleParked(event, target) {
    event.preventDefault();
    return toggleParked(this.actor);
  }

  /** GM: back to full Move for this round. @private */
  static #onResetVehicleRound(event, target) {
    event.preventDefault();
    return updateVehicle(this.actor, {
      "system.round": { ...BLANK_ROUND },
    });
  }

  /** @private */
  static #onActivateNitrous(event, target) {
    event.preventDefault();
    return activateNitrous(this.actor);
  }

  /** A crawler occupant fires a built-in weapon. @private */
  static #onFireVehicleWeapon(event, target) {
    event.preventDefault();
    const itemId = itemRow(target)?.dataset.itemId;
    return itemId ? fireVehicleWeapon(this.actor, itemId) : null;
  }

  /** Fill in the picked Table 7 preset. @private */
  static #onApplyVehiclePreset(event, target) {
    event.preventDefault();
    const key = this.element.querySelector("[data-vehicle-preset]")?.value;
    if (key) return applyVehiclePreset(this.actor, key);
  }

  /** GM: make a once-per-Floor upgrade available again. @private */
  static #onResetUpgradeUse(event, target) {
    event.preventDefault();
    return this.actor.update({ [`system.upgrades.${target.dataset.upgrade}.usedFloor`]: null });
  }

  /**
   * The Combat tab's Resistances button: a read-only list of each damage
   * type the crawler resists, is immune or vulnerable to, and where it comes
   * from (dialog/resistances.hbs). Resistances come from the Race, Class,
   * worn gear and Buffs, so they aren't edited here.
   * @private
   */
  static async #onShowResistances(event, target) {
    event.preventDefault();
    await showCarlDialog({
      title: game.i18n.format("CARLRPG.Actor.ResistancesTitle", { name: this.actor.name }),
      template: "systems/carl-rpg/templates/dialog/resistances.hbs",
      context: { rows: CarlRPGActorSheet.#resistanceRows(this.actor.system) },
      classes: ["carl-resistances-dialog"],
      buttons: [
        {
          action: "close",
          icon: "fa-solid fa-check",
          label: "CARLRPG.Dialog.Close",
          default: true,
        },
      ],
    });
  }

  /**
   * One row per damage type with a Resistance, Immunity or Vulnerability:
   * its state and what grants it - an item or Buff's name, or the actor's
   * own base value (set before Resistances were display-only, or by import).
   * @param {object} sys  A Character's system data.
   * @returns {{label: string, state: string, stateLabel: string, source: string}[]}
   */
  static #resistanceRows(sys) {
    const { damageTypes, resistanceStates } = CONFIG.CARLRPG;
    return Object.entries(damageTypes)
      .map(([type, label]) => {
        const state = sys.resistancesEffective?.[type] ?? "none";
        const granted = type in (sys.grantedResistances ?? {});
        return {
          label,
          state,
          stateLabel: resistanceStates[state] ?? state,
          source: granted
            ? (sys.grantedResistanceSources?.[type] ?? "")
            : game.i18n.localize("CARLRPG.Actor.ResistanceBase"),
        };
      })
      .filter((row) => row.state !== "none");
  }

  /**
   * The Deity block's "Receive a Boon": roll Table 63 into a 30-hour Buff
   * and take five days off the count (module/helpers/worship.mjs). Only
   * once one is due, with a Tier and worship not suspended - the GM can
   * grant one at any time.
   * @private
   */
  static #onReceiveBoon(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    if (!game.user.isGM && !boonAvailable(this.actor.system.deity)) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Deity.BoonNotAvailable"));
      return;
    }
    return receiveBoon(this.actor);
  }

  /**
   * One more consecutive day of worship (the Deity block's +1).
   * @private
   */
  static #onAddWorshipDay(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    return this.actor.update({
      "system.deity.worshipDays": this.actor.system.deity.worshipDays + 1,
    });
  }

  /**
   * A missed-offering pip: set the count, or clicking the last filled pip
   * takes one off (the HB pips' convention, #onSetHbValue). Recording a
   * miss breaks the streak of consecutive days toward a Boon (p.164).
   * @private
   */
  static #onSetMissedOfferings(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    const clicked = Number(target.dataset.value);
    const current = this.actor.system.deity.missedOfferings;
    const next = Math.max(0, clicked === current ? clicked - 1 : clicked);
    const update = { "system.deity.missedOfferings": next };
    if (next > current) update["system.deity.worshipDays"] = 0;
    return this.actor.update(update);
  }

  /**
   * Open the Spend Stat Points dialog (see module/apps/spend-stat-points-dialog.mjs).
   * @private
   */
  static #onSpendStatPoints(event, target) {
    event.preventDefault();
    if (isPet(this.actor) && this.actor.system.isMount) return;
    new CarlSpendStatPointsDialog(this.actor).render({ force: true });
  }

  /**
   * Open the Create Crawler wizard (its button shows only until the
   * Character has been through it).
   * @private
   */
  static #onCreateCrawler(event) {
    event.preventDefault();
    if (this.actor.getFlag("carl-rpg", "chargen")?.done) return;
    CrawlerCreation.open(this.actor);
  }

  /* -------------------------------------------- */
  /*  Drag and Drop (see module/sheets/mixins/drag-drop-mixin.mjs)  */
  /* -------------------------------------------- */

  /**
   * Dropping an Actor on a Vehicle's sheet boards it (p.72). Other sheets
   * keep core's no-op.
   * @override
   */
  async _onDropActor(event, actor) {
    if (!isVehicle(this.actor)) return super._onDropActor(event, actor);
    const boarded = await boardVehicle(this.actor, actor);
    return boarded ? actor : null;
  }

  /**
   * Handle a dropped Item: create an embedded copy. Dropping an item back
   * onto its own Actor does nothing - every list has a fixed order
   * (_prepareItems), so manual reordering is gone - unless it lands on a
   * gear or accessory slot, which puts it in that slot. A newly created item
   * dropped on a slot also goes into that slot. Hotlist slots don't take
   * drops (click one to fill it). On the Inventory list, gear goes in the
   * folder it lands on (helpers/inventory-folders.mjs): onto a folder's
   * header or one of its rows files it there, onto a loose row or the
   * list's free space unfiles it - an item of the actor's own or a new copy.
   * @override
   */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner) return null;
    // An achievement is awarded, not copied: the GM drops it on a Character
    // (helpers/achievements.mjs - its loot box, its splash).
    if (item.type === "achievement") {
      const definition =
        game.user.isGM && this.actor.type === "character" ? await definitionFor(item) : null;
      if (!definition) {
        ui.notifications.warn(game.i18n.localize("CARLRPG.Achievement.DropRefused"));
        return null;
      }
      return awardAchievement(definition, this.actor);
    }
    // A Vehicle carries gear as Cargo, and its built-in weapons; it has no
    // Skills, Benefits or Class.
    if (isVehicle(this.actor) && !["item", MOB_ATTACK_TYPE].includes(item.type)) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Vehicle.OnlyCargo"));
      return null;
    }
    // A Mob's Attack is a stat block line: only a Mob has one (and a
    // Vehicle, as a built-in weapon).
    if (item.type === MOB_ATTACK_TYPE && !["mob", "vehicle"].includes(this.actor.type)) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.MobAttack.MobsOnly"));
      return null;
    }
    // A Pet has no Class or Race ("Pets don't have a Class", p.232).
    if (isPet(this.actor) && ["class", "race"].includes(item.type)) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Pet.NoClassOrRace"));
      return null;
    }
    // The Hotlist is filled by clicking a slot (or the star), not by
    // dropping on it: a drop there is an ordinary drop on the sheet.
    const slotData =
      this.actor.type === "character" ? event.target.closest("[data-slot-type]")?.dataset : null;
    const slot = slotData?.slotType === "hotlist" ? null : slotData;
    // A drop on a gear or accessory slot during a Hotlist swap is refused
    // whole, rather than creating the item and skipping the slot.
    if (slot && refuseWhileSwapping(this.actor)) return null;
    if (this.actor.uuid === item.parent?.uuid) {
      // Dragged off the Equipment Doll onto the Inventory list: taken off,
      // as its (x) does (a Retrieve in a fight). An item is in one place at
      // a time - the list, the doll or the Hotlist.
      if (!slot) {
        const folderId = this.#inventoryDropFolder(event);
        if (folderId === null) return null;
        if (this.actor.type === "character" && isItemWorn(this.actor, item.id)) {
          await unwearItem(this.actor, item);
          // Onto a folder it's filed there too; anywhere else on the list
          // it's back in its own folder.
          if (folderId) await fileItem(item, folderId);
          return item;
        }
        if (item.type !== "item") return null;
        // Placed where it was dropped, in that folder or loose (#45). A
        // Hotlisted item stays in the Hotlist too.
        return (await this.#moveInInventory({ kind: "item", id: item.id }, event)) ? item : null;
      }
      if (!(await this.#placeTattoo(slot, item))) return null;
      await assignItemToSlot(this.actor, slot, item);
      return item;
    }
    // Out of a Treasure Chest: move it (the chest loses it), not copy. A
    // player only observes the chest, so this may go through the GM - see
    // helpers/loot-box.mjs. A slot drop is skipped; the item lands in the
    // inventory list - in the folder it was dropped on, when it's moved
    // here rather than by the GM.
    const folderId = item.type === "item" ? this.#inventoryDropFolder(event) : null;
    if (isLootBoxItem(item)) {
      const taken = await takeLootItem(item, this.actor);
      if (taken && folderId) await fileItem(taken, folderId);
      return taken;
    }
    const keepId = !this.actor.items.has(item.id);
    const itemData = game.items.fromCompendium(item, { clearFolder: true, keepId });
    // Gear onto the list stacks onto a matching item the actor has (#44,
    // helpers/stacking.mjs); dropped on a folder, the whole stack is filed
    // there. A drop on a doll slot always makes its own item.
    if (item.type === "item" && !slot) {
      const stack = findStack(this.actor, itemData);
      if (stack) {
        const { item: stacked } = await stackOrCreate(this.actor, itemData);
        if (stacked && folderId) await fileItem(stacked, folderId);
        return stacked;
      }
    }
    if (folderId !== null) fileItemData(this.actor, itemData, folderId);
    const created = await Item.create(itemData, { parent: this.actor, keepId });

    // Soft affordance, not an enforced rule: if this is the first Class or
    // Race item dropped on the actor, make it the active one. Doesn't
    // replace an already-active Class/Race - a second drop just sits there
    // unlinked until the player/GM manually updates system.class/race (or
    // removes the old item first), matching this project's "surface state,
    // don't gate" pattern elsewhere. An id whose item is gone (deleted
    // before CarlRPGActor cleared it) counts as none.
    if (
      created &&
      this.actor.type === "character" &&
      (created.type === "class" || created.type === "race")
    ) {
      const key = created.type;
      if (!this.actor.items.has(this.actor.system[key])) {
        await this.actor.update({ [`system.${key}`]: created.id });
      }
    }
    // Dropped on the Tattoos and the body part not given: it stays in the
    // Inventory, not worn.
    if (created && slot && (await this.#placeTattoo(slot, created)))
      await assignItemToSlot(this.actor, slot, created);

    return created ?? null;
  }

  /**
   * A tattoo dropped on the Doll's Tattoos: ask where on the body it goes
   * (helpers/tattoo-placement.mjs), before it's put on. Anything else - or
   * a tattoo already worn there - goes ahead without asking, as does one
   * the slot refuses (assignItemToSlot says why).
   * @param {{slotType: string, slotKey: string}} slot
   * @param {Item} item  Owned by this actor.
   * @returns {Promise<boolean>}  False: cancelled, leave it off.
   */
  async #placeTattoo(slot, item) {
    if (slot?.slotType !== "tattoo" || this.actor.type !== "character") return true;
    if ((this.actor.system.tattoos ?? []).includes(item.id)) return true;
    if (item.type !== "item" || slotRefusal(this.actor, slot, item)) return true;
    const part = await askTattooPlacement(item.name, tattooPlacement(this.actor, item.id));
    if (!part) return false;
    await this.actor.update(placementUpdate(item.id, part));
    return true;
  }

  /**
   * A folder dragged by its header (#45): placed where it's dropped on
   * this actor's Inventory list. Anything else is an ordinary drop.
   * @override
   */
  async _onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== FOLDER_DRAG) return super._onDrop(event);
    if (!this.actor.isOwner || data.actorUuid !== this.actor.uuid) return null;
    return this.#moveInInventory({ kind: "folder", id: data.folderId }, event);
  }

  /**
   * Move a folder or an item of this actor's to where a drag was dropped
   * on the Inventory list, from the order shown (#45). That becomes the
   * manual order, and a column sort switches off.
   * @param {{kind: "item"|"folder", id: string}} moving
   * @param {DragEvent} event
   * @returns {Promise<boolean>}  Whether it moved.
   */
  async #moveInInventory(moving, event) {
    const target = this.#inventoryDropTarget(event);
    if (!target) return false;
    const sorted = !!this.#listSort.gear;
    delete this.#listSort.gear;
    const moved = await moveInventoryEntry(this.actor, this.#shownInventory, moving, target);
    if (sorted) this.render();
    return moved;
  }

  /**
   * Where a drop landed on the Inventory list (#45): before a row
   * (`{before: itemId}`), on a folder's header or its free space
   * (`{folder: id}`), or the list's free space (`{}`); null when it's not
   * on the list.
   * @param {DragEvent} event
   * @returns {{before?: string, folder?: string}|null}
   */
  #inventoryDropTarget(event) {
    const list = event.target?.closest?.(
      'section.tab[data-tab="items"] .carl-inventory-layout > ol.items-list',
    );
    if (!list) return null;
    const row = event.target.closest("li.item[data-item-id]");
    if (row && list.contains(row)) return { before: row.dataset.itemId };
    const id = event.target.closest("[data-folder-id]")?.dataset.folderId ?? "";
    return hasFolder(this.actor, id) ? { folder: id } : {};
  }

  /**
   * Where a drop landed on the Inventory list: the folder it's in (its
   * header or one of its rows), "" for a loose row or the list's free
   * space, or null when it's not on the list.
   * @param {DragEvent} event
   * @returns {string|null}
   */
  #inventoryDropFolder(event) {
    const list = event.target?.closest?.(
      'section.tab[data-tab="items"] .carl-inventory-layout > ol.items-list',
    );
    if (!list) return null;
    const id = event.target.closest("[data-folder-id]")?.dataset.folderId ?? "";
    return hasFolder(this.actor, id) ? id : "";
  }
}
