import { Redis } from "@upstash/redis";
import type { ChannelMessageRecord } from "./channel-message";
import type { TradeOrder, TradeStatus, TradingSignal } from "./types";

const SIGNALS_KEY = "signals";
const TRADES_KEY = "trades";
const LATEST_CHANNEL_KEY = "channel:latest";
const BRIDGE_HEARTBEAT_KEY = "heartbeat:bridge";
const LISTENER_HEARTBEAT_KEY = "heartbeat:listener";
const MAX_ITEMS = 200;

export type HeartbeatSource = "bridge" | "listener";

export interface HeartbeatInfo {
  at: string;
  dryRun?: boolean;
  detail?: string;
}

type MemoryStore = {
  signals: TradingSignal[];
  trades: TradeOrder[];
  heartbeats: Partial<Record<HeartbeatSource, HeartbeatInfo>>;
  latestChannel?: ChannelMessageRecord;
};

declare global {
  // eslint-disable-next-line no-var
  var __signalStore: MemoryStore | undefined;
}

function memory(): MemoryStore {
  if (!globalThis.__signalStore) {
    globalThis.__signalStore = { signals: [], trades: [], heartbeats: {} };
  }
  if (!globalThis.__signalStore.heartbeats) {
    globalThis.__signalStore.heartbeats = {};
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

function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function heartbeatKey(source: HeartbeatSource): string {
  return source === "bridge" ? BRIDGE_HEARTBEAT_KEY : LISTENER_HEARTBEAT_KEY;
}

export async function touchHeartbeat(
  source: HeartbeatSource,
  extra?: { dryRun?: boolean; detail?: string }
): Promise<void> {
  const info: HeartbeatInfo = {
    at: new Date().toISOString(),
    dryRun: extra?.dryRun,
    detail: extra?.detail,
  };
  const redis = redisClient();
  if (redis) {
    await redis.set(heartbeatKey(source), info);
    return;
  }
  memory().heartbeats[source] = info;
}

export async function getHeartbeat(
  source: HeartbeatSource
): Promise<HeartbeatInfo | null> {
  const redis = redisClient();
  if (redis) {
    const value = await redis.get<HeartbeatInfo>(heartbeatKey(source));
    return value ?? null;
  }
  return memory().heartbeats[source] ?? null;
}

export async function saveSignal(signal: TradingSignal): Promise<void> {
  const redis = redisClient();
  if (redis) {
    const existing = asList<TradingSignal>(await redis.get(SIGNALS_KEY));
    await redis.set(SIGNALS_KEY, trim([signal, ...existing]));
    return;
  }
  const store = memory();
  store.signals = trim([signal, ...store.signals]);
}

export async function listSignals(limit = 50): Promise<TradingSignal[]> {
  const redis = redisClient();
  if (redis) {
    const existing = asList<TradingSignal>(await redis.get(SIGNALS_KEY));
    return existing.slice(0, limit);
  }
  return memory().signals.slice(0, limit);
}

export async function saveTrade(trade: TradeOrder): Promise<void> {
  const redis = redisClient();
  if (redis) {
    const existing = asList<TradeOrder>(await redis.get(TRADES_KEY));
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
    const existing = asList<TradeOrder>(await redis.get(TRADES_KEY));
    return existing.slice(0, limit);
  }
  return memory().trades.slice(0, limit);
}

export async function listPendingTrades(): Promise<TradeOrder[]> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.filter((t) => t.status === "pending");
}

export async function listClosingTrades(): Promise<TradeOrder[]> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.filter((t) => t.status === "closing");
}

export async function listOpenishTrades(): Promise<TradeOrder[]> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.filter((t) =>
    ["pending", "submitted", "partial"].includes(t.status)
  );
}

export async function getTrade(id: string): Promise<TradeOrder | undefined> {
  const trades = await listTrades(MAX_ITEMS);
  return trades.find((t) => t.id === id);
}

export async function countOpenishTrades(): Promise<number> {
  const open = await listOpenishTrades();
  return open.length;
}

export async function tradeStatusCounts(): Promise<Record<TradeStatus, number>> {
  const trades = await listTrades(MAX_ITEMS);
  const counts: Record<TradeStatus, number> = {
    pending: 0,
    submitted: 0,
    partial: 0,
    closing: 0,
    filled: 0,
    failed: 0,
    skipped: 0,
  };
  for (const t of trades) {
    if (t.status in counts) counts[t.status] += 1;
  }
  return counts;
}

export async function saveLatestChannelMessage(
  record: ChannelMessageRecord
): Promise<void> {
  const redis = redisClient();
  if (redis) {
    await redis.set(LATEST_CHANNEL_KEY, record);
    return;
  }
  memory().latestChannel = record;
}

export async function getLatestChannelMessage(): Promise<ChannelMessageRecord | null> {
  const redis = redisClient();
  if (redis) {
    const value = await redis.get<ChannelMessageRecord>(LATEST_CHANNEL_KEY);
    return value ?? null;
  }
  return memory().latestChannel ?? null;
}
