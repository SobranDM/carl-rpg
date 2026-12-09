import {
  areaSpecOf,
  regionShapes,
  scatterFeet,
  scatterOffset,
  zoneOfSquares,
} from "../../helpers/area-spec.mjs";
import {
  creaturesInArea,
  drawArea,
  isFoe,
  itemAreaSpec,
  pickableIn,
  rangeFeet,
  scatterPlacement,
} from "../../helpers/area-template.mjs";
import { scatterOutcome } from "../../helpers/area-scatter.mjs";
import { explosiveOf } from "../../helpers/thrown.mjs";
import { mobAreaSpec } from "../../helpers/mob-attacks.mjs";
import { waitFor } from "../helpers.mjs";
import {
  declaredAttacks,
  recordDeclaration,
  removeDeclaration,
} from "../../helpers/declarations.mjs";

/**
 * Area Attack templates (docs/area-templates.md): the area read from an
 * item's text, the Region shapes it makes, scatter, zones, and who the roll
 * may be made against. The placement itself needs the mouse; it was checked
 * by hand on a scratch scene.
 */
export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.area-templates",
    (context) => {
      const { describe, it, assert, before, after } = context;
      const fireball = (upgrades) =>
        areaSpecOf({
          range: "80 feet",
          description:
            "Base Damage: 1d12 + INT Fire, 10ft Blast radius. On Fail, roll 1d8 for direction (see Figure 3, p. 200).",
          upgrades,
        });

      describe("areaSpecOf", function () {
        it("reads a Blast, and that it scatters (Figure 3)", function () {
          const spec = fireball([]);
          assert.deepEqual(spec.shapes, [{ type: "blast", size: 10 }]);
          assert.isTrue(spec.scatters);
        });

        it("a Line that keeps its Blast, and Splash on the Blast (Fireball Rank 15)", function () {
          const spec = fireball([
            "+1d12 base damage.",
            "+1d12 base damage and becomes an 80ft Line attack (and keeps the Blast)",
            "+1d12 base damage and +40ft Splash (on the Blast)",
          ]);
          assert.deepEqual(spec.shapes, [
            { type: "line", size: 80 },
            { type: "blast", size: 10 },
          ]);
          assert.equal(spec.splash, 40);
        });

        it("Upgrade sizes add up, tier by tier (ruling 21)", function () {
          const spec = areaSpecOf({
            range: "10ft Cone",
            upgrades: ["+5ft Cone", "+10ft Cone", "+15ft Cone"],
          });
          assert.deepEqual(spec.shapes, [{ type: "cone", size: 40 }]);
        });

        it("Splash on a single-target Attack is a 0ft Blast plus Splash (p.84)", function () {
          const spec = areaSpecOf({ range: "30 feet", upgrades: ["+5ft Splash"] });
          assert.deepEqual(spec.shapes, [{ type: "blast", size: 0 }]);
          assert.equal(spec.splash, 5);
        });

        it('"can change the range to a Cone" is optional on a single-target Attack', function () {
          const spec = areaSpecOf({
            range: "50 feet",
            upgrades: [
              "+1d10.",
              "AP",
              "+1d10 base damage, and you can change the range to a 15ft Cone attack.",
            ],
          });
          assert.isTrue(spec.optional);
          assert.deepEqual(spec.shapes, [{ type: "cone", size: 15 }]);
        });

        it("a single-target Attack has none; an override wins", function () {
          assert.isNull(areaSpecOf({ range: "30 feet", description: "single" }));
          const spec = areaSpecOf({ range: "30 feet", override: "20ft Cone +10ft Splash" });
          assert.deepEqual(spec.shapes, [{ type: "cone", size: 20 }]);
          assert.equal(spec.splash, 10);
        });

        it("an Area typed by hand keeps Figure 3 from the text", function () {
          const spec = areaSpecOf({
            range: "80 feet",
            description:
              "Damage, 10ft Blast radius. On Fail, roll 1d8 for direction (see Figure 3).",
            override: "15ft Blast",
          });
          assert.deepEqual(spec.shapes, [{ type: "blast", size: 15 }]);
          assert.isTrue(spec.scatters);
        });

        it("itemAreaSpec reads unlocked tiers only, and can skip the override", function () {
          const item = {
            system: {
              range: "30 feet",
              description: "",
              areaOverride: "20ft Line",
              upgrades: [
                { rankThreshold: 5, description: "+5ft Blast radius" },
                { rankThreshold: 10, description: "+5ft Blast radius" },
              ],
            },
          };
          assert.deepEqual(itemAreaSpec(item, 5).shapes, [{ type: "line", size: 20 }]);
          assert.deepEqual(itemAreaSpec(item, 5, { override: false }).shapes, [
            { type: "blast", size: 5 },
          ]);
          assert.isNull(itemAreaSpec(item, 1, { override: false }));
        });
      });

      describe("rangeFeet", function () {
        it("a distance, but not an area or a word", function () {
          assert.equal(rangeFeet("80 feet"), 80);
          assert.equal(rangeFeet("60ft"), 60);
          assert.isNull(rangeFeet("20ft Cone"));
          assert.isNull(rangeFeet("Self"));
        });

        it("a range printed beside the shape (Fire Blast)", function () {
          assert.equal(rangeFeet("60ft range, 10ft Blast radius"), 60);
        });
      });

      describe("scatter (Figure 3, rulings 11 and 12)", function () {
        it("the miss rounds to the nearest 5ft, at least 5ft", function () {
          assert.deepEqual(
            [0, 1, 2, 3, 7, 8, 13].map((n) => scatterFeet(n)),
            [5, 5, 5, 5, 5, 10, 15],
          );
        });

        it("1 is north, clockwise", function () {
          assert.deepEqual(scatterOffset(1, 10), { dx: 0, dy: -2, feet: 10, direction: 1 });
          assert.deepEqual(scatterOffset(4, 5), { dx: 1, dy: 1, feet: 5, direction: 4 });
          assert.deepEqual(scatterOffset(7, 12), { dx: -2, dy: 0, feet: 10, direction: 7 });
        });
      });

      describe("zones (ruling 3)", function () {
        it("any square in it counts; Full beats Splash", function () {
          assert.equal(
            zoneOfSquares([
              { full: false, splash: true },
              { full: true, splash: true },
            ]),
            "full",
          );
          assert.equal(zoneOfSquares([{ full: false, splash: true }]), "splash");
          assert.isNull(zoneOfSquares([{ full: false, splash: false }]));
        });
      });

      describe("regionShapes", function () {
        const at = { pixelsPerFoot: 20, squarePixels: 100 };

        it("a Blast is an emanation around its square; Splash grows it", function () {
          const { full, splash } = regionShapes(
            { shapes: [{ type: "blast", size: 10 }], splash: 5 },
            { ...at, origin: { x: 500, y: 500 } },
          );
          assert.equal(full[0].type, "emanation");
          assert.equal(full[0].radius, 200);
          assert.equal(splash[0].radius, 300);
        });

        it("a Cone reaches half a square past its size, from a 1x1 caster", function () {
          const { full, splash } = regionShapes(
            { shapes: [{ type: "cone", size: 15 }], splash: 0 },
            { ...at, origin: { x: 550, y: 550 }, rotation: 90 },
          );
          assert.equal(full[0].radius, 350);
          assert.equal(full[0].angle, 60);
          assert.isNull(splash);
        });

        it("from a 2x2 caster, it starts at the caster's edge", function () {
          const { full } = regionShapes(
            { shapes: [{ type: "line", size: 20 }], splash: 0 },
            { ...at, origin: { x: 500, y: 500 }, casterHalf: 100 },
          );
          assert.equal(full[0].length, 500);
        });

        it("a Line's Blast lands on its last square", function () {
          const { full, splash } = regionShapes(
            {
              shapes: [
                { type: "line", size: 80 },
                { type: "blast", size: 10 },
              ],
              splash: 40,
            },
            { ...at, origin: { x: 550, y: 550 }, rotation: 0 },
          );
          assert.equal(full.length, 2);
          assert.equal(full[1].base.x, 2100);
          assert.equal(splash[1].radius, 1000);
          assert.equal(splash[0].length, full[0].length);
        });
      });

      describe("scatter on a scene not being viewed (rulings 8, 17)", function () {
        let scene = null;
        let actor = null;
        let caster = null;
        const blast = { shapes: [{ type: "blast", size: 0 }], splash: 0, scatters: true };

        before(async function () {
          actor = await Actor.create({ name: "Quench Scatter Probe", type: "character" });
          scene = await Scene.create({
            name: "Quench Scatter (scratch)",
            width: 1000,
            height: 1000,
            padding: 0,
            grid: { type: 1, size: 100, distance: 5, units: "ft" },
          });
          const data = (await actor.getTokenDocument({ x: 600, y: 500 })).toObject();
          [caster] = await scene.createEmbeddedDocuments("Token", [data]);
        });

        after(async function () {
          await scene?.delete();
          await actor?.delete();
        });

        it("moves by the miss, rounded to the square (d8 3 is east)", function () {
          const moved = scatterPlacement(
            blast,
            { origin: { x: 300, y: 500 }, rotation: 0 },
            caster,
            {
              d8: 3,
              missedBy: 9,
            },
          );
          assert.deepEqual(moved.placement.origin, { x: 500, y: 500 });
          assert.equal(moved.feet, 10);
        });

        it("a diagonal stops at the edge, not slides along it", function () {
          const moved = scatterPlacement(
            blast,
            { origin: { x: 800, y: 500 }, rotation: 0 },
            caster,
            {
              d8: 2,
              missedBy: 20,
            },
          );
          assert.deepEqual(moved.placement.origin, { x: 900, y: 400 });
          assert.equal(moved.feet, 5);
        });

        it("a Line then Blast scatters only its Blast", function () {
          const spec = {
            shapes: [
              { type: "line", size: 10 },
              { type: "blast", size: 0 },
            ],
            splash: 0,
          };
          const moved = scatterPlacement(
            spec,
            { origin: { x: 650, y: 550 }, rotation: 0 },
            caster,
            {
              d8: 5,
              missedBy: 5,
            },
          );
          assert.deepEqual(moved.spec.shapes, [{ type: "blast", size: 0 }]);
        });

        it("can land on the thrower", function () {
          const out = scatterOutcome(
            {
              spec: blast,
              placement: { origin: { x: 500, y: 500 }, rotation: 0 },
              casterUuid: caster.uuid,
            },
            { d8: 3, chosen: false, missedBy: 4 },
          );
          assert.deepEqual(
            out.inside.map((e) => [e.token.id, e.zone]),
            [[caster.id, "full"]],
          );
          const missed = creaturesInArea(
            blast,
            { origin: { x: 100, y: 100 }, rotation: 0 },
            caster,
          );
          assert.lengthOf(missed, 0);
        });

        it("with no map, only how far and which way", function () {
          const out = scatterOutcome(null, { d8: 7, chosen: false, missedBy: 12 });
          assert.equal(out.feet, 10);
          assert.equal(out.direction, 7);
          assert.isNull(out.inside);
        });
      });

      describe("cleanup (ruling 10)", function () {
        let scene = null;
        let actor = null;
        let caster = null;
        let combat = null;
        const blast = { shapes: [{ type: "blast", size: 5 }], splash: 0, scatters: false };
        const placement = { origin: { x: 300, y: 500 }, rotation: 0 };
        const draw = () => drawArea(blast, placement, caster, { name: "Quench cleanup" });
        const live = (ids) => ids.filter((id) => scene.regions.has(id));
        const gone = (ids, message) => waitFor(() => !live(ids).length, { message });

        before(async function () {
          actor = await Actor.create({ name: "Quench Cleanup Probe", type: "character" });
          scene = await Scene.create({
            name: "Quench Cleanup (scratch)",
            width: 1000,
            height: 1000,
            padding: 0,
            grid: { type: 1, size: 100, distance: 5, units: "ft" },
          });
          const data = (await actor.getTokenDocument({ x: 600, y: 500 })).toObject();
          [caster] = await scene.createEmbeddedDocuments("Token", [data]);
        });

        after(async function () {
          await combat?.delete();
          await scene?.delete();
          await actor?.delete();
        });

        it("in a fight: stamped with it, and erased once its round has passed", async function () {
          combat = await Combat.create({ scene: scene.id });
          await combat.createEmbeddedDocuments("Combatant", [
            { tokenId: caster.id, sceneId: scene.id, actorId: actor.id },
          ]);
          await combat.update({ round: 1 });
          const ids = await draw();
          const stamp = scene.regions.get(ids[0]).getFlag("carl-rpg", "area");
          assert.equal(stamp.combatId, combat.id);
          assert.equal(stamp.round, 1);
          await combat.update({ round: 2 });
          await gone(ids, "the drawing outlived its round");
        });

        it("in a fight: erased when the fight is deleted", async function () {
          const ids = await draw();
          assert.lengthOf(live(ids), ids.length, "kept within its round");
          await combat.delete();
          combat = null;
          await gone(ids, "the drawing outlived its fight");
        });

        it("outside a fight: erased once every row is resolved, kept till then", async function () {
          const ids = await draw();
          assert.isUndefined(scene.regions.get(ids[0]).getFlag("carl-rpg", "area").combatId);
          const message = await ChatMessage.create({
            content: "Quench cleanup",
            flags: {
              "carl-rpg": {
                area: { sceneId: scene.id, regionIds: ids },
                isArea: true,
                targetRows: {
                  t0: { id: "t0", hit: true, applied: false },
                  t1: { id: "t1", hit: false, applied: false },
                },
              },
            },
          });
          await message.update({ "flags.carl-rpg.targetRows.t1.applied": false });
          assert.lengthOf(live(ids), ids.length, "a row still to apply");
          await message.update({ "flags.carl-rpg.targetRows.t0.applied": true });
          await gone(ids, "the drawing outlived its applied card");
          await message.delete();
        });

        it("a declared Mob area: erased when the declaration is withdrawn", async function () {
          combat = await Combat.create({ scene: scene.id });
          await combat.update({ round: 1 });
          const ids = await draw();
          await recordDeclaration(combat, {
            mobName: "Quench",
            attackName: "Breath",
            targetRows: {},
            area: { sceneId: scene.id, regionIds: ids },
          });
          const [declared] = declaredAttacks(combat);
          assert.deepEqual(declared.area.regionIds, ids, "kept on the declaration");
          await removeDeclaration(combat, declared.id);
          await gone(ids, "the drawing outlived its withdrawn declaration");
          await combat.delete();
          combat = null;
        });

        it("erased with its card", async function () {
          const ids = await draw();
          const message = await ChatMessage.create({
            content: "Quench cleanup",
            flags: { "carl-rpg": { area: { sceneId: scene.id, regionIds: ids } } },
          });
          assert.lengthOf(live(ids), ids.length);
          await message.delete();
          await gone(ids, "the drawing outlived its card");
        });
      });

      describe("Mob Area Attacks (ruling 7)", function () {
        const mob = (range, extra = {}) =>
          mobAreaSpec({ isArea: true, range, effect: "", ...extra });

        it("read from the Range as printed", function () {
          assert.deepEqual(mob("30ft Cone").shapes, [{ type: "cone", size: 30 }]);
          assert.deepEqual(mob("15ft Burst radius").shapes, [{ type: "burst", size: 15 }]);
          assert.deepEqual(mob("25ft Line").shapes, [{ type: "line", size: 25 }]);
          const caustic = mob("20ft Cone +10ft Splash");
          assert.deepEqual(caustic.shapes, [{ type: "cone", size: 20 }]);
          assert.equal(caustic.splash, 10);
          assert.deepEqual(mob("60ft range, 10ft Blast radius").shapes, [
            { type: "blast", size: 10 },
          ]);
        });

        it("never scatters; the override wins", function () {
          assert.isFalse(
            mob("30ft Cone", { effect: "On Fail, roll 1d8 (see Figure 3)." }).scatters,
          );
          assert.deepEqual(mob("30ft Cone", { areaOverride: "10ft Blast" }).shapes, [
            { type: "blast", size: 10 },
          ]);
        });

        it("none unless marked Area, or when nothing reads as a shape", function () {
          assert.isNull(mobAreaSpec({ isArea: false, range: "30ft Cone" }));
          assert.isNull(mob("30ft range"));
        });
      });

      describe("thrown explosives (ruling 18)", function () {
        const gear = (kind, description) => ({
          type: "item",
          system: { consumable: { kind }, description },
        });

        it("dynamite: its damage and area", function () {
          const found = explosiveOf(
            gear("other", "<p>2d6 Bludgeoning damage, 5ft Blast radius +5ft Splash.</p>"),
          );
          assert.equal(found.damage, "2d6");
          assert.equal(found.damageType, "bludgeoning");
          assert.deepEqual(found.spec.shapes, [{ type: "blast", size: 5 }]);
          assert.equal(found.spec.splash, 5);
        });

        it("a Scroll or potion that names an area is not thrown; nor gear without one", function () {
          assert.isNull(explosiveOf(gear("scroll", "1d12 Fire damage, 10ft Blast radius.")));
          assert.isNull(explosiveOf(gear("other", "Heals 2d6 Health.")));
          assert.isNull(explosiveOf(gear("other", "2d6 Bludgeoning damage.")));
        });
      });

      describe("who the roll may be made against", function () {
        const { FRIENDLY, HOSTILE, NEUTRAL } = CONST.TOKEN_DISPOSITIONS;
        const tok = (name, disposition, hidden = false) => ({ name, disposition, hidden });
        const me = tok("Carl", FRIENDLY);
        const seeAll = (doc) => !doc.hidden;

        it("a foe is the other side, by disposition (ruling 15)", function () {
          assert.isTrue(isFoe(me, tok("Mob", HOSTILE)));
          assert.isFalse(isFoe(me, tok("Donut", FRIENDLY)));
          assert.isFalse(isFoe(me, tok("Shopkeeper", NEUTRAL)));
          assert.isTrue(isFoe(tok("Mob", HOSTILE), me));
        });

        it("foes in the Full zone; Splash only when there are none (ruling 22)", function () {
          const a = tok("A", HOSTILE);
          const b = tok("B", HOSTILE);
          const ally = tok("Donut", FRIENDLY);
          const both = pickableIn(
            [
              { token: a, zone: "full" },
              { token: ally, zone: "full" },
              { token: b, zone: "splash" },
            ],
            me,
            seeAll,
          );
          assert.deepEqual([...both], [a]);
          const splashOnly = pickableIn(
            [
              { token: ally, zone: "full" },
              { token: b, zone: "splash" },
            ],
            me,
            seeAll,
          );
          assert.deepEqual([...splashOnly], [b]);
        });

        it("hidden creatures can't be picked (ruling 14); none seen: Unopposed", function () {
          const hidden = tok("Lurker", HOSTILE, true);
          assert.equal(pickableIn([{ token: hidden, zone: "full" }], me, seeAll).size, 0);
        });

        it("with only allies inside, nobody: the roll is Unopposed (ruling 24)", function () {
          const ally = tok("Donut", FRIENDLY);
          const shopkeeper = tok("Shopkeeper", NEUTRAL);
          const inside = [
            { token: ally, zone: "full" },
            { token: shopkeeper, zone: "splash" },
          ];
          assert.equal(pickableIn(inside, me, seeAll).size, 0);
        });
      });
    },
    { displayName: "CarlRPG: Area Attack templates" },
  );
}
