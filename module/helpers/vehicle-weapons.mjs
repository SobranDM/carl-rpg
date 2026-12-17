/**
 * A vehicle's built-in weapons (the book's "Mounted Weapons", crafted with
 * Engineering, p.73): `mobAttack` items the vehicle owns (module/data/
 * mob-attack.mjs), so they carry a damage type, Area, Armor-Piercing and
 * Debuffs as a Mob's Attacks do. The book gives them no stats beyond damage
 * and range, so each names the Attack Skill and Stat its gunner uses.
 *  - A crawler (or Pet) occupant fires one as their own Attack - d20 +
 *    their Rank in that Skill + the Stat Mod vs. the target's Evade - exempt
 *    from the driver's Disadvantage ("use one of your vehicle's built-in
 *    weapons", p.72); an untrained gunner rolls with Disadvantage.
 *  - A Mob occupant fires one as its own Mob Attack, at 10 + its Mod in the
 *    weapon's Stat + F, spending its own Action and declared in a phased
 *    fight's Mob step like any other (CarlDice.rollMobAttack with
 *    `vehicle`; docs/release-0.8.10.md #57).
 *
 * The weapon is built as an unsaved Attack Skill on the gunner at their
 * Rank, the way a Scroll's Spell is (module/helpers/scroll-cast.mjs) - it's
 * passed as `castAs`, which skips Mana and the Advancement use-mark.
 */
import CarlDice from "../dice/dice.mjs";
import { rollsLikeCrawler } from "./actor-kinds.mjs";
import { buildItemSkillEntry, ownedRank } from "./modifiers.mjs";
import { findOwnedSkillLike } from "./race-class-grants.mjs";
import { vehicleOccupants } from "./vehicle-state.mjs";
import { mobAttacksOf, resolveMobAttack, vehicleWeaponAttack } from "./mob-attacks.mjs";
import { cancelButton, showCarlDialog } from "../apps/carl-dialog.mjs";
import { COOLDOWN_PATH, cooldownToStart, passCooldown, tracksCooldown } from "./cooldowns.mjs";
import { fightOf } from "./fights.mjs";
import { noteUndo, takeAction } from "./actions.mjs";
import { askGM, registerAskHandler } from "./chat-socket.mjs";

/**
 * A vehicle's built-in weapons, in their sheet order.
 * @param {Actor} vehicle
 * @returns {Item[]}
 */
export function vehicleWeaponsOf(vehicle) {
  return mobAttacksOf(vehicle);
}

/**
 * When a weapon's Debuff lands for a crawler gunner. Its triggers are the
 * target's Evade (on a hit, on an Evade Major Fail, on a Critical Fail);
 * a crawler's Attack has no Evade, so they mirror onto the gunner's roll:
 * the target's Major Fail is the gunner's Amazing Success, their Critical
 * Fail the gunner's Critical Hit (ruled 2026-12-17, docs/release-0.8.10.md).
 * @param {object} te  A mobAttack target effect.
 * @returns {object}  A Skill's target effect.
 */
function gunnerTargetEffect(te) {
  return {
    id: te.id,
    debuffKey: te.debuffKey,
    stacks: te.stacks || 1,
    label: te.label || "",
    amazingSuccessOnly: te.trigger === "majorFail",
    critOnly: te.trigger === "criticalFail",
  };
}

/**
 * The unsaved Attack Skill for a crawler gunner firing one built-in
 * weapon, and its castAs (see CarlDice.rollAttack).
 * @param {Actor} vehicle
 * @param {string|number} ref  The weapon's item id, or its place.
 * @param {Actor} gunner
 * @returns {{item: Item, castAs: object}|null}
 */
