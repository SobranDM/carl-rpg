/**
 * Timed effects that end on the clock: a condition entry with `expiresAt`
 * (world time, in seconds - module/data/shared/condition-entry.mjs), such
 * as an Iron Skin Potion's 30 minutes. Combat rounds advance world time by
 * CONFIG.time.roundTime (10 seconds, "Each round lasts for 10 seconds",
 * p.62); outside combat it moves when the GM advances it (the GM Toolbox's
 * rests and Mend, or core's own time controls).
 *
 * The active GM sweeps every actor - world actors and the actors of tokens
 * on any scene - whenever world time changes. Each actor's sweep runs
 * through the per-actor queue (module/helpers/actor-queue.mjs) so it never
 * overwrites round-end processing's own write to the same conditions. The
 * same sweep switches off toggled Spells whose time is up (module/helpers/
 * spell-timers.mjs), and tells owners when a cooldown on the clock is over
 * (module/helpers/cooldowns.mjs takeReadyCooldowns).
 */
import { queueForActor } from "./actor-queue.mjs";
import { createCardMessage } from "../chat/chat-card.mjs";
import { expireSpellTimers, hasSpellTimers, spellEndedLines } from "./spell-timers.mjs";
import { takeReadyCooldowns, whisperReadyCooldowns } from "./cooldowns.mjs";
import { gmUserIds } from "./ownership.mjs";
import { esc } from "./html.mjs";
import { changeConditions } from "./conditions.mjs";
import { unlinkedTokenActors } from "./token-resolution.mjs";
import { formatList } from "./lists.mjs";

/**
 * Ids of the condition entries that have run out by `worldTime`.
 * @param {object[]} conditions
 * @param {number} worldTime
 * @returns {string[]}
 */
export function expiredConditionIds(conditions, worldTime) {
  return (conditions ?? [])
    .filter((c) => c.expiresAt !== null && c.expiresAt !== undefined && c.expiresAt <= worldTime)
    .map((c) => c.id);
}

/**
 * Seconds from now until an effect lasting `duration` `unit`s ends.
 * @param {number} duration
 * @param {"rounds"|"minutes"|"hours"} unit
 * @returns {number}
 */
export function durationSeconds(duration, unit) {
  const n = Math.max(0, Number(duration) || 0);
  if (unit === "rounds") return n * (CONFIG.time.roundTime || 10);
  if (unit === "hours") return n * 3600;
  return n * 60;
}

/**
 * Actors whose timed effects are checked: world actors, plus the unlinked
 * token actors of the viewed scene and of any scene with a running combat.
 * A token elsewhere isn't built just to be checked - its effect ends the
 * next time the clock moves while its scene is in play (expiry compares
 * against the time then, so nothing is lost).
 */
export function sweepableActors() {
  const actors = new Map();
  for (const actor of game.actors) actors.set(actor.uuid, actor);
  const scenes = new Set(
    [canvas?.scene, ...game.combats.filter((c) => c.started).map((c) => c.scene)].filter(Boolean),
  );
  for (const actor of unlinkedTokenActors(scenes)) actors.set(actor.uuid, actor);
  return [...actors.values()];
}

/**
 * Remove every entry that has run out by `worldTime`, without queueing -
 * for a caller already inside the actor's queue (a rest, module/apps/
 * gm-toolbox.mjs).
 * @param {Actor} actor
 * @param {number} worldTime
 * @returns {Promise<string[]>} Labels of what ended.
 */
export async function dropExpiredConditions(actor, worldTime) {
  const current = actor.system?.conditions ?? [];
  const ids = expiredConditionIds(current, worldTime);
  if (!ids.length) return [];
  const ended = current.filter((c) => ids.includes(c.id)).map((c) => c.label || c.source || c.key);
  await changeConditions(actor, [{ op: "remove", ids }], { inQueue: true });
  return ended;
}

/**
 * Remove every expired entry from one actor, through its queue.
 * @param {Actor} actor
 * @param {number} worldTime
 * @returns {Promise<string[]>} Labels of what ended.
 */
export function expireConditions(actor, worldTime) {
  return queueForActor(actor.uuid, () => dropExpiredConditions(actor, worldTime));
}

/** The sheet part that shows a timed entry's "ends in ..." (conditions.hbs). */
const TIMED_PART = "conditions";

/**
 * Redraw the Conditions tab of open actor sheets showing a timed entry, so
 * its "ends in ..." keeps up with the clock (every client). Only that part:
 * the clock moves every combat round, and a full render would throw away
 * whatever is being typed elsewhere on the sheet (an open notes editor).
 * Sheets without that part (core's, a module's) are left alone - core warns
 * about a part it doesn't have.
 */
export function refreshTimedSheets() {
  for (const app of foundry.applications.instances?.values?.() ?? []) {
    const doc = app.document;
    if (!app.rendered || !(doc instanceof Actor) || !app.parts?.[TIMED_PART]) continue;
    if (doc.system?.conditions?.some?.((c) => c.expiresAt !== null && c.expiresAt !== undefined)) {
      app.render({ parts: [TIMED_PART] });
    }
  }
}

/** Register the active GM's sweep, and every client's sheet refresh (call once, from init). */
export function registerExpirySweep() {
  Hooks.on("updateWorldTime", refreshTimedSheets);
  Hooks.on("updateWorldTime", async (worldTime) => {
    if (!game.users.activeGM?.isSelf) return;
    const lines = [];
    for (const actor of sweepableActors()) {
      if (
        actor.system?.conditions?.some?.((c) => c.expiresAt !== null && c.expiresAt !== undefined)
      ) {
        try {
          const ended = await expireConditions(actor, worldTime);
          if (ended.length) {
            lines.push(
              game.i18n.format("CARLRPG.Consumable.Expired", {
                name: esc(actor.name),
                effects: formatList(ended.map(esc)),
              }),
            );
          }
        } catch (err) {
          console.error(`CarlRPG | Expiring timed effects failed for ${actor.name}`, err);
        }
      }
      if (hasSpellTimers(actor)) {
        try {
          lines.push(...spellEndedLines(actor, await expireSpellTimers(actor, worldTime)));
        } catch (err) {
          console.error(`CarlRPG | Ending timed Spells failed for ${actor.name}`, err);
        }
      }
      try {
        // In the actor's queue: two quick clock moves tell it once.
        await queueForActor(actor.uuid, async () =>
          whisperReadyCooldowns(actor, await takeReadyCooldowns(actor, worldTime)),
        );
      } catch (err) {
        console.error(`CarlRPG | Telling ${actor.name}'s ready cooldowns failed`, err);
      }
    }
    if (lines.length) {
      await createCardMessage({
        title: game.i18n.localize("CARLRPG.Consumable.ExpiredTitle"),
        body: `<ul class="carl-round-end-list">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`,
        whisper: gmUserIds(),
      });
    }
  });
}
