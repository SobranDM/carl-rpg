/**
 * One Grind (p.170-171), once the GM has picked who, how long, each one's
 * Skill and any Neighborhood Map or Borough Field Guide - the GM Toolbox's
 * Grind button gathers those, and this does the rest, with no dialogs:
 *
 *  1. For each hour past 5, every grinder makes an Unopposed Endurance
 *     Check. A Fail means that hour doesn't count, and they gain Fatigued.
 *     Only this grind's hours count - nothing tracks the day (ruled
 *     2026-11-27).
 *  2. A map's bonus hours are added for a grind of 5 hours or more, toward
 *     the Skill and the Level alike (ruled 2026-11-27).
 *  3. One card sums it up, then the hours that count go into each one's
 *     Skill (with its Advancement Check, so a Fatigued just gained already
 *     penalises it) and toward their next Level.
 */
import CarlDice from "../dice/dice.mjs";
import { createCardMessage } from "../chat/chat-card.mjs";
import { grindAndOfferSurplus } from "../chat/grind-surplus-card.mjs";
import { addConditionToActor } from "./conditions.mjs";
import { currentFloor } from "./floor.mjs";
import { isHitDegree, unopposedDifficulty } from "./rules.mjs";
import { skillOrUntrainedCopy } from "./race-class-grants.mjs";
import {
  GRIND_MAP_BONUS,
  GRIND_SAFE_HOURS,
  addGrindLevelHours,
  grindEnduranceChecks,
  isGrindTarget,
  lowestGrinder,
  productiveGrindHours,
} from "./grinding.mjs";
import { esc } from "./html.mjs";

/** The Skill rolled for each hour past 5 (p.170). */
export const GRIND_ENDURANCE_SKILL = "Endurance";

/**
 * One Endurance Check, rolled with no dialog and no card of its own.
 * @returns {Promise<object|null>}  rollOpposedSkillCheck's result; null if refused.
 */
function rollEndurance(actor, skill, difficulty) {
  return CarlDice.rollOpposedSkillCheck(actor, skill, {
    difficulty,
    opponent: null,
    skipDialog: true,
    post: false,
    // Marked like any Skill Check (p.169); an untrained stand-in is
    // gained instead, on the Tutorial Floors (CarlDice.learnByUse).
    markUse: true,
    // Called for by the grind, not an Action.
    isAction: false,
  });
}

/**
 * Roll a grinder's Endurance Checks, one hour at a time. Each goes through
 * the same Skill Check path a Party Skill Check takes, with no dialog: their
 * own Endurance Skill, or - with none - the untrained roll (Rank 0, its CON,
 * with Disadvantage), Debuff penalties applied. A Fail adds Fatigued before
 * the next hour's Check, so each stack weighs on the next.
 *
 * A Check the system refuses (a Debuff that blocks Skill Checks) counts as
 * an hour that didn't count, with no Fatigued, and the rest aren't rolled.
 * @param {Actor} actor
 * @param {number} checks  How many to roll.
 * @param {{difficulty: number}} options
 * @returns {Promise<{rolled: boolean, success: boolean, total?: number, degree?: string, roll?: Roll}[]>}
 */
export async function rollGrindEndurance(actor, checks, { difficulty }) {
  const results = [];
  if (checks <= 0) return results;
  const { skill } = await skillOrUntrainedCopy(actor, GRIND_ENDURANCE_SKILL, {
    system: { governingStat: "con" },
  });
  for (let i = 0; i < checks; i++) {
    const check =
      results.at(-1)?.rolled === false ? null : await rollEndurance(actor, skill, difficulty);
    if (!check) {
      results.push({ rolled: false, success: false });
      continue;
    }
    const success = isHitDegree(check.degree);
    results.push({
      rolled: true,
      success,
      total: check.total,
      degree: check.degree,
      roll: check.roll,
    });
    if (!success) {
      await addConditionToActor(actor, "fatigued", {
        source: game.i18n.localize("CARLRPG.Grind.FatiguedSource"),
      });
    }
  }
  return results;
}

/**
 * Run a Grind with every choice already made (see the module comment).
 * @param {object} args
 * @param {Actor[]} args.actors  The characters grinding.
 * @param {number} args.hours  The hours ground.
 * @param {Record<string, string>} [args.skills]  Actor id -> the Item id to grind (none: Level only).
 * @param {Record<string, string>} [args.maps]  Actor id -> GRIND_MAP_BONUS key.
 * @param {number} [args.difficulty]  The Endurance Checks' Difficulty; the
 *   Floor's Unopposed Difficulty unless given.
 * @param {string} [args.extraBody]  Trusted HTML for the end of the summary card (the clock line).
 * @returns {Promise<{actor: Actor, item: Item|null, map: string, endurance: object[], successes: number, productive: number}[]>}
 */
