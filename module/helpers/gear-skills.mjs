/**
 * Skills from gear (issue #37; ruled 2026-12-03, docs/release-0.8.7.md):
 * "Gain new Skills via gear with Skill bonuses" (p.58). While a Character
 * wears or holds gear giving Ranks in a Skill it doesn't own
 * (modifiers.mjs gearSkillGrants), a Rank 0 copy of that Skill sits on it,
 * flagged `gearSkill`, so the gear's "+N" makes it a working Skill at Rank
 * N: its Bonuses and Upgrades, rolls, the Attack! button, Party Checks.
 *  - It goes when no worn gear gives it any more (its mark with it), or once
 *    the Character owns the Skill some other way.
 *  - It can be marked. When its own Rank rises above 0 - an Advancement
 *    Check (always a success against Rank 0), a potion, a grant, a GM's
 *    edit - it stops being a copy and stays as the Character's own Skill,
 *    which gear then raises as usual (documents/item.mjs _preUpdate).
 *  - Characters only: what Pet gear does is unclear in the book.
 *  - The user whose change it was makes or removes the copies, one actor at
 *    a time on that client (actor-queue.mjs).
 */
import { gearSkillGrants, slugifySkillName } from "./modifiers.mjs";
import { queueForActor } from "./actor-queue.mjs";
import { isInherentCopy } from "./inherent-copy.mjs";
import { bareSkillLikeData, cleanSkillLikeCopy, findSkillLikeItem } from "./race-class-grants.mjs";
import { formatList } from "./lists.mjs";

const SCOPE = "carl-rpg";

/** The flag on a Skill that is a copy from gear. */
export const GEAR_SKILL_FLAG = "gearSkill";

const SKILL_LIKE = new Set(["skill", "spell", "damageEffect"]);

/**
 * Names (skill-bag keys) found as a Spell or Damage Effect, not a Skill: no
 * copy. Cleared when a world or compendium Skill, Spell or Damage Effect is
 * made, changed or removed (registerGearSkills), as the answer may change.
 */
const notSkills = new Set();

/**
 * Is this a Skill copy from gear? Plain data will do.
 * @param {Item|object|null|undefined} item
 * @returns {boolean}
 */
export function isGearSkillCopy(item) {
  return (
    item?.type === "skill" && !!foundry.utils.getProperty(item, `flags.${SCOPE}.${GEAR_SKILL_FLAG}`)
  );
}

/**
 * For the sheet: each gear copy's id and the names of the gear giving it
 * now ("Enchanted Hockey Pads and Lucky Hat"). A flagged Skill no gear gives
 * isn't listed; on a Character the next sync removes it (one dragged to
 * another crawler goes), on a Mob or Pet it stays as an ordinary Skill.
 * @param {Actor} actor
 * @returns {Record<string, string>}
 */
export function gearSkillSources(actor) {
  const out = {};
  const grants = gearSkillGrants(actor);
  if (!grants.size) return out;
  for (const item of actor.items) {
    if (!isGearSkillCopy(item)) continue;
    const grant = grants.get(slugifySkillName(item.name));
    if (grant) out[item.id] = formatList(grant.gear.map((g) => g.name));
  }
  return out;
}

/**
 * Bring the Character's gear copies in line with what its gear gives: make
 * the missing ones, take away the ones no gear gives (or that it now owns
 * for real). Queued per actor on this client; resolves when done.
 * @param {Actor|null|undefined} actor
 * @returns {Promise<{created: number, deleted: number, error?: unknown}>}
 *   error: a write that failed (logged here too).
 */
export function syncGearSkills(actor) {
  if (actor?.type !== "character" || actor.pack || !actor.isOwner) {
    return Promise.resolve({ created: 0, deleted: 0 });
  }
  return queueForActor(`${actor.uuid}#gearSkills`, () => runSync(actor));
}

/**
 * @param {Actor} actor
 * @returns {Promise<{created: number, deleted: number}>}
 */
