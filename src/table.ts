import { BaseTable } from "./base-table.js";
import { type HandOutcome, TurnStage } from "./game.js";
import type { Player } from "./player.js";

/** A table that plays whole rounds itself, asking each player's built-in strategy for decisions. */
export class Table extends BaseTable {
  playHand(): Record<string, HandOutcome> {
    if (this.dealer === null || this.players.length === 0) {
      return {};
    }

    const activePlayers = this.startHand();
    for (const player of activePlayers) {
      this.playPlayerTurn(player);
    }
    this.playDealerHand();
    return this.settleBets(activePlayers);
  }

  playPlayerTurn(player: Player): void {
    while (player.playing) {
      const decisionResult = player.makeDecision({
        minBet: this.minimumBet,
        maxBet: this.maximumBet,
        stage: TurnStage.PLAYING,
        observation: this.buildObservation(player),
        legalActions: this.getLegalActions(player),
      });
      this.applyPlayerDecision(player, decisionResult.decision);
    }
  }
}
