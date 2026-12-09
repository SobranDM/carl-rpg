/**
 * An Area Attack's shape, size, and Splash, read from its text (Area of
 * Effect, pp.83-84; docs/area-templates.md): the template's spec.
 *
 * Pure: no documents, no canvas. The roll code, the migration, and the tests
 * share it.
 *
 * The book writes areas a few ways: "10ft Blast radius", "5ft Burst radius",
 * "20ft Cone", "80ft Line", "+5ft Splash", and Upgrades that grow or change
 * them ("+5ft Cone", "the burst radius increases by another 5ft", "becomes a
 * 100ft Line instead", "becomes an 80ft Line attack (and keeps the Blast)",
 * "you can change the range to a 15ft Cone"). Upgrades add up, tier by tier.
 */

/** The shapes (p.84): Blast from the target, the rest from the caster. */
export const AREA_SHAPES = Object.freeze(["blast", "burst", "cone", "line"]);

/** A Cone's arc (p.84) and a Line's width, in feet. */
export const CONE_ANGLE = 60;
export const LINE_WIDTH = 5;

/**
 * @typedef {object} AreaShape
 * @property {"blast"|"burst"|"cone"|"line"} type
 * @property {number} size  Radius (Blast, Burst) or length (Cone, Line), in feet.
 */

/**
 * @typedef {object} AreaSpec
 * @property {AreaShape[]} shapes  One, or a Line then the Blast at its end
 *   (Fireball Rank 10).
 * @property {number} splash  The Splash zone's extra reach, in feet (0: none).
 *   On the Blast when there's a Line too.
 * @property {boolean} scatters  A miss lands somewhere (Figure 3, p.200).
 * @property {AreaSpec|null} alternative  A shape the attacker may use instead
 *   (an option on an area that already has a shape).
 * @property {boolean} optional  The area is the attacker's choice; it can
 *   still be rolled at one target (Thunderlash Rank 15: "you can change the
 *   range to a 15ft Cone").
 */

const FT = String.raw`\s*(?:ft|feet|foot)\.?\s*`;
const SHAPE_WORD = { blast: "blast", burst: "burst", cone: "cone", line: "line" };

