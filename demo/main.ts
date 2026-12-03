import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { type BlackjackStore, openStore, type Row } from "../src/db/index.js";
import {
  Dealer,
  type DealerRule,
  Player,
  PlayerType,
  seededRng,
  Table,
} from "../src/index.js";
import { forget, loadSaved, save } from "./persist.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>("setup");
const runButton = $<HTMLButtonElement>("run");
const statusEl = $("status");
const resultsEl = $("results");
const resultsMeta = $("results-meta");
const downloadButton = $<HTMLButtonElement>("download");
const sqlInput = $<HTMLTextAreaElement>("sql");
const runQueryButton = $<HTMLButtonElement>("run-query");
const queryError = $("query-error");
const queryResults = $("query-results");
const forgetButton = $<HTMLButtonElement>("forget");

const PLAYER_LABELS: Record<PlayerType, string> = {
  basic: "Basic strategy",
  counting: "Hi-Lo counter",
  aggressive: "Always doubles",
  random: "Random",
  noob: "Always hits",
  apprehensive: "Always stands",
};
const DEALER_LABELS: Record<string, string> = {
  h17: "hits soft 17",
  s17: "stands on all 17s",
  soft_any: "hits every soft hand",
};
const DEFAULT_MIX: Record<PlayerType, number> = {
  basic: 1,
  counting: 1,
  aggressive: 1,
  random: 1,
  noob: 0,
  apprehensive: 0,
};

const EXAMPLES: Array<{ label: string; sql: string }> = [
  {
    label: "Results by player",
    sql: "SELECT * FROM player_type_summary ORDER BY return_per_unit DESC;",
  },
  {
    label: "Basic strategy by dealer upcard",
    sql: `SELECT d.dealer_upcard, COUNT(DISTINCT d.hand_id) AS hands,
       ROUND(AVG(hp.reward * 1.0 / hp.bet), 3) AS return_per_unit
FROM decisions d
JOIN hand_players hp ON hp.hand_id = d.hand_id AND hp.player_id = d.player_id
JOIN players p ON p.id = d.player_id
WHERE p.player_type = 'basic' AND d.step = (
  SELECT MIN(step) FROM decisions WHERE hand_id = d.hand_id AND player_id = d.player_id)
GROUP BY d.dealer_upcard ORDER BY d.dealer_upcard;`,
  },
  {
    label: "Counter's bet by true count",
    sql: `SELECT CAST(h.true_count AS INTEGER) AS true_count, COUNT(*) AS hands,
       ROUND(AVG(hp.bet), 1) AS avg_final_bet, SUM(hp.reward) AS net
FROM hand_players hp
JOIN hands h ON h.id = hp.hand_id
JOIN players p ON p.id = hp.player_id
WHERE p.player_type = 'counting'
GROUP BY 1 ORDER BY 1;`,
  },
  {
    label: "Illegal requests the table overrode",
    sql: `SELECT p.player_type, d.requested, d.applied, COUNT(*) AS times
FROM decisions d JOIN players p ON p.id = d.player_id
WHERE d.requested <> d.applied
GROUP BY 1, 2, 3 ORDER BY times DESC;`,
  },
  {
    label: "Last 20 rounds",
    sql: `SELECT h.table_id, h.round, h.dealer_cards, hp.cards, hp.result, hp.reward
FROM hands h JOIN hand_players hp ON hp.hand_id = h.id
ORDER BY h.id DESC LIMIT 20;`,
  },
];

let store: BlackjackStore | null = null;

// ---- setup form -----------------------------------------------------------

const mixEl = $("mix");
// Strategy players first: they are the ones worth comparing.
const MIX_ORDER = Object.keys(DEFAULT_MIX) as PlayerType[];
for (const type of MIX_ORDER) {
  const label = document.createElement("label");
  label.textContent = PLAYER_LABELS[type];
  const input = document.createElement("input");
  Object.assign(input, { type: "number", min: "0", max: "7", name: `mix-${type}` });
  input.value = String(DEFAULT_MIX[type]);
  label.append(input);
  mixEl.append(label);
}

