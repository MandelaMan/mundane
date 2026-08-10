import { NextRequest, NextResponse } from "next/server";
import {
  evaluateChannelText,
  type ChannelMessageRecord,
} from "@/lib/channel-message";
import { requireBridgeAuth } from "@/lib/config";
import { getLatestChannelMessage, saveLatestChannelMessage, saveSignal } from "@/lib/store";
import { createSignalId, enqueueTradeFromSignal } from "@/lib/trades";
import type { TradingSignal } from "@/lib/types";

export const runtime = "nodejs";

/** GET — latest channel message + evaluation for the dashboard */
export async function GET() {
  const latest = await getLatestChannelMessage();
  return NextResponse.json({ ok: true, latest });
}

/**
 * POST — listener reports every channel text message.
 * Authorization: Bearer BRIDGE_API_SECRET
 * Evaluates, stores as latest, and queues trades when it's a valid signal.
 */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!requireBridgeAuth(auth) || !process.env.BRIDGE_API_SECRET) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    text?: string;
    meta?: { sourceMessageId?: number; sourceChatId?: number | string };
  } | null;

  if (!body?.text?.trim()) {
    return NextResponse.json(
      { ok: false, error: "Provide { text: string }" },
      { status: 400 }
    );
  }

  const text = body.text;
  let evaluation = evaluateChannelText(text);
  let signalId: string | undefined;
  let skipped: string | null = null;
  let trades: unknown[] = [];

  if (evaluation.verdict === "signal_queued" && evaluation.parsed) {
    const signal: TradingSignal = {
      ...evaluation.parsed,
      rawText: text,
      id: createSignalId(),
      sourceMessageId: body.meta?.sourceMessageId,
      sourceChatId: body.meta?.sourceChatId,
      receivedAt: new Date().toISOString(),
    };
    await saveSignal(signal);
    const result = await enqueueTradeFromSignal(signal);
    signalId = signal.id;
    skipped = result.skipped ?? null;
    trades = result.trades ?? [];
    if (skipped) {
      evaluation = {
        ...evaluation,
        verdict: "signal_skipped",
        reason: skipped,
      };
    } else if (
      result.superseded &&
      (result.superseded.failed > 0 || result.superseded.closing > 0)
    ) {
      evaluation = {
        ...evaluation,
        reason: `Superseded ${result.superseded.failed + result.superseded.closing} prior leg(s); queued ${trades.length}`,
      };
    }
  }

  const record: ChannelMessageRecord = {
    text,
    receivedAt: new Date().toISOString(),
    sourceMessageId: body.meta?.sourceMessageId,
    sourceChatId: body.meta?.sourceChatId,
    evaluation,
    signalId,
    skipped,
  };

  await saveLatestChannelMessage(record);

  return NextResponse.json({
    ok: true,
    latest: record,
    trades,
    skipped,
  });
}
