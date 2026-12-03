import { beforeEach, describe, expect, it } from "vitest";
import { Hand } from "../src/index.js";
import { cards } from "./helpers/cards.js";

describe("Hand", () => {
  let hand: Hand;

  beforeEach(() => {
    hand = new Hand();
  });

  const deal = (...codes: string[]) => {
    for (const card of cards(...codes)) hand.addCard(card);
  };

  it("adds cards", () => {
    const [ace, five] = cards("AS", "5H");
    hand.addCard(ace!);
    expect(hand.cards).toHaveLength(1);
    hand.addCard(five!);
    expect(hand.cards).toHaveLength(2);
  });

  it("returns and clears its cards", () => {
    deal("AS", "5H");
    expect(hand.returnCards()).toHaveLength(2);
    expect(hand.cards).toHaveLength(0);
  });

  it("lists every possible total", () => {
    deal("AS", "5H", "KD");
    expect(hand.getValues()).toEqual([16, 26]);
  });

  it("takes the best total at or under 21", () => {
    deal("AS", "5H", "KD");
    expect(hand.getHighValue()).toBe(16);
  });

  it("reports the lowest total when every option busts", () => {
    deal("7S", "5H", "KD");
    expect(hand.getHighValue()).toBe(22);
  });

  it("sees a 21", () => {
    deal("AS", "KH");
    expect(hand.includesBlackjack()).toBe(true);
  });

  it("busts past 21", () => {
    deal("10S", "JH");
    expect(hand.isBust()).toBe(false);
    deal("3D");
    expect(hand.isBust()).toBe(true);
  });

  it("calls a two-card 21 a natural", () => {
    deal("AS", "KH");
    expect(hand.isNatural()).toBe(true);
  });

  it("does not call a three-card 21 a natural", () => {
    deal("5S", "6H", "KD");
    expect(hand.isNatural()).toBe(false);
  });

  it("is soft when an ace counts as 11", () => {
    deal("AS", "6H");
    expect(hand.isSoft()).toBe(true);
  });

  it("is hard when the ace is forced low", () => {
    deal("AS", "6H", "KD");
    expect(hand.isSoft()).toBe(false);
  });

  it("is hard without an ace", () => {
    deal("10S", "7H");
    expect(hand.isSoft()).toBe(false);
  });

  it("shows its cards", () => {
    deal("QS", "5H");
    expect(hand.showCards()).toEqual(["Q of Spades", "5 of Hearts"]);
    expect(hand.cardCodes()).toEqual(["QS", "5H"]);
  });
});