function readSetup() {
  const data = new FormData(form);
  const num = (name: string) => Math.trunc(Number(data.get(name)));
  const seedText = String(data.get("seed") ?? "").trim().replace(/[,_\s]/g, "");
  const seed = seedText === "" ? null : Number(seedText);
  const mix = MIX_ORDER.flatMap((type) =>
    Array.from({ length: Math.max(0, num(`mix-${type}`)) }, () => type),
  );
  return {
    tables: num("tables"),
    rounds: num("rounds"),
    decks: num("decks"),
    seed: seed !== null && Number.isFinite(seed) ? seed : null,
    seedInvalid: seed !== null && !Number.isFinite(seed),
    dealerRule: String(data.get("dealerRule")) as DealerRule,
    mix,
  };
}

// ---- simulation -----------------------------------------------------------

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

async function runSimulation(event: SubmitEvent) {
  event.preventDefault();
  const setup = readSetup();
  if (setup.seedInvalid) {
    statusEl.textContent = "Seed must be a whole number, or empty for a random run.";
    return;
  }
  if (setup.mix.length === 0) {
    statusEl.textContent = "Seat at least one player.";
    return;
  }

  runButton.disabled = true;
  statusEl.textContent = "Starting…";
  await nextFrame();

  // Each run starts a fresh database so the results describe one configuration.
  const fresh = await openStore({ locateFile: () => wasmUrl });
  const tables = Array.from({ length: setup.tables }, (_, i) => {
    const rng = setup.seed === null ? Math.random : seededRng(setup.seed + i);
    const table = new Table({ numDecks: setup.decks, minimumBet: 10, rng }).addDealer(
      new Dealer({ dealerRule: setup.dealerRule }),
    );
    for (const playerType of setup.mix) {
      table.addPlayer(new Player({ startingMoney: 1_000_000, playerType }));
    }
    table.receiveMoney(1_000_000_000);
    fresh.attach(table);
    return table;
  });

  const started = performance.now();
  const chunk = 100;
  for (let done = 0; done < setup.rounds; done += chunk) {
    fresh.transaction(() => {
      for (let r = done; r < Math.min(done + chunk, setup.rounds); r++) {
        for (const table of tables) table.playHand();
      }
    });
    statusEl.textContent = `Round ${Math.min(done + chunk, setup.rounds).toLocaleString()} of ${setup.rounds.toLocaleString()}`;
    await nextFrame();
  }
  const seconds = (performance.now() - started) / 1000;

  store?.close();
  store = fresh;
  const bytes = store.export();
  await save(bytes);
  statusEl.textContent = `Done in ${seconds.toFixed(1)}s. Saved in this browser.`;
  runButton.disabled = false;
  showResults();
}

