export type TradeSide = "BUY" | "SELL";

export type TradeStatus =
  | "pending"
  | "submitted"
  | "partial"
  | "closing"
  | "filled"
  | "failed"
  | "skipped";

export interface TakeProfit {
  level: number;
  price: number;
  isOpen: boolean;
}

export interface TradingSignal {
  id: string;
  symbol: string;
  side: TradeSide;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  takeProfits: TakeProfit[];
  rawText: string;
  sourceMessageId?: number;
  sourceChatId?: number | string;
  receivedAt: string;
}

export interface TradeOrder {
  id: string;
  signalId: string;
  symbol: string;
  side: TradeSide;
  /** Zone high − 1 — pending/market reference for the bridge */
  entryPrice: number;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  /** Full TP ladder from the signal; bridge uses TP1 on each leg */
  takeProfits: TakeProfit[];
  /**
   * Volume hint. Live sizing is balance-tiered on the MT5 bridge;
   * may be 0 until the bridge reports the filled lot.
   */
  volume: number;
  /** 1-based leg index when a signal opens multiple identical orders */
  leg?: number;
  status: TradeStatus;
  mt5Ticket?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppConfig {
  /** Fallback only — live lot comes from MT5 account balance tiers */
  lotSize: number;
  /**
   * Absolute cap on pending/submitted/partial legs. New signals supersede
   * prior opens (close old → open new), so this is mainly a safety rail.
   */
  maxOpenTrades: number;
  /** Identical orders opened per signal (each with SL + TP1) */
  tradesPerSignal: number;
  autoExecute: boolean;
  allowedSymbols: string[];
  dryRun: boolean;
}