export function buildWeaponFire(vehicle, ref, gunner) {
  const weapon = resolveMobAttack(vehicle, ref);
  if (!weapon) return null;
  const sys = weapon.system;
  // The gunner's Rank as their rolls read it: worn gear's "+N" included.
  const owned = sys.skill ? findOwnedSkillLike(gunner, sys.skill) : null;
  const rank = owned ? ownedRank(gunner, owned) : 0;
  const data = {
    _id: foundry.utils.randomID(),
    name: game.i18n.format("CARLRPG.Vehicle.WeaponName", {
      weapon: weapon.name || "?",
      vehicle: vehicle.name,
    }),
    type: "skill",
    img: weapon.img || vehicle.img,
    system: {
      rank,
      category: "attack",
      governingStat: sys.stat || "dex",
      range: sys.range ?? "",
      // Its Area comes from its own box (a Skill reads one from its text):
      // the printed effect only counts for an Area weapon.
      description: sys.isArea ? (sys.description ?? "") : "",
      areaOverride: sys.isArea ? (sys.areaOverride ?? "") : "",
      armorPiercing: !!sys.armorPiercing,
      targetEffects: (sys.targetEffects ?? []).filter((te) => te.debuffKey).map(gunnerTargetEffect),
      marked: false,
      baseDamage: {
        dice: String(sys.damage ?? "").replace(/\bF\b/g, "@floor"),
        stat: "",
        damageType: sys.damageType ?? "",
      },
    },
  };
  const item = new Item.implementation(data, { parent: gunner });
  const { skillEntry, conditionalModifiers } = buildItemSkillEntry(gunner.system, item);
  return {
    item,
    castAs: {
      skillEntry,
      conditionalModifiers,
      free: true,
      spellData: data,
      rank,
      builtIn: { vehicleUuid: vehicle.uuid, weaponId: weapon.id },
    },
  };
}

/**
 * The occupants this user can fire a weapon as: crawlers and Pets aboard
 * that they own (all of them, for the GM).
 * @param {Actor} vehicle
 * @returns {Actor[]}
 */
export function gunnersFor(vehicle) {
  return gunnersAboard(vehicle).filter((a) => game.user.isGM || a.isOwner);
}

/** The crawlers and Pets aboard, whoever owns them. */
function gunnersAboard(vehicle) {
  return vehicleOccupants(vehicle)
    .map((o) => o.actor)
    .filter((a) => a && rollsLikeCrawler(a));
}

/**
 * Fire one built-in weapon at the user's targets: as their selected token's
 * actor if it's aboard, the only occupant they can, or the one they pick.
 * @param {Actor} vehicle
 * @param {string|number} ref  The weapon's item id, or its place.
 * @param {{gunner?: Actor, skipDialog?: boolean}} [options]
 * @returns {Promise<ChatMessage|null>}
 */
export async function fireVehicleWeapon(vehicle, ref, { gunner = null, skipDialog = false } = {}) {
  const gunners = gunnersFor(vehicle);
  if (!gunners.length) {
    ui.notifications.warn(game.i18n.format("CARLRPG.Vehicle.NoGunner", { vehicle: vehicle.name }));
    return null;
  }
  let shooter = gunner && gunners.includes(gunner) ? gunner : null;
  if (!shooter) {
    const selected = (canvas.tokens?.controlled ?? []).map((t) => t.actor);
    shooter =
      gunners.find((g) => selected.includes(g)) ?? (gunners.length === 1 ? gunners[0] : null);
  }
  if (!shooter) shooter = await pickGunner(gunners);
  if (!shooter) return null;
  const fire = buildWeaponFire(vehicle, ref, shooter);
  if (!fire) return null;
  // The weapon's own cooldown: asked here, and started as part of the
  // gunner's Attack (the roll is cast from a stand-in Skill, which has none)
  // - so undoing the Attack takes it back too.
  const weapon = resolveMobAttack(vehicle, ref);
  const pass = await passCooldown(weapon);
  if (!pass.ok) return null;
  return takeAction(
    shooter,
    "attack",
    game.i18n.format("CARLRPG.Actions.Label.Attack", { name: fire.item.name }),
    async (ctx) => {
      const message = await CarlDice.rollAttack(shooter, fire.item, {
        skipDialog,
        castAs: fire.castAs,
        // Used early: the card says so.
        cooldownAsked: pass,
        within: ctx,
      });
      if (message) await startWeaponCooldown(vehicle, weapon, shooter);
      return message;
    },
  );
}

const START_COOLDOWN = "vehicleWeaponCooldown";

/**
 * Start a built-in weapon's cooldown for the gunner who fired it: counted in
 * the gunner's fight (a vehicle is never in one), noted for undoing their
 * Attack, and written by the GM when the gunner's player doesn't own the
 * vehicle.
 * @param {Actor} vehicle
 * @param {Item} weapon
 * @param {Actor} gunner
 * @returns {Promise<void>}
 */
