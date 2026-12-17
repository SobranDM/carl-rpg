/**
 * A Skill's Advancement Gate (CONFIG.CARLRPG.advancementGates) read from its
 * printed Limitation. No imports and no Foundry globals, so the Node tools
 * can use it too.
 *
 * The grinding errata (ruled 2026-12-17, docs/release-0.8.10.md): "Ranks in
 * this Skill only increase by magical means" keeps a Skill from advancing
 * through use - marking or grinding - either for the whole Skill
 * (Determine Value) or past a Rank (Cockroach: "Mark the skill for
 * advancement until you reach Rank 5. After that, Ranks in this Skill only
 * increase by magical means and training"). A Skill whose Rank rises only
 * by its own rule is closed too (Character Actor: "Rank increases by 1 when
 * descending to a new floor only"; ruled 2026-12-17).
 */

const MAGICAL_MEANS =
  /only\s+(?:increase|advance)s?\s+(?:in\s+rank\s+)?(?:by|via|through)\s+magical\s+means/i;
// "Rank increases by 1 when ... only" - the Rank itself rising by its own
// rule, not "each Rank increases the damage ... only against Undead".
const OWN_RULE_ONLY = /\brank\s+increases\s+by\s+\d+\s+when\b[^.]*\bonly\b/i;
const UNTIL_RANK = /until\s+(?:you\s+)?reach\s+rank\s+(\d+)/i;

/**
 * The gate a Limitation's text asks for, or "" when it says nothing about
 * magical means or a Rank that rises only by the Skill's own rule.
 * @param {string} text  The Limitation (plain text or HTML).
 * @returns {""|"magic-only"|"passive-until-5"}
 */
export function gateFromLimitation(text) {
  const plain = String(text ?? "").replace(/<[^>]*>/g, " ");
  if (!MAGICAL_MEANS.test(plain)) return OWN_RULE_ONLY.test(plain) ? "magic-only" : "";
  const until = plain.match(UNTIL_RANK);
  return until && Number(until[1]) === 5 ? "passive-until-5" : "magic-only";
}
