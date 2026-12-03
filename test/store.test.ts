import { describe, expect, it } from "vitest";
import {
  Casino,
  Dealer,
  DealerRule,
  type HandRecord,
  HandResult,
  Player,
  PlayerDecision,
  PlayerType,
  seededRng,
  Table,
  TrainTable,
} from "../src/index.js";
import { SCHEMA_VERSION } from "../src/db/index.js";
import { buildRiggedCards, cards } from "./helpers/cards.js";
import { openTestStore } from "./helpers/store.js";

function buildTable(seed: number, dealerRule: DealerRule = DealerRule.HIT_SOFT_17) {
  const table = new Table({ numDecks: 2, minimumBet: 10, rng: seededRng(seed) }).addDealer(
    new Dealer({ dealerRule }),
  );
  const players = [PlayerType.BASIC, PlayerType.COUNTING, PlayerType.RANDOM, PlayerType.NOOB].map(
    (playerType) => new Player({ startingMoney: 1000, playerType }),
  );
  for (const player of players) table.addPlayer(player);
  table.receiveMoney(100_000);
  return { table, players };
}

describe("BlackjackStore", () => {
  it("creates the schema and stamps its version", async () => {
    const store = await openTestStore();
    const tables = store
      .query("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY name")
      .map((row) => row.name);
    expect(tables).toEqual([
      "decisions",
      "hand_players",
      "hands",
      "player_type_summary",
      "players",
      "tables",
    ]);
    expect(store.query("PRAGMA user_version")[0]!.user_version).toBe(SCHEMA_VERSION);
  });

  it("stores a round exactly as the engine reported it", async () => {
    const store = await openTestStore();
    const { table } = buildTable(3);
    const records: HandRecord[] = [];
    table.onHandSettled((record) => records.push(record));
    const ids: number[] = [];
    table.onHandSettled((record) => ids.push(store.recordHand(record)));

    for (let i = 0; i < 25; i++) table.playHand();

    expect(ids).toHaveLength(25);
    ids.forEach((id, i) => {
      expect(store.getHand(id)).toEqual(records[i]);
    });
  });

  it("records the requested and applied decision when they differ", async () => {
    const store = await openTestStore();
    const player = new Player({ startingMoney: 100, playerType: PlayerType.RANDOM });
    const table = new TrainTable({ numDecks: 1, minimumBet: 10, rebuy: false, rng: seededRng(1) });
    table.addDealer(new Dealer()).addPlayer(player);
    store.attach(table);
    table.cards.cards = buildRiggedCards(cards("5S", "6H", "10C", "8D", "2S", "KS", "9C"));

    table.beginHand();
    table.applyDecision(player.playerId, PlayerDecision.HIT);
    // Three cards: doubling is no longer legal, so the table substitutes a legal action.
    table.applyDecision(player.playerId, PlayerDecision.DOUBLE_DOWN);
    while (!table.isHandComplete()) table.applyDecision(player.playerId, PlayerDecision.STAY);
    table.settleHand();

    const rows = store.query("SELECT step, requested, applied, can_double FROM decisions ORDER BY step");
    expect(rows[0]).toMatchObject({ step: 0, requested: "hit", applied: "hit", can_double: 1 });
    expect(rows[1]).toMatchObject({ step: 1, requested: "double_down", can_double: 0 });
    expect(["hit", "stay"]).toContain(rows[1]!.applied);
  });

  it("matches the table's own accounting after a long run", async () => {
    const store = await openTestStore();
    const { table, players } = buildTable(11);
    store.attach(table);

    store.transaction(() => {
      for (let i = 0; i < 500 && table.canPlayHand(); i++) table.playHand();
    });

    const [counts] = store.query("SELECT COUNT(*) AS seats FROM hand_players");
    expect(counts!.seats).toBe(table.getHandsPlayed());

    for (const result of Object.values(HandResult)) {
      const [row] = store.query("SELECT COUNT(*) AS n FROM hand_players WHERE result = ?", [result]);
      expect(row!.n).toBe(table.handResults[result]);
    }

    for (const player of players) {
      const [row] = store.query(
        "SELECT SUM(reward) AS net FROM hand_players WHERE player_id = ?",
        [player.playerId],
      );
      expect((row!.net as number | null) ?? 0).toBe(player.getMoney() - 1000);
    }

    const summary = store.summary();
    expect(summary.map((s) => s.playerType).sort()).toEqual(
      [PlayerType.BASIC, PlayerType.COUNTING, PlayerType.NOOB, PlayerType.RANDOM].sort(),
    );
    expect(summary.reduce((n, s) => n + s.hands, 0)).toBe(table.getHandsPlayed());
  });

  it("stops recording when detached", async () => {
    const store = await openTestStore();
    const { table } = buildTable(5);
    const detach = store.attach(table);
    table.playHand();
    detach();
    table.playHand();
    expect(store.query("SELECT COUNT(*) AS n FROM hands")[0]!.n).toBe(1);
  });

  it("rolls back a failed transaction", async () => {
    const store = await openTestStore();
    const { table } = buildTable(8);
    store.attach(table);
    expect(() =>
      store.transaction(() => {
        table.playHand();
        throw new Error("abandon");
      }),
    ).toThrow("abandon");
    expect(store.query("SELECT COUNT(*) AS n FROM hands")[0]!.n).toBe(0);
  });

  it("exports a SQLite file that reopens with its data, and keeps recording after export", async () => {
    const store = await openTestStore();
    const { table } = buildTable(21);
    store.attach(table);
    for (let i = 0; i < 10; i++) table.playHand();

    const bytes = store.export();
    expect(new TextDecoder().decode(bytes.slice(0, 15))).toBe("SQLite format 3");

    for (let i = 0; i < 5; i++) table.playHand();
    expect(store.query("SELECT COUNT(*) AS n FROM hands")[0]!.n).toBe(15);
    expect(store.query("PRAGMA foreign_keys")[0]!.foreign_keys).toBe(1);

    const reopened = await openTestStore({ data: bytes });
    expect(reopened.query("SELECT COUNT(*) AS n FROM hands")[0]!.n).toBe(10);
    expect(reopened.getHand(1)).toEqual(store.getHand(1));
  });

  it("refuses a database from a newer schema", async () => {
    const store = await openTestStore();
    store.db.run(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    await expect(openTestStore({ data: store.export() })).rejects.toThrow(/newer/);
  });

  it("records a whole casino into one database", async () => {
    const store = await openTestStore();
    const casino = new Casino();
    for (let seed = 1; seed <= 3; seed++) {
      const { table } = buildTable(seed);
      store.attach(table);
      casino.addTable(table);
    }
    for (let i = 0; i < 20 && casino.canPlayHand(); i++) casino.playRound();

    const perTable = store.query(
      "SELECT table_id, COUNT(*) AS rounds FROM hands GROUP BY table_id ORDER BY table_id",
    );
    expect(perTable).toHaveLength(3);
    for (const row of perTable) expect(row.rounds).toBe(20);
  });
});
