import { BasePlayer } from "./base-player.js";
import type { Card } from "./card.js";
import type { Deck } from "./deck.js";
import { DealerRule, Game } from "./game.js";

export interface DealerOptions {
  dealerRule?: DealerRule;
}

export class Dealer extends BasePlayer {
  dealerRule: DealerRule;

  constructor(options: DealerOptions = {}) {
    super();
    this.dealerRule = options.dealerRule ?? DealerRule.SOFT_ANY;
  }

  static dealPlayerInitialCards(player: BasePlayer, tableDeck: Deck): void {
    const startedWithOne = tableDeck.cards.length === 1;
    const startedWithTwo = tableDeck.cards.length === 2;

    if (tableDeck.cards.length === 0) {
      tableDeck.shuffleEmptyDeck();
    }

    if (startedWithOne) {
      player.receiveCard(tableDeck.drawCard());
      tableDeck.shuffleEmptyDeck();
      player.receiveCard(tableDeck.drawCard());
      return;
    }

    const card1 = tableDeck.drawCard();
    const card2 = tableDeck.drawCard();
    player.receiveCard(card1);
    player.receiveCard(card2);

    if (startedWithTwo) {
      tableDeck.shuffleEmptyDeck();
    }
  }

  dealSelfCards(tableDeck: Deck): void {
    Dealer.dealPlayerInitialCards(this, tableDeck);
  }

  previewCard(): Card {
    return this.hand.previewCard();
  }

  static dealPlayerCard(player: BasePlayer, deck: Deck): void {
    player.receiveCard(deck.drawCard());
    if (deck.cards.length === 0) {
      deck.shuffleEmptyDeck();
    }
  }

  dealSelfCard(deck: Deck): void {
    Dealer.dealPlayerCard(this, deck);
  }

  canHitAnySoft(): boolean {
    return this.getHandValues().some((value) => value <= Game.DEALER_HIT_CEIL);
  }

  canHit(): boolean {
    if (this.dealerRule === DealerRule.SOFT_ANY) {
      return this.canHitAnySoft();
    }

    const total = this.getHandValue();
    if (total <= Game.DEALER_HIT_CEIL) {
      return true;
    }

    return (
      this.dealerRule === DealerRule.HIT_SOFT_17 &&
      total === Game.DEALER_SOFT_STAND &&
      this.hasSoftHand()
    );
  }
}
