import { describe, expect, it } from "vitest";
import {
  Dealer,
  type DealerRule,
  Player,
  type PlayerType,
  type Rng,
  Table,
} from "../src/index.js";
import fixture from "./fixtures/python-parity.json" with { type: "json" };
import { cardFromCode } from "./helpers/cards.js";

/**
 * Replays shoes recorded from the original Python engine (blackjack-rl's
 * project/ package) and checks every round comes out the same. See
 * scripts/python-parity.py for how the fixture is made.
 */
interface Scenario {
  name: string;
  dealer_rule: string;
  num_decks: number;
  minimum_bet: number;
  starting_money: number;
  player_types: string[];
  shoe: string[];
  rounds_played: Array<{
    seats: Array<[string, number, number, number] | null>;
    running_count: number;
    shuffle_epoch: number;
    table_pot: number;
  }>;
  hand_results: Record<string, number>;
  card_tracker: Record<string, number>;
}

describe("parity with the Python engine", () => {
  for (const scenario of fixture as Scenario[]) {
    it(scenario.name, () => {
      let armed = false;
      const rng: Rng = () => {
        if (armed) throw new Error("a parity scenario consumed randomness");
        return Math.random();
      };

      const table = new Table({
        numDecks: scenario.num_decks,
        minimumBet: scenario.minimum_bet,
        rng,
      }).addDealer(new Dealer({ dealerRule: scenario.dealer_rule as DealerRule }));
      const players = scenario.player_types.map(
        (playerType) =>
          new Player({ startingMoney: scenario.starting_money, playerType: playerType as PlayerType }),
      );
      for (const player of players) table.addPlayer(player);
      table.receiveMoney(1_000_000);
      table.cards.cards = scenario.shoe.map(cardFromCode);
      table.cards.discardedCards = [];
      table.cards.shuffleCards = () => {};
      armed = true;

      expect(scenario.rounds_played.length).toBeGreaterThan(100);
      scenario.rounds_played.forEach((expected, round) => {
        expect(table.canPlayHand(), `round ${round}`).toBe(true);
        const outcomes = table.playHand();
        const seats = players.map((player) => {
          const outcome = outcomes[player.playerId];
          return outcome === undefined
            ? null
            : [outcome.result, outcome.reward, outcome.bet, outcome.moneyAfter];
        });
        expect(
          {
            seats,
            running_count: table.runningCount,
            shuffle_epoch: table.cards.shuffleEpoch,
            table_pot: table.tablePot,
          },
          `round ${round}`,
        ).toEqual(expected);
      });

      expect(table.handResults).toEqual(scenario.hand_results);
      expect(table.cardTracker).toEqual(scenario.card_tracker);
    });
  }
});
