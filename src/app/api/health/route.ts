import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";

export async function GET() {
  const config = getConfig();
  return NextResponse.json({
    ok: true,
    service: "mundane-signal-copier",
    dryRun: config.dryRun,
    autoExecute: config.autoExecute,
    tradesPerSignal: config.tradesPerSignal,
    maxOpenTrades: config.maxOpenTrades,
    hasRedis: Boolean(
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ),
    hasBridgeSecret: Boolean(process.env.BRIDGE_API_SECRET),
  });
}
