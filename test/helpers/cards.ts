import { Card } from "../../src/index.js";

/** Filler first, then the draw order reversed, so `drawCard()` (which pops) deals `drawOrder` in order. */
export function buildRiggedCards(drawOrder: Card[]): Card[] {
  const filler = Array.from({ length: 20 }, () => new Card("2", "Hearts"));
  return [...filler, ...[...drawOrder].reverse()];
}

const SUITS: Record<string, string> = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };

/** "AS" -> Ace of Spades, "10H" -> Ten of Hearts. */
export function cardFromCode(code: string): Card {
  const suit = SUITS[code.slice(-1)];
  if (suit === undefined) throw new Error(`Bad card code ${code}`);
  return new Card(code.slice(0, -1), suit);
}

export function cards(...codes: string[]): Card[] {
  return codes.map(cardFromCode);
}
