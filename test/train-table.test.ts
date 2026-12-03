import { beforeEach, describe, expect, it } from "vitest";
import {
  type Card,
  Dealer,
  HandResult,
  Player,
  PlayerDecision,
  PlayerType,
  seededRng,
  TrainTable,
} from "../src/index.js";
import { buildRiggedCards, cards } from "./helpers/cards.js";

describe("TrainTable", () => {
  let player: Player;
  let table: TrainTable;

  const rigDeck = (drawOrder: Card[]) => {
    table.cards.cards = buildRiggedCards(drawOrder);
    table.cards.discardedCards = [];
  };

  beforeEach(() => {
    player = new Player({ startingMoney: 100, playerType: PlayerType.RANDOM });
    table = new TrainTable({ numDecks: 1, minimumBet: 10, rebuy: false, rng: seededRng(17) });
    table.addDealer(new Dealer()).addPlayer(player);
  });

  it("begins a hand with the first player's turn pending", () => {
    rigDeck(cards("5S", "6H", "10C", "8D"));

    table.beginHand();
    const pending = table.getPendingTurn();

    expect(pending).not.toBeNull();
    expect(pending!.playerId).toBe(player.playerId);
    expect(pending!.observation.playerTotal).toBe(11);
    expect(pending!.observation.dealerUpcardValue).toBe(10);
    expect(pending!.legalActions).toEqual(
      expect.arrayContaining([PlayerDecision.HIT, PlayerDecision.STAY, PlayerDecision.DOUBLE_DOWN]),
    );
    expect(table.isHandComplete()).toBe(false);
  });

  it("counts hitting to 21 as a win, not a blackjack", () => {
    rigDeck(cards("5S", "6H", "10C", "8D", "KS"));

    table.beginHand();
    table.applyDecision(player.playerId, PlayerDecision.HIT);

    const pending = table.getPendingTurn();
    expect(pending!.observation.playerTotal).toBe(21);
    expect(pending!.legalActions).not.toContain(PlayerDecision.DOUBLE_DOWN);

    table.applyDecision(player.playerId, PlayerDecision.STAY);
    expect(table.isHandComplete()).toBe(true);

    const outcome = table.settleHand()[player.playerId]!;
    expect(outcome.result).toBe(HandResult.PLAYER_WIN);
    expect(outcome.reward).toBe(10);
  });

  it("debits the second stake on a double down", () => {
    rigDeck(cards("5S", "6H", "10C", "8D", "KS"));

    table.beginHand();
    table.applyDecision(player.playerId, PlayerDecision.DOUBLE_DOWN);

    expect(player.getMoney()).toBe(80);
    expect(table.activeBets[player.playerId]).toBe(20);
    expect(table.isHandComplete()).toBe(true);

    const outcome = table.settleHand()[player.playerId]!;
    expect(outcome.result).toBe(HandResult.PLAYER_WIN);
    expect(outcome.reward).toBe(20);
    expect(outcome.bet).toBe(20);
    expect(player.getMoney()).toBe(120);
  });

  it("skips the turn of a player dealt a natural", () => {
    rigDeck(cards("AS", "KH", "9C", "7D", "5S"));

    table.beginHand();

    expect(table.getPendingTurn()).toBeNull();
    expect(table.isHandComplete()).toBe(true);

    const outcome = table.settleHand()[player.playerId]!;
    expect(outcome.result).toBe(HandResult.PLAYER_BLACKJACK);
    expect(outcome.reward).toBe(15);
  });

  it("refuses a decision from the wrong player", () => {
    rigDeck(cards("5S", "6H", "10C", "8D"));
    table.beginHand();
    expect(() => table.applyDecision("unknown-player", PlayerDecision.HIT)).toThrow();
  });

  it("refuses to settle an unfinished hand", () => {
    rigDeck(cards("5S", "6H", "10C", "8D"));
    table.beginHand();
    expect(() => table.settleHand()).toThrow();
  });

  it("rebuys a broke player to their starting money", () => {
    const rebuyPlayer = new Player({ startingMoney: 100, playerType: PlayerType.RANDOM });
    const rebuyTable = new TrainTable({ numDecks: 1, minimumBet: 10, rebuy: true });
    rebuyTable.addDealer(new Dealer()).addPlayer(rebuyPlayer);
    rebuyPlayer.money = 5;

    rebuyTable.beginHand();

    expect(rebuyTable.getRebuys(rebuyPlayer.playerId)).toBe(1);
    expect(rebuyPlayer.getMoney()).toBe(90);
  });

  it("leaves a broke player out without rebuys", () => {
    player.money = 5;
    table.beginHand();

    expect(table.getPendingTurn()).toBeNull();
    expect(table.isHandComplete()).toBe(true);
    expect(table.settleHand()).toEqual({});
  });

  it("lets a counting player bet with the count", () => {
    const counter = new Player({ startingMoney: 1000, playerType: PlayerType.COUNTING });
    const countingTable = new TrainTable({ numDecks: 1, minimumBet: 10, rebuy: false });
    countingTable.addDealer(new Dealer()).addPlayer(counter);
    countingTable.runningCount = 3;

    countingTable.beginHand();

    expect(countingTable.activeBets[counter.playerId]).toBe(30);
  });
});
