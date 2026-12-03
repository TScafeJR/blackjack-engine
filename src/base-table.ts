import { Dealer } from "./dealer.js";
import { Deck } from "./deck.js";
import {
  type ActionRecord,
  type HandOutcome,
  type HandRecord,
  HandResult,
  type Observation,
  PlayerDecision,
} from "./game.js";
import type { Player } from "./player.js";
import { type Rng, choice, randomId } from "./random.js";

export interface TableOptions {
  minimumBet?: number;
  maximumBet?: number;
  numDecks?: number;
  /** Drives every shuffle and every random player seated without their own. */
  rng?: Rng;
  tableId?: string;
}

export type HandListener = (record: HandRecord) => void;

export class BaseTable {
  readonly tableId: string;
  readonly rng: Rng;
  minimumBet: number;
  maximumBet: number;
  tablePot = 0;
  /** Player-hands settled, one per seat per round. */
  handsPlayed = 0;
  /** Rounds settled. */
  roundsPlayed = 0;
  cards: Deck;
  dealer: Dealer | null = null;
  players: Player[] = [];
  handResults: Record<string, number> = {};
  cardTracker: Record<string, number> = {};
  activeBets: Record<string, number> = {};
  numDecks: number;
  runningCount = 0;
  countEpoch: number;

  private handTrueCount = 0;
  private actionLog: ActionRecord[] = [];
  private readonly listeners = new Set<HandListener>();

  constructor(options: TableOptions = {}) {
    this.tableId = options.tableId ?? randomId();
    this.rng = options.rng ?? Math.random;
    this.minimumBet = options.minimumBet ?? 10;
    this.maximumBet = options.maximumBet ?? 100;
    this.numDecks = options.numDecks ?? 1;
    this.cards = new Deck(this.rng);
    this.handleInit(this.numDecks);
    this.countEpoch = this.cards.shuffleEpoch;
  }

  handleInit(numDecks: number): void {
    this.addDecks(numDecks);
    this.configResultsMap();
  }

  addDecks(numDecks: number): void {
    for (let i = 0; i < numDecks - 1; i++) {
      this.cards.combineDeckAndShuffle(new Deck(this.rng));
    }
    this.cards.shuffleCards();
  }

  addDealer(newDealer: Dealer): this {
    this.dealer = newDealer;
    return this;
  }

  addPlayer(newPlayer: Player): this {
    newPlayer.baseBet = this.minimumBet;
    newPlayer.rng ??= this.rng;
    this.players.push(newPlayer);
    return this;
  }

  getPlayers(): Player[] {
    return this.players;
  }

  getDealer(): Dealer {
    if (this.dealer === null) {
      throw new Error("Dealer is not defined");
    }
    return this.dealer;
  }

  receiveMoney(amountDeposit: number): this {
    this.tablePot += amountDeposit;
    return this;
  }

  disperseWinnings(winner: Player, amount: number): void {
    this.tablePot -= amount;
    winner.receiveWinnings(amount);
  }

  collectCards(): void {
    this.getDealer().returnCards();
    for (const player of this.players) {
      player.returnCards();
    }
  }

  trackHand(handResult: HandResult): void {
    this.handsPlayed += 1;
    this.handResults[handResult] = (this.handResults[handResult] ?? 0) + 1;
  }

  trackCards(shownCards: string[]): void {
    for (const cardName of shownCards) {
      this.cardTracker[cardName] = (this.cardTracker[cardName] ?? 0) + 1;
    }
  }

  configResultsMap(): void {
    for (const result of Object.values(HandResult)) {
      this.handResults[result] = 0;
    }
  }

  getMoney(): number {
    return this.tablePot;
  }

  getStats(): { handsPlayed: number; handResults: Record<string, number> } {
    return { handsPlayed: this.handsPlayed, handResults: this.handResults };
  }

  statsText(): string {
    const lines = [
      `hands played: ${this.handsPlayed}`,
      `hand results: ${JSON.stringify(this.handResults, null, 4)}`,
      `card distribution results: ${JSON.stringify(this.cardTracker, null, 4)}`,
      ...this.players.map((player, i) => `player ${i} money ${player.getMoney()}`),
      `house money ${this.tablePot}`,
    ];
    return lines.join("\n");
  }

