import { beforeEach, describe, expect, it } from "vitest";
import { Deck, seededRng } from "../src/index.js";

const names = (deck: Deck) => deck.cards.map((card) => card.toString());

describe("Deck", () => {
  let deck: Deck;

  beforeEach(() => {
    deck = new Deck(seededRng(13));
  });

  it("starts with 52 distinct cards and no discards", () => {
    expect(deck.cards).toHaveLength(52);
    expect(deck.discardedCards).toHaveLength(0);
    expect(new Set(names(deck)).size).toBe(52);
  });

  it("shuffles on creation", () => {
    const unshuffled = Deck.addCards().map((card) => card.toString());
    expect(names(deck)).not.toEqual(unshuffled);
  });

  it("is deterministic under a seed", () => {
    expect(names(new Deck(seededRng(13)))).toEqual(names(deck));
  });

  it("draws from the top", () => {
    const top = deck.cards[deck.cards.length - 1];
    const drawn = deck.drawCard();
    expect(drawn).toBe(top);
    expect(deck.cards).toHaveLength(51);
    expect(deck.discardedCards).toHaveLength(1);
  });

  it("reshuffles the discards when drawing from an empty deck", () => {
    for (let i = 0; i < 52; i++) deck.drawCard();
    expect(deck.cards).toHaveLength(0);

    const drawn = deck.drawCard();

    expect(drawn).toBeDefined();
    expect(deck.cards).toHaveLength(51);
    expect(deck.discardedCards).toHaveLength(1);
  });

  it("combines decks", () => {
    deck.combineDeckAndShuffle(new Deck(seededRng(14)));
    expect(deck.cards).toHaveLength(104);
  });

  it("counts reshuffles in its epoch", () => {
    expect(deck.shuffleEpoch).toBe(0);
    for (let i = 0; i < 53; i++) deck.drawCard();
    expect(deck.shuffleEpoch).toBe(1);
  });
});
