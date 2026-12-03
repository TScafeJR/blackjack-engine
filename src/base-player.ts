import type { Card } from "./card.js";
import { Hand } from "./hand.js";

export class BasePlayer {
  hand = new Hand();

  receiveCard(newCard: Card): void {
    this.hand.addCard(newCard);
  }

  returnCards(): Card[] {
    return this.hand.returnCards();
  }

  seeHand(): string[] {
    return this.hand.showCards();
  }

  getHandValues(): number[] {
    return this.hand.getValues();
  }

  hasBlackjack(): boolean {
    return this.hand.includesBlackjack();
  }

  hasNatural(): boolean {
    return this.hand.isNatural();
  }

  hasSoftHand(): boolean {
    return this.hand.isSoft();
  }

  hasBustHand(): boolean {
    return this.hand.isBust();
  }

  getHandValue(): number {
    return this.hand.getHighValue();
  }
}
