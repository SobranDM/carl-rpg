/**
 * Size on an Attack (Size, p.85; Table 9, p.92): a crawler rolls an Attack
 * Skill Check with Advantage against a target 4 or more size classes
 * larger, and with Disadvantage against one 4 or more smaller - and when
 * that Disadvantaged Attack is a Melee one that hits, the bigger attacker
 * adds their own size value to the damage.
 *
 * Rulings (2026-11-27):
 *  - Crawlers and their Pets only (rollsLikeCrawler); a Mob's Attack never
 *    rolls a d20 and gets nothing from this.
 *  - With several targets it counts only when every target gives the same
 *    result (all Advantage, or all Disadvantage); otherwise none applies and
 *    the roll dialog says why.
 *  - It's a pre-ticked row in the roll dialog (a DebuffRow, as a Held
 *    target's Advantage is - helpers/debuff-effects.mjs), so it can be
 *    unticked; unticking it drops the damage too.
 *  - Melee: an Attack whose range is 10ft or less, so reach weapons
 *    (Polearm, Quarterstaff, Lance) count.
 */
import { rollsLikeCrawler } from "./actor-kinds.mjs";

/** Size classes apart before size matters (p.85). */
export const SIZE_GAP = 4;

/** The longest range that still counts as a Melee Attack, in feet (ruled 2026-11-27). */
export const MELEE_MAX_FEET = 10;

/**
 * A creature's size value (Table 9, 1-8): a Character's details.size, any
 * other actor's system.size. null when it has none (a Mob's is optional).
 * @param {Actor|{type?: string, system?: object}|null|undefined} actor
 * @returns {number|null}
 */
export function creatureSize(actor) {
  if (!actor) return null;
  const raw = actor.type === "character" ? actor.system?.details?.size : actor.system?.size;
  if (raw === null || raw === undefined || raw === "") return null;
  const size = Number(raw);
  return Number.isInteger(size) && size >= 1 ? size : null;
}

/**
 * What size does to one Attack: "advantage" against a target 4+ classes
 * larger, "disadvantage" against one 4+ smaller, else null (also when
 * either size isn't known).
 * @param {number|null} attackerSize
 * @param {number|null} targetSize
 * @returns {"advantage"|"disadvantage"|null}
 */
export function sizeComparison(attackerSize, targetSize) {
  if (!Number.isFinite(attackerSize) || !Number.isFinite(targetSize)) return null;
  const gap = targetSize - attackerSize;
  if (gap >= SIZE_GAP) return "advantage";
  if (gap <= -SIZE_GAP) return "disadvantage";
  return null;
}

/**
 * The size result for an Attack at several targets: the one result they
 * all give, or none - `mixed` when they disagree (ruled 2026-11-27).
 * `unknown` when they'd agree but for a target whose size isn't set (ruled
 * 2026-12-02: still none, and the dialog says that's why).
 * @param {number|null} attackerSize
 * @param {(number|null)[]} targetSizes
 * @returns {{result: "advantage"|"disadvantage"|null, mixed: boolean, unknown: boolean}}
 */
export function sizeResultForTargets(attackerSize, targetSizes = []) {
  if (!targetSizes.length) return { result: null, mixed: false, unknown: false };
  const results = targetSizes.map((size) => sizeComparison(attackerSize, size));
  if (results.every((r) => r === results[0]))
    return { result: results[0], mixed: false, unknown: false };
  const known = results.filter((_r, i) => Number.isFinite(targetSizes[i]));
  const unknown = known.length < results.length && known.every((r) => r === known[0]);
  return { result: null, mixed: true, unknown };
}

/**
 * Whether an Attack Skill or Spell is a Melee Attack: its range is 10ft or
 * less (ruled 2026-11-27). The book's melee weapons leave Range blank (a
 * Skill marked Melee) and its reach weapons say "10 feet"; "Touch",
 * "Melee" or "Reach" count too. Any other range ("Self", "Sight") doesn't,
 * nor does an area ("5ft Burst radius", "10ft Cone"), or a Spell with no
 * Range (ruled 2026-12-02).
 * @param {Item|{type?: string, system?: object}|null|undefined} item
 * @returns {boolean}
 */
