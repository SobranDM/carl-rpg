import { areaSpecOf, regionShapes, scatterOffset, shapeIn, zoneOfSquares } from "./area-spec.mjs";
import { unlockedTiers } from "./modifiers.mjs";
import { fightStamp } from "./fights.mjs";
import { showCarlDialog, cancelButton } from "../apps/carl-dialog.mjs";

/**
 * Area Attacks aimed on the battle map (docs/area-templates.md): place the
 * area as a Scene Region, see who's inside, pick the foe the Attack is rolled
 * against. The geometry is area-spec.mjs's; this is the canvas side.
 */

const SYSTEM = "carl-rpg";
const FULL_COLOR = "#c0392b";
const SPLASH_COLOR = "#e67e22";

/**
 * The area an item makes at a Rank: its override field, else its text and
 * unlocked Upgrade tiers (area-spec.mjs areaSpecOf).
 * @param {Item|null} item
 * @param {number} [rank]
 * @param {{override?: boolean}} [options]  override: false reads the text
 *   only (the sheet's hint for a blank override).
 * @returns {import("./area-spec.mjs").AreaSpec|null}
 */
export function itemAreaSpec(item, rank, { override = true } = {}) {
  if (!item) return null;
  const sys = item.system ?? {};
  return areaSpecOf({
    range: sys.range ?? "",
    description: sys.description ?? "",
    upgrades: unlockedTiers(item, rank).map((u) => u.description ?? ""),
    override: override ? (sys.areaOverride ?? "") : "",
  });
}

/**
 * A range in feet ("80 feet", "60ft"), or null: none printed, or the range
 * is itself the area ("20ft Cone").
 * @param {string} text
 * @returns {number|null}
 */
