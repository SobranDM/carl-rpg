/**
 * The end of a 2-hour session for Skills tried untrained (p.58; corrected
 * 2026-12-17, docs/release-0.8.11.md; helpers/untrained-gains.mjs): the
 * 2-Hour Tick unmarks every one the crawler tried ("erase the Skills you
 * wrote down"), and the crawler gains Rank 1 in one of them. Tried just one:
 * it's gained at once. Tried more: a chat card lets the crawler's owner (or
 * the GM) pick which, from the Skills tried that session - the card
 * remembers them, so a later session's tries are never offered on it.
 */
import { createCardMessage } from "./chat-card.mjs";
import { canActOnUuidFlag, resolveTargetActor } from "./evade-link-card.mjs";
import { askGM, registerAskHandler } from "../helpers/chat-socket.mjs";
import { queueForCard } from "../helpers/actor-queue.mjs";
import { ownsUuid } from "../helpers/token-resolution.mjs";
import { showCarlDialog, rollButton, cancelButton } from "../apps/carl-dialog.mjs";
import { trackPerCard } from "./status-rows.mjs";
import { esc } from "../helpers/html.mjs";
import { gainTriedSkill, isUntrainedTry, triedUntrained } from "../helpers/untrained-gains.mjs";

const SCOPE = "carl-rpg";
const FLAG = "untrainedGain";
const DONE_FLAG = "untrainedGainChosen";
const CHOOSE = "untrainedGainChoose";

/** Cards this client is resolving right now - blocks a second click before the first lands. */
const inFlight = new Set();

/** Cards this client has already spent, until the GM's write reaches the card. */
const spentLocally = trackPerCard(new Set());

/**
 * Resolve one crawler's untrained tries at the end of a session.
 * @param {Actor} actor
 * @returns {Promise<{gained: Item|null, offered: Item[]}>}  gained: the one
 *   Skill tried, gained at once; offered: two or more, on a chat card.
 */
export async function resolveTriedSkills(actor) {
  const tried = triedUntrained(actor);
  if (!tried.length) return { gained: null, offered: [] };
  await actor.updateEmbeddedDocuments(
    "Item",
    tried.map((item) => ({ _id: item.id, "system.marked": false })),
  );
  if (tried.length === 1) return { gained: await gainTriedSkill(tried[0]), offered: [] };
  await postUntrainedGainCard(actor, tried);
  return { gained: null, offered: tried };
}

/**
 * @param {Actor} actor
 * @param {Item[]} tried
 * @returns {Promise<ChatMessage>}
 */
export async function postUntrainedGainCard(actor, tried) {
  const footer = `<div class="carl-untrained-gain" data-actor-uuid="${esc(actor.uuid)}">
    <button type="button" class="carl-untrained-gain-choose" data-action="chooseUntrainedGain">
      <i class="fas fa-graduation-cap"></i> ${game.i18n.localize("CARLRPG.UntrainedGain.Button")}
    </button>
  </div>`;
  return createCardMessage({
    title: game.i18n.localize("CARLRPG.UntrainedGain.Title"),
    subtitle: esc(actor.name),
    body: `<p>${game.i18n.format("CARLRPG.UntrainedGain.Body", {
      name: esc(actor.name),
      skills: tried.map((item) => esc(item.name)).join(", "),
    })}</p>`,
    footer,
    actor,
    flags: { [FLAG]: { actorUuid: actor.uuid, itemIds: tried.map((item) => item.id) } },
  });
}

/**
 * The card's Skills the actor can still gain: still owned, still with no
 * Ranks (one gained some other way since isn't offered).
 * @param {Actor} actor
 * @param {string[]} itemIds
 * @returns {Item[]}
 */
export function untrainedGainChoices(actor, itemIds = []) {
  return itemIds.map((id) => actor.items.get(id)).filter(isUntrainedTry);
}

/**
 * The pick, made on the active GM's client whoever clicked (askGM), one
 * card at a time (queueForCard): the card is checked and spent there, so the
 * GM and the player picking at once can't gain two Skills (code review,
 * 2026-12-17).
 * @param {{cardId: string, itemId: string}} data
 * @param {User} user  Who picked.
 * @returns {Promise<{gained: string}|null>}  The Skill's name, or null.
 */
