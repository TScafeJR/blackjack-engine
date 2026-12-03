import { BasePlayer } from "./base-player.js";
import {
  type DecisionInfo,
  type Observation,
  PlayerDecision,
  PlayerType,
  TurnStage,
} from "./game.js";
import { type Rng, choice, randomId } from "./random.js";

export const BET_UNIT_CAP = 5;
export const DEFAULT_BASE_BET = 10;

const ALL_DECISIONS = Object.values(PlayerDecision);

export interface DecisionResult {
  player: Player;
  decision: PlayerDecision;
}

export interface PlayerOptions {
  startingMoney?: number;
  playerType?: PlayerType;
  baseBet?: number;
  /** Defaults to the table's generator when the player is seated. */
  rng?: Rng;
  playerId?: string;
}

/** [player total, dealer upcards, true count threshold] */
type Deviation = readonly [number, readonly number[], number];

export class Player extends BasePlayer {
  money: number;
  lastHandRes = 0;
  readonly playerId: string;
  playerType: PlayerType;
  handsPlayed = 0;
  playing = false;
  trueCount = 0;
  baseBet: number;
  betUnits = 1;
  rng: Rng | undefined;

  constructor(options: PlayerOptions = {}) {
    super();
    this.money = options.startingMoney ?? 0;
    this.playerId = options.playerId ?? randomId();
    this.playerType = options.playerType ?? PlayerType.RANDOM;
    this.baseBet = options.baseBet ?? DEFAULT_BASE_BET;
    this.rng = options.rng;
  }

  static shouldDoubleHard(observation: Observation): boolean {
    const total = observation.playerTotal;
    const upcard = observation.dealerUpcardValue;
    if (!observation.canDouble) return false;
    if (total === 11) return true;
    if (total === 10) return upcard <= 9;
    return total === 9 && upcard >= 3 && upcard <= 6;
  }

  static decideBasicHard(observation: Observation): PlayerDecision {
    const total = observation.playerTotal;
    const upcard = observation.dealerUpcardValue;
    if (Player.shouldDoubleHard(observation)) return PlayerDecision.DOUBLE_DOWN;
    if (total >= 17) return PlayerDecision.STAY;
    if (total >= 13) return upcard <= 6 ? PlayerDecision.STAY : PlayerDecision.HIT;
    if (total === 12) {
      return upcard >= 4 && upcard <= 6 ? PlayerDecision.STAY : PlayerDecision.HIT;
    }
    return PlayerDecision.HIT;
  }

  static shouldDoubleSoft(observation: Observation): boolean {
    const total = observation.playerTotal;
    const upcard = observation.dealerUpcardValue;
    if (!observation.canDouble) return false;
    if (total === 19) return upcard === 6;
    if (total === 18) return upcard <= 6;
    if (total === 17) return upcard >= 3 && upcard <= 6;
    if (total === 15 || total === 16) return upcard >= 4 && upcard <= 6;
    return (total === 13 || total === 14) && upcard >= 5 && upcard <= 6;
  }

  static decideBasicSoft(observation: Observation): PlayerDecision {
    const total = observation.playerTotal;
    const upcard = observation.dealerUpcardValue;
    if (Player.shouldDoubleSoft(observation)) return PlayerDecision.DOUBLE_DOWN;
    if (total >= 19) return PlayerDecision.STAY;
    if (total === 18) return upcard <= 8 ? PlayerDecision.STAY : PlayerDecision.HIT;
    return PlayerDecision.HIT;
  }

  /** Textbook H17 basic strategy, without splits or surrender. */
  static decideBasicStrategy(observation: Observation | null): PlayerDecision {
    if (observation === null) return PlayerDecision.HIT;
    if (observation.isSoft) return Player.decideBasicSoft(observation);
    return Player.decideBasicHard(observation);
  }

  static readonly COUNTING_DOUBLE_DEVIATIONS: readonly Deviation[] = [
    [10, [10, 11], 4.0],
    [9, [2], 1.0],
    [9, [7], 3.0],
    [8, [6], 2.0],
  ];

  static readonly COUNTING_STAND_DEVIATIONS: readonly Deviation[] = [
    [16, [10], 1.0],
    [15, [10], 4.0],
    [12, [2], 3.0],
    [12, [3], 2.0],
  ];

