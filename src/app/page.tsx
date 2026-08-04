"use client";

import { useCallback, useEffect, useState } from "react";

interface TakeProfit {
  level: number;
  price: number;
  isOpen: boolean;
}

interface Signal {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  takeProfits: TakeProfit[];
  receivedAt: string;
}

interface Trade {
  id: string;
  signalId: string;
  symbol: string;
  side: "BUY" | "SELL";
  entryPrice: number;
  stopLoss: number;
  volume: number;
  leg?: number;
  status: string;
  mt5Ticket?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

interface Health {
  dryRun: boolean;
  autoExecute: boolean;
  hasRedis: boolean;
  hasBridgeSecret: boolean;
}

const SAMPLE = `📊 XAUUSD BUY SIGNAL

Entry Zone: 4060-4065
Stop Loss (SL): 4050

🎯 Take Profit Targets:
TP1: 4070
TP2: 4075
TP3: 4080
TP4: OPEN(4085)

⚠️ Ensure strict risk management and always protect your capital.`;

function StatusPill({ status }: { status: string }) {
  const color =
    status === "submitted" || status === "filled"
      ? "text-buy border-buy/40"
      : status === "failed"
        ? "text-sell border-sell/40"
        : status === "pending"
          ? "text-accent border-accent/40"
          : "text-warn border-warn/40";
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 font-mono text-xs uppercase tracking-wide ${color}`}
    >
      {status}
    </span>
  );
}

export default function Home() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [testText, setTestText] = useState(SAMPLE);
  const [testResult, setTestResult] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, t, h] = await Promise.all([
        fetch("/api/signals").then((r) => r.json()),
        fetch("/api/trades").then((r) => r.json()),
        fetch("/api/health").then((r) => r.json()),
      ]);
      setSignals(s.signals ?? []);
      setTrades(t.trades ?? []);
      setHealth(h);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [refresh]);

  async function runParseTest() {
    setBusy(true);
    setTestResult("");
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: testText }),
      });
      const data = await res.json();
      setTestResult(JSON.stringify(data, null, 2));
      await refresh();
    } catch (e) {
      setTestResult(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 py-10 sm:px-8">
      <header className="flex flex-col gap-3 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
            Autonomous copier
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Mundane
          </h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Queue + dashboard on Vercel. Channel listening uses your Telegram
            user account on Windows (no channel admin / bot required).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="self-start rounded border border-line bg-panel px-3 py-2 text-sm text-foreground transition hover:border-accent"
        >
          Refresh
        </button>
      </header>

      {error && (
        <p className="rounded border border-sell/40 bg-sell/10 px-3 py-2 text-sm text-sell">
          {error}
        </p>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Dry run", health ? (health.dryRun ? "ON" : "OFF") : "—"],
          ["Auto execute", health ? (health.autoExecute ? "ON" : "OFF") : "—"],
          ["Bridge secret", health?.hasBridgeSecret ? "Set" : "Missing"],
          ["Redis", health?.hasRedis ? "Connected" : "Memory only"],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded border border-line bg-panel/80 px-4 py-3"
          >
            <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
            <p className="mt-1 font-mono text-lg">{value}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded border border-line bg-panel/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-medium">Test parser</h2>
            <span className="text-xs text-muted">See SETUP.md for live listen</span>
          </div>
          <textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={12}
            className="w-full resize-y rounded border border-line bg-background/80 p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void runParseTest()}
            className="mt-3 rounded bg-accent px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Working…" : "Parse & queue"}
          </button>
          {testResult && (
            <pre className="mt-3 max-h-56 overflow-auto rounded border border-line bg-background/70 p-3 font-mono text-[11px] text-muted">
              {testResult}
            </pre>
          )}
        </div>

        <div className="rounded border border-line bg-panel/60 p-4">
          <h2 className="mb-3 text-lg font-medium">Recent signals</h2>
          {signals.length === 0 ? (
            <p className="text-sm text-muted">No signals yet.</p>
          ) : (
            <ul className="flex max-h-[28rem] flex-col gap-3 overflow-auto">
              {signals.map((s) => (
                <li
                  key={s.id}
                  className="rounded border border-line bg-background/50 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm">
                      {s.symbol}{" "}
                      <span
                        className={
                          s.side === "BUY" ? "text-buy" : "text-sell"
                        }
                      >
                        {s.side}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {new Date(s.receivedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted">
                    Entry {s.entryLow}–{s.entryHigh} · SL {s.stopLoss} · TP{" "}
                    {s.takeProfits.map((t) => t.price).join(" / ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded border border-line bg-panel/60 p-4">
        <h2 className="mb-3 text-lg font-medium">Trade queue</h2>
        {trades.length === 0 ? (
          <p className="text-sm text-muted">No trades queued.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Leg</th>
                  <th className="py-2 pr-3 font-medium">Side</th>
                  <th className="py-2 pr-3 font-medium">Symbol</th>
                  <th className="py-2 pr-3 font-medium">Entry</th>
                  <th className="py-2 pr-3 font-medium">SL</th>
                  <th className="py-2 pr-3 font-medium">Lots</th>
                  <th className="py-2 pr-3 font-medium">Ticket</th>
                  <th className="py-2 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.id} className="border-b border-line/60">
                    <td className="py-2.5 pr-3">
                      <StatusPill status={t.status} />
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-muted">
                      {t.leg ?? "—"}
                    </td>
                    <td
                      className={`py-2.5 pr-3 font-mono ${
                        t.side === "BUY" ? "text-buy" : "text-sell"
                      }`}
                    >
                      {t.side}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{t.symbol}</td>
                    <td className="py-2.5 pr-3 font-mono">{t.entryPrice}</td>
                    <td className="py-2.5 pr-3 font-mono">{t.stopLoss}</td>
                    <td className="py-2.5 pr-3 font-mono">{t.volume}</td>
                    <td className="py-2.5 pr-3 font-mono text-muted">
                      {t.mt5Ticket ?? t.error ?? "—"}
                    </td>
                    <td className="py-2.5 font-mono text-xs text-muted">
                      {new Date(t.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="border-t border-line pt-4 text-xs text-muted">
        Keep <code className="text-foreground">DRY_RUN=true</code> until live
        channel messages parse correctly. Full setup (no channel admin needed):{" "}
        <code className="text-foreground">SETUP.md</code> — run{" "}
        <code className="text-foreground">telegram_listener.py</code> and{" "}
        <code className="text-foreground">mt5_bridge.py</code> on Windows with
        MT5 logged in.
      </footer>
    </div>
  );
}
