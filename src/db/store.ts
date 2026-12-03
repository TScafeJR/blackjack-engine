import initSqlJs, {
  type BindParams,
  type Database,
  type SqlJsStatic,
  type SqlValue,
} from "sql.js";
import type { BaseTable } from "../base-table.js";
import type {
  ActionRecord,
  DealerRule,
  HandRecord,
  HandResult,
  PlayerDecision,
  PlayerType,
  SeatRecord,
} from "../game.js";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema.js";

export interface OpenStoreOptions {
  /** Bytes of an existing database file, e.g. from `store.export()`. */
  data?: ArrayLike<number> | null;
  /** An already-initialised sql.js module. Takes precedence over `locateFile`. */
  sqlJs?: SqlJsStatic;
  /**
   * Where the browser should fetch `sql-wasm.wasm` from. Node finds it on its
   * own. With Vite: `import wasmUrl from "sql.js/dist/sql-wasm.wasm?url"` and
   * pass `() => wasmUrl`.
   */
  locateFile?: (file: string, prefix: string) => string;
}

export interface PlayerTypeSummary {
  playerType: PlayerType;
  hands: number;
  wins: number;
  pushes: number;
  losses: number;
  winRate: number;
  totalReward: number;
  totalBet: number;
  returnPerUnit: number;
}

export type Row = Record<string, SqlValue>;

let defaultSqlJs: Promise<SqlJsStatic> | undefined;

function loadSqlJs(options: OpenStoreOptions): Promise<SqlJsStatic> {
  if (options.sqlJs) return Promise.resolve(options.sqlJs);
  if (options.locateFile) return initSqlJs({ locateFile: options.locateFile });
  defaultSqlJs ??= initSqlJs();
  return defaultSqlJs;
}

/** Open an empty in-memory store, or one loaded from `options.data`. */
export async function openStore(options: OpenStoreOptions = {}): Promise<BlackjackStore> {
  const SQL = await loadSqlJs(options);
  const db = options.data ? new SQL.Database(options.data) : new SQL.Database();
  return new BlackjackStore(db);
}

const bool = (value: boolean): number => (value ? 1 : 0);

/**
 * A SQLite hand history. The database lives in memory (sql.js has no file
 * system of its own); call `export()` for the bytes of a standard .sqlite
 * file to download, write to disk, or keep in IndexedDB/OPFS.
 */
export class BlackjackStore {
  constructor(readonly db: Database) {
    this.applyPragmas();
    this.migrate();
  }

  private applyPragmas(): void {
    this.db.run("PRAGMA foreign_keys = ON");
  }

  private migrate(): void {
    const version = this.scalar<number>("PRAGMA user_version") ?? 0;
    if (version > SCHEMA_VERSION) {
      throw new Error(
        `Database schema version ${version} is newer than this library supports (${SCHEMA_VERSION})`,
      );
    }
    if (version === 0) {
      this.transaction(() => {
        this.db.exec(SCHEMA_SQL);
        this.db.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      });
    }
  }

  /**
   * Run `fn` inside a savepoint: everything it records commits together or
   * not at all. Nests. Wrapping a long simulation in one transaction is much
   * faster than committing round by round.
   */
  transaction<T>(fn: () => T): T {
    this.db.run("SAVEPOINT tx");
    try {
      const result = fn();
      this.db.run("RELEASE tx");
      return result;
    } catch (error) {
      this.db.run("ROLLBACK TO tx");
      this.db.run("RELEASE tx");
      throw error;
    }
  }

