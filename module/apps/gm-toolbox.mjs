/**
 * The floating GM Toolbox: a persistent, draggable ApplicationV2 window
 * with buttons for the things the design plan calls out as GM judgment
 * calls that should never auto-resolve - Skill Advancement rolls, Level-ups,
 * Floor progress, Rests, Grinding, and Loot.
 *
 * Real-world vs. in-world time, explicitly split per the project's
 * instruction not to automate the "every 2 hours of play" rule:
 *  - The Play Timer tracks actual wall-clock time (Date.now()) via a
 *    world-scope setting and a client-side interval on the GM's machine.
 *    It only notifies/shines once 2 hours have passed - it never rolls
 *    Advancement Checks or grants Levels on its own.
 *  - Rest buttons advance Foundry's own in-world clock (game.time.
 *    advance), which is unrelated to wall-clock time and only moves
 *    when a GM clicks a button.
 */
import { createCardMessage } from "../chat/chat-card.mjs";
import { showCarlDialog, rollButton, cancelButton } from "./carl-dialog.mjs";
import {
  shortRestUpdates,
  fullRestoreUpdates,
  conditionsAfterRest,
  mendingUpdates,
} from "../helpers/rest.mjs";
import {
  BOSS_TIERS,
  collapseDays,
  currentFloor,
  endOfFloorPopularityDelta,
} from "../helpers/floor.mjs";
import { injectBloodSplatter } from "../helpers/window-chrome.mjs";
import AchievementGrid from "./achievement-grid.mjs";
import OpeningSessionApp from "./opening-session.mjs";
import {
  GRIND_MAP_BONUS,
  GRIND_SAFE_HOURS,
  grindEnduranceChecks,
  isGrindTarget,
  grindTargetOptions,
} from "../helpers/grinding.mjs";
import { runGrind } from "../helpers/grind-session.mjs";
import {
  addBossStar,
  awardCrawlerKill,
  gainLevels,
  SAVAGE_BOX_TIERS,
} from "../helpers/crawler-kills.mjs";
import { queueForActor } from "../helpers/actor-queue.mjs";
import { dropExpiredConditions } from "../helpers/expiry.mjs";
import {
  actorPickerContent,
  advanceTimeField,
  pickerGroups,
  wireActorPicker,
} from "./actor-picker.mjs";
import { postPartyCheck } from "../chat/party-check-card.mjs";
import { startNewScene } from "../helpers/cooldowns.mjs";
import { unopposedDifficulty } from "../helpers/rules.mjs";
import { esc, labelChoices, optionsHtml } from "../helpers/html.mjs";
import { changeConditions, conditionOps } from "../helpers/conditions.mjs";
import { boxesOf, giveBox } from "../helpers/boxes.mjs";
import { sessionState, startSession } from "../helpers/opening-session.mjs";
import {
  clearCollapseTimer,
  DAY_HOURS,
  defaultCollapseHours,
  hasFloorClock,
  hoursLeft,
  setCollapseTimer,
  setTimeLeft,
} from "../helpers/floor-clock.mjs";
import {
  buildOpposedChoice,
  opposedFieldsHtml,
  readOpposed,
  wireOpposed,
} from "../dice/opposed.mjs";
import { findSkillLikeItem } from "../helpers/race-class-grants.mjs";
import { isNight, setTimeOfDay } from "../helpers/day-night.mjs";
import { resolveTriedSkills } from "../chat/untrained-gain-card.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ApplicationV2 } = foundry.applications.api;

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

/**
 * Move Foundry's in-world clock forward (v14: game.time.advance; older
 * cores called it advanceTime). Timed effects expire on it (module/helpers/
 * expiry.mjs).
 * @param {number} seconds
 */
async function advanceWorldTime(seconds) {
  if (!seconds) return;
  if (game.time?.advance) await game.time.advance(seconds);
  else if (game.time?.advanceTime) await game.time.advanceTime(seconds);
}

/**
 * A card's line saying whether the world clock moved (Rest, Mend).
 * @param {boolean} advanced
 * @param {number} hours
 * @returns {string}
 */
function clockLine(advanced, hours) {
  const text = advanced
    ? game.i18n.format("CARLRPG.Toolbox.ClockAdvanced", { hours })
    : game.i18n.localize("CARLRPG.Toolbox.ClockNotAdvanced");
  return `<p class="carl-clock-line"><i class="fas fa-clock"></i> ${esc(text)}</p>`;
}

/**
 * The rest lengths (Resting, p.94): their hours, the card's title, and the
 * book's own words for each (shown in the Rest dialog as it's picked).
 */
const REST_CONFIG = {
  short: { hours: 2, titleKey: "CARLRPG.Toolbox.Rest.ShortTitle" },
  long: { hours: 8, titleKey: "CARLRPG.Toolbox.Rest.LongTitle" },
  fullDay: { hours: 30, titleKey: "CARLRPG.Toolbox.Rest.FullDayTitle" },
};

function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** The Crawler Killed victim select's "someone with no actor" choice. */
const OTHER_VICTIM = "__other";

