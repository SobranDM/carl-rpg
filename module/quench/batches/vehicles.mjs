import { CarlRPGActorSheet } from "../../sheets/actor-sheet.mjs";
import {
  isVehicle,
  rollsLikeCrawler,
  diesAtZeroHb,
  takesConditions,
} from "../../helpers/actor-kinds.mjs";
import {
  vehicleStatus,
  vehicleSeatOf,
  tableSixMove,
  stepUpDegree,
  drivingOutcome,
  occupantDr,
} from "../../helpers/vehicle-state.mjs";
import {
  boardVehicle,
  exitVehicle,
  setDriver,
  applyVehiclePreset,
  activateNitrous,
} from "../../helpers/vehicles.mjs";
import { collectVehicleRows } from "../../helpers/vehicle-rows.mjs";
import {
  rollDrivingCheck,
  commitDrivingRound,
  drivingCardCurrent,
} from "../../helpers/vehicle-driving.mjs";
import { applyRamAftermath, ramFormula, rollRam } from "../../helpers/vehicle-ram.mjs";
import CarlDice from "../../dice/dice.mjs";
import { declaredAttacks } from "../../helpers/declarations.mjs";
import { actionRecord, undoAction } from "../../helpers/actions.mjs";
import { nearMissOnVehicle } from "../../helpers/reaction-state.mjs";
import { migrateVehicleWeapons } from "../../helpers/migration.mjs";
import { reactionCardFor } from "../../chat/reaction-card.mjs";
import { postDamageCard, rollAllDamage } from "../../helpers/reaction-resolve.mjs";
import { vehicleRamAttack, vehicleWeaponAttack } from "../../helpers/mob-attacks.mjs";
import { applyRow, evadeRow } from "../../chat/attack-targets-card.mjs";
import { activeRows, childRowId } from "../../helpers/attack-targets.mjs";
import {
  buildWeaponFire,
  fireVehicleWeapon,
  vehicleWeaponsOf,
} from "../../helpers/vehicle-weapons.mjs";
import { activeCooldown } from "../../helpers/cooldowns.mjs";
import { assignItemToSlot } from "../../helpers/equip-slots.mjs";
import {
  attackDifficultyParts,
  crawlerAttackRow,
  mobAttackRow,
} from "../../helpers/attack-targets.mjs";
import { addConditionToActor } from "../../helpers/conditions.mjs";
import { applyDamageToActor } from "../../chat/damage-card.mjs";
import { shouldBeDefeated } from "../../helpers/defeat.mjs";
import {
  createTestCharacter,
  createTestItem,
  createTestMob,
  createTestVehicle,
  deleteTestActor,
  deleteTestCombat,
  dropOnSheet,
  PIN_D20_MID,
  pressDialog,
  settle,
  useQuenchTimeout,
  waitFor,
  withDialog,
  withFakeTargets,
  withPinnedDice,
  withSetting,
} from "../helpers.mjs";

/**
 * Driving's and Chopper Pilot's Upgrade tiers' vehicle fields, as the pack
 * has them (p.187, p.190) - what CONFIG gave them before 0.7.0.
 */
const BOOK_TIERS = {
  Driving: [
    { rankThreshold: 5, description: "", vehicleAttackOk: true },
    { rankThreshold: 10, description: "", vehicleMove: 5, vehicleEvadeAdvantage: true },
    { rankThreshold: 15, description: "", vehicleMove: 5, vehicleStuntAdvantage: true },
  ],
  "Chopper Pilot": [
    { rankThreshold: 5, description: "", vehicleMove: 5 },
    { rankThreshold: 10, description: "", vehicleAttackOk: true },
    { rankThreshold: 15, description: "", vehicleMove: 5, vehicleStuntAdvantage: true },
  ],
};

/** A crawler owning a Skill by exact name at a Rank (the book's tiers for Driving and Chopper Pilot). */
async function crawlerWithSkill(
  label,
  name,
  rank,
  stat = "dex",
  upgrades = BOOK_TIERS[name] ?? [],
) {
  const actor = await createTestCharacter(label);
  await actor.createEmbeddedDocuments("Item", [
    { name, type: "skill", system: { rank, governingStat: stat, category: "utility", upgrades } },
  ]);
  return actor;
}

/** A built-in weapon's item data (a `mobAttack` the vehicle owns). */
function weaponData(name, system = {}) {
  return {
    name,
    type: "mobAttack",
    system: { damage: "2d6", damageType: "piercing", range: "50ft", stat: "dex", ...system },
  };
}

/** An unstarted combat with these actors as combatants. */
async function combatOf(...actors) {
  const combat = await Combat.create({});
  await combat.createEmbeddedDocuments(
    "Combatant",
    actors.map((a) => ({ actorId: a.id })),
  );
  return combat;
}

/** Put these actors aboard as passengers, after whoever is there. */
async function addPassengers(vehicle, ...actors) {
  await vehicle.update({
    "system.occupants": [
      ...vehicle.system.toObject().occupants,
      ...actors.map((a) => ({ uuid: a.uuid, role: "passenger", name: a.name })),
    ],
  });
}