  viewStats(): void {
    console.log(this.statsText());
  }

  getActivePlayers(): Player[] {
    return this.players.filter((p) => p.getMoney() >= this.minimumBet);
  }

  updateCountFromSettlement(activePlayers: Player[]): void {
    if (this.cards.shuffleEpoch !== this.countEpoch) {
      this.countEpoch = this.cards.shuffleEpoch;
      this.runningCount = 0;
      return;
    }
    for (const player of activePlayers) {
      this.runningCount += player.hand.hiLoCount();
    }
    this.runningCount += this.getDealer().hand.hiLoCount();
  }

  /** The running count as a player sees it: settled hands, every player card, and the dealer upcard. */
  visibleRunningCount(): number {
    let count = this.runningCount;
    for (const player of this.players) {
      count += player.hand.hiLoCount();
    }
    if (this.dealer !== null && this.dealer.hand.cards.length > 0) {
      count += this.dealer.previewCard().hiLoValue();
    }
    return count;
  }

  decksRemaining(): number {
    return Math.max(this.cards.cards.length, 13) / 52.0;
  }

  trueCount(): number {
    if (this.cards.shuffleEpoch !== this.countEpoch) {
      return 0.0;
    }
    return this.visibleRunningCount() / this.decksRemaining();
  }

  takeBet(player: Player): number {
    const betAmount = player.submitBet();
    this.activeBets[player.playerId] = betAmount;
    this.receiveMoney(betAmount);
    return betAmount;
  }

  dealInitialCards(activePlayers: Player[]): void {
    const dealer = this.getDealer();
    for (const player of activePlayers) {
      Dealer.dealPlayerInitialCards(player, this.cards);
    }
    dealer.dealSelfCards(this.cards);
  }

  startHand(): Player[] {
    this.collectCards();
    this.activeBets = {};
    this.actionLog = [];
    const activePlayers = this.getActivePlayers();
    const currentTrueCount = this.trueCount();
    this.handTrueCount = currentTrueCount;
    for (const player of activePlayers) {
      player.trueCount = currentTrueCount;
      this.takeBet(player);
      player.setPlaying(true);
    }
    this.dealInitialCards(activePlayers);
    for (const player of activePlayers) {
      if (player.hasNatural()) {
        player.setPlaying(false);
      }
    }
    return activePlayers;
  }

  canDouble(player: Player): boolean {
    const currentBet = this.activeBets[player.playerId] ?? 0;
    return player.hand.cards.length === 2 && currentBet > 0 && currentBet <= player.getMoney();
  }

  buildObservation(player: Player): Observation {
    const upcard = this.getDealer().previewCard();
    return {
      playerTotal: player.getHandValue(),
      isSoft: player.hasSoftHand(),
      dealerUpcardValue: Math.max(...upcard.getValue()),
      canDouble: this.canDouble(player),
      money: player.getMoney(),
      trueCount: this.trueCount(),
    };
  }

  getLegalActions(player: Player): PlayerDecision[] {
    const legalActions: PlayerDecision[] = [PlayerDecision.HIT, PlayerDecision.STAY];
    if (this.canDouble(player)) {
      legalActions.push(PlayerDecision.DOUBLE_DOWN);
    }
    return legalActions;
  }

  /** Illegal requests become a random legal action. */
  clampDecision(player: Player, decision: PlayerDecision): PlayerDecision {
    const legalActions = this.getLegalActions(player);
    if (legalActions.includes(decision)) {
      return decision;
    }
    return choice(this.rng, legalActions);
  }

  applyPlayerDecision(player: Player, decision: PlayerDecision): void {
    const observation = this.buildObservation(player);
    const appliedDecision = this.clampDecision(player, decision);
    this.actionLog.push({
      playerId: player.playerId,
      observation,
      requested: decision,
      applied: appliedDecision,
    });

    if (appliedDecision === PlayerDecision.HIT) {
      Dealer.dealPlayerCard(player, this.cards);
      if (player.hasBustHand()) {
        player.setPlaying(false);
      }
      return;
    }

    if (appliedDecision === PlayerDecision.STAY) {
      player.setPlaying(false);
      return;
    }

    if (appliedDecision === PlayerDecision.DOUBLE_DOWN) {
      const extraAmount = player.addToBet(this.activeBets[player.playerId] ?? 0);
      this.activeBets[player.playerId] = (this.activeBets[player.playerId] ?? 0) + extraAmount;
      this.receiveMoney(extraAmount);
      Dealer.dealPlayerCard(player, this.cards);
      player.setPlaying(false);
    }
  }

