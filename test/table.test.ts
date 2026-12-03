import { beforeEach, describe, expect, it } from "vitest";
import {
  type Card,
  Dealer,
  HandResult,
  Player,
  PlayerType,
  seededRng,
  Table,
} from "../src/index.js";
import { buildRiggedCards, cards } from "./helpers/cards.js";

function rigDeck(table: Table, drawOrder: Card[]): void {
  table.cards.cards = buildRiggedCards(drawOrder);
  table.cards.discardedCards = [];
}

function dealTo(target: { receiveCard(card: Card): void }, ...codes: string[]): void {
  for (const card of cards(...codes)) target.receiveCard(card);
}

describe("Table", () => {
  let dealer: Dealer;
  let table: Table;

  beforeEach(() => {
    dealer = new Dealer();
    table = new Table({ numDecks: 1, minimumBet: 10, rng: seededRng(17) }).addDealer(dealer);
  });

  it("pays out by result", () => {
    expect(Table.payoutForResult(HandResult.PLAYER_BLACKJACK, 10)).toBe(25);
    expect(Table.payoutForResult(HandResult.PLAYER_WIN, 10)).toBe(20);
    expect(Table.payoutForResult(HandResult.DEALER_BUST, 10)).toBe(20);
    expect(Table.payoutForResult(HandResult.PUSH, 10)).toBe(10);
    expect(Table.payoutForResult(HandResult.DEALER_WIN, 10)).toBe(0);
    expect(Table.payoutForResult(HandResult.BUST, 10)).toBe(0);
  });

  it("rounds a 3:2 payout down on odd bets", () => {
    expect(Table.payoutForResult(HandResult.PLAYER_BLACKJACK, 15)).toBe(37);
  });

  it("lets a natural beat a dealer 21", () => {
    const player = new Player({ startingMoney: 100 });
    table.addPlayer(player);
    dealTo(player, "AS", "KH");
    dealTo(dealer, "7C", "9D", "5S");
    expect(table.resolvePlayerResult(player)).toBe(HandResult.PLAYER_BLACKJACK);
  });

  it("pushes two naturals", () => {
    const player = new Player({ startingMoney: 100 });
    table.addPlayer(player);
    dealTo(player, "AS", "KH");
    dealTo(dealer, "AC", "QD");
    expect(table.resolvePlayerResult(player)).toBe(HandResult.PUSH);
  });

  it("lets a dealer natural beat a player 21", () => {
    const player = new Player({ startingMoney: 100 });
    table.addPlayer(player);
    dealTo(player, "7S", "9H", "5C");
    dealTo(dealer, "AC", "QD");
    expect(table.resolvePlayerResult(player)).toBe(HandResult.DEALER_WIN);
  });

  it("calls a dealer bust", () => {
    const player = new Player({ startingMoney: 100 });
    table.addPlayer(player);
    dealTo(player, "10S", "8H");
    dealTo(dealer, "10C", "6D", "KS");
    expect(table.resolvePlayerResult(player)).toBe(HandResult.DEALER_BUST);
  });

  it("pays the player when the dealer busts", () => {
    const player = new Player({ startingMoney: 100, playerType: PlayerType.APPREHENSIVE });
    table.addPlayer(player);
    rigDeck(table, cards("10S", "8H", "10C", "6D", "KS"));

    const outcome = table.playHand()[player.playerId]!;

    expect(outcome.result).toBe(HandResult.DEALER_BUST);
    expect(outcome.reward).toBe(10);
    expect(player.getMoney()).toBe(110);
  });

  it("pays a natural 3:2", () => {
    const player = new Player({ startingMoney: 100, playerType: PlayerType.APPREHENSIVE });
    table.addPlayer(player);
    rigDeck(table, cards("AS", "KH", "9C", "7D", "5S"));

    const outcome = table.playHand()[player.playerId]!;

    expect(outcome.result).toBe(HandResult.PLAYER_BLACKJACK);
    expect(outcome.reward).toBe(15);
    expect(player.getMoney()).toBe(115);
  });

  it("settles every active player once per hand", () => {
    table.addPlayer(new Player({ startingMoney: 100, playerType: PlayerType.APPREHENSIVE }));
    table.addPlayer(new Player({ startingMoney: 100, playerType: PlayerType.NOOB }));

    table.playHand();
    expect(table.getHandsPlayed()).toBe(2);
    table.playHand();
    expect(table.getHandsPlayed()).toBe(4);
  });

  it("shows every player the same upcard", () => {
    for (let i = 0; i < 2; i++) {
      table.addPlayer(new Player({ startingMoney: 100, playerType: PlayerType.APPREHENSIVE }));
    }
    rigDeck(table, cards("10S", "8H", "9C", "9H", "10C", "7D"));

    const activePlayers = table.startHand();
    const observations = activePlayers.map((p) => table.buildObservation(p));

    expect(dealer.hand.cards).toHaveLength(2);
    expect(observations[0]!.dealerUpcardValue).toBe(10);
    expect(observations[1]!.dealerUpcardValue).toBe(10);
  });

  it("conserves money across a hundred hands", () => {
    const rng = seededRng(7);
    const moneyTable = new Table({ numDecks: 4, minimumBet: 10, rng }).addDealer(new Dealer());
    const players = [
      PlayerType.NOOB,
      PlayerType.APPREHENSIVE,
      PlayerType.AGGRESSIVE,
      PlayerType.RANDOM,
    ].map((playerType) => new Player({ startingMoney: 200, playerType }));
    for (const player of players) moneyTable.addPlayer(player);
    moneyTable.receiveMoney(10000);

    const total = () => moneyTable.getMoney() + players.reduce((s, p) => s + p.getMoney(), 0);
    const before = total();
    for (let i = 0; i < 100 && moneyTable.canPlayHand(); i++) {
      moneyTable.playHand();
      expect(total()).toBe(before);
      for (const player of players) expect(Number.isInteger(player.getMoney())).toBe(true);
    }
  });

  it("replays identically from the same seed", () => {
    const run = () => {
      const t = new Table({ numDecks: 2, minimumBet: 10, rng: seededRng(99) }).addDealer(
        new Dealer(),
      );
      const ps = [PlayerType.RANDOM, PlayerType.BASIC, PlayerType.COUNTING].map(
        (playerType) => new Player({ startingMoney: 500, playerType }),
      );
      for (const p of ps) t.addPlayer(p);
      t.receiveMoney(10000);
      for (let i = 0; i < 200 && t.canPlayHand(); i++) t.playHand();
      return [t.getMoney(), ...ps.map((p) => p.getMoney()), t.handResults];
    };
    expect(run()).toEqual(run());
  });
});

