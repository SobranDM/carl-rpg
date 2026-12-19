import { CarlRPGActor } from "./documents/actor.mjs";
import { CarlRPGItem } from "./documents/item.mjs";
import { CarlRPGTokenDocument } from "./documents/token.mjs";
import { CarlRPGCombat, CarlRPGCombatant } from "./documents/combat.mjs";
import { CarlRPGCombatTracker } from "./apps/combat-tracker.mjs";
import { reactionHandlers, registerPhaseSettings } from "./helpers/combat-phases.mjs";
import { retireReaction, startReaction } from "./chat/reaction-card.mjs";
import { registerPartyCheckSocket } from "./chat/party-check-card.mjs";
import { finishResolution, lockResults } from "./helpers/reaction-resolve.mjs";
import { registerActionSocket } from "./helpers/actions.mjs";
import { registerActionUndo } from "./helpers/action-undo.mjs";
import { registerCheckRevisionSocket } from "./chat/check-revision.mjs";
import { registerDeclareHud } from "./apps/declare-hud.mjs";
import { registerDeclaredMarks } from "./helpers/declared-marks.mjs";
import { CarlRPGActorSheet } from "./sheets/actor-sheet.mjs";
import { CarlRPGItemSheet } from "./sheets/item-sheet.mjs";
import { CarlRPGLootBoxSheet } from "./sheets/loot-box-sheet.mjs";
import { CarlRPGBoxSheet } from "./sheets/box-sheet.mjs";
import { CarlRPGAchievementSheet } from "./sheets/achievement-sheet.mjs";
import { registerAchievementSettings } from "./helpers/achievements.mjs";
import AchievementSplash from "./apps/achievement-splash.mjs";
import OpeningSessionApp from "./apps/opening-session.mjs";
import { registerSoundHooks, registerSoundSettings } from "./helpers/sounds.mjs";
import { registerFloorClockSettings } from "./helpers/floor-clock.mjs";
import FloorClockHud from "./apps/floor-clock-hud.mjs";
import CarlRPGGamePause from "./apps/game-pause.mjs";
import { registerPauseArtSetting } from "./pdf-import/pause-art.mjs";
import {
  registerAiTextTooltipHooks,
  registerAiTextTooltipSetting,
} from "./apps/ai-text-tooltip.mjs";
import {
  addAiJournalOptions,
  addAiTooltipField,
  addAiTooltipTool,
  applyAiJournalDefault,
  extendNoteClasses,
} from "./apps/ai-tooltip-pins.mjs";
import { registerOpeningSessionSetting, resumeSession } from "./helpers/opening-session.mjs";
import { preloadHandlebarsTemplates } from "./helpers/templates.mjs";
import { CARLRPG } from "./helpers/config.mjs";
import * as models from "./data/_module.mjs";
import CarlDice from "./dice/dice.mjs";
import CarlToolbox from "./apps/gm-toolbox.mjs";
import { TIME_OF_DAY, clampManaToMax } from "./helpers/day-night.mjs";
import CarlSpendStatPointsDialog from "./apps/spend-stat-points-dialog.mjs";
import CrawlerCreation from "./apps/crawler-creation.mjs";
import { registerChargenSettings } from "./helpers/chargen.mjs";
import { registerChatListener } from "./chat/chat-listener.mjs";
import { registerChatSocket } from "./helpers/chat-socket.mjs";
import { registerLootBoxSocket } from "./helpers/loot-box.mjs";
import { registerVehicleHooks, registerVehicleSocket } from "./helpers/vehicles.mjs";
import { registerHeldLight } from "./helpers/held-light.mjs";
import { rollDrivingCheck } from "./helpers/vehicle-driving.mjs";
import { rollRam } from "./helpers/vehicle-ram.mjs";
import { registerExpirySweep } from "./helpers/expiry.mjs";
import { registerShocked } from "./helpers/shocked.mjs";
import { registerAreaCleanup } from "./helpers/area-cleanup.mjs";
import { registerCooldowns } from "./helpers/cooldowns.mjs";
import { registerInherentSpells } from "./helpers/inherent-spells.mjs";
import { registerGearSkills, syncAllGearSkills } from "./helpers/gear-skills.mjs";
import { commandPet } from "./helpers/pet-command.mjs";
import { bakeItemGrants } from "./helpers/race-class-grants.mjs";
import { importCrawlerForgeCrawler } from "./helpers/crawlerforge-import.mjs";
import { openRulebookImporter, RulebookImportMenu } from "./pdf-import/import-dialog.mjs";
import { migrateWorld, registerMigrationSetting } from "./helpers/migration.mjs";
import { changeLineHtml, debuffLineHtml } from "./helpers/sheet-rows.mjs";
import { unlinkedTokenActors } from "./helpers/token-resolution.mjs";

