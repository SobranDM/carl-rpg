/**
 * A Pet's and a Vehicle's AI Text (0.9.1): what the HUD shows a crawler who
 * looks at one, in the novels' layout (docs/release-0.9.1.md), then the
 * flavor the GM writes in its own AI Text box (system.aiText).
 *  - A Pet: its name, species and Level on one line, then whose pet it is
 *    (Books 5 and 7), or that it isn't bonded with a crawler (Book 1's Mongo,
 *    Book 7's Tummy Acher). Our crawlers have no dungeon titles, so the
 *    owner is "Crawler <name>". A mount or a minion is a Pet like any other.
 *  - A Vehicle: its model, its own name if it has one, then "Contraption"
 *    (Book 1's Goblin Murder Dozer; Book 4's The Royal Chariot).
 */

/** Text for one part of a header line: trimmed, without its own last period. */
function part(text) {
  return String(text ?? "")
    .trim()
    .replace(/\.+$/, "");
}

/**
 * The lines, then the GM's flavor text (raw HTML, as a Mob's).
 * @param {string[]} lines  Trusted HTML, one paragraph each.
 * @param {string} flavor
 * @returns {string}
 */
function withFlavor(lines, flavor) {
  const html = String(flavor ?? "");
  const hasFlavor = !!html.replace(/<[^>]*>|&nbsp;|\s/g, "");
  return lines.map((line) => `<p>${line}</p>`).join("") + (hasFlavor ? html : "");
}

/**
 * A Pet's AI Text, or "" for none.
 * @param {Actor} actor
 * @returns {string}  HTML.
 */
export function petAiText(actor) {
  if (actor?.type !== "pet") return "";
  const sys = actor.system;
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const name = esc(part(actor.name));
  const species = esc(part(sys.creatureType));
  const level = sys.attributes?.level?.value ?? 1;
  const owner = sys.ownerId ? game.actors?.get(sys.ownerId) : null;
  return withFlavor(
    [
      species
        ? i18n.format("CARLRPG.AiText.Pet.Header", { name, species, level })
        : i18n.format("CARLRPG.AiText.Pet.HeaderNoSpecies", { name, level }),
      owner
        ? i18n.format("CARLRPG.AiText.Pet.Owner", { owner: esc(part(owner.name)) })
        : i18n.localize("CARLRPG.AiText.Pet.Unbonded"),
    ],
    sys.aiText,
  );
}

/**
 * A Vehicle's AI Text, or "" for none.
 * @param {Actor} actor
 * @returns {string}  HTML.
 */
export function vehicleAiText(actor) {
  if (actor?.type !== "vehicle") return "";
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const name = part(actor.name);
  const model = part(actor.system.model);
  // A Vehicle named for its model has one name, not the same one twice.
  const sameName = !model || !name || model.toLocaleLowerCase() === name.toLocaleLowerCase();
  return withFlavor(
    [
      sameName
        ? i18n.format("CARLRPG.AiText.Vehicle.HeaderNoModel", { name: esc(name || model) })
        : i18n.format("CARLRPG.AiText.Vehicle.Header", { model: esc(model), name: esc(name) }),
    ],
    actor.system.aiText,
  );
}
