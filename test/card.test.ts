import { describe, expect, it } from "vitest";
import { Card } from "../src/index.js";

describe("Card", () => {
  const ace = new Card("A", "Spades");
  const five = new Card("5", "Hearts");
  const king = new Card("K", "Diamonds");

  it("returns its display", () => {
    expect(ace.getDisplay()).toBe("A");
    expect(five.getDisplay()).toBe("5");
    expect(king.getDisplay()).toBe("K");
  });

  it("values aces as 1 or 11, faces as 10, pips at face value", () => {
    expect(ace.getValue()).toEqual([1, 11]);
    expect(five.getValue()).toEqual([5]);
    expect(king.getValue()).toEqual([10]);
  });

  it("prints as rank of suit", () => {
    expect(ace.toString()).toBe("A of Spades");
    expect(five.toString()).toBe("5 of Hearts");
    expect(king.toString()).toBe("K of Diamonds");
  });

  it("has a compact code for storage", () => {
    expect(ace.code).toBe("AS");
    expect(new Card("10", "Clubs").code).toBe("10C");
  });

  it("carries its Hi-Lo value", () => {
    expect(new Card("2", "Spades").hiLoValue()).toBe(1);
    expect(new Card("6", "Hearts").hiLoValue()).toBe(1);
    expect(new Card("7", "Clubs").hiLoValue()).toBe(0);
    expect(new Card("9", "Diamonds").hiLoValue()).toBe(0);
    expect(new Card("10", "Spades").hiLoValue()).toBe(-1);
    expect(king.hiLoValue()).toBe(-1);
    expect(ace.hiLoValue()).toBe(-1);
  });
});