describe("card counting", () => {
  let dealer: Dealer;
  let player: Player;
  let table: Table;

  beforeEach(() => {
    dealer = new Dealer();
    player = new Player({ startingMoney: 100, playerType: PlayerType.COUNTING });
    table = new Table({ numDecks: 1, minimumBet: 10, rng: seededRng(17) });
    table.addDealer(dealer).addPlayer(player);
  });

  it("updates the running count at settlement", () => {
    dealTo(player, "2S", "3H");
    dealTo(dealer, "KC", "7D");
    table.updateCountFromSettlement([player]);
    expect(table.runningCount).toBe(1);
  });

  it("resets the count after a reshuffle", () => {
    table.runningCount = 4;
    table.cards.shuffleEpoch += 1;
    table.updateCountFromSettlement([player]);
    expect(table.runningCount).toBe(0);
    expect(table.countEpoch).toBe(table.cards.shuffleEpoch);
  });

  it("leaves the dealer hole card out of the visible count", () => {
    dealTo(player, "2S", "4H");
    dealTo(dealer, "KC", "5D");
    expect(table.visibleRunningCount()).toBe(1);
  });

  it("scales the true count by decks remaining", () => {
    table.runningCount = 3;
    expect(table.trueCount()).toBeCloseTo(3.0);
    table.cards.cards = table.cards.cards.slice(0, 26);
    expect(table.trueCount()).toBeCloseTo(6.0);
  });

  it("is neutral right after a reshuffle", () => {
    table.runningCount = 5;
    table.cards.shuffleEpoch += 1;
    expect(table.trueCount()).toBe(0.0);
  });

  it("puts the true count in the observation", () => {
    table.runningCount = 2;
    dealTo(player, "9S", "8H");
    dealTo(dealer, "7C", "KD");
    const observation = table.buildObservation(player);
    expect(observation.trueCount).toBeCloseTo(table.trueCount());
    expect(observation.trueCount).not.toBe(0.0);
  });
});