  static readonly COUNTING_HIT_DEVIATIONS: readonly Deviation[] = [
    [13, [2], -1.0],
    [12, [4], -0.5],
  ];

  /** Hi-Lo index plays that override basic strategy on hard totals. */
  static countingDeviation(observation: Observation): PlayerDecision | null {
    if (observation.isSoft) return null;
    const total = observation.playerTotal;
    const upcard = observation.dealerUpcardValue;
    const trueCount = observation.trueCount;
    if (observation.canDouble) {
      for (const [ruleTotal, upcards, floor] of Player.COUNTING_DOUBLE_DEVIATIONS) {
        if (total === ruleTotal && upcards.includes(upcard) && trueCount >= floor) {
          return PlayerDecision.DOUBLE_DOWN;
        }
      }
    }
    for (const [ruleTotal, upcards, floor] of Player.COUNTING_STAND_DEVIATIONS) {
      if (total === ruleTotal && upcards.includes(upcard) && trueCount >= floor) {
        return PlayerDecision.STAY;
      }
    }
    for (const [ruleTotal, upcards, ceiling] of Player.COUNTING_HIT_DEVIATIONS) {
      if (total === ruleTotal && upcards.includes(upcard) && trueCount <= ceiling) {
        return PlayerDecision.HIT;
      }
    }
    return null;
  }

  static decideCounting(observation: Observation | null): PlayerDecision {
    if (observation === null) return PlayerDecision.HIT;
    return Player.countingDeviation(observation) ?? Player.decideBasicStrategy(observation);
  }

  static decideForType(
    playerType: PlayerType,
    decisionInfo: DecisionInfo,
    rng: Rng = Math.random,
  ): PlayerDecision {
    switch (playerType) {
      case PlayerType.NOOB:
        return PlayerDecision.HIT;
      case PlayerType.APPREHENSIVE:
        return PlayerDecision.STAY;
      case PlayerType.AGGRESSIVE: {
        const money = decisionInfo.observation?.money ?? 0;
        return money < decisionInfo.minBet * 2 ? PlayerDecision.HIT : PlayerDecision.DOUBLE_DOWN;
      }
      case PlayerType.BASIC:
        return Player.decideBasicStrategy(decisionInfo.observation);
      case PlayerType.COUNTING:
        return Player.decideCounting(decisionInfo.observation);
      default:
        // Any decision at all, illegal ones included; the table clamps it.
        return choice(rng, ALL_DECISIONS);
    }
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
  }

  makeDecision(decisionInfo: DecisionInfo): DecisionResult {
    if (decisionInfo.stage === TurnStage.PLAYING) {
      return {
        player: this,
        decision: Player.decideForType(this.playerType, decisionInfo, this.rng ?? Math.random),
      };
    }
    return { player: this, decision: PlayerDecision.UNDEFINED };
  }

  getMoney(): number {
    return this.money;
  }

  countBetUnits(): number {
    return Math.max(1, Math.min(BET_UNIT_CAP, Math.trunc(this.trueCount)));
  }

  getBetUnits(): number {
    if (this.playerType === PlayerType.COUNTING) {
      return this.countBetUnits();
    }
    return this.betUnits;
  }

  getBetAmount(): number {
    return this.baseBet * this.getBetUnits();
  }

  submitBet(): number {
    const betAmount = Math.min(this.getBetAmount(), this.money);
    this.money -= betAmount;
    this.lastHandRes = -betAmount;
    this.handsPlayed += 1;
    return betAmount;
  }

  addToBet(amount: number): number {
    const extraAmount = Math.min(amount, this.money);
    this.money -= extraAmount;
    this.lastHandRes -= extraAmount;
    return extraAmount;
  }

  receiveWinnings(amount: number): void {
    this.money += amount;
    this.lastHandRes += amount;
  }

  getLastHandRes(): number {
    return this.lastHandRes;
  }

  getHandsPlayed(): number {
    return this.handsPlayed;
  }

  handleHandSkipped(): void {
    this.lastHandRes = 0;
  }

  typeAsStr(): string {
    return this.playerType.toUpperCase();
  }
}