export default class CarlToolbox extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "carl-toolbox",
    classes: ["carl-rpg", "themed", "theme-dark", "carl-toolbox"],
    tag: "aside",
    window: {
      title: "CARLRPG.Toolbox.Title",
      icon: "fas fa-dice-d20",
      minimizable: true,
      resizable: false,
    },
    // Pinned near the left edge, out of the way of the canvas - not centered
    // (Foundry centers any window lacking explicit left/top). This static
    // top is only a fallback for the rare case #positionAbovePlayersList
    // can't find ui.players' element; in the normal case, _onFirstRender
    // repositions the window just above the connected-players list instead
    // of at this fixed guess, since the players list's own height (and thus
    // where "above it" actually is) depends on how many users are connected.
    position: { width: 300, height: "auto", left: 20, top: 320 },
    actions: {
      toggleTimer: CarlToolbox.#onToggleTimer,
      resolveTwoHourTick: CarlToolbox.#onResolveTwoHourTick,
      endFloor: CarlToolbox.#onEndFloor,
      collapseTimer: CarlToolbox.#onCollapseTimer,
      bossKilled: CarlToolbox.#onBossKilled,
      crawlerKilled: CarlToolbox.#onCrawlerKilled,
      giveBox: CarlToolbox.#onGiveBox,
      achievements: CarlToolbox.#onAchievements,
      openBoxes: CarlToolbox.#onOpenBoxes,
      mend: CarlToolbox.#onMend,
      floorIncrement: CarlToolbox.#onFloorIncrement,
      toggleTimeOfDay: CarlToolbox.#onToggleTimeOfDay,
      floorDecrement: CarlToolbox.#onFloorDecrement,
      rest: CarlToolbox.#onRest,
      grind: CarlToolbox.#onGrind,
      partyCheck: CarlToolbox.#onPartyCheck,
      newScene: CarlToolbox.#onNewScene,
    },
  };

  static PARTS = {
    body: { template: "systems/carl-rpg/templates/apps/gm-toolbox.hbs" },
  };

  #interval = null;

  /** @override */
  async _prepareContext(options) {
    const timer = game.settings.get("carl-rpg", "gameTimer");
    const elapsedMs = timer.running ? Math.max(0, Date.now() - timer.startedAt) : 0;
    return {
      timerRunning: timer.running,
      elapsedLabel: formatElapsed(elapsedMs),
      thresholdReached: timer.running && elapsedMs >= TWO_HOURS_MS,
      floor: currentFloor(),
      night: isNight(),
    };
  }

  /**
   * Defense-in-depth GM gate. `game.carlrpg.CarlToolbox` (the raw class) is
   * exposed to every connected client so `game.carlrpg.toolbox` can be typed
   * from macros/console, but that also means a non-GM could otherwise do
   * `new game.carlrpg.CarlToolbox().render({force:true})` and open it
   * directly, bypassing both the `ready`-hook's `if (game.user.isGM)` guard
   * around auto-instantiation and the scene-control button's own
   * `if (!game.user.isGM) return;` (module/carl-rpg.mjs) - neither of which
   * touches this class itself. `_canRender` runs on every render attempt
   * (not just the first), so this refuses the window outright for anyone
   * but the GM, regardless of how/why render() was called.
   * @override
   */
  _canRender(options) {
    if (!game.user.isGM) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Toolbox.GMOnly"));
      return false;
    }
    return super._canRender(options);
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#positionAbovePlayersList();
    injectBloodSplatter(this);
    this.#startTicking();
  }

  /**
   * Sit the window's bottom edge just above the connected-players list
   * (ui.players) instead of the fixed guess in DEFAULT_OPTIONS.position -
   * that list's own height (and so where "just above it" actually is)
   * depends on how many users are connected, so a single static top can't
   * get this right for every world. Only runs once, on first render - if
   * the GM drags the window elsewhere afterward, a later content-only
   * re-render (e.g. from #render() calls throughout this class) won't fight
   * that back.
   */
  #positionAbovePlayersList() {
    const playersEl = ui.players?.element;
    if (!playersEl || !this.element) return;
    const playersRect = playersEl.getBoundingClientRect();
    const ownHeight = this.element.getBoundingClientRect().height;
    const top = Math.max(8, playersRect.top - ownHeight - 8);
    this.setPosition({ top });
  }

  /** @override */
  async _onClose(options) {
    await super._onClose(options);
    this.#stopTicking();
  }

  #startTicking() {
    this.#stopTicking();
    this.#interval = setInterval(() => this.#tick(), 1000);
    this.#tick();
  }

  #stopTicking() {
    if (this.#interval) clearInterval(this.#interval);
    this.#interval = null;
  }

  /**
   * Client-side wall-clock poll (see class docstring). Updates the live
   * display directly via the DOM rather than a full re-render, and once the
   * 2-hour threshold is crossed, pulses the relevant buttons and posts a
   * one-time GM-whispered notice - never rolls or grants anything itself.
   */
  async #tick() {
    if (!this.element) return;
    const timer = game.settings.get("carl-rpg", "gameTimer");
    const elapsedMs = timer.running ? Math.max(0, Date.now() - timer.startedAt) : 0;
    const elapsedEl = this.element.querySelector('[data-el="elapsed"]');
    if (elapsedEl) elapsedEl.textContent = formatElapsed(elapsedMs);

    const reached = timer.running && elapsedMs >= TWO_HOURS_MS;
    for (const el of this.element.querySelectorAll("[data-pulse-target]")) {
      el.classList.toggle("pulse", reached);
    }

    if (reached && !timer.notified) {
      await game.settings.set("carl-rpg", "gameTimer", { ...timer, notified: true });
      await createCardMessage({
        title: game.i18n.localize("CARLRPG.Toolbox.TwoHourReachedTitle"),
        body: `<p>${game.i18n.localize("CARLRPG.Toolbox.TwoHourReachedBody")}</p>`,
        whisper: ChatMessage.getWhisperRecipients("GM"),
      });
    }
  }

  static async #onToggleTimer(event, target) {
    if (!game.user.isGM) return;
    const timer = game.settings.get("carl-rpg", "gameTimer");
    if (timer.running) {
      await game.settings.set("carl-rpg", "gameTimer", {
        running: false,
        startedAt: null,
        notified: false,
      });
    } else {
      await game.settings.set("carl-rpg", "gameTimer", {
        running: true,
        startedAt: Date.now(),
        notified: false,
      });
    }
    this.render();
  }

  /**
   * The 2-hour rule (Crawler Advancement, p.169): "At the end of every 2
   * hours of play, each party member gains 1 Level", and every marked Skill
   * at Rank 4 or lower rolls its Advancement Check. It also ends the session
   * for Skills tried untrained (p.58): each crawler gains Rank 1 in one
   * (chat/untrained-gain-card.mjs). One click does all of it for the picked
   * characters (Rank 5+ waits for End Floor), then resets the wall-clock
   * timer.
   */
  static async #onResolveTwoHourTick(event, target) {
    if (!game.user.isGM) return;
    const actors = await CarlToolbox.#promptActorPicker({
      titleKey: "CARLRPG.Toolbox.ResolveTwoHourTitle",
      promptKey: "CARLRPG.Toolbox.ResolveTwoHourPickerPrompt",
    });
    if (!actors) return;

    const digest = [];
    for (const actor of actors) {
      const { gained, offered } = await resolveTriedSkills(actor);
      if (gained) {
        digest.push(
          game.i18n.format("CARLRPG.UntrainedGain.Gained", {
            name: esc(actor.name),
            skill: esc(gained.name),
          }),
        );
      } else if (offered.length) {
        digest.push(
          game.i18n.format("CARLRPG.UntrainedGain.Offered", {
            name: esc(actor.name),
            count: offered.length,
          }),
        );
      }
      const results = await actor.rollMarkedAdvancementChecks({
        rankFilter: "lte4",
        floorBonus: false,
      });
      digest.push(...CarlToolbox.#advancementLines(actor, results));
      const level = await gainLevels(actor, 1);
      digest.push(
        game.i18n.format("CARLRPG.Toolbox.LevelGained", { name: esc(actor.name), level }),
      );
    }

    await createCardMessage({
      title: game.i18n.localize("CARLRPG.Toolbox.TwoHourResultsTitle"),
      body: digest.length
        ? `<ul>${digest.map((d) => `<li>${d}</li>`).join("")}</ul>`
        : `<p>${game.i18n.localize("CARLRPG.Toolbox.NoCharactersPicked")}</p>`,
    });

    await game.settings.set("carl-rpg", "gameTimer", {
      running: false,
      startedAt: null,
      notified: false,
    });
    this.render();
  }

  /**
   * End Floor (p.169, p.63, p.280): for the picked characters,
   *  1. every marked Skill at Rank 5+ rolls its Advancement Check ("roll a
   *     Skill Advancement Check at the end of each floor"), with any
   *     Race/Class "at the end of each floor, add 1" bonus;
   *  2. all remaining marks are erased ("After resolving these rolls, erase
   *     all marks and start fresh");
   *  3. the automatic Popularity change from Charisma vs. the Floor;
   * then the Floor advances, and one card lists the results plus the
   * end-of-floor items that stay the GM's call. No Level is gained for
   * finishing a floor - Levels come from play time, Bosses and kills.
   */
  static async #onEndFloor(event, target) {
    if (!game.user.isGM) return;
    const floor = currentFloor();
    // The next floor's collapse timer: the book's length (p.63), the GM's
    // to change; blank, no timer.
    const nextDays = collapseDays(floor + 1) ?? "";
    const picked = await CarlToolbox.#pickActors({
      titleKey: "CARLRPG.Toolbox.EndFloorTitle",
      promptKey: "CARLRPG.Toolbox.EndFloorPickerPrompt",
      confirmLabelKey: "CARLRPG.Toolbox.EndFloorConfirm",
      after: `<div class="form-group carl-end-floor-clock">
          <label>${esc(game.i18n.format("CARLRPG.FloorClock.NextFloorDays", { floor: floor + 1 }))}</label>
          <input type="number" name="collapseDays" value="${nextDays}" min="0" step="1"
            placeholder="${esc(game.i18n.localize("CARLRPG.FloorClock.NoTimer"))}" />
        </div>`,
      read: (form) => ({
        days: Math.max(0, Number(form.querySelector('input[name="collapseDays"]')?.value) || 0),
      }),
    });
    if (!picked) return;
    const actors = picked.actors;

    const digest = [];
    for (const actor of actors) {
      const results = await actor.rollMarkedAdvancementChecks({ rankFilter: "gte5" });
      digest.push(...CarlToolbox.#advancementLines(actor, results));

      const stillMarked = actor.items.filter((i) => i.system?.marked);
      if (stillMarked.length) {
        await actor.updateEmbeddedDocuments(
          "Item",
          stillMarked.map((i) => ({ _id: i.id, "system.marked": false })),
        );
      }

      // Popularity can't drop below 0 (system.details.popularity has min 0),
      // so a crawler already at 0 has nothing to lose - and no line.
      const delta = endOfFloorPopularityDelta(actor.system.stats?.cha?.effective, floor);
      const popularity = actor.system.details?.popularity ?? 0;
      if (delta && popularity + delta >= 0) {
        await actor.update({ "system.details.popularity": popularity + delta });
        digest.push(
          game.i18n.format(
            delta > 0
              ? "CARLRPG.Toolbox.EndFloorPopularityUp"
              : "CARLRPG.Toolbox.EndFloorPopularityDown",
            {
              name: esc(actor.name),
              limit: delta > 0 ? 5 * floor : 2 * floor,
            },
          ),
        );
      }
    }

    const next = floor + 1;
    await game.settings.set("carl-rpg", "currentFloor", next);
    const days = picked.data.days;
    if (days > 0) await setCollapseTimer(days * DAY_HOURS);
    else await clearCollapseTimer();
    this.render();

    const reminders = [
      game.i18n.localize("CARLRPG.Toolbox.EndFloorReminder.Cooldowns"),
      game.i18n.localize("CARLRPG.Toolbox.EndFloorReminder.Popularity"),
      game.i18n.localize("CARLRPG.Toolbox.EndFloorReminder.Boxes"),
      game.i18n.localize("CARLRPG.Toolbox.EndFloorReminder.RaceClass"),
      days
        ? game.i18n.format("CARLRPG.Toolbox.EndFloorReminder.Collapse", { floor: next, days })
        : game.i18n.format("CARLRPG.Toolbox.EndFloorReminder.CollapseCustom", { floor: next }),
    ];
    await createCardMessage({
      title: game.i18n.format("CARLRPG.Toolbox.EndFloorCardTitle", { floor }),
      subtitle: game.i18n.format("CARLRPG.Toolbox.EndFloorCardSubtitle", { floor: next }),
      body: `${digest.length ? `<ul>${digest.map((d) => `<li>${d}</li>`).join("")}</ul>` : `<p>${game.i18n.localize("CARLRPG.Toolbox.NoMarkedSkills")}</p>`}
        <div class="carl-gm-digest carl-gm-only">
          <div class="carl-gm-digest-title">${game.i18n.localize("CARLRPG.Toolbox.EndFloorReminderTitle")}</div>
          <ul>${reminders.map((r) => `<li>${r}</li>`).join("")}</ul>
        </div>`,
    });
  }

  /**
   * Boss Killed (p.170): "When a party kills a Boss, each member gains Levels
   * based on the tier of the Boss" - Neighborhood 1 up to Floor Boss 6. And
   * a Boss Box of the Boss's tier each (p.22: Neighborhood Bronze up to
   * Floor Boss Celestial), unless the GM unticks it. Each crawler picked
   * gets a Boss star by their name (p.17, Table 1; 0.8.10).
   */
  static async #onBossKilled(event, target) {
    if (!game.user.isGM) return;
    const options = Object.entries(BOSS_TIERS)
      .map(
        ([key, tier]) =>
          `<option value="${key}">${game.i18n.format("CARLRPG.Toolbox.BossTierOption", {
            tier: game.i18n.localize(tier.label),
            levels: tier.levels,
          })}</option>`,
      )
      .join("");
    const choice = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.Toolbox.BossKilledTitle"),
      content: `<div class="carl-dialog-body"><div class="form-group">
        <label>${game.i18n.localize("CARLRPG.Toolbox.BossTierLabel")}</label>
        <select name="tier">${options}</select>
      </div><div class="form-group">
        <label>${game.i18n.localize("CARLRPG.Toolbox.GiveBossBox")}</label>
        <input type="checkbox" name="bossBox" checked />
      </div></div>`,
      buttons: [rollButton({ label: "CARLRPG.Toolbox.GrindNext" }), cancelButton()],
    });
    const tier = BOSS_TIERS[choice?.tier];
    if (!tier) return;

    const actors = await CarlToolbox.#promptActorPicker({
      titleKey: "CARLRPG.Toolbox.BossKilledTitle",
      promptKey: "CARLRPG.Toolbox.BossKilledPickerPrompt",
    });
    if (!actors?.length) return;

    const lines = [];
    for (const actor of actors) {
      const level = await gainLevels(actor, tier.levels);
      lines.push(
        game.i18n.format("CARLRPG.Toolbox.LevelsGained", {
          name: esc(actor.name),
          levels: tier.levels,
          level,
        }),
      );
      if (await addBossStar(actor))
        lines.push(game.i18n.format("CARLRPG.Toolbox.BossStar", { name: esc(actor.name) }));
      const box = choice.bossBox
        ? await giveBox(actor, { tierKey: tier.box, source: { kind: "boss" } })
        : null;
      if (box) {
        lines.push(
          game.i18n.format("CARLRPG.Box.Received", { name: esc(actor.name), box: esc(box.name) }),
        );
      }
    }
    await createCardMessage({
      title: game.i18n.localize("CARLRPG.Toolbox.BossKilledTitle"),
      subtitle: game.i18n.localize(tier.label),
      body: `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`,
    });
  }

  /**
   * Crawler Killed (p.170): the killer gains 1d6 Levels, plus the Level
   * difference if they were lower than the victim (at most 15), minus it if
   * equal or higher (at least 1) - helpers/crawler-kills.mjs - and a skull,
   * golden if the victim was on the leaderboard (p.17). And, if the GM
   * ticks it, a Savage Box (p.88): Silver, or Gold if the victim was in the
   * top ten - the GM's call. Any Character can be either side; a victim
   * with no actor in the world is entered by Level (ruled 2026-11-27).
   */
  static async #onCrawlerKilled(event, target) {
    if (!game.user.isGM) return;
    const i18n = game.i18n;
    const characters = game.actors
      .filter((a) => a.type === "character")
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!characters.length) {
      ui.notifications.warn(i18n.localize("CARLRPG.Toolbox.NoCharacters"));
      return;
    }
    // The killer starts on the first and the victim on the second, so the
    // dialog never opens on the same crawler twice.
    const options = (selected) =>
      characters
        .map(
          (a, i) =>
            `<option value="${a.id}" ${i === selected ? "selected" : ""}>${esc(
              i18n.format("CARLRPG.Toolbox.CrawlerKill.ActorOption", {
                name: a.name,
                level: a.system.attributes?.level?.value ?? 1,
              }),
            )}</option>`,
        )
        .join("");
    const tiers = SAVAGE_BOX_TIERS.map(
      (key) =>
        `<option value="${key}">${esc(i18n.localize(CONFIG.CARLRPG.lootBoxTiers[key]?.label ?? key))}</option>`,
    ).join("");
    const choice = await showCarlDialog({
      title: i18n.localize("CARLRPG.Toolbox.CrawlerKill.Title"),
      classes: ["carl-crawler-kill"],
      content: `<div class="carl-dialog-body">
        <p class="carl-dialog-hint">${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Rule"))}</p>
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Killer"))}</label>
          <select name="killer">${options(0)}</select>
        </div>
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Victim"))}</label>
          <select name="victim">${options(1)}<option value="${OTHER_VICTIM}" ${characters.length < 2 ? "selected" : ""}>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.OtherVictim"))}</option></select>
        </div>
        <div class="form-group" data-other-victim hidden>
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.VictimName"))}</label>
          <input type="text" name="victimName" placeholder="${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.VictimNamePlaceholder"))}" />
        </div>
        <div class="form-group" data-other-victim hidden>
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.VictimLevel"))}</label>
          <input type="number" name="victimLevel" value="1" min="1" max="250" step="1" />
        </div>
        <p class="carl-dialog-hint" data-same-crawler hidden>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.SameCrawler"))}</p>
        <div class="form-group" data-tooltip="${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.LeaderboardHint"))}">
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Leaderboard"))}</label>
          <input type="checkbox" name="leaderboard" />
        </div>
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.GiveSavageBox"))}</label>
          <input type="checkbox" name="savageBox" />
        </div>
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.SavageTier"))}</label>
          <select name="savageTier" disabled>${tiers}</select>
        </div>
        <p class="carl-dialog-hint">${esc(i18n.localize("CARLRPG.Toolbox.CrawlerKill.SavageHint"))}</p>
      </div>`,
      buttons: [rollButton({ label: "CARLRPG.Toolbox.CrawlerKill.Confirm" }), cancelButton()],
      onRender: (event, dialog) => {
        const root = dialog.element;
        const killer = root.querySelector('select[name="killer"]');
        const victim = root.querySelector('select[name="victim"]');
        const same = root.querySelector("[data-same-crawler]");
        const confirm = root.querySelector('button[data-action="roll"]');
        // Killer and victim can't be the same crawler; "someone else" asks
        // for their name and Level.
        const others = root.querySelectorAll("[data-other-victim]");
        const check = () => {
          const clash = killer.value === victim.value;
          same.hidden = !clash;
          if (confirm) confirm.disabled = clash;
          for (const row of others) row.hidden = victim.value !== OTHER_VICTIM;
        };
        killer.addEventListener("change", check);
        victim.addEventListener("change", check);
        const box = root.querySelector('input[name="savageBox"]');
        const tier = root.querySelector('select[name="savageTier"]');
        box.addEventListener("change", () => (tier.disabled = !box.checked));
        // A leaderboard victim's Savage Box is Gold (p.88): the tier follows,
        // and can still be changed.
        const leaderboard = root.querySelector('input[name="leaderboard"]');
        leaderboard.addEventListener("change", () => {
          tier.value = leaderboard.checked ? "gold" : "silver";
        });
        check();
      },
    });
    if (!choice) return;
    const killer = game.actors.get(choice.killer ?? "");
    const victim =
      choice.victim === OTHER_VICTIM
        ? {
            name: choice.victimName ?? "",
            level: Math.max(1, Math.floor(Number(choice.victimLevel) || 1)),
          }
        : game.actors.get(choice.victim ?? "");
    if (!killer || !victim) return;
    if (victim instanceof Actor && killer.id === victim.id) {
      ui.notifications.warn(i18n.localize("CARLRPG.Toolbox.CrawlerKill.SameCrawler"));
      return;
    }
    await awardCrawlerKill(killer, victim, {
      savageBox: choice.savageBox ? (choice.savageTier ?? "silver") : null,
      leaderboard: !!choice.leaderboard,
    });
  }

  /**
   * Open Loot Boxes: the party opens its unopened boxes together, one
   * crawler at a time (helpers/opening-session.mjs). The GM picks who takes
   * part and in what order - crawlers with boxes whose player is online are
   * ticked, in the players list's order. With a session already on, this
   * shows its window.
   */
  static async #onOpenBoxes() {
    if (!game.user.isGM) return;
    if (sessionState().active) {
      OpeningSessionApp.sync();
      return;
    }
    const players = game.users.contents.filter((u) => !u.isGM);
    const seat = (actor) => {
      const i = players.findIndex(
        (u) => u.active && actor.testUserPermission(u, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER),
      );
      return i < 0 ? Infinity : i;
    };
    const crawlers = game.actors
      .filter((a) => a.type === "character" && boxesOf(a).length)
      .sort((a, b) => seat(a) - seat(b) || a.name.localeCompare(b.name));
    if (!crawlers.length) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Opening.NoBoxes"));
      return;
    }
    const rows = crawlers
      .map(
        (a) => `<li class="carl-opening-order-row" data-actor-id="${a.id}">
          <input type="checkbox" ${seat(a) < Infinity ? "checked" : ""} />
          <span class="carl-opening-order-name">${esc(a.name)}</span>
          <span class="carl-hint">${esc(game.i18n.format("CARLRPG.Opening.BoxCount", { count: boxesOf(a).length }))}</span>
          <a class="item-control" data-move="-1" data-tooltip-text="${esc(game.i18n.localize("CARLRPG.Opening.MoveUp"))}"><i class="fas fa-arrow-up"></i></a>
          <a class="item-control" data-move="1" data-tooltip-text="${esc(game.i18n.localize("CARLRPG.Opening.MoveDown"))}"><i class="fas fa-arrow-down"></i></a>
        </li>`,
      )
      .join("");
    const result = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.Opening.Title"),
      content: `<div class="carl-dialog-body"><p>${esc(game.i18n.localize("CARLRPG.Opening.StartPrompt"))}</p><ol class="carl-opening-order">${rows}</ol></div>`,
      buttons: [
        {
          action: "start",
          icon: "fas fa-box-open",
          label: "CARLRPG.Opening.Start",
          default: true,
          // In the list's order, as the GM left it.
          callback: (event, button) =>
            [...(button.form ?? button.closest("form")).querySelectorAll("[data-actor-id]")]
              .filter((li) => li.querySelector("input").checked)
              .map((li) => li.dataset.actorId),
        },
        cancelButton(),
      ],
      onRender: (event, dialog) => {
        for (const control of dialog.element.querySelectorAll("[data-move]")) {
          control.addEventListener("click", () => {
            const row = control.closest("li");
            if (control.dataset.move === "-1") row.previousElementSibling?.before(row);
            else row.nextElementSibling?.after(row);
          });
        }
      },
    });
    if (Array.isArray(result) && result.length) await startSession(result);
  }

  /** Achievements: the grid to award them from (apps/achievement-grid.mjs). */
  static #onAchievements() {
    AchievementGrid.open();
  }

  /**
   * Give Box: an unopened loot box (data/box.mjs) of a tier, with a title
   * ("Bronze Crafter's Box"; default "Bronze Box"), to each picked crawler.
   * Its contents are rolled when it's opened, unless the GM prepares them
   * on its sheet.
   */
  static async #onGiveBox(event, target) {
    if (!game.user.isGM) return;
    const tiers = optionsHtml(labelChoices(CONFIG.CARLRPG.lootBoxTiers));
    const choice = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.Box.GiveTitle"),
      content: `<div class="carl-dialog-body"><div class="form-group">
        <label>${game.i18n.localize("CARLRPG.Toolbox.LootTierLabel")}</label>
        <select name="tier">${tiers}</select>
      </div><div class="form-group">
        <label>${game.i18n.localize("CARLRPG.Box.Title")}</label>
        <input type="text" name="name" placeholder="${esc(game.i18n.localize("CARLRPG.Box.TitlePlaceholder"))}" />
      </div></div>`,
      buttons: [rollButton({ label: "CARLRPG.Toolbox.GrindNext" }), cancelButton()],
    });
    if (!choice?.tier) return;
    const actors = await CarlToolbox.#promptActorPicker({
      titleKey: "CARLRPG.Box.GiveTitle",
      promptKey: "CARLRPG.Box.GivePrompt",
    });
    if (!actors?.length) return;
    const lines = [];
    for (const actor of actors) {
      const box = await giveBox(actor, {
        tierKey: choice.tier,
        name: String(choice.name ?? "").trim(),
        source: { kind: "gift" },
      });
      if (box) {
        lines.push(
          game.i18n.format("CARLRPG.Box.Received", { name: esc(actor.name), box: esc(box.name) }),
        );
      }
    }
    if (lines.length) {
      await createCardMessage({
        title: game.i18n.localize("CARLRPG.Box.GiveTitle"),
        body: `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`,
      });
    }
  }

  /** "{name} - {skill}: Rank N / no change" lines for a card. */
  static #advancementLines(actor, results) {
    return results.map(
      (r) =>
        `${esc(actor.name)} - ${esc(r.item.name)}: ${
          r.success ? `Rank ${r.newRank}` : game.i18n.localize("CARLRPG.Toolbox.NoChange")
        }`,
    );
  }

  /**
   * Collapse Timer: set the time left before this floor collapses (in
   * 30-hour days and hours), or stop it. Opens on the time left now, or
   * the floor's default length (p.63).
   */
  static async #onCollapseTimer() {
    if (!game.user.isGM) return;
    const left = hoursLeft();
    const hours = left !== null ? Math.max(0, left) : (defaultCollapseHours() ?? 0);
    const days = Math.floor(hours / DAY_HOURS);
    const rest = Math.floor(hours - days * DAY_HOURS);
    const result = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.FloorClock.DialogTitle"),
      content: `<div class="carl-dialog-body">
        <p class="carl-dialog-hint">${esc(game.i18n.format("CARLRPG.FloorClock.DialogHint", { floor: currentFloor() }))}</p>
        <div class="form-group">
          <label>${esc(game.i18n.localize("CARLRPG.FloorClock.Days"))}</label>
          <input type="number" name="days" value="${days}" min="0" step="1" />
        </div>
        <div class="form-group">
          <label>${esc(game.i18n.localize("CARLRPG.FloorClock.Hours"))}</label>
          <input type="number" name="hours" value="${rest}" min="0" step="1" />
        </div></div>`,
      buttons: [
        rollButton({ label: "CARLRPG.FloorClock.Set" }),
        {
          action: "clear",
          icon: "fas fa-ban",
          label: "CARLRPG.FloorClock.Clear",
          callback: () => ({ clear: true }),
        },
        cancelButton(),
      ],
    });
    if (!result) return;
    if (result.clear) await clearCollapseTimer();
    else {
      const total =
        Math.max(0, Number(result.days) || 0) * DAY_HOURS + Math.max(0, Number(result.hours) || 0);
      await setTimeLeft(total);
    }
    this.render();
  }

  /**
   * Floor +: a floor whose timer was started (a misclick put right) picks
   * it up where it is; a new one asks for its timer (ruled 2026-11-19).
   */
  static async #onFloorIncrement(event, target) {
    if (!game.user.isGM) return;
    const next = currentFloor() + 1;
    await game.settings.set("carl-rpg", "currentFloor", next);
    this.render();
    if (!hasFloorClock(next)) await CarlToolbox.#onCollapseTimer.call(this);
  }

  /** The sun/moon toggle: day or night (helpers/day-night.mjs). */
  static async #onToggleTimeOfDay(event, target) {
    if (!game.user.isGM) return;
    await setTimeOfDay(isNight() ? "day" : "night");
    this.render();
  }

  /** Floor -: back to that floor, and its own timer if it had one. */
  static async #onFloorDecrement(event, target) {
    if (!game.user.isGM) return;
    const floor = currentFloor();
    await game.settings.set("carl-rpg", "currentFloor", Math.max(0, floor - 1));
    this.render();
  }

  /**
   * Hourly mending (p.95): "For every full hour spent outside of combat or
   * other stressful situations, they ... recover 1 HB slot and 5 Mana."
   * Asks for the hours, then who mended; advances the world clock.
   */
  static async #onMend(event, target) {
    if (!game.user.isGM) return;
    const input = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.Toolbox.MendTitle"),
      content: `<div class="carl-dialog-body"><div class="form-group">
        <label>${game.i18n.localize("CARLRPG.Toolbox.MendHours")}</label>
        <input type="number" name="hours" value="1" min="1" />
      </div><p class="hint">${game.i18n.localize("CARLRPG.Toolbox.MendHint")}</p>
      ${advanceTimeField(game.i18n.localize("CARLRPG.Toolbox.TheHours"))}</div>`,
      buttons: [rollButton({ label: "CARLRPG.Toolbox.GrindNext" }), cancelButton()],
    });
    const hours = Math.floor(Number(input?.hours) || 0);
    if (hours < 1) return;
    const advance = input?.advanceTime !== false;

    const actors = await CarlToolbox.#promptActorPicker({
      titleKey: "CARLRPG.Toolbox.MendTitle",
      promptKey: "CARLRPG.Toolbox.MendPickerPrompt",
      includePets: true,
    });
    if (!actors) return;

    // Per crawler, in its queue (shared with the expiry sweep, so neither
    // write overwrites the other): first end every timed effect that runs
    // out before the mending does - so a temporary +HB Buff can't leave
    // them healed past their real maximum - then recover. The clock moves
    // last.
    // Unticked, the time is counted elsewhere: nothing runs out here.
    const endsAt = game.time.worldTime + (advance ? hours * 3600 : 0);
    for (const actor of actors) {
      await queueForActor(actor.uuid, async () => {
        await dropExpiredConditions(actor, endsAt);
        await actor.update(mendingUpdates(actor, hours));
      });
    }
    if (advance) await advanceWorldTime(hours * 3600);

    await createCardMessage({
      title: game.i18n.localize("CARLRPG.Toolbox.MendTitle"),
      subtitle: game.i18n.format("CARLRPG.Toolbox.MendSubtitle", {
        hours,
        hb: hours,
        mana: 5 * hours,
      }),
      body:
        (actors.length
          ? `<ul>${actors.map((a) => `<li>${esc(a.name)}</li>`).join("")}</ul>`
          : `<p>${game.i18n.localize("CARLRPG.Toolbox.NoCharactersPicked")}</p>`) +
        clockLine(advance, hours),
    });
  }

  /**
   * One Rest dialog (docs/release-0.7.0.md §6): the length (Short, Long,
   * Full Day) with the book's own words for the one picked (Resting, p.94),
   * who rests (the picker, Pets included - not every party member rests at
   * once), and Advance time, ticked. Applies the recovery (helpers/rest.mjs)
   * to the picked actors, then moves Foundry's world clock if ticked.
   */
  static async #onRest(event, target) {
    if (!game.user.isGM) return;
    const i18n = game.i18n;
    const options = Object.entries(REST_CONFIG)
      .map(
        ([kind, rest], i) => `<label class="carl-rest-option">
        <input type="radio" name="carl-rest-kind" value="${kind}" data-hours="${rest.hours}" ${i === 0 ? "checked" : ""} />
        ${esc(i18n.localize(`CARLRPG.Toolbox.Rest.Kind.${kind}`))}
      </label>`,
      )
      .join("");
    const rules = Object.keys(REST_CONFIG)
      .map(
        (
          kind,
          i,
        ) => `<blockquote class="carl-rest-rule" data-rest-rule="${kind}" ${i === 0 ? "" : "hidden"}>
        <p>${esc(i18n.localize(`CARLRPG.Toolbox.Rest.Rule.${kind}`))}</p>
        <cite>${esc(i18n.localize("CARLRPG.Toolbox.Rest.Source"))}</cite>
      </blockquote>`,
      )
      .join("");
    const before = `<fieldset class="carl-rest-length">
        <legend>${esc(i18n.localize("CARLRPG.Toolbox.Rest.Length"))}</legend>
        <div class="carl-rest-options">${options}</div>
        ${rules}
      </fieldset>`;

    const picked = await CarlToolbox.#pickActors({
      titleKey: "CARLRPG.Toolbox.Rest.Title",
      promptKey: "CARLRPG.Toolbox.Rest.PickerPrompt",
      confirmLabelKey: "CARLRPG.Toolbox.Rest.Confirm",
      includePets: true,
      before,
      after: advanceTimeField(
        i18n.format("CARLRPG.Toolbox.HoursCount", { n: REST_CONFIG.short.hours }),
      ),
      read: (form) => ({
        kind: form.querySelector('input[name="carl-rest-kind"]:checked')?.value ?? "short",
        advance: !!form.querySelector("[data-advance-time]")?.checked,
      }),
      // The picked length's words, and the hours in the Advance time hint.
      onRender: (root) => {
        const hint = root.querySelector("[data-advance-time-hint]");
        for (const radio of root.querySelectorAll('input[name="carl-rest-kind"]')) {
          radio.addEventListener("change", () => {
            for (const rule of root.querySelectorAll("[data-rest-rule]"))
              rule.hidden = rule.dataset.restRule !== radio.value;
            if (hint) {
              hint.textContent = i18n.format("CARLRPG.Toolbox.AdvanceTimeHint", {
                hours: i18n.format("CARLRPG.Toolbox.HoursCount", { n: radio.dataset.hours }),
              });
            }
          });
        }
      },
    });
    if (!picked) return; // Cancelled: no time advance, no updates.
    const { actors: selectedActors, data } = picked;
    const kind = REST_CONFIG[data.kind] ? data.kind : "short";
    const config = REST_CONFIG[kind];
    const seconds = config.hours * 3600;

    // Expired effects, then recovery, then the clock - see #onMend.
    const endsAt = game.time.worldTime + (data.advance ? seconds : 0);
    for (const actor of selectedActors) {
      await queueForActor(actor.uuid, async () => {
        await dropExpiredConditions(actor, endsAt);
        const sys = actor.system;

        const updates = kind === "short" ? shortRestUpdates(actor) : fullRestoreUpdates(actor);

        // Injuries and Fatigued end by rest length (rest.mjs's conditionsAfterRest).
        const before = sys.toObject().conditions ?? [];
        await changeConditions(actor, conditionOps(before, conditionsAfterRest(before, kind)), {
          updates,
          inQueue: true,
        });
      });
    }
    if (data.advance) await advanceWorldTime(seconds);

    await createCardMessage({
      title: game.i18n.localize(config.titleKey),
      body:
        (selectedActors.length
          ? `<p>${game.i18n.format("CARLRPG.Toolbox.RestApplied", { count: selectedActors.length })}</p>
           <ul>${selectedActors.map((a) => `<li>${esc(a.name)}</li>`).join("")}</ul>`
          : `<p>${game.i18n.localize("CARLRPG.Toolbox.RestAppliedNone")}</p>`) +
        clockLine(data.advance, config.hours),
    });
  }

  /**
   * The shared "who does this apply to" picker (module/apps/actor-picker.mjs:
   * Logged in, ticked; Not logged in, collapsed; Pets where the action takes
   * them; Select All on its own row).
   * @param {object} options
   * @param {string} options.titleKey  i18n key for the dialog title.
   * @param {string} options.promptKey  i18n key for the intro line.
   * @param {string} [options.confirmLabelKey]  i18n key for the confirm button.
   * @param {boolean} [options.includePets]  List Pets too (Rest, Mend).
   * @returns {Promise<Actor[]|null>} Selected actors, or null if cancelled/none exist.
   */
  static async #promptActorPicker(options) {
    return (await CarlToolbox.#pickActors(options))?.actors ?? null;
  }

  /**
   * The picker with extra controls in the same dialog (the Rest dialog):
   * `before` / `after` HTML around it, `read(form)` for their values,
   * `onRender(root)` to wire them.
   * @param {object} options  As #promptActorPicker, plus before, after, read, onRender.
   * @returns {Promise<{actors: Actor[], data: object}|null>}
   */
  static async #pickActors({
    titleKey,
    promptKey,
    confirmLabelKey = "CARLRPG.Toolbox.ActorPicker.Confirm",
    includePets = false,
    before = "",
    after = "",
    read = () => ({}),
    onRender = null,
  }) {
    const groups = pickerGroups({ includePets });
    const actors = [...groups.active, ...groups.other, ...groups.pets];
    if (!actors.length) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Toolbox.NoCharacters"));
      return null;
    }
    const result = await showCarlDialog({
      title: game.i18n.localize(titleKey),
      classes: ["carl-pick-actors"],
      content: actorPickerContent(groups, game.i18n.localize(promptKey), { before, after }),
      // A dedicated button rather than the shared rollButton(): reads each
      // checkbox's .checked straight off the live DOM - FormDataExtended's
      // dotted-name expansion was found to lose every checked actor.
      buttons: [
        {
          action: "roll",
          icon: "fa-solid fa-dice-d20",
          label: confirmLabelKey,
          default: true,
          callback: (event, button) => {
            const form = button.form ?? button.closest("form");
            return {
              selectedIds: [...form.querySelectorAll("input[data-actor-id]")]
                .filter((el) => el.checked)
                .map((el) => el.dataset.actorId),
              data: read(form),
            };
          },
        },
        cancelButton(),
      ],
      onRender: (event, dialog) => {
        wireActorPicker(dialog.element);
        onRender?.(dialog.element);
      },
    });
    if (!result) return null;

    const selectedIds = new Set(result.selectedIds ?? []);
    return { actors: actors.filter((a) => selectedIds.has(a.id)), data: result.data ?? {} };
  }

  /**
   * Grinding (p.170): the GM picks who's grinding and for how long, then a
   * Skill for each that can take the hours (module/helpers/grinding.mjs's
   * isGrindTarget) and, for a grind of 5 hours or more, whether they use a
   * Neighborhood Map (+1 hour) or a Borough Field Guide (+2) - p.170. The
   * rest is helpers/grind-session.mjs's runGrind: an Endurance Check for
   * each hour past 5 (a Fail doesn't count, and adds Fatigued), the summary
   * card, then the hours that count go into the Skill (its Advancement
   * Check at the threshold, surplus to the chat card - module/chat/
   * grind-surplus-card.mjs) and toward the next Level - even for one with
   * no Skill to grind - with 1d2 Levels for the lowest Level, if no one
   * ties them (p.171; ruled 2026-11-27).
   */
  static async #onGrind(event, target) {
    if (!game.user.isGM) return;
    const i18n = game.i18n;
    const picked = await CarlToolbox.#pickActors({
      titleKey: "CARLRPG.Toolbox.GrindTitle",
      promptKey: "CARLRPG.Toolbox.GrindPickerPrompt",
      confirmLabelKey: "CARLRPG.Toolbox.GrindNext",
      after: `<div class="form-group"><label>${esc(i18n.localize("CARLRPG.Toolbox.GrindHours"))}</label>
          <input type="number" name="hours" value="1" min="1" /></div>
        ${advanceTimeField(i18n.localize("CARLRPG.Toolbox.TheHours"))}`,
      read: (form) => ({
        hours: Math.floor(Number(form.querySelector('input[name="hours"]')?.value) || 0),
        advance: !!form.querySelector("[data-advance-time]")?.checked,
      }),
    });
    if (!picked) return;
    const hours = picked.data.hours;
    if (!picked.actors.length || hours <= 0) return;

    // Everyone picked grinds toward a Level; those with a Skill that can take
    // the hours put them in it too. One with none still gains Levels
    // (ruled 2026-11-27), and is told why no Skill was asked for.
    const grinders = picked.actors.map((actor) => ({
      actor,
      targets: actor.items.filter((i) => isGrindTarget(actor, i)),
    }));
    for (const { actor, targets } of grinders) {
      if (!targets.length)
        ui.notifications.info(
          i18n.format("CARLRPG.Grind.NoTargetsLevelOnly", { name: actor.name }),
        );
    }

    // The second dialog: a Skill for those with one and, at 5 hours or more,
    // a map for everyone - so it's needed even if no one has a Skill.
    const withMaps = hours >= GRIND_SAFE_HOURS;
    const shown = withMaps ? grinders : grinders.filter((g) => g.targets.length);
    let choices = {};
    if (shown.length) {
      const mapOptions = Object.keys(GRIND_MAP_BONUS)
        .map(
          (key) =>
            `<option value="${key}">${esc(i18n.localize(`CARLRPG.Grind.MapOption.${key}`))}</option>`,
        )
        .join("");
      const rows = shown
        .map(({ actor, targets }) => {
          const skill = targets.length
            ? `<select name="skill-${esc(actor.id)}">${grindTargetOptions(targets)}</select>`
            : `<span class="carl-hint">${esc(i18n.localize("CARLRPG.Grind.LevelOnly"))}</span>`;
          const map = withMaps
            ? `<select name="map-${esc(actor.id)}" aria-label="${esc(i18n.localize("CARLRPG.Grind.MapLabel"))}">${mapOptions}</select>`
            : "";
          return `<div class="form-group">
          <label>${esc(actor.name)} <span class="carl-hint">${esc(i18n.format("CARLRPG.Toolbox.GrindLevel", { level: actor.system.attributes?.level?.value ?? 1 }))}</span></label>
          <div class="form-fields">${skill}${map}</div>
        </div>`;
        })
        .join("");
      const hints = [];
      if (withMaps) hints.push(i18n.localize("CARLRPG.Grind.MapHint"));
      if (grindEnduranceChecks(hours)) {
        hints.push(
          i18n.format("CARLRPG.Grind.EnduranceRule", {
            difficulty: unopposedDifficulty(currentFloor()),
          }),
        );
      }
      choices = await showCarlDialog({
        title: i18n.localize(
          withMaps ? "CARLRPG.Grind.SkillsAndMapsTitle" : "CARLRPG.Toolbox.GrindSkillsTitle",
        ),
        position: { width: withMaps ? 640 : 520 },
        content: `<div class="carl-dialog-body">${rows}${hints
          .map((h) => `<p class="carl-dialog-hint">${esc(h)}</p>`)
          .join("")}</div>`,
        buttons: [rollButton(), cancelButton()],
      });
      if (!choices) return;
    }

    const pick = (prefix) =>
      Object.fromEntries(
        picked.actors.map((a) => [a.id, String(choices[`${prefix}-${a.id}`] ?? "")]),
      );
    await runGrind({
      actors: picked.actors,
      hours,
      skills: pick("skill"),
      maps: pick("map"),
      extraBody: clockLine(picked.data.advance, hours),
    });
    // Grinding takes that long, for everyone at once (docs/release-0.7.0.md
    // §6) - the hours ground, not the map's bonus hours.
    if (picked.data.advance) await advanceWorldTime(hours * 3600);
  }

  /**
   * Party Skill Check (p.59): the Skill's name, the Difficulty (Unopposed,
   * 10 + Floor x 2, to start) and who rolls (the picker), then the card each
   * crawler's player rolls from (module/chat/party-check-card.mjs).
   */
  static async #onPartyCheck(event, target) {
    if (!game.user.isGM) return;
    const i18n = game.i18n;
    const floor = currentFloor();
    const names = await CarlToolbox.#skillNames();
    // Opposed (p.59; ruled 2026-11-20): against a target, a Stat or a number.
    const opposedChoice = buildOpposedChoice({
      statKey: "int",
      base: {
        value: unopposedDifficulty(floor),
        label: i18n.format("CARLRPG.Dialog.Preset.Unopposed", {
          value: unopposedDifficulty(floor),
        }),
      },
    });
    const before = `<div class="carl-party-check-setup">
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.PartyCheck.Skill"))}</label>
          <input type="text" name="carl-party-skill" list="carl-party-skill-names" />
          <datalist id="carl-party-skill-names">${names.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>
        </div>
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Dialog.Difficulty"))}</label>
          <input type="number" name="carl-party-difficulty" value="${unopposedDifficulty(floor)}" />
        </div>
        <p class="carl-dialog-hint carl-party-difficulty-basis">${esc(opposedChoice.label)}</p>
        ${opposedFieldsHtml(opposedChoice)}
        <p class="carl-dialog-hint">${esc(i18n.localize("CARLRPG.PartyCheck.Rule"))}</p>
      </div>`;
    const picked = await CarlToolbox.#pickActors({
      titleKey: "CARLRPG.PartyCheck.DialogTitle",
      promptKey: "CARLRPG.PartyCheck.PickerPrompt",
      confirmLabelKey: "CARLRPG.PartyCheck.Confirm",
      before,
      read: (form) => {
        const field = (name) => form.querySelector(`[name="${name}"]`);
        return {
          skill: field("carl-party-skill")?.value ?? "",
          difficulty: field("carl-party-difficulty")?.value ?? "",
          opposed: readOpposed(
            {
              opposed: !!field("opposed")?.checked,
              opposedBy: field("opposedBy")?.value,
              opposedStat: field("opposedStat")?.value,
              opposedNumber: field("opposedNumber")?.value,
            },
            opposedChoice,
          ),
        };
      },
      onRender: (root) => {
        const opposed = wireOpposed(root, {
          difficulty: root.querySelector('input[name="carl-party-difficulty"]'),
          basis: root.querySelector(".carl-party-difficulty-basis"),
          choice: opposedChoice,
        });
        // The Skill typed: its own opposed Stat, ticked at a target - as the
        // same Skill rolled from a sheet.
        root
          .querySelector('input[name="carl-party-skill"]')
          ?.addEventListener("change", async (e) => {
            const skill = await findSkillLikeItem(String(e.target.value ?? "").trim());
            const statKey = skill?.system?.opposedStat;
            if (statKey) opposed?.setStat(statKey, true);
          });
      },
    });
    if (!picked) return;
    const skill = String(picked.data.skill ?? "").trim();
    const difficulty = Number(picked.data.difficulty);
    if (!skill || !Number.isFinite(difficulty) || picked.data.difficulty === "") {
      ui.notifications.warn(i18n.localize("CARLRPG.PartyCheck.NeedSkill"));
      return;
    }
    if (!picked.actors.length) {
      ui.notifications.warn(i18n.localize("CARLRPG.Toolbox.NoCharactersPicked"));
      return;
    }
    await postPartyCheck({
      skill,
      difficulty,
      actors: picked.actors,
      opposed: picked.data.opposed,
    });
  }

  /**
   * New scene (ruling Q4): every "Once per scene" cooldown ends, for every
   * actor (module/helpers/cooldowns.mjs startNewScene).
   */
  static async #onNewScene(event, target) {
    if (!game.user.isGM) return;
    await startNewScene();
    ui.notifications.info(game.i18n.localize("CARLRPG.Toolbox.NewSceneDone"));
  }

  /** Skill names for the Party Skill Check's suggestions: the compendiums' and the crawlers' own. */
  static async #skillNames() {
    const names = new Set();
    for (const pack of game.packs) {
      if (pack.documentName !== "Item") continue;
      try {
        const index = await pack.getIndex({ fields: ["type"] });
        for (const entry of index) if (entry.type === "skill") names.add(entry.name);
      } catch (e) {
        // An unreadable pack just adds no names.
      }
    }
    for (const actor of game.actors.filter((a) => a.type === "character")) {
      for (const item of actor.items) if (item.type === "skill") names.add(item.name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }
}
