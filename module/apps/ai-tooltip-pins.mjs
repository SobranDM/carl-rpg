import { AI_TOOLTIP_FLAG, aiTextOn, isAiPin } from "./ai-text-tooltip.mjs";

const SCOPE = "carl-rpg";
/** The AI Tooltip pin's own icon (white on clear: Foundry frames and tints pins). */
export const AI_TOOLTIP_ICON = "systems/carl-rpg/assets/map-notes/ai-tooltip.svg";
/** Foundry's default pin icon, which a ticked pin trades for the AI icon. */
export const BOOK_ICON = "icons/svg/book.svg";
/** The Journal Notes tool that places an AI Tooltip pin. */
export const AI_TOOLTIP_TOOL = "carlAiTooltip";
/** A journal marked as AI Text: flags.carl-rpg.aiText on the JournalEntry. */
export const AI_JOURNAL_FLAG = "aiText";
const FIELD = `flags.${SCOPE}.${AI_TOOLTIP_FLAG}`;

/**
 * AI Tooltip map pins (#22, ruled 2026-12-02): a Map Note with the AI
 * Tooltip box ticked shows its journal page's text on hover, as a Mob's AI
 * Text does (apps/ai-text-tooltip.mjs), to everyone - the page needn't be
 * shared. Foundry's fog still hides it until its spot is explored, unless
 * it's "Show to all"; its label is hidden from players, who see only the
 * tooltip; double-clicking still opens the page only for those it's shared
 * with. All of it only while the GM's AI Text setting is on.
 *
 * A journal marked as AI Text (its sidebar menu; ruled 2026-12-02) makes
 * the default: a pin linked to it starts with the box ticked and the AI
 * icon, and picking it in a pin's settings ticks the box there.
 *
 * Foundry's pin and Notes layer are extended, not replaced: at `setup`
 * (after every module's `init`) this subclasses whatever classes CONFIG
 * holds then, calling `super` throughout - so a module's own pin or layer
 * class, set at `init`, keeps working underneath.
 */
export function extendNoteClasses() {
  CONFIG.Note.objectClass = aiTooltipNoteClass(CONFIG.Note.objectClass);
  const layer = CONFIG.Canvas.layers.notes;
  if (layer) layer.layerClass = aiTooltipLayerClass(layer.layerClass);
  // Offered in the pin's icon list, so ticking the box can pick it.
  CONFIG.JournalEntry.noteIcons[game.i18n.localize("CARLRPG.AiTooltip.Icon")] = AI_TOOLTIP_ICON;
}

/**
 * Whether a pin shows to everyone (its page needn't be shared): an AI
 * Tooltip pin while the setting is on.
 * @param {foundry.documents.NoteDocument} note
 * @returns {boolean}
 */
export function showsToEveryone(note) {
  return isAiPin(note) && aiTextOn();
}

/**
 * Whether a pin's label is hidden from this user: an AI Tooltip pin's, for
 * players (who see the tooltip instead); a GM sees it, to tell pins apart.
 * @param {foundry.documents.NoteDocument} note
 * @param {User} [user]
 * @returns {boolean}
 */
export function hidesLabel(note, user = game.user) {
  return !user?.isGM && showsToEveryone(note);
}

/**
 * The pin class: an AI Tooltip pin shows to everyone, keeping Foundry's own
 * fog rule, and hides its label from players.
 * @param {typeof foundry.canvas.placeables.Note} Base
 */
