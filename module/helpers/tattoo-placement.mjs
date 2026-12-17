/**
 * Where on the body a crawler's tattoo is (0.8.10; the user, 2026-12-17).
 * "Each part of the body can have a maximum of one magical tattoo. However,
 * additional dungeon-created tattoos ... can share the space" (p.228) - not
 * enforced, but tracked so the GM can.
 *
 * Kept on the crawler (`system.tattooPlacements`, keyed by the tattoo's item
 * id), not on the item: a preset part's key (CONFIG.CARLRPG.tattooPlacements)
 * or a custom label for an inhuman body ("Tail"). An entry stays when the
 * tattoo comes off, so putting it back on offers the same part again.
 *
 * Asked only when the player puts a tattoo on - a drop on the Doll's Tattoos
 * or its Equipped box (sheets/actor-sheet.mjs, documents/item.mjs) - before
 * anything is written: cancelling leaves the tattoo off. Imports, the
 * migration and undo never ask.
 */
import { showCarlDialog, cancelButton } from "../apps/carl-dialog.mjs";

const esc = (value) => foundry.utils.escapeHTML(String(value ?? ""));

/** The dialog's last choice: a label typed in. */
export const CUSTOM_PLACEMENT = "custom";

/**
 * A tattoo's stored placement on this crawler, or "".
 * @param {Actor} actor
 * @param {string} itemId
 * @returns {string}
 */
export function tattooPlacement(actor, itemId) {
  return String(actor?.system?.tattooPlacements?.[itemId] ?? "").trim();
}

/**
 * A stored placement as shown: a preset part's name, or the label typed.
 * @param {string} value
 * @returns {string}
 */
export function placementLabel(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const key = CONFIG.CARLRPG.tattooPlacements?.[text];
  return key ? game.i18n.localize(key) : text;
}

/**
 * The update storing a tattoo's placement.
 * @param {string} itemId
 * @param {string} value
 * @returns {object}
 */
export function placementUpdate(itemId, value) {
  return { [`system.tattooPlacements.${itemId}`]: String(value ?? "").trim() };
}

/**
 * A worn tattoo's placement, for its tooltip (under its name), or "".
 * @param {Actor} actor
 * @param {Item} item
 * @returns {string}  Trusted HTML - the label escaped.
 */
export function placementTooltipHtml(actor, item) {
  if (!(actor?.system?.tattoos ?? []).includes(item.id)) return "";
  const label = placementLabel(tattooPlacement(actor, item.id));
  if (!label) return "";
  return `<p class="carl-tooltip-placement"><i class="fas fa-location-dot"></i> ${esc(
    game.i18n.format("CARLRPG.Tattoo.Placement.Tooltip", { part: label }),
  )}</p>`;
}

/**
 * Ask where a tattoo goes: a body part, or Custom and a label.
 * @param {string} itemName
 * @param {string} [current]  Its stored placement, offered first.
 * @returns {Promise<string|null>}  The value to store; null if cancelled.
 */
export async function askTattooPlacement(itemName, current = "") {
  const i18n = game.i18n;
  const parts = CONFIG.CARLRPG.tattooPlacements ?? {};
  const preset = current && current in parts ? current : "";
  const custom = current && !preset ? current : "";
  const options = [
    `<option value=""${current ? "" : " selected"} disabled>${esc(i18n.localize("CARLRPG.Tattoo.Placement.Choose"))}</option>`,
    ...Object.entries(parts).map(
      ([key, label]) =>
        `<option value="${esc(key)}"${key === preset ? " selected" : ""}>${esc(i18n.localize(label))}</option>`,
    ),
    `<option value="${CUSTOM_PLACEMENT}"${custom ? " selected" : ""}>${esc(i18n.localize("CARLRPG.Tattoo.Placement.Custom"))}</option>`,
  ].join("");
  return showCarlDialog({
    title: i18n.format("CARLRPG.Tattoo.Placement.Title", { item: itemName }),
    classes: ["carl-tattoo-placement-dialog"],
    content: `<div class="carl-dialog-body">
        <div class="form-group">
          <label>${esc(i18n.localize("CARLRPG.Tattoo.Placement.Part"))}</label>
          <select name="part">${options}</select>
        </div>
        <div class="form-group" data-carl-custom-part${custom ? "" : " hidden"}>
          <label>${esc(i18n.localize("CARLRPG.Tattoo.Placement.CustomLabel"))}</label>
          <input type="text" name="customPart" value="${esc(custom)}"
            placeholder="${esc(i18n.localize("CARLRPG.Tattoo.Placement.CustomPlaceholder"))}" />
        </div>
        <p class="carl-dialog-hint">${esc(i18n.localize("CARLRPG.Tattoo.Placement.Hint"))}</p>
      </div>`,
    buttons: [
      {
        action: "place",
        icon: "fa-solid fa-check",
        label: "CARLRPG.Tattoo.Placement.Confirm",
        default: true,
        callback: (event, button) => readPlacement(button.form),
      },
      cancelButton(),
    ],
    onRender: (event, dialog) => {
      const root = dialog.element;
      const part = root.querySelector('select[name="part"]');
      const row = root.querySelector("[data-carl-custom-part]");
      const text = root.querySelector('input[name="customPart"]');
      const confirm = root.querySelector('button[data-action="place"]');
      // A part picked, or Custom with a label: nothing blank is stored.
      const check = () => {
        row.hidden = part.value !== CUSTOM_PLACEMENT;
        if (confirm) confirm.disabled = !readPlacement(root);
      };
      part.addEventListener("change", () => {
        check();
        if (!row.hidden) text.focus();
      });
      text.addEventListener("input", check);
      check();
    },
  });
}

/**
 * The dialog's answer, or null when it has none yet.
 * @param {HTMLElement} root
 * @returns {string|null}
 */
function readPlacement(root) {
  const part = root.querySelector('select[name="part"]')?.value ?? "";
  if (part !== CUSTOM_PLACEMENT) return part || null;
  return root.querySelector('input[name="customPart"]')?.value.trim() || null;
}
