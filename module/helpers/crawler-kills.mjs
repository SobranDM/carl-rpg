/**
 * Crawler Killers (Experience Points, p.170): every crawler kill gives the
 * killer 1d6 Levels, changed by the Level difference. A lower-Level
 * killer adds the difference (at most 15 Levels from one kill); an equal or
 * higher one subtracts it (at least 1 Level).
 *
 * The killer gets a skull by their name (p.17, Table 1): a golden one if
 * the victim was on the leaderboard (0.8.10, character.mjs details.kills).
 *
 * And the Savage Box (Rewards for Killing Crawlers, p.88): Silver, or Gold
 * if the victim was in the top ten. The book gives it for the first kill
 * (and for maiming), so whether one is given is the GM's call - the GM
 * Toolbox's Crawler Killed dialog leaves it unticked.
 */
import { createCardMessage } from "../chat/chat-card.mjs";
import { giveBox } from "./boxes.mjs";
import { esc } from "./html.mjs";

/** Most Levels one kill can give (p.170). */
export const CRAWLER_KILL_MAX_LEVELS = 15;

/** The Savage Box tiers the GM picks between (p.88). */
export const SAVAGE_BOX_TIERS = ["silver", "gold"];

/** The highest Level a character can reach (as the Toolbox's other Level gains). */
const MAX_LEVEL = 250;

/**
 * The Levels a kill gives, from the 1d6 and both Levels (p.170).
 * @param {number} rolled  The 1d6's result.
 * @param {number} killerLevel
 * @param {number} victimLevel
 * @returns {{levels: number, difference: number, mode: "add"|"subtract", capped: boolean, floored: boolean}}
 *   difference: how far apart the Levels are (never negative); mode: whether
 *   it was added (a lower killer) or subtracted; capped/floored: whether the
 *   15 maximum or the 1 minimum changed the result.
 */
export function crawlerKillLevels(rolled, killerLevel, victimLevel) {
  const roll = Math.floor(Number(rolled) || 0);
  const killer = Math.floor(Number(killerLevel) || 0);
  const victim = Math.floor(Number(victimLevel) || 0);
  const difference = Math.abs(victim - killer);
  if (killer < victim) {
    const raw = roll + difference;
    return {
      levels: Math.min(CRAWLER_KILL_MAX_LEVELS, raw),
      difference,
      mode: "add",
      capped: raw > CRAWLER_KILL_MAX_LEVELS,
      floored: false,
    };
  }
  const raw = roll - difference;
  return {
    levels: Math.max(1, raw),
    difference,
    mode: "subtract",
    capped: false,
    floored: raw < 1,
  };
}

/**
 * Raise a character's Level (capped at 250). Stat points bank, and the
 * grinding-toward-Level total resets, in CarlRPGActor#_preUpdate - the same
 * write every Toolbox Level gain makes.
 * @param {Actor} actor
 * @param {number} levels
 * @returns {Promise<number>} The new Level.
 */
export async function gainLevels(actor, levels) {
  const level = Math.min((actor.system.attributes?.level?.value ?? 1) + levels, MAX_LEVEL);
  await actor.update({ "system.attributes.level.value": level });
  return level;
}

/**
 * A Savage Box's title: "Silver Savage Box".
 * @param {string} tierKey
 * @returns {string}
 */
export function savageBoxName(tierKey) {
  const tier = game.i18n.localize(CONFIG.CARLRPG.lootBoxTiers[tierKey]?.label ?? tierKey);
  return game.i18n.format("CARLRPG.Toolbox.CrawlerKill.SavageBoxName", { tier });
}

/**
 * Award a crawler kill (GM): roll the 1d6, give the killer the Levels and a
 * skull (golden for a leaderboard victim), a Savage Box if asked, and post
 * the card with the roll on it.
 * @param {Actor} killer  A Character.
 * @param {Actor|{name?: string, level: number}} victim  Another Character, or
 *   one with no actor in the world: a name (optional) and the Level they were.
 * @param {object} [options]
 * @param {string|null} [options.savageBox]  "silver" or "gold" to give one; null for none.
 * @param {boolean} [options.leaderboard]  The victim was on the leaderboard (top ten).
 * @param {Roll} [options.roll]  An evaluated 1d6 to use instead of rolling (tests).
 * @returns {Promise<{roll: Roll, levels: number, gained: number, level: number, box: Item|null}|null>}
 *   levels: what the formula gave; gained: what the Level actually went up
 *   by (less only at Level 250). null if it couldn't be awarded.
 */
