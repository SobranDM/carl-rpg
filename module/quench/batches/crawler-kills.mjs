/**
 * Crawler Killed (helpers/crawler-kills.mjs): the killer's 1d6 Levels
 * modified by the Level difference (p.170), and the Savage Box (p.88).
 */
import {
  addBossStar,
  awardCrawlerKill,
  crawlerKillLevels,
  savageBoxName,
} from "../../helpers/crawler-kills.mjs";
import { boxesOf } from "../../helpers/boxes.mjs";
import { createTestCharacter, deleteTestActor, useQuenchTimeout } from "../helpers.mjs";

/** A character at this Level. */
const atLevel = (label, level) =>
  createTestCharacter(label, { system: { attributes: { level: { value: level } } } });

const levelOf = (actor) => actor.system.attributes.level.value;

export default function register(quench) {
  quench.registerBatch(
    "carl-rpg.crawler-kills",
    (context) => {
      const { describe, it, assert } = context;

      describe("Crawler Killers: the Levels formula (p.170)", function () {
        it("a lower-Level killer adds the difference", function () {
          const r = crawlerKillLevels(3, 5, 10);
          assert.equal(r.levels, 8, "3 + (10 - 5)");
          assert.equal(r.difference, 5);
          assert.equal(r.mode, "add");
          assert.isFalse(r.capped);
        });

        it("a lower-Level killer gains 15 Levels at most from one kill", function () {
          const r = crawlerKillLevels(6, 1, 20);
          assert.equal(r.levels, 15, "6 + 19 is capped");
          assert.isTrue(r.capped);
          assert.equal(crawlerKillLevels(5, 10, 20).levels, 15, "exactly 15 stands");
          assert.isFalse(crawlerKillLevels(5, 10, 20).capped);
        });

        it("a higher-Level killer subtracts the difference, to 1 Level at least", function () {
          const r = crawlerKillLevels(5, 8, 6);
          assert.equal(r.levels, 3, "5 - (8 - 6)");
          assert.equal(r.mode, "subtract");
          assert.isFalse(r.floored);
          const low = crawlerKillLevels(2, 10, 5);
          assert.equal(low.levels, 1, "2 - 5 is raised to 1");
          assert.isTrue(low.floored);
        });

        it("an equal Level leaves the roll as it is", function () {
          for (const roll of [1, 4, 6]) {
            const r = crawlerKillLevels(roll, 7, 7);
            assert.equal(r.levels, roll);
            assert.equal(r.difference, 0);
            assert.isFalse(r.capped);
            assert.isFalse(r.floored);
          }
        });
      });

      describe("Crawler Killed: awarding it", function () {
        useQuenchTimeout(this, 30000);

        it("the killer's Level goes up by the Levels reported, and no box unless asked", async function () {
          const killer = await atLevel("killer", 5);
          const victim = await atLevel("victim", 8);
          try {
            const banked = killer.system.bankedStatPoints ?? 0;
            const roll = await new Roll("1d6").evaluate();
            const result = await awardCrawlerKill(killer, victim, { roll });
            const expected = crawlerKillLevels(roll.total, 5, 8).levels;
            assert.equal(result.levels, expected);
            assert.equal(result.gained, expected);
            assert.equal(levelOf(killer), 5 + expected);
            assert.equal(result.level, 5 + expected);
            assert.equal(levelOf(victim), 8, "the victim's Level is untouched");
            assert.isNull(result.box);
            assert.lengthOf(boxesOf(killer), 0);
            assert.equal(
              killer.system.bankedStatPoints,
              banked + 3 * expected,
              "3 Stat points a Level",
            );
          } finally {
            await deleteTestActor(killer);
            await deleteTestActor(victim);
          }
        });

        it("the killer gets a skull by their name; golden for a leaderboard victim (p.17)", async function () {
          const killer = await atLevel("skull killer", 5);
          const victim = await atLevel("skull victim", 8);
          try {
            const kills = () => killer.system.details.kills;
            assert.deepEqual({ ...kills() }, { skulls: 0, goldSkulls: 0, bosses: 0 }, "none yet");
            await awardCrawlerKill(killer, victim, { roll: await new Roll("1d6").evaluate() });
            assert.equal(kills().skulls, 1);
            assert.equal(kills().goldSkulls, 0);
            await awardCrawlerKill(killer, victim, {
              leaderboard: true,
              roll: await new Roll("1d6").evaluate(),
            });
            assert.equal(kills().skulls, 1, "not a white one too");
            assert.equal(kills().goldSkulls, 1);
          } finally {
            await deleteTestActor(killer);
            await deleteTestActor(victim);
          }
        });

        it("Boss Kill gives each crawler picked a Boss star; not a non-Character", async function () {
          const crawler = await atLevel("star crawler", 5);
          try {
            assert.isTrue(await addBossStar(crawler));
            assert.isTrue(await addBossStar(crawler));
            assert.equal(crawler.system.details.kills.bosses, 2);
            assert.isFalse(await addBossStar({ type: "pet" }));
          } finally {
            await deleteTestActor(crawler);
          }
        });

        it("a victim with no actor is entered by Level (ruled 2026-11-27)", async function () {
          const killer = await atLevel("killer", 5);
          try {
            const roll = await new Roll("1d6").evaluate();
            const result = await awardCrawlerKill(
              killer,
              { name: "Quench Stranger", level: 9 },
              { roll },
            );
            const expected = crawlerKillLevels(roll.total, 5, 9).levels;
            assert.equal(result.levels, expected);
            assert.equal(levelOf(killer), 5 + expected);
            assert.isNull(
              await awardCrawlerKill(killer, { name: "No Level", level: 0 }),
              "a Level is needed",
            );
          } finally {
            await deleteTestActor(killer);
          }
        });

        it("rolls its own 1d6 when none is given", async function () {
          const killer = await atLevel("killer", 10);
          const victim = await atLevel("victim", 10);
          try {
            const result = await awardCrawlerKill(killer, victim);
            assert.oneOf(result.roll.total, [1, 2, 3, 4, 5, 6]);
            assert.equal(levelOf(killer), 10 + result.roll.total, "equal Levels: the roll");
          } finally {
            await deleteTestActor(killer);
            await deleteTestActor(victim);
          }
        });

        it("with a Savage Box ticked, the killer gets one of that tier", async function () {
          const killer = await atLevel("killer", 3);
          const victim = await atLevel("victim", 3);
          try {
            const result = await awardCrawlerKill(killer, victim, { savageBox: "gold" });
            const boxes = boxesOf(killer);
            assert.lengthOf(boxes, 1);
            assert.equal(boxes[0].system.tier, "gold");
            assert.equal(boxes[0].name, savageBoxName("gold"));
            assert.equal(result.box?.id, boxes[0].id);
            assert.lengthOf(boxesOf(victim), 0);
          } finally {
            await deleteTestActor(killer);
            await deleteTestActor(victim);
          }
        });

        it("the killer and the victim can't be the same crawler", async function () {
          const killer = await atLevel("killer", 4);
          try {
            assert.isNull(await awardCrawlerKill(killer, killer));
            assert.equal(levelOf(killer), 4);
          } finally {
            await deleteTestActor(killer);
          }
        });

        it("reports the Levels actually gained when Level 250 caps them", async function () {
          const killer = await atLevel("killer", 248);
          const victim = await atLevel("victim", 250);
          try {
            const roll = await new Roll("1d6").evaluate();
            const result = await awardCrawlerKill(killer, victim, { roll });
            assert.equal(levelOf(killer), 250);
            assert.equal(result.gained, 2);
            assert.equal(result.levels, roll.total + 2);
          } finally {
            await deleteTestActor(killer);
            await deleteTestActor(victim);
          }
        });
      });
    },
    { displayName: "CarlRPG: Crawler Killed (p.170, p.88)" },
  );
}