export function chooseUntrainedGainNow({ cardId, itemId } = {}, user = game.user) {
  return queueForCard(cardId, async () => {
    const message = game.messages.get(cardId);
    if (!message || message.getFlag(SCOPE, DONE_FLAG)) return null;
    const { actorUuid, itemIds } = message.getFlag(SCOPE, FLAG) ?? {};
    if (!user.isGM && !ownsUuid(actorUuid, user)) return null;
    const actor = await resolveTargetActor(actorUuid);
    const item = actor ? untrainedGainChoices(actor, itemIds).find((i) => i.id === itemId) : null;
    if (!item) return null;
    await message.update({ flags: { [SCOPE]: { [DONE_FLAG]: item.id } } });
    await gainTriedSkill(item);
    await createCardMessage({
      title: game.i18n.localize("CARLRPG.UntrainedGain.Title"),
      body: `<p>${game.i18n.format("CARLRPG.UntrainedGain.Gained", {
        name: esc(actor.name),
        skill: esc(item.name),
      })}</p>`,
      img: item.img,
      badge: { label: "+1", type: "hit" },
      actor,
    });
    return { gained: item.name };
  });
}
// Registered at load: chat-socket.mjs is a leaf, evaluated before this module.
registerAskHandler(CHOOSE, chooseUntrainedGainNow);

async function onChoose(event, message) {
  event.preventDefault();
  if (inFlight.has(message.id) || spentLocally.has(message.id)) return;
  inFlight.add(message.id);
  try {
    await choose(message);
  } finally {
    inFlight.delete(message.id);
  }
}

async function choose(message) {
  // The GM's client makes the pick (chooseUntrainedGainNow): with no GM
  // online a player can't, so nothing is gained.
  if (!message.canUserModify(game.user, "update") && !game.users.activeGM) {
    ui.notifications.warn(game.i18n.localize("CARLRPG.Chat.NoGMOnline"));
    return;
  }
  const { actorUuid, itemIds } = message.getFlag(SCOPE, FLAG) ?? {};
  const actor = await resolveTargetActor(actorUuid);
  const choices = actor ? untrainedGainChoices(actor, itemIds) : [];
  if (!choices.length) {
    ui.notifications.warn(game.i18n.localize("CARLRPG.UntrainedGain.NoneLeft"));
    return;
  }

  const options = choices
    .map((item) => `<option value="${item.id}">${esc(item.name)}</option>`)
    .join("");
  const result = await showCarlDialog({
    title: game.i18n.localize("CARLRPG.UntrainedGain.Title"),
    classes: ["carl-untrained-gain-dialog"],
    content: `<div class="carl-dialog-body"><div class="form-group">
      <label>${game.i18n.format("CARLRPG.UntrainedGain.Prompt", { name: esc(actor.name) })}</label>
      <select name="itemId">${options}</select>
    </div></div>`,
    buttons: [rollButton({ label: "CARLRPG.UntrainedGain.Confirm" }), cancelButton()],
  });
  if (!result) return;

  if (message.getFlag(SCOPE, DONE_FLAG) || spentLocally.has(message.id)) return;
  const answer = await askGM(
    CHOOSE,
    { cardId: message.id, itemId: result.itemId },
    { local: message.canUserModify(game.user, "update") },
  );
  if (answer) spentLocally.add(message.id);
  else ui.notifications.warn(game.i18n.localize("CARLRPG.UntrainedGain.NoneLeft"));
}

export const untrainedGainActionEntries = [
  {
    action: "chooseUntrainedGain",
    buttonSelector: ".carl-untrained-gain-choose",
    wrapperSelector: ".carl-untrained-gain",
    canAct: (m) => canActOnUuidFlag(m, `${FLAG}.actorUuid`),
    doneFlag: DONE_FLAG,
    doneLabel: () =>
      `<i class="fas fa-check"></i> ${game.i18n.localize("CARLRPG.UntrainedGain.Chosen")}`,
    onClick: onChoose,
  },
];