export function rangeFeet(text) {
  const plain = String(text ?? "");
  // "60ft range, 10ft Blast radius": the range, beside the shape.
  const stated = /(\d+)\s*(?:ft|feet|foot)\.?\s+range\b/i.exec(plain);
  if (stated) return Number(stated[1]);
  if (shapeIn(plain)) return null;
  const m = /(\d+)\s*(?:ft\b|feet\b|foot\b|')/i.exec(plain);
  return m ? Number(m[1]) : null;
}

/**
 * The actor's token on the scene being viewed, when the template can be used
 * there: a square or gridless map (hex: the mapless way).
 * @param {Actor} actor
 * @returns {TokenDocument|null}
 */
export function mapTokenFor(actor) {
  if (!canvas?.ready || !canvas.scene || canvas.grid?.isHexagonal) return null;
  const doc = actor?.isToken ? actor.token : actor?.getActiveTokens?.(true, true)?.[0];
  return doc && doc.parent === canvas.scene ? doc : null;
}

/**
 * The scene's measurements, as regionShapes takes them, for a caster.
 * @param {TokenDocument} caster
 * @returns {object}
 */
function geometry(caster) {
  // The caster's scene, not the canvas: a revision may run while the GM
  // views another scene.
  const scene = caster.parent;
  const d = scene.dimensions;
  return {
    pixelsPerFoot: d.distancePixels,
    squarePixels: d.size,
    gridless: !!scene.grid.isGridless,
    casterHalf: ((caster.width ?? 1) * d.size) / 2,
    caster: {
      x: caster.x,
      y: caster.y,
      width: caster.width,
      height: caster.height,
      shape: caster.shape,
    },
  };
}

/** A token's centre, in pixels. */
function centreOf(doc) {
  const size = doc.parent.dimensions.size;
  return { x: doc.x + ((doc.width ?? 1) * size) / 2, y: doc.y + ((doc.height ?? 1) * size) / 2 };
}

/**
 * Where an area lands for a pointer position: a Blast on the square under it
 * (a gridless one centred there); a Burst on the caster; a Cone or Line from
 * the caster's centre, turned toward it.
 * @param {object} spec
 * @param {{x: number, y: number}} pos
 * @param {TokenDocument} caster
 * @param {boolean} snap  Turn a Cone or Line in 5-degree steps (Shift: freely).
 * @returns {{origin: {x: number, y: number}, rotation: number}}
 */
function aimAt(spec, pos, caster, snap) {
  const size = canvas.dimensions.size;
  const type = spec.shapes[0].type;
  if (type === "blast") {
    const origin = canvas.grid.isGridless
      ? { x: pos.x - size / 2, y: pos.y - size / 2 }
      : canvas.grid.getTopLeftPoint(canvas.grid.getOffset(pos));
    return { origin, rotation: 0 };
  }
  const origin = centreOf(caster);
  if (type === "burst") return { origin, rotation: 0 };
  let rotation = Math.toDegrees(Math.atan2(pos.y - origin.y, pos.x - origin.x));
  rotation = snap ? Math.round(rotation / 5) * 5 : Math.round(rotation);
  return { origin, rotation: (rotation + 360) % 360 };
}

/**
 * The Region shapes for a placement: the Full zone's and the Splash zone's
 * (or null).
 * @param {object} spec
 * @param {{origin: object, rotation: number}} placement
 * @param {TokenDocument} caster
 * @returns {{full: object[], splash: object[]|null}}
 */
export function placementShapes(spec, placement, caster) {
  return regionShapes(spec, { ...geometry(caster), ...placement });
}

/**
 * Whether a placed Blast's square is within range of the caster.
 * @returns {boolean}
 */
function inRange(spec, placement, caster, range) {
  if (range === null || spec.shapes[0].type !== "blast") return true;
  const size = canvas.dimensions.size;
  const centre = { x: placement.origin.x + size / 2, y: placement.origin.y + size / 2 };
  const distance = canvas.grid.measurePath([centreOf(caster), centre]).distance;
  return distance <= range + 0.01;
}

/**
 * Aim the area on the map (canvas.regions.placeRegion, nothing created): a
 * left-click places it, Escape or a right-click cancels. Its whole extent
 * (Splash and a Line's Blast) follows the pointer.
 * @param {object} spec
 * @param {TokenDocument} caster
 * @param {{range?: number|null, name?: string}} [options]
 * @returns {Promise<{origin: object, rotation: number}|null>}
 */
export async function placeArea(spec, caster, { range = null, name = "" } = {}) {
  let current = aimAt(spec, centreOf(caster), caster, true);
  const allShapes = (placement) => {
    const { full, splash } = placementShapes(spec, placement, caster);
    return [...full, ...(splash ?? [])];
  };
  const first = allShapes(current);
  const data = {
    name: name || game.i18n.localize("CARLRPG.Area.Template"),
    color: FULL_COLOR,
    shapes: [first.at(-1)],
    levels: canvas.level ? [canvas.level.id] : [],
    visibility: CONST.REGION_VISIBILITY.ALWAYS,
  };
  const onMove = ({ shape, document, preview, position, snap }) => {
    current = aimAt(spec, position, caster, snap);
    const all = allShapes(current);
    shape.updateSource(all.at(-1));
    document.updateSource({ shapes: [...all.slice(0, -1), shape.toObject()] });
    // Foundry refreshes only when the last shape changed; the others may have.
    document.updateShapeConstraints();
    preview.renderFlags.set({ refreshShapes: true });
    return false;
  };
  const preConfirm = () => {
    if (inRange(spec, current, caster, range)) return true;
    ui.notifications.warn(game.i18n.format("CARLRPG.Area.OutOfRange", { range }));
    return false;
  };
  // A right-click skips only the last of the preview's shapes, so a Splash
  // or a Line's Blast would still come back placed: a skip cancels.
  let skipped = false;
  const preSkip = () => {
    skipped = true;
  };
  let placed;
  try {
    placed = await canvas.regions.placeRegion(data, {
      create: false,
      onMove,
      // The pointer turns a Cone or Line; the wheel does nothing.
      onRotate: () => false,
      preConfirm,
      preSkip,
    });
  } catch (err) {
    console.error("CarlRPG | Area placement failed", err);
    return null;
  }
  const doc = Array.isArray(placed) ? placed[0] : placed;
  if (skipped || !doc?.shapes?.length) return null;
  return current;
}

/**
 * The points of a token tested against an area: the centre of each grid
 * square it covers; on a gridless map, its centre and eight points just
 * inside its edge ("any part of it", ruling 3).
 * @param {TokenDocument} doc
 * @returns {{x: number, y: number}[]}
 */
function tokenPoints(doc) {
  const scene = doc.parent;
  if (!scene.grid.isGridless) {
    return doc.getOccupiedGridSpaceOffsets().map((o) => scene.grid.getCenterPoint(o));
  }
  const size = scene.dimensions.size;
  const w = (doc.width ?? 1) * size;
  const h = (doc.height ?? 1) * size;
  const points = [];
  for (const fx of [0.1, 0.5, 0.9])
    for (const fy of [0.1, 0.5, 0.9]) points.push({ x: doc.x + w * fx, y: doc.y + h * fy });
  return points;
}

/**
 * Every creature inside a placed area, with its zone (ruling 3: any square
 * in it; Full beats Splash). A Burst, Cone, or Line leaves the caster out
 * (ruling 4); a Blast can catch them.
 * @param {object} spec
 * @param {{origin: object, rotation: number}} placement
 * @param {TokenDocument} caster
 * @returns {{token: TokenDocument, zone: "full"|"splash"}[]}  Full first.
 */
export function creaturesInArea(spec, placement, caster) {
  const scene = caster.parent;
  const { full, splash } = placementShapes(spec, placement, caster);
  const region = (shapes) =>
    shapes
      ? new CONFIG.Region.documentClass({ name: "area", shapes, levels: [] }, { parent: scene })
      : null;
  const fullRegion = region(full);
  const splashRegion = region(splash);
  const leaveOutCaster = spec.shapes.some((s) => s.type !== "blast");
  const inside = [];
  for (const doc of scene.tokens) {
    if (!doc.actor) continue;
    if (leaveOutCaster && doc.id === caster.id) continue;
    const squares = tokenPoints(doc).map((p) => {
      const point = { ...p, elevation: doc.elevation ?? 0 };
      return { full: fullRegion.testPoint(point), splash: !!splashRegion?.testPoint(point) };
    });
    const zone = zoneOfSquares(squares);
    if (zone) inside.push({ token: doc, zone });
  }
  return inside.sort((a, b) => (a.zone === b.zone ? 0 : a.zone === "full" ? -1 : 1));
}

/**
 * Whether a creature caught in an area is kept from this user's view of a
 * card (ruling 14): GM-hidden, or on the map they're viewing and out of
 * their sight - unless it's their own. The GM sees everyone. Read when the
 * card is drawn: a creature seen later shows once it's drawn again.
 * @param {string|null|undefined} uuid  The creature's token (or actor).
 * @returns {boolean}
 */
export function hiddenFromUser(uuid) {
  if (game.user.isGM || !uuid) return false;
  const doc = fromUuidSync(uuid);
  if (!doc || doc.actor?.isOwner || doc.isOwner) return false;
  if (doc.hidden) return true;
  return doc.parent === canvas?.scene && !!doc.object && !doc.object.visible;
}

/** A token as rollAttack's targets take it: its placeable, else token-like. */
export const asTarget = (doc) => doc.object ?? { actor: doc.actor, document: doc, name: doc.name };

/**
 * Where a missed Figure 3 Attack lands (rulings 8, 11, 12, 17): its Blast
 * moved in the d8's direction by the miss (rounded to the nearest square, at
 * least one), square by square, stopping at the scene's edge. A Line then
 * Blast keeps only the Blast: the Line hits nothing. Anything else moves
 * whole.
 * @param {object} spec
 * @param {{origin: object, rotation: number}} placement
 * @param {TokenDocument} caster
 * @param {{d8: number, missedBy: number}} miss
 * @returns {{spec: object, placement: object, feet: number, direction: number}}
 *   `feet`: how far it went, short of the roll's at the edge.
 */
export function scatterPlacement(spec, placement, caster, { d8, missedBy }) {
  const scene = caster.parent;
  const size = scene.dimensions.size;
  const { dx, dy, direction } = scatterOffset(d8, missedBy, scene.grid.distance);
  let moved = spec;
  let origin = placement.origin;
  if (spec.shapes.at(-1)?.type === "blast" && spec.shapes.length > 1) {
    const { full } = placementShapes(spec, placement, caster);
    origin = { x: full.at(-1).base.x, y: full.at(-1).base.y };
    moved = { ...spec, shapes: [spec.shapes.at(-1)] };
  }
  // Square by square, so a diagonal stops at the edge, not slides along it.
  const rect = scene.dimensions.sceneRect;
  const on = (x, y) =>
    x >= rect.x &&
    y >= rect.y &&
    x + size <= rect.x + rect.width &&
    y + size <= rect.y + rect.height;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const sx = Math.sign(dx) * size;
  const sy = Math.sign(dy) * size;
  let { x, y } = origin;
  let taken = 0;
  while (taken < steps && on(x + sx, y + sy)) {
    x += sx;
    y += sy;
    taken += 1;
  }
  return {
    spec: moved,
    placement: { origin: { x, y }, rotation: placement.rotation },
    feet: taken * scene.grid.distance,
    direction,
  };
}

/**
 * The token a Mob's Area Attack comes from on the map being viewed: the one
 * given (the Declare HUD's), else its own. Null with no map, on a hex grid,
 * or when it's on another scene.
 * @param {Actor} actor
 * @param {TokenDocument|Token|null} [token]
 * @returns {TokenDocument|null}
 */
export function mapCaster(actor, token = null) {
  const doc = token?.document ?? token;
  if (!doc) return mapTokenFor(actor);
  if (!canvas?.ready || canvas.grid?.isHexagonal) return null;
  return doc.parent === canvas.scene ? doc : null;
}

/**
 * Aim a Mob's Area Attack (docs/area-templates.md ruling 7): placed and
 * drawn like a crawler's, with no pick and no roll: everyone inside is a
 * target, in their zone.
 * @param {TokenDocument} caster
 * @param {object} spec
 * @param {{range?: number|null, name?: string}} [options]
 * @returns {Promise<object|null>}  aimAreaAttack's shape (picked: null);
 *   null if cancelled.
 */
export async function aimMobArea(caster, spec, { range = null, name = "" } = {}) {
  const placement = await placeArea(spec, caster, { range, name });
  if (!placement) return null;
  const scene = caster.parent;
  const regionIds = await drawArea(spec, placement, caster, {
    name,
    actorUuid: caster.actor?.uuid ?? null,
  });
  const inside = creaturesInArea(spec, placement, caster);
  return {
    spec,
    placement,
    targets: inside.map((e) => asTarget(e.token)),
    splash: new Set(inside.flatMap((e, i) => (e.zone === "splash" ? [i] : []))),
    picked: null,
    casterUuid: caster.uuid,
    name,
    sceneId: scene.id,
    regionIds,
    discard: () => eraseArea(scene, regionIds),
  };
}

/**
 * What a card or declaration keeps of an aimed area: where it is and its
 * drawing (to erase it - Phase 5 - or move it).
 * @param {object} area  aimAreaAttack's or aimMobArea's.
 * @returns {object}
 */
export function areaRecord(area) {
  const { spec, placement, casterUuid, name, sceneId, regionIds } = area;
  return { spec, placement, casterUuid, name, sceneId, regionIds };
}

/**
 * Whether the user can see a token (ruling 14): the GM always; a player, if
 * it isn't hidden and their vision reaches it.
 * @param {TokenDocument} doc
 * @returns {boolean}
 */
export function canSeeToken(doc) {
  if (game.user.isGM) return true;
  if (doc.hidden) return false;
  return doc.object ? !!doc.object.visible : true;
}

/**
 * Whether a token is the attacker's foe, by disposition (ruling 15): the
 * opposite side's. A neutral attacker's foes are the hostile ones.
 * @param {TokenDocument} attacker
 * @param {TokenDocument} other
 * @returns {boolean}
 */
export function isFoe(attacker, other) {
  const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
  const mine = attacker.disposition;
  const theirs = other.disposition;
  if (mine === FRIENDLY) return theirs === HOSTILE;
  if (mine === HOSTILE) return theirs === FRIENDLY;
  return theirs === HOSTILE;
}

/**
 * Who the roll may be made against (rulings 13, 22, 24): foes the user can
 * see in the Full zone; with none there, those in the Splash zone. With no
 * foe they can see inside (empty, only allies, or only hidden creatures):
 * nobody, and the roll is Unopposed. Allies caught in it Evade.
 * @param {{token: TokenDocument, zone: string}[]} inside
 * @param {TokenDocument} caster
 * @param {(doc: TokenDocument) => boolean} [canSee]
 * @returns {Set<TokenDocument>}
 */
export function pickableIn(inside, caster, canSee = canSeeToken) {
  // Never the attacker (a Blast on their own square).
  const isCaster = (doc) => doc === caster || (!!caster.id && doc.id === caster.id);
  const seen = inside.filter((e) => !isCaster(e.token) && canSee(e.token));
  const foes = seen.filter((e) => isFoe(caster, e.token));
  const full = foes.filter((e) => e.zone === "full");
  return new Set((full.length ? full : foes).map((e) => e.token));
}

/**
 * The Level a drawn area goes on: the one being viewed, else the scene's
 * first (a revision while the GM views another scene).
 * @param {Scene} scene
 * @returns {string[]}
 */
function regionLevels(scene) {
  if (scene === canvas?.scene && canvas.level) return [canvas.level.id];
  const first = scene.levels?.contents?.[0]?.id;
  return first ? [first] : [];
}

/**
 * Draw the placed area for everyone to see: a Full Region, and a Splash
 * Region around it. Nothing (and no error) if the user can't create
 * Regions; the Attack works the same.
 * @param {object} spec
 * @param {{origin: object, rotation: number}} placement
 * @param {TokenDocument} caster
 * @param {{name: string, actorUuid?: string, ownerId?: string}} info  `ownerId`: who
 *   placed it (a revision redraws it on the GM client).
 * @returns {Promise<string[]>}  The Region ids.
 */
export async function drawArea(
  spec,
  placement,
  caster,
  { name, actorUuid = null, ownerId = game.user.id },
) {
  const scene = caster.parent;
  const { full, splash } = placementShapes(spec, placement, caster);
  const base = {
    levels: regionLevels(scene),
    visibility: CONST.REGION_VISIBILITY.ALWAYS,
    ownership: { [ownerId]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    // The fight and round it's drawn in, for its cleanup (area-cleanup.mjs).
    flags: {
      [SYSTEM]: { area: { actorUuid, createdAt: Date.now(), ...fightStamp(caster.actor) } },
    },
  };
  const data = [{ ...base, name, color: FULL_COLOR, shapes: full }];
  if (splash) {
    data.push({
      ...base,
      name: game.i18n.format("CARLRPG.Area.SplashName", { name }),
      color: SPLASH_COLOR,
      // A ring around the Full zone: its shapes cut out.
      shapes: [...splash, ...full.map((s) => ({ ...s, hole: true }))],
    });
  }
  try {
    const created = await scene.createEmbeddedDocuments("Region", data);
    return created.map((r) => r.id);
  } catch (err) {
    console.warn("CarlRPG | Could not draw the area", err);
    return [];
  }
}

/**
 * Delete drawn areas (a cancelled Attack's, or at cleanup).
 * @param {Scene|null} scene
 * @param {string[]} ids
 */
export async function eraseArea(scene, ids) {
  const live = (ids ?? []).filter((id) => scene?.regions.has(id));
  if (!live.length) return;
  try {
    await scene.deleteEmbeddedDocuments("Region", live);
  } catch (err) {
    console.warn("CarlRPG | Could not erase the area", err);
  }
}

/**
 * The pick dialog: everyone inside, Full then Splash; a radio on each
 * pickable creature, with its Difficulty and Advantage (and the breakdown in
 * a tooltip). Only creatures the user can see are listed.
 * @param {object} args
 * @param {string} args.title
 * @param {{token: TokenDocument, zone: string}[]} args.inside
 * @param {Set<TokenDocument>} args.pickable
 * @param {(doc: TokenDocument) => Promise<{difficulty: number|null, mode: string, detail: string}>} args.summarize
 * @param {(doc: TokenDocument) => boolean} [args.canSee]
 * @returns {Promise<TokenDocument|null>}
 */
export async function promptAreaPick({ title, inside, pickable, summarize, canSee }) {
  const visible = canSee ?? canSeeToken;
  const modeLabel = {
    advantage: "CARLRPG.Area.Advantage",
    disadvantage: "CARLRPG.Area.Disadvantage",
    normal: "",
  };
  const rows = [];
  let first = true;
  for (const { token, zone } of inside) {
    if (!visible(token)) continue;
    const canPick = pickable.has(token);
    const summary = canPick ? await summarize(token) : null;
    rows.push({
      id: token.id,
      name: token.name,
      img: token.texture?.src ?? token.actor?.img ?? "",
      zone: game.i18n.localize(
        zone === "splash" ? "CARLRPG.Area.ZoneSplash" : "CARLRPG.Area.ZoneFull",
      ),
      foe: canPick,
      checked: canPick && first,
      difficulty: summary?.difficulty ?? "",
      mode:
        summary?.mode && modeLabel[summary.mode] ? game.i18n.localize(modeLabel[summary.mode]) : "",
      detail: summary?.detail ?? "",
    });
    if (canPick) first = false;
  }
  const picked = await showCarlDialog({
    title,
    template: "systems/carl-rpg/templates/dialog/area-pick.hbs",
    context: { rows },
    classes: ["carl-area-pick-dialog"],
    position: { width: 520 },
    buttons: [
      {
        action: "roll",
        icon: "fa-solid fa-dice-d20",
        label: "CARLRPG.Dialog.Roll",
        default: true,
        callback: (event, button) =>
          button.form.querySelector('input[name="pick"]:checked')?.value || null,
      },
      cancelButton(),
    ],
  });
  // A row's tooltip outlives the closed dialog otherwise.
  game.tooltip?.deactivate?.();
  if (!picked) return null;
  return inside.find((e) => e.token.id === picked)?.token ?? null;
}

/**
 * The whole template step for a crawler's Area Attack: aim it, draw it, and
 * pick the foe. What it gives back is what rollAttack takes: the targets (the
 * picked one first) and which are in the Splash zone.
 * @param {Actor} actor
 * @param {Item} item  The Skill or Spell (for its name and range).
 * @param {object} spec
 * @param {object} options
 * @param {(doc: TokenDocument) => Promise<object>} options.summarize  A foe's Difficulty and Advantage.
 * @returns {Promise<false|null|AreaAim>}  false: no map (the mapless way);
 *   null: cancelled, nothing spent or left on the map.
 *
 * @typedef {object} AreaAim
 * @property {object} spec
 * @property {{origin: object, rotation: number}} placement
 * @property {object[]} targets  Token-like: the picked foe first, then the rest inside.
 * @property {Set<number>} splash  Indices into targets in the Splash zone.
 * @property {object|null} picked  The target rolled against (null: Unopposed).
 * @property {string} casterUuid  The attacker's token.
 * @property {string} name  The Attack's name, for the drawn Regions.
 * @property {string} sceneId
 * @property {string[]} regionIds
 * @property {() => Promise<void>} discard  Erase the drawn area.
 */
export async function aimAreaAttack(actor, item, spec, { summarize }) {
  const caster = mapTokenFor(actor);
  if (!caster || !spec) return false;
  // Foundry's own rule for placing a Region (placeRegion skips it, nothing
  // being created there).
  if (game.paused && !game.user.isGM) {
    ui.notifications.warn("GAME.PausedWarning", { localize: true });
    return null;
  }
  const placement = await placeArea(spec, caster, {
    range: rangeFeet(item.system?.range),
    name: item.name,
  });
  if (!placement) return null;
  const scene = caster.parent;
  const regionIds = await drawArea(spec, placement, caster, {
    name: item.name,
    actorUuid: actor.uuid,
  });
  const discard = () => eraseArea(scene, regionIds);
  const inside = creaturesInArea(spec, placement, caster);
  const pickable = pickableIn(inside, caster);
  let picked = null;
  if (pickable.size) {
    picked = await promptAreaPick({
      title: game.i18n.format("CARLRPG.Area.PickTitle", { name: item.name }),
      inside,
      pickable,
      summarize,
    });
    if (!picked) {
      await discard();
      return null;
    }
  }
  const ordered = picked
    ? [inside.find((e) => e.token === picked), ...inside.filter((e) => e.token !== picked)]
    : inside;
  return {
    spec,
    placement,
    targets: ordered.map((e) => asTarget(e.token)),
    splash: new Set(ordered.flatMap((e, i) => (e.zone === "splash" ? [i] : []))),
    picked: picked ? asTarget(picked) : null,
    casterUuid: caster.uuid,
    name: item.name,
    sceneId: scene.id,
    regionIds,
    discard,
  };
}