export async function awardCrawlerKill(
  killer,
  victim,
  { savageBox = null, leaderboard = false, roll = null } = {},
) {
  if (!game.user.isGM) return null;
  if (killer?.type !== "character") return null;
  // A victim with no actor (ruled 2026-11-27): just the Level they were.
  const victimActor = victim instanceof Actor ? victim : null;
  if (victimActor && (victimActor.type !== "character" || victimActor.id === killer.id))
    return null;
  if (!victimActor && !(Number(victim?.level) >= 1)) return null;
  const i18n = game.i18n;
  // Both Levels as they were at the kill, before the killer's goes up.
  const killerLevel = killer.system.attributes?.level?.value ?? 1;
  const victimLevel = victimActor
    ? (victimActor.system.attributes?.level?.value ?? 1)
    : Math.floor(Number(victim.level));
  const victimName =
    victimActor?.name ||
    String(victim?.name ?? "").trim() ||
    i18n.format("CARLRPG.Toolbox.CrawlerKill.UnnamedVictim", { level: victimLevel });
  roll ??= await new Roll("1d6").evaluate();
  const result = crawlerKillLevels(roll.total, killerLevel, victimLevel);
  const level = await gainLevels(killer, result.levels);
  const gained = level - killerLevel;
  const skullKey = leaderboard ? "goldSkulls" : "skulls";
  const skullPath = `system.details.kills.${skullKey}`;
  await killer.update({
    [skullPath]: (Number(foundry.utils.getProperty(killer, skullPath)) || 0) + 1,
  });

  const box = SAVAGE_BOX_TIERS.includes(savageBox)
    ? await giveBox(killer, {
        tierKey: savageBox,
        name: savageBoxName(savageBox),
        // Box sources are achievement, boss or gift (data/box.mjs): a
        // Savage Box is the GM handing it over.
        source: { kind: "gift" },
      })
    : null;

  const killerName = esc(killer.name);
  let differenceLine;
  if (!result.difference) differenceLine = i18n.localize("CARLRPG.Toolbox.CrawlerKill.SameLevel");
  else {
    differenceLine = i18n.format(
      result.mode === "add"
        ? "CARLRPG.Toolbox.CrawlerKill.LowerKiller"
        : "CARLRPG.Toolbox.CrawlerKill.HigherKiller",
      { killer: killerLevel, victim: victimLevel, difference: result.difference },
    );
  }
  const lines = [
    i18n.format("CARLRPG.Toolbox.CrawlerKill.Rolled", { roll: roll.total }),
    differenceLine,
  ];
  if (result.capped) lines.push(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Capped"));
  if (result.floored) lines.push(i18n.localize("CARLRPG.Toolbox.CrawlerKill.Floored"));
  lines.push(
    i18n.format("CARLRPG.Toolbox.LevelsGained", { name: killerName, levels: gained, level }),
    i18n.format(
      leaderboard ? "CARLRPG.Toolbox.CrawlerKill.GoldSkull" : "CARLRPG.Toolbox.CrawlerKill.Skull",
      { name: killerName },
    ),
  );
  if (box)
    lines.push(i18n.format("CARLRPG.Box.Received", { name: killerName, box: esc(box.name) }));

  await createCardMessage({
    title: i18n.localize("CARLRPG.Toolbox.CrawlerKill.Title"),
    subtitle: i18n.format("CARLRPG.Toolbox.CrawlerKill.Subtitle", {
      killer: killer.name,
      victim: victimName,
    }),
    img: killer.img,
    body: `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`,
    rolls: [roll],
  });
  return { roll, levels: result.levels, gained, level, box };
}

/**
 * A Boss star by a crawler's name (p.17, Table 1: "Star over Crawler's Head:
 * Killed a Boss"), from the GM Toolbox's Boss Kill: each crawler the GM picks
 * gets one (0.8.10). Only Characters have kill counts.
 * @param {Actor} actor
 * @returns {Promise<boolean>}  Whether one was added.
 */
export async function addBossStar(actor) {
  if (actor?.type !== "character") return false;
  const path = "system.details.kills.bosses";
  await actor.update({ [path]: (Number(foundry.utils.getProperty(actor, path)) || 0) + 1 });
  return true;
}
