import { Card } from "./card.js";
import { type Rng, shuffle } from "./random.js";

export class Deck {
  static readonly suits: readonly string[] = ["Spades", "Hearts", "Clubs", "Diamonds"];
  static readonly displays: readonly string[] = [
    "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K",
  ];

  cards: Card[];
  discardedCards: Card[] = [];
  shuffleEpoch = 0;

  constructor(private readonly rng: Rng = Math.random) {
    this.cards = Deck.addCards();
    this.shuffleCards();
  }

  static addCards(): Card[] {
    const cards: Card[] = [];
    for (const suit of Deck.suits) {
      for (const display of Deck.displays) {
        cards.push(new Card(display, suit));
      }
    }
    return cards;
  }

  shuffleCards(): void {
    shuffle(this.rng, this.cards);
  }

  /** Draws from the end of the list. */
  drawCard(): Card {
    if (this.cards.length === 0) {
      this.shuffleEmptyDeck();
    }
    const drawnCard = this.cards.pop();
    if (drawnCard === undefined) {
      throw new Error("Deck has no cards to draw, even after reshuffling");
    }
    this.discardedCards.push(drawnCard);
    return drawnCard;
  }

  combineDeckAndShuffle(incomingDeck: Deck): void {
    this.cards.push(...incomingDeck.cards);
    this.shuffleCards();
  }

  shuffleEmptyDeck(): void {
    this.cards = this.discardedCards;
    this.discardedCards = [];
    this.shuffleEpoch += 1;
    this.shuffleCards();
  }
}
