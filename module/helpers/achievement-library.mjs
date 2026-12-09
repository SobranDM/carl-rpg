import { withUnlockedPack } from "./packs.mjs";
import { queueOn } from "./actor-queue.mjs";

/**
 * The Achievements library (ruled 2026-11-19): a world compendium the
 * system makes and keeps - the GM never opens it. Achievements are made,
 * edited and deleted in the Achievements window (apps/achievement-grid.mjs),
 * and the rulebook import writes there too, a folder per book. Players
 * can't see it (the "Contents" notes are spoilers).
 *
 * Writes go one at a time: each unlocks the compendium if the GM locked it,
 * and puts the lock back after.
 */

const SCOPE = "carl-rpg";
const FLAG = "achievementLibrary";
const NAME = "carl-achievements";
const queues = new Map();

/**
 * The library, if it has been made: found by its flag (the GM may rename
 * it), else by its name.
 * @returns {CompendiumCollection|null}
 */
export function achievementLibrary() {
  const world = game.packs.filter(
    (p) => p.metadata.packageType === "world" && p.documentName === "Item",
  );
  return (
    world.find((p) => p.metadata.flags?.[SCOPE]?.[FLAG]) ??
    world.find((p) => p.metadata.name === NAME) ??
    null
  );
}

/**
 * The library, made if it's missing (GM).
 * @returns {Promise<CompendiumCollection|null>}
 */
export function ensureAchievementLibrary() {
  return queueOn(queues, "make", async () => {
    const found = achievementLibrary();
    if (found || !game.user.isGM) return found;
    return foundry.documents.collections.CompendiumCollection.createCompendium({
      type: "Item",
      name: NAME,
      label: game.i18n.localize("CARLRPG.Achievement.Library"),
      flags: { [SCOPE]: { [FLAG]: true } },
      ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" },
    });
  });
}

/**
 * Every achievement in the library.
 * @returns {Promise<Item[]>}
 */
export async function libraryAchievements() {
  const pack = achievementLibrary();
  return pack ? pack.getDocuments({ type: "achievement" }) : [];
}

/**
 * Is this achievement one of the library's?
 * @param {Item} item
 * @returns {boolean}
 */
export function inLibrary(item) {
  const pack = achievementLibrary();
  return !!pack && item?.pack === pack.collection;
}

/** Run a write on the library, one at a time, unlocked for it. */
function write(fn) {
  return queueOn(queues, "write", async () => {
    const pack = await ensureAchievementLibrary();
    if (!pack) return null;
    return withUnlockedPack(pack, () => fn(pack));
  });
}

/**
 * A new achievement in the library (GM).
 * @param {object} [data]  Item data; name and type are filled in.
 * @returns {Promise<Item|null>}
 */
export function createLibraryAchievement(data = {}) {
  return write((pack) =>
    Item.implementation.create(
      { name: game.i18n.localize("CARLRPG.Achievement.NewName"), ...data, type: "achievement" },
      { pack: pack.collection },
    ),
  );
}

/**
 * Change a library achievement (GM).
 * @param {Item} achievement
 * @param {object} changes
 * @returns {Promise<Item|null>}
 */
export function updateLibraryAchievement(achievement, changes) {
  return write(() => achievement.update(changes));
}

/**
 * Delete a library achievement (GM). Crawlers who were awarded it keep
 * their copy.
 * @param {Item} achievement
 * @returns {Promise<Item|null>}
 */
export function deleteLibraryAchievement(achievement) {
  return write(() => achievement.delete());
}

/* -------------------------------------------- */
/*  Export and import (#39)                     */
/* -------------------------------------------- */

/** What an export file says it is. */
export const EXPORT_KIND = "carl-rpg.achievements";

/**
 * The library as plain data: every achievement and the folders they're in.
 * Crawlers' copies, their prepared boxes and who was awarded what stay in
 * the world.
 * @returns {Promise<{kind: string, version: string, folders: object[], achievements: object[]}>}
 */
