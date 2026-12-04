/**
 * Shocked: "You lose your next Action", lasting "Once you forfeit that
 * Action" (Table 11, p.97). In a phased fight the Action tracker spends it
 * for the creature (helpers/actions.mjs): the next ordinary Action it has
 * left this round, or - with none left - the first one of its next round.
 * A Mob's Move-only Action and AI Favor's extra one are never taken (ruled
 * 2026-12-03, docs/known-gaps.md section 6). The Debuff is removed as the
 * Action is spent. Out of a fight no Actions are counted, so it stays for
 * the GM to remove.
 *
 * Run on the active GM's client, which writes the tracker and every
 * creature's Conditions: when a creature gains Shocked, and whenever it
 * may have gained an Action - a fight's round or step changes (a new
 * round's Actions, the end of a Surprise), the tracker changes (the GM adds
 * one), or a Pet is commanded (its Actions come with the command).
 */
import { combatantInFight, payingPool, spendAction } from "./actions.mjs";
import { changeConditions } from "./conditions.mjs";
import { isPhased } from "./combat-phases.mjs";
import { createCardMessage } from "../chat/chat-card.mjs";
import { esc } from "./html.mjs";

const SCOPE = "carl-rpg";

/** Creatures being dealt with on this client: a burst of updates forfeits once. */
const forfeiting = new Set();

/**
 * Whether this condition entry costs its creature the next Action (Shocked).
 * @param {object|null|undefined} condition
 * @returns {boolean}
 */
export function losesNextAction(condition) {
  return !!CONFIG.CARLRPG.debuffs[condition?.key]?.mechanics?.losesNextAction;
}

/**
 * Spend this creature's next Action for Shocked, if it is in a phased fight
 * with an ordinary Action left: Shocked is removed first, then the Action
 * spent (refused meanwhile, Shocked is put back). Active GM only.
 * @param {Actor} actor
 * @returns {Promise<boolean>}  Whether an Action was forfeited.
 */
export async function forfeitShockedAction(actor) {
  if (!game.users.activeGM?.isSelf || !actor) return false;
  const fight = combatantInFight(actor);
  if (!fight) return false;
  const entry = (actor.system?.conditions ?? []).find(losesNextAction);
  if (!entry) return false;
  if (!payingPool(fight.combat, fight.combatant, "other", "action")) return false;
  if (forfeiting.has(actor.uuid)) return false;
  forfeiting.add(actor.uuid);
  try {
    const result = await changeConditions(actor, [{ op: "remove", ids: [entry.id] }]);
    const removed = (result?.removed ?? []).filter((c) => c.id === entry.id);
    if (!removed.length) return false;
    const label = game.i18n.format("CARLRPG.Actions.Label.Lost", {
      debuff: entry.label || game.i18n.localize("CARLRPG.Debuff.Shocked.Label"),
    });
    const spent = await spendAction(actor, "other", label, {
      tag: "shocked",
      pool: "action",
      // Undoing it would only give Shocked back, which would take the
      // Action again: refused. The GM can add an Action instead.
      undo: [{ t: "blocked", reason: "Shocked" }],
    });
    if (!spent) {
      await changeConditions(actor, [{ op: "restore", entries: removed }]);
      return false;
    }
    await createCardMessage({
      title: game.i18n.localize("CARLRPG.Debuff.Shocked.Label"),
      body: `<p>${game.i18n.format("CARLRPG.Debuff.Shocked.Lost", { name: esc(actor.name) })}</p>`,
      actor,
    });
    return true;
  } finally {
    forfeiting.delete(actor.uuid);
  }
}

/**
 * Forfeit an Action for every Shocked creature in this fight that has one
 * left now (a new round, the end of a Surprise). Active GM only.
 * @param {Combat} combat
 * @returns {Promise<void>}
 */
export async function forfeitShockedInFight(combat) {
  if (!game.users.activeGM?.isSelf || !isPhased(combat)) return;
  for (const combatant of combat.combatants) {
    const actor = combatant.actor;
    if (!actor?.system?.conditions?.some?.(losesNextAction)) continue;
    try {
      await forfeitShockedAction(actor);
    } catch (err) {
      console.error(`CarlRPG | Shocked: forfeiting ${actor.name}'s Action failed`, err);
    }
  }
}

/** Register the active GM's hooks (call once, from init). */
export function registerShocked() {
  Hooks.on("updateActor", (actor, changes) => {
    if (!game.users.activeGM?.isSelf) return;
    const relevant = ["system.conditions", "system.command"];
    if (!relevant.some((path) => foundry.utils.hasProperty(changes, path))) return;
    if (!actor.system?.conditions?.some?.(losesNextAction)) return;
    void forfeitShockedAction(actor).catch((err) =>
      console.error(`CarlRPG | Shocked: forfeiting ${actor.name}'s Action failed`, err),
    );
  });
  Hooks.on("updateCombat", (combat, changes) => {
    if (!game.users.activeGM?.isSelf) return;
    const flagChanged = (key) => foundry.utils.hasProperty(changes, `flags.${SCOPE}.${key}`);
    if (!("round" in changes) && !flagChanged("phase") && !flagChanged("actions")) return;
    void forfeitShockedInFight(combat);
  });
  // A creature put into a fight already Shocked.
  Hooks.on("createCombatant", (combatant) => {
    if (!game.users.activeGM?.isSelf || !combatant.actor) return;
    if (!combatant.actor.system?.conditions?.some?.(losesNextAction)) return;
    void forfeitShockedAction(combatant.actor).catch(() => {});
  });
}
