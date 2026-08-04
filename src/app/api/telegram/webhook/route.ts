import { NextRequest, NextResponse } from "next/server";
import { getWebhookSecret } from "@/lib/config";
import { isTradingSignal, parseTradingSignal } from "@/lib/parser";
import { saveSignal } from "@/lib/store";
import { extractMessageText, type TelegramUpdate } from "@/lib/telegram";
import { createSignalId, enqueueTradeFromSignal } from "@/lib/trades";
import type { TradingSignal } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const secret = getWebhookSecret();
  if (secret) {
    const header = req.headers.get("x-telegram-bot-api-secret-token");
    if (header !== secret) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const extracted = extractMessageText(update);
  if (!extracted) {
    return NextResponse.json({ ok: true, ignored: "no text" });
  }

  const { text, message } = extracted;

  if (!isTradingSignal(text)) {
    return NextResponse.json({ ok: true, ignored: "not a signal" });
  }

  const parsed = parseTradingSignal(text);
  if (!parsed.ok) {
    return NextResponse.json({
      ok: true,
      ignored: "parse_failed",
      reason: parsed.reason,
    });
  }

  const signal: TradingSignal = {
    ...parsed.signal,
    id: createSignalId(),
    sourceMessageId: message.message_id,
    sourceChatId: message.chat.id,
    receivedAt: new Date().toISOString(),
  };

  await saveSignal(signal);
  const result = await enqueueTradeFromSignal(signal);

  return NextResponse.json({
    ok: true,
    signalId: signal.id,
    symbol: signal.symbol,
    side: signal.side,
    trades: (result.trades ?? []).map((t) => ({
      id: t.id,
      leg: t.leg,
      status: t.status,
      entryPrice: t.entryPrice,
    })),
    trade: result.trade
      ? { id: result.trade.id, status: result.trade.status }
      : null,
    skipped: result.skipped ?? null,
  });
}
