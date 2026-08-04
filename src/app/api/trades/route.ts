import { NextResponse } from "next/server";
import { listTrades } from "@/lib/store";

export const runtime = "nodejs";

export async function GET() {
  const trades = await listTrades(100);
  return NextResponse.json({ ok: true, trades });
}
