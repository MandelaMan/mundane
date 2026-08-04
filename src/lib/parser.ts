import type { TakeProfit, TradeSide, TradingSignal } from "./types";

const SIGNAL_LINE =
  /(?:📊\s*)?([A-Z]{3,12})\s+(BUY|SELL)\s+SIGNAL/i;

const ENTRY_ZONE =
  /Entry\s*Zone\s*:\s*([\d]+(?:\.\d+)?)\s*[-–—]\s*([\d]+(?:\.\d+)?)/i;

const STOP_LOSS =
  /Stop\s*Loss(?:\s*\(\s*SL\s*\))?\s*:\s*([\d]+(?:\.\d+)?)/i;

const TP_LINE =
  /TP\s*(\d+)\s*:\s*(?:OPEN\s*)?\(?\s*([\d]+(?:\.\d+)?)\s*\)?/gi;

/**
 * Returns true when a Telegram message looks like a trading signal
 * (FOREX TRADEMASTERS style and close variants).
 */
export function isTradingSignal(text: string): boolean {
  if (!text) return false;
  return SIGNAL_LINE.test(text) && ENTRY_ZONE.test(text) && STOP_LOSS.test(text);
}

function parseTakeProfits(text: string): TakeProfit[] {
  const results: TakeProfit[] = [];
  const seen = new Set<number>();

  for (const match of text.matchAll(TP_LINE)) {
    const level = Number(match[1]);
    const price = Number(match[2]);
    if (!Number.isFinite(level) || !Number.isFinite(price) || seen.has(level)) {
      continue;
    }
    seen.add(level);
    const snippet = match[0].toUpperCase();
    results.push({
      level,
      price,
      isOpen: snippet.includes("OPEN"),
    });
  }

  return results.sort((a, b) => a.level - b.level);
}

function assertSideConsistency(
  side: TradeSide,
  entryLow: number,
  entryHigh: number,
  stopLoss: number,
  takeProfits: TakeProfit[]
): string | null {
  if (entryLow > entryHigh) {
    return "Entry zone low is greater than high";
  }

  if (side === "BUY") {
    if (stopLoss >= entryLow) {
      return "BUY stop loss should be below entry zone";
    }
    for (const tp of takeProfits) {
      if (tp.price <= entryHigh) {
        return `BUY TP${tp.level} should be above entry zone`;
      }
    }
  } else {
    if (stopLoss <= entryHigh) {
      return "SELL stop loss should be above entry zone";
    }
    for (const tp of takeProfits) {
      if (tp.price >= entryLow) {
        return `SELL TP${tp.level} should be below entry zone`;
      }
    }
  }

  return null;
}

export interface ParseResult {
  ok: true;
  signal: Omit<TradingSignal, "id" | "receivedAt">;
}

export interface ParseFailure {
  ok: false;
  reason: string;
}

/**
 * Parse FOREX TRADEMASTERS-style signal text into a structured trade.
 */
export function parseTradingSignal(
  text: string
): ParseResult | ParseFailure {
  const cleaned = text.replace(/\u00a0/g, " ").trim();

  if (!isTradingSignal(cleaned)) {
    return { ok: false, reason: "Message is not a trading signal" };
  }

  const signalMatch = cleaned.match(SIGNAL_LINE);
  if (!signalMatch) {
    return { ok: false, reason: "Could not extract symbol/side" };
  }

  const symbol = signalMatch[1].toUpperCase();
  const side = signalMatch[2].toUpperCase() as TradeSide;

  const entryMatch = cleaned.match(ENTRY_ZONE);
  if (!entryMatch) {
    return { ok: false, reason: "Could not parse Entry Zone" };
  }

  const entryA = Number(entryMatch[1]);
  const entryB = Number(entryMatch[2]);
  const entryLow = Math.min(entryA, entryB);
  const entryHigh = Math.max(entryA, entryB);

  const slMatch = cleaned.match(STOP_LOSS);
  if (!slMatch) {
    return { ok: false, reason: "Could not parse Stop Loss" };
  }
  const stopLoss = Number(slMatch[1]);

  const takeProfits = parseTakeProfits(cleaned);
  if (takeProfits.length === 0) {
    return { ok: false, reason: "No take-profit levels found" };
  }

  const consistencyError = assertSideConsistency(
    side,
    entryLow,
    entryHigh,
    stopLoss,
    takeProfits
  );
  if (consistencyError) {
    return { ok: false, reason: consistencyError };
  }

  return {
    ok: true,
    signal: {
      symbol,
      side,
      entryLow,
      entryHigh,
      stopLoss,
      takeProfits,
      rawText: cleaned,
    },
  };
}

/** Midpoint of the entry zone (legacy / display helper). */
export function entryMidpoint(entryLow: number, entryHigh: number): number {
  return Number(((entryLow + entryHigh) / 2).toFixed(5));
}

/**
 * Order entry for BUY and SELL: zone high minus 1.
 * Example: Entry Zone 4060-4065 → entry 4064.
 */
export function entryPriceFromZone(entryHigh: number): number {
  return Number((entryHigh - 1).toFixed(5));
}

/** Prefer TP1 as the sole take-profit attached to each order. */
export function primaryTakeProfit(
  takeProfits: TakeProfit[]
): TakeProfit | undefined {
  return (
    takeProfits.find((tp) => tp.level === 1) ??
    [...takeProfits].sort((a, b) => a.level - b.level)[0]
  );
}
