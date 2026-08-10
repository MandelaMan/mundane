import { NextRequest, NextResponse } from "next/server";
import { requireBridgeAuth } from "@/lib/config";
import { touchHeartbeat, type HeartbeatSource } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Bridge / listener call this so the dashboard can show online status.
 * Authorization: Bearer BRIDGE_API_SECRET
 * Body: { "source": "bridge" | "listener", "dryRun"?: boolean, "detail"?: string }
 */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!requireBridgeAuth(auth) || !process.env.BRIDGE_API_SECRET) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    source?: HeartbeatSource;
    dryRun?: boolean;
    detail?: string;
  } | null;

  if (body?.source !== "bridge" && body?.source !== "listener") {
    return NextResponse.json(
      { ok: false, error: 'source must be "bridge" or "listener"' },
      { status: 400 }
    );
  }

  await touchHeartbeat(body.source, {
    dryRun: body.dryRun,
    detail: body.detail,
  });

  return NextResponse.json({ ok: true });
}