Hooks.once("init", function () {
  game.carlrpg = {
    CarlRPGActor,
    CarlRPGItem,
    CarlDice,
    CarlToolbox,
    CarlSpendStatPointsDialog,
    CrawlerCreation,
    rollItemMacro,
    importCrawlerForgeCrawler,
    openRulebookImporter,
    commandPet,
    rollDrivingCheck,
    rollRam,
  };

  // Which one-time data migrations this world has had (helpers/migration.mjs).
  registerMigrationSetting();
  // Character creation: which Stat and background methods, animal crawlers.
  registerChargenSettings();
  registerAchievementSettings();
  registerSoundSettings();
  // A Mob's AI Text beside its hovered token (GM's world setting).
  registerAiTextTooltipSetting();
  // The floor-collapse timer: its change redraws every client's bar.
  registerFloorClockSettings(() => FloorClockHud.onClockChange());
  // The box-opening session's state: its change redraws every client's window.
  registerOpeningSessionSetting((state) => OpeningSessionApp.sync(state));

  // World-scope state for the GM Toolbox (module/apps/gm-toolbox.mjs).
  // gameTimer tracks REAL wall-clock time (Date.now()), unrelated to
  // Foundry's own in-world game.time used by the toolbox's Rest buttons.
  game.settings.register("carl-rpg", "gameTimer", {
    scope: "world",
    config: false,
    type: Object,
    default: { running: false, startedAt: null, notified: false },
  });
  game.settings.register("carl-rpg", "currentFloor", {
    scope: "world",
    config: false,
    type: Number,
    default: 1,
    // The Toolbox re-renders itself after changing this (see gm-toolbox.mjs),
    // but nothing else does - an Actor sheet only reads this setting fresh
    // at render time (module/sheets/actor-sheet.mjs's _prepareContext), so an
    // already-open sheet would otherwise keep showing the stale Floor until
    // some unrelated update happened to re-render it. onChange fires on every
    // connected client (including whoever changed it), covering both the
    // GM's own view and any player's open sheet.
    // Re-derive (not just re-render) every open sheet's actor: a Boss-tier
    // Mob's HB-slot count now bakes in the current Floor (mob.mjs's
    // hbSlotsRule), so a bare render() would otherwise keep showing a stale
    // slot count until some unrelated update forced a fresh
    // prepareDerivedData pass. Mobs are almost always unlinked tokens
    // (absent from game.actors entirely), hence the separate scene sweep.
    // reset(), not prepareData(): it starts again from the stored data. A
    // second prepareData() pass starts from the last one's derived values,
    // so an HB clamped by a lower Floor stayed clamped when the Floor went
    // back up, and the next write saved the lost slot.
    onChange: () => {
      // The floor-collapse bar's Floor (every client).
      FloorClockHud.refresh();
      resetAllActors();
      // Gear Skill copies a "+@floor" Bonus makes or ends (active GM only).
      void syncAllGearSkills();
    },
  });

  // Day or night (helpers/day-night.mjs; ruled 2026-11-27): the GM's
  // sun/moon toggle in the Toolbox. Lajabless Stats and Spell costs, a Night
  // Elf's Hide in Shadows and a Gobblin' Hog's Mods turn on it, so every
  // actor is worked out again; the active GM then brings down any Mana above
  // its new Max (a Lajabless loses its +5 Int at nightfall).
  game.settings.register("carl-rpg", TIME_OF_DAY, {
    scope: "world",
    config: false,
    type: String,
    choices: { day: "CARLRPG.TimeOfDay.Day", night: "CARLRPG.TimeOfDay.Night" },
    default: "day",
    onChange: (value) => {
      resetAllActors();
      game.carlrpg?.toolbox?.rendered && game.carlrpg.toolbox.render();
      // Only nightfall lowers a Max (daybreak raises it): Mana above Max at
      // daybreak is a kept overflow, left alone.
      if (value === "night" && game.users.activeGM?.isSelf) void clampManaToMax();
    },
  });

  // "Import Rulebook PDF" (module/pdf-import/): GM-only, also reachable from
  // the Items sidebar header button below.
  game.settings.registerMenu("carl-rpg", "rulebookImport", {
    name: "CARLRPG.PdfImport.Title",
    label: "CARLRPG.PdfImport.Open",
    hint: "CARLRPG.PdfImport.MenuHint",
    icon: "fa-solid fa-file-pdf",
    type: RulebookImportMenu,
    restricted: true,
  });

  CONFIG.CARLRPG = CARLRPG;

  // Dev-only Quench integration tests (module/quench/). Registering this
  // listener costs nothing when Quench isn't active - the event simply never
  // fires, and the dynamic import below is only attempted once it does.
  // module/quench/ is deliberately excluded from the release zip
  // (.github/workflows/release.yml's zip step is a path whitelist that never
  // names it), so a normal end-user install never has these files on disk;
  // the try/catch keeps that expected 404 from surfacing as an error in the
  // rare case Quench is active in someone else's non-dev world.
  Hooks.once("quenchReady", async (quench) => {
    try {
      const { registerCarlRpgQuenchTests } = await import("./quench/register.mjs");
      registerCarlRpgQuenchTests(quench);
    } catch (err) {
      console.warn(
        "CarlRPG | Quench dev-test batches unavailable (expected on a normal release install):",
        err,
      );
    }
  });

  // Single delegated click router for every chat-card button (Apply to
  // Target(s), Apply Healing/Mend Debuff, Apply Damage, Roll Evade/Add
  // Injury Debuff) - wires click handling and GM/owner visibility gating
  // per-viewer, since the chat card's stored HTML is identical for everyone.
  // See module/chat/chat-listener.mjs.
  registerChatListener();

  // PvE has no initiative roll (Playing the Game, p.80-86) - CarlRPGCombat
  // gives Mobs-first fixed values instead. This formula is only rolled for
  // PvP (crawlers only), every round (p.87).
  CONFIG.Combat.initiative = {
    formula: "1d20 + @stats.dex.mod",
    decimals: 2,
  };
  // "Each round lasts for 10 seconds" (p.62). Core Combat advances world
  // time by this much per round, so timed effects with an expiry (Potion
  // Buffs - module/helpers/expiry.mjs) run out in combat as well as out.
  CONFIG.time.roundTime = 10;
  registerExpirySweep();
  // Shocked's lost Action, spent by the tracker (helpers/shocked.mjs).
  registerShocked();
  registerAreaCleanup();
  // Cooldowns (module/helpers/cooldowns.mjs): the "New scene" counter, the
  // sheets' cooldown chip, and redrawing the chips as time moves.
  registerCooldowns();
  // Inherent Spells (module/helpers/inherent-spells.mjs): a switched-on one
  // goes off with its item.
  registerInherentSpells();
  registerGearSkills();

  // Command Pet results (module/helpers/pet-command.mjs) as token status
  // icons - shown on the token and in the combat tracker, offered on a
  // Pet's token HUD only. Set by the Pet's command state, not by hand.
  for (const def of Object.values(CONFIG.CARLRPG.petCommandStates)) {
    CONFIG.statusEffects.push({
      id: def.status,
      name: def.label,
      img: def.img,
      hud: { actorTypes: ["pet"] },
    });
  }

  // End-of-round/end-of-combat Debuff automation (module/helpers/round-end.mjs).
  CONFIG.Combat.documentClass = CarlRPGCombat;
  CONFIG.Combatant.documentClass = CarlRPGCombatant;
  // The phased PvE round (module/helpers/combat-phases.mjs): its world
  // setting, and the tracker that shows and advances it.
  registerPhaseSettings();
  CONFIG.ui.combat = CarlRPGCombatTracker;
  // Game Paused: Princess Donut on her pillow, pulsing, once the Core
  // Rulebook is imported (apps/game-pause.mjs).
  registerPauseArtSetting();
  CONFIG.ui.pause = CarlRPGGamePause;
  // The Reaction card, posted out of Declaration and resolved by Lock Results.
  Object.assign(reactionHandlers, { startReaction, lockResults, finishResolution, retireReaction });
  // Undoing a spent Action (helpers/action-undo.mjs).
  registerActionUndo();

  CONFIG.Actor.documentClass = CarlRPGActor;
  // Token bars on HB show hb.effectiveMax (documents/token.mjs).
  CONFIG.Token.documentClass = CarlRPGTokenDocument;
  Object.assign(CONFIG.Actor.dataModels, {
    character: models.CarlRPGCharacter,
    mob: models.CarlRPGMob,
    lootBox: models.CarlRPGLootBox,
    pet: models.CarlRPGPet,
    vehicle: models.CarlRPGVehicle,
  });

  CONFIG.Item.documentClass = CarlRPGItem;
  Object.assign(CONFIG.Item.dataModels, {
    item: models.CarlRPGItem,
    feature: models.CarlRPGFeature,
    skill: models.CarlRPGSkill,
    damageEffect: models.CarlRPGDamageEffect,
    spell: models.CarlRPGSpell,
    class: models.CarlRPGClass,
    race: models.CarlRPGRace,
    mobAttack: models.CarlRPGMobAttack,
    box: models.CarlRPGBox,
    achievement: models.CarlRPGAchievement,
  });

  foundry.applications.apps.DocumentSheetConfig.registerSheet(
    Actor,
    "carl-rpg",
    CarlRPGActorSheet,
    {
      types: ["character", "mob", "pet", "vehicle"],
      makeDefault: true,
      label: "CARLRPG.SheetLabels.Actor",
    },
  );
  foundry.applications.apps.DocumentSheetConfig.registerSheet(
    Actor,
    "carl-rpg",
    CarlRPGLootBoxSheet,
    {
      types: ["lootBox"],
      makeDefault: true,
      label: "CARLRPG.SheetLabels.LootBox",
    },
  );
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "carl-rpg", CarlRPGItemSheet, {
    types: ["item", "feature", "skill", "damageEffect", "spell", "class", "race", "mobAttack"],
    makeDefault: true,
    label: "CARLRPG.SheetLabels.Item",
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, "carl-rpg", CarlRPGBoxSheet, {
    types: ["box"],
    makeDefault: true,
    label: "CARLRPG.SheetLabels.Box",
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(
    Item,
    "carl-rpg",
    CarlRPGAchievementSheet,
    {
      types: ["achievement"],
      makeDefault: true,
      label: "CARLRPG.SheetLabels.Achievement",
    },
  );

  return preloadHandlebarsTemplates();
});

// The GM Toolbox's button in Token Controls (the scene controls' first
// category): opens or closes it - the only way back once a GM has closed it
// (the singleton survives close, only its window is torn down). A button
// tool, so it never becomes the active tool; each click just checks the
// toolbox's own `.rendered` state.
Hooks.on("getSceneControlButtons", (controls) => {
  // The AI Tooltip pin tool, in Journal Notes (apps/ai-tooltip-pins.mjs).
  addAiTooltipTool(controls);
  if (!game.user.isGM || !controls.tokens) return;
  // A tool in Token Controls, after Foundry's own (not a category of its own).
  const tools = controls.tokens.tools;
  const last = Math.max(0, ...Object.values(tools).map((t) => t.order ?? 0));
  tools.carlToolbox = {
    name: "carlToolbox",
    order: last + 1,
    title: "CARLRPG.Toolbox.Title",
    icon: "fas fa-dice-d20",
    button: true,
    visible: true,
    onChange: () => {
      const toolbox = game.carlrpg.toolbox;
      if (toolbox.rendered) toolbox.close();
      else toolbox.render({ force: true });
    },
  };
});

// "Import CrawlerForge" button in the Actors sidebar header: reads a
// crawlerforge.com crawler Export file into a new Character (see
// module/helpers/crawlerforge-import.mjs). Only shown to users who can
// create Actors.
Hooks.on("renderActorDirectory", (app, html) => {
  if (!game.user.can("ACTOR_CREATE")) return;
  const actions = html.querySelector(".directory-header .header-actions");
  if (!actions || actions.querySelector(".carl-crawlerforge-import")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("carl-crawlerforge-import");
  button.innerHTML = `<i class="fa-solid fa-file-import"></i> ${game.i18n.localize("CARLRPG.CrawlerForge.Import")}`;
  button.addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const json = JSON.parse(await foundry.utils.readTextFromFile(file));
        const actor = await importCrawlerForgeCrawler(json);
        ui.notifications.info(
          game.i18n.format("CARLRPG.CrawlerForge.Imported", { name: actor.name }),
        );
        actor.sheet.render({ force: true });
      } catch (err) {
        console.error("CarlRPG | CrawlerForge import failed", err);
        ui.notifications.error(
          game.i18n.format("CARLRPG.CrawlerForge.Failed", { error: err.message }),
        );
      }
    });
    input.click();
  });
  actions.append(button);
});

