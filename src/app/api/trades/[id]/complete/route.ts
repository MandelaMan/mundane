import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/config";
import { getTrade, saveTrade } from "@/lib/store";
import type { TradeStatus } from "@/lib/types";

export const runtime = "nodejs";

interface CompleteBody {
  status: TradeStatus;
  mt5Ticket?: number;
  error?: string;
  /** Actual lot used after balance-tier sizing on the bridge */
  volume?: number;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = req.headers.get("authorization");
  if (!requireBridgeAuth(auth)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const trade = await getTrade(id);
  if (!trade) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  let body: CompleteBody;
  try {
    body = (await req.json()) as CompleteBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const allowed: TradeStatus[] = [
    "submitted",
    "partial",
    "closing",
    "filled",
    "failed",
    "skipped",
  ];
  if (!allowed.includes(body.status)) {
    return NextResponse.json(
      { ok: false, error: `status must be one of ${allowed.join(", ")}` },
      { status: 400 }
    );
  }

  const updated = {
    ...trade,
    status: body.status,
    mt5Ticket: body.mt5Ticket ?? trade.mt5Ticket,
    volume:
      typeof body.volume === "number" && Number.isFinite(body.volume)
        ? body.volume
        : trade.volume,
    error: body.error,
    updatedAt: new Date().toISOString(),
  };

  await saveTrade(updated);
  return NextResponse.json({ ok: true, trade: updated });
}
