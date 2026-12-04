/**
 * Lists a person reads ("Bleeding, Stunned, and Poisoned"), through
 * Foundry's list formatter: the game language's own "and"/"or" and its
 * comma rule (the Oxford comma in English), never a hand-built join.
 */

/**
 * Join items into a list in words. Empty and nullish items are dropped.
 * @param {Iterable<*>} items
 * @param {{type?: "conjunction"|"disjunction"|"unit", style?: "long"|"short"|"narrow"}} [options]
 *   type: "and" (conjunction) or "or" (disjunction).
 * @returns {string}  "" when there are none.
 */
export function formatList(items, { type = "conjunction", style = "long" } = {}) {
  const list = [...(items ?? [])]
    .filter((item) => item !== null && item !== undefined && item !== "")
    .map(String);
  return list.length ? game.i18n.getListFormatter({ style, type }).format(list) : "";
}
