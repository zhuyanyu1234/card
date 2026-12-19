import test from "node:test";
import assert from "node:assert/strict";
import { CasualGame } from "../src/games/casual.js";

const c24Players = (difficulty = "hard") => [
  { id: "h", name: "Human", seat: 0, isBot: false },
  { id: "b", name: "Bot", seat: 1, isBot: true, botDifficulty: difficulty },
];

test("24 point bots solve or give up according to difficulty", () => {
  const engine = new CasualGame("c24", c24Players("hard"), { botDifficulty: "hard" });
  const easy = new CasualGame("c24", c24Players("easy"), { botDifficulty: "easy" });
  const normal = new CasualGame("c24", c24Players("normal"), { botDifficulty: "normal" });
  assert.equal(easy.c24BotChance("b"), 0.35);
  assert.equal(normal.c24BotChance("b"), 0.6);
  assert.equal(engine.c24BotChance("b"), 0.85);

  engine.start();
  const originalRandom = Math.random;
  try {
    Math.random = () => 0;
    const answer = engine.botMove("b");
    assert.equal(answer.t, "answer");
    assert.ok(answer.expr);
    const solved = engine.handle("b", answer);
    assert.equal(solved.ok, true);
    assert.equal(solved.roundTimer.kind, "endRound");
    assert.equal(engine.scores.get("b"), 10);
  } finally {
    Math.random = originalRandom;
  }

  engine.start();
  try {
    Math.random = () => 0.999;
    const msg = engine.botMove("b");
    assert.equal(msg.t, "giveup");
    assert.equal(engine.handle("b", msg).ok, true);
  } finally {
    Math.random = originalRandom;
  }
});

test("24 point bots use default hard difficulty when none is configured", () => {
  const engine = new CasualGame("c24", [
    { id: "h", name: "Human", seat: 0, isBot: false },
    { id: "b", name: "Bot", seat: 1, isBot: true },
  ], {});
  assert.equal(engine.c24BotChance("b"), 0.85);
});
