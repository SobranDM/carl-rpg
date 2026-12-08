const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;
import DragDropMixin from "./mixins/drag-drop-mixin.mjs";
import LootForge from "../apps/loot-forge.mjs";
import { actorPickerContent, pickerGroups, wireActorPicker } from "../apps/actor-picker.mjs";
import { cancelButton, showCarlDialog } from "../apps/carl-dialog.mjs";
import { injectBloodSplatter } from "../helpers/window-chrome.mjs";
import {
  addChestEntry,
  chestDraftForForge,
  closeChest,
  isLootBoxItem,
  openChest,
  prepareChest,
  rollChestContents,
  splitChestGold,
  takeChestGold,
  takeLootItem,
} from "../helpers/loot-box.mjs";
import { describeLoot, partyRecipient } from "../helpers/loot.mjs";
import { enrichDescription } from "../helpers/rich-text.mjs";
import { keepStoredForBlankNumbers, mergeSystemSubmit } from "../helpers/form-arrays.mjs";
import { itemFor } from "../helpers/sheet-rows.mjs";
import { esc, labelChoices } from "../helpers/html.mjs";
import { deleteItemAsking } from "../helpers/confirm.mjs";
import { stackOrCreate } from "../helpers/stacking.mjs";

/**
 * Treasure Chest sheet (helpers/loot-box.mjs). Closed: the GM sets its tier,
 * theme and size and prepares its contents in the Loot Forge; anyone opens
 * it. Opened: anyone takes items and gold. Kept apart from CarlRPGActorSheet
 * - a chest shares none of its tabs.
 * @extends {ActorSheetV2}
 * @mixes {HandlebarsApplication}
 * @mixes {DragDropMixin}
 */
