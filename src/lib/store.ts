import { Redis } from "@upstash/redis";
import type { TradeOrder, TradingSignal } from "./types";

const SIGNALS_KEY = "signals";
const TRADES_KEY = "trades";
const MAX_ITEMS = 200;

type MemoryStore = {
  signals: TradingSignal[];
  trades: TradeOrder[];
};

declare global {
  // eslint-disable-next-line no-var
  var __signalStore: MemoryStore | undefined;
}

function memory(): MemoryStore {
  if (!globalThis.__signalStore) {
    globalThis.__signalStore = { signals: [], trades: [] };
  }
  return globalThis.__signalStore;
}

function redisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function trim<T>(items: T[]): T[] {
  return items.slice(0, MAX_ITEMS);
}

export async function saveSignal(signal: TradingSignal): Promise<void> {
  const redis = redisClient();
  if (redis) {
    const existing = (await redis.get<TradingSignal[]>(SIGNALS_KEY)) ?? [];
    await redis.set(SIGNALS_KEY, trim([signal, ...existing]));
    return;
  }
  const store = memory();
  store.signals = trim([signal, ...store.signals]);
}

export async function listSignals(limit = 50): Promise<TradingSignal[]> {
  const redis = redisClient();
  if (redis) {
    const existing = (await redis.get<TradingSignal[]>(SIGNALS_KEY)) ?? [];
    return existing.slice(0, limit);
  }
  return memory().signals.slice(0, limit);
}

export async function saveTrade(trade: TradeOrder): Promise<void> {
  const redis = redisClient();
  if (redis) {
    const existing = (await redis.get<TradeOrder[]>(TRADES_KEY)) ?? [];
    const without = existing.filter((t) => t.id !== trade.id);
    await redis.set(TRADES_KEY, trim([trade, ...without]));
    return;
  }
  const store = memory();
  store.trades = trim([
    trade,
    ...store.trades.filter((t) => t.id !== trade.id),
  ]);
}

export async function listTrades(limit = 50): Promise<TradeOrder[]> {
  const redis = redisClient();
  if (redis) {
    const existing = (await redis.get<TradeOrder[]>(TRADES_KEY)) ?? [];
    return existing.slice(0, limit);
  }
  return memory().trades.slice(0, limit);
}

export async function listPendingTrades(): Promise<TradeOrder[]> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.filter((t) => t.status === "pending");
}

export async function getTrade(id: string): Promise<TradeOrder | undefined> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.find((t) => t.id === id);
}

export async function countOpenishTrades(): Promise<number> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.filter((t) =>
    ["pending", "submitted", "partial"].includes(t.status)
  ).length;
}
