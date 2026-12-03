"""Record the original Python engine's play as a fixture for test/parity.test.ts.

    python3 scripts/python-parity.py ../blackjack-rl > test/fixtures/python-parity.json

Each scenario fixes the shoe order and seats only players whose strategy uses
no randomness, then plays to the end and writes down every round. Reshuffles
are made the identity (the discard pile comes back in the order it was dealt)
so they behave the same in both languages. random.choice is patched to fail,
which proves nothing in a scenario depended on chance.
"""

import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))

# pylint: disable=wrong-import-position
from project import Card, Dealer, DealerRule, Deck, HandResult, Player, PlayerType, Table

SUITS = {"S": "Spades", "H": "Hearts", "C": "Clubs", "D": "Diamonds"}
DISPLAYS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]

SCENARIOS = [
    {
        "name": "soft_any single deck, every deterministic type",
        "dealer_rule": "soft_any",
        "num_decks": 1,
        "minimum_bet": 10,
        "starting_money": 300,
        "player_types": ["basic", "counting", "aggressive", "noob", "apprehensive"],
        "rounds": 400,
        "seed": 1,
    },
    {
        "name": "h17 six decks, counters and basic",
        "dealer_rule": "h17",
        "num_decks": 6,
        "minimum_bet": 10,
        "starting_money": 1000,
        "player_types": ["counting", "basic", "counting", "aggressive"],
        "rounds": 600,
        "seed": 2,
    },
    {
        "name": "s17 two decks, bigger minimum",
        "dealer_rule": "s17",
        "num_decks": 2,
        "minimum_bet": 25,
        "starting_money": 500,
        "player_types": ["basic", "counting", "noob"],
        "rounds": 600,
        "seed": 3,
    },
]


def forbid_randomness(*_args, **_kwargs):
    raise AssertionError("a parity scenario consumed randomness")


def card_from_code(code: str) -> Card:
    return Card(code[:-1], SUITS[code[-1]])


def build_shoe(num_decks: int, seed: int) -> list:
    codes = [d + s for s in SUITS for d in DISPLAYS] * num_decks
    random.Random(seed).shuffle(codes)
    return codes


def run(scenario: dict) -> dict:
    shoe = build_shoe(scenario["num_decks"], scenario["seed"])
    table = Table(num_decks=scenario["num_decks"], minimum_bet=scenario["minimum_bet"])
    table.add_dealer(Dealer(dealer_rule=DealerRule(scenario["dealer_rule"])))
    players = []
    for player_type in scenario["player_types"]:
        player = Player(
            starting_money=scenario["starting_money"],
            player_type=PlayerType[player_type.upper()],
        )
        players.append(player)
        table.add_player(player)
    table.receive_money(1_000_000)
    table.cards.cards = [card_from_code(code) for code in shoe]
    table.cards.discarded_cards = []

    rounds = []
    for _ in range(scenario["rounds"]):
        if not table.can_play_hand():
            break
        outcomes = table.play_hand()
        seats = []
        for player in players:
            outcome = outcomes.get(player.player_id)
            seats.append(
                None
                if outcome is None
                else [outcome.result.value, outcome.reward, outcome.bet, outcome.money_after]
            )
        rounds.append(
            {
                "seats": seats,
                "running_count": table.running_count,
                "shuffle_epoch": table.cards.shuffle_epoch,
                "table_pot": table.table_pot,
            }
        )

    return {
        **scenario,
        "shoe": shoe,
        "rounds_played": rounds,
        "hand_results": {r.value: table.hand_results[r.name] for r in HandResult},
        "card_tracker": table.card_tracker,
    }


if __name__ == "__main__":
    Deck.shuffle_cards = lambda self: None
    random.choice = forbid_randomness
    json.dump([run(s) for s in SCENARIOS], sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")
