import type { Card } from "./card.js";
import { Game } from "./game.js";

export class Hand {
  cards: Card[] = [];

  addCard(card: Card): void {
    this.cards.push(card);
  }

  returnCards(): Card[] {
    const cards = this.cards;
    this.cards = [];
    return cards;
  }

  /** Every distinct total the hand can make, ascending. */
  getValues(): number[] {
    let possibleTotals = [0];
    for (const card of this.cards) {
      const newTotals: number[] = [];
      for (const value of card.getValue()) {
        for (const total of possibleTotals) {
          newTotals.push(total + value);
        }
      }
      possibleTotals = newTotals;
    }
    return [...new Set(possibleTotals)].sort((a, b) => a - b);
  }

  /** The best total at or under 21, or the lowest total when every option busts. */
  getHighValue(): number {
    const values = this.getValues();
    let highestValid = values[0] as number;
    for (const value of values) {
      if (highestValid < value && value <= Game.BLACKJACK_SCORE) {
        highestValid = value;
      }
    }
    return highestValid;
  }

  includesBlackjack(): boolean {
    return this.getValues().includes(Game.BLACKJACK_SCORE);
  }

  isNatural(): boolean {
    return this.cards.length === 2 && this.includesBlackjack();
  }

  isSoft(): boolean {
    const values = this.getValues();
    const highValue = this.getHighValue();
    return highValue <= Game.BLACKJACK_SCORE && highValue !== values[0];
  }

  isBust(): boolean {
    return this.getHighValue() > Game.BLACKJACK_SCORE;
  }

  hiLoCount(): number {
    return this.cards.reduce((sum, card) => sum + card.hiLoValue(), 0);
  }

  showCards(): string[] {
    return this.cards.map((card) => card.toString());
  }

  cardCodes(): string[] {
    return this.cards.map((card) => card.code);
  }

  previewCard(): Card {
    const card = this.cards[0];
    if (card === undefined) {
      throw new Error("Hand has no cards to preview");
    }
    return card;
  }
}
