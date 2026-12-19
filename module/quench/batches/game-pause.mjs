import CarlRPGGamePause from "../../apps/game-pause.mjs";
import {
  announcePauseArt,
  MIGRATIONS,
  migrationPlan,
  PAUSE_ART_NOTICE_ID,
} from "../../helpers/migration.mjs";
import { PAUSE_ART_SETTING } from "../../pdf-import/pause-art.mjs";
import { useQuenchTimeout, waitFor, withSetting } from "../helpers.mjs";

// Stand-in art: one of Foundry's own icons, never a rulebook's.
const STAND_IN = "icons/svg/mystery-man.svg";

/**
 * The Game Paused banner (0.9.2, apps/game-pause.mjs): Foundry's own until
 * the Core Rulebook's Princess Donut is imported (pdf-import/pause-art.mjs),
 * then her with "Paused" over her, pulsing, not spinning. Reads and redraws
 * the banner; never pauses or unpauses the game. Leaves the world's art
 * setting as it found it.
 */
export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.game-pause",
    (context) => {
      const { describe, it, assert, after } = context;

      describe("The Game Paused banner", function () {
        useQuenchTimeout(this);
        after(async () => ui.pause.render());

        const parts = () => {
          const el = ui.pause.element;
          return {
            el,
            stack: el.querySelector(":scope > .carl-pause"),
            img: el.querySelector("img"),
            caption: el.querySelector("figcaption"),
          };
        };

        it("is the system's", function () {
          assert.equal(CONFIG.ui.pause, CarlRPGGamePause);
          assert.instanceOf(ui.pause, CarlRPGGamePause);
        });

        it("is Foundry's own, spinning, without the imported art", async function () {
          await withSetting(PAUSE_ART_SETTING, "", async () => {
            await ui.pause.render();
            const { el, stack, img, caption } = parts();
            assert.isNull(stack);
            assert.isFalse(el.classList.contains("carl-pause-banner"));
            assert.equal(img.getAttribute("src"), "ui/pause.svg");
            assert.isTrue(img.classList.contains("fa-spin"));
            assert.equal(caption.textContent, game.i18n.localize("GAME.Paused"));
          });
        });

        it("is the art with 'Paused' over it, pulsing in one box, once imported", async function () {
          await withSetting(PAUSE_ART_SETTING, STAND_IN, async () => {
            await waitFor(() => parts().stack);
            const { el, stack, img, caption } = parts();
            assert.isTrue(el.classList.contains("carl-pause-banner"));
            assert.equal(img.getAttribute("src"), STAND_IN);
            assert.isFalse(img.classList.contains("fa-spin"), "doesn't spin");
            assert.equal(caption.parentElement, stack, "the caption is on the picture");
            assert.equal(caption.textContent, game.i18n.localize("CARLRPG.Pause.Text"));
            assert.equal(getComputedStyle(stack).animationName, "carl-pause-pulse");
          });
        });

        it("centres the words, not the picture, and pulses from them", async function () {
          await withSetting(PAUSE_ART_SETTING, STAND_IN, async () => {
            await waitFor(() => parts().img?.complete && parts().img.naturalWidth);
            const { el, stack, img, caption } = parts();
            // Still, so the boxes are read at full size.
            stack.style.animation = "none";
            try {
              const banner = el.getBoundingClientRect();
              const words = caption.getBoundingClientRect();
              const art = img.getBoundingClientRect();
              const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
              const [bx, by] = mid(banner);
              const [wx, wy] = mid(words);
              const [ax, ay] = mid(art);
              assert.approximately(wx, bx, 1.5, "the words are across the banner's middle");
              assert.approximately(wy, by, 1.5, "and down it");
              assert.isAbove(Math.hypot(ax - bx, ay - by), 10, "the picture is moved to fit them");
              assert.approximately(by, window.innerHeight / 2, 1.5, "the middle of the screen");
            } finally {
              stack.style.animation = "";
            }
            const origin = getComputedStyle(stack).transformOrigin.split(" ").map(parseFloat);
            const box = stack.getBoundingClientRect();
            const words = caption.getBoundingClientRect();
            const scale = parseFloat(getComputedStyle(stack).scale) || 1;
            // The pulse's origin is the words' middle, in the box's own size.
            assert.approximately(
              origin[0] * scale + box.left,
              words.left + words.width / 2,
              1.5,
              "the pulse grows from the words",
            );
          });
        });

        it("falls back to Foundry's when the saved file is gone", async function () {
          await withSetting(PAUSE_ART_SETTING, "carl-rpg/quench/no-such-art.webp", async () => {
            await waitFor(() => parts().img?.getAttribute("src") === "ui/pause.svg");
            assert.isNull(parts().stack);
            assert.isFalse(parts().el.classList.contains("carl-pause-banner"));
          });
        });
      });

      describe("Updating to 0.9.2", function () {
        useQuenchTimeout(this);

        it("a world with content gets a card in chat saying to import the Core Rulebook again", async function () {
          const entry = MIGRATIONS.find((m) => m.id === PAUSE_ART_NOTICE_ID);
          assert.equal(entry?.version, "0.9.2");
          const others = MIGRATIONS.filter((m) => m.id !== PAUSE_ART_NOTICE_ID).map((m) => m.id);
          assert.deepEqual(
            migrationPlan({ done: others, hasContent: true }).run.map((m) => m.id),
            [PAUSE_ART_NOTICE_ID],
          );
          assert.lengthOf(
            migrationPlan({ done: others, hasContent: false }).run,
            0,
            "a new world: no card",
          );
          await withSetting(PAUSE_ART_SETTING, "", async () => {
            const before = new Set(game.messages.keys());
            const result = await announcePauseArt();
            const card = game.messages.find((m) => !before.has(m.id));
            try {
              assert.deepEqual(result, { changed: 0, errors: 0 }, "nothing in the world changes");
              assert.exists(card);
              assert.include(card.content, "New Pause Logo!");
              assert.include(
                card.content,
                "Re-import your Core Rulebook PDF to have Princess Donut supervise your breaks in all her imperious glory.",
              );
              assert.isTrue(!card.whisper?.length, "in chat for everyone");
            } finally {
              await card?.delete();
            }
          });
        });

        it("no card where her art is already saved", async function () {
          await withSetting(PAUSE_ART_SETTING, STAND_IN, async () => {
            const before = game.messages.size;
            assert.deepEqual(await announcePauseArt(), { changed: 0, errors: 0 });
            assert.equal(game.messages.size, before);
          });
        });
      });
    },
    { displayName: "CarlRPG: Game Paused banner" },
  );
}
