import type { Table } from "./table.js";

export interface CasinoOptions {
  startingMoney?: number;
}

export class Casino {
  money: number;
  tables: Table[] = [];

  constructor(options: CasinoOptions = {}) {
    this.money = options.startingMoney ?? 1_000_000;
  }

  addTable(newTable: Table): this {
    this.tables.push(newTable);
    return this;
  }

  getTables(): Table[] {
    return this.tables;
  }

  getMoney(): number {
    return this.money;
  }

  giveTableMoney(amount: number): this {
    if (this.tables.length === 0) {
      throw new Error("No tables are defined");
    }
    for (const table of this.tables) {
      table.receiveMoney(amount);
      this.money -= amount;
    }
    return this;
  }

  canPlayHand(): boolean {
    return this.tables.some((table) => table.canPlayHand());
  }

  playRound(): void {
    for (const table of this.tables) {
      if (table.canPlayHand()) {
        table.playHand();
      }
    }
  }
}
