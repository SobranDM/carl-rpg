/**
 * When a drawn area goes away (docs/area-templates.md ruling 10): "at the
 * end of the round, or when combat ends, whichever comes first. Outside a
 * fight: once the Attack card's damage is all applied." Each drawing is
 * stamped with the fight and round it was drawn in (area-template.mjs
 * drawArea, by fights.mjs fightStamp). The active GM's client erases it:
 *  - in a fight: once the fight's round moves past it, or the fight is
 *    deleted (ending a fight deletes it);
 *  - outside one: once every row of its Attack card is resolved (applied,
 *    missed, or Evaded - rowResolved). A card with nothing to apply keeps
 *    its drawing until the card is deleted;
 *  - either way: when its card is deleted.
 */
import { rowResolved } from "./attack-targets.mjs";
import { eraseArea } from "./area-template.mjs";

const SCOPE = "carl-rpg";

/**
 * Every drawn area on every scene, with its stamp.
 * @returns {{scene: Scene, region: RegionDocument, area: object}[]}
 */
function drawnAreas() {
  return game.scenes.contents.flatMap((scene) =>
    scene.regions.contents.flatMap((region) => {
      const area = region.getFlag(SCOPE, "area");
      return area ? [{ scene, region, area }] : [];
    }),
  );
}

/**
 * Erase these drawings, scene by scene.
 * @param {{scene: Scene, region: RegionDocument}[]} entries
 */
async function eraseEntries(entries) {
  const byScene = new Map();
  for (const { scene, region } of entries) {
    if (!byScene.has(scene)) byScene.set(scene, []);
    byScene.get(scene).push(region.id);
  }
  for (const [scene, ids] of byScene) await eraseArea(scene, ids);
}

/**
 * A fight's drawings from before this round (all of them once it's gone).
 * @param {string} combatId
 * @param {number} [round]  Erase those drawn before it; omitted: all.
 * @returns {Promise<void>}
 */
export async function eraseFightAreas(combatId, round = Infinity) {
  await eraseEntries(
    drawnAreas().filter((e) => e.area.combatId === combatId && (e.area.round ?? 0) < round),
  );
}

/**
 * A card's drawing, when the card's Attack is over outside a fight: every
 * row resolved. Drawings stamped with a fight wait for its round's end.
 * @param {ChatMessage} message
 * @param {{force?: boolean}} [options]  force: the card is gone - erase it
 *   whatever its rows say, in a fight or not.
 * @returns {Promise<void>}
 */
export async function eraseCardArea(message, { force = false } = {}) {
  const area = message.getFlag(SCOPE, "area");
  if (!area?.regionIds?.length) return;
  const scene = game.scenes.get(area.sceneId);
  if (!scene) return;
  const regions = area.regionIds.map((id) => scene.regions.get(id)).filter(Boolean);
  if (!regions.length) return;
  if (!force) {
    if (regions.some((r) => r.getFlag(SCOPE, "area")?.combatId)) return;
    const rows = Object.values(message.getFlag(SCOPE, "targetRows") ?? {}).filter(
      (row) => !row.replaced,
    );
    const isArea = !!message.getFlag(SCOPE, "isArea");
    if (!rows.length || !rows.every((row) => rowResolved(row, isArea))) return;
  }
  await eraseArea(
    scene,
    regions.map((r) => r.id),
  );
}

/** Register the active GM's hooks (call once, from init). */
export function registerAreaCleanup() {
  const isGM = () => !!game.users.activeGM?.isSelf;
  const warn = (err) => console.warn("CarlRPG | Could not clear an area", err);
  Hooks.on("updateCombat", (combat, changes) => {
    if (!isGM() || !("round" in changes)) return;
    void eraseFightAreas(combat.id, combat.round).catch(warn);
  });
  Hooks.on("deleteCombat", (combat) => {
    if (!isGM()) return;
    void eraseFightAreas(combat.id).catch(warn);
  });
  Hooks.on("updateChatMessage", (message, changes) => {
    if (!isGM() || !foundry.utils.hasProperty(changes, `flags.${SCOPE}.targetRows`)) return;
    void eraseCardArea(message).catch(warn);
  });
  Hooks.on("deleteChatMessage", (message) => {
    if (!isGM()) return;
    void eraseCardArea(message, { force: true }).catch(warn);
  });
}
