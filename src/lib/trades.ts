import { getConfig } from "./config";
import { entryPriceFromZone, primaryTakeProfit } from "./parser";
import { countOpenishTrades, saveTrade } from "./store";
import type { TradeOrder, TradingSignal } from "./types";

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function enqueueTradeFromSignal(
  signal: TradingSignal
): Promise<{ trades?: TradeOrder[]; trade?: TradeOrder; skipped?: string }> {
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

  const legs = config.tradesPerSignal;
  const open = await countOpenishTrades();
  if (open + legs > config.maxOpenTrades) {
    return {
      skipped: `Max open trades reached (${config.maxOpenTrades}); need ${legs} free slots`,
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

  return { trades, trade: trades[0] };
}

export function createSignalId(): string {
  return newId("sig");
}