  /** Persist one settled round. Returns the new row id in `hands`. */
  recordHand(record: HandRecord): number {
    return this.transaction(() => {
      this.db.run(
        `INSERT OR IGNORE INTO tables (id, num_decks, minimum_bet, maximum_bet)
         VALUES (?, ?, ?, ?)`,
        [record.tableId, record.numDecks, record.minimumBet, record.maximumBet],
      );

      const insertPlayer = this.db.prepare(
        `INSERT OR IGNORE INTO players (id, table_id, player_type, seat) VALUES (?, ?, ?, ?)`,
      );
      try {
        for (const seat of record.seats) {
          insertPlayer.run([seat.playerId, record.tableId, seat.playerType, seat.seat]);
        }
      } finally {
        insertPlayer.free();
      }

      this.db.run(
        `INSERT INTO hands (table_id, round, dealer_rule, shuffle_epoch, true_count,
                            dealer_cards, dealer_total, dealer_natural, dealer_bust)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.tableId,
          record.round,
          record.dealerRule,
          record.shuffleEpoch,
          record.trueCount,
          JSON.stringify(record.dealer.cards),
          record.dealer.total,
          bool(record.dealer.natural),
          bool(record.dealer.bust),
        ],
      );
      const handId = this.scalar<number>("SELECT last_insert_rowid()") as number;

      const insertSeat = this.db.prepare(
        `INSERT INTO hand_players (hand_id, player_id, seat, cards, total, is_soft,
                                   result, bet, reward, money_after)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      try {
        for (const seat of record.seats) {
          insertSeat.run([
            handId,
            seat.playerId,
            seat.seat,
            JSON.stringify(seat.cards),
            seat.total,
            bool(seat.isSoft),
            seat.result,
            seat.bet,
            seat.reward,
            seat.moneyAfter,
          ]);
        }
      } finally {
        insertSeat.free();
      }

      const insertDecision = this.db.prepare(
        `INSERT INTO decisions (hand_id, step, player_id, player_total, is_soft, dealer_upcard,
                                can_double, money, true_count, requested, applied)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      try {
        record.actions.forEach((action, step) => {
          const o = action.observation;
          insertDecision.run([
            handId,
            step,
            action.playerId,
            o.playerTotal,
            bool(o.isSoft),
            o.dealerUpcardValue,
            bool(o.canDouble),
            o.money,
            o.trueCount,
            action.requested,
            action.applied,
          ]);
        });
      } finally {
        insertDecision.free();
      }

      return handId;
    });
  }

  /**
   * Record every round `table` settles from now on. Returns a function that
   * stops recording.
   */
  attach(table: BaseTable): () => void {
    return table.onHandSettled((record) => {
      this.recordHand(record);
    });
  }

  /** Read one stored round back in the shape the engine produced it. */
  getHand(handId: number): HandRecord | null {
    const [hand] = this.query(
      `SELECT h.*, t.num_decks, t.minimum_bet, t.maximum_bet
       FROM hands h JOIN tables t ON t.id = h.table_id
       WHERE h.id = ?`,
      [handId],
    );
    if (hand === undefined) return null;

    const seats: SeatRecord[] = this.query(
      `SELECT hp.*, p.player_type FROM hand_players hp
       JOIN players p ON p.id = hp.player_id
       WHERE hp.hand_id = ? ORDER BY hp.rowid`,
      [handId],
    ).map((row) => ({
      playerId: row.player_id as string,
      playerType: row.player_type as PlayerType,
      seat: row.seat as number,
      cards: JSON.parse(row.cards as string) as string[],
      total: row.total as number,
      isSoft: row.is_soft === 1,
      result: row.result as HandResult,
      bet: row.bet as number,
      reward: row.reward as number,
      moneyAfter: row.money_after as number,
    }));

    const actions: ActionRecord[] = this.query(
      `SELECT * FROM decisions WHERE hand_id = ? ORDER BY step`,
      [handId],
    ).map((row) => ({
      playerId: row.player_id as string,
      observation: {
        playerTotal: row.player_total as number,
        isSoft: row.is_soft === 1,
        dealerUpcardValue: row.dealer_upcard as number,
        canDouble: row.can_double === 1,
        money: row.money as number,
        trueCount: row.true_count as number,
      },
      requested: row.requested as PlayerDecision,
      applied: row.applied as PlayerDecision,
    }));

    return {
      tableId: hand.table_id as string,
      round: hand.round as number,
      numDecks: hand.num_decks as number,
      minimumBet: hand.minimum_bet as number,
      maximumBet: hand.maximum_bet as number,
      dealerRule: hand.dealer_rule as DealerRule,
      shuffleEpoch: hand.shuffle_epoch as number,
      trueCount: hand.true_count as number,
      dealer: {
        cards: JSON.parse(hand.dealer_cards as string) as string[],
        total: hand.dealer_total as number,
        natural: hand.dealer_natural === 1,
        bust: hand.dealer_bust === 1,
      },
      seats,
      actions,
    };
  }

  /** Win rate and return per player type, across every table in the database. */
  summary(): PlayerTypeSummary[] {
    return this.query("SELECT * FROM player_type_summary ORDER BY return_per_unit DESC").map(
      (row) => ({
        playerType: row.player_type as PlayerType,
        hands: row.hands as number,
        wins: row.wins as number,
        pushes: row.pushes as number,
        losses: row.losses as number,
        winRate: row.win_rate as number,
        totalReward: row.total_reward as number,
        totalBet: row.total_bet as number,
        returnPerUnit: row.return_per_unit as number,
      }),
    );
  }

  /** Run any read query; rows come back as plain objects keyed by column name. */
  query<T extends Row = Row>(sql: string, params?: BindParams): T[] {
    const statement = this.db.prepare(sql);
    try {
      if (params !== undefined) statement.bind(params);
      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  private scalar<T extends SqlValue>(sql: string, params?: BindParams): T | undefined {
    const statement = this.db.prepare(sql);
    try {
      if (params !== undefined) statement.bind(params);
      return statement.step() ? (statement.get()[0] as T) : undefined;
    } finally {
      statement.free();
    }
  }

  /** The database as the bytes of a standard SQLite file. */
  export(): Uint8Array {
    const bytes = this.db.export();
    // sql.js reopens the connection during export, which resets pragmas.
    this.applyPragmas();
    return bytes;
  }

  close(): void {
    this.db.close();
  }
}
