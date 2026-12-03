import { BaseTable, type TableOptions } from "./base-table.js";
import type { HandOutcome, PendingTurn, PlayerDecision } from "./game.js";
import type { Player } from "./player.js";

export interface TrainTableOptions extends TableOptions {
  /** Top a player back up to their starting money when they can't cover the minimum. */
  rebuy?: boolean;
}

/**
 * A table driven from outside, one decision at a time: begin a hand, read the
 * pending turn, apply a decision, and settle once every seat is done. This is
 * the shape an agent or a UI needs.
 */
export class TrainTable extends BaseTable {
  rebuy: boolean;
  startingMoney: Record<string, number> = {};
  rebuys: Record<string, number> = {};
  turnOrder: Player[] = [];
  turnIndex = 0;
  handInProgress = false;

  constructor(options: TrainTableOptions = {}) {
    super(options);
    this.rebuy = options.rebuy ?? true;
  }

  override addPlayer(newPlayer: Player): this {
    this.startingMoney[newPlayer.playerId] = newPlayer.getMoney();
    this.rebuys[newPlayer.playerId] = 0;
    return super.addPlayer(newPlayer);
  }

  handleRebuys(): void {
    if (!this.rebuy) return;
    for (const player of this.players) {
      if (player.getMoney() < this.minimumBet) {
        player.money = this.startingMoney[player.playerId] ?? 0;
        this.rebuys[player.playerId] = (this.rebuys[player.playerId] ?? 0) + 1;
      }
    }
  }

  beginHand(): this {
    this.handleRebuys();
    this.turnOrder = this.startHand();
    this.turnIndex = 0;
    this.handInProgress = true;
    this.advanceTurn();
    return this;
  }

  advanceTurn(): void {
    while (this.turnIndex < this.turnOrder.length) {
      if (this.turnOrder[this.turnIndex]?.playing) return;
      this.turnIndex += 1;
    }
  }

  getPendingTurn(): PendingTurn | null {
    if (!this.handInProgress || this.turnIndex >= this.turnOrder.length) {
      return null;
    }
    const player = this.turnOrder[this.turnIndex] as Player;
    return {
      playerId: player.playerId,
      observation: this.buildObservation(player),
      legalActions: this.getLegalActions(player),
    };
  }

  applyDecision(playerId: string, decision: PlayerDecision): this {
    const pendingTurn = this.getPendingTurn();
    if (pendingTurn === null || pendingTurn.playerId !== playerId) {
      throw new Error("No pending turn for player");
    }
    this.applyPlayerDecision(this.turnOrder[this.turnIndex] as Player, decision);
    this.advanceTurn();
    return this;
  }

  isHandComplete(): boolean {
    return this.handInProgress && this.turnIndex >= this.turnOrder.length;
  }

  settleHand(): Record<string, HandOutcome> {
    if (!this.isHandComplete()) {
      throw new Error("Hand is not complete");
    }
    this.playDealerHand();
    const outcomes = this.settleBets(this.turnOrder);
    this.handInProgress = false;
    return outcomes;
  }

  getRebuys(playerId: string): number {
    return this.rebuys[playerId] ?? 0;
  }
}
