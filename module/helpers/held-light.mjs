/**
 * Light from what a creature holds (Vision & Light, p.69): a Torch or a
 * Lantern held in a hand, or a toggled Spell like Torch while it's on,
 * lights its holder's tokens. Rulings (2026-11-27):
 *  - Held means lit - there's no lit/unlit switch. A Torch burning out is
 *    the GM's to handle.
 *  - Several held: the largest one counts.
 *  - When nothing lights it any more (put away, dropped, deleted, the Spell
 *    switched off), each token gets back the light it had before - kept in
 *    a flag on the token when the held light first went on - rather than
 *    going dark.
 * The light is the item's `system.light` (data/shared/light.mjs): feet of
 * bright, then feet of dim past that. A token's light counts its dim radius
 * from its center (it's the whole lit circle), so a Torch's 20/20 is a
 * token's bright 20 and dim 40. Scene units are taken to be feet, as the
 * book's distances are.
 *
 * Only the active GM writes the tokens (registerHeldLight's hooks), so a
 * player's own Torch lights their token without them owning the scene.
 */
import { isInHand } from "./gear.mjs";
import { queueOn } from "./actor-queue.mjs";

const SCOPE = "carl-rpg";
/** The token's own light from before a held light went on: {bright, dim}. */
export const PRIOR_LIGHT_FLAG = "priorLight";

/** A light {bright, dim} that gives any light at all. */
const lit = (light) => (Number(light?.bright) || 0) > 0 || (Number(light?.dim) || 0) > 0;

/**
 * The largest of several lights: the widest lit circle (bright + dim), then
 * the most bright. null when none gives light.
 * @param {({bright: number, dim: number}|null|undefined)[]} lights
 * @returns {{bright: number, dim: number}|null}
 */
export function largestLight(lights = []) {
  let best = null;
  for (const light of lights) {
    if (!lit(light)) continue;
    const bright = Number(light.bright) || 0;
    const dim = Number(light.dim) || 0;
    if (
      !best ||
      bright + dim > best.bright + best.dim ||
      (bright + dim === best.bright + best.dim && bright > best.bright)
    )
      best = { bright, dim };
  }
  return best;
}

/**
 * What lights this creature now: gear with a light held in a hand
 * (gear.mjs isInHand - on a creature without hands, equipped), and its
 * toggled Spells with a light that are on.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function lightSources(actor) {
  // A Treasure Chest's Torch is in the chest, not in anyone's hand.
  if (actor?.type === "lootBox") return [];
  return (actor?.items ?? []).filter((item) => {
    if (!lit(item.system?.light)) return false;
    if (item.type === "item") return isInHand(item);
    if (item.type === "spell") return !!item.system.isToggled && !!item.system.active;
    return false;
  });
}

/**
 * The light this creature's held gear and active Spells give it, or null.
 * @param {Actor} actor
 * @returns {{bright: number, dim: number}|null}
 */
export function heldLight(actor) {
  return largestLight(lightSources(actor).map((item) => item.system.light));
}

/**
 * A light in feet as a token's light radii (both from its center).
 * @param {{bright: number, dim: number}} light
 * @returns {{bright: number, dim: number}}
 */
export function tokenLightFor(light) {
  const bright = Number(light?.bright) || 0;
  return { bright, dim: bright + (Number(light?.dim) || 0) };
}

/**
 * The tokens an actor's held light may have changed on: an unlinked token's
 * own actor, just that token; a world actor, every token of it on every
 * scene - its linked ones, and its unlinked ones too, which share its Items
 * unless they've changed their own. Each token is lit from its own actor's
 * Items (syncTokenLight), so an unlinked one that put the Torch away stays
 * dark.
 * @param {Actor} actor
 * @returns {TokenDocument[]}
 */
function tokensOf(actor) {
  if (!actor) return [];
  if (actor.isToken) return actor.token ? [actor.token] : [];
  return actor.getDependentTokens?.() ?? [];
}

const tokenQueues = new Map();

/**
 * Bring one token's light in line with its actor's held light: lit (its
 * own light kept in a flag, the first time) or back to what it was.
 * Nothing is written when it already matches.
 * @param {TokenDocument} token
 * @returns {Promise<void>}
 */
export function syncTokenLight(token) {
  if (!token?.uuid) return Promise.resolve();
  return queueOn(tokenQueues, token.uuid, async () => {
    if (!token.parent?.tokens?.get(token.id)) return;
    const light = heldLight(token.actor);
    const prior = token.getFlag(SCOPE, PRIOR_LIGHT_FLAG);
    if (light) {
      const want = tokenLightFor(light);
      const update = {};
      if (!prior)
        update[`flags.${SCOPE}.${PRIOR_LIGHT_FLAG}`] = {
          bright: token.light.bright,
          dim: token.light.dim,
        };
      if (token.light.bright !== want.bright) update["light.bright"] = want.bright;
      if (token.light.dim !== want.dim) update["light.dim"] = want.dim;
      if (Object.keys(update).length) await token.update(update);
    } else if (prior) {
      const { ForcedDeletion } = foundry.data.operators;
      await token.update({
        "light.bright": Number(prior.bright) || 0,
        "light.dim": Number(prior.dim) || 0,
        flags: { [SCOPE]: { [PRIOR_LIGHT_FLAG]: new ForcedDeletion() } },
      });
    }
  });
}

/**
 * Bring every token of an actor in line with its held light.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
export async function syncActorLight(actor) {
  await Promise.all(tokensOf(actor).map((token) => syncTokenLight(token)));
}

/**
 * The active GM keeps tokens lit by what their creatures hold: on gear or a
 * Spell being added, changed (equipped, moved, its light, switched on or
 * off) or removed, a creature's hands changing, and a token being placed.
 * Register once, from the `ready` hook.
 */
export function registerHeldLight() {
  const isActiveGM = () => !!game.users.activeGM?.isSelf;
  const onItem = (item) => {
    if (!isActiveGM() || !(item.parent instanceof Actor)) return;
    if (item.type !== "item" && item.type !== "spell") return;
    void syncActorLight(item.parent);
  };
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, onItem);
  Hooks.on("updateActor", (actor, changes) => {
    if (!isActiveGM() || !foundry.utils.hasProperty(changes, "system.gearSlots")) return;
    void syncActorLight(actor);
  });
  Hooks.on("createToken", (token) => {
    if (isActiveGM()) void syncTokenLight(token);
  });
}