export async function libraryExportData() {
  const pack = achievementLibrary();
  const items = pack ? await pack.getDocuments({ type: "achievement" }) : [];
  return {
    kind: EXPORT_KIND,
    version: game.system.version,
    folders: pack ? pack.folders.contents.map((f) => f.toObject()) : [],
    achievements: items.map((i) => i.toObject()),
  };
}

/**
 * Download the library as a JSON file (GM), to import into another world.
 * @returns {Promise<number>}  How many achievements went into it.
 */
export async function exportLibrary() {
  const data = await libraryExportData();
  foundry.utils.saveDataToFile(
    JSON.stringify(data, null, 2),
    "application/json",
    `carl-rpg-achievements-${game.world.id}.json`,
  );
  return data.achievements.length;
}

/** Parents before children: a folder's depth in the exported tree. */
function folderDepth(folder, byId, seen = new Set()) {
  const parent = folder.folder ? byId.get(folder.folder) : null;
  if (!parent || seen.has(parent._id)) return 0;
  seen.add(parent._id);
  return 1 + folderDepth(parent, byId, seen);
}

/**
 * Add an export's achievements to this world's library (GM). They keep
 * their ids, so a crawler's awarded copy (which points at its definition by
 * uuid - the library's name and the id) still finds it here. One the library
 * already has, by id or by name, is skipped; folders are matched by id, then
 * by name under the same parent, and made if missing.
 * @param {object} data  libraryExportData's shape, read from a file.
 * @returns {Promise<{made: number, skipped: number, worldImages: number}|null>}
 *   null if the data isn't an achievements export. worldImages: how many
 *   imported icons point into the old world's folder. Throws if there's no
 *   library to import into (not the file's fault).
 */
export async function importLibrary(data) {
  if (data?.kind !== EXPORT_KIND || !Array.isArray(data.achievements)) return null;
  const result = await write(async (pack) => {
    const existing = await pack.getDocuments();
    const ids = new Set(existing.map((i) => i.id));
    const names = new Set(existing.map((i) => i.name.toLocaleLowerCase()));

    const exported = (Array.isArray(data.folders) ? data.folders : []).filter((f) => f?._id);
    const byId = new Map(exported.map((f) => [f._id, f]));
    const folderIds = new Map();
    const ordered = exported
      .map((f) => ({ f, depth: folderDepth(f, byId) }))
      .sort((a, b) => a.depth - b.depth)
      .map(({ f }) => f);
    for (const f of ordered) {
      if (pack.folders.get(f._id)) {
        folderIds.set(f._id, f._id);
        continue;
      }
      const parent = f.folder ? (folderIds.get(f.folder) ?? null) : null;
      const same = pack.folders.find((x) => x.name === f.name && (x.folder?.id ?? null) === parent);
      if (same) {
        folderIds.set(f._id, same.id);
        continue;
      }
      const made = await Folder.implementation.create(
        { ...f, type: "Item", folder: parent },
        { pack: pack.collection, keepId: true },
      );
      if (made) folderIds.set(f._id, made.id);
    }

    const create = [];
    let skipped = 0;
    for (const a of data.achievements) {
      const name = String(a?.name ?? "").toLocaleLowerCase();
      if (a?.type !== "achievement" || !a._id || !name || ids.has(a._id) || names.has(name)) {
        skipped++;
        continue;
      }
      ids.add(a._id);
      names.add(name);
      create.push({ ...a, folder: a.folder ? (folderIds.get(a.folder) ?? null) : null });
    }
    if (create.length) {
      await Item.implementation.createDocuments(create, { pack: pack.collection, keepId: true });
    }
    const worldImages = create.filter((a) => String(a.img ?? "").startsWith("worlds/")).length;
    return { made: create.length, skipped, worldImages };
  });
  if (result === null) throw new Error("CarlRPG | No achievement library to import into");
  return result;
}
