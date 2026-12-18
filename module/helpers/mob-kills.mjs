/**
 * Killing blows (0.9.0, ruled 2026-12-18 - docs/release-0.9.0.md): the
 * crawler whose damage takes a Mob to 0% HB ("Mobs die instantly at 0% HB",
 * p.94) gets the kill on their Details tab.
 *  - A Mob goes in Mob Kills (`system.mobKills`): a line per Mob, by the
 *    Mob's actor name (an unlinked token's "Goblin 2" is a Goblin), counted.
 *  - A Boss (a Mob with a `mobTier`) goes in Important Kills
 *    (`system.importantKills`) instead, on a line of its own, uncounted. Its
 *    star and Levels stay with the GM Toolbox's Boss Kill, which the party
 *    shares - adding them here too would credit one crawler twice.
 *  - A Debuff's damage is whoever put it on (a condition's `sourceUuid`):
 *    Blood Trail finishing a Mob is the kill of the crawler who made it bleed.
 *    Put on by several, it's the latest of them (round-end.mjs latestApplier).
 *  - Only a crawler's kill counts. A Pet's isn't credited to anyone, nor is a
 *    Mob's, a vehicle explosion's, or a GM's own HB edit. Healing a dead Mob
 *    and killing it again counts again. The GM can edit the lines.
 *  - Anyone can sort the list on the sheet, by name or kills (0.9.1,
 *    sortedMobKills); the stored list keeps the order the Mobs were added.
 * Out of a fight too: a kill is a kill. (AI Favor only counts the attacks
 * made in a fight - helpers/attack-tally.mjs.)
 */
import { isCrawler } from "./actor-kinds.mjs";
import { queueForActor } from "./actor-queue.mjs";
import { esc } from "./html.mjs";
import { actorFromUuid } from "./token-resolution.mjs";

/**
 * The name a kill is recorded under: the Mob's actor's (an unlinked token's
 * base actor), not the token's.
 * @param {Actor} victim
 * @returns {string}
 */
export function mobKillName(victim) {
  const base = victim?.isToken ? victim.token?.baseActor : null;
  return String(base?.name ?? victim?.name ?? "").trim();
}

/**
 * Mob Kills with one more of this Mob: its line's count + 1, matched by name
 * (case ignored), or a new line at 1.
 * @param {Array<{name: string, count: number}>} list
 * @param {string} name
 * @returns {Array<{name: string, count: number}>}  A new list.
 */
export function addMobKill(list, name) {
  const kills = (list ?? []).map((k) => ({
    name: String(k?.name ?? ""),
    count: Math.max(0, Math.floor(Number(k?.count) || 0)),
  }));
  const wanted = String(name ?? "").trim();
  const key = wanted.toLocaleLowerCase();
  const found = kills.find((k) => k.name.trim().toLocaleLowerCase() === key);
  if (found) found.count += 1;
  else kills.push({ name: wanted, count: 1 });
  return kills;
}

/** How the Details tab can order Mob Kills (0.9.1); "added" is the stored order. */
export const MOB_KILL_SORTS = ["added", "name", "count"];

/**
 * Mob Kills in the order the sheet shows them. Only the view is sorted: the
 * stored list stays in the order the Mobs were first killed (a new one goes
 * last), which is what "added" shows, so each row keeps its stored `index`
 * for the GM's inputs and delete.
 *  - "name": alphabetical (case and outer spaces ignored, "Goblin 2"
 *    before "Goblin 10").
 *  - "count": most kills first, then by name.
 * Ties keep the stored order. Sorted by name or kills, a line with no name
 * (just added, or being retyped by the GM) goes to the bottom; "added"
 * leaves every line where it is stored.
 * @param {Array<{name: string, count: number}>} list
 * @param {string} sort  One of MOB_KILL_SORTS; anything else is "added".
 * @returns {Array<{name: string, count: number, index: number}>}
 */