export class CarlRPGLootBoxSheet extends DragDropMixin(HandlebarsApplicationMixin(ActorSheetV2)) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["carl-rpg", "themed", "theme-dark", "sheet", "actor", "loot-box"],
    position: { width: 560, height: 640 },
    form: {
      submitOnChange: true,
    },
    actions: {
      prepareContents: CarlRPGLootBoxSheet.#onPrepareContents,
      openChest: CarlRPGLootBoxSheet.#onOpenChest,
      closeChest: CarlRPGLootBoxSheet.#onCloseChest,
      takeGold: CarlRPGLootBoxSheet.#onTakeGold,
      splitGold: CarlRPGLootBoxSheet.#onSplitGold,
      takeItem: CarlRPGLootBoxSheet.#onTakeItem,
      editItem: CarlRPGLootBoxSheet.#onEditItem,
      deleteItem: CarlRPGLootBoxSheet.#onDeleteItem,
      reforgeItem: CarlRPGLootBoxSheet.#onReforgeItem,
    },
  };

  /** @override */
  static PARTS = {
    box: {
      template: "systems/carl-rpg/templates/actor/loot-box.hbs",
      scrollable: [".carl-loot-list", ".carl-loot-contents"],
    },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const sys = actor.system;

    context.actor = actor;
    context.system = sys;
    context.config = CONFIG.CARLRPG;
    context.isGM = game.user.isGM;
    context.tierChoices = labelChoices(CONFIG.CARLRPG.lootBoxTiers);

    // "Take" puts the item on the user's assigned Character; without one
    // they can still drag a card onto any sheet they own.
    const character = game.user.character;
    context.takeTarget = character && character.isOwner ? character.name : null;

    // Closed, only the GM sees what's inside - at the tier it was prepared
    // at, as opening labels it (helpers/loot-box.mjs), not the Tier select's.
    context.hasContents = !!(sys.entries.length || sys.gold);
    context.contentsHTML =
      context.isGM && !sys.opened && context.hasContents
        ? describeLoot({
            tierKey: sys.contentsTier || sys.tier,
            gold: sys.gold,
            entries: sys.entries,
          })
        : "";

    // An emptied chest can be closed again to restock (GM); its gold stays.
    context.canClose = context.isGM && sys.opened && actor.items.size === 0;

    const items = sys.opened
      ? Array.from(actor.items).sort((a, b) => (a.sort || 0) - (b.sort || 0))
      : [];
    context.items = await Promise.all(
      items.map(async (item) => ({
        id: item.id,
        name: item.name,
        img: item.img || Item.DEFAULT_ICON,
        tierLabel: CONFIG.CARLRPG.lootBoxTiers[item.getFlag("carl-rpg", "lootTier")]?.label ?? "",
        // A rolled magic item: the GM can reforge it.
        isMagic: !!item.getFlag("carl-rpg", "magicDraft"),
        // A loot item's GM Secrets are the GM's, even to a player who owns the chest.
        descriptionHTML: await enrichDescription(item.system.description, item, {
          secrets: game.user.isGM,
        }),
      })),
    );

    context.descriptionHTML = await enrichDescription(sys.description, actor);

    return context;
  }

  /**
   * Players only observe a chest, so core disables its form controls - but
   * opening it and taking gold are theirs to do (the GM writes them).
   * @override
   */
  _toggleDisabled(disabled) {
    super._toggleDisabled(disabled);
    for (const el of this.element.querySelectorAll(".carl-loot-anyone")) el.disabled = false;
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    injectBloodSplatter(this);
  }

  /**
   * Observers drag loot out too - that's how a player without an assigned
   * Character picks which sheet gets it.
   * @override
   */
  _canDragStart(selector) {
    return this.actor.testUserPermission(game.user, "OBSERVER");
  }

  /**
   * Stocking the chest by hand (GM): drop an Item from the sidebar, a
   * compendium or a Character. Closed, it joins the contents (made when the
   * chest is opened); opened, a copy goes in. From another chest, it moves.
   * @override
   */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner || item.parent?.uuid === this.actor.uuid) return null;
    // A loot box is a System reward on a crawler, never found loot.
    if (item.type === "box") {
      ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.NoBoxes"));
      return null;
    }
    if (!this.actor.system.opened) {
      if (!game.user.isGM || isLootBoxItem(item)) return null;
      await addChestEntry(this.actor, item);
      return null;
    }
    if (isLootBoxItem(item)) return takeLootItem(item, this.actor);
    // Onto a matching stack in the chest, if it has one (#44).
    const itemData = game.items.fromCompendium(item, { clearFolder: true });
    return (await stackOrCreate(this.actor, itemData)).item;
  }

  /**
   * @param {HTMLElement} target
   * @returns {Item|undefined}
   */
  #itemFor(target) {
    return itemFor(this.actor, target);
  }

  /**
   * A cleared number input (Size) keeps the stored value, and the
   * submission is merged onto what's stored, as the other sheets do
   * (helpers/form-arrays.mjs).
   * @override
   */
  _processFormData(event, form, formData) {
    keepStoredForBlankNumbers(formData.object, this.actor.system, form);
    const data = super._processFormData(event, form, formData);
    if (data.system && typeof data.system === "object") {
      data.system = mergeSystemSubmit(this.actor.system, data.system, { objectArraysOnly: true });
    }
    return data;
  }

  /**
   * Prepare the contents in the Loot Forge (GM): what's in it, or a fresh
   * roll of its size - for the party (ruled 2026-12-02). Saving stores them.
   * A fresh roll is stored first, so closing the Forge untouched keeps it.
   * @private
   */
  static async #onPrepareContents(event, target) {
    event.preventDefault();
    if (!game.user.isGM || this.actor.system.opened) return;
    const chest = this.actor;
    target.disabled = true;
    try {
      const fresh = !chest.system.entries.length && !chest.system.gold;
      const draft = await chestDraftForForge(chest);
      if (!draft) return;
      if (fresh) await prepareChest(chest, draft);
      await LootForge.open({
        draft,
        recipient: partyRecipient(),
        rollAll: (current) => rollChestContents(chest, { tierKey: current.tierKey }),
        title: game.i18n.format("CARLRPG.LootBox.PrepareTitle", { name: chest.name }),
        onSave: (saved) => prepareChest(chest, saved),
      });
    } finally {
      target.disabled = false;
    }
  }

  /** @private */
  static async #onOpenChest(event, target) {
    event.preventDefault();
    target.disabled = true;
    try {
      await openChest(this.actor);
    } finally {
      target.disabled = false;
    }
  }

  /**
   * Close an emptied chest again (GM), to prepare new contents. Any gold
   * left becomes its prepared gold.
   * @private
   */
  static async #onCloseChest(event, target) {
    event.preventDefault();
    await closeChest(this.actor);
  }

  /**
   * Take gold into the user's Character: how much, all of it to start.
   * @private
   */
  static async #onTakeGold(event, target) {
    event.preventDefault();
    const character = game.user.character;
    if (!character?.isOwner) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.NoCharacterGold"));
      return;
    }
    const pile = this.actor.system.gold;
    const amount = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.LootBox.TakeGold"),
      content: `<div class="carl-dialog-body">
          <p>${esc(game.i18n.format("CARLRPG.LootBox.TakeGoldPrompt", { name: character.name, gold: pile }))}</p>
          <input type="number" name="amount" value="${pile}" min="1" max="${pile}" step="1" autofocus />
        </div>`,
      buttons: [
        {
          action: "take",
          icon: "fa-solid fa-hand-holding",
          label: "CARLRPG.LootBox.TakeGold",
          default: true,
          callback: (ev, button) => Number(button.form.elements.amount?.value) || 0,
        },
        cancelButton(),
      ],
    });
    if (!amount) return;
    await takeChestGold(this.actor, character, amount);
  }

  /**
   * Split the gold evenly between the Characters picked (logged-in players'
   * ticked); what doesn't divide stays.
   * @private
   */
  static async #onSplitGold(event, target) {
    event.preventDefault();
    const groups = pickerGroups();
    if (!groups.active.length && !groups.other.length) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.Toolbox.NoCharacters"));
      return;
    }
    const ids = await showCarlDialog({
      title: game.i18n.localize("CARLRPG.LootBox.SplitGold"),
      classes: ["carl-pick-actors"],
      content: actorPickerContent(
        groups,
        game.i18n.format("CARLRPG.LootBox.SplitPrompt", { gold: this.actor.system.gold }),
      ),
      buttons: [
        {
          action: "split",
          icon: "fa-solid fa-scale-balanced",
          label: "CARLRPG.LootBox.SplitConfirm",
          default: true,
          // Read off the live DOM, as the Toolbox's pickers do.
          callback: (ev, button) =>
            [...button.form.querySelectorAll("input[data-actor-id]")]
              .filter((el) => el.checked)
              .map((el) => el.dataset.actorId),
        },
        cancelButton(),
      ],
      onRender: (ev, dialog) => wireActorPicker(dialog.element),
    });
    const actors = (ids ?? []).map((id) => game.actors.get(id)).filter(Boolean);
    if (!actors.length) return;
    await splitChestGold(this.actor, actors);
  }

  /** @private */
  static async #onTakeItem(event, target) {
    event.preventDefault();
    const item = this.#itemFor(target);
    const character = game.user.character;
    if (!item) return;
    if (!character) {
      ui.notifications.warn(game.i18n.localize("CARLRPG.LootBox.NoCharacter"));
      return;
    }
    await takeLootItem(item, character);
  }

  /**
   * Opens the Item sheet: editable for the GM (to rebalance before handing
   * it out), read-only for everyone else.
   * @private
   */
  static #onEditItem(event, target) {
    event.preventDefault();
    this.#itemFor(target)?.sheet.render(true);
  }

  /** @private */
  static async #onReforgeItem(event, target) {
    event.preventDefault();
    const item = this.#itemFor(target);
    if (item) await LootForge.reforge(item);
  }

  /** @private */
  static async #onDeleteItem(event, target) {
    event.preventDefault();
    if (!this.actor.isOwner) return;
    await deleteItemAsking(this.#itemFor(target), event);
  }
}
