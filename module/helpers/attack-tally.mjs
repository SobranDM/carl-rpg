/**
 * AI Favor for a wimpy attack (0.9.0, ruled 2026-12-18 - docs/release-0.9.0.md):
 * "Low-damage weapons grant AI Favor to you if you use such a wimpy Attack
 * for a majority of your attacks during a combat that lasts for at least
 * three rounds" (p.175; Spells the same, p.202). Hand-to-hand Skills only
 * "if no Damage Effect is used" (p.179).
 *
 * Counted from the fight's own Attack cards, as its Injuries are
 * (combat-injuries.mjs): each Attack card a crawler posts in a started fight
 * carries an `attackUse` stamp (CarlDice._attack, a crawler's ram). An undone
 * Attack's card is deleted, and a reroll changes its card in place, so
 * neither needs a record of its own. Natural limit: a card deleted from the
 * chat mid-fight isn't counted. An attack made out of a fight carries no
 * stamp, so no later fight counts it.
 *
 * At the end of the combat (round-end.mjs processCombatEnd, the active GM):
 *  - "a majority" = more than any other attack (the user). Of attacks tied
 *    for the most, the one with the most AI Favor counts.
 *  - A hand-to-hand Attack with a Damage Effect is an entry of its own
 *    ("Pugilism (Damage Effect)") that gives nothing.
 *  - The fight has to reach round 3 for any AI Favor.
 *  - One card for the fight: each crawler in it, their most-used attack, how
 *    often, and the AI Favor gained.
 * Pets give no AI Favor (theirs is for animal crawlers, who count it like any
 * crawler). AI Favor printed on gear ("when fighting Bosses") is the GM's.
 */
import { createCardMessage } from "../chat/chat-card.mjs";
import { isCrawler } from "./actor-kinds.mjs";
import { queueForActor } from "./actor-queue.mjs";
import { fightOf } from "./fights.mjs";
import { isHandToHand } from "./hand-to-hand.mjs";
import { esc } from "./html.mjs";
import { formatList } from "./lists.mjs";

const SCOPE = "carl-rpg";

/** "During a combat that lasts for at least three rounds" (p.175, p.179). */
export const MIN_FAVOR_ROUNDS = 3;

/**
 * The stamp an Attack card gets when a crawler posts it in a started fight:
 * which attack, its AI Favor then, and whether a hand-to-hand Damage Effect
 * was used. null for anyone else, or out of a fight.
 * @param {Actor} actor  The attacker.
 * @param {Item|null} item  The Skill or Spell rolled (a stand-in's name and
 *   AI Favor are its Skill's).
 * @param {{damageEffect?: boolean, name?: string}} [options]
 *   damageEffect: a Damage Effect was chosen. name: instead of the item's (a ram).
 * @returns {{combatId: string, actorUuid: string, name: string, aiFavor: number, handToHand: boolean, damageEffect: boolean}|null}
 */
export function attackUseStamp(actor, item, { damageEffect = false, name = null } = {}) {
  if (!isCrawler(actor)) return null;
  const fight = fightOf(actor);
  if (!fight) return null;
  return {
    combatId: fight.id,
    actorUuid: actor.uuid,
    name: String(name ?? item?.name ?? "").trim(),
    aiFavor: Math.max(0, Math.floor(Number(item?.system?.aiFavor) || 0)),
    handToHand: isHandToHand(item),
    damageEffect: !!damageEffect,
  };
}

/**
 * A crawler's most-used attack from their stamps: the most uses; of those
 * tied, the one with the most AI Favor. A hand-to-hand attack with a Damage
 * Effect is its own entry, worth nothing (p.179).
 * @param {Array<{name: string, aiFavor: number, handToHand?: boolean, damageEffect?: boolean}>} uses
 * @returns {{count: number, aiFavor: number, attacks: Array<{name: string, damageEffect: boolean}>}|null}
 *   attacks: the one that decided, or every one tied when none gives AI
 *   Favor. null with no uses.
 */
export function mostUsedAttack(uses) {
  const groups = new Map();
  for (const use of uses ?? []) {
    const name = String(use?.name ?? "").trim();
    if (!name) continue;
    const damageEffect = !!(use.handToHand && use.damageEffect);
    const key = `${name.toLocaleLowerCase()}|${damageEffect}`;
    const group = groups.get(key) ?? { name, damageEffect, count: 0, aiFavor: 0 };
    group.count += 1;
    if (!damageEffect)
      group.aiFavor = Math.max(group.aiFavor, Math.floor(Number(use.aiFavor) || 0));
    groups.set(key, group);
  }
  if (!groups.size) return null;
  const all = [...groups.values()];
  const count = Math.max(...all.map((g) => g.count));
  const tied = all.filter((g) => g.count === count);
  const aiFavor = Math.max(...tied.map((g) => g.aiFavor));
  const deciding = aiFavor > 0 ? [tied.find((g) => g.aiFavor === aiFavor)] : tied;
  return {
    count,
    aiFavor,
    attacks: deciding.map((g) => ({ name: g.name, damageEffect: g.damageEffect })),
  };
}