export function sortedMobKills(list, sort) {
  const rows = (list ?? []).map((k, index) => ({
    name: String(k?.name ?? ""),
    count: Number(k?.count) || 0,
    index,
  }));
  const byName = (a, b) =>
    a.name.trim().localeCompare(b.name.trim(), undefined, { numeric: true, sensitivity: "base" });
  const order = {
    name: byName,
    count: (a, b) => b.count - a.count || byName(a, b),
  }[sort];
  if (!order) return rows;
  return rows.sort((a, b) => !a.name.trim() - !b.name.trim() || order(a, b) || a.index - b.index);
}

/**
 * Important Kills with a Boss added on a line of its own: after whatever is
 * there, or as the only line if the box is empty.
 * @param {string} html  The rich text box's HTML.
 * @param {string} name
 * @returns {string}
 */
export function appendImportantKill(html, name) {
  const line = `<p>${esc(name)}</p>`;
  const current = String(html ?? "");
  const text = current
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
  return text ? `${current}${line}` : line;
}

/**
 * Mobs whose death was credited, until they're back above 0 HB (healed, so
 * killing them again is a new kill). Kept on the client that credits (the
 * active GM's, for rows and round ends).
 * @type {Set<string>}
 */
const creditedDeaths = new Set();
let watchingRevivals = false;
function watchRevivals() {
  if (watchingRevivals) return;
  watchingRevivals = true;
  Hooks.on("updateActor", (actor) => {
    if (creditedDeaths.has(actor.uuid) && (actor.system?.hb?.value ?? 0) > 0)
      creditedDeaths.delete(actor.uuid);
  });
}

/**
 * Who a Debuff is kept as put on by: the crawler behind an attacker's uuid
 * (a linked token's Actor, so moving scenes or losing the token doesn't
 * lose it), or "" for anything else - a Pet's or a Mob's Debuff is no one's,
 * and doesn't hide an earlier crawler's (round-end.mjs latestApplier).
 * @param {string|null|undefined} uuid
 * @returns {string}
 */
export function debuffApplier(uuid) {
  if (!uuid) return "";
  const actor = actorFromUuid(uuid);
  return isCrawler(actor) ? actor.uuid : "";
}

/**
 * Credit a crawler with a Mob it just killed: when the hit (or Debuff tick)
 * took the Mob from above 0 HB to 0. Call after the HB write.
 * @param {string|null|undefined} killerUuid  The attacker's token or actor uuid.
 * @param {Actor} victim
 * @param {number} hbBefore  The Mob's HB before this damage.
 * @returns {Promise<boolean>}  Whether a kill was recorded.
 */
export async function creditKillingBlow(killerUuid, victim, hbBefore) {
  if (!killerUuid || victim?.type !== "mob") return false;
  if (!(Number(hbBefore) > 0) || (victim.system?.hb?.value ?? 1) > 0) return false;
  const killer = actorFromUuid(killerUuid);
  if (!isCrawler(killer)) return false;
  // Once per death: two applies racing on one Mob can both read its HB
  // before either writes 0. Checked and marked before any await.
  if (creditedDeaths.has(victim.uuid)) return false;
  watchRevivals();
  creditedDeaths.add(victim.uuid);
  try {
    return await recordMobKill(killer, victim);
  } catch (err) {
    console.error(`CarlRPG | Recording ${killer.name}'s kill failed`, err);
    return false;
  }
}

/**
 * Write a kill on a crawler's Details tab: a Boss in Important Kills, any
 * other Mob in Mob Kills. In the crawler's queue: an Area Attack can kill
 * several Mobs at once.
 * @param {Actor} killer  A Character.
 * @param {Actor} victim  A Mob.
 * @returns {Promise<boolean>}
 */
export function recordMobKill(killer, victim) {
  const name = mobKillName(victim);
  if (!isCrawler(killer) || !name || !killer.isOwner) return Promise.resolve(false);
  return queueForActor(killer.uuid, async () => {
    if (victim.system?.mobTier) {
      await killer.update({
        "system.importantKills": appendImportantKill(killer.system.importantKills, name),
      });
    } else {
      await killer.update({
        "system.mobKills": addMobKill(killer.system.toObject().mobKills, name),
      });
    }
    return true;
  });
}
