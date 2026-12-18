import {
  aiTextContent,
  aiTextDirection,
  aiTextOf,
  aiTooltipPage,
  hideAiText,
  isAiPin,
  showAiText,
} from "../../apps/ai-text-tooltip.mjs";
import {
  AI_TOOLTIP_ICON,
  AI_TOOLTIP_TOOL,
  BOOK_ICON,
  addAiJournalOptions,
  addAiTooltipField,
  aiTooltipCreateData,
  applyAiJournalDefault,
  hidesLabel,
  isAiJournal,
  showsToEveryone,
  swappedIcon,
} from "../../apps/ai-tooltip-pins.mjs";
import { blurbFor, findAiTexts, nameKey } from "../../pdf-import/parse-ai-text.mjs";
import {
  crawlerAiText,
  formatCrawlerNumber,
  killIconsHtml,
} from "../../helpers/crawler-ai-text.mjs";
import { petAiText, vehicleAiText } from "../../helpers/companion-ai-text.mjs";
import { textSinceImport } from "../../pdf-import/fingerprint.mjs";
import { parseMobs } from "../../pdf-import/parse-mobs.mjs";
import {
  AI_TEXT_NOTICE_ID,
  announceAiText,
  MIGRATIONS,
  migrationPlan,
} from "../../helpers/migration.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  createTestPet,
  createTestVehicle,
  deleteTestActor,
  useQuenchTimeout,
  withSetting,
} from "../helpers.mjs";

const AI = "<p><strong>Quench Mob. Level 3.</strong> Quench says hi.</p>";

// Made-up pages in the books' layout - no rulebook text is committed here.
const AI_BOLD = "TextbookNew-Bold";
const AI_REG = "TextbookNew-Regular";
const PROSE = "ClassicoURW-Reg";

/**
 * Lines as scan.mjs lays them out, with their typefaces: [text, face,
 * size, gap] - gap the space above (null for a column's top).
 */
function page(rows, n = 1) {
  let y = 740;
  const lines = rows.map(([text, face = PROSE, size = 10.5, gap = 13]) => {
    y -= gap ?? 0;
    return { text, x: 60, y, size, col: 0, page: n, gap, ...(face ? { face } : {}) };
  });
  lines[0].gap = null;
  return { page: n, width: 612, height: 792, items: [], lines };
}

/** A stat block's lines. */
const statBlock = (name, classLine, level) => [
  [name, AI_BOLD, 12, 34],
  [classLine, "TextbookNew-Italic", 10.5, 14],
  ["2 2 2", AI_REG, 10, 20],
  ["33% 67% 100%", AI_REG, 6, 12],
  ["Level Surprise Evade Move DR", AI_BOLD, 10, 15],
  [`${level} 12+F 11+F 20+S 1`, AI_REG, 9.5, 15],
  ["Str Int Con Dex Cha", "TextbookNew-Bold-SC700", 10, 15],
  ["5 (+2) 1 (+1) 6 (+3) 2 (+1) 1 (+1)", AI_REG, 10, 15],
  ["Slap: 12+F to hit, 1d6+2 Bludgeoning, 5ft range", AI_REG, 10, 18],
];

// The core book's way: narration, then the AI's bold header and its text.
const CORE_PAGE = page([
  ["TEST GLOOPS", "NeueKabel-ExtraBold", 16, 30],
  ["Test Gloops drip from every ceiling here.", PROSE, 10.5, 15],
  ["Test Gloop. Level 4.", AI_BOLD, 10, 31],
  ["Quench text: a gloop is mostly regret and", AI_REG, 10, 17.5],
  ["falls to hit the floor at Level 5 speed.", AI_REG, 10, 13],
  ["Quench text: a second paragraph.", AI_REG, 10, 17.5],
  ...statBlock("Test Gloop", "Mob; Small (2), Ooze", 4),
]);

// The Toolkit's way: a name wrapping over two lines above "Level 9
// Neighborhood Boss!".
const TOOLKIT_PAGE = page(
  [
    ["TEST THRONE ROOM", "CitrusGothic-Regular", 15, 30],
    ["The queen holds court here.", PROSE, 10.5, 15],
    ["The Test Queen. Former Gloop, Current", AI_REG, 10.5, 22],
    ["Ruler of Every Drip", AI_REG, 10.5, 13],
    ["Level 9 Neighborhood Boss!", AI_REG, 10.5, 17.5],
    ["Quench text: she drips with authority.", AI_REG, 10.5, 17.5],
    ...statBlock("Test Queen", "Neighborhood Boss; Large (5), Ooze", 9),
  ],
  2,
);

/** A found blurb's matching fields, for blurbFor. */
const keyed = (b) => ({ parts: [], level: 0, order: 0, section: null, ...b });

/** A hovered token's stand-in: what the tooltip reads from a Token. */
const fakeToken = (actor) => ({
  actor,
  hover: true,
  bounds: { x: 0, y: 0, width: 100, height: 100 },
});

/** A map pin in memory (never saved), and a stand-in for it on the canvas. */
const memoryNote = (data) => new foundry.documents.NoteDocument(data, { parent: canvas?.scene });
const fakePin = (document) => ({
  document,
  hover: true,
  bounds: { x: 0, y: 0, width: 40, height: 40 },
});
const AI_PIN = { flags: { "carl-rpg": { aiTooltip: true } } };

/**
 * A Mob's AI Text (0.8.2, ruled 2026-11-21): the field, and the tooltip
 * beside its hovered token.
 */