// "Import Rulebook PDF" button in the Items sidebar header: reads the GM's
// own copy of a rulebook into world Items, Mobs, Journal pages and Scenes
// (see module/pdf-import/import-dialog.mjs). GM-only.
Hooks.on("renderItemDirectory", (app, html) => {
  if (!game.user.isGM) return;
  const actions = html.querySelector(".directory-header .header-actions");
  if (!actions || actions.querySelector(".carl-pdf-import-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("carl-pdf-import-button");
  button.innerHTML = `<i class="fa-solid fa-file-pdf"></i> ${game.i18n.localize("CARLRPG.PdfImport.Open")}`;
  button.addEventListener("click", () => openRulebookImporter());
  actions.append(button);
});

// The Settings sidebar (as WWN's): a Wiki link by the system's name, and
// under the game info who made it, the wiki, the Ko-fi and where to report
// bugs (templates/apps/settings-info.hbs).
const WIKI_URL = "https://github.com/SobranDM/carl-rpg/wiki";
const ISSUES_URL = "https://github.com/SobranDM/carl-rpg/issues";
const KOFI_URL = "https://ko-fi.com/sobrandm0972";
Hooks.on("renderSettings", async (app, html) => {
  const info = html.querySelector(".info");
  if (!info || html.querySelector(".carl-game-info")) return;
  const i18n = game.i18n;
  const link = (href, text) =>
    `<a href="${href}" target="_blank" rel="noopener">${foundry.utils.escapeHTML(text)}</a>`;
  const label = info.querySelector(".system .label");
  if (label && !label.querySelector(".carl-wiki-link")) {
    const wiki = document.createElement("a");
    wiki.classList.add("carl-wiki-link");
    wiki.href = WIKI_URL;
    wiki.target = "_blank";
    wiki.rel = "noopener";
    wiki.textContent = i18n.localize("CARLRPG.SettingsInfo.WikiShort");
    label.append(" ", wiki);
  }
  const rendered = await foundry.applications.handlebars.renderTemplate(
    "systems/carl-rpg/templates/apps/settings-info.hbs",
    {
      kofiUrl: KOFI_URL,
      wikiLine: i18n.format("CARLRPG.SettingsInfo.WikiLine", {
        wiki: link(WIKI_URL, i18n.localize("CARLRPG.SettingsInfo.WikiShort")),
      }),
      bugsLine: i18n.format("CARLRPG.SettingsInfo.Bugs", {
        github: link(ISSUES_URL, "GitHub"),
      }),
    },
  );
  info.insertAdjacentHTML("afterend", rendered);
});

Handlebars.registerHelper("toLowerCase", function (str) {
  return str.toLowerCase();
});

// "Ends in 29 min" for a timed condition entry (expiresAt, world seconds -
// module/helpers/expiry.mjs), for the Conditions tab.
Handlebars.registerHelper("conditionExpiry", function (expiresAt) {
  if (expiresAt === null || expiresAt === undefined) return "";
  const left = Math.max(0, expiresAt - (game.time?.worldTime ?? 0));
  let amount;
  let unit;
  if (left < 60) {
    amount = Math.ceil(left);
    unit = "Seconds";
  } else if (left < 3600) {
    amount = Math.ceil(left / 60);
    unit = "Minutes";
  } else {
    amount = Math.round(left / 360) / 10;
    unit = "Hours";
  }
  return game.i18n.format(`CARLRPG.Consumable.EndsIn.${unit}`, { amount });
});

// Resolves a system.conditions[].key entry to its localized "what this does"
// description, for a hover tooltip on the Conditions tab (see
// templates/actor/parts/conditions.hbs) - CONFIG.CARLRPG.debuffs.effect is
// otherwise never displayed anywhere. Prefers the debuff's `mobEffect` over
// `effect` when the actor is a Mob (see that CONFIG's own docstring for why
// several debuffs need a differently-worded description for a creature that
// never rolls its own d20 Checks); falls back to `effect` for every debuff
// that has no Mob-specific wording, and for any Character.
Handlebars.registerHelper("debuffEffectHint", function (debuffs, key, isMob) {
  const preset = debuffs?.[key];
  if (!preset) return "";
  const effectKey = isMob && preset.mobEffect ? preset.mobEffect : preset.effect;
  return effectKey ? game.i18n.localize(effectKey) : "";
});

// Narrows the Change Entry editor's Mode <select> to whichever
// CARLRPG.changeModes options actually work for a given targetType - see
// CARLRPG.changeModesByTarget (module/helpers/config.mjs) for why (Override/
// Upgrade/Downgrade are semantically broken for stat/resource/rollMode/
// custom/advancementBonus, correct only for skillRank). Falls back to the
// full, unfiltered list for any targetType with no entry in that map (e.g.
// "skillDamage", which implements Multiply/Override itself).
//
// One exception carved out of the "stat" narrowing: a Class/Race item's own
// "stat" ChangeEntry doesn't go through modifiers.mjs's live, zeroed-
// per-pass bonus accumulator at all - module/helpers/race-class-grants.mjs
// bakes it straight into the actor's real, persisted stats.<key>.value
// instead (a one-time base bump - see that file's docstring and
// modifiers.mjs's `isBakedGrant`), so `current`/`base` there is always the
// genuine base value, not a zeroed bag. Override/Upgrade/Downgrade/Multiply
// are all correct against that real base, so a Class/Race item's "stat"
// change keeps the full six-option list.
//
// If a previously-saved ChangeEntry's `mode` falls outside the narrowed list
// (a pre-fix save on a non-Class/Race item), it's simply not one of the
// rendered <option>s - the browser shows the first option (Add) instead
// rather than erroring; the actor's stored `mode` value itself is untouched
// until this sheet is next submitted (submitOnChange posts the whole form),
// at which point it self-heals to whatever the dropdown was showing (Add).
// The item sheets' compact Bonus and Debuff rows (module/helpers/sheet-rows.mjs;
// docs/skill-item-sheets.md): each row's summary line, from the entry.
Handlebars.registerHelper(
  "changeLine",
  (change) => new Handlebars.SafeString(changeLineHtml(change)),
);
// An item's description as its Foundry tooltip (helpers/rich-text.mjs
// itemTooltips): the attributes, or nothing for an item without one.
Handlebars.registerHelper("itemTooltip", (html) =>
  html
    ? new Handlebars.SafeString(
        ` data-tooltip-html="${foundry.utils.escapeHTML(String(html))}" data-tooltip-class="carl-item-tooltip"`,
      )
    : "",
);
Handlebars.registerHelper("debuffLine", (te) => new Handlebars.SafeString(debuffLineHtml(te)));

Handlebars.registerHelper(
  "changeModeChoices",
  function (allModes, modesByTarget, targetType, itemType) {
    if (targetType === "stat" && (itemType === "class" || itemType === "race")) return allModes;
    const allowed = modesByTarget?.[targetType];
    if (!allowed) return allModes;
    const filtered = {};
    for (const key of allowed) {
      if (key in allModes) filtered[key] = allModes[key];
    }
    return filtered;
  },
);

// AI Tooltip map pins (apps/ai-tooltip-pins.mjs): Foundry's pin and Notes
// layer extended at `setup` - after every module's `init`, so a module's own
// classes stay underneath - and the AI Tooltip box in a pin's settings.
Hooks.once("setup", extendNoteClasses);
Hooks.on("renderNoteConfig", addAiTooltipField);
// A journal marked as AI Text: pins linked to it start as AI Tooltips.
Hooks.on("getJournalEntryContextOptions", addAiJournalOptions);
Hooks.on("preCreateNote", applyAiJournalDefault);

Hooks.once("ready", function () {
  // Relays a player's chat-card button click (Apply Damage, Roll Evade,
  // etc.) to the active GM's client when the clicking user lacks direct
  // update permission on that ChatMessage (module/helpers/chat-socket.mjs) -
  // needs game.users/game.socket live, hence `ready` rather than `init`.
  registerChatSocket();
  // A crawler's new achievements, shown to their player until closed.
  AchievementSplash.registerHooks();
  // A crawler's Level-up sound, for its player.
  registerSoundHooks();
  // The floor-collapse bar, on everyone's screen.
  FloorClockHud.init();
  // A Mob's AI Text when its token is hovered, and an AI Tooltip pin's.
  registerAiTextTooltipHooks();
  // A box-opening session under way: its window, and (GM) a box left
  // mid-opening by a reload.
  OpeningSessionApp.sync();
  resumeSession();
  // Players opening a Treasure Chest, and taking items and gold out of one
  // they only observe (see module/helpers/loot-box.mjs).
  registerLootBoxSocket();
  registerVehicleSocket();
  registerVehicleHooks();
  // Held Torches and Lanterns (and a Torch Spell that's on) light their
  // holder's tokens - written by the active GM (helpers/held-light.mjs).
  registerHeldLight();
  // Mob Action Declaration (docs/combat-phases.md): the GM's Declare HUD and
  // the check marks on Mob tokens that have declared.
  registerDeclareHud();
  registerDeclaredMarks();
  // Players' Reaction-card actions, applied on the active GM's client.
  // Players' Party Skill Check rolls, applied on the active GM's client.
  registerPartyCheckSocket();
  // Combat Actions spent and undone by players, recorded by the active GM
  // (helpers/actions.mjs).
  registerActionSocket();
  // Intervenes and AI Favor rerolls revising a Check card, applied on the
  // active GM's client (chat/check-revision.mjs).
  registerCheckRevisionSocket();

  Hooks.on("hotbarDrop", (bar, data, slot) => createItemMacro(data, slot));

  // Persistent floating GM Toolbox singleton (see module/apps/gm-toolbox.mjs).
  // Rendered once and left alone thereafter - same lifecycle as core's own
  // ui.players/ui.hotbar. If a GM closes it, the left-edge scene control
  // icon registered above reopens it.
  if (game.user.isGM) {
    game.carlrpg.toolbox = new CarlToolbox();
    game.carlrpg.toolbox.render({ force: true });

    // One-time-per-load catch-up sweep: bake any not-yet-baked Race/Class
    // stat/skillRank grants on every Character actor (module/helpers/
    // race-class-grants.mjs) - covers actors that already owned a Race/
    // Class item before this fix existed, and re-checks level-gated grants
    // in case Level changed while offline. Idempotent (each grant is only
    // ever baked once, tracked via a flag on its granting item), so safe to
    // run on every world load; only the GM runs it, to avoid every
    // connected client redundantly racing the same writes. Awaited
    // sequentially, one item at a time - two concurrent bakes touching the
    // same actor's same Stat would otherwise race (each reading the same
    // stale base before either write lands, so one delta silently loses).
    (async () => {
      // One-time data fixes for a world from an older version - the active
      // GM only, once per world, before anything else writes
      // (helpers/migration.mjs).
      await migrateWorld().catch((err) => console.error("carl-rpg | World migration failed", err));
      for (const actor of game.actors) {
        if (actor.type !== "character") continue;
        for (const item of actor.items) {
          if (item.type === "class" || item.type === "race") await bakeItemGrants(item);
        }
      }
    })();
  }
});

async function createItemMacro(data, slot) {
  if (data.type !== "Item") return;
  if (!data.uuid.includes("Actor.") && !data.uuid.includes("Token.")) {
    return ui.notifications.warn("You can only create macro buttons for owned Items");
  }
  const item = await Item.fromDropData(data);
  const command = `game.carlrpg.rollItemMacro("${data.uuid}");`;
  let macro = game.macros.find((m) => m.name === item.name && m.command === command);
  if (!macro) {
    macro = await Macro.create({
      name: item.name,
      type: "script",
      img: item.img,
      command: command,
      flags: { "carl-rpg.itemMacro": true },
    });
  }
  game.user.assignHotbarMacro(macro, slot);
  return false;
}

function rollItemMacro(itemUuid) {
  const dropData = {
    type: "Item",
    uuid: itemUuid,
  };
  Item.fromDropData(dropData).then((item) => {
    if (!item || !item.parent) {
      const itemName = item?.name ?? itemUuid;
      return ui.notifications.warn(
        `Could not find item ${itemName}. You may need to delete and recreate this macro.`,
      );
    }
    item.roll();
  });
}

/**
 * Work every actor out again from its stored data and redraw open sheets -
 * after a world setting they read changes (the Floor, day or night). Mobs
 * are almost always unlinked tokens (absent from game.actors), hence the
 * scene sweep. reset(), not prepareData(): it starts again from the stored
 * data, so nothing derived last time carries over.
 */
function resetAllActors() {
  for (const actor of [...game.actors, ...unlinkedTokenActors()]) {
    actor.reset();
    if (actor.sheet?.rendered) actor.sheet.render();
  }
}
