import { areaSpecOf, describeArea } from "./area-spec.mjs";
import { normalizeDamageType } from "./damage-types.mjs";
import { effectiveRank, sameSkillName } from "./modifiers.mjs";
import { buildScrollCast } from "./scroll-cast.mjs";

/**
 * Thrown explosives (docs/area-templates.md ruling 18): dynamite and the
 * like are thrown with the Throwing Skill (STR, p.200): "Your explosives
 * Skill is not used when attacking with a thrown explosive" (p.183). The
 * damage and area are the explosive's; the miss scatters (Figure 3).
 *
 * The Attack is made with a stand-in for the thrower's Throwing Skill that
 * carries them, built like a Scroll's Spell (helpers/scroll-cast.mjs) and
 * passed to rollAttack as its `castAs`.
 */

/** HTML to plain text. */
const plain = (text) =>
  String(text ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const DAMAGE = /(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+([A-Za-z]+)/g;

/**
 * What a consumable explodes for, read from its description: "1d6
 * Bludgeoning damage, 0ft Blast radius +5ft Splash", "3d6 Piercing, +10ft
 * Splash". Null when it isn't one (no dice with a damage type, or no area).
 * @param {Item|{type: string, system: object}} item
 * @returns {{damage: string, damageType: string, spec: object, areaText: string}|null}
 */
export function explosiveOf(item) {
  // Not a Scroll or potion that names an area: those are cast or drunk.
  if (item?.type !== "item" || item.system?.consumable?.kind !== "other") return null;
  const text = plain(item.system.description);
  let damage = null;
  for (const m of text.matchAll(DAMAGE)) {
    const type = normalizeDamageType(m[2]);
    if (type) {
      damage = { damage: m[1].replace(/\s+/g, ""), damageType: type };
      break;
    }
  }
  if (!damage) return null;
  // A Splash alone ("+10ft Splash") is a 0ft Blast with Splash, as on an Attack.
  const spec = areaSpecOf({ description: text }) ?? areaSpecOf({ upgrades: [text] });
  if (!spec) return null;
  return { ...damage, spec, areaText: describeArea(spec) };
}

/**
 * The thrower's Throwing Skill (the book's, by name), or null.
 * @param {Actor} actor
 * @returns {Item|null}
 */
export function throwingSkillOf(actor) {
  return actor?.items?.find((i) => i.type === "skill" && sameSkillName(i.name, "Throwing")) ?? null;
}

/**
 * How far the thrower can throw, in feet: STR x10, x20 from Throwing Rank 15
 * (p.200).
 * @param {Actor} actor
 * @param {number} rank  Their Throwing Rank.
 * @returns {number}
 */
export function throwRange(actor, rank) {
  const str = actor?.system?.stats?.str;
  const score = Number(str?.effective ?? str?.value) || 1;
  return score * (rank >= 15 ? 20 : 10);
}

/**
 * The stand-in Skill and its `castAs` for throwing an explosive: the
 * thrower's Throwing (untrained, Rank 0, without it), an Attack with the
 * explosive's damage, area, and name, at their throwing range.
 * @param {Actor} actor
 * @param {Item} item  The explosive.
 * @returns {{item: Item, castAs: object}|null}  null: not an explosive.
 */
export function buildThrow(actor, item) {
  const explosive = explosiveOf(item);
  if (!explosive) return null;
  const skill = throwingSkillOf(actor);
  const rank = skill ? effectiveRank(skill) : 0;
  const base = skill
    ? skill.toObject()
    : { name: "Throwing", type: "skill", system: { governingStat: "str", upgrades: [] } };
  const scatter = game.i18n.localize("CARLRPG.Thrown.Scatter");
  const data = foundry.utils.mergeObject(
    base,
    {
      name: game.i18n.format("CARLRPG.Thrown.Name", { item: item.name }),
      img: item.img,
      system: {
        category: "attack",
        attackType: "ranged",
        governingStat: "str",
        range: `${throwRange(actor, rank)} feet`,
        areaOverride: "",
        noWeapon: true,
        baseDamage: { dice: explosive.damage, stat: "", damageType: explosive.damageType },
        // The area first (read before the rest), then the miss: Figure 3.
        description: `<p>${explosive.areaText}.</p><p>${scatter}</p>`,
      },
      flags: { "carl-rpg": { thrownItemId: item.id } },
    },
    { inplace: false },
  );
  return buildScrollCast(actor, data, rank);
}
