/**
 * Injuries from Evades, added when the combat ends (p.80: a Major Fail on
 * an Evade gives a Minor Injury "after combat, once the adrenaline wears
 * off"; a Critical Fail a Major Injury). Run by processCombatEnd
 * (module/helpers/round-end.mjs) on the active GM's client. (Ruled
 * 2026-11-27.)
 *
 * Nothing is recorded while the fight is on: at its end the Injuries are
 * read from the chat cards the fight's Evades are kept on, by their FINAL
 * Degree - an AI Favor reroll, an Intervene or an undone Evade has already
 * changed the card, so there is no second record to keep in step with it.
 *  - The Reaction card (phased; module/chat/reaction-card.mjs): each hit's
 *    deciding Evade (reaction-state.mjs decidingEvade - a failed free Evade
 *    decides nothing, a Caught hit has none), on whoever the hit is aimed at
 *    now (a Taunt or Catch moved it). A card retired by Previous Phase is
 *    gone; one the GM never locked still counts - its Evades were made.
 *  - An Attack card's rows (module/chat/row-evade.mjs): a row whose deciding
 *    Evade was rolled in this fight (its Check's `fight` stamp), unless its
 *    Injury was already added by the row's button.
 * A Shield Block never takes an Injury away: the Evade before it still
 * failed (p.198 - the hit "still counts as ... a crawler who failed to
 * Evade"), and a block's own Degree is never an Evade's.
 *
 * Each card is marked once read (the Reaction card's `injuriesAdded`, a
 * row's `injuryAdded`), so running this twice adds nothing twice. An
 * Attack-card row whose Injury couldn't be written is unmarked after
 * (unmarkRows), so its button can add it. A
 * crawler's Injuries are added in the order they were rolled, in one
 * write, so a second Minor or Major Injury becomes the Long-Term one by the
 * usual rule (conditions.mjs addEntry). Resting ends them on the usual
 * schedule (rest.mjs conditionsAfterRest); the card only says how.
 */
import { CARLRPG } from "./config.mjs";
import { changeConditions, INJURY_UPGRADES } from "./conditions.mjs";
import { decidingEvade, hitList } from "./reaction-state.mjs";
import { queueForActor, queueForCard } from "./actor-queue.mjs";
import { takesConditions } from "./actor-kinds.mjs";
import { actorFromUuid } from "./token-resolution.mjs";
import { esc } from "./html.mjs";

const SCOPE = "carl-rpg";

/**
 * The Injury an Evade's Degree calls for (p.80), or null.
 * @param {string|null|undefined} degree
 * @returns {"minorInjury"|"majorInjury"|null}
 */
export function injuryForDegree(degree) {
  if (degree === "majorFail") return "minorInjury";
  if (degree === "criticalFail") return "majorInjury";
  return null;
}

/**
 * An Attack card row's deciding Evade: the paid one, else a free one that
 * succeeded (row-evade.mjs decidingRowCheck - repeated here so this helper,
 * loaded with round-end.mjs, doesn't pull the chat modules in).
 * @param {object} row
 * @returns {object|null}
 */
function rowDecidingEvade(row) {
  const checks = row?.checks ?? {};
  return checks.evade ?? (checks.free?.success ? checks.free : null);
}

/**
 * @typedef {object} PendingInjury
 * @property {string} uuid      The evader's token (or actor) uuid.
 * @property {string} name
 * @property {"minorInjury"|"majorInjury"} key
 * @property {ChatMessage} message  The card the Evade is on.
 * @property {string|null} rowId    An Attack card's row; null on a Reaction card.
 * @property {number} time
 * @property {number} order
 */

/**
 * Every Injury this fight's Evades call for and nobody has added yet, in
 * the order they were rolled (by card, then by row).
 * @param {Combat} combat
 * @returns {PendingInjury[]}
 */