async function runSync(actor) {
  const result = { created: 0, deleted: 0 };
  // Deleted while queued.
  if (!actor.isToken && actor.id && !game.actors?.has(actor.id)) return result;
  const grants = gearSkillGrants(actor);
  const owned = new Set();
  for (const item of actor.items) {
    if (SKILL_LIKE.has(item.type) && !isGearSkillCopy(item) && !isInherentCopy(item))
      owned.add(slugifySkillName(item.name));
  }
  const kept = new Set();
  const stale = [];
  for (const copy of actor.items.filter(isGearSkillCopy)) {
    const key = slugifySkillName(copy.name);
    if (!grants.has(key) || owned.has(key) || kept.has(key)) stale.push(copy.id);
    else kept.add(key);
  }
  if (stale.length) {
    try {
      const gone = await actor.deleteEmbeddedDocuments("Item", stale);
      result.deleted = gone.length;
    } catch (err) {
      console.error(`CarlRPG | Removing ${actor.name}'s Skills from gear failed`, err);
      result.error = err;
    }
  }
  const missing = [...grants].filter(
    ([key]) => !owned.has(key) && !kept.has(key) && !notSkills.has(key),
  );
  if (!missing.length) return result;
  const data = [];
  // Only an exact match by Skill slug: a looser one ("Name (Base Skill)"
  // for "Name") would slug differently from the gear's target, so the copy
  // would never get its "+N" and the next sync would replace it.
  const sameKey = (item, key) => !!item && slugifySkillName(item.name) === key;
  for (const [key, { name }] of missing) {
    const skill = await findSkillLikeItem(name, ["skill"]);
    if (!sameKey(skill, key)) {
      // A "+1 Fireball" on gear: Spells come from gear as Inherent Spells.
      const other = await findSkillLikeItem(name, ["spell", "damageEffect"]);
      if (sameKey(other, key)) {
        notSkills.add(key);
        continue;
      }
    }
    const copy = sameKey(skill, key) ? cleanSkillLikeCopy(skill, 0) : bareSkillLikeData(name, 0);
    foundry.utils.setProperty(copy, `flags.${SCOPE}.${GEAR_SKILL_FLAG}`, true);
    data.push(copy);
  }
  // Something else may have made one meanwhile (the await above).
  const now = new Set(
    actor.items
      .filter((i) => SKILL_LIKE.has(i.type) && !isInherentCopy(i))
      .map((i) => slugifySkillName(i.name)),
  );
  const fresh = data.filter((d) => !now.has(slugifySkillName(d.name)));
  if (!fresh.length) return result;
  try {
    const made = await actor.createEmbeddedDocuments("Item", fresh);
    result.created = made.length;
  } catch (err) {
    console.error(`CarlRPG | Adding ${actor.name}'s Skills from gear failed`, err);
    result.error = err;
  }
  return result;
}

/**
 * The update data that ends an item's life as a gear copy, if this change
 * takes its own Rank above 0 (documents/item.mjs _preUpdate). Mutates
 * `changed`.
 * @param {Item} item
 * @param {object} changed  The (expanded) update.
 */
export function keepRaisedGearSkill(item, changed) {
  if (!isGearSkillCopy(item)) return;
  const rank = foundry.utils.getProperty(changed, "system.rank");
  if (!(Number(rank) > 0)) return;
  // Cleared rather than deleted: an operator in _preUpdate's diff isn't
  // needed, and a false flag reads as "not a copy" (isGearSkillCopy).
  foundry.utils.setProperty(changed, `flags.${SCOPE}.${GEAR_SKILL_FLAG}`, false);
}

/** Register the hooks that keep gear copies in step (call once, from init). */
export function registerGearSkills() {
  const mine = (userId) => userId === game.user.id;
  // `carlNoGearSkills`: a write that leaves the copies alone (the
  // migration's test, which needs gear worn without its copy).
  const onItem = (item, options, userId) => {
    const actor = item.parent;
    if (options?.carlNoGearSkills) return;
    if (!mine(userId) || !(actor instanceof Actor) || actor.type !== "character") return;
    if (item.type !== "item" && !SKILL_LIKE.has(item.type)) return;
    void syncGearSkills(actor);
  };
  // A world or compendium Skill-like item: a name cached as "not a Skill"
  // may be one now.
  const onSource = (item) => {
    if (!(item.parent instanceof Actor) && SKILL_LIKE.has(item.type)) notSkills.clear();
  };
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, (item, ...args) => {
      onSource(item);
      onItem(item, args.at(-2), args.at(-1));
    });
  }
  // A Character made with its gear on (a pregen, a duplicate, an import):
  // no item hook fires for embedded items made with it.
  Hooks.on("createActor", (actor, options, userId) => {
    if (mine(userId) && !options?.carlNoGearSkills && actor.type === "character")
      void syncGearSkills(actor);
  });
  // Gear slots, Level (a Bonus's Level gate).
  Hooks.on("updateActor", (actor, changed, options, userId) => {
    if (
      mine(userId) &&
      !options?.carlNoGearSkills &&
      actor.type === "character" &&
      "system" in changed
    )
      void syncGearSkills(actor);
  });
}

/**
 * Re-check every Character's copies: a "+@floor" Bonus changes with the
 * Floor, a world setting no actor hook sees. The active GM only, so the
 * copies aren't made twice (carl-rpg.mjs, the currentFloor setting).
 * @returns {Promise<void>}
 */
export async function syncAllGearSkills() {
  if (!game.users.activeGM?.isSelf) return;
  for (const actor of game.actors ?? []) {
    if (actor.type === "character") await syncGearSkills(actor);
  }
}

/**
 * The 0.8.7 migration: every Character already wearing gear that gives a
 * Skill it lacks gets its copy (the hooks only act on a change).
 * @param {{fail?: (where: string, error: unknown) => void, actors?: Iterable<Actor>}} [context]
 *   actors: these instead of every world Actor (a test).
 * @returns {Promise<{changed: number, errors: number}>}
 */
export async function migrateGearSkills({ fail, actors } = {}) {
  let changed = 0;
  let errors = 0;
  for (const actor of actors ?? game.actors ?? []) {
    if (actor.type !== "character") continue;
    try {
      const { created, error } = await syncGearSkills(actor);
      changed += created;
      if (error) throw error;
    } catch (err) {
      errors += 1;
      console.error(`carl-rpg | 0.8.7 migration: Skills from gear for ${actor.name}`, err);
      fail?.(actor.name, err);
    }
  }
  return { changed, errors };
}
