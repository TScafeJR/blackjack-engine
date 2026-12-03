import { describe, expect, it } from "vitest";
import {
  makeDecisionInfo,
  makeObservation,
  type Observation,
  Player,
  PlayerDecision,
  PlayerType,
  TrainTable,
} from "../src/index.js";

function obs(
  total: number,
  upcard: number,
  extra: Partial<Pick<Observation, "isSoft" | "canDouble" | "trueCount">> = {},
): Observation {
  return makeObservation({
    playerTotal: total,
    dealerUpcardValue: upcard,
    isSoft: extra.isSoft ?? false,
    canDouble: extra.canDouble ?? true,
    money: 1000,
    trueCount: extra.trueCount ?? 0,
  });
}

const basic = (o: Observation) => Player.decideBasicStrategy(o);
const counting = (o: Observation) => Player.decideCounting(o);
const { HIT, STAY, DOUBLE_DOWN } = PlayerDecision;

describe("basic strategy", () => {
  it("hits hard low totals", () => {
    for (const total of [4, 5, 6, 7, 8]) expect(basic(obs(total, 6))).toBe(HIT);
  });

  it("doubles hard eleven, or hits when it can't double", () => {
    expect(basic(obs(11, 11))).toBe(DOUBLE_DOWN);
    expect(basic(obs(11, 11, { canDouble: false }))).toBe(HIT);
  });

  it("doubles hard ten against nine but not ten", () => {
    expect(basic(obs(10, 9))).toBe(DOUBLE_DOWN);
    expect(basic(obs(10, 10))).toBe(HIT);
  });

  it("stands on hard twelve only against four to six", () => {
    expect(basic(obs(12, 4))).toBe(STAY);
    expect(basic(obs(12, 2))).toBe(HIT);
  });

  it("hits hard sixteen against ten, stands against six", () => {
    expect(basic(obs(16, 10))).toBe(HIT);
    expect(basic(obs(16, 6))).toBe(STAY);
  });

  it("stands on hard seventeen", () => {
    expect(basic(obs(17, 11))).toBe(STAY);
  });

  it("plays soft eighteen", () => {
    expect(basic(obs(18, 3, { isSoft: true }))).toBe(DOUBLE_DOWN);
    expect(basic(obs(18, 3, { isSoft: true, canDouble: false }))).toBe(STAY);
    expect(basic(obs(18, 9, { isSoft: true }))).toBe(HIT);
  });

  it("doubles soft nineteen only against six", () => {
    expect(basic(obs(19, 6, { isSoft: true }))).toBe(DOUBLE_DOWN);
    expect(basic(obs(19, 5, { isSoft: true }))).toBe(STAY);
  });

  it("doubles soft thirteen against five and six", () => {
    expect(basic(obs(13, 5, { isSoft: true }))).toBe(DOUBLE_DOWN);
    expect(basic(obs(13, 4, { isSoft: true }))).toBe(HIT);
  });

  it("is what a BASIC player chooses", () => {
    const info = makeDecisionInfo({ observation: obs(11, 6) });
    expect(Player.decideForType(PlayerType.BASIC, info)).toBe(DOUBLE_DOWN);
  });
});

describe("counting strategy", () => {
  it("matches basic strategy at a neutral count", () => {
    for (const [total, upcard] of [[16, 10], [12, 2], [13, 2], [11, 6]] as const) {
      expect(counting(obs(total, upcard))).toBe(basic(obs(total, upcard)));
    }
  });

  it("stands on sixteen against ten at a positive count", () => {
    expect(counting(obs(16, 10, { trueCount: 1.0 }))).toBe(STAY);
    expect(counting(obs(16, 10, { trueCount: 0.5 }))).toBe(HIT);
  });

  it("stands on fifteen against ten at a high count", () => {
    expect(counting(obs(15, 10, { trueCount: 4.0 }))).toBe(STAY);
    expect(counting(obs(15, 10, { trueCount: 3.0 }))).toBe(HIT);
  });

  it("stands on twelve against three at +2", () => {
    expect(counting(obs(12, 3, { trueCount: 2.0 }))).toBe(STAY);
  });

  it("hits thirteen against two at a negative count", () => {
    expect(counting(obs(13, 2, { trueCount: -1.0 }))).toBe(HIT);
    expect(counting(obs(13, 2, { trueCount: 0.0 }))).toBe(STAY);
  });

  it("doubles ten against ten at a high count, when allowed", () => {
    expect(counting(obs(10, 10, { trueCount: 4.0 }))).toBe(DOUBLE_DOWN);
    expect(counting(obs(10, 10, { trueCount: 4.0, canDouble: false }))).toBe(HIT);
  });

  it("ignores deviations on soft hands", () => {
    expect(counting(obs(18, 9, { isSoft: true, trueCount: 5.0 }))).toBe(
      basic(obs(18, 9, { isSoft: true })),
    );
  });

  it("is what a COUNTING player chooses", () => {
    const info = makeDecisionInfo({ observation: obs(16, 10, { trueCount: 2.0 }) });
    expect(Player.decideForType(PlayerType.COUNTING, info)).toBe(STAY);
  });
});

describe("counting bets", () => {
  const counter = () => new Player({ startingMoney: 1000, playerType: PlayerType.COUNTING });

  it("bets flat at neutral and negative counts", () => {
    const player = counter();
    for (const trueCount of [-3.0, 0.0, 1.9]) {
      player.trueCount = trueCount;
      expect(player.getBetAmount()).toBe(10);
    }
  });

  it("scales the bet with the count, truncating", () => {
    const player = counter();
    player.trueCount = 2.4;
    expect(player.getBetAmount()).toBe(20);
    player.trueCount = 3.0;
    expect(player.getBetAmount()).toBe(30);
  });

  it("caps at five units", () => {
    const player = counter();
    player.trueCount = 9.0;
    expect(player.getBetAmount()).toBe(50);
  });

  it("leaves other types betting flat", () => {
    const player = new Player({ startingMoney: 1000, playerType: PlayerType.BASIC });
    player.trueCount = 5.0;
    expect(player.getBetAmount()).toBe(10);
  });
});

describe("bet units", () => {
  it("scales the wager by externally set units", () => {
    const player = new Player({ startingMoney: 1000, playerType: PlayerType.RANDOM });
    player.betUnits = 4;
    expect(player.getBetUnits()).toBe(4);
    expect(player.getBetAmount()).toBe(40);
  });

  it("scales every unit by the base bet", () => {
    const player = new Player({ startingMoney: 1000, baseBet: 25 });
    player.betUnits = 3;
    expect(player.getBetAmount()).toBe(75);
  });

  it("ignores external units for counting players", () => {
    const player = new Player({ startingMoney: 1000, playerType: PlayerType.COUNTING });
    player.betUnits = 5;
    player.trueCount = 0.0;
    expect(player.getBetAmount()).toBe(10);
  });

  it("takes the base bet from the table minimum", () => {
    const table = new TrainTable({ numDecks: 1, minimumBet: 50, rebuy: false });
    const player = new Player({ startingMoney: 1000 });
    table.addPlayer(player);
    expect(player.baseBet).toBe(50);
    expect(player.getBetAmount()).toBe(50);
  });

  it("caps a bet at the bankroll", () => {
    const player = new Player({ startingMoney: 25 });
    player.betUnits = 5;
    expect(player.submitBet()).toBe(25);
  });
});
