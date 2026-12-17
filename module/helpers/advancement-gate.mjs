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

// Who may learn it at all: "This Limited Skill can only be learned via a
// Race, Class, or item", "Compensated Anarchist Class Only", "only available
// to cat-based Races", "Usable only by animals", "Only acquired via an Earth
// Hobby Potion" - not how it's used ("used only in conjunction with Ranged
// Attacks", "only once per combat").
const LEARNED_ONLY_BY_GRANT =
  /\blimited\s+skill\b|\bclass\s+only\b|can\s+only\s+be\s+learned|\bonly\s+(?:acquired|available)\b|usable\s+only\s+by\b/i;

/**
 * Does a Limitation keep a Skill from anyone it wasn't granted to (a Race,
 * Class, item, or potion)? Such a Skill can't be tried untrained, so it
 * can't be learned that way either (the Untrained Check; ruled 2026-12-17).
 * @param {string} text  The Limitation (plain text or HTML).
 * @returns {boolean}
 */
export function learnedOnlyByGrant(text) {
  return LEARNED_ONLY_BY_GRANT.test(String(text ?? "").replace(/<[^>]*>/g, " "));
}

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