/** A vehicle with this crawler at the wheel. */
async function drivenVehicle(driver, data = {}) {
  const vehicle = await createTestVehicle("driven", data);
  await vehicle.update({
    "system.occupants": [{ uuid: driver.uuid, role: "driver", name: driver.name }],
    "system.parked": false,
  });
  return vehicle;
}

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.vehicles",
    (context) => {
      const { describe, it, assert } = context;

      describe("Vehicle data (Stage 1)", function () {
        useQuenchTimeout(this);

        it("starts as an object: 10 slots of its Size, linked token, Psychic immune, no Mana", async function () {
          const v = await createTestVehicle("defaults");
          try {
            const sys = v.system;
            assert.isTrue(v.prototypeToken.actorLink);
            assert.equal(sys.size, 5);
            assert.equal(sys.hb.max, 10);
            assert.equal(sys.hb.value, 10);
            assert.equal(sys.hb.slotValue, 5, "each slot holds the Size");
            assert.equal(sys.resistancesEffective.psychic, "immune");
            assert.equal(sys.mana.max, 0);
            assert.isTrue(sys.parked);
            await v.update({ "system.hbSlotValueOverride": 6 });
            assert.equal(v.system.hb.slotValue, 6);
            assert.isTrue(isVehicle(v));
            assert.isFalse(rollsLikeCrawler(v));
            assert.isTrue(diesAtZeroHb(v));
            assert.isFalse(takesConditions(v));
          } finally {
            await deleteTestActor(v);
          }
        });

        it("a Roll Cage adds 1 DR; damage loses slots of its Size; Psychic does nothing", async function () {
          const v = await createTestVehicle("damage", { system: { dr: 3 } });
          try {
            await v.update({ "system.upgrades.rollCage": true });
            assert.equal(v.system.drEffective, 4);
            await v.update({ "system.upgrades.rollCage": false });
            await applyDamageToActor(v, { bludgeoning: 13 }, false);
            assert.equal(v.system.hb.value, 8, "13 - DR 3 = 10 = two slots of 5");
            await applyDamageToActor(v, { psychic: 40 }, true);
            assert.equal(v.system.hb.value, 8);
          } finally {
            await deleteTestActor(v);
          }
        });

        it("a Table 7 preset fills in its stats", async function () {
          const v = await createTestVehicle("preset");
          try {
            await applyVehiclePreset(v, "motorcycle");
            const s = v.system;
            assert.deepEqual(
              [s.move, s.size, s.dr, s.occupancy, s.cargo, s.driveSkill],
              [120, 4, 1, 2, 0, "Chopper Pilot"],
            );
          } finally {
            await deleteTestActor(v);
          }
        });

        it("boarding: a sheet drop, one driver at a time, capacity, getting out", async function () {
          const v = await createTestVehicle("board", { system: { occupancy: 2 } });
          const a = await createTestCharacter("rider a");
          const b = await createTestCharacter("rider b");
          const c = await createTestCharacter("rider c");
          const sheet = v.sheet;
          try {
            await sheet.render({ force: true });
            await waitFor(() => sheet.rendered);
            await dropOnSheet(sheet, sheet.element, a.toDragData());
            await waitFor(() => v.system.occupants.length === 1, {
              message: "the drop never boarded",
            });
            assert.equal(v.system.occupants[0].uuid, a.uuid);
            assert.equal(vehicleSeatOf(a)?.vehicle, v);

            await boardVehicle(v, b, { role: "driver" });
            assert.equal(v.system.occupants.length, 2);
            assert.equal(v.system.occupants.find((o) => o.uuid === b.uuid).role, "driver");
            assert.isFalse(await boardVehicle(v, c), "full");

            await setDriver(v, a.uuid);
            assert.equal(v.system.occupants.find((o) => o.uuid === a.uuid).role, "driver");
            assert.equal(
              v.system.occupants.find((o) => o.uuid === b.uuid).role,
              "passenger",
              "the old driver takes a seat",
            );
            // Seats are looked up from an index, kept until a vehicle changes.
            assert.equal(vehicleSeatOf(a)?.role, "driver", "the index follows a change of seat");
            assert.strictEqual(
              vehicleSeatOf(a),
              vehicleSeatOf(a),
              "and isn't rebuilt between changes",
            );

            await exitVehicle(v, b);
            assert.equal(v.system.occupants.length, 1);
            assert.isNull(vehicleSeatOf(b));
          } finally {
            await sheet.close();
            for (const x of [v, a, b, c]) await deleteTestActor(x);
          }
        });

        it("takes no Debuffs and can't be a combatant", async function () {
          const v = await createTestVehicle("objects");
          let combat;
          try {
            await addConditionToActor(v, "stunned");
            assert.notProperty(v.system, "conditions");
            combat = await Combat.create({});
            const created = await combat.createEmbeddedDocuments("Combatant", [{ actorId: v.id }]);
            assert.equal(created.length, 0);
            assert.equal(combat.combatants.size, 0);
          } finally {
            await deleteTestCombat(combat);
            await deleteTestActor(v);
          }
        });

        it("the sheet: Vehicle, Cargo, Details and Description tabs; Cargo takes gear only", async function () {
          const v = await createTestVehicle("sheet");
          const skill = await Item.create({
            name: `Quench skill ${foundry.utils.randomID()}`,
            type: "skill",
          });
          const sheet = v.sheet;
          try {
            await sheet.render({ force: true });
            await waitFor(() => sheet.rendered);
            assert.instanceOf(sheet, CarlRPGActorSheet);
            const tabs = [...sheet.element.querySelectorAll("nav [data-tab]")].map(
              (el) => el.dataset.tab,
            );
            assert.sameMembers(tabs, ["abilities", "items", "pet", "description"]);
            assert.include(
              sheet.element.querySelector('nav [data-tab="abilities"]').textContent,
              game.i18n.localize("CARLRPG.Tab.Vehicle"),
            );
            assert.exists(
              sheet.element.querySelector(
                'section[data-tab="abilities"] .carl-vehicle-defenses .carl-vehicle-move',
              ),
              "this round's Move, in the Vehicle tab's boxed row (0.8.10)",
            );
            assert.exists(
              sheet.element.querySelector('section[data-tab="pet"] [name="system.move"]'),
              "base Move is set up on Details",
            );
            const { result } = await dropOnSheet(sheet, sheet.element, skill.toDragData());
            assert.isNull(result);
            assert.equal(v.items.size, 0);
            // A Mob Attack is taken, as a built-in weapon (0.8.10).
            const claw = await Item.create({
              name: `Quench claw ${foundry.utils.randomID()}`,
              type: "mobAttack",
              system: { toHit: "12", damage: "1d6" },
            });
            try {
              const { result: weapon } = await dropOnSheet(sheet, sheet.element, claw.toDragData());
              assert.exists(weapon, "a Mob Attack is a weapon");
              assert.deepEqual(
                vehicleWeaponsOf(v).map((w) => w.name),
                [claw.name],
              );
            } finally {
              await claw.delete();
            }
          } finally {
            await sheet.close();
            await deleteTestActor(v);
            await skill.delete();
          }
        });
      });

      describe("Driving and combat rules (Stage 2)", function () {
        useQuenchTimeout(this);

        it("Move: the driver's Ranks add 5ft each, Nitrous doubles it, parked is 0", async function () {
          const ace = await crawlerWithSkill("ace", "Driving", 15);
          const v = await drivenVehicle(ace, { system: { move: 80 } });
          try {
            let s = vehicleStatus(v);
            assert.equal(s.driveBonus, 10, "Driving Rank 10 and 15");
            assert.equal(s.maxMove, 90);
            assert.equal(s.attackDifficulty, 10 + 18, "10 + Move ÷ 5, no Floor");
            assert.equal(s.evadeBuff, 9);
            assert.equal(s.ramDice, 5 + 9);
            await v.update({ "system.upgrades.nitrous.installed": true });
            await activateNitrous(v);
            assert.isFalse(v.system.upgrades.nitrous.installed, "one charge");
            s = vehicleStatus(v);
            assert.isTrue(s.nitrousActive);
            assert.equal(s.maxMove, 180);
            await v.update({ "system.parked": true });
            s = vehicleStatus(v);
            assert.equal(s.currentMove, 0);
            assert.equal(s.attackDifficulty, 10);
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(ace);
          }
        });

        it("Driving and Chopper Pilot as before: Attacks at 5 / 10, Evade Advantage at Driving 10, stunts at 15", async function () {
          const has = (rows, id) => rows.some((r) => r.id === id);
          for (const [name, attackRank, evadeRank] of [
            ["Driving", 5, 10],
            ["Chopper Pilot", 10, null],
          ]) {
            const driver = await crawlerWithSkill(`book ${name}`, name, 0);
            const v = await drivenVehicle(driver, { system: { move: 80, driveSkill: name } });
            try {
              const skill = driver.items.find((i) => i.name === name);
              const sword = await createTestItem(driver, "skill", "sword", {
                system: { category: "attack" },
              });
              for (const rank of [0, 4, 5, 9, 10, 14, 15]) {
                await skill.update({ "system.rank": rank });
                const at = `${name} Rank ${rank}`;
                const moveRanks = name === "Driving" ? [10, 15] : [5, 15];
                assert.equal(
                  vehicleStatus(v).driveBonus,
                  moveRanks.filter((r) => rank >= r).length * 5,
                  `${at}: Move`,
                );
                assert.equal(
                  has(
                    collectVehicleRows(driver, "attack", { skillItem: sword }),
                    "vehicle-driving",
                  ),
                  rank < attackRank,
                  `${at}: Attack Disadvantage`,
                );
                assert.equal(
                  has(collectVehicleRows(driver, "evade"), "vehicle-driving-evade"),
                  evadeRank !== null && rank >= evadeRank,
                  `${at}: Evade Advantage`,
                );
                assert.equal(
                  has(collectVehicleRows(driver, "check", { skillItem: skill }), "vehicle-stunt"),
                  rank >= 15,
                  `${at}: stunt`,
                );
                assert.isTrue(
                  has(collectVehicleRows(driver, "evade"), "vehicle-driving"),
                  `${at}: the driver's own Evade keeps its Disadvantage`,
                );
              }
            } finally {
              await deleteTestActor(v);
              await deleteTestActor(driver);
            }
          }
        });

        it("a homebrew driving Skill: its tiers give the Move, Attacks, Evade and stunt Advantage at their Ranks", async function () {
          await withSetting("currentFloor", 1, async () => {
            const pilot = await crawlerWithSkill("mech", "Mech Pilot", 4, "dex", [
              { rankThreshold: 5, description: "", vehicleMove: 10, vehicleStuntAdvantage: true },
              {
                rankThreshold: 10,
                description: "",
                vehicleAttackOk: true,
                vehicleEvadeAdvantage: true,
              },
              { rankThreshold: 15, description: "", vehicleMove: 20 },
            ]);
            const v = await drivenVehicle(pilot, {
              system: { move: 50, driveSkill: "Mech Pilot" },
            });
            const cards = [];
            const hookId = Hooks.on("createChatMessage", (m) => {
              if (m.flags?.["carl-rpg"]?.driving?.vehicleUuid === v.uuid) cards.push(m);
            });
            try {
              const mech = pilot.items.find((i) => i.name === "Mech Pilot");
              const sword = await createTestItem(pilot, "skill", "sword", {
                system: { category: "attack" },
              });
              const has = (rows, id) => rows.some((r) => r.id === id);
              const perks = () => ({
                move: vehicleStatus(v).driveBonus,
                attackDisadvantage: has(
                  collectVehicleRows(pilot, "attack", { skillItem: sword }),
                  "vehicle-driving",
                ),
                evadeAdvantage: has(collectVehicleRows(pilot, "evade"), "vehicle-driving-evade"),
                stunt: has(
                  collectVehicleRows(pilot, "check", { skillItem: mech }),
                  "vehicle-stunt",
                ),
              });
              assert.deepEqual(
                perks(),
                { move: 0, attackDisadvantage: true, evadeAdvantage: false, stunt: false },
                "Rank 4",
              );
              assert.isFalse(
                has(collectVehicleRows(pilot, "check", { skillItem: mech }), "vehicle-driving"),
                "driving it is no Disadvantage",
              );
              await mech.update({ "system.rank": 5 });
              assert.deepEqual(
                perks(),
                { move: 10, attackDisadvantage: true, evadeAdvantage: false, stunt: true },
                "Rank 5",
              );
              await mech.update({ "system.rank": 10 });
              assert.deepEqual(
                perks(),
                { move: 10, attackDisadvantage: false, evadeAdvantage: true, stunt: true },
                "Rank 10",
              );
              await mech.update({ "system.rank": 15 });
              assert.deepEqual(
                perks(),
                { move: 30, attackDisadvantage: false, evadeAdvantage: true, stunt: true },
                "Rank 15",
              );
              assert.equal(vehicleStatus(v).maxMove, 80);

              // The Driving Check rolls it: d20 10 + Rank 15 + DEX 2 = 27 vs 12.
              const degree = await withPinnedDice(PIN_D20_MID, () =>
                rollDrivingCheck(v, { skipDialog: true }),
              );
              assert.equal(degree, "amazingSuccess", "rolled with Mech Pilot");
              assert.exists(
                collectVehicleRows(pilot, "check", { skillItem: mech }).find(
                  (r) => r.id === "vehicle-amazing",
                ),
              );

              // Another vehicle's Skill gives none of it.
              await v.update({ "system.driveSkill": "Driving" });
              assert.deepEqual(
                perks(),
                { move: 0, attackDisadvantage: true, evadeAdvantage: false, stunt: false },
                "not this vehicle's Skill",
              );
            } finally {
              Hooks.off("createChatMessage", hookId);
              for (const m of cards) await m.delete();
              await deleteTestActor(v);
              await deleteTestActor(pilot);
            }
          });
        });

        it("a mounted weapon (its box, homebrew too) spares the driver's Disadvantage; an unmarked one doesn't", async function () {
          const driver = await crawlerWithSkill("joust", "Driving", 0);
          const v = await drivenVehicle(driver, { system: { move: 50 } });
          try {
            const pole = await createTestItem(driver, "skill", "Jousting Pole", {
              system: { category: "attack", mounted: true },
            });
            const lance = await createTestItem(driver, "skill", "Lance", {
              name: "Lance",
              system: { category: "attack" },
            });
            const has = (rows, id) => rows.some((r) => r.id === id);
            assert.isFalse(
              has(collectVehicleRows(driver, "attack", { skillItem: pole }), "vehicle-driving"),
              "mounted",
            );
            assert.isTrue(
              has(collectVehicleRows(driver, "attack", { skillItem: lance }), "vehicle-driving"),
              "named Lance, box unticked",
            );
            assert.isTrue(
              has(collectVehicleRows(driver, "check", { skillItem: pole }), "vehicle-driving"),
              "only its Attacks",
            );
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(driver);
          }
        });

        it("an old driving-Skill key reads as the Skill's name; a blank one can't be driven", async function () {
          const model = CONFIG.Actor.dataModels.vehicle;
          assert.equal(model.migrateData({ driveSkill: "driving" }).driveSkill, "Driving");
          assert.equal(
            model.migrateData({ driveSkill: "chopperPilot" }).driveSkill,
            "Chopper Pilot",
          );
          assert.equal(model.migrateData({ driveSkill: "Mech Pilot" }).driveSkill, "Mech Pilot");
          const old = await createTestVehicle("old key", {
            system: { driveSkill: "chopperPilot" },
          });
          const driver = await crawlerWithSkill("blank", "Driving", 5);
          const v = await drivenVehicle(driver, { system: { driveSkill: "" } });
          try {
            assert.equal(old.system.driveSkill, "Chopper Pilot");
            assert.isNull(
              await rollDrivingCheck(v, { skipDialog: true }),
              "no Skill named: no Check",
            );
          } finally {
            await deleteTestActor(old);
            await deleteTestActor(v);
            await deleteTestActor(driver);
          }
        });

        it("Table 6: every result's Move, and Shock Absorbers step a Fail up", function () {
          assert.equal(tableSixMove(80, "criticalHit", "move"), 120);
          assert.equal(tableSixMove(80, "criticalHit", "favor"), 80);
          assert.equal(tableSixMove(80, "amazingSuccess"), 80);
          assert.equal(tableSixMove(80, "standardSuccess"), 80);
          assert.equal(tableSixMove(80, "nearMissFail"), 75);
          assert.equal(tableSixMove(80, "standardFail"), 40);
          assert.equal(tableSixMove(80, "majorFail"), 40);
          assert.equal(tableSixMove(80, "criticalFail"), 0);
          assert.equal(tableSixMove(80, ""), 80);
          assert.equal(drivingOutcome("majorFail").damageSlots, 1);
          assert.equal(drivingOutcome("criticalFail").damageSlots, 3);
          assert.equal(stepUpDegree("majorFail"), "standardFail");
          assert.equal(stepUpDegree("criticalFail"), "majorFail");
        });

        it("a Driving Check records this round's result; an Amazing Success gives Advantage on the next one", async function () {
          await withSetting("currentFloor", 1, async () => {
            const driver = await crawlerWithSkill("driver", "Driving", 10);
            const v = await drivenVehicle(driver, { system: { move: 80 } });
            try {
              // d20 10 + Rank 10 + DEX +2 = 22 vs 12: Amazing Success.
              const degree = await withPinnedDice(PIN_D20_MID, () =>
                rollDrivingCheck(v, { skipDialog: true }),
              );
              assert.equal(degree, "amazingSuccess");
              assert.equal(v.system.round.degree, "amazingSuccess");
              assert.isTrue(v.system.nextCheckAdvantage);
              assert.isFalse(v.system.parked);
              const driving = driver.items.find((i) => i.name === "Driving");
              const rows = collectVehicleRows(driver, "check", { skillItem: driving });
              assert.exists(rows.find((r) => r.id === "vehicle-amazing"));

              await commitDrivingRound(v, "standardFail");
              assert.isFalse(v.system.nextCheckAdvantage);
              assert.equal(vehicleStatus(v).currentMove, 40 + 2, "half of (80 + 5 from Rank 10)");
            } finally {
              await deleteTestActor(v);
              await deleteTestActor(driver);
            }
          });
        });

        it("only the card whose result the vehicle has this round can change it", async function () {
          await withSetting("currentFloor", 1, async () => {
            const driver = await crawlerWithSkill("stale", "Driving", 10);
            const v = await drivenVehicle(driver, { system: { move: 80 } });
            const cards = [];
            const hookId = Hooks.on("createChatMessage", (m) => {
              if (m.flags?.["carl-rpg"]?.driving?.vehicleUuid === v.uuid) cards.push(m);
            });
            try {
              const driving = (m) => m.flags["carl-rpg"].driving;
              await withPinnedDice(PIN_D20_MID, () => rollDrivingCheck(v, { skipDialog: true }));
              await waitFor(() => cards.length === 1);
              assert.isTrue(drivingCardCurrent(driving(cards[0])), "the latest Check's card");
              assert.equal(v.system.round.checkId, driving(cards[0]).checkId);

              await withPinnedDice(PIN_D20_MID, () => rollDrivingCheck(v, { skipDialog: true }));
              await waitFor(() => cards.length === 2);
              assert.isFalse(drivingCardCurrent(driving(cards[0])), "replaced by a later Check");
              assert.isTrue(drivingCardCurrent(driving(cards[1])));

              await commitDrivingRound(v, "standardFail");
              assert.isFalse(
                drivingCardCurrent(driving(cards[1])),
                "a result set by hand replaces it too",
              );
              assert.isFalse(
                drivingCardCurrent({ mode: "table6", vehicleUuid: v.uuid }),
                "an old card with no Check id",
              );
              assert.isTrue(
                drivingCardCurrent({ mode: "stop", vehicleUuid: v.uuid }),
                "a stopping card never sets the round",
              );
            } finally {
              Hooks.off("createChatMessage", hookId);
              for (const m of cards) await m.delete();
              await deleteTestActor(v);
              await deleteTestActor(driver);
            }
          });
        });

        it("a new fight round redraws the Driving cards on screen, and only those", async function () {
          await withSetting("currentFloor", 1, async () => {
            const driver = await crawlerWithSkill("redraw", "Driving", 10);
            const v = await drivenVehicle(driver, { system: { move: 80 } });
            const cards = [];
            const hookId = Hooks.on("createChatMessage", (m) => {
              if (m.flags?.["carl-rpg"]?.driving?.vehicleUuid === v.uuid) cards.push(m);
            });
            const updateMessage = ui.chat.updateMessage;
            const redrawn = [];
            try {
              for (let i = 0; i < 2; i++)
                await withPinnedDice(PIN_D20_MID, () => rollDrivingCheck(v, { skipDialog: true }));
              await waitFor(() => cards.length === 2);
              const drawn = (m) => document.querySelectorAll(`[data-message-id="${m.id}"]`);
              await waitFor(() => drawn(cards[0]).length && drawn(cards[1]).length, {
                message: "the cards were never drawn",
              });
              // The first card as if scrolled out of the log.
              for (const li of drawn(cards[0])) li.remove();

              ui.chat.updateMessage = function (message, ...rest) {
                redrawn.push(message.id);
                return updateMessage.call(this, message, ...rest);
              };
              Hooks.callAll("updateCombat", { id: "fake" }, { round: 2 }, {}, game.user.id);
              assert.include(redrawn, cards[1].id, "the card on screen is redrawn");
              assert.notInclude(redrawn, cards[0].id, "a card not on screen isn't added back");
            } finally {
              delete ui.chat.updateMessage;
              Hooks.off("createChatMessage", hookId);
              for (const m of cards) await m.delete();
              await deleteTestActor(v);
              await deleteTestActor(driver);
            }
          });
        });

        it("the driver's Disadvantage: not on driving, built-in weapons or (from Driving Rank 5) Attacks; not for passengers", async function () {
          const driver = await crawlerWithSkill("rows", "Driving", 0);
          const passenger = await createTestCharacter("rows passenger");
          const v = await drivenVehicle(driver, { system: { move: 50 } });
          try {
            await v.update({
              "system.occupants": [
                ...v.system.toObject().occupants,
                { uuid: passenger.uuid, role: "passenger", name: passenger.name },
              ],
            });
            const driving = driver.items.find((i) => i.name === "Driving");
            const sword = await createTestItem(driver, "skill", "sword", {
              system: { category: "attack" },
            });
            const has = (rows, id) => rows.some((r) => r.id === id);
            assert.isTrue(
              has(collectVehicleRows(driver, "check"), "vehicle-driving"),
              "a Stat Check",
            );
            assert.isFalse(
              has(collectVehicleRows(driver, "check", { skillItem: driving }), "vehicle-driving"),
              "driving itself",
            );
            assert.isTrue(
              has(collectVehicleRows(driver, "attack", { skillItem: sword }), "vehicle-driving"),
            );
            assert.isFalse(
              has(
                collectVehicleRows(driver, "attack", { skillItem: sword, builtIn: true }),
                "vehicle-driving",
              ),
            );
            await driving.update({ "system.rank": 5 });
            assert.isFalse(
              has(collectVehicleRows(driver, "attack", { skillItem: sword }), "vehicle-driving"),
              "Driving Rank 5",
            );
            assert.isTrue(
              has(collectVehicleRows(driver, "check"), "vehicle-driving"),
              "still on other Checks",
            );
            assert.isFalse(
              has(collectVehicleRows(passenger, "check"), "vehicle-driving"),
              "passengers act freely",
            );
            const evade = collectVehicleRows(passenger, "evade").find(
              (r) => r.id === "vehicle-evade-buff",
            );
            assert.equal(evade?.value, 5, "Move 50 ÷ 10");
            await v.update({ "system.parked": true });
            assert.isFalse(
              has(collectVehicleRows(driver, "check"), "vehicle-driving"),
              "a parked car isn't driven",
            );
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(driver);
            await deleteTestActor(passenger);
          }
        });

        it("attacking a vehicle: a crawler's Difficulty has no Floor; a Mob hits if its to-hit reaches it", async function () {
          await withSetting("currentFloor", 6, async () => {
            const v = await createTestVehicle("target", { system: { move: 80, parked: false } });
            try {
              const parts = attackDifficultyParts(v, 6);
              assert.equal(parts.base, 26);
              assert.equal(parts.rows[0]?.value, -16, "head-on drops the Move part");
              const target = { uuid: v.uuid, actor: v };
              assert.isFalse(mobAttackRow({ id: "t0", target, base: 20, ownRows: [] }).row.hit);
              const hit = mobAttackRow({ id: "t0", target, base: 30, ownRows: [] }).row;
              assert.isTrue(hit.hit);
              assert.isFalse(hit.isCharacter, "no Roll Evade for a vehicle");
            } finally {
              await deleteTestActor(v);
            }
          });
        });

        it("a Near Miss on an occupant hits the vehicle instead", async function () {
          const rider = await createTestCharacter("occupant");
          const v = await createTestVehicle("shield");
          try {
            await v.update({
              "system.occupants": [{ uuid: rider.uuid, role: "passenger", name: rider.name }],
            });
            const row = crawlerAttackRow({
              id: "t0",
              target: { uuid: rider.uuid, actor: rider },
              difficulty: 15,
              attackTotal: 14,
              naturalRoll: 10,
            });
            assert.isTrue(row.hit);
            assert.equal(row.redirectUuid, v.uuid);
            assert.isTrue(
              row.isCharacter,
              "still a crawler (a reroll rebuilds from this) - redirectUuid hides Roll Evade",
            );
            const miss = crawlerAttackRow({
              id: "t0",
              target: { uuid: rider.uuid, actor: rider },
              difficulty: 15,
              attackTotal: 10,
              naturalRoll: 10,
            });
            assert.isFalse(miss.hit);
            assert.isNull(miss.redirectUuid);
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(rider);
          }
        });
      });

      describe("Ramming and exploding (Stage 3)", function () {
        useQuenchTimeout(this);

        it("ram dice: (Size + Move ÷ 10)d6 - Size 4 at Move 50 is 9d6; + Floor with a Ram Plate", async function () {
          const driver = await createTestCharacter("rammer");
          const v = await drivenVehicle(driver, { system: { size: 4, move: 50 } });
          try {
            assert.equal(ramFormula(v), "9d6");
            await v.update({ "system.upgrades.ramPlate": true });
            assert.equal(ramFormula(v), "9d6 + @floor");
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(driver);
          }
        });

        it("a ram hits its target, recoils on the rammer (half its damage, half its Move) and passes half to its occupants", async function () {
          await withSetting("currentFloor", 1, async () => {
            const driver = await crawlerWithSkill("ram driver", "Driving", 10);
            const passenger = await createTestCharacter("ram passenger");
            const target = await createTestMob("ram target", { system: { size: "Medium (4)" } });
            const v = await drivenVehicle(driver, { system: { size: 4, move: 50, dr: 2 } });
            try {
              await v.update({
                "system.occupants": [
                  ...v.system.toObject().occupants,
                  { uuid: passenger.uuid, role: "passenger", name: passenger.name },
                ],
              });
              // d20 10 + Driving 10 + DEX 2 = 22 vs the Mob's Evade 10 + 1 + F 1.
              const message = await withFakeTargets([{ actor: target }], () =>
                withPinnedDice(PIN_D20_MID, () => rollRam(v, { skipDialog: true })),
              );
              assert.exists(message, "the ram was rolled");
              const flags = () => game.messages.get(message.id).flags["carl-rpg"];
              const ram = flags().ram;
              assert.equal(
                message.rolls[1].formula,
                "9d6",
                "Size 4 + (50 + 5 from Driving Rank 10) ÷ 10",
              );
              const rows = Object.values(flags().targetRows);
              const hit = rows.find((r) => r.role === "target");
              const recoil = rows.find((r) => r.role === "recoil");
              assert.isTrue(hit.hit);
              assert.isTrue(recoil.hit);
              assert.isFalse(ram.larger, "same Size: not larger");
              assert.equal(recoil.damageOverride.bludgeoning, Math.floor(ram.raw / 2));

              const hbBefore = target.system.hb.value;
              await applyRow(game.messages.get(message.id), hit);
              assert.isBelow(target.system.hb.value, hbBefore, "the target takes the ram");

              await applyRow(game.messages.get(message.id), recoil);
              assert.equal(v.system.round.ramFactor, 0.5, "the rammer halves its Move");
              const share = Math.max(0, Math.floor(Math.floor(ram.raw / 2) / 2) - 2);
              const occupantRows = Object.values(flags().targetRows).filter(
                (r) => r.role === "occupant",
              );
              if (share > 0) {
                assert.equal(occupantRows.length, 2, "one row per occupant");
                assert.sameMembers(
                  occupantRows.map((r) => r.id),
                  [childRowId(recoil.id, 0), childRowId(recoil.id, 1)],
                );
                assert.isTrue(occupantRows.every((r) => r.damageOverride.bludgeoning === share));
              } else {
                assert.equal(occupantRows.length, 0);
              }
            } finally {
              for (const x of [v, driver, passenger, target]) await deleteTestActor(x);
            }
          });
        });

        it("rows added by an applied row get ids fixed by it: distinct per parent, numeric, after their parents", function () {
          assert.equal(childRowId("t0", 0), "t100");
          assert.equal(childRowId("t0", 1), "t101");
          assert.equal(childRowId("t1", 0), "t200");
          // Two vehicle rows applied at once (two users, or a player through
          // the GM) add rows that can't collide.
          const fromTarget = [0, 1, 2].map((i) => childRowId("t0", i));
          const fromRecoil = [0, 1, 2].map((i) => childRowId("t1", i));
          assert.lengthOf(new Set([...fromTarget, ...fromRecoil]), 6);
          const rows = Object.fromEntries(
            ["t1", "t0", ...fromRecoil, ...fromTarget].map((id) => [id, { id }]),
          );
          assert.deepEqual(
            activeRows(rows).map((r) => r.id),
            ["t0", "t1", ...fromTarget, ...fromRecoil],
          );
        });

        it("at 0 HB it explodes once: one row per occupant, no Evade, and everyone is out", async function () {
          const a = await createTestCharacter("blast a");
          const b = await createTestMob("blast b");
          const v = await createTestVehicle("boom", { system: { size: 3 } });
          try {
            await v.update({
              "system.occupants": [
                { uuid: a.uuid, role: "driver", name: a.name },
                { uuid: b.uuid, role: "passenger", name: b.name },
              ],
            });
            const before = game.messages.size;
            await v.update({ "system.hb.value": 0 });
            await waitFor(
              () =>
                game.messages.contents
                  .slice(before)
                  .some((m) => m.getFlag("carl-rpg", "explosion")),
              { message: "no explosion card" },
            );
            const card = game.messages.contents
              .slice(before)
              .find((m) => m.getFlag("carl-rpg", "explosion"));
            const rows = Object.values(card.getFlag("carl-rpg", "targetRows"));
            assert.equal(rows.length, 2);
            assert.isTrue(rows.every((r) => r.hit && !r.isCharacter));
            assert.exists(card.getFlag("carl-rpg", "damageByType").fire);
            await waitFor(() => v.system.occupants.length === 0);
            assert.isTrue(shouldBeDefeated(v));
            await v.update({ "system.hb.value": 0, "system.model": "wreck" });
            await settle(150);
            const blasts = game.messages.contents
              .slice(before)
              .filter((m) => m.getFlag("carl-rpg", "explosion"));
            assert.equal(blasts.length, 1, "only once");
          } finally {
            for (const x of [v, a, b]) await deleteTestActor(x);
          }
        });
      });

      describe("Built-in weapons and upgrades (Stage 4)", function () {
        useQuenchTimeout(this);

        it("a built-in weapon is fired with the gunner's Rank and Stat, and spares the driver's Disadvantage", async function () {
          const gunner = await crawlerWithSkill("gunner", "Aiming", 4, "dex");
          const v = await drivenVehicle(gunner);
          try {
            const [turret] = await v.createEmbeddedDocuments("Item", [
              weaponData("Turret", { damage: "4d12", range: "100ft", skill: "Aiming" }),
            ]);
            const fire = buildWeaponFire(v, turret.id, gunner);
            assert.equal(fire.item.system.rank, 4);
            assert.equal(fire.item.system.governingStat, "dex");
            assert.equal(fire.item.system.baseDamage.dice, "4d12");
            assert.deepEqual(fire.castAs.builtIn, { vehicleUuid: v.uuid, weaponId: turret.id });
            const rows = collectVehicleRows(gunner, "attack", {
              skillItem: fire.item,
              builtIn: true,
            });
            assert.notExists(rows.find((r) => r.id === "vehicle-driving"));
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(gunner);
          }
        });

        it('a gunner\'s worn "+2 Handgun" gear raises the Rank a built-in gun fires at', async function () {
          const gunner = await crawlerWithSkill("bonus gunner", "Handgun", 3, "dex");
          const v = await drivenVehicle(gunner);
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Gun", { damage: "2d6", range: "50ft", skill: "Handgun" }),
            ]);
            const sight = await createTestItem(gunner, "item", "Gun Sight", {
              name: "Gun Sight",
              system: {
                slots: ["head"],
                changes: [{ targetType: "skillRank", target: "Handgun", mode: "add", value: "2" }],
              },
            });
            assert.equal(
              buildWeaponFire(v, gun.id, gunner).item.system.rank,
              3,
              "carried, it gives nothing",
            );
            await assignItemToSlot(gunner, { slotType: "gear", slotKey: "head" }, sight);
            const fire = buildWeaponFire(v, gun.id, gunner);
            assert.equal(fire.item.system.rank, 5, "worn: Rank 3 + 2");
            assert.equal(fire.castAs.rank, 5);
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(gunner);
          }
        });
      });

      describe("Mob crews, occupant DR and riding along (0.8.10, #57)", function () {
        useQuenchTimeout(this);

        it("a vehicle made with the old weapons list gets weapon items, Skill and Stat kept; the 0.8.10 migration converts a stored list", async function () {
          const made = await createTestVehicle("legacy guns", {
            system: {
              attacks: [
                {
                  name: "Cannon",
                  damage: "3d8",
                  damageType: "fire",
                  range: "60ft",
                  effect: "Loud.",
                  skill: "Aiming",
                  stat: "int",
                },
              ],
            },
          });
          const stored = await createTestVehicle("stored guns");
          try {
            const [cannon] = vehicleWeaponsOf(made);
            assert.exists(cannon, "made as an item");
            assert.equal(cannon.type, "mobAttack");
            assert.equal(cannon.name, "Cannon");
            assert.equal(cannon.system.skill, "Aiming");
            assert.equal(cannon.system.stat, "int");
            assert.equal(cannon.system.damageType, "fire");
            assert.lengthOf(made._source.system.attacks, 0, "the list is cleared");

            // A list written before 0.8.10.
            await stored.update({
              "system.attacks": [
                {
                  name: "Spike",
                  damage: "1d6",
                  damageType: "piercing",
                  skill: "Driving",
                  stat: "dex",
                },
              ],
            });
            const result = await migrateVehicleWeapons();
            assert.isAtLeast(result.changed, 1);
            assert.equal(result.errors, 0);
            const after = game.actors.get(stored.id);
            assert.deepEqual(
              vehicleWeaponsOf(after).map((w) => [w.name, w.system.skill, w.system.stat]),
              [["Spike", "Driving", "dex"]],
            );
            assert.lengthOf(after._source.system.attacks, 0, "the stored list is cleared");
          } finally {
            await deleteTestActor(made);
            await deleteTestActor(stored);
          }
        });

        it("a crawler gunner gets the weapon's Area, Armor-Piercing and Debuffs, their triggers mirrored onto the gunner's roll", async function () {
          const gunner = await crawlerWithSkill("debuff gunner", "Aiming", 3, "dex");
          const v = await drivenVehicle(gunner);
          try {
            const [a, b, c] = Object.keys(CONFIG.CARLRPG.debuffs);
            // Not in the order given: matched by name.
            const made = await v.createEmbeddedDocuments("Item", [
              weaponData("Flamer", {
                skill: "Aiming",
                isArea: true,
                areaOverride: "20ft Cone",
                armorPiercing: true,
                description: "<p>A 20ft Cone of fire.</p>",
                targetEffects: [
                  { debuffKey: a, trigger: "hit" },
                  { debuffKey: b, trigger: "majorFail" },
                  { debuffKey: c, trigger: "criticalFail" },
                ],
              }),
              weaponData("Plain", {
                skill: "Aiming",
                description: "<p>A 20ft Cone, in words only.</p>",
              }),
            ]);
            const [flamer, plain] = ["Flamer", "Plain"].map((n) => made.find((w) => w.name === n));
            const fire = buildWeaponFire(v, flamer.id, gunner).item.system;
            assert.isTrue(fire.armorPiercing);
            assert.equal(fire.areaOverride, "20ft Cone");
            assert.deepEqual(
              fire.targetEffects.map((te) => [te.debuffKey, te.amazingSuccessOnly, te.critOnly]),
              [
                [a, false, false],
                [b, true, false],
                [c, false, true],
              ],
              "on a hit; the target's Major Fail is an Amazing Success; their Critical Fail a Critical Hit",
            );
            const other = buildWeaponFire(v, plain.id, gunner).item.system;
            assert.equal(other.areaOverride, "");
            assert.equal(other.description, "", "an unboxed weapon's text can't make it an Area");
          } finally {
            await deleteTestActor(v);
            await deleteTestActor(gunner);
          }
        });

        it("a Mob aboard fires at 10 + its Mod in the weapon's Stat + F, without the driver's Disadvantage, declared as its own Action", async function () {
          const mob = await createTestMob("crew mob");
          const pc = await createTestCharacter("crew target");
          const v = await drivenVehicle(mob);
          const combat = await combatOf(mob, pc);
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Harpoon", { stat: "str", damage: "2d6" }),
            ]);
            const attack = vehicleWeaponAttack(mob, v, gun.id);
            const mod = mob.system.stats.str.mod;
            assert.equal(attack.toHit, `${10 + mod}+F`);
            assert.equal(attack.vehicleUuid, v.uuid);
            assert.exists(
              collectVehicleRows(mob, "attack").find((r) => r.id === "vehicle-driving"),
              "driving, a Mob's own Attack has the Disadvantage",
            );
            assert.notExists(
              collectVehicleRows(mob, "attack", { builtIn: true }).find(
                (r) => r.id === "vehicle-driving",
              ),
              "not with the vehicle's weapon",
            );

            await combat.startCombat();
            const result = await withSetting("currentFloor", 2, () =>
              withFakeTargets([{ actor: pc }], () =>
                CarlDice.rollMobAttack(mob, null, { attack, skipDialog: true }),
              ),
            );
            assert.isNull(result, "declared, not rolled");
            const [d] = declaredAttacks(combat);
            assert.exists(d, "declared in the Mob step");
            assert.equal(d.vehicleUuid, v.uuid);
            assert.equal(d.difficulty, 10 + mod + 2, "Floor 2");
            assert.equal(d.damage, "2d6");
            const mobCombatant = combat.combatants.find((c) => c.actor === mob);
            const spent = actionRecord(combat, mobCombatant.id).spent;
            assert.lengthOf(spent, 1, "the Mob's own Action");
            assert.equal(spent[0].kind, "attack");
          } finally {
            await deleteTestCombat(combat);
            for (const x of [v, mob, pc]) await deleteTestActor(x);
          }
        });

        it("a Mob driver's ram is a Mob Attack: the target Evades against 10 + its DEX Mod + F, and the recoil waits on it", async function () {
          await withSetting("currentFloor", 1, async () => {
            const mob = await createTestMob("ramming mob");
            const pc = await createTestCharacter("rammed pc");
            const v = await drivenVehicle(mob, { system: { size: 4, move: 50 } });
            let message = null;
            try {
              message = await withFakeTargets([{ actor: pc }], () =>
                rollRam(v, { skipDialog: true }),
              );
              assert.exists(message, "rammed");
              const flags = message.flags["carl-rpg"];
              assert.exists(flags.ram);
              assert.equal(flags.ram.vehicleUuid, v.uuid);
              const rows = Object.values(flags.targetRows);
              const hit = rows.find((r) => r.role === "target");
              const recoil = rows.find((r) => r.role === "recoil");
              assert.equal(hit.difficulty, 10 + mob.system.stats.dex.mod + 1);
              assert.isNull(hit.vehicleUuid, "no Near Miss redirect");
              assert.exists(recoil);
              assert.equal(recoil.uuid, v.uuid);
              assert.isAbove(flags.damageByType.bludgeoning, 0, "the ram's dice, as Bludgeoning");
            } finally {
              await message?.delete();
              for (const x of [v, mob, pc]) await deleteTestActor(x);
            }
          });
        });

        it("a Mob ram declared in a phased fight has its aftermath when the Damage card rolls it", async function () {
          const mob = await createTestMob("phased rammer");
          const pc = await createTestCharacter("phased rammed");
          const v = await drivenVehicle(mob, { system: { size: 4, move: 50 } });
          const combat = await combatOf(mob, pc);
          try {
            await combat.startCombat();
            const declared = await withSetting("currentFloor", 1, () =>
              withFakeTargets([{ actor: pc }], () => rollRam(v, { skipDialog: true })),
            );
            assert.isNull(declared, "declared, not rolled");
            const [d] = declaredAttacks(combat);
            assert.deepEqual(d.ram, { vehicleUuid: v.uuid });
            await waitFor(() =>
              game.messages.some(
                (m) => m.getFlag("carl-rpg", "phaseNotice")?.combatId === combat.id,
              ),
            );
            await combat.nextTurn();
            const card = reactionCardFor(combat);
            assert.exists(card, "the Reaction card");
            const damage = await postDamageCard(combat, card.getFlag("carl-rpg", "reaction"));
            const flag = () => game.messages.get(damage.id).getFlag("carl-rpg", "reactionDamage");
            assert.deepEqual(Object.values(flag().attacks)[0].ram, { vehicleUuid: v.uuid });
            const hbBefore = v.system.hb.value;
            await rollAllDamage(damage);
            await waitFor(() => Object.values(flag().rows)[0].result, { message: "not rolled" });
            const row = Object.values(flag().rows)[0];
            assert.equal(v.system.round.ramFactor, 0.5, "same Size or smaller: half its Move");
            assert.isBelow(v.system.hb.value, hbBefore, "the recoil");
            assert.isTrue(
              row.result.extra.some((l) => l.includes(v.name)),
              "told on the Damage card",
            );
          } finally {
            for (const m of game.messages.filter((m) =>
              [
                m.getFlag("carl-rpg", "reaction"),
                m.getFlag("carl-rpg", "reactionDamage"),
                m.getFlag("carl-rpg", "phaseNotice"),
              ].some((f) => f?.combatId === combat.id),
            ))
              await m.delete();
            await deleteTestCombat(combat);
            for (const x of [v, mob, pc]) await deleteTestActor(x);
          }
        });

        it("a declared Mob ram's aftermath: the rammer takes half and halves its Move; each vehicle's occupants take half, less its DR", async function () {
          const mob = await createTestMob("aftermath driver");
          const rider = await createTestCharacter("aftermath rider");
          const victim = await createTestCharacter("aftermath victim");
          const v = await drivenVehicle(mob, { system: { size: 4, move: 50, dr: 1 } });
          const tv = await createTestVehicle("rammed car", {
            system: { size: 4, move: 40, dr: 0 },
          });
          try {
            await addPassengers(v, rider);
            await addPassengers(tv, victim);
            const before = {
              v: v.system.hb.value,
              rider: rider.system.hb.value,
              victim: victim.system.hb.value,
            };
            const lines = await applyRamAftermath({ vehicleUuid: v.uuid }, tv, 40, 40);
            assert.isAbove(lines.length, 0);
            assert.isBelow(v.system.hb.value, before.v, "recoil: half of 40, less DR 1");
            assert.equal(v.system.round.ramFactor, 0.5, "same Size: half its Move");
            assert.isBelow(rider.system.hb.value, before.rider, "half of 20, less DR 1");
            assert.isBelow(victim.system.hb.value, before.victim, "half of 40");
          } finally {
            for (const x of [v, tv, mob, rider, victim]) await deleteTestActor(x);
          }
        });

        it("a Mob crew's shot starts the weapon's per-round cooldown in the Mob's fight; undoing the Mob's Attack takes it back", async function () {
          const mob = await createTestMob("cooldown crew");
          const pc = await createTestCharacter("cooldown target");
          const v = await drivenVehicle(mob);
          const combat = await combatOf(mob, pc);
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Round Gun", { stat: "str", cooldown: "Once per round." }),
            ]);
            await combat.startCombat();
            await withFakeTargets([{ actor: pc }], () =>
              CarlDice.rollMobAttack(mob, null, {
                attack: vehicleWeaponAttack(mob, v, gun.id),
                skipDialog: true,
              }),
            );
            assert.lengthOf(declaredAttacks(combat), 1, "declared");
            const state = activeCooldown(v.items.get(gun.id));
            assert.exists(state, "cooling down, though the vehicle isn't in the fight");
            assert.equal(state.combatId, combat.id, "counted in the Mob's fight");
            const combatantId = combat.combatants.find((c) => c.actor === mob).id;
            const [spent] = actionRecord(combat, combatantId).spent;
            await undoAction(combat, combatantId, spent.id);
            await waitFor(() => !activeCooldown(v.items.get(gun.id)), {
              message: "the cooldown is still there",
            });
          } finally {
            await deleteTestCombat(combat);
            for (const x of [v, mob, pc]) await deleteTestActor(x);
          }
        });

        it("a declared Mob ram that hits two vehicles: both vehicles' occupants take their share", async function () {
          const mob = await createTestMob("two-car rammer");
          const pc = await createTestCharacter("two-car bystander");
          const first = await createTestCharacter("first car rider");
          const second = await createTestCharacter("second car rider");
          const v = await drivenVehicle(mob, { system: { size: 4, move: 50 } });
          const car1 = await createTestVehicle("first rammed car", { system: { size: 4, dr: 0 } });
          const car2 = await createTestVehicle("second rammed car", { system: { size: 4, dr: 0 } });
          const combat = await combatOf(mob, pc);
          const isOurs = (m) =>
            [
              m.getFlag("carl-rpg", "reaction"),
              m.getFlag("carl-rpg", "reactionDamage"),
              m.getFlag("carl-rpg", "phaseNotice"),
            ].some((f) => f?.combatId === combat.id);
          try {
            await addPassengers(car1, first);
            await addPassengers(car2, second);
            const before = { first: first.system.hb.value, second: second.system.hb.value };
            await combat.startCombat();
            await withSetting("currentFloor", 1, () =>
              withFakeTargets([{ actor: car1 }, { actor: car2 }], () =>
                CarlDice.rollMobAttack(mob, null, {
                  attack: { ...vehicleRamAttack(mob, v, "20"), toHit: "40" },
                  skipDialog: true,
                }),
              ),
            );
            assert.lengthOf(declaredAttacks(combat), 1, "declared");
            // 20 to each car (5 of its 10 slots: it doesn't blow up and throw
            // its rider clear), so 10 to each rider.
            await waitFor(() =>
              game.messages.some(
                (m) => m.getFlag("carl-rpg", "phaseNotice")?.combatId === combat.id,
              ),
            );
            await combat.nextTurn();
            const card = reactionCardFor(combat);
            const damage = await postDamageCard(combat, card.getFlag("carl-rpg", "reaction"));
            const rows = () =>
              Object.values(
                game.messages.get(damage.id).getFlag("carl-rpg", "reactionDamage").rows,
              );
            await rollAllDamage(damage);
            await waitFor(() => rows().every((r) => r.result), { message: "not rolled" });
            assert.lengthOf(rows(), 2, "a row per rammed car");
            assert.isBelow(first.system.hb.value, before.first, "the car it was aimed at first");
            assert.isBelow(second.system.hb.value, before.second, "the other car's rider too");
          } finally {
            for (const m of game.messages.filter(isOurs)) await m.delete();
            await deleteTestCombat(combat);
            for (const x of [v, car1, car2, mob, pc, first, second]) await deleteTestActor(x);
          }
        });

        it("a Mob driver's ram never hits its own vehicle, even when the GM has it targeted", async function () {
          await withSetting("currentFloor", 1, async () => {
            const mob = await createTestMob("self-ram driver");
            const pc = await createTestCharacter("self-ram target");
            const v = await drivenVehicle(mob, { system: { size: 4, move: 50 } });
            let message = null;
            try {
              message = await withFakeTargets([{ actor: v }, { actor: pc }], () =>
                rollRam(v, { skipDialog: true }),
              );
              assert.exists(message, "rammed");
              const rows = Object.values(message.flags["carl-rpg"].targetRows);
              const targets = rows.filter((r) => r.role === "target");
              assert.deepEqual(
                targets.map((r) => r.uuid),
                [pc.uuid],
                "only the crawler it was aimed at",
              );
              assert.isTrue(
                rows.filter((r) => r.uuid === v.uuid).every((r) => r.role === "recoil"),
                "the rammer only takes its recoil",
              );
            } finally {
              await message?.delete();
              for (const x of [v, mob, pc]) await deleteTestActor(x);
            }
          });
        });

        it("an occupant hit by an Attack has the vehicle's DR too (p.73)", async function () {
          const mob = await createTestMob("dr attacker");
          const driver = await createTestCharacter("dr driver");
          const rider = await createTestCharacter("dr rider");
          const v = await drivenVehicle(driver, { system: { dr: 50 } });
          let message = null;
          try {
            await addPassengers(v, rider);
            assert.equal(occupantDr(rider), v.system.drEffective);
            assert.equal(occupantDr(mob), 0, "not aboard");
            assert.equal(occupantDr(v), 0, "the vehicle itself");
            const punch = await createTestItem(mob, "mobAttack", "Punch", {
              name: "Punch",
              system: { toHit: "10", damage: "6", damageType: "bludgeoning" },
            });
            message = await withFakeTargets([{ actor: rider }], () =>
              CarlDice.rollMobAttack(mob, punch.id, { skipDialog: true }),
            );
            assert.exists(message);
            const row = Object.values(message.flags["carl-rpg"].targetRows)[0];
            const before = rider.system.hb.value;
            await applyRow(game.messages.get(message.id), row);
            assert.isTrue(
              game.messages.get(message.id).flags["carl-rpg"].targetRows[row.id].applied,
              "the hit was applied",
            );
            assert.equal(rider.system.hb.value, before, "6 damage against the vehicle's DR 50");
          } finally {
            await message?.delete();
            for (const x of [v, mob, driver, rider]) await deleteTestActor(x);
          }
        });

        it("a crawler's ram spends their Attack Action", async function () {
          await withSetting("currentFloor", 1, async () => {
            const driver = await crawlerWithSkill("action rammer", "Driving", 5);
            const target = await createTestMob("action ram target");
            const v = await drivenVehicle(driver, { system: { size: 4, move: 50 } });
            const combat = await combatOf(target, driver);
            let message = null;
            try {
              await combat.startCombat();
              message = await withFakeTargets([{ actor: target }], () =>
                withPinnedDice(PIN_D20_MID, () => rollRam(v, { skipDialog: true })),
              );
              assert.exists(message);
              const spent = actionRecord(
                combat,
                combat.combatants.find((c) => c.actor === driver).id,
              ).spent;
              assert.lengthOf(spent, 1);
              assert.equal(spent[0].kind, "attack");
            } finally {
              await message?.delete();
              await deleteTestCombat(combat);
              for (const x of [v, driver, target]) await deleteTestActor(x);
            }
          });
        });

        it("the tokens of those aboard ride along when the vehicle's token moves", async function () {
          const driver = await createTestCharacter("ride driver");
          const v = await drivenVehicle(driver);
          const scene = await Scene.create({ name: `Quench ride ${foundry.utils.randomID()}` });
          try {
            // Not in the order given: matched by name.
            const made = await scene.createEmbeddedDocuments("Token", [
              { actorId: v.id, actorLink: true, name: "car", x: 200, y: 200 },
              { actorId: driver.id, actorLink: true, name: "driver", x: 300, y: 300 },
              { actorId: driver.id, actorLink: false, name: "bystander", x: 500, y: 500 },
            ]);
            const named = (n) => made.find((t) => t.name === n);
            const [car, rider, bystander] = ["car", "driver", "bystander"].map(named);
            await car.update({ x: 400, y: 200 });
            await waitFor(() => scene.tokens.get(rider.id).x === 500, {
              message: "the driver's token rides along",
            });
            assert.equal(scene.tokens.get(rider.id).y, 300);
            assert.equal(scene.tokens.get(bystander.id).x, 500, "an unlinked copy isn't aboard");

            // Dragged together: the rider has moved already, and isn't moved again.
            await scene.updateEmbeddedDocuments("Token", [
              { _id: car.id, x: 600 },
              { _id: rider.id, x: 700 },
            ]);
            await settle(300);
            assert.equal(scene.tokens.get(car.id).x, 600);
            assert.equal(scene.tokens.get(rider.id).x, 700, "moved once, with the drag");
          } finally {
            await scene.delete();
            await deleteTestActor(v);
            await deleteTestActor(driver);
          }
        });

        it("a weapon's own roll (a hotbar macro) is the crawler aboard firing it; its cooldown is asked and started", async function () {
          const gunner = await crawlerWithSkill("macro gunner", "Aiming", 3, "dex");
          const target = await createTestMob("macro target");
          const v = await drivenVehicle(gunner);
          let message = null;
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Macro Gun", { skill: "Aiming", cooldown: "5 minutes" }),
            ]);
            const cancelled = await withDialog(
              () => gun.roll(),
              (dialog) => pressDialog(dialog, "cancel"),
              "carl-roll-dialog",
            );
            assert.isNull(cancelled, "the gunner's Attack dialog, cancelled");
            assert.isNull(activeCooldown(gun), "not used: no cooldown");

            message = await withFakeTargets([{ actor: target }], () =>
              withPinnedDice(PIN_D20_MID, () => fireVehicleWeapon(v, gun.id, { skipDialog: true })),
            );
            assert.exists(message, "fired");
            assert.exists(activeCooldown(v.items.get(gun.id)), "its cooldown started");
            const again = await withDialog(
              () => fireVehicleWeapon(v, gun.id, { skipDialog: true }),
              (dialog) => pressDialog(dialog, "cancel"),
              "carl-cooldown-confirm",
            );
            assert.isNull(again, "still cooling down: asked, and declined");
          } finally {
            await message?.delete();
            for (const x of [v, gunner, target]) await deleteTestActor(x);
          }
        });

        it("a ram hits what it's aimed at: a seated crawler's Near Miss doesn't move it onto their vehicle", async function () {
          const hit = { evade: { degree: "nearMissFail", success: false } };
          assert.isTrue(
            nearMissOnVehicle({}, hit, true),
            "an Attack's Near Miss lands on the vehicle",
          );
          assert.isFalse(
            nearMissOnVehicle({ ram: { vehicleUuid: "x" } }, hit, true),
            "a ram's doesn't (phased fights)",
          );

          const mob = await createTestMob("redirect rammer");
          const pc = await createTestCharacter("seated rammed");
          const v = await drivenVehicle(mob, { system: { size: 4, move: 50 } });
          const ride = await createTestVehicle("rammed ride", { system: { move: 0 } });
          let message = null;
          try {
            await ride.update({
              "system.occupants": [{ uuid: pc.uuid, role: "passenger", name: pc.name }],
              "system.parked": true,
            });
            const evadeTotal = (
              await withPinnedDice(PIN_D20_MID, () =>
                CarlDice.rollEvadeCheck(pc, {
                  difficulty: 0,
                  skipDialog: true,
                  post: false,
                  isAction: false,
                }),
              )
            ).total;
            // A to-hit 1 over the pinned Evade: a Near Miss Fail.
            const attack = {
              ...vehicleRamAttack(mob, v, ramFormula(v)),
              toHit: String(evadeTotal + 1),
            };
            message = await withFakeTargets([{ actor: pc }], () =>
              CarlDice.rollMobAttack(mob, null, { attack, skipDialog: true }),
            );
            assert.exists(message);
            await withPinnedDice(PIN_D20_MID, () => evadeRow(message, "t0", { skipDialog: true }));
            await settle();
            const row = game.messages.get(message.id).flags["carl-rpg"].targetRows.t0;
            assert.equal(row.checks.evade.degree, "nearMissFail");
            assert.isNull(row.redirectUuid, "the ram stays on the crawler");
          } finally {
            await message?.delete();
            for (const x of [v, ride, mob, pc]) await deleteTestActor(x);
          }
        });

        it("undoing a gunner's Attack takes their weapon's cooldown back", async function () {
          const gunner = await crawlerWithSkill("undo gunner", "Aiming", 3, "dex");
          const target = await createTestMob("undo target");
          const v = await drivenVehicle(gunner);
          const combat = await combatOf(target, gunner);
          let message = null;
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Undo Gun", { skill: "Aiming", cooldown: "5 minutes" }),
            ]);
            await combat.startCombat();
            message = await withFakeTargets([{ actor: target }], () =>
              withPinnedDice(PIN_D20_MID, () => fireVehicleWeapon(v, gun.id, { skipDialog: true })),
            );
            assert.exists(message, "fired");
            const combatantId = combat.combatants.find((c) => c.actor === gunner).id;
            const spent = actionRecord(combat, combatantId).spent;
            assert.lengthOf(spent, 1, "one Attack Action");
            assert.equal(spent[0].kind, "attack");
            assert.exists(activeCooldown(v.items.get(gun.id)), "cooling down");
            await undoAction(combat, combatantId, spent[0].id);
            await waitFor(() => !activeCooldown(v.items.get(gun.id)), {
              message: "the cooldown is still there",
            });
            assert.lengthOf(actionRecord(combat, combatantId).spent, 0);
          } finally {
            if (message && game.messages.get(message.id)) await message.delete();
            await deleteTestCombat(combat);
            for (const x of [v, gunner, target]) await deleteTestActor(x);
          }
        });

        it("the sheet: Move, Difficulty and DR in a boxed row; weapons as Attack rows on the Vehicle tab, not on Details", async function () {
          const driver = await createTestCharacter("sheet gunner");
          const v = await drivenVehicle(driver);
          try {
            const [gun] = await v.createEmbeddedDocuments("Item", [
              weaponData("Pintle Gun", { skill: "Aiming" }),
            ]);
            await v.sheet.render({ force: true });
            await waitFor(() => v.sheet.element?.querySelector(".carl-vehicle-defenses"));
            const el = v.sheet.element;
            const row = el.querySelector(`.carl-mob-attacks [data-item-id="${gun.id}"]`);
            assert.exists(row, "the weapon's row");
            assert.exists(
              row.querySelector('[data-action="fireVehicleWeapon"]'),
              "a crawler aboard can fire",
            );
            assert.exists(row.querySelector('[data-action="rollMobAttack"]'), "the GM's Mob crew");
            assert.notExists(el.querySelector(".carl-attacks-list"), "no old table anywhere");
            assert.notExists(el.querySelector(".carl-vehicle-header .carl-mob-statblock-row"));
          } finally {
            await v.sheet.close();
            await deleteTestActor(v);
            await deleteTestActor(driver);
          }
        });
      });

      describe("the compendium (needs `npm run build:packs`)", function () {
        useQuenchTimeout(this);

        it("Driving's and Chopper Pilot's tiers carry their vehicle perks; Lance is mounted", async function () {
          const pack = game.packs.get("carl-rpg.skills-and-spells");
          assert.exists(pack);
          const doc = async (name) => {
            const entry = pack.index.find((e) => e.name === name);
            return entry ? pack.getDocument(entry._id) : null;
          };
          const perks = (u) => ({
            rank: u.rankThreshold,
            move: u.vehicleMove,
            attackOk: u.vehicleAttackOk,
            evade: u.vehicleEvadeAdvantage,
            stunt: u.vehicleStuntAdvantage,
          });
          const tiers = async (name) =>
            (await doc(name))?.system.upgrades.map(perks).sort((a, b) => a.rank - b.rank);
          assert.deepEqual(await tiers("Driving"), [
            { rank: 5, move: 0, attackOk: true, evade: false, stunt: false },
            { rank: 10, move: 5, attackOk: false, evade: true, stunt: false },
            { rank: 15, move: 5, attackOk: false, evade: false, stunt: true },
          ]);
          assert.deepEqual(await tiers("Chopper Pilot"), [
            { rank: 5, move: 5, attackOk: false, evade: false, stunt: false },
            { rank: 10, move: 0, attackOk: true, evade: false, stunt: false },
            { rank: 15, move: 5, attackOk: false, evade: false, stunt: true },
          ]);
          assert.isTrue((await doc("Lance"))?.system.mounted);
        });
      });
    },
    { displayName: "CarlRPG: Vehicles" },
  );
}
