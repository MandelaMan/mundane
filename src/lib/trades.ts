import { getConfig } from "./config";
import { entryPriceFromZone, primaryTakeProfit } from "./parser";
import {
  countOpenishTrades,
  listOpenishTrades,
  saveTrade,
} from "./store";
import type { TradeOrder, TradingSignal } from "./types";

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Mark prior open legs as failed (never sent) or closing (need MT5 cancel).
 * Bridge closes MT5 tickets for `closing` before placing new pending legs.
 */
async function supersedeOpenTrades(
  signalId: string
): Promise<{ failed: number; closing: number }> {
  const open = await listOpenishTrades();
  const now = new Date().toISOString();
  let failed = 0;
  let closing = 0;
  const reason = `Superseded by new signal ${signalId}`;

  for (const trade of open) {
    if (trade.status === "pending") {
      await saveTrade({
        ...trade,
        status: "failed",
        error: reason,
        updatedAt: now,
      });
      failed += 1;
      continue;
    }

    await saveTrade({
      ...trade,
      status: "closing",
      error: reason,
      updatedAt: now,
    });
    closing += 1;
  }

  return { failed, closing };
}

export async function enqueueTradeFromSignal(
  signal: TradingSignal
): Promise<{
  trades?: TradeOrder[];
  trade?: TradeOrder;
  skipped?: string;
  superseded?: { failed: number; closing: number };
}> {
  const config = getConfig();

  if (!config.autoExecute) {
    return { skipped: "AUTO_EXECUTE is disabled" };
  }

  if (!config.allowedSymbols.includes(signal.symbol)) {
    return { skipped: `Symbol ${signal.symbol} is not in ALLOWED_SYMBOLS` };
  }

  const tp1 = primaryTakeProfit(signal.takeProfits);
  if (!tp1) {
    return { skipped: "Signal has no take-profit levels" };
  }

  const superseded = await supersedeOpenTrades(signal.id);

  const legs = config.tradesPerSignal;
  const open = await countOpenishTrades();
  if (open + legs > config.maxOpenTrades) {
    return {
      skipped: `Max open trades reached (${config.maxOpenTrades}); need ${legs} free slots`,
      superseded,
    };
  }

  const now = new Date().toISOString();
  const entryPrice = entryPriceFromZone(signal.entryHigh);
  // Bridge sets live lot from MT5 balance; keep TP1 alone on each leg.
  const takeProfits = [tp1];
  const trades: TradeOrder[] = [];

  for (let leg = 1; leg <= legs; leg++) {
    const trade: TradeOrder = {
      id: newId("trade"),
      signalId: signal.id,
      symbol: signal.symbol,
      side: signal.side,
      entryPrice,
      entryLow: signal.entryLow,
      entryHigh: signal.entryHigh,
      stopLoss: signal.stopLoss,
      takeProfits,
      volume: config.lotSize,
      leg,
      status: config.dryRun ? "skipped" : "pending",
      error: config.dryRun
        ? "DRY_RUN enabled — not sent to MT5"
        : undefined,
      createdAt: now,
      updatedAt: now,
    };
    await saveTrade(trade);
    trades.push(trade);
  }

  return { trades, trade: trades[0], superseded };
}

export function createSignalId(): string {
  return newId("sig");
}
