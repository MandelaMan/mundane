import { NextRequest, NextResponse } from "next/server";
import { getWebhookSecret } from "@/lib/config";
import { getWebhookInfo, setWebhook } from "@/lib/telegram";

export const runtime = "nodejs";

/** GET — inspect current webhook registration */
export async function GET() {
  try {
    const info = await getWebhookInfo();
    return NextResponse.json(info);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}

/**
 * POST — register Telegram webhook to this deployment.
 * Body: { "url": "https://your-app.vercel.app/api/telegram/webhook" }
 * If url omitted, uses NEXT_PUBLIC_APP_URL + path.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { url?: string };
    const base =
      body.url ??
      (process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/telegram/webhook`
        : null);

    if (!base) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Provide { url } or set NEXT_PUBLIC_APP_URL to your Vercel domain",
        },
        { status: 400 }
      );
    }

    const result = await setWebhook(base, getWebhookSecret());
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
