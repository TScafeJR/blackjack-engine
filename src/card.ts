export class Card {
  static readonly specialCards: readonly string[] = ["J", "Q", "K"];

  constructor(
    public readonly display: string,
    public readonly suit: string,
  ) {}

  getDisplay(): string {
    return this.display;
  }

  getValue(): number[] {
    if (this.display === "A") {
      return [1, 11];
    }
    if (Card.specialCards.includes(this.display)) {
      return [10];
    }
    return [Number.parseInt(this.display, 10)];
  }

  hiLoValue(): number {
    const values = this.getValue();
    if (values.length > 1 || values[0] === 10) {
      return -1;
    }
    if ((values[0] as number) <= 6) {
      return 1;
    }
    return 0;
  }

  /** Compact form for storage: rank then suit initial, e.g. "AS", "10H". */
  get code(): string {
    return `${this.display}${this.suit.charAt(0)}`;
  }

  toString(): string {
    return `${this.display} of ${this.suit}`;
  }
}
