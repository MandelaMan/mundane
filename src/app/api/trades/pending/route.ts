import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/config";
import { listPendingTrades } from "@/lib/store";

export const runtime = "nodejs";

/** Polled by the Windows MT5 bridge for work. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!requireBridgeAuth(auth)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const pending = await listPendingTrades();
  return NextResponse.json({ ok: true, trades: pending });
}
