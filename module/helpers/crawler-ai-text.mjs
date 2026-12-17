/**
 * A crawler's AI Text: what the HUD shows another crawler who looks at them
 * (0.8.10). As the novels print it (Book 2's Katia: `Crawler #9,077,265.
 * "Katia Grim."`, then Level, Race and Class, one to a line), with the kills
 * by their name (p.17, Table 1): a skull per crawler killed - a large one
 * for each ten ("one large skull and three smaller skulls ... thirteen",
 * Book 2) - a golden skull per leaderboard crawler, a large one for each
 * ten of those too, and a star per Boss. Large before small, gold before
 * white, then the stars (the user, 2026-12-17).
 *
 * No Race yet is Human, and no Class "Not yet assigned", as the Floor 1
 * crawlers in Book 1 show (the rulebook's "from the Third Floor" is when
 * there's a Class to see). A character who isn't really a crawler (left
 * out of the Achievements window, issue #18) has none. Ruled 2026-12-17,
 * docs/release-0.8.10.md.
 */

/** More of one icon than this shows as one icon and a count. */
export const KILL_ICON_LIMIT = 10;

/**
 * The kill icons by a crawler's name, as HTML.
 * @param {{skulls?: number, goldSkulls?: number, bosses?: number}} [kills]
 * @returns {string}  Empty for none.
 */
export function killIconsHtml(kills = {}) {
  const count = (n) => Math.max(0, Math.floor(Number(n) || 0));
  const white = count(kills.skulls);
  const gold = count(kills.goldSkulls);
  const parts = [
    iconRun("fa-skull carl-ai-skull is-large is-gold", Math.floor(gold / 10)),
    iconRun("fa-skull carl-ai-skull is-large", Math.floor(white / 10)),
    iconRun("fa-skull carl-ai-skull is-gold", gold % 10),
    iconRun("fa-skull carl-ai-skull", white % 10),
    iconRun("fa-star carl-ai-star", count(kills.bosses)),
  ].filter(Boolean);
  return parts.length ? `<span class="carl-ai-kills">${parts.join("")}</span>` : "";
}

/**
 * One kind of icon, `n` times - or once and "×n" past the limit.
 * @param {string} classes
 * @param {number} n
 * @returns {string}
 */
function iconRun(classes, n) {
  if (!n) return "";
  const icon = `<i class="fa-solid ${classes}" aria-hidden="true"></i>`;
  if (n > KILL_ICON_LIMIT) return `${icon}<span class="carl-ai-kill-count">×${n}</span>`;
  return icon.repeat(n);
}

/**
 * A crawler number as the HUD prints it: digits grouped ("9,077,265");
 * anything else as typed.
 * @param {string} number
 * @returns {string}
 */
export function formatCrawlerNumber(number) {
  const text = String(number ?? "").trim();
  return /^\d+$/.test(text) ? Number(text).toLocaleString("en-US") : text;
}

/**
 * A Character's AI Text, or "" for none.
 * @param {Actor} actor
 * @returns {string}  HTML.
 */
export function crawlerAiText(actor) {
  if (actor?.type !== "character") return "";
  const sys = actor.system;
  if (sys.details?.hideFromAchievements) return "";
  const i18n = game.i18n;
  const esc = foundry.utils.escapeHTML;
  const itemName = (id) => (id ? actor.items.get(id)?.name : "") || "";
  const number = formatCrawlerNumber(sys.details?.crawlerNumber);
  const name = i18n.format("CARLRPG.AiText.Crawler.Name", { name: esc(actor.name) });
  const head = number
    ? i18n.format("CARLRPG.AiText.Crawler.Numbered", { number: esc(number), name })
    : name;
  const kills = killIconsHtml(sys.details?.kills);
  const lines = [
    `${head}${kills ? ` ${kills}` : ""}`,
    i18n.format("CARLRPG.AiText.Crawler.Level", {
      level: sys.attributes?.level?.value ?? 1,
    }),
    i18n.format("CARLRPG.AiText.Crawler.Race", {
      race: esc(itemName(sys.race) || i18n.localize("CARLRPG.AiText.Crawler.Human")),
    }),
    i18n.format("CARLRPG.AiText.Crawler.Class", {
      class: esc(itemName(sys.class) || i18n.localize("CARLRPG.AiText.Crawler.NoClass")),
    }),
  ];
  return lines.map((line) => `<p>${line}</p>`).join("");
}
