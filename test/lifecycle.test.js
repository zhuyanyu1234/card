import test from "node:test";
import assert from "node:assert/strict";
import { hasConnectedHuman, normalizeCasualLobbyPlayers } from "../src/lifecycle.js";

test("hasConnectedHuman ignores bots even when bots are marked connected", () => {
  assert.equal(hasConnectedHuman([]), false);
  assert.equal(hasConnectedHuman([{ id: "b", isBot: true, connected: true }]), false);
  assert.equal(hasConnectedHuman([
    { id: "b", isBot: true, connected: true },
    { id: "h", isBot: false, connected: false },
  ]), false);
  assert.equal(hasConnectedHuman([
    { id: "b", isBot: true, connected: true },
    { id: "h", isBot: false, connected: true },
  ]), true);
});

test("normalizeCasualLobbyPlayers removes bots and resets per-game state", () => {
  const players = [
    { id: "h1", name: "Host", seat: 0, isBot: false, connected: true, ready: true, score: 30, found: 2, trustee: false, host: true, token: "t1" },
    { id: "b1", name: "Bot", seat: 1, isBot: true, connected: true, ready: true, score: 10, found: 1, host: false },
    { id: "h2", name: "Guest", seat: 2, isBot: false, connected: false, ready: true, score: 5, found: 1, trustee: true, host: false },
  ];
  const roster = normalizeCasualLobbyPlayers(players, "h1");
  assert.equal(roster.hostId, "h1");
  assert.deepEqual(roster.players.map((p) => p.id), ["h1", "h2"]);
  for (const p of roster.players) {
    assert.equal(p.ready, false);
    assert.equal(p.score, 0);
    assert.equal(p.found, 0);
    assert.equal(p.trustee, false);
    assert.equal(p.isBot, false);
  }
  assert.equal(roster.players[0].host, true);
  assert.equal(roster.players[1].host, false);
  assert.equal(roster.players[0].token, "t1", "reconnect token must be preserved");
});

test("normalizeCasualLobbyPlayers hands the host to a connected human when the old host is offline", () => {
  const players = [
    { id: "h1", isBot: false, connected: false, ready: false, score: 0, found: 0, host: true },
    { id: "h2", isBot: false, connected: true, ready: false, score: 0, found: 0, host: false },
  ];
  const roster = normalizeCasualLobbyPlayers(players, "h1");
  assert.equal(roster.hostId, "h2");
  assert.equal(roster.players.find((p) => p.id === "h2").host, true);
  assert.equal(roster.players.find((p) => p.id === "h1").host, false);
});

test("normalizeCasualLobbyPlayers returns an empty roster when only bots were seated", () => {
  const roster = normalizeCasualLobbyPlayers([{ id: "b", isBot: true, connected: true, host: false }], "");
  assert.deepEqual(roster, { players: [], hostId: "" });
});