export function aiTooltipNoteClass(Base) {
  return class CarlAiTooltipNote extends Base {
    static carlAiTooltips = true;

    /** @override */
    get isVisible() {
      const visible = super.isVisible;
      if (visible || !showsToEveryone(this.document)) return visible;
      // Foundry's rule without its "shared with you" test (placeables/note.mjs).
      if (this.hasPreview || this.isFilteredOut) return false;
      if (!canvas.visibility.tokenVision || this.document.global) return true;
      const point = { x: this.document.x, y: this.document.y };
      const tolerance = this.document.iconSize / 4;
      return (
        canvas.fog.isPointExplored(point) ||
        canvas.visibility.testVisibility(point, { tolerance, object: this })
      );
    }

    /** @override */
    _refreshState() {
      super._refreshState();
      if (this.tooltip && hidesLabel(this.document)) this.tooltip.visible = false;
    }

    /** @override */
    _onUpdate(changed, options, userId) {
      super._onUpdate(changed, options, userId);
      // Foundry refreshes visibility only for its own fields.
      if (foundry.utils.hasProperty(changed, `flags.${SCOPE}`)) {
        this.renderFlags.set({ refreshVisibility: true, refreshState: true });
      }
    }
  };
}

/**
 * The Notes layer class: a click with the AI Tooltip tool places a pin with
 * the box ticked and the AI icon, and opens its settings to pick the page
 * (as dropping a page on the map does).
 * @param {typeof foundry.canvas.layers.NotesLayer} Base
 */
export function aiTooltipLayerClass(Base) {
  return class CarlAiTooltipNotesLayer extends Base {
    static carlAiTooltips = true;

    /** @override */
    async _onClickLeft(event) {
      if (game.activeTool !== AI_TOOLTIP_TOOL) return super._onClickLeft(event);
      const origin = event.getLocalPosition(canvas.stage);
      const data = foundry.utils.mergeObject(
        { ...canvas.grid.getCenterPoint(origin), sort: Math.max(this.getMaxSort() + 1, 0) },
        this.paletteCreateData ?? {},
      );
      foundry.utils.mergeObject(data, aiTooltipCreateData());
      return this._createPreview(data, { top: event.clientY - 20, left: event.clientX + 40 });
    }
  };
}

/** What a new AI Tooltip pin starts with: the box ticked, the AI icon. */
export function aiTooltipCreateData() {
  return { texture: { src: AI_TOOLTIP_ICON }, flags: { [SCOPE]: { [AI_TOOLTIP_FLAG]: true } } };
}

/**
 * The AI Tooltip tool in the Journal Notes controls, after Foundry's own
 * "Create Map Note", for users who may create notes.
 * @param {Record<string, object>} controls  getSceneControlButtons' controls.
 */
export function addAiTooltipTool(controls) {
  const tools = controls.notes?.tools;
  if (!tools) return;
  tools[AI_TOOLTIP_TOOL] = {
    name: AI_TOOLTIP_TOOL,
    order: (tools.journal?.order ?? 2) + 0.5,
    title: "CARLRPG.AiTooltip.Tool",
    icon: "fa-solid fa-robot",
    visible: game.user.hasPermission("NOTE_CREATE"),
    interaction: true,
    control: true,
    creation: true,
  };
}

/**
 * Which icon a pin's icon list should show once its AI Tooltip box changes:
 * ticking it trades Foundry's default book for the AI icon, unticking it
 * trades back; any other icon the GM picked stays.
 * @param {string} current  The icon list's value.
 * @param {boolean} ticked
 * @returns {string}
 */
export function swappedIcon(current, ticked) {
  if (ticked && current === BOOK_ICON) return AI_TOOLTIP_ICON;
  if (!ticked && current === AI_TOOLTIP_ICON) return BOOK_ICON;
  return current;
}

/**
 * Whether a journal is marked as AI Text: pins linked to it start as AI
 * Tooltips.
 * @param {foundry.documents.JournalEntry|null} entry
 * @returns {boolean}
 */
export function isAiJournal(entry) {
  return entry?.getFlag?.(SCOPE, AI_JOURNAL_FLAG) === true;
}

/**
 * "Mark as AI Text" / "Unmark AI Text" in a journal's sidebar menu, for
 * users who can change it.
 * @param {foundry.applications.sidebar.tabs.JournalDirectory} _app
 * @param {object[]} options  getJournalEntryContextOptions' entries.
 */
