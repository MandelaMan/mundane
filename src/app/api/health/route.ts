import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import {
  getHeartbeat,
  listSignals,
  tradeStatusCounts,
} from "@/lib/store";

export const runtime = "nodejs";

const ONLINE_MS = 45_000;

function ageMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Date.now() - t;
}

function isOnline(iso: string | undefined): boolean {
  const age = ageMs(iso);
  return age !== null && age <= ONLINE_MS;
}

export async function GET() {
  const config = getConfig();
  const [counts, signals, bridgeHb, listenerHb] = await Promise.all([
    tradeStatusCounts(),
    listSignals(50),
    getHeartbeat("bridge"),
    getHeartbeat("listener"),
  ]);

  const latestSignalAt = signals[0]?.receivedAt ?? null;

  return NextResponse.json({
    ok: true,
    service: "mundane-signal-copier",
    mode: config.dryRun ? "dry_run" : "live",
    dryRun: config.dryRun,
    autoExecute: config.autoExecute,
    tradesPerSignal: config.tradesPerSignal,
    maxOpenTrades: config.maxOpenTrades,
    allowedSymbols: config.allowedSymbols,
    hasRedis: Boolean(
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ),
    hasBridgeSecret: Boolean(process.env.BRIDGE_API_SECRET),
    counts: {
      signals: signals.length,
      ...counts,
      openish: counts.pending + counts.submitted + counts.partial + counts.closing,
    },
    latestSignalAt,
    bridge: {
      online: isOnline(bridgeHb?.at),
      lastSeenAt: bridgeHb?.at ?? null,
      dryRun: bridgeHb?.dryRun ?? null,
      detail: bridgeHb?.detail ?? null,
      ageMs: ageMs(bridgeHb?.at),
    },
    listener: {
      online: isOnline(listenerHb?.at),
      lastSeenAt: listenerHb?.at ?? null,
      detail: listenerHb?.detail ?? null,
      ageMs: ageMs(listenerHb?.at),
    },
    serverTime: new Date().toISOString(),
  });
}