export function pendingCombatInjuries(combat) {
  const found = [];
  if (!combat?.id) return found;
  for (const message of game.messages) {
    const flags = message.flags?.[SCOPE] ?? {};
    const time = message.timestamp ?? 0;

    const state = flags.reaction;
    if (state?.combatId === combat.id && !flags.injuriesAdded) {
      for (const hit of hitList(state)) {
        const key = injuryForDegree(decidingEvade(hit)?.degree);
        if (!key) continue;
        found.push({
          uuid: hit.targetUuid,
          name: hit.targetName,
          key,
          message,
          rowId: null,
          time,
          order: hit.order ?? 0,
        });
      }
    }

    for (const row of Object.values(flags.targetRows ?? {})) {
      if (!row || row.replaced || row.injuryAdded) continue;
      const deciding = rowDecidingEvade(row);
      const key = injuryForDegree(deciding?.degree);
      if (!key || deciding.fight?.combatId !== combat.id) continue;
      found.push({
        uuid: row.uuid,
        name: row.name,
        key,
        message,
        rowId: row.id,
        time,
        order: Number(String(row.id).slice(1)) || 0,
      });
    }
  }
  return found.sort((a, b) => a.time - b.time || a.order - b.order);
}

/**
 * What adding these Injuries, in order, does to a list of Conditions - the
 * way conditions.mjs addEntry does it: a new one is gained; a second of the
 * same becomes the Long-Term one. An Injury gained here and then made
 * Long-Term here is reported only as the Long-Term one.
 * @param {object[]} conditions  The actor's system.conditions now.
 * @param {string[]} keys
 * @returns {{key: string, from: string|null}[]}  `from`: the Injury a
 *   second one made Long-Term.
 */
export function injuryResults(conditions, keys) {
  const list = (conditions ?? []).map((c) => ({ key: c.key, result: null }));
  const results = [];
  for (const key of keys) {
    const index = list.findIndex((c) => c.key === key);
    const upgrade = INJURY_UPGRADES[key];
    if (index === -1) {
      const result = { key, from: null };
      list.push({ key, result });
      results.push(result);
    } else if (upgrade) {
      const earlier = list[index].result;
      if (earlier) results.splice(results.indexOf(earlier), 1);
      const result = { key: upgrade, from: key };
      list[index] = { key: upgrade, result };
      results.push(result);
    }
  }
  return results;
}

/** Mark the cards read, before anything is added: a second run finds nothing. */
async function markAdded(pending) {
  const byMessage = new Map();
  for (const entry of pending) {
    if (!byMessage.has(entry.message.id)) byMessage.set(entry.message.id, { entry, rows: [] });
    if (entry.rowId) byMessage.get(entry.message.id).rows.push(entry.rowId);
  }
  for (const [id, { entry, rows }] of byMessage) {
    const update = rows.length
      ? { targetRows: Object.fromEntries(rows.map((rowId) => [rowId, { injuryAdded: true }])) }
      : { injuriesAdded: true };
    try {
      // In the card's queue, after any change to it still being written.
      await queueForCard(id, () => entry.message.update({ flags: { [SCOPE]: update } }));
    } catch (err) {
      console.error("CarlRPG | Marking a card's Injuries as added failed", err);
    }
  }
}

/**
 * Unmark Attack-card rows whose Injury couldn't be written, so the row's
 * button can add it (row-evade.mjs addRowInjury). A Reaction card has no
 * such button: it stays marked.
 * @param {PendingInjury[]} entries
 */
export async function unmarkRows(entries) {
  const byMessage = new Map();
  for (const entry of entries) {
    if (!entry.rowId) continue;
    if (!byMessage.has(entry.message.id)) byMessage.set(entry.message.id, { entry, rows: [] });
    byMessage.get(entry.message.id).rows.push(entry.rowId);
  }
  for (const [id, { entry, rows }] of byMessage) {
    const targetRows = Object.fromEntries(rows.map((rowId) => [rowId, { injuryAdded: false }]));
    try {
      await queueForCard(id, () => entry.message.update({ flags: { [SCOPE]: { targetRows } } }));
    } catch (err) {
      console.error("CarlRPG | Unmarking a card's Injuries failed", err);
    }
  }
}

