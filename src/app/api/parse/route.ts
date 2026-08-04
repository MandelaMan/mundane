import { NextRequest, NextResponse } from "next/server";
import { isTradingSignal, parseTradingSignal } from "@/lib/parser";
import { saveSignal } from "@/lib/store";
import { createSignalId, enqueueTradeFromSignal } from "@/lib/trades";
import type { TradingSignal } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Manual / dashboard test endpoint (no auth).
 * Production listener must use /api/ingest with BRIDGE_API_SECRET.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    text?: string;
    meta?: { sourceMessageId?: number; sourceChatId?: number | string };
  } | null;

  if (!body?.text) {
    return NextResponse.json(
      { ok: false, error: "Provide { text: string }" },
      { status: 400 }
    );
  }

  if (!isTradingSignal(body.text)) {
    return NextResponse.json({
      ok: false,
      error: "Text does not look like a trading signal",
    });
  }

  const parsed = parseTradingSignal(body.text);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.reason }, { status: 422 });
  }

  const signal: TradingSignal = {
    ...parsed.signal,
    id: createSignalId(),
    sourceMessageId: body.meta?.sourceMessageId,
    sourceChatId: body.meta?.sourceChatId,
    receivedAt: new Date().toISOString(),
  };

  await saveSignal(signal);
  const result = await enqueueTradeFromSignal(signal);

  return NextResponse.json({
    ok: true,
    signal,
    trades: result.trades ?? [],
    trade: result.trade ?? null,
    skipped: result.skipped ?? null,
  });
}