export function addAiJournalOptions(_app, options) {
  const entryOf = (li) => game.journal.get(li?.dataset?.entryId);
  options.push(
    {
      label: "CARLRPG.AiTooltip.MarkJournal",
      icon: "fa-solid fa-robot",
      visible: (li) => !!entryOf(li)?.isOwner && !isAiJournal(entryOf(li)),
      onClick: (_event, li) => entryOf(li)?.setFlag(SCOPE, AI_JOURNAL_FLAG, true),
    },
    {
      label: "CARLRPG.AiTooltip.UnmarkJournal",
      icon: "fa-solid fa-robot",
      visible: (li) => !!entryOf(li)?.isOwner && isAiJournal(entryOf(li)),
      onClick: (_event, li) => entryOf(li)?.unsetFlag(SCOPE, AI_JOURNAL_FLAG),
    },
  );
}

/**
 * A new pin linked to a journal marked as AI Text, made any way without its
 * settings (Foundry's own "Create Map Note", a macro): it starts as an AI
 * Tooltip, with the AI icon in place of Foundry's book. A pin whose box was
 * set either way keeps it. `preCreateNote`.
 * @param {foundry.documents.NoteDocument} note
 * @param {object} data  The creation data.
 */
export function applyAiJournalDefault(note, data) {
  if (foundry.utils.getProperty(data, FIELD) !== undefined) return;
  if (!isAiJournal(note.entry)) return;
  const changes = { [FIELD]: true };
  if (note._source.texture?.src === BOOK_ICON) changes["texture.src"] = AI_TOOLTIP_ICON;
  note.updateSource(changes);
}

/**
 * The AI Tooltip box in a pin's settings, under its icon (not in the Map
 * Note palette's defaults: the box is per pin).
 * @param {foundry.applications.sheets.NoteConfig} app
 * @param {HTMLElement} html
 */
export function addAiTooltipField(app, html) {
  const Palette = foundry.applications.sheets.palette?.NotePalette;
  if (Palette && app instanceof Palette) return;
  const form = app.form ?? html.querySelector("form") ?? html;
  if (!form || form.querySelector(`[name="${FIELD}"]`)) return;
  const iconSelect = form.querySelector('[name="icon.selected"]');
  const after = iconSelect?.closest(".form-group");
  if (!after) return;
  const doc = app._preview ?? app.document;
  const group = document.createElement("div");
  group.className = "form-group carl-ai-tooltip-field";
  const label = document.createElement("label");
  label.textContent = game.i18n.localize("CARLRPG.AiTooltip.Field");
  const fields = document.createElement("div");
  fields.className = "form-fields";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.name = FIELD;
  box.checked = isAiPin(doc);
  label.htmlFor = box.id = `${app.id}-carl-ai-tooltip`;
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = game.i18n.localize("CARLRPG.AiTooltip.Hint");
  fields.append(box);
  group.append(label, fields, hint);
  after.after(group);
  box.addEventListener("change", () => {
    const next = swappedIcon(iconSelect.value, box.checked);
    if (next === iconSelect.value) return;
    iconSelect.value = next;
    // As if picked by hand: Foundry shows or hides the custom icon field and
    // updates the preview.
    iconSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  // A journal marked as AI Text ticks the box (unticking it stays possible):
  // picking one, or a new pin dropped from one whose box isn't set yet.
  const entrySelect = form.querySelector('[name="entryId"]');
  if (!entrySelect) return;
  const tickIfMarked = () => {
    if (box.checked || !isAiJournal(game.journal.get(entrySelect.value))) return;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  };
  entrySelect.addEventListener("change", tickIfMarked);
  const isNew = !app.document?.collection?.has(app.document.id);
  if (isNew && doc?.getFlag?.(SCOPE, AI_TOOLTIP_FLAG) === undefined) tickIfMarked();
}
