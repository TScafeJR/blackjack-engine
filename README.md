## blackjack-engine

A blackjack engine and a SQLite hand history, written in TypeScript so the same code runs in a browser tab and in Node. It's the game engine from [blackjack-rl](https://github.com/TScafeJR/blackjack-rl) (the `project/` package) ported on its own, without the neural network or training stack, with a database added that records every round a table plays: the cards, the bets, the results, and each decision alongside what the player could see when they made it.

The database is [sql.js](https://github.com/sql-js/sql.js), which is SQLite compiled to WebAssembly. That's what lets the storage layer behave identically in both places, and the file it produces is a standard `.sqlite` database you can open with the `sqlite3` CLI or any other SQLite tool. The engine itself has no dependencies.

### what's here

- `src/` · the engine: cards, decks, hands, a dealer with three house rules, players with six built-in strategies (including textbook basic strategy and a Hi-Lo counter with index plays), a self-playing `Table`, a step-by-step `TrainTable` for driving play from outside, and a `Casino` that runs many tables
- `src/db/` · the SQLite store, imported separately as `blackjack-engine/db` so the engine never pulls in the WebAssembly binary unless you ask for it
- `test/` · the Python test suite ported case for case, store tests, and a parity test against the original engine
- `demo/` · a single page that runs simulations, shows results from the database, lets you query it, and keeps it in IndexedDB between visits
- `examples/casino.ts` · the port of blackjack-rl's `main.py`, which writes its run to a `.sqlite` file

### how it fits together

A table never knows the database exists. When it settles a round it builds a `HandRecord` before collecting the cards and hands it to anyone who subscribed through `table.onHandSettled()`. The store's `attach(table)` is one such subscriber, so you can record a table, stop recording it, or point several tables at one database without touching game code.

```ts
import { Dealer, DealerRule, Player, PlayerType, Table, seededRng } from "blackjack-engine";
import { openStore } from "blackjack-engine/db";

const store = await openStore();
const table = new Table({ numDecks: 6, minimumBet: 10, rng: seededRng(7) })
  .addDealer(new Dealer({ dealerRule: DealerRule.HIT_SOFT_17 }))
  .addPlayer(new Player({ startingMoney: 1000, playerType: PlayerType.BASIC }))
  .addPlayer(new Player({ startingMoney: 1000, playerType: PlayerType.COUNTING }));
table.receiveMoney(100_000);
store.attach(table);

store.transaction(() => {
  for (let i = 0; i < 10_000 && table.canPlayHand(); i++) table.playHand();
});

console.table(store.summary());
const bytes = store.export(); // a complete .sqlite file
```

In a browser the only extra step is telling sql.js where its `.wasm` file lives. With Vite that's one import:

```ts
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
const store = await openStore({ locateFile: () => wasmUrl });
```

To reopen a saved database, pass its bytes back in with `openStore({ data: bytes })`. sql.js keeps the database in memory, so persistence is up to you; the demo stores the exported bytes in IndexedDB after each run.

For agents or a UI that needs to make the decisions itself, `TrainTable` splits a round into steps: `beginHand()`, then `getPendingTurn()` for whoever is up (their observation and legal actions), `applyDecision(playerId, decision)`, and `settleHand()` once every seat is done.

### the database

| table | one row per |
| --- | --- |
| `tables` | table, with its deck count and bet limits |
| `players` | seated player, with their strategy type and seat |
| `hands` | settled round: dealer rule, shuffle epoch, true count when bets went in, and the dealer's cards and total |
| `hand_players` | seat in a round: cards, final total, result, final bet, net reward, and bankroll afterwards |
| `decisions` | action taken, with the observation the player saw and both the decision requested and the one the table applied |

The requested and applied columns differ when a player asks for something illegal, such as doubling on three cards, and the table substitutes a random legal action instead, which is how the original engine handled it. A `player_type_summary` view rolls everything up into win rate and return per unit bet for each strategy. Card lists are JSON arrays of short codes like `"AS"` and `"10H"`, and the schema version lives in `PRAGMA user_version` so a newer file is refused rather than misread.

### house rules

These carry over unchanged from blackjack-rl, so results from the two engines are comparable. There are no splits, surrender, or insurance, and the dealer doesn't peek for a natural, so players act first and a double against a dealer blackjack loses both stakes. Naturals pay 3:2, rounded down on odd bets. The shoe reshuffles only when it runs out, and the running count resets when it does. The default dealer rule, `soft_any`, has the dealer hit every soft hand up to soft 20, which is unusual and favours the player; `h17` and `s17` are the conventional rules.

### how the port was checked

All of blackjack-rl's engine tests were ported case for case, and the whole suite runs twice: once in Node and once in headless Chromium through Vitest's browser mode, SQLite included, so anything that only works under Node shows up as a failing test.

The stronger check is `test/parity.test.ts`. `scripts/python-parity.py` runs the original Python engine through three fixed shoes, one per dealer rule, and records every round: each seat's result, reward, bet and bankroll, plus the running count, shuffle epoch and table bankroll. That comes to 1,143 rounds with 104 reshuffles. The test replays the same shoes through the TypeScript engine and requires every round to match. The scenarios seat only players whose strategies are deterministic, and both sides fail loudly if anything draws on randomness, so a match means the logic agrees rather than the dice. Planting a one-character bug, rounding 3:2 payouts up instead of down, makes it fail on the scenario with a $25 minimum, the only one where blackjack payouts come out odd.

Two behaviours were changed on purpose. Shuffles take an injectable random source, so one `seededRng(seed)` makes a table, its shuffles and its random players reproducible without touching global state. Player and table ids come from the platform's crypto source instead, so two runs on the same seed play identically but can still share one database. Beyond that the API was renamed to TypeScript conventions (`get_hand_value` became `getHandValue`), the enums became string unions whose values are what the database stores, and `view_stats` returns its text as `statsText()` so a page can show it.

### how to run

```shell
npm install

npm test               # the suite in Node
npm run test:browser   # the same suite in headless Chromium (first run: npx playwright install --only-shell chromium)
npm run typecheck
npm run build          # compiles src/ to dist/

npm run demo           # the browser demo at http://localhost:5173
npm run demo:build     # the demo as a static site in dist-demo/
npm run casino -- --seed 7 --out casino.sqlite
```

The project compiles with TypeScript 7, the Go-native compiler. To regenerate the parity fixture from a blackjack-rl checkout:

```shell
python3 scripts/python-parity.py ../blackjack-rl > test/fixtures/python-parity.json
```

### license

MIT. See [LICENSE](LICENSE).