/** Text without HTML, entities, or runs of spaces. */
function plain(text) {
  return String(text ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first shape a text names ("10ft Blast radius", "20ft Cone"), or null. */
export function shapeIn(text) {
  const match = new RegExp(String.raw`(?<!\+\s*)\b(\d+)${FT}(Blast|Burst|Cone|Line)\b`, "i").exec(
    plain(text),
  );
  return match ? { type: SHAPE_WORD[match[2].toLowerCase()], size: Number(match[1]) } : null;
}

/** A "+Nft Splash" in a text, in feet, or 0. */
export function splashIn(text) {
  const match = new RegExp(String.raw`\+\s*(\d+)${FT}Splash\b`, "i").exec(plain(text));
  return match ? Number(match[1]) : 0;
}

/** Whether a text sends a miss somewhere (Figure 3: "roll 1d8 for direction"). */
export function scattersIn(text) {
  return /\b1d8 for direction\b|\bFigure 3\b/i.test(plain(text));
}

const clone = (spec) =>
  spec && {
    ...spec,
    shapes: spec.shapes.map((s) => ({ ...s })),
    alternative: spec.alternative ? clone(spec.alternative) : null,
  };

/**
 * One Upgrade tier's change to a spec (or a new spec, if the Attack wasn't an
 * area until now: Lightning Bolt Rank 10).
 * @param {AreaSpec|null} spec
 * @param {string} text  The tier's description.
 * @returns {AreaSpec|null}
 */
export function applyAreaUpgrade(spec, text) {
  const t = plain(text);
  if (!t) return spec;
  let next = clone(spec);
  const fresh = (shapes, extra = {}) => ({
    shapes,
    splash: 0,
    scatters: false,
    alternative: null,
    optional: false,
    ...extra,
  });
  // Growing an area a single-target Attack doesn't have yet makes one around
  // its target: Fear's "+5ft Blast radius" is a 5ft Blast.
  const grow = (type, by) => {
    if (!next) next = fresh([{ type, size: 0 }]);
    const shape = next.shapes.find((s) => s.type === type);
    if (shape) shape.size += by;
  };

  // A new shape: "becomes an 80ft Line attack (and keeps the Blast)",
  // "becomes a 100ft Line instead", "the spell's range becomes a 15ft Cone instead".
  const becomes = new RegExp(
    String.raw`\bbecomes an?\s+(\d+)${FT}(Blast|Burst|Cone|Line)\b`,
    "i",
  ).exec(t);
  // An option: "you can change the range to a 15ft Cone".
  const option = new RegExp(
    String.raw`\bcan change the range to an?\s+(\d+)${FT}(Blast|Burst|Cone|Line)\b`,
    "i",
  ).exec(t);
  if (becomes) {
    const shape = { type: SHAPE_WORD[becomes[2].toLowerCase()], size: Number(becomes[1]) };
    const keepsBlast = /\bkeeps the Blast\b/i.test(t);
    const blast = next?.shapes.find((s) => s.type === "blast");
    next = fresh(keepsBlast && blast ? [shape, blast] : [shape], {
      splash: keepsBlast ? (next?.splash ?? 0) : 0,
      scatters: next?.scatters ?? false,
    });
  } else if (option) {
    const shape = { type: SHAPE_WORD[option[2].toLowerCase()], size: Number(option[1]) };
    if (next) next.alternative = fresh([shape]);
    else next = fresh([shape], { optional: true });
  }

  // Growth: "+5ft Blast radius", "+10ft Cone", "the burst radius increases by
  // (another) 5ft".
  for (const m of t.matchAll(
    new RegExp(String.raw`\+\s*(\d+)${FT}(Blast|Burst|Cone|Line)\b`, "gi"),
  ))
    grow(SHAPE_WORD[m[2].toLowerCase()], Number(m[1]));
  for (const m of t.matchAll(
    new RegExp(String.raw`\b(blast|burst) radius increases by (?:another\s+)?(\d+)${FT}`, "gi"),
  ))
    grow(SHAPE_WORD[m[1].toLowerCase()], Number(m[2]));
  // "+5ft Splash", "+40ft Splash (on the Blast)". On a single-target Attack,
  // a Splash only (p.84): the target full, those around it half.
  for (const m of t.matchAll(new RegExp(String.raw`\+\s*(\d+)${FT}Splash\b`, "gi"))) {
    if (!next) next = fresh([{ type: "blast", size: 0 }]);
    next.splash += Number(m[1]);
  }
  return next;
}

/**
 * The area an Attack makes at its Rank: its own text, then each unlocked
 * Upgrade tier in order. An override (typed on the item, as "20ft Cone +10ft
 * Splash") wins over everything.
 * @param {{range?: string, description?: string, upgrades?: string[], override?: string, scatters?: boolean}} source
 *   upgrades: the unlocked tiers' descriptions, lowest Rank first.
 *   scatters: forced on (a thrown explosive: Throwing references Figure 3).
 * @returns {AreaSpec|null}  null: not an area (or no size given).
 */
export function areaSpecOf({
  range = "",
  description = "",
  upgrades = [],
  override = "",
  scatters = false,
} = {}) {
  if (plain(override)) {
    const shape = shapeIn(override);
    if (!shape) return null;
    return {
      shapes: [shape],
      splash: splashIn(override),
      // The shape is typed in; Figure 3 still comes from the item's text.
      scatters: !!scatters || scattersIn(description),
      alternative: null,
      optional: false,
    };
  }
  const shape = shapeIn(range) ?? shapeIn(description);
  let spec = shape
    ? {
        shapes: [shape],
        splash: splashIn(range) || splashIn(description),
        scatters: false,
        alternative: null,
        optional: false,
      }
    : null;
  for (const text of upgrades) spec = applyAreaUpgrade(spec, text);
  if (!spec) return null;
  spec.scatters = !!scatters || scattersIn(description);
  return spec;
}

/**
 * The spec as text, for a card or a tooltip: "10ft Blast radius +40ft Splash",
 * "80ft Line, then 10ft Blast radius".
 * @param {AreaSpec} spec
 * @param {(key: string) => string} [label]  A shape's name (localized), by type.
 * @returns {string}
 */
export function describeArea(spec, label = (type) => type[0].toUpperCase() + type.slice(1)) {
  if (!spec) return "";
  const parts = spec.shapes.map(
    (s) =>
      `${s.size}ft ${label(s.type)}${s.type === "blast" || s.type === "burst" ? " radius" : ""}`,
  );
  return parts.join(", then ") + (spec.splash ? ` +${spec.splash}ft Splash` : "");
}

/** Figure 3 (p.200): a d8 is a compass direction, 1 north, clockwise (ruled 2026-12-07). */
export const SCATTER_DIRECTIONS = Object.freeze({
  1: [0, -1],
  2: [1, -1],
  3: [1, 0],
  4: [1, 1],
  5: [0, 1],
  6: [-1, 1],
  7: [-1, 0],
  8: [-1, -1],
});

/**
 * How far a miss lands from its target (p.200): the amount missed by, in
 * feet, to the nearest grid square, and never less than one (ruled
 * 2026-12-07: a miss never lands on target).
 * @param {number} missedBy  Difficulty - total (positive).
 * @param {number} [squareFeet]  The grid's size.
 * @returns {number}  Feet.
 */
export function scatterFeet(missedBy, squareFeet = 5) {
  const step = squareFeet > 0 ? squareFeet : 5;
  const rounded = Math.round(Math.max(0, Number(missedBy) || 0) / step) * step;
  return Math.max(step, rounded);
}

/**
 * Where a miss lands, in grid squares from the target: the d8's direction,
 * scatterFeet's distance. A diagonal moves as many squares each way (Foundry's
 * default 5/5/5 diagonals: a 10ft diagonal is two squares).
 * @param {number} d8
 * @param {number} missedBy
 * @param {number} [squareFeet]
 * @returns {{dx: number, dy: number, feet: number, direction: number}}
 */
export function scatterOffset(d8, missedBy, squareFeet = 5) {
  const direction = Math.min(8, Math.max(1, Math.round(Number(d8) || 1)));
  const feet = scatterFeet(missedBy, squareFeet);
  const [x, y] = SCATTER_DIRECTIONS[direction];
  const squares = feet / (squareFeet > 0 ? squareFeet : 5);
  return { dx: x * squares, dy: y * squares, feet, direction };
}

/**
 * A creature's zone from the squares it covers (ruled 2026-12-07: any square
 * counts; Full beats Splash).
 * @param {{full: boolean, splash: boolean}[]} squares  Each square it covers.
 * @returns {"full"|"splash"|null}
 */
export function zoneOfSquares(squares) {
  if (squares.some((s) => s.full)) return "full";
  if (squares.some((s) => s.splash)) return "splash";
  return null;
}

/**
 * The Region shapes for a placed area (Foundry v14 shape data; Phase 0 in
 * docs/area-templates.md): the Full zone's, and the outer edge of the Splash
 * zone (null with no Splash). A Blast is an emanation around the impact
 * square; a Burst one around the caster's token; a Cone or Line starts at the
 * caster's centre with half a square more reach, so its last square counts.
 * A Line then Blast (Fireball Rank 10) puts the Blast's square at the Line's
 * end; the Splash is on the Blast.
 * @param {AreaSpec} spec
 * @param {object} at
 * @param {{x: number, y: number}} at.origin  The impact square's top-left
 *   (Blast), or the caster's centre (Cone, Line), in pixels.
 * @param {number} [at.rotation]  Degrees, 0 east, clockwise (Cone, Line).
 * @param {{x: number, y: number, width: number, height: number, shape: number}} [at.caster]
 *   The caster's token, in pixels and grid squares (Burst).
 * @param {number} at.pixelsPerFoot
 * @param {number} at.squarePixels  One grid square.
 * @param {number} [at.squareShape]  CONST.TOKEN_SHAPES.RECTANGLE_1.
 * @param {number} [at.casterHalf]  Half the caster's width in pixels (a Cone's
 *   or Line's extra reach, so it starts at the caster's edge); half a square.
 * @param {boolean} [at.gridless]  A Line's Blast is centred on its end, not
 *   snapped to the square there.
 * @returns {{full: object[], splash: object[]|null}}
 */
export function regionShapes(
  spec,
  {
    origin,
    rotation = 0,
    caster,
    pixelsPerFoot,
    squarePixels,
    squareShape = 1,
    casterHalf,
    gridless = false,
  },
) {
  const ft = (n) => n * pixelsPerFoot;
  const half = squarePixels / 2;
  const square = (x, y) => ({ type: "token", x, y, width: 1, height: 1, shape: squareShape });
  const build = (extra) => {
    const shapes = [];
    let blastAt = origin;
    for (const shape of spec.shapes) {
      const grows = shape === spec.shapes.at(-1) ? extra : 0;
      if (shape.type === "blast") {
        shapes.push({
          type: "emanation",
          base: square(blastAt.x, blastAt.y),
          radius: ft(shape.size + grows),
          gridBased: true,
        });
      } else if (shape.type === "burst") {
        const base = caster ?? { ...square(origin.x - half, origin.y - half) };
        shapes.push({
          type: "emanation",
          base: { type: "token", ...base },
          radius: ft(shape.size + grows),
          gridBased: true,
        });
      } else {
        const reach = ft(shape.size + grows) + (casterHalf ?? half);
        if (shape.type === "cone")
          shapes.push({
            type: "cone",
            x: origin.x,
            y: origin.y,
            radius: reach,
            angle: CONE_ANGLE,
            rotation,
            gridBased: true,
          });
        else
          shapes.push({
            type: "line",
            x: origin.x,
            y: origin.y,
            length: reach,
            width: ft(LINE_WIDTH),
            rotation,
            gridBased: true,
          });
        // A Blast after it lands on the Line's last square.
        const rad = (rotation * Math.PI) / 180;
        // The last square's centre: from the caster's edge, less half a square.
        const along = ft(shape.size) + (casterHalf ?? half) - half;
        const endX = origin.x + Math.cos(rad) * along;
        const endY = origin.y + Math.sin(rad) * along;
        blastAt = gridless
          ? { x: endX - half, y: endY - half }
          : {
              x: Math.floor(endX / squarePixels) * squarePixels,
              y: Math.floor(endY / squarePixels) * squarePixels,
            };
      }
    }
    return shapes;
  };
  const full = build(0);
  if (!spec.splash) return { full, splash: null };
  // The Splash grows the last shape (the Blast, in a Line then Blast).
  const splash = build(spec.splash);
  return { full, splash };
}
