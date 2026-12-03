export const Game = {
  BLACKJACK_SCORE: 21,
  DEALER_HIT_CEIL: 16,
  DEALER_SOFT_STAND: 17,
} as const;

export const DealerRule = {
  /** Hit any hand that can still total 16 or less, soft 17 through soft 20 included. */
  SOFT_ANY: "soft_any",
  /** Conventional H17: stand on 17 except soft 17. */
  HIT_SOFT_17: "h17",
  /** Conventional S17: stand on every 17. */
  STAND_SOFT_17: "s17",
} as const;
export type DealerRule = (typeof DealerRule)[keyof typeof DealerRule];

export const HandResult = {
  UNSPECIFIED: "unspecified",
  PUSH: "push",
  BUST: "player_bust",
  DEALER_WIN: "dealer_win",
  PLAYER_WIN: "player_win",
  PLAYER_BLACKJACK: "player_blackjack",
  DEALER_BUST: "dealer_bust",
} as const;
export type HandResult = (typeof HandResult)[keyof typeof HandResult];

export const TurnStage = {
  UNSPECIFIED: "unspecified",
  SUBMITTING_BET: "submitting_bet",
  PLAYING: "playing",
  WAITING_RESULT: "waiting_result",
} as const;
export type TurnStage = (typeof TurnStage)[keyof typeof TurnStage];

export const PlayerDecision = {
  UNDEFINED: "undefined",
  HIT: "hit",
  STAY: "stay",
  DOUBLE_DOWN: "double_down",
  SUBMIT_BET: "submit_bet",
} as const;
export type PlayerDecision = (typeof PlayerDecision)[keyof typeof PlayerDecision];

export const PlayerType = {
  NOOB: "noob",
  APPREHENSIVE: "apprehensive",
  AGGRESSIVE: "aggressive",
  RANDOM: "random",
  BASIC: "basic",
  COUNTING: "counting",
} as const;
export type PlayerType = (typeof PlayerType)[keyof typeof PlayerType];

/** What a player can see when it is their turn to act. */
export interface Observation {
  playerTotal: number;
  isSoft: boolean;
  dealerUpcardValue: number;
  canDouble: boolean;
  money: number;
  trueCount: number;
}

export function makeObservation(fields: Partial<Observation> = {}): Observation {
  return {
    playerTotal: 0,
    isSoft: false,
    dealerUpcardValue: 0,
    canDouble: false,
    money: 0,
    trueCount: 0,
    ...fields,
  };
}

export interface PendingTurn {
  playerId: string;
  observation: Observation;
  legalActions: PlayerDecision[];
}

export interface HandOutcome {
  result: HandResult;
  /** Net change in the player's money over the hand. */
  reward: number;
  /** Final stake, including any double down. */
  bet: number;
  moneyAfter: number;
}

export interface DecisionInfo {
  minBet: number;
  maxBet: number;
  stage: TurnStage;
  observation: Observation | null;
  legalActions: PlayerDecision[];
}

export function makeDecisionInfo(fields: Partial<DecisionInfo> = {}): DecisionInfo {
  return {
    minBet: 10,
    maxBet: 10,
    stage: TurnStage.PLAYING,
    observation: null,
    legalActions: [],
    ...fields,
  };
}

/** One decision as the table applied it. */
export interface ActionRecord {
  playerId: string;
  /** The player's view at the moment they chose. */
  observation: Observation;
  requested: PlayerDecision;
  /** What the table actually did; differs when the request was not legal. */
  applied: PlayerDecision;
}

export interface SeatRecord {
  playerId: string;
  playerType: PlayerType;
  seat: number;
  cards: string[];
  total: number;
  isSoft: boolean;
  result: HandResult;
  bet: number;
  reward: number;
  moneyAfter: number;
}

/**
 * Everything that happened in one settled round at a table, captured before
 * the cards are collected. This is what the SQLite store persists.
 */
export interface HandRecord {
  tableId: string;
  /** 1-based count of rounds settled at this table. */
  round: number;
  numDecks: number;
  minimumBet: number;
  maximumBet: number;
  dealerRule: DealerRule;
  shuffleEpoch: number;
  /** True count when bets were taken. */
  trueCount: number;
  dealer: {
    cards: string[];
    total: number;
    natural: boolean;
    bust: boolean;
  };
  seats: SeatRecord[];
  actions: ActionRecord[];
}
