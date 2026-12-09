import { scatterOffset } from "./area-spec.mjs";
import { creaturesInArea, drawArea, eraseArea, scatterPlacement } from "./area-template.mjs";
import { showCarlDialog } from "../apps/carl-dialog.mjs";
import { esc } from "./html.mjs";

/**
 * Scatter (docs/area-templates.md rulings 8, 11, 12, 17): a missed Area
 * Attack that references Figure 3 (p.200) lands elsewhere: 1d8 for the
 * direction (1 is north, clockwise), the amount missed by for how far.
 * Whoever is where it lands takes the damage.
 *
 * The card keeps the d8 as a number (flags.scatter), not as one of its
 * Rolls, so a revision that still misses moves it with the same die.
 */

const DIRECTIONS = ["", "N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/**
 * Whether the attacker picks the direction instead of rolling: a thrown
 * explosive at Throwing Rank 10 ("Choose the direction on a miss, rather
 * than roll", p.200).
 * @param {Item} skillItem
 * @param {number} rank
 * @returns {boolean}
 */
export function choosesScatter(skillItem, rank) {
  return !!skillItem?.flags?.["carl-rpg"]?.thrownItemId && rank >= 10;
}

/**
 * The scatter direction: picked (Throwing Rank 10), else rolled. A picker
 * closed without a choice rolls after all: the miss has to land somewhere.
 * @param {{choose?: boolean, name?: string, d8?: number|null}} options
 *   `d8`: a given die (a test, or a revision keeping the first).
 * @returns {Promise<{d8: number, chosen: boolean}>}
 */
export async function scatterDie({ choose = false, name = "", d8 = null } = {}) {
  if (d8 >= 1 && d8 <= 8) return { d8: Math.trunc(d8), chosen: false };
  if (choose) {
    const options = DIRECTIONS.slice(1)
      .map((key, i) => `<option value="${i + 1}">${esc(directionLabel(i + 1))}</option>`)
      .join("");
    const picked = await showCarlDialog({
      title: game.i18n.format("CARLRPG.Area.ScatterChooseTitle", { name }),
      content: `<p class="carl-dialog-hint">${esc(game.i18n.localize("CARLRPG.Area.ScatterChooseHint"))}</p>
        <div class="form-group"><label>${esc(game.i18n.localize("CARLRPG.Area.Direction"))}</label>
        <select name="direction">${options}</select></div>`,
      buttons: [
        {
          action: "choose",
          icon: "fa-solid fa-compass",
          label: "CARLRPG.Area.ScatterChoose",
          default: true,
          callback: (event, button) =>
            Number(button.form.querySelector('select[name="direction"]').value),
        },
      ],
    });
    if (picked >= 1 && picked <= 8) return { d8: picked, chosen: true };
  }
  const roll = await new Roll("1d8").evaluate();
  return { d8: roll.total, chosen: false };
}

/** "north", "northeast", ... for a d8. */
export function directionLabel(d8) {
  return game.i18n.localize(`CARLRPG.Area.Directions.${DIRECTIONS[d8] ?? "N"}`);
}

/**
 * Where a miss lands and who is there. With no placement (no map), only
 * how far and which way: the GM moves it by hand.
 * @param {object|null} area  The card's `flags.area` (or the aim's result):
 *   spec, placement, casterUuid.
 * @param {{d8: number, chosen: boolean, missedBy: number}} miss
 * @returns {{d8: number, chosen: boolean, feet: number, direction: number,
 *   rolledFeet: number, landed: {spec: object, placement: object}|null,
 *   inside: {token: TokenDocument, zone: string}[]|null}}
 */
export function scatterOutcome(area, { d8, chosen, missedBy }) {
  const caster = area?.casterUuid ? fromUuidSync(area.casterUuid) : null;
  const squareFeet = caster?.parent?.grid?.distance ?? canvas?.scene?.grid?.distance ?? 5;
  const { feet: rolledFeet, direction } = scatterOffset(d8, missedBy, squareFeet);
  if (!area?.placement || !caster?.parent) {
    return { d8, chosen, feet: rolledFeet, rolledFeet, direction, landed: null, inside: null };
  }
  const moved = scatterPlacement(area.spec, area.placement, caster, { d8, missedBy });
  return {
    d8,
    chosen,
    feet: moved.feet,
    rolledFeet,
    direction,
    landed: { spec: moved.spec, placement: moved.placement },
    inside: creaturesInArea(moved.spec, moved.placement, caster),
  };
}

/**
 * The card's line for a scatter: "Missed: it lands 10ft to the northeast
 * (d8: 2)."
 * @param {{d8: number, chosen: boolean, feet: number, rolledFeet?: number}|null} scatter
 * @returns {string}  HTML, or "".
 */
export function scatterNote(scatter) {
  if (!scatter) return "";
  const i18n = game.i18n;
  const data = {
    feet: scatter.feet,
    direction: directionLabel(scatter.direction ?? scatter.d8),
    d8: scatter.d8,
  };
  let text = i18n.format(
    scatter.chosen ? "CARLRPG.Area.ScatteredChosen" : "CARLRPG.Area.Scattered",
    data,
  );
  if (scatter.rolledFeet !== undefined && scatter.feet < scatter.rolledFeet)
    text += ` ${i18n.localize("CARLRPG.Area.ScatterEdge")}`;
  return `<p class="carl-area-scatter"><i class="fa-solid fa-person-falling-burst"></i> ${esc(text)}</p>`;
}

/**
 * Redraw an area where it now is: the old drawing erased, the new one drawn
 * for the user who placed it.
 * @param {object} area  The card's `flags.area`.
 * @param {{spec: object, placement: object}} at
 * @param {{ownerId?: string}} options
 * @returns {Promise<string[]>}  The new Region ids.
 */
export async function redrawArea(area, at, { ownerId } = {}) {
  const caster = area?.casterUuid ? fromUuidSync(area.casterUuid) : null;
  const scene = caster?.parent ?? game.scenes.get(area?.sceneId);
  await eraseArea(scene, area?.regionIds);
  if (!caster?.parent) return [];
  return drawArea(at.spec, at.placement, caster, {
    name: area.name ?? "",
    actorUuid: caster.actor?.uuid ?? null,
    ownerId: ownerId ?? game.user.id,
  });
}
