/**
 * Three tables of heuristic players, 250 rounds, every round recorded to
 * SQLite and written to casino.sqlite. The port of blackjack-rl's main.py.
 *
 *   npm run casino [-- --seed 7 --out casino.sqlite]
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openStore } from "../src/db/index.js";
import { Casino, Dealer, Player, PlayerType, seededRng, Table } from "../src/index.js";

const TABLE_COUNT = 3;
const ROUNDS = 250;

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    out: { type: "string", default: "casino.sqlite" },
  },
});
const seed = values.seed === undefined ? undefined : Number(values.seed);

function buildTable(index: number): Table {
  const rng = seed === undefined ? Math.random : seededRng(seed + index);
  return new Table({ numDecks: 4, minimumBet: 10, rng })
    .addDealer(new Dealer())
    .addPlayer(new Player({ startingMoney: 5000 }))
    .addPlayer(new Player({ startingMoney: 5000, playerType: PlayerType.AGGRESSIVE }))
    .addPlayer(new Player({ startingMoney: 5000, playerType: PlayerType.RANDOM }))
    .addPlayer(new Player({ startingMoney: 5000, playerType: PlayerType.APPREHENSIVE }));
}

const store = await openStore();
const casino = new Casino();
for (let i = 0; i < TABLE_COUNT; i++) {
  const table = buildTable(i);
  store.attach(table);
  casino.addTable(table);
}
casino.giveTableMoney(100_000);

store.transaction(() => {
  for (let round = 0; round < ROUNDS && casino.canPlayHand(); round++) {
    casino.playRound();
  }
});

casino.getTables().forEach((table, i) => {
  console.log(`--- table ${i} ---`);
  table.viewStats();
});

console.log("\n--- by player type, from the database ---");
console.table(store.summary());

writeFileSync(values.out, store.export());
console.log(`\nwrote ${values.out}`);
store.close();
