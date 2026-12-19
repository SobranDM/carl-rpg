/**
 * The Game Paused banner (0.9.2): Princess Donut on her pillow, from the
 * GM's own Core Rulebook (pdf-import/pause-art.mjs saves her to the Data
 * folder), with "Paused" laid over her, the two pulsing slowly larger and
 * smaller together rather than spinning (src/scss/components/
 * _game-pause.scss). Nothing of the book ships with the system: until the
 * Core Rulebook is imported, or if the saved file is gone, it is Foundry's
 * own banner, unchanged.
 */

import { PAUSE_ART_SETTING } from "../pdf-import/pause-art.mjs";

export default class CarlRPGGamePause extends foundry.applications.ui.GamePause {
  /** The art's path, or "" for Foundry's banner. */
  static get art() {
    return game.settings.get("carl-rpg", PAUSE_ART_SETTING) ?? "";
  }

  // A saved file that failed to load: Foundry's banner instead, until reload.
  #missing = "";

  /** Try the saved art again (a new import, or a new setting) and redraw. */
  retryArt() {
    this.#missing = "";
    return this.render();
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const art = CarlRPGGamePause.art;
    if (!art || art === this.#missing) return context;
    return {
      ...context,
      icon: art,
      text: game.i18n.localize("CARLRPG.Pause.Text"),
      spin: false,
      donut: true,
    };
  }

  /**
   * Donut and her caption in one box, so the words sit on the picture and
   * the two pulse as one.
   * @override
   */
  async _renderHTML(context, options) {
    const parts = await super._renderHTML(context, options);
    if (!context.donut) return parts;
    const [img, caption] = parts;
    img.alt = "";
    img.addEventListener("error", () => {
      this.#missing = context.icon;
      this.render();
    });
    const stack = document.createElement("div");
    stack.className = "carl-pause";
    stack.append(img, caption);
    return [stack];
  }

  /** @override */
  _replaceHTML(result, content, options) {
    super._replaceHTML(result, content, options);
    content.classList.toggle(
      "carl-pause-banner",
      result.length === 1 && !!result[0].classList?.contains("carl-pause"),
    );
  }
}