/**
 * The attack stamps a fight's cards carry, by attacker.
 * @param {string} combatId
 * @param {Iterable<ChatMessage>} [messages]
 * @returns {Map<string, object[]>}  actor uuid -> stamps.
 */
export function attackUsesIn(combatId, messages = game.messages) {
  const byActor = new Map();
  for (const message of messages) {
    const flags = message.flags?.[SCOPE];
    const use = flags?.attackUse;
    // An old card replaced by a reroll (ai-favor-reroll.mjs) is inert.
    if (!use || use.combatId !== combatId || flags.aiRerolled) continue;
    if (!byActor.has(use.actorUuid)) byActor.set(use.actorUuid, []);
    byActor.get(use.actorUuid).push(use);
  }
  return byActor;
}

/** "Pugilism" or "Pugilism (Damage Effect)". */
function attackLabel({ name, damageEffect }) {
  return damageEffect ? game.i18n.format("CARLRPG.MostUsed.WithDamageEffect", { name }) : name;
}

/**
 * The end of a fight: each crawler in it gains the AI Favor of their
 * most-used attack (if the fight reached round 3), and one card shows them
 * all - if any crawler attacked. Once per fight: a fight with its card
 * already posted is skipped.
 * @param {Combat} combat
 * @returns {Promise<ChatMessage|null>}
 */
export async function awardMostUsedAttacks(combat) {
  if (!combat) return null;
  if (game.messages.some((m) => m.getFlag(SCOPE, "mostUsedAttacks") === combat.id)) return null;
  const crawlers = new Map();
  for (const combatant of combat.combatants ?? []) {
    const actor = combatant.actor;
    if (isCrawler(actor) && !crawlers.has(actor.uuid)) crawlers.set(actor.uuid, actor);
  }
  if (!crawlers.size) return null;

  const longEnough = (combat.round ?? 0) >= MIN_FAVOR_ROUNDS;
  const uses = attackUsesIn(combat.id);
  // No crawler attacked: nothing to show (a fight started and ended by mistake).
  if (![...crawlers.keys()].some((uuid) => uses.get(uuid)?.length)) return null;
  const rows = [];
  for (const actor of crawlers.values()) {
    const pick = mostUsedAttack(uses.get(actor.uuid) ?? []);
    let gained = longEnough && pick ? pick.aiFavor : 0;
    if (gained > 0) {
      // One crawler's failed write doesn't cost the others theirs, or the card.
      try {
        await queueForActor(actor.uuid, () =>
          actor.update({
            "system.details.aiFavor": (actor.system.details?.aiFavor ?? 0) + gained,
          }),
        );
      } catch (err) {
        console.error(`CarlRPG | AI Favor for ${actor.name} failed`, err);
        gained = 0;
      }
    }
    rows.push({
      actorUuid: actor.uuid,
      name: actor.name,
      attacks: pick?.attacks.map(attackLabel) ?? [],
      count: pick?.count ?? 0,
      gained,
    });
  }

  const i18n = game.i18n;
  const head = ["Crawler", "Attack", "Times", "AiFavor"]
    .map((key) => `<th>${esc(i18n.localize(`CARLRPG.MostUsed.${key}`))}</th>`)
    .join("");
  const body = rows
    .map((row) => {
      const attack = row.attacks.length
        ? esc(formatList(row.attacks))
        : `<span class="carl-hint">${esc(i18n.localize("CARLRPG.MostUsed.NoAttacks"))}</span>`;
      const times = row.count || "-";
      const favor = row.gained ? `+${row.gained}` : "-";
      return `<tr><td>${esc(row.name)}</td><td>${attack}</td><td>${times}</td><td>${favor}</td></tr>`;
    })
    .join("");
  const note = longEnough
    ? ""
    : `<p class="carl-hint">${esc(i18n.format("CARLRPG.MostUsed.TooShort", { rounds: MIN_FAVOR_ROUNDS }))}</p>`;
  return createCardMessage({
    title: i18n.localize("CARLRPG.MostUsed.Title"),
    body: `<table class="carl-most-used"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${note}`,
    flags: { mostUsedAttacks: combat.id, mostUsed: rows },
  });
}
