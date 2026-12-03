/**
 * Inherent Spells (issue #31; module/helpers/inherent-spells.mjs): a worn or
 * held item's one Spell, cast at its Rank with no Mana, its cooldown the
 * item's plus the Spell's own; a switched-on one goes off with its item.
 * Also the Loot Generator's field and the 0.8.6 migration.
 */
import {
  castInherentSpell,
  inherentCooldownSeconds,
  inherentCopyOf,
  addInherentSpellDetails,
  inherentSpellRows,
  inherentTooltipHtml,
  isInherentCopy,
} from "../../helpers/inherent-spells.mjs";
import { INHERENT_COOLDOWN_PATH } from "../../helpers/cooldowns.mjs";
import { assignItemToSlot, unwearItem } from "../../helpers/equip-slots.mjs";
import { buildMagicItemData, magicItemUpdate } from "../../helpers/loot.mjs";
import { findOwnedSkillLike } from "../../helpers/race-class-grants.mjs";
import { canHotlist } from "../../helpers/hotlist.mjs";
import { inherentSpellUpdate } from "../../helpers/migration.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  createTestPet,
  deleteTestActor,
  pressDialog,
  useQuenchTimeout,
  waitFor,
  withDialog,
} from "../helpers.mjs";

const HEAD = { slotType: "gear", slotKey: "head" };
const HOUR = 3600;
/** The "still cooling down" dialog's class (helpers/cooldowns.mjs). */
const CONFIRM = "carl-cooldown-confirm";

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.inherent-spells",
    (context) => {
      const { describe, it, assert } = context;

      describe("Inherent Spell cooldowns (pure)", function () {
        it("the item's box (blank: 2 hours per Rank) plus the Spell's own when it's a time", function () {
          const spell = (cooldown) => ({ system: { cooldown } });
          const blank = { rank: 3, cooldown: "" };
          assert.equal(inherentCooldownSeconds(null, blank, spell("")), 6 * HOUR);
          assert.equal(inherentCooldownSeconds(null, blank, spell("5 hours")), 11 * HOUR);
          assert.equal(
            inherentCooldownSeconds(null, blank, spell("Once per round")),
            6 * HOUR,
            "a round cooldown adds nothing",
          );
          assert.equal(
            inherentCooldownSeconds(null, { rank: 3, cooldown: "1 hour" }, spell("5 hours")),
            6 * HOUR,
          );
        });

        it("a gear item's tooltip names its Inherent Spell and Rank", function () {
          const gear = (inherentSpell) => ({ type: "item", system: { inherentSpell } });
          const html = inherentTooltipHtml(gear({ name: "Thunderlash", rank: 2 }));
          assert.include(html, "carl-tooltip-inherent");
          assert.include(
            html,
            game.i18n.format("CARLRPG.InherentSpell.TooltipLine", {
              spell: "Thunderlash",
              rank: 2,
            }),
          );
          assert.include(
            inherentTooltipHtml(gear({ name: "<b>x</b>", rank: 1 })),
            "&lt;b&gt;",
            "escaped",
          );
          assert.equal(inherentTooltipHtml(gear({ name: "", rank: 0 })), "", "none");
          assert.equal(inherentTooltipHtml({ type: "spell", system: {} }), "", "only gear");
        });
      });

      describe("Rolled items and the migration", function () {
        const draft = {
          name: "Quench Hat of Hops",
          tierKey: "gold",
          slots: ["head"],
          enchantments: [{ kind: "inherentSpell", target: "Quench Hop", spellUuid: "", value: 4 }],
        };

        it("a rolled magic item gets the field from its Inherent Spell enchantment", function () {
          const data = buildMagicItemData(draft);
          assert.deepInclude(data.system.inherentSpell, { name: "Quench Hop", rank: 4 });
        });

        it("the migration fills a blank field from the stored draft, and keeps a filled one", function () {
          const item = {
            id: "abc",
            type: "item",
            system: { inherentSpell: { name: "", uuid: "", rank: null, cooldown: "" } },
            flags: { "carl-rpg": { magicDraft: draft } },
          };
          assert.deepInclude(inherentSpellUpdate(item), {
            "system.inherentSpell.name": "Quench Hop",
            "system.inherentSpell.rank": 4,
          });
          item.system.inherentSpell.name = "Quench Other";
          assert.isNull(inherentSpellUpdate(item));
        });

        it("Reforge writes the Spell only when the Forge changed it", function () {
          const keys = (update) => Object.keys(update).filter((k) => k.includes("inherentSpell"));
          assert.isEmpty(
            keys(magicItemUpdate(draft, { previous: draft })),
            "unchanged: one typed on the sheet since is kept",
          );
          const other = {
            ...draft,
            enchantments: [
              { kind: "inherentSpell", target: "Quench Skip", spellUuid: "", value: 2 },
            ],
          };
          assert.deepInclude(magicItemUpdate(other, { previous: draft }), {
            "system.inherentSpell.name": "Quench Skip",
            "system.inherentSpell.rank": 2,
          });
          const none = { ...draft, enchantments: [] };
          assert.deepInclude(
            magicItemUpdate(none, { previous: draft }),
            { "system.inherentSpell.name": "" },
            "removed in the Forge: none",
          );
        });
      });

      describe("Casting from a worn item", function () {
        useQuenchTimeout(this, 30000);

        /** A crawler, a world Spell and a hat holding it. */
        async function setup(label, spellSystem) {
          const actor = await createTestCharacter(label, {
            system: { stats: { int: { value: 6 } } },
          });
          await actor.update({ "system.mana.value": actor.system.mana.max });
          const spell = await Item.create({
            name: `Quench Hop ${foundry.utils.randomID()}`,
            type: "spell",
            system: { rank: 1, manaCost: 5, ...spellSystem },
          });
          const hat = await createTestItem(actor, "item", "Hop Hat", {
            system: {
              slots: ["head"],
              inherentSpell: { name: spell.name, uuid: spell.uuid, rank: 2, cooldown: "" },
            },
          });
          return { actor, spell, hat };
        }

        it("only a worn item's Spell is listed and can be cast", async function () {
          const { actor, spell, hat } = await setup("hat carrier", { isPassive: true });
          try {
            assert.lengthOf(inherentSpellRows(actor), 0, "carried: not listed");
            assert.notExists(await castInherentSpell(actor, hat), "carried: refused");
            await assignItemToSlot(actor, HEAD, hat);
            const [row] = inherentSpellRows(actor);
            assert.deepInclude(row, { gearId: hat.id, name: spell.name, rank: 2 });
            // The row is the Spell: its image, and a tooltip of the item it
            // comes from, then the Spell's name and text (ruled 2026-12-02).
            await addInherentSpellDetails(actor, [row]);
            assert.equal(row.img, spell.img);
            assert.include(
              row.tooltip,
              game.i18n.format("CARLRPG.InherentSpell.FromItem", { item: hat.name }),
            );
            assert.include(row.tooltip, `<h3 class="carl-tooltip-spell">${spell.name}</h3>`);
          } finally {
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("a Spell with no Check: no Mana, a card, and the item's cooldown plus the Spell's", async function () {
          const { actor, spell, hat } = await setup("hat hopper", {
            isPassive: true,
            cooldown: "5 hours",
            description: "<p>Quench hop.</p>",
          });
          let message;
          try {
            await assignItemToSlot(actor, HEAD, hat);
            const mana = actor.system.mana.value;
            assert.isAbove(mana, 0, "Mana to spend");
            const now = game.time.worldTime;
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            assert.exists(message, "it was cast");
            assert.include(message.content, "Quench hop.");
            assert.equal(actor.system.mana.value, mana, "no Mana");
            const state = foundry.utils.getProperty(
              actor.items.get(hat.id),
              INHERENT_COOLDOWN_PATH,
            );
            assert.equal(state?.kind, "time");
            assert.approximately(state.endsAt, now + (4 + 5) * HOUR, 2, "2 h x Rank 2 + 5 h");
            assert.isNull(
              foundry.utils.getProperty(actor.items.get(hat.id), "flags.carl-rpg.cooldown") ?? null,
              "the item's own cooldown is apart",
            );
            assert.include(
              inherentSpellRows(actor)[0].chip,
              "carl-cooldown-chip",
              "the row shows the chip",
            );
          } finally {
            await message?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("a switched-on one: its copy is on, hidden from the Spells list, and goes with the item", async function () {
          const { actor, spell, hat } = await setup("hat shield", { isToggled: true });
          let message;
          try {
            await assignItemToSlot(actor, HEAD, hat);
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            assert.exists(message, "switched on");
            const copy = inherentCopyOf(actor, hat);
            assert.exists(copy, "its copy is on the actor");
            assert.isTrue(copy.system.active);
            assert.equal(copy.system.rank, 2, "at the item's Rank");
            assert.isTrue(isInherentCopy(copy));
            assert.isTrue(inherentSpellRows(actor)[0].active);

            await unwearItem(actor, actor.items.get(hat.id));
            await waitFor(() => !inherentCopyOf(actor, hat), {
              message: "the copy goes when the item is taken off",
            });
          } finally {
            await message?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        for (const { kind, create } of [
          { kind: "Mob", create: createTestMob },
          { kind: "Pet", create: createTestPet },
        ]) {
          it(`a ${kind}'s equipped item lists its Spell under its Spells, and casts it`, async function () {
            const actor = await create(`inherent ${kind}`);
            const spell = await Item.create({
              name: `Quench Hop ${foundry.utils.randomID()}`,
              type: "spell",
              system: { rank: 1, manaCost: 5, isPassive: true },
            });
            let message;
            try {
              const wand = await createTestItem(actor, "item", "Hop Wand", {
                system: {
                  equipped: true,
                  inherentSpell: { name: spell.name, uuid: spell.uuid, rank: 2, cooldown: "" },
                },
              });
              await actor.sheet.render({ force: true });
              try {
                await waitFor(
                  () =>
                    actor.sheet.element?.querySelector(
                      `.carl-inherent-spells [data-gear-id="${wand.id}"]`,
                    ),
                  { message: `no From Items row on the ${kind}'s sheet` },
                );
              } finally {
                await actor.sheet.close();
              }
              message = await castInherentSpell(actor, actor.items.get(wand.id));
              assert.exists(message, "it was cast");
            } finally {
              await message?.delete();
              await spell.delete();
              await deleteTestActor(actor);
            }
          });
        }

        it("switching one on costs no Mana, even outside its Favored Classes, and takes the Spell's own cooldown too", async function () {
          const { actor, spell, hat } = await setup("hat oak", {
            isToggled: true,
            cooldown: "1 hour",
            favoredClasses: ["Quench Nobody"],
          });
          let message;
          try {
            await assignItemToSlot(actor, HEAD, hat);
            const mana = actor.system.mana.value;
            assert.isAbove(mana, 0);
            const now = game.time.worldTime;
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            assert.exists(message);
            assert.equal(actor.system.mana.value, mana, "no Mana");
            assert.isEmpty(inherentCopyOf(actor, hat).system.favoredClasses);
            const state = foundry.utils.getProperty(
              actor.items.get(hat.id),
              INHERENT_COOLDOWN_PATH,
            );
            assert.approximately(state.endsAt, now + (4 + 1) * HOUR, 2, "2 h x Rank 2 + 1 h");
          } finally {
            await message?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("an item's cooldown of once per scene works as a Skill's does", async function () {
          const { actor, spell, hat } = await setup("hat scene", { isPassive: true });
          let message;
          try {
            await actor.items
              .get(hat.id)
              .update({ "system.inherentSpell.cooldown": "Once per scene" });
            await assignItemToSlot(actor, HEAD, hat);
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            assert.exists(message);
            const state = foundry.utils.getProperty(
              actor.items.get(hat.id),
              INHERENT_COOLDOWN_PATH,
            );
            assert.equal(state?.kind, "scene");
          } finally {
            await message?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("switched on again before its cooldown is over, the card says so", async function () {
          const { actor, spell, hat } = await setup("hat early", { isToggled: true });
          const messages = [];
          try {
            await assignItemToSlot(actor, HEAD, hat);
            messages.push(await castInherentSpell(actor, actor.items.get(hat.id)));
            messages.push(await castInherentSpell(actor, actor.items.get(hat.id)));
            await waitFor(() => !inherentCopyOf(actor, hat), { message: "switched off" });
            const again = await withDialog(
              () => castInherentSpell(actor, actor.items.get(hat.id)),
              (dialog) => pressDialog(dialog, "useAnyway"),
              CONFIRM,
            );
            messages.push(again);
            assert.exists(again);
            assert.include(again.content, game.i18n.localize("CARLRPG.Cooldown.UsedEarly"));
          } finally {
            for (const m of messages) await m?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("a switched-on copy isn't a Spell the crawler knows, and goes if the item's Spell changes", async function () {
          const { actor, spell, hat } = await setup("hat swap", { isToggled: true });
          let message;
          try {
            await assignItemToSlot(actor, HEAD, hat);
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            const copy = inherentCopyOf(actor, hat);
            assert.exists(copy);
            assert.notExists(findOwnedSkillLike(actor, spell.name, ["spell"]), "not known");
            assert.isFalse(canHotlist(actor, copy), "can't be pinned");
            await actor.items
              .get(hat.id)
              .update({ "system.inherentSpell.name": "Quench Something Else" });
            await waitFor(() => !inherentCopyOf(actor, hat), {
              message: "the old Spell's copy goes",
            });
          } finally {
            await message?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });

        it("a name retyped on the sheet casts the Spell it names, not the old link", async function () {
          const {
            actor,
            spell: old,
            hat,
          } = await setup("hat retyped", {
            isPassive: true,
            description: "<p>Quench old text.</p>",
          });
          const renamed = await Item.create({
            name: `Quench Skip ${foundry.utils.randomID()}`,
            type: "spell",
            system: { rank: 1, isPassive: true, description: "<p>Quench new text.</p>" },
          });
          let message;
          try {
            await assignItemToSlot(actor, HEAD, hat);
            await actor.items.get(hat.id).update({ "system.inherentSpell.name": renamed.name });
            message = await castInherentSpell(actor, actor.items.get(hat.id));
            assert.exists(message);
            assert.include(message.content, "Quench new text.");
            assert.notInclude(message.content, "Quench old text.");
          } finally {
            await message?.delete();
            await renamed.delete();
            await old.delete();
            await deleteTestActor(actor);
          }
        });

        it("casting a switched-on one again switches it off", async function () {
          const { actor, spell, hat } = await setup("hat toggler", { isToggled: true });
          const messages = [];
          try {
            await assignItemToSlot(actor, HEAD, hat);
            messages.push(await castInherentSpell(actor, actor.items.get(hat.id)));
            assert.exists(inherentCopyOf(actor, hat));
            messages.push(await castInherentSpell(actor, actor.items.get(hat.id)));
            await waitFor(() => !inherentCopyOf(actor, hat), { message: "switched off" });
          } finally {
            for (const m of messages) await m?.delete();
            await spell.delete();
            await deleteTestActor(actor);
          }
        });
      });
    },
    { displayName: "CarlRPG: Inherent Spells" },
  );
}