export async function runGrind({
  actors,
  hours,
  skills = {},
  maps = {},
  difficulty = unopposedDifficulty(currentFloor()),
  extraBody = "",
}) {
  const h = Math.max(0, Math.floor(Number(hours) || 0));
  if (!actors?.length || h <= 0) return [];
  // Who's lowest is settled among everyone grinding, before anyone levels
  // up from this grind (p.171; ruled 2026-11-27).
  const lowestId = lowestGrinder(actors);
  const checks = grindEnduranceChecks(h);

  // Every Endurance Check first, so the Fatigued they add is there for the
  // Skill's Advancement Check, which takes Debuff penalties (p.170).
  const results = [];
  for (const actor of actors) {
    const endurance = await rollGrindEndurance(actor, checks, { difficulty });
    const successes = endurance.filter((r) => r.success).length;
    const key = maps[actor.id];
    const map = h >= GRIND_SAFE_HOURS && Object.hasOwn(GRIND_MAP_BONUS, key ?? "") ? key : "none";
    const item = actor.items.get(skills[actor.id] ?? "") ?? null;
    results.push({
      actor,
      item: item && isGrindTarget(actor, item) ? item : null,
      map,
      endurance,
      successes,
      productive: productiveGrindHours(h, successes, map),
    });
  }

  await postGrindSummary(results, { hours: h, difficulty, checks, extraBody });

  for (const r of results) {
    // Checked again: the Skill could have changed while the checks rolled.
    if (r.item && r.productive > 0 && isGrindTarget(r.actor, r.item)) {
      await grindAndOfferSurplus(r.actor, r.item, r.productive);
    }
    // The same hours also count toward the next Level (p.171).
    await addGrindLevelHours(r.actor, r.productive, { lowest: r.actor.id === lowestId });
  }
  return results;
}

/**
 * The Grind's card: per crawler, the hours that count and why - Endurance
 * Checks (their rolls attached), Fatigued gained, a map's bonus.
 * @param {object[]} results  runGrind's.
 * @param {{hours: number, difficulty: number, checks: number, extraBody: string}} options
 * @returns {Promise<ChatMessage>}
 */
function postGrindSummary(results, { hours, difficulty, checks, extraBody }) {
  const i18n = game.i18n;
  const rows = results.map((r) => {
    const name = esc(r.actor.name);
    const head = r.item
      ? i18n.format("CARLRPG.Grind.SummaryCountedSkill", {
          name,
          hours: r.productive,
          skill: esc(r.item.name),
        })
      : i18n.format("CARLRPG.Grind.SummaryCountedLevel", { name, hours: r.productive });
    const details = [];
    if (checks) {
      const totals = r.endurance
        .map((e) =>
          e.rolled
            ? `${e.total} <i class="fas ${e.success ? "fa-check" : "fa-xmark"}"></i>`
            : "&ndash;",
        )
        .join(", ");
      details.push(
        i18n.format("CARLRPG.Grind.SummaryEndurance", {
          difficulty,
          successes: r.successes,
          checks,
          totals,
        }),
      );
      const fails = r.endurance.filter((e) => e.rolled && !e.success).length;
      if (fails) details.push(i18n.format("CARLRPG.Grind.SummaryFatigued", { count: fails }));
      const unrolled = r.endurance.filter((e) => !e.rolled).length;
      if (unrolled)
        details.push(i18n.format("CARLRPG.Grind.SummaryNotRolled", { count: unrolled }));
    }
    const bonus = GRIND_MAP_BONUS[r.map] ?? 0;
    if (bonus) {
      details.push(
        i18n.format("CARLRPG.Grind.SummaryMap", {
          item: esc(i18n.localize(`CARLRPG.Grind.MapName.${r.map}`)),
          bonus,
        }),
      );
    }
    const sub = details.length ? `<ul>${details.map((d) => `<li>${d}</li>`).join("")}</ul>` : "";
    return `<li>${head}${sub}</li>`;
  });
  const rule =
    checks > 0
      ? `<p class="carl-hint">${esc(i18n.format("CARLRPG.Grind.EnduranceRule", { difficulty }))}</p>`
      : "";
  return createCardMessage({
    title: i18n.localize("CARLRPG.Toolbox.GrindTitle"),
    subtitle: i18n.format("CARLRPG.Grind.SummarySubtitle", { hours }),
    body: `${rule}<ul>${rows.join("")}</ul>${extraBody}`,
    rolls: results.flatMap((r) => r.endurance.map((e) => e.roll).filter(Boolean)),
  });
}