export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.ai-text",
    (context) => {
      const { describe, it, assert } = context;

      describe("A crawler's AI Text (0.8.10)", function () {
        useQuenchTimeout(this);

        it("as the novels print it: number and name, Level, Race (Human if none) and Class (Not yet assigned)", async function () {
          const crawler = await createTestCharacter("ai text crawler", {
            system: { details: { crawlerNumber: "9077265" }, attributes: { level: { value: 9 } } },
          });
          try {
            const html = crawlerAiText(crawler);
            const lines = [...new DOMParser().parseFromString(html, "text/html").body.children].map(
              (p) => p.textContent.trim(),
            );
            assert.deepEqual(lines, [
              `Crawler #9,077,265. “${crawler.name}.”`,
              "Level 9.",
              "Race: Human.",
              "Class: Not yet assigned.",
            ]);
            const race = await createTestItem(crawler, "race", "Tigran", { name: "Tigran" });
            const klass = await createTestItem(crawler, "class", "Swashbuckler", {
              name: "Swashbuckler",
            });
            await crawler.update({
              "system.race": race.id,
              "system.class": klass.id,
              "system.details.crawlerNumber": "",
            });
            const named = crawlerAiText(crawler);
            assert.include(named, "Race: Tigran.");
            assert.include(named, "Class: Swashbuckler.");
            assert.notInclude(named, "Crawler #", "no number: just the name");
            await crawler.update({ "system.details.hideFromAchievements": true });
            assert.equal(crawlerAiText(crawler), "", "not really a crawler (#18): none");
          } finally {
            await deleteTestActor(crawler);
          }
        });

        it("kills: a skull each, a large one per ten (Book 2's 13 is one large and three small), golden skulls and Boss stars", function () {
          const order = (html) =>
            [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("i")].map((i) =>
              i.classList.contains("carl-ai-star")
                ? "star"
                : `${i.classList.contains("is-large") ? "large" : "small"} ${i.classList.contains("is-gold") ? "gold" : "white"}`,
            );
          const count = (html, cls) =>
            new DOMParser()
              .parseFromString(html, "text/html")
              .querySelectorAll(`i.${cls.split(" ").join(".")}`).length;
          assert.equal(killIconsHtml({}), "", "none");
          const eva = killIconsHtml({ skulls: 13 });
          assert.equal(count(eva, "carl-ai-skull is-large"), 1);
          assert.equal(count(eva, "carl-ai-skull") - count(eva, "carl-ai-skull is-large"), 3);
          const mixed = killIconsHtml({ skulls: 2, goldSkulls: 1, bosses: 3 });
          assert.equal(count(mixed, "carl-ai-skull is-gold"), 1);
          assert.equal(count(mixed, "carl-ai-star"), 3);
          // Large gold, large white, small gold, small white, stars.
          assert.deepEqual(order(killIconsHtml({ skulls: 11, goldSkulls: 12, bosses: 1 })), [
            "large gold",
            "large white",
            "small gold",
            "small gold",
            "small white",
            "star",
          ]);
          const many = killIconsHtml({ bosses: 40 });
          assert.equal(count(many, "carl-ai-star"), 1, "past ten: one icon and a count");
          assert.include(many, "×40");
          assert.equal(formatCrawlerNumber("4122"), "4,122");
          assert.equal(formatCrawlerNumber("#7,450b"), "#7,450b", "anything else as typed");
        });

        it("the Details tab's Kills row edits the three counts", async function () {
          const crawler = await createTestCharacter("kills sheet");
          try {
            await crawler.sheet.render({ force: true });
            await crawler.sheet.changeTab("description", "primary");
            const box = crawler.sheet.element.querySelector(".carl-kills-box");
            assert.exists(box, "the Kills section");
            const grid = box.parentElement;
            assert.equal(grid.firstElementChild, box, "at the very top");
            const names = [...box.querySelectorAll("input")].map((i) => i.name);
            assert.deepEqual(names, [
              "system.details.kills.skulls",
              "system.details.kills.goldSkulls",
              "system.details.kills.bosses",
            ]);
          } finally {
            await crawler.sheet.close();
            await deleteTestActor(crawler);
          }
        });
      });

      describe("A Pet's and a Vehicle's AI Text (0.9.1)", function () {
        useQuenchTimeout(this);

        /** The made lines' text, then whatever follows them. */
        const linesOf = (html) =>
          [...new DOMParser().parseFromString(html, "text/html").body.children].map((p) =>
            p.textContent.trim(),
          );

        it("a Pet: name, species and Level, then whose pet it is, then its own AI Text", async function () {
          const owner = await createTestCharacter("pet owner");
          const pet = await createTestPet("ai pet", {
            system: {
              ownerId: owner.id,
              creatureType: "Mongoliensis",
              attributes: { level: { value: 3 } },
              aiText: "<p>Quench says rawr.</p>",
            },
          });
          try {
            assert.instanceOf(pet.system.schema.fields.aiText, foundry.data.fields.HTMLField);
            assert.deepEqual(linesOf(petAiText(pet)), [
              `${pet.name}. Mongoliensis. Level 3.`,
              `This is a pet of Crawler ${owner.name}.`,
              "Quench says rawr.",
            ]);
          } finally {
            await deleteTestActor(pet);
            await deleteTestActor(owner);
          }
        });

        it("a Pet with no owner (or one since deleted) isn't bonded; no species, no species part", async function () {
          const pet = await createTestPet("ai stray", {
            system: { ownerId: "nobodyhere123456", attributes: { level: { value: 1 } } },
          });
          try {
            assert.deepEqual(linesOf(petAiText(pet)), [
              `${pet.name}. Level 1.`,
              "This pet is not bonded with a crawler.",
            ]);
            await pet.update({ "system.ownerId": "", "system.aiText": "<p> </p>" });
            assert.lengthOf(linesOf(petAiText(pet)), 2, "an empty paragraph adds nothing");
          } finally {
            await deleteTestActor(pet);
          }
        });

        it("a Vehicle: its model, its own name, then Contraption; one name when they're the same", async function () {
          const vehicle = await createTestVehicle("ai vehicle", {
            system: { model: "Goblin Murder Dozer.", aiText: "<p>Quench says beep.</p>" },
          });
          try {
            assert.instanceOf(vehicle.system.schema.fields.aiText, foundry.data.fields.HTMLField);
            assert.deepEqual(linesOf(vehicleAiText(vehicle)), [
              `Goblin Murder Dozer. ${vehicle.name}. Contraption.`,
              "Quench says beep.",
            ]);
            await vehicle.update({ name: "goblin murder dozer" });
            assert.deepEqual(linesOf(vehicleAiText(vehicle)), [
              "goblin murder dozer. Contraption.",
              "Quench says beep.",
            ]);
            await vehicle.update({ "system.model": "" });
            assert.equal(linesOf(vehicleAiText(vehicle))[0], "goblin murder dozer. Contraption.");
          } finally {
            await deleteTestActor(vehicle);
          }
        });

        it("their tokens show it, and only while the GM's setting is on", async function () {
          const pet = await createTestPet("ai pet token");
          const vehicle = await createTestVehicle("ai vehicle token");
          try {
            await withSetting("aiTextTooltips", true, () => {
              assert.equal(aiTextOf(fakeToken(pet)), petAiText(pet));
              assert.equal(aiTextOf(fakeToken(vehicle)), vehicleAiText(vehicle));
            });
            await withSetting("aiTextTooltips", false, () => {
              assert.equal(aiTextOf(fakeToken(pet)), "");
              assert.equal(aiTextOf(fakeToken(vehicle)), "");
            });
          } finally {
            await deleteTestActor(pet);
            await deleteTestActor(vehicle);
          }
        });

        it("an AI Text box below the Biography, which saves", async function () {
          const pet = await createTestPet("ai pet sheet");
          const vehicle = await createTestVehicle("ai vehicle sheet");
          try {
            for (const actor of [pet, vehicle]) {
              await actor.sheet.render({ force: true });
              await actor.sheet.changeTab("description", "primary");
              const tab = actor.sheet.element.querySelector('.tab[data-tab="description"]');
              const editors = [...tab.querySelectorAll("prose-mirror")].map((e) => e.name);
              assert.deepEqual(editors, ["system.biography", "system.aiText"], actor.type);
              assert.exists(
                tab.querySelector(".carl-ai-text-label[data-tooltip-text]"),
                `${actor.type}: a hint on what it's shown under`,
              );
              await actor.sheet.close();
              await actor.update({ "system.aiText": "<p>Quench flavor.</p>" });
              await withSetting("aiTextTooltips", true, () =>
                assert.include(aiTextOf(fakeToken(actor)), "Quench flavor.", actor.type),
              );
            }
          } finally {
            await deleteTestActor(pet);
            await deleteTestActor(vehicle);
          }
        });
      });

      describe("Which tokens show it", function () {
        useQuenchTimeout(this);

        it("a Mob's, when it has some and the GM's setting is on", async function () {
          const mob = await createTestMob("ai", { system: { aiText: AI } });
          const blank = await createTestMob("ai blank", { system: { aiText: "<p> </p>" } });
          const crawler = await createTestCharacter("ai crawler");
          try {
            assert.instanceOf(mob.system.schema.fields.aiText, foundry.data.fields.HTMLField);
            await withSetting("aiTextTooltips", true, () => {
              assert.equal(aiTextOf(fakeToken(mob)), AI);
              assert.equal(aiTextOf(fakeToken(blank)), "", "an empty paragraph is none");
              assert.equal(
                aiTextOf(fakeToken(crawler)),
                crawlerAiText(crawler),
                "a crawler's is made for them (0.8.10)",
              );
              assert.equal(aiTextOf(null), "");
            });
            await withSetting("aiTextTooltips", false, () => {
              assert.equal(aiTextOf(fakeToken(mob)), "", "the GM turned it off");
            });
          } finally {
            await deleteTestActor(mob);
            await deleteTestActor(blank);
            await deleteTestActor(crawler);
          }
        });
      });

      describe("The tooltip", function () {
        useQuenchTimeout(this);

        it("opens to the token's right, or its left by the screen's edge", function () {
          const dirs = foundry.helpers.interaction.TooltipManager.TOOLTIP_DIRECTIONS;
          assert.equal(aiTextDirection({ left: 100, right: 200 }, 1920), dirs.RIGHT);
          assert.equal(aiTextDirection({ left: 1700, right: 1800 }, 1920), dirs.LEFT);
          assert.equal(
            aiTextDirection({ left: 100, right: 200 }, 400),
            dirs.RIGHT,
            "no room either side: right",
          );
        });

        it("'AI' first, then the text", function () {
          const body = aiTextContent("<p>Quench says hi.</p>");
          assert.equal(
            body.firstElementChild.textContent,
            game.i18n.localize("CARLRPG.AiText.Badge"),
          );
          assert.include(
            body.querySelector(".carl-ai-tooltip-text").textContent,
            "Quench says hi.",
          );
        });

        it("shows beside the token in Foundry's tooltip, and goes", async function () {
          if (!canvas?.ready) this.skip(); // needs a scene on the canvas
          const mob = await createTestMob("ai show", { system: { aiText: AI } });
          try {
            await withSetting("aiTextTooltips", true, async () => {
              assert.isTrue(await showAiText(fakeToken(mob)));
              const tip = game.tooltip.tooltip;
              assert.isTrue(tip.classList.contains("carl-ai-tooltip"));
              assert.include(tip.textContent, "Quench says hi.");
              assert.equal(
                tip.querySelector(".carl-ai-badge")?.textContent,
                game.i18n.localize("CARLRPG.AiText.Badge"),
              );
              hideAiText();
              assert.isFalse(tip.classList.contains("active"));
            });
          } finally {
            hideAiText();
            await deleteTestActor(mob);
          }
        });
      });

      describe("AI Tooltip map pins", function () {
        useQuenchTimeout(this);

        /** A journal of made-up pages: an image first, then two text pages. */
        async function tipJournal() {
          return JournalEntry.create({
            name: "Quench AI Tips",
            ownership: { default: 0 },
            pages: [
              { name: "Quench Picture", type: "image", sort: 100, src: BOOK_ICON },
              {
                name: "Quench Door",
                type: "text",
                sort: 300,
                text: { content: "<p>Quench door says hi.</p>" },
              },
              {
                name: "Quench Hall",
                type: "text",
                sort: 200,
                text: {
                  content:
                    '<p>Quench hall says hi.</p><section class="secret" id="secret-quench"><p>Quench secret.</p></section>',
                },
              },
              { name: "Quench Blank", type: "text", sort: 400, text: { content: "<p> </p>" } },
            ],
          });
        }

        it("shows its page's text: the linked page, or the entry's first text page", async function () {
          const journal = await tipJournal();
          const page = (name) => journal.pages.getName(name);
          try {
            const door = memoryNote({
              ...AI_PIN,
              entryId: journal.id,
              pageId: page("Quench Door").id,
            });
            const whole = memoryNote({ ...AI_PIN, entryId: journal.id });
            const picture = memoryNote({
              ...AI_PIN,
              entryId: journal.id,
              pageId: page("Quench Picture").id,
            });
            const blank = memoryNote({
              ...AI_PIN,
              entryId: journal.id,
              pageId: page("Quench Blank").id,
            });
            const plain = memoryNote({ entryId: journal.id, pageId: page("Quench Door").id });
            const none = memoryNote({ ...AI_PIN });
            assert.isTrue(isAiPin(door));
            assert.isFalse(isAiPin(plain));
            assert.equal(aiTooltipPage(door), page("Quench Door"));
            assert.equal(aiTooltipPage(whole), page("Quench Hall"), "first text page, by sort");
            assert.isNull(aiTooltipPage(picture), "an image page has no text");
            assert.isNull(aiTooltipPage(none), "no journal linked");
            await withSetting("aiTextTooltips", true, () => {
              assert.include(aiTextOf(fakePin(door)), "Quench door says hi.");
              assert.include(aiTextOf(fakePin(whole)), "Quench hall says hi.");
              assert.equal(aiTextOf(fakePin(blank)), "", "an empty paragraph is none");
              assert.equal(aiTextOf(fakePin(plain)), "", "only AI Tooltip pins");
              assert.equal(aiTextOf(fakePin(picture)), "");
            });
            await withSetting("aiTextTooltips", false, () => {
              assert.equal(aiTextOf(fakePin(door)), "", "the GM turned it off");
            });
          } finally {
            await journal.delete();
          }
        });

        it("shows in the AI Text tooltip, links and secrets read against the page", async function () {
          if (!canvas?.ready) this.skip(); // needs a scene on the canvas
          const journal = await tipJournal();
          try {
            const hall = memoryNote({ ...AI_PIN, entryId: journal.id });
            await withSetting("aiTextTooltips", true, async () => {
              assert.isTrue(await showAiText(fakePin(hall)));
              const tip = game.tooltip.tooltip;
              assert.isTrue(tip.classList.contains("carl-ai-tooltip"));
              assert.include(tip.textContent, "Quench hall says hi.");
              // The GM owns the page, so sees its secret (a player doesn't).
              assert.include(tip.textContent, "Quench secret.");
              hideAiText();
            });
          } finally {
            hideAiText();
            await journal.delete();
          }
        });

        it("shows to everyone, and hides its label from players, only while it's on", async function () {
          const ai = memoryNote({ ...AI_PIN });
          const plain = memoryNote({});
          const player = { isGM: false };
          const gm = { isGM: true };
          await withSetting("aiTextTooltips", true, () => {
            assert.isTrue(showsToEveryone(ai));
            assert.isFalse(showsToEveryone(plain), "other pins: Foundry's rule");
            assert.isTrue(hidesLabel(ai, player));
            assert.isFalse(hidesLabel(ai, gm), "the GM sees it, to tell pins apart");
            assert.isFalse(hidesLabel(plain, player));
          });
          await withSetting("aiTextTooltips", false, () => {
            assert.isFalse(showsToEveryone(ai));
            assert.isFalse(hidesLabel(ai, player));
          });
        });

        it("extends Foundry's pin and Notes layer rather than replacing them", function () {
          const Note = CONFIG.Note.objectClass;
          assert.isTrue(Note.carlAiTooltips);
          assert.isTrue(Note.prototype instanceof foundry.canvas.placeables.Note);
          const Layer = CONFIG.Canvas.layers.notes.layerClass;
          assert.isTrue(Layer.carlAiTooltips);
          assert.isTrue(Layer.prototype instanceof foundry.canvas.layers.NotesLayer);
          if (canvas?.ready) assert.instanceOf(canvas.notes, Layer);
        });

        it("the tool, the icon, and what a new pin starts with", function () {
          if (game.user.isGM) {
            const tool = ui.controls.controls?.notes?.tools?.[AI_TOOLTIP_TOOL];
            assert.exists(tool, "in the Journal Notes controls");
            assert.isAbove(tool.order, ui.controls.controls.notes.tools.journal.order);
          }
          assert.include(Object.values(CONFIG.JournalEntry.noteIcons), AI_TOOLTIP_ICON);
          const data = aiTooltipCreateData();
          assert.equal(data.texture.src, AI_TOOLTIP_ICON);
          assert.isTrue(isAiPin(memoryNote(data)));
        });

        it("the box in a pin's settings, trading the book icon for the AI icon and back", function () {
          assert.equal(swappedIcon(BOOK_ICON, true), AI_TOOLTIP_ICON);
          assert.equal(swappedIcon(AI_TOOLTIP_ICON, false), BOOK_ICON);
          assert.equal(
            swappedIcon("icons/svg/door.svg", true),
            "icons/svg/door.svg",
            "a picked icon stays",
          );
          assert.equal(swappedIcon("icons/svg/door.svg", false), "icons/svg/door.svg");
          // A pin's settings form, as Foundry lays out its icon field.
          const form = document.createElement("form");
          const group = document.createElement("div");
          group.className = "form-group";
          const select = document.createElement("select");
          select.name = "icon.selected";
          for (const src of [BOOK_ICON, AI_TOOLTIP_ICON]) select.append(new Option(src, src));
          select.value = BOOK_ICON;
          group.append(select);
          form.append(group);
          const app = { id: "quench-note-config", form, document: memoryNote({}) };
          addAiTooltipField(app, form);
          addAiTooltipField(app, form);
          const boxes = form.querySelectorAll('[name="flags.carl-rpg.aiTooltip"]');
          assert.lengthOf(boxes, 1, "once, however often it renders");
          const box = boxes[0];
          assert.isFalse(box.checked);
          assert.equal(group.nextElementSibling, box.closest(".form-group"), "under the icon");
          box.checked = true;
          box.dispatchEvent(new Event("change"));
          assert.equal(select.value, AI_TOOLTIP_ICON);
          box.checked = false;
          box.dispatchEvent(new Event("change"));
          assert.equal(select.value, BOOK_ICON);
        });

        it("a journal marked as AI Text: its sidebar menu marks and unmarks it", async function () {
          const journal = await JournalEntry.create({ name: "Quench AI Journal" });
          try {
            const options = [];
            addAiJournalOptions(null, options);
            const [mark, unmark] = options;
            const li = { dataset: { entryId: journal.id } };
            assert.isFalse(isAiJournal(journal));
            assert.isTrue(mark.visible(li));
            assert.isFalse(unmark.visible(li));
            await mark.onClick(null, li);
            assert.isTrue(isAiJournal(journal));
            assert.isFalse(mark.visible(li));
            assert.isTrue(unmark.visible(li));
            await unmark.onClick(null, li);
            assert.isFalse(isAiJournal(journal));
          } finally {
            await journal.delete();
          }
        });

        it("a journal marked as AI Text: pins linked to it start ticked", async function () {
          const marked = await JournalEntry.create({
            name: "Quench AI Journal",
            flags: { "carl-rpg": { aiText: true } },
          });
          const plain = await JournalEntry.create({ name: "Quench Plain Journal" });
          try {
            // Made without its settings (Foundry's dialog, a macro).
            const fresh = memoryNote({ entryId: marked.id });
            applyAiJournalDefault(fresh, { entryId: marked.id });
            assert.isTrue(isAiPin(fresh));
            assert.equal(fresh.texture.src, AI_TOOLTIP_ICON, "the book traded for the AI icon");
            const door = memoryNote({ entryId: marked.id, texture: { src: "icons/svg/door.svg" } });
            applyAiJournalDefault(door, { entryId: marked.id });
            assert.isTrue(isAiPin(door));
            assert.equal(door.texture.src, "icons/svg/door.svg", "a picked icon stays");
            const unticked = memoryNote({
              entryId: marked.id,
              flags: { "carl-rpg": { aiTooltip: false } },
            });
            applyAiJournalDefault(unticked, {
              entryId: marked.id,
              flags: { "carl-rpg": { aiTooltip: false } },
            });
            assert.isFalse(isAiPin(unticked), "unticked by hand stays unticked");
            const other = memoryNote({ entryId: plain.id });
            applyAiJournalDefault(other, { entryId: plain.id });
            assert.isFalse(isAiPin(other));

            // In a pin's settings: the journal list and icon list, as
            // Foundry lays them out.
            const settings = (entryId) => {
              const form = document.createElement("form");
              const entry = document.createElement("select");
              entry.name = "entryId";
              for (const id of ["", marked.id, plain.id]) entry.append(new Option(id, id));
              entry.value = entryId;
              const group = document.createElement("div");
              group.className = "form-group";
              const icon = document.createElement("select");
              icon.name = "icon.selected";
              for (const src of [BOOK_ICON, AI_TOOLTIP_ICON]) icon.append(new Option(src, src));
              icon.value = BOOK_ICON;
              group.append(icon);
              form.append(entry, group);
              return { form, entry, icon };
            };
            const boxIn = (form) => form.querySelector('[name="flags.carl-rpg.aiTooltip"]');

            // A new pin dropped from the marked journal.
            const dropped = settings(marked.id);
            addAiTooltipField(
              {
                id: "quench-new",
                form: dropped.form,
                document: memoryNote({ entryId: marked.id }),
              },
              dropped.form,
            );
            assert.isTrue(boxIn(dropped.form).checked, "a new pin from it starts ticked");
            assert.equal(dropped.icon.value, AI_TOOLTIP_ICON);

            // An existing plain pin: only picking the marked journal ticks it.
            const existing = settings(plain.id);
            const saved = { id: "quench-pin", collection: { has: () => true } };
            addAiTooltipField(
              {
                id: "quench-old",
                form: existing.form,
                document: saved,
                _preview: memoryNote({ entryId: plain.id }),
              },
              existing.form,
            );
            assert.isFalse(
              boxIn(existing.form).checked,
              "an existing pin isn't changed on opening",
            );
            existing.entry.value = marked.id;
            existing.entry.dispatchEvent(new Event("change"));
            assert.isTrue(boxIn(existing.form).checked, "picking the marked journal ticks it");
            assert.equal(existing.icon.value, AI_TOOLTIP_ICON);
            boxIn(existing.form).checked = false;
            boxIn(existing.form).dispatchEvent(new Event("change"));
            existing.entry.value = plain.id;
            existing.entry.dispatchEvent(new Event("change"));
            assert.isFalse(boxIn(existing.form).checked, "an unmarked journal leaves it alone");
          } finally {
            await marked.delete();
            await plain.delete();
          }
        });
      });

      describe("Updating to 0.8.2", function () {
        useQuenchTimeout(this);

        it("a world with Mobs gets a card in chat saying to re-import", async function () {
          const entry = MIGRATIONS.find((m) => m.id === AI_TEXT_NOTICE_ID);
          assert.equal(entry?.version, "0.8.2");
          const others = MIGRATIONS.filter((m) => m.id !== AI_TEXT_NOTICE_ID).map((m) => m.id);
          assert.deepEqual(
            migrationPlan({ done: others, hasContent: true }).run.map((m) => m.id),
            [AI_TEXT_NOTICE_ID],
          );
          assert.lengthOf(
            migrationPlan({ done: others, hasContent: false }).run,
            0,
            "a new world: no card",
          );
          // A Mob makes it a world the card is for (none, and no imported
          // book: no card).
          const mob = await createTestMob("ai notice");
          try {
            const before = new Set(game.messages.keys());
            const result = await announceAiText();
            assert.deepEqual(result, { changed: 0, errors: 0 }, "nothing in the world changes");
            const card = game.messages.find((m) => !before.has(m.id));
            assert.exists(card);
            assert.include(card.content, "Mobs get AI Text");
            assert.include(card.content, "re-import mobs from the core rulebook");
            assert.isTrue(!card.whisper?.length, "in chat for everyone");
          } finally {
            await deleteTestActor(mob);
          }
        });
      });

      describe("The rulebook import", function () {
        it("the core book's way: the bold header, then its text, kept out of the Notes", function () {
          const [gloop] = parseMobs([CORE_PAGE]);
          const s = gloop.data.system;
          assert.equal(gloop.name, "Test Gloop");
          assert.include(s.aiText, "<p><strong>Test Gloop. Level 4.</strong></p>");
          assert.include(s.aiText, "mostly regret", "its text");
          assert.include(
            s.aiText,
            "falls to hit the floor at Level 5 speed.",
            "no new header, or stat line, mid-text",
          );
          assert.include(
            s.aiText,
            "<p>Quench text: a second paragraph.</p>",
            "a wider gap: a paragraph",
          );
          assert.notInclude(s.aiText, "Slap", "not the stat block");
          assert.include(s.biography, "drip from every ceiling", "the book's prose stays in Notes");
          assert.notInclude(s.biography, "mostly regret", "the AI's doesn't");
        });

        it("the Toolkit's way: a two-line name above a Boss's Level", function () {
          const [queen] = parseMobs([TOOLKIT_PAGE]);
          assert.equal(queen.name, "Test Queen");
          assert.include(
            queen.data.system.aiText,
            "<strong>The Test Queen. Former Gloop, Current Ruler of Every Drip Level 9 Neighborhood Boss!</strong>",
          );
          assert.include(queen.data.system.aiText, "drips with authority");
        });

        it("only the AI's typeface is AI Text", function () {
          const prose = page([
            ["TEST GLOOPS", "NeueKabel-ExtraBold", 16, 30],
            ["Test Gloop. Level 4.", PROSE, 10.5, 31],
            ["The book's own words, not the AI's.", PROSE, 10.5, 17.5],
            ...statBlock("Test Gloop", "Mob; Small (2), Ooze", 4),
          ]);
          assert.lengthOf(findAiTexts([prose]), 0);
          assert.equal(parseMobs([prose])[0].data.system.aiText, "");
          const unread = page([
            ["Test Gloop. Level 4.", null, 10, 31],
            ["No typeface was read for this page.", null, 10, 17.5],
          ]);
          assert.lengthOf(findAiTexts([unread]), 0);
        });

        it("names meet whatever their plural, capitals, hyphens or 'The'", function () {
          assert.equal(nameKey("Brain Boilers"), nameKey("Brain Boiler"));
          assert.equal(nameKey("Torpedoes"), nameKey("Torpedo"));
          assert.equal(nameKey("Gumshoes"), nameKey("Gumshoe"));
          assert.equal(nameKey("The Cardium Clam"), nameKey("Cardium Clam"));
          assert.equal(nameKey("Melon Baller Marvin"), nameKey("Melon-Baller Marvin"));
          assert.notEqual(nameKey("Rat Brute"), nameKey("Rat Shaman"));
        });

        it("a Mob takes the blurb that names it: whole name, title, or a part", function () {
          const blurbs = [
            keyed({ whole: "rat brute", primary: "rat brute", level: 4, order: 10 }),
            keyed({
              whole: "godpapa john rat brute",
              primary: "godpapa john",
              parts: ["godpapa john", "rat brute"],
              level: 8,
              order: 12,
            }),
            keyed({
              whole: "stoker non sparkly vampire",
              primary: "stoker",
              parts: ["stoker", "non sparkly vampire"],
              level: 18,
              order: 40,
            }),
            keyed({
              whole: "mick moran hulking crocodilian chef",
              primary: "mick moran",
              level: 12,
              order: 60,
            }),
          ];
          const pick = (name, level, order) => blurbFor({ name, level, order }, blurbs)?.whole;
          assert.equal(pick("Rat Brute", 4, 13), "rat brute", "its own, over a named one's");
          assert.equal(pick("Non-Sparkly Vampire", 18, 41), "stoker non sparkly vampire");
          assert.equal(
            pick("Mick Moran, Hulking Crockodilian Chef", 12, 61),
            "mick moran hulking crocodilian chef",
            "by the name before the title, whatever the title's spelling",
          );
          assert.isUndefined(pick("Rat Shaman", 5, 14), "no blurb names it");
        });

        it("failing a name: one that begins the Mob's, or a misprint, at its Level", function () {
          const blurbs = [
            keyed({ whole: "troglodyte", primary: "troglodyte", level: 6, order: 5 }),
            keyed({ whole: "grease gremlin", primary: "grease gremlin", level: 38, order: 50 }),
          ];
          const pick = (name, level) => blurbFor({ name, level, order: 20 }, blurbs)?.whole;
          assert.equal(pick("Troglodyte Basher", 6), "troglodyte");
          assert.isUndefined(pick("Troglodyte Pygmy", 2), "not at another Level");
          assert.equal(pick("Grease Gremilin", 38), "grease gremlin");
          const militia = [keyed({ whole: "merry militia", primary: "merry militia", level: 15 })];
          assert.equal(
            blurbFor({ name: "Merry Militiaman", level: 15, order: 20 }, militia)?.whole,
            "merry militia",
            "a name running on into a longer word",
          );
          assert.isUndefined(pick("Grease Gremilin", 18), "a misprint only at its Level");
        });

        it("a Level the text mentions after a paragraph break doesn't start a blurb", function () {
          const [blurb, ...more] = findAiTexts([
            page([
              ["Test Gloop. Level 4.", AI_BOLD, 10, 31],
              ["Quench text: the first paragraph.", AI_REG, 10, 17.5],
              ["Don't let the size fool you. This thing hits like it's", AI_REG, 10, 17.5],
              ["Level 15.", AI_REG, 10, 13],
              ["Quench text: still the same blurb.", AI_REG, 10, 13],
            ]),
          ]);
          assert.lengthOf(more, 0, "one blurb");
          assert.include(blurb.html, "still the same blurb");
          assert.include(blurb.html, "hits like it's Level 15.");
        });

        it("a header takes a tier line under it, not the text's first words", function () {
          const [blurb] = findAiTexts([
            page([
              ["Test Gloop, Level 4", AI_REG, 10.5, 22],
              ["Level 3 crawlers should run", AI_REG, 10.5, 17.5],
              ["while they still can.", AI_REG, 10.5, 13],
            ]),
          ]);
          assert.equal(blurb.header, "Test Gloop, Level 4");
          assert.include(blurb.html, "<p>Level 3 crawlers should run while they still can.</p>");
        });

        it("two blurbs back to back: the second's name lines aren't the first's text", function () {
          const [a, b] = findAiTexts([
            page([
              ["Test Gloop. Level 4.", AI_BOLD, 10, 31],
              ["Quench text: the gloop's.", AI_REG, 10, 17.5],
              ["The Test Queen. Former Gloop, Current", AI_REG, 10, 22],
              ["Ruler of Every Drip", AI_REG, 10, 13],
              ["Level 9 Neighborhood Boss!", AI_REG, 10, 17.5],
              ["Quench text: the queen's.", AI_REG, 10, 17.5],
            ]),
          ]);
          assert.notInclude(a.html, "Ruler of Every Drip");
          assert.include(b.header, "The Test Queen. Former Gloop, Current Ruler of Every Drip");
          assert.lengthOf(
            [...a.lines].filter((k) => b.lines.has(k)),
            0,
            "no line in both",
          );
        });

        it("the next Mob's AI Text isn't this one's notes", function () {
          const [first, second] = parseMobs([
            page([
              ["TEST GLOOPS", "NeueKabel-ExtraBold", 16, 30],
              ...statBlock("Test Gloop", "Mob; Small (2), Ooze", 4),
              ["Notes: Wobbly—It wobbles.", AI_REG, 10, 13],
              ["Test Drip. Level 2.", AI_BOLD, 10, 31],
              ["Quench text: the drip's.", AI_REG, 10, 17.5],
              ...statBlock("Test Drip", "Mob; Tiny (1), Ooze", 2),
            ]),
          ]);
          assert.equal(first.name, "Test Gloop");
          assert.notInclude(first.data.system.biography, "the drip's");
          assert.notInclude(JSON.stringify(first.data.system.attacks), "the drip's");
          assert.include(second.data.system.aiText, "the drip's");
        });

        it("'Dr. Bones' is one name, and its own blurb wins over a 'Dr.' one", function () {
          const blurbs = [
            keyed({
              whole: nameKey("Dr. Octo"),
              primary: nameKey("Dr. Octo"),
              level: 5,
              order: 99,
            }),
            keyed({
              whole: nameKey("Dr. Bones"),
              primary: nameKey("Dr. Bones"),
              level: 5,
              order: 10,
            }),
          ];
          assert.equal(
            blurbFor({ name: "Dr. Bones", level: 5, order: 100 }, blurbs).whole,
            nameKey("Dr. Bones"),
          );
        });

        it("a field a migration filled in isn't the GM's typing", function () {
          // A 0.7.0 Spell's stamp has no Opposed Stat; 0.8.0 filled it in.
          const flag = { v: 2, fields: ["name", "system.description"], hash: "x" };
          const data = { name: "Test Charm", system: { description: "<p>d</p>", opposedStat: "" } };
          const stored = {
            name: "Test Charm",
            system: { description: "<p>d</p>", opposedStat: "int" },
          };
          assert.deepEqual(textSinceImport(data, stored, flag), []);
        });

        it("failing every name, the blurb just above its stat block that no Mob took (ruled 2026-11-21)", function () {
          const [girl, drip] = parseMobs([
            page([
              ["TEST CRAWLERS", "NeueKabel-ExtraBold", 16, 30],
              ["Crawler #1,234. “Quench Annie.” Level 21.", AI_BOLD, 10, 31],
              ["Quench text: Annie's.", AI_REG, 10, 17.5],
              ...statBlock("Test Cat Girl", "NPC; Medium (4), Humanoid", 19),
              ["Notes: Purr—It purrs.", AI_REG, 10, 13],
              ["Test Drip. Level 2.", AI_BOLD, 10, 31],
              ["Quench text: the drip's.", AI_REG, 10, 17.5],
              ...statBlock("Test Drip", "Mob; Tiny (1), Ooze", 2),
            ]),
          ]);
          assert.include(
            girl.data.system.aiText,
            "Quench Annie",
            "named for who, the stat block for what",
          );
          assert.notInclude(girl.data.system.biography, "Annie's");
          assert.include(drip.data.system.aiText, "the drip's", "its own, by name");
        });

        it("at a column's top: a blurb running on isn't a new header; a name after a stat block is", function () {
          // The left column's last lines, then the right column's first.
          const twoColumns = (left, right) => {
            const one = page(left);
            const two = page(right);
            for (const line of two.lines) line.col = 1;
            two.lines[0].gap = null;
            return { ...one, lines: [...one.lines, ...two.lines] };
          };
          const [blurb, ...more] = findAiTexts([
            twoColumns(
              [
                ["Test Gloop. Level 4.", AI_BOLD, 10, 31],
                ["Quench text: gloops are slow, and", AI_REG, 10, 17.5],
              ],
              [
                ["not worth it below Level 5.", AI_REG, 10],
                ["Quench text: the end.", AI_REG, 10, 13],
              ],
            ),
          ]);
          assert.lengthOf(more, 0, "one blurb");
          assert.include(blurb.html, "not worth it below Level 5. Quench text: the end.");

          const [, next] = findAiTexts([
            twoColumns(
              [
                ["Test Drip. Level 2.", AI_BOLD, 10, 31],
                ["Quench text: the drip's.", AI_REG, 10, 17.5],
                ["Slap: 12+F to hit, 1d6+2 Bludgeoning, 5ft range", AI_REG, 10, 18],
                ["On an Evade Major Fail, the crawler is", AI_REG, 10, 13],
              ],
              [
                ["Test Bootlicker. Level 42.", AI_BOLD, 10],
                ["Quench text: the bootlicker's.", AI_REG, 10, 17.5],
              ],
            ),
          ]);
          assert.equal(next?.header, "Test Bootlicker. Level 42.", "a name at the top starts one");
          assert.include(next.html, "the bootlicker's");
        });

        it("a header may end in a kind after a comma: 'Level 15, City Elves'", function () {
          const [blurb] = findAiTexts([
            page([
              ["Test Militia. Level 15, Test Elves", AI_BOLD, 10, 31],
              ["Quench text: the militia's.", AI_REG, 10, 17.5],
            ]),
          ]);
          assert.equal(blurb?.level, 15);
          assert.include(blurb.html, "the militia's");
        });

        it("a blurb no Mob takes, not just above one, stays in the Notes, as before", function () {
          const [gloop] = parseMobs([
            page([
              ["TEST GLOOPS", "NeueKabel-ExtraBold", 16, 30],
              ["Crawler #1,234. Quench Guide. Level 30.", AI_BOLD, 10, 31],
              ["Quench text: a guide's, not a gloop's.", AI_REG, 10, 17.5],
              ["The book's own words come between,", PROSE, 10.5, 22],
              ["over a few lines of prose,", PROSE, 10.5, 13],
              ["before the gloop's stat block.", PROSE, 10.5, 13],
              ...statBlock("Test Gloop", "Mob; Small (2), Ooze", 4),
            ]),
          ]);
          assert.equal(gloop.data.system.aiText, "", "it names no Mob");
          assert.include(gloop.data.system.biography, "a guide's, not a gloop's");
        });

        it("a re-import leaves alone a Mob whose AI Text the GM typed since", function () {
          const flag = { v: 2, fields: ["name", "system.biography"], hash: "x" };
          const data = { name: "Test Gloop", system: { biography: "<p>b</p>", aiText: "" } };
          const typed = {
            name: "Test Gloop",
            system: { biography: "<p>b</p>", aiText: "<p>Mine.</p>" },
          };
          assert.deepEqual(textSinceImport(data, typed, flag), ["system.aiText"]);
          const blank = { ...typed, system: { ...typed.system, aiText: "<p> </p>" } };
          assert.deepEqual(textSinceImport(data, blank, flag), [], "an empty editor isn't typing");
          const same = {
            name: "Test Gloop",
            system: { biography: "<p>b</p>", aiText: "<p>Mine.</p>" },
          };
          assert.deepEqual(
            textSinceImport(
              { ...data, system: { ...data.system, aiText: "<p>Mine.</p>" } },
              same,
              flag,
            ),
            [],
            "the same text as the book's",
          );
          assert.deepEqual(
            textSinceImport(data, typed, { ...flag, fields: [...flag.fields, "system.aiText"] }),
            [],
            "a field the last import wrote: the fingerprint's to judge",
          );
          assert.deepEqual(textSinceImport(data, typed, {}), [], "imported before fingerprints");
        });

        it("the four the core book names differently on the stat block and the AI Text", function () {
          const blurbs = [
            ["Grampus. Justice Demon", 50],
            ["Concierge Wereshark (Shark Form)", 18],
            ["Clurichaun Aspirant Super Star", 55],
            ["Elder Silkpaw. Pterolykos", 50],
          ].map(([name, level], order) =>
            keyed({ whole: nameKey(name), primary: nameKey(name), level, order: order * 100 }),
          );
          const pick = (name, level) =>
            blurbFor({ name, level, order: 1000 }, blurbs)?.whole ?? null;
          assert.equal(pick("Demon", 50), nameKey("Grampus. Justice Demon"));
          assert.equal(
            pick("Concierge Wereshark", 18),
            nameKey("Concierge Wereshark (Shark Form)"),
          );
          assert.equal(
            pick("Clurichaun Aspirant Super Duper Star", 55),
            nameKey("Clurichaun Aspirant Super Star"),
          );
          assert.equal(pick("Pterolykos Elder", 50), nameKey("Elder Silkpaw. Pterolykos"));
          assert.isNull(pick("Demon", 12), "only at the printed Level");
        });

        it("the same name twice: its own Neighborhood's first, then the nearest", function () {
          const here = { floor: 1, kind: "neighborhood", name: "Here" };
          const there = { floor: 1, kind: "neighborhood", name: "There" };
          const blurbs = [
            keyed({ whole: "rat brute", primary: "rat brute", order: 100, section: there }),
            keyed({ whole: "rat brute", primary: "rat brute", order: 10, section: here }),
            keyed({ whole: "rat brute", primary: "rat brute", order: 98, section: here }),
          ];
          assert.equal(blurbFor({ name: "Rat Brute", order: 99, section: here }, blurbs).order, 98);
          assert.equal(
            blurbFor({ name: "Rat Brute", order: 101, section: there }, blurbs).order,
            100,
          );
        });
      });
    },
    { displayName: "Carl RPG: Mobs - AI Text" },
  );
}
