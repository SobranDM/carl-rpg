/**
 * The Skills tab's Untrained Check button (0.8.10): "You can attempt to use
 * Skills untrained" (p.58) - any Utility Skill the crawler doesn't have,
 * rolled at Rank 0 with Disadvantage through a stand-in copy that isn't
 * added to the sheet (race-class-grants.mjs skillOrUntrainedCopy). On the
 * Tutorial Floors trying it gains the Skill (CarlDice.learnByUse).
 *
 * Not offered: a Passive Skill ("cannot be attempted untrained", p.58) -
 * the Passive category, or a Utility Skill marked Passive (Acute Ears,
 * Catcher: it can't be Checked at all, dice.mjs skillCheckRefused) - an
 * Attack Skill (the Attack! button offers those untrained, with the weapon
 * they need), a Skill only a Race, Class, item, or potion gives (Backfire,
 * Cockroach: advancement-gate.mjs learnedOnlyByGrant), and a Skill already
 * on the sheet, even at Rank 0 (rolled from its own row). Ruled 2026-12-17,
 * docs/release-0.8.10.md.
 */
import { matchCandidates } from "../pdf-import/importer.mjs";
import { findOwnedSkillLike } from "./race-class-grants.mjs";
import { slugifySkillName } from "./modifiers.mjs";
import { learnedOnlyByGrant } from "./advancement-gate.mjs";

/**
 * The Skills an Untrained Check offers this crawler: every Utility Skill in
 * the compendiums and the Items directory (as findSkillLikeItem searches
 * them), one per name, that the crawler doesn't own. Where a name has
 * copies in several places, the best one (the one findSkillLikeItem would
 * roll, compendium-match.mjs buildMatcher's order) decides whether it's
 * offered.
 * @param {Actor} actor
 * @returns {Promise<{id: string, name: string}[]>}  id: the name's slug.
 *   Sorted by name.
 */
export async function untrainedCheckChoices(actor) {
  const seen = new Set();
  const choices = [];
  const ranked = (await matchCandidates(null))
    .filter((c) => c.type === "skill")
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.tier - b.c.tier || (a.c.order ?? 0) - (b.c.order ?? 0) || a.i - b.i)
    .map(({ c }) => c);
  for (const candidate of ranked) {
    const id = slugifySkillName(candidate.name);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (candidate.category !== "utility" || candidate.passive) continue;
    // Only from a Race, Class, item, or potion (Backfire, Cockroach...).
    if (learnedOnlyByGrant(candidate.limitations)) continue;
    if (findOwnedSkillLike(actor, candidate.name, ["skill"])) continue;
    choices.push({ id, name: candidate.name });
  }
  return choices.sort((a, b) =>
    a.name.localeCompare(b.name, game.i18n.lang, { sensitivity: "base" }),
  );
}
