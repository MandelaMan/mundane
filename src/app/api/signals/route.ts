import { NextResponse } from "next/server";
import { listSignals } from "@/lib/store";

export const runtime = "nodejs";

export async function GET() {
  const signals = await listSignals(100);
  return NextResponse.json({ ok: true, signals });
}