// ---- results --------------------------------------------------------------

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const signed = (n: number, digits = 3) =>
  `${n >= 0 ? "+" : "−"}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

function renderTable(rows: Row[], columns: Array<{ key: string; label: string; format?: (v: never) => string; numeric?: boolean }>) {
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const column of columns) {
    const th = document.createElement("th");
    th.textContent = column.label;
    if (column.numeric) th.className = "num";
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const column of columns) {
      const td = tr.insertCell();
      const value = row[column.key] ?? null;
      td.textContent = value === null ? "—" : column.format ? column.format(value as never) : String(value);
      if (column.numeric) td.className = "num";
    }
  }
  return table;
}

function showResults() {
  if (store === null) {
    resultsMeta.textContent = "";
    resultsEl.innerHTML =
      '<p class="empty">No hands yet. Run a simulation and each player type\'s win rate and return per unit bet will appear here, read straight from SQLite.</p>';
    downloadButton.disabled = true;
    runQueryButton.disabled = true;
    forgetButton.disabled = true;
    return;
  }

  const [counts] = store.query(
    "SELECT COUNT(DISTINCT table_id) AS tables, COUNT(*) AS rounds FROM hands",
  );
  const [decisions] = store.query("SELECT COUNT(*) AS n FROM decisions");
  const [rule] = store.query("SELECT dealer_rule FROM hands LIMIT 1");
  resultsMeta.textContent = `${Number(counts?.rounds ?? 0).toLocaleString()} rounds across ${counts?.tables ?? 0} tables, ${Number(decisions?.n ?? 0).toLocaleString()} decisions recorded. Dealer ${DEALER_LABELS[String(rule?.dealer_rule)] ?? rule?.dealer_rule ?? "—"}.`;

  const rows = store.summary().map((s) => ({ ...s, playerType: PLAYER_LABELS[s.playerType] ?? s.playerType }));
  resultsEl.replaceChildren(
    renderTable(rows as unknown as Row[], [
      { key: "playerType", label: "Player" },
      { key: "hands", label: "Hands", numeric: true, format: (v: number) => v.toLocaleString() },
      { key: "winRate", label: "Win rate", numeric: true, format: pct },
      { key: "pushes", label: "Pushes", numeric: true, format: (v: number) => v.toLocaleString() },
      { key: "returnPerUnit", label: "Return per unit bet", numeric: true, format: (v: number) => signed(v) },
      { key: "totalReward", label: "Net", numeric: true, format: (v: number) => signed(v, 0) },
    ]),
  );
  downloadButton.disabled = false;
  runQueryButton.disabled = false;
  forgetButton.disabled = false;
}

// ---- query console --------------------------------------------------------

const examplesEl = $("examples");
for (const example of EXAMPLES) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.textContent = example.label;
  button.addEventListener("click", () => {
    sqlInput.value = example.sql;
    runQuery();
  });
  examplesEl.append(button);
}
sqlInput.value = EXAMPLES[0]!.sql;

const MAX_ROWS = 200;

function runQuery() {
  if (store === null) return;
  queryError.hidden = true;
  try {
    const rows = store.query(sqlInput.value);
    if (rows.length === 0) {
      queryResults.innerHTML = '<p class="empty">The query ran and returned no rows.</p>';
      return;
    }
    const columns = Object.keys(rows[0]!).map((key) => ({
      key,
      label: key,
      numeric: typeof rows[0]![key] === "number",
    }));
    const table = renderTable(rows.slice(0, MAX_ROWS), columns);
    const note = document.createElement("p");
    note.className = "meta";
    note.textContent =
      rows.length > MAX_ROWS
        ? `Showing the first ${MAX_ROWS} of ${rows.length.toLocaleString()} rows.`
        : `${rows.length.toLocaleString()} row${rows.length === 1 ? "" : "s"}.`;
    queryResults.replaceChildren(note, table);
  } catch (error) {
    queryError.textContent = `SQLite: ${(error as Error).message}. Your query is unchanged; edit it and run again.`;
    queryError.hidden = false;
  }
}

runQueryButton.addEventListener("click", runQuery);
sqlInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    runQuery();
  }
});

// ---- download / forget ----------------------------------------------------

downloadButton.addEventListener("click", () => {
  if (store === null) return;
  const blob = new Blob([store.export() as BlobPart], { type: "application/vnd.sqlite3" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "blackjack-hands.sqlite";
  link.click();
  URL.revokeObjectURL(link.href);
});

forgetButton.addEventListener("click", async () => {
  if (!confirm("Delete the saved hand history from this browser? Download it first if you want to keep it.")) {
    return;
  }
  await forget();
  store?.close();
  store = null;
  queryResults.replaceChildren();
  statusEl.textContent = "Saved database deleted.";
  showResults();
});

form.addEventListener("submit", runSimulation);

// ---- start ----------------------------------------------------------------

const saved = await loadSaved();
if (saved !== null) {
  store = await openStore({ data: saved, locateFile: () => wasmUrl });
  statusEl.textContent = "Loaded your last run from this browser.";
}
showResults();
if (store !== null) runQuery();
