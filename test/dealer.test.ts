import { describe, expect, it } from "vitest";
import { Card, Dealer, DealerRule } from "../src/index.js";

function buildDealer(dealerRule: DealerRule, displays: string[]): Dealer {
  const dealer = new Dealer({ dealerRule });
  for (const display of displays) dealer.receiveCard(new Card(display, "Spades"));
  return dealer;
}

describe("Dealer rules", () => {
  it("soft_any hits every soft hand", () => {
    for (const displays of [["A", "6"], ["A", "7"], ["A", "9"], ["A", "10"]]) {
      expect(buildDealer(DealerRule.SOFT_ANY, displays).canHit()).toBe(true);
    }
  });

  it("h17 hits soft 17 only", () => {
    expect(buildDealer(DealerRule.HIT_SOFT_17, ["A", "6"]).canHit()).toBe(true);
    expect(buildDealer(DealerRule.HIT_SOFT_17, ["A", "7"]).canHit()).toBe(false);
    expect(buildDealer(DealerRule.HIT_SOFT_17, ["A", "9"]).canHit()).toBe(false);
  });

  it("s17 stands on every seventeen", () => {
    expect(buildDealer(DealerRule.STAND_SOFT_17, ["A", "6"]).canHit()).toBe(false);
    expect(buildDealer(DealerRule.STAND_SOFT_17, ["10", "7"]).canHit()).toBe(false);
  });

  it("standard rules hit hard sixteen and stand on hard eighteen", () => {
    for (const rule of [DealerRule.HIT_SOFT_17, DealerRule.STAND_SOFT_17]) {
      expect(buildDealer(rule, ["10", "6"]).canHit()).toBe(true);
      expect(buildDealer(rule, ["10", "8"]).canHit()).toBe(false);
    }
  });

  it("defaults to soft_any", () => {
    expect(new Dealer().dealerRule).toBe(DealerRule.SOFT_ANY);
  });

  it("never hits a bust hand", () => {
    for (const rule of Object.values(DealerRule)) {
      expect(buildDealer(rule, ["10", "9", "5"]).canHit()).toBe(false);
    }
  });
});
