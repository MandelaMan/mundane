import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/config";
import { listClosingTrades, listPendingTrades } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Polled by the Windows MT5 bridge for work.
 * Process `closing` first (cancel/close on MT5), then place `trades`.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!requireBridgeAuth(auth)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const [pending, closing] = await Promise.all([
    listPendingTrades(),
    listClosingTrades(),
  ]);
  return NextResponse.json({ ok: true, trades: pending, closing });
}