/**
 * Add the Injuries this fight's Evades call for. GM (processCombatEnd).
 * @param {Combat} combat
 * @param {{failed?: PendingInjury[]}} [options]  `failed` gets the entries
 *   whose Injury couldn't be written (a creature that's gone has none to
 *   take, so isn't one) - for unmarkRows once the fight's end is done.
 * @returns {Promise<{uuid: string, name: string, injuries: {key: string, from: string|null}[]}[]>}
 *   Per creature, what it gained.
 */
export async function addCombatInjuries(combat, { failed = [] } = {}) {
  const pending = pendingCombatInjuries(combat);
  if (!pending.length) return [];
  await markAdded(pending);

  const byActor = new Map();
  for (const entry of pending) {
    const actor = actorFromUuid(entry.uuid);
    if (!actor || !takesConditions(actor)) continue;
    if (!byActor.has(actor.uuid)) byActor.set(actor.uuid, { actor, keys: [], entries: [] });
    byActor.get(actor.uuid).keys.push(entry.key);
    byActor.get(actor.uuid).entries.push(entry);
  }

  const source = game.i18n.localize("CARLRPG.Roll.Evade");
  const out = [];
  for (const { actor, keys, entries } of byActor.values()) {
    try {
      const injuries = await queueForActor(actor.uuid, async () => {
        const results = injuryResults(actor.system.conditions ?? [], keys);
        const ops = keys.map((key) => ({ op: "add", key, options: { source } }));
        return (await changeConditions(actor, ops, { inQueue: true })) ? results : null;
      });
      if (!injuries) failed.push(...entries);
      else if (injuries.length) out.push({ uuid: actor.uuid, name: actor.name, injuries });
    } catch (err) {
      failed.push(...entries);
      console.error(`CarlRPG | Adding Injuries at the end of combat failed for ${actor.name}`, err);
    }
  }
  return out;
}

/**
 * One Injury's line on the Combat Over card: what it is (or that a second
 * one made it Long-Term), its penalty, and how it heals - the rest it needs
 * (Table 11; rest.mjs) or the sooner cures (the First Aid Skill's
 * upgrades; Heal Self / Heal Critter, p.206; the potions that mend
 * Injuries, p.217-218).
 * @param {{key: string, from: string|null}} result
 * @returns {string}  HTML.
 */
export function injuryText({ key, from }) {
  const i18n = game.i18n;
  const preset = CARLRPG.debuffs[key];
  const label = (k) => esc(i18n.localize(CARLRPG.debuffs[k]?.label ?? k));
  const injury = label(key);
  const effect = esc(preset?.effect ? i18n.localize(preset.effect) : "");
  const head = from
    ? i18n.format("CARLRPG.Injury.LongTerm", { from: label(from), injury, effect })
    : i18n.format("CARLRPG.Injury.Gained", { injury, effect });
  const rest = preset?.mechanics?.endsOnRest;
  if (!rest) return head;
  const heals = i18n.format("CARLRPG.Injury.Heals", {
    rest: esc(i18n.localize(`CARLRPG.Injury.Rest.${rest}`)),
    cures: esc(i18n.localize(`CARLRPG.Injury.Cures.${key}`)),
  });
  return `${head} ${heals}`;
}

/**
 * The Combat Over card's Injuries section: one line per creature.
 * @param {{name: string, injuries: {key: string, from: string|null}[]}[]} injured
 * @returns {string}  HTML, or "" with nobody injured.
 */
export function injuriesSection(injured) {
  if (!injured?.length) return "";
  const items = injured
    .map(
      (entry) =>
        `<li class="carl-combat-injury"><strong>${esc(entry.name)}</strong>${entry.injuries
          .map((result) => `<div>${injuryText(result)}</div>`)
          .join("")}</li>`,
    )
    .join("");
  return `<div class="carl-combat-injuries"><strong>${esc(game.i18n.localize("CARLRPG.Injury.Title"))}</strong><ul class="carl-round-end-list">${items}</ul></div>`;
}
