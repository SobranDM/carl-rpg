/**
 * 0.8.7's sheet fixes (issues #37 and #38; docs/release-0.8.7.md):
 *  - a Skill's Rank column shows its live Rank, with "4 (base) +1 (Hockey
 *    Pads) = 5" on hover, and sorts by it; a Skill copy from gear names its
 *    gear and has no delete button;
 *  - a crawler's Stats read "Enhanced / Unenhanced" (p.57);
 *  - Resistances of more than one kind show an icon and a count each;
 *  - a Pet's Defenses box (no legend) holds its Evade button and Rank; a
 *    Mob's and a Pet's Defenses spread across the box;
 *  - sheet images keep their shape (object-fit: contain).
 */
import { syncGearSkills } from "../../helpers/gear-skills.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  createTestPet,
  deleteTestActor,
  useQuenchTimeout,
  waitFor,
} from "../helpers.mjs";

async function openSheet(actor) {
  const sheet = actor.sheet;
  await sheet.render({ force: true });
  await waitFor(() => sheet.rendered);
  return sheet;
}

/** The rendered row of an item in the sheet's lists. */
const rowOf = (sheet, item) => sheet.element.querySelector(`li.item[data-item-id="${item.id}"]`);

/** The row's Rank cell: the last .item-prop. */
const rankCell = (row) => [...row.querySelectorAll(":scope > .item-prop")].pop();

/** Worn gear with these Bonuses. */
function wornGear(actor, name, changes) {
  return createTestItem(actor, "item", name, { name, system: { equipped: true, changes } });
}