export function isMeleeAttack(item) {
  const sys = item?.system ?? {};
  const range = String(sys.range ?? "")
    .toLowerCase()
    .trim();
  if (/\b(cone|burst|line|radius|sphere|cube|aura|emanation)\b/.test(range)) return false;
  const feet = Number(
    range.match(/(\d+)\s*(?:ft\b|feet\b|foot\b|')/)?.[1] ?? range.match(/^\d+$/)?.[0],
  );
  if (Number.isFinite(feet)) return feet <= MELEE_MAX_FEET;
  if (/\b(melee|touch|reach|adjacent)\b/.test(range)) return true;
  if (!range) return item?.type !== "spell" && sys.attackType !== "ranged";
  return false;
}

/**
 * The roll dialog's size row for a crawler's (or Pet's) Attack, and the
 * dialog note when the targets disagree.
 * @param {Actor} actor  The attacker.
 * @param {{actor?: Actor}[]} targets  The targeted tokens.
 * @param {Item} skillItem  The Attack Skill or Spell.
 * @returns {{rows: object[], note: string}}  rows: 0 or 1 DebuffRow, marked `size`.
 */
export function sizeAttackRows(actor, targets, skillItem) {
  if (!rollsLikeCrawler(actor) || !targets?.length) return { rows: [], note: "" };
  const attackerSize = creatureSize(actor);
  const { result, mixed, unknown } = sizeResultForTargets(
    attackerSize,
    targets.map((t) => creatureSize(t?.actor)),
  );
  if (mixed) {
    const note = unknown ? "CARLRPG.SizeAttack.UnknownNote" : "CARLRPG.SizeAttack.MixedNote";
    return { rows: [], note: game.i18n.localize(note) };
  }
  if (!result) return { rows: [], note: "" };
  const melee = result === "disadvantage" && isMeleeAttack(skillItem);
  const key = result === "advantage" ? "Larger" : melee ? "SmallerMelee" : "Smaller";
  return {
    rows: [
      {
        id: `size-${result}`,
        key: "size",
        conditionId: null,
        kind: result,
        value: 0,
        defaultOn: true,
        consume: false,
        // Not a Debuff: kept out of the card's "Debuffs:" line (sizeNote).
        size: true,
        label: game.i18n.format(`CARLRPG.SizeAttack.${key}`, { size: attackerSize }),
      },
    ],
    note: "",
  };
}

/**
 * The size value a Melee Attack adds to its damage: the attacker's own size
 * when the size Disadvantage row was applied (left ticked) and the Attack
 * is Melee, else 0. Damage only lands on a hit, so "hits" needs no check.
 * @param {Actor} actor
 * @param {Item} skillItem
 * @param {object[]} appliedRows  The roller rows the roll applied.
 * @returns {number}
 */
export function sizeDamageBonus(actor, skillItem, appliedRows = []) {
  const row = appliedRows.find((r) => r.size && r.kind === "disadvantage");
  if (!row || !isMeleeAttack(skillItem)) return 0;
  return creatureSize(actor) ?? 0;
}

/**
 * The Attack card's line for an applied size row, e.g. "Size: Target 4+
 * sizes larger (Advantage)". "" when none applied.
 * @param {Array<object & {detail?: string}>} appliedRows  Decorated rows the roll applied.
 * @returns {string}  Trusted HTML.
 */
export function sizeNote(appliedRows = []) {
  const row = appliedRows.find((r) => r.size);
  if (!row) return "";
  const esc = foundry.utils.escapeHTML;
  const title = game.i18n.localize("CARLRPG.SizeAttack.NoteTitle");
  const detail = row.detail ? ` (${esc(row.detail)})` : "";
  return `<p class="carl-debuff-note carl-size-note"><i class="fas fa-up-right-and-down-left-from-center" aria-hidden="true"></i> ${esc(title)}: ${esc(row.label)}${detail}</p>`;
}