  playDealerHand(): void {
    const dealer = this.getDealer();
    while (dealer.canHit()) {
      dealer.dealSelfCard(this.cards);
    }
  }

  resolvePlayerResult(player: Player): HandResult {
    const dealer = this.getDealer();

    if (player.hasBustHand()) return HandResult.BUST;
    if (player.hasNatural()) {
      return dealer.hasNatural() ? HandResult.PUSH : HandResult.PLAYER_BLACKJACK;
    }
    if (dealer.hasNatural()) return HandResult.DEALER_WIN;
    if (dealer.hasBustHand()) return HandResult.DEALER_BUST;

    const playerTotal = player.getHandValue();
    const dealerTotal = dealer.getHandValue();
    if (playerTotal === dealerTotal) return HandResult.PUSH;
    return playerTotal > dealerTotal ? HandResult.PLAYER_WIN : HandResult.DEALER_WIN;
  }

  /** Total returned to the player, stake included. Naturals pay 3:2, rounded down. */
  static payoutForResult(result: HandResult, bet: number): number {
    switch (result) {
      case HandResult.PLAYER_BLACKJACK:
        return bet + Math.floor((bet * 3) / 2);
      case HandResult.PLAYER_WIN:
      case HandResult.DEALER_BUST:
        return bet * 2;
      case HandResult.PUSH:
        return bet;
      default:
        return 0;
    }
  }

  settleBets(activePlayers: Player[]): Record<string, HandOutcome> {
    this.updateCountFromSettlement(activePlayers);
    const dealer = this.getDealer();
    const outcomes: Record<string, HandOutcome> = {};
    const seats: HandRecord["seats"] = [];

    for (const player of activePlayers) {
      const result = this.resolvePlayerResult(player);
      const bet = this.activeBets[player.playerId] ?? 0;
      const payoutAmount = BaseTable.payoutForResult(result, bet);
      if (payoutAmount > 0) {
        this.disperseWinnings(player, payoutAmount);
      }
      this.trackHand(result);
      this.trackCards(player.seeHand());
      const outcome: HandOutcome = {
        result,
        reward: player.getLastHandRes(),
        bet,
        moneyAfter: player.getMoney(),
      };
      outcomes[player.playerId] = outcome;
      seats.push({
        playerId: player.playerId,
        playerType: player.playerType,
        seat: this.players.indexOf(player),
        cards: player.hand.cardCodes(),
        total: player.getHandValue(),
        isSoft: player.hasSoftHand(),
        ...outcome,
      });
    }
    this.trackCards(dealer.seeHand());
    this.roundsPlayed += 1;

    if (this.listeners.size > 0) {
      const record: HandRecord = {
        tableId: this.tableId,
        round: this.roundsPlayed,
        numDecks: this.numDecks,
        minimumBet: this.minimumBet,
        maximumBet: this.maximumBet,
        dealerRule: dealer.dealerRule,
        shuffleEpoch: this.cards.shuffleEpoch,
        trueCount: this.handTrueCount,
        dealer: {
          cards: dealer.hand.cardCodes(),
          total: dealer.getHandValue(),
          natural: dealer.hasNatural(),
          bust: dealer.hasBustHand(),
        },
        seats,
        actions: this.actionLog,
      };
      for (const listener of this.listeners) {
        listener(record);
      }
    }

    this.collectCards();
    return outcomes;
  }

  /** Called with a full record of every round this table settles. Returns an unsubscribe function. */
  onHandSettled(listener: HandListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  anyPlayersCanPlay(): boolean {
    return this.players.some((p) => p.getMoney() >= this.minimumBet);
  }

  canPlayHand(): boolean {
    return this.anyPlayersCanPlay() && this.getMoney() > 0;
  }

  getHandsPlayed(): number {
    return this.handsPlayed;
  }
}
