/**
 * FOREX TRADEMASTERS signal filter + parser.
 *
 * ONLY these channel messages are actionable. Everything else is ignored.
 *
 * Accepted shapes (BUY or SELL):
 *
 *   FOREX TRADEMASTERS 🇬🇧 🇺🇸
 *   📊 XAUUSD BUY SIGNAL
 *
 *   Entry Zone: 4060-4065
 *   Stop Loss (SL): 4050
 *
 *   🎯 Take Profit Targets:
 *   TP1: 4070
 *   TP2: 4075
 *   TP3: 4080
 *   TP4: OPEN(4085)
 *
 *   ⚠️ Ensure strict risk management…
 *
 * SELL example (entry may be listed high→low):
 *
 *   📊 XAUUSD SELL SIGNAL
 *   Entry Zone: 4077-4067
 *   Stop Loss (SL): 4087
 *   TP1…TP4: OPEN (4047)
 */

import type { TakeProfit, TradeSide, TradingSignal } from "./types";

/** e.g. "📊 XAUUSD BUY SIGNAL" or "XAUUSD SELL SIGNAL" */
const SIGNAL_LINE =
  /(?:📊\s*)?([A-Z]{6,12})\s+(BUY|SELL)\s+SIGNAL\b/i;

/** e.g. "Entry Zone: 4060-4065" or "4077-4067" (order does not matter) */
const ENTRY_ZONE =
  /Entry\s*Zone\s*:\s*([\d]+(?:\.\d+)?)\s*[-–—]\s*([\d]+(?:\.\d+)?)/i;

/** e.g. "Stop Loss (SL): 4050" */
const STOP_LOSS =
  /Stop\s*Loss(?:\s*\(\s*SL\s*\))?\s*:\s*([\d]+(?:\.\d+)?)/i;

/** Requires the Take Profit Targets section used by FOREX TRADEMASTERS */
const TP_SECTION = /Take\s*Profit\s*Targets\s*:/i;

/**
 * e.g. "TP1: 4070", "TP4: OPEN(4085)", "TP4: OPEN (4047)", "TP4:OPEN (4084)"
 */
const TP_LINE =
  /TP\s*(\d+)\s*:\s*(?:OPEN\s*)?\(?\s*([\d]+(?:\.\d+)?)\s*\)?/gi;

const IGNORE_REASON =
  "Ignored — not a FOREX TRADEMASTERS XAUUSD BUY/SELL SIGNAL (need signal line + Entry Zone + Stop Loss + Take Profit Targets)";

/**
 * True only for FOREX TRADEMASTERS-style signals.
 * All other channel chatter returns false and must be ignored.
 */
export function isTradingSignal(text: string): boolean {
  if (!text?.trim()) return false;
  const cleaned = normalize(text);
  // Reset /g lastIndex before .test on shared regexes that use /g elsewhere
  TP_LINE.lastIndex = 0;
  return (
    SIGNAL_LINE.test(cleaned) &&
    ENTRY_ZONE.test(cleaned) &&
    STOP_LOSS.test(cleaned) &&
    TP_SECTION.test(cleaned) &&
    hasTakeProfitLevels(cleaned)
  );
}

export function ignoreReason(): string {
  return IGNORE_REASON;
}

function normalize(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").trim();
}

function hasTakeProfitLevels(text: string): boolean {
  TP_LINE.lastIndex = 0;
  return TP_LINE.test(text);
}

function parseTakeProfits(text: string): TakeProfit[] {
  const results: TakeProfit[] = [];
  const seen = new Set<number>();
  TP_LINE.lastIndex = 0;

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
 * Parse a FOREX TRADEMASTERS BUY/SELL signal. Non-matching text fails.
 */
export function parseTradingSignal(
  text: string
): ParseResult | ParseFailure {
  const cleaned = normalize(text);

  if (!isTradingSignal(cleaned)) {
    return { ok: false, reason: IGNORE_REASON };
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

  // Zone may be written low-high (BUY) or high-low (SELL) — normalize.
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
  if (!takeProfits.some((tp) => tp.level === 1)) {
    return { ok: false, reason: "TP1 is required" };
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
 * SELL Entry Zone 4077-4067 → high 4077 → entry 4076.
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