const rankBonus = (target, value) => ({
  targetType: "skillRank",
  target,
  mode: "add",
  value: String(value),
});

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.sheet-header",
    (context) => {
      const { describe, it, assert } = context;

      describe("a Skill's live Rank (#37)", function () {
        useQuenchTimeout(this);

        it('shows the live Rank, and on hover "4 (base) +1 (Hockey Pads) = 5"', async function () {
          const actor = await createTestCharacter("live rank");
          try {
            const name = `Quench Live ${foundry.utils.randomID(6)}`;
            const skill = await createTestItem(actor, "skill", name, {
              name,
              system: { rank: 4 },
            });
            const plain = await createTestItem(actor, "skill", "plain", { system: { rank: 3 } });
            await wornGear(actor, "Hockey Pads", [rankBonus(name, 1)]);
            const sheet = await openSheet(actor);
            const cell = rankCell(rowOf(sheet, skill));
            assert.equal(cell.textContent.trim(), "5");
            const html = cell.dataset.tooltipHtml ?? "";
            assert.include(html, "4 (base)");
            assert.include(html, "+1 (Hockey Pads)");
            assert.include(html, "= <strong>5</strong>");
            const plainCell = rankCell(rowOf(sheet, plain));
            assert.equal(plainCell.textContent.trim(), "3");
            assert.notExists(plainCell.dataset.tooltipHtml, "no sum when nothing changes it");
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("sorts by the live Rank", async function () {
          const actor = await createTestCharacter("live rank sort");
          try {
            const boosted = `Quench Boosted ${foundry.utils.randomID(6)}`;
            await createTestItem(actor, "skill", boosted, { name: boosted, system: { rank: 3 } });
            await createTestItem(actor, "skill", "six", { system: { rank: 6 } });
            await wornGear(actor, "big charm", [rankBonus(boosted, 5)]);
            const sheet = await openSheet(actor);
            const header = () =>
              sheet.element.querySelector('[data-list="skills"][data-sort-key="rank"]');
            header().click();
            await waitFor(() => header()?.querySelector(".fa-sort-up"));
            const ranks = [...sheet.element.querySelectorAll(".carl-skills-list > li.item")]
              .filter((li) => li.dataset.itemId)
              .map((li) => Number(rankCell(li).textContent.trim()));
            assert.deepEqual(ranks, [6, 8], "3 + 5 sorts after 6");
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Skill copy from gear names its gear and has no delete button", async function () {
          const actor = await createTestCharacter("gear copy row", {
            system: { uiState: { itemsLocked: false } },
          });
          try {
            const name = `Quench Copy ${foundry.utils.randomID(6)}`;
            await wornGear(actor, "Lucky Hat", [rankBonus(name, 1)]);
            await syncGearSkills(actor);
            const copy = actor.items.find((i) => i.name === name);
            assert.exists(copy);
            const sheet = await openSheet(actor);
            const row = rowOf(sheet, copy);
            const icon = row.querySelector(".carl-gear-skill-icon");
            assert.exists(icon);
            assert.include(icon.dataset.tooltipText, "Lucky Hat");
            assert.notExists(row.querySelector('[data-action="deleteItem"]'));
            assert.exists(row.querySelector('[data-action="editItem"]'), "still editable");
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });
      });

      describe("Stats, Resistances and Defenses", function () {
        useQuenchTimeout(this);

        it("a crawler's Stat reads \"Enhanced / Unenhanced\"; a Mob's just its value", async function () {
          const actor = await createTestCharacter("enhanced");
          const mob = await createTestMob("enhanced mob");
          try {
            await wornGear(actor, "Strong Belt", [
              { targetType: "stat", target: "str", mode: "add", value: "2" },
            ]);
            const base = actor.system.stats.str.value;
            const sheet = await openSheet(actor);
            const value = [...sheet.element.querySelectorAll(".carl-stats-column .carl-stat")]
              .find((el) => el.querySelector('[data-stat="str"]'))
              ?.querySelector(".carl-stat-value");
            assert.equal(value.textContent.replace(/\s+/g, " ").trim(), `${base + 2} / ${base}`);
            await sheet.close();
            const mobSheet = await openSheet(mob);
            assert.notExists(mobSheet.element.querySelector(".carl-stat-unenhanced"));
            await mobSheet.close();
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("Resistances of one kind say so; of more than one, an icon and a count each (#38)", async function () {
          const actor = await createTestCharacter("resist star");
          try {
            const resist = (target, value) => ({
              targetType: "resistance",
              target,
              mode: "add",
              value,
            });
            const charm = await createTestItem(actor, "feature", "charm", {
              system: { changes: [resist("fire", "resist"), resist("ice", "resist")] },
            });
            let sheet = await openSheet(actor);
            const summary = () =>
              sheet.element.querySelector(".carl-resistances-summary").textContent.trim();
            assert.equal(
              summary(),
              game.i18n.format("CARLRPG.Actor.ResistSummary.resist", { n: 2 }),
            );
            await charm.update({
              "system.changes": [
                resist("fire", "resist"),
                resist("ice", "resist"),
                resist("acid", "immune"),
              ],
            });
            sheet = await openSheet(actor);
            const parts = [...sheet.element.querySelectorAll(".carl-resist-count")];
            assert.deepEqual(
              parts.map((p) => [
                p.querySelector("i").classList.contains("fa-shield"),
                p.textContent.trim(),
              ]),
              [
                [true, "2"],
                [false, "1"],
              ],
            );
            assert.exists(parts[1].querySelector("i.fa-ban"));
            assert.equal(
              parts[0].dataset.tooltipText,
              game.i18n.format("CARLRPG.Actor.ResistSummary.resist", { n: 2 }),
            );
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a crawler's Defenses row holds all three kinds and two-digit DR on one line, edge to edge", async function () {
          const actor = await createTestCharacter("defenses one line");
          try {
            const change = (targetType, target, value) => ({
              targetType,
              target,
              mode: "add",
              value,
            });
            await createTestItem(actor, "feature", "hardy", {
              system: {
                changes: [
                  change("resource", "dr", "15"),
                  change("resistance", "fire", "resist"),
                  change("resistance", "ice", "immune"),
                  change("resistance", "acid", "vulnerable"),
                ],
              },
            });
            const sheet = await openSheet(actor);
            const row = sheet.element.querySelector(".carl-combat-defenses .carl-defenses-row");
            assert.lengthOf(row.querySelectorAll(".carl-resist-count"), 3);
            const tallest = Math.max(...[...row.children].map((el) => el.offsetHeight));
            assert.isBelow(row.offsetHeight, tallest * 1.5, "nothing wraps to a second line");
            // As far from the right edge as the Stats column is from the left.
            const content = sheet.element.querySelector(".window-content").getBoundingClientRect();
            const box = sheet.element
              .querySelector(".carl-combat-defenses")
              .getBoundingClientRect();
            const stats = sheet.element
              .querySelector(".carl-attack-button")
              .getBoundingClientRect();
            assert.approximately(content.right - box.right, stats.left - content.left, 1);
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a crawler's sheet is 708px wide with a 20px gutter; a Mob's stays 700px", async function () {
          const actor = await createTestCharacter("sheet width");
          const mob = await createTestMob("sheet width mob");
          try {
            const sheet = await openSheet(actor);
            assert.equal(sheet.position.width, 708);
            const layout = sheet.element.querySelector(".carl-abilities-layout");
            assert.equal(getComputedStyle(layout).columnGap, "20px");
            await sheet.close();
            const mobSheet = await openSheet(mob);
            assert.equal(mobSheet.position.width, 700);
            await mobSheet.close();
          } finally {
            await deleteTestActor(actor);
            await deleteTestActor(mob);
          }
        });

        it("a crawler's Level and AI Favor inputs line up with the middle of the Mana bar", async function () {
          const actor = await createTestCharacter("header align");
          try {
            const sheet = await openSheet(actor);
            const middle = (el) => {
              const r = el.getBoundingClientRect();
              return r.top + r.height / 2;
            };
            const mana = middle(sheet.element.querySelector(".carl-mana-bar"));
            for (const input of sheet.element.querySelectorAll(".carl-portrait-stat input")) {
              assert.approximately(middle(input), mana, 1, input.name);
            }
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it('the Inventory: New Item then New Folder, a narrow "#" column, no Use button', async function () {
          const actor = await createTestCharacter("inventory header");
          try {
            await createTestItem(actor, "item", "potion", {
              system: { consumable: { kind: "potion" } },
            });
            const sheet = await openSheet(actor);
            // Measured, so it must be the tab on show.
            sheet.changeTab("items", "primary");
            const header = sheet.element.querySelector(".carl-inventory-list .items-header");
            const controls = header.querySelector(".item-controls");
            const order = [...controls.querySelectorAll("a")].map((a) => a.dataset.action);
            assert.deepEqual(order, ["createItem", "createInventoryFolder"]);
            // Right-aligned, so too much would spill out on the left.
            assert.isAtLeast(
              controls.querySelector("a").getBoundingClientRect().left,
              controls.getBoundingClientRect().left - 1,
              "the header's controls fit",
            );
            const quantity = header.querySelector(".carl-quantity-col");
            assert.equal(quantity.textContent.trim(), "#");
            assert.equal(quantity.offsetWidth, 36);
            assert.notExists(sheet.element.querySelector('[data-action="useItem"]'));
            assert.exists(
              sheet.element.querySelector('.carl-inventory-list .item-image [data-action="roll"]'),
              "the icon still uses it",
            );
            await sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });

        it("a Pet's Defenses box: no legend, its Evade button and Rank in it, spread across", async function () {
          const pet = await createTestPet("pet defenses");
          try {
            const sheet = await openSheet(pet);
            const box = sheet.element.querySelector("fieldset.carl-pet-defenses");
            assert.exists(box);
            assert.notExists(box.querySelector("legend"));
            assert.exists(box.querySelector('button[data-action="rollEvade"] .carl-evade-total'));
            assert.include(box.textContent, game.i18n.localize("CARLRPG.Ranked.Rank"));
            assert.notExists(
              sheet.element.querySelector(".carl-stats-column [data-action='rollEvade']"),
              "no second Evade in the Stats column",
            );
            const row = box.querySelector(".carl-defenses-row");
            assert.equal(getComputedStyle(row).justifyContent, "space-between");
            await sheet.close();
          } finally {
            await deleteTestActor(pet);
          }
        });

        it("a Mob's Defenses row spreads across its box", async function () {
          const mob = await createTestMob("mob defenses");
          try {
            const sheet = await openSheet(mob);
            const row = sheet.element.querySelector(".carl-mob-defenses .carl-defenses-row");
            assert.equal(getComputedStyle(row).justifyContent, "space-between");
            const button = row.querySelector(".carl-resistances-button");
            assert.equal(getComputedStyle(button).marginLeft, "0px", "no auto margin eating it");
            await sheet.close();
          } finally {
            await deleteTestActor(mob);
          }
        });

        it("sheet images keep their shape (object-fit: contain)", async function () {
          const actor = await createTestCharacter("image fit");
          try {
            const sheet = await openSheet(actor);
            const img = sheet.element.querySelector(".profile-img");
            assert.equal(getComputedStyle(img).objectFit, "contain");
            await sheet.close();
            const item = await createTestItem(actor, "item", "image item");
            await item.sheet.render({ force: true });
            await waitFor(() => item.sheet.rendered);
            assert.equal(
              getComputedStyle(item.sheet.element.querySelector(".profile-img")).objectFit,
              "contain",
            );
            await item.sheet.close();
          } finally {
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: Sheet Header and Live Ranks (0.8.7)" },
  );
}