async function startWeaponCooldown(vehicle, weapon, gunner) {
  if (!tracksCooldown(weapon)) return;
  const state = cooldownToStart(weapon, { fight: fightOf(gunner) });
  const prior = foundry.utils.getProperty(weapon, COOLDOWN_PATH) ?? null;
  if (!state && !prior) return;
  noteUndo(gunner, {
    t: "cooldown",
    uuid: weapon.uuid,
    path: COOLDOWN_PATH,
    prior,
    id: state?.id ?? null,
  });
  if (weapon.isOwner) await weapon.update({ [COOLDOWN_PATH]: state });
  else
    await askGM(START_COOLDOWN, {
      vehicleUuid: vehicle.uuid,
      weaponId: weapon.id,
      gunnerUuid: gunner.uuid,
      state,
    });
}

/**
 * The GM's side: write it only for a gunner aboard that the asker owns, on
 * one of that vehicle's weapons.
 * @param {{vehicleUuid: string, weaponId: string, gunnerUuid: string, state: object|null}} data
 * @param {User} user
 * @returns {Promise<boolean>}
 */
async function startWeaponCooldownNow({ vehicleUuid, weaponId, gunnerUuid, state } = {}, user) {
  const vehicle = fromUuidSync(vehicleUuid ?? "");
  const weapon = vehicle?.items?.get(weaponId ?? "");
  const gunner = fromUuidSync(gunnerUuid ?? "");
  if (!weapon || !tracksCooldown(weapon) || !gunner?.testUserPermission(user, "OWNER"))
    return false;
  if (!gunnersAboard(vehicle).includes(gunner)) return false;
  await weapon.update({ [COOLDOWN_PATH]: state ?? null });
  return true;
}

registerAskHandler(START_COOLDOWN, startWeaponCooldownNow);

/**
 * GM: a Mob aboard fires one built-in weapon at the user's targets, as its
 * own Mob Attack (vehicleWeaponAttack: 10 + its Mod in the weapon's Stat +
 * F) - declared in a phased fight's Mob step, spending its Action. The Mob
 * is the selected token's actor if it's aboard, the only Mob aboard, or the
 * one picked.
 * @param {Actor} vehicle
 * @param {string|number} ref  The weapon's item id, or its place.
 * @param {{skipDialog?: boolean}} [options]
 * @returns {Promise<ChatMessage|null>}
 */
export async function fireAsMobCrew(vehicle, ref, { skipDialog = false } = {}) {
  const crew = vehicleOccupants(vehicle)
    .map((o) => o.actor)
    .filter((a) => a && !rollsLikeCrawler(a));
  if (!crew.length) {
    ui.notifications.warn(
      game.i18n.format("CARLRPG.Vehicle.NoMobGunner", { vehicle: vehicle.name }),
    );
    return null;
  }
  const selected = (canvas.tokens?.controlled ?? []).map((t) => t.actor);
  const gunner =
    crew.find((a) => selected.includes(a)) ??
    (crew.length === 1 ? crew[0] : await pickGunner(crew));
  if (!gunner) return null;
  const attack = vehicleWeaponAttack(gunner, vehicle, ref);
  if (!attack) return null;
  return CarlDice.rollMobAttack(gunner, null, { attack, skipDialog });
}

/** Ask which occupant fires. */
async function pickGunner(gunners) {
  const options = gunners
    .map((g, i) => `<option value="${i}">${foundry.utils.escapeHTML(g.name)}</option>`)
    .join("");
  const result = await showCarlDialog({
    title: game.i18n.localize("CARLRPG.Vehicle.PickGunner"),
    content: `<div class="carl-dialog-body"><div class="form-group">
      <label>${game.i18n.localize("CARLRPG.Vehicle.Gunner")}</label><select name="gunner">${options}</select>
    </div></div>`,
    buttons: [
      {
        action: "fire",
        icon: "fa-solid fa-crosshairs",
        label: "CARLRPG.Vehicle.Fire",
        default: true,
        callback: (event, button) => Number(button.form.elements.gunner.value),
      },
      cancelButton(),
    ],
  });
  return Number.isInteger(result) ? (gunners[result] ?? null) : null;
}
