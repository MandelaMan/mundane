"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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
  takeProfits?: TakeProfit[];
  volume: number;
  leg?: number;
  status: string;
  mt5Ticket?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

interface ComponentStatus {
  online: boolean;
  lastSeenAt: string | null;
  dryRun?: boolean | null;
  detail?: string | null;
}

interface Health {
  mode: "live" | "dry_run";
  dryRun: boolean;
  autoExecute: boolean;
  tradesPerSignal: number;
  maxOpenTrades: number;
  allowedSymbols: string[];
  hasRedis: boolean;
  hasBridgeSecret: boolean;
  counts: {
    signals: number;
    pending: number;
    submitted: number;
    partial: number;
    closing: number;
    filled: number;
    failed: number;
    skipped: number;
    openish: number;
  };
  latestSignalAt: string | null;
  bridge: ComponentStatus;
  listener: ComponentStatus;
}

interface ChannelLatest {
  text: string;
  receivedAt: string;
  sourceMessageId?: number;
  evaluation: {
    looksLikeSignal: boolean;
    verdict: string;
    reason: string | null;
    parsed: {
      symbol: string;
      side: string;
      entryLow: number;
      entryHigh: number;
      stopLoss: number;
      takeProfits: TakeProfit[];
    } | null;
  };
  signalId?: string;
  skipped?: string | null;
}

type Tab = "monitor" | "manual";

const SAMPLE = `📊 XAUUSD BUY SIGNAL

Entry Zone: 4060-4065
Stop Loss (SL): 4050

🎯 Take Profit Targets:
TP1: 4070
TP2: 4075
TP3: 4080
TP4: OPEN(4085)

⚠️ Ensure strict risk management and always protect your capital.`;

function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "never";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  if (ms < 5_000) return "just now";
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return new Date(iso).toLocaleString();
}

function StatusPill({ status }: { status: string }) {
  const color =
    status === "submitted" || status === "filled"
      ? "text-buy border-buy/40 bg-buy/10"
      : status === "failed"
        ? "text-sell border-sell/40 bg-sell/10"
        : status === "pending" || status === "closing"
          ? "text-accent border-accent/40 bg-accent/10"
          : "text-warn border-warn/40 bg-warn/10";
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 font-mono text-xs uppercase tracking-wide ${color}`}
    >
      {status}
    </span>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${
        on ? "bg-buy shadow-[0_0_8px_var(--buy)]" : "bg-sell/80"
      }`}
      aria-hidden
    />
  );
}

function verdictStyle(verdict: string): string {
  switch (verdict) {
    case "signal_queued":
      return "border-buy/40 bg-buy/10 text-buy";
    case "signal_skipped":
      return "border-warn/40 bg-warn/10 text-warn";
    case "signal_invalid":
      return "border-sell/40 bg-sell/10 text-sell";
    default:
      return "border-line bg-background/50 text-muted";
  }
}

function verdictLabel(verdict: string): string {
  switch (verdict) {
    case "signal_queued":
      return "FOREX TRADEMASTERS signal — queued";
    case "signal_skipped":
      return "FOREX TRADEMASTERS signal — skipped";
    case "signal_invalid":
      return "Looks like signal — parse failed";
    case "not_signal":
      return "Ignored — not a FOREX TRADEMASTERS BUY/SELL SIGNAL";
    default:
      return verdict;
  }
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("monitor");
  const [signals, setSignals] = useState<Signal[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [latest, setLatest] = useState<ChannelLatest | null>(null);
  const [testText, setTestText] = useState(SAMPLE);
  const [testResult, setTestResult] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, t, h, c] = await Promise.all([
        fetch("/api/signals").then((r) => r.json()),
        fetch("/api/trades").then((r) => r.json()),
        fetch("/api/health").then((r) => r.json()),
        fetch("/api/channel/latest").then((r) => r.json()),
      ]);
      setSignals(s.signals ?? []);
      setTrades(t.trades ?? []);
      setHealth(h);
      setLatest(c.latest ?? null);
      setLastRefresh(new Date().toISOString());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 4000);
    return () => clearInterval(id);
  }, [refresh]);

  const filteredTrades = useMemo(() => {
    if (statusFilter === "all") return trades;
    return trades.filter((t) => t.status === statusFilter);
  }, [trades, statusFilter]);

  const live = health && !health.dryRun;
  const systemsOk =
    Boolean(health?.listener.online) && Boolean(health?.bridge.online);

  async function runParseTest() {
    setBusy(true);
    setTestResult("");
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: testText }),
      });
      const raw = await res.text();
      let data: unknown = raw;
      try {
        data = raw ? JSON.parse(raw) : { ok: false, error: "Empty response" };
      } catch {
        data = {
          ok: false,
          error: `Non-JSON response (HTTP ${res.status})`,
          body: raw.slice(0, 500),
        };
      }
      setTestResult(JSON.stringify(data, null, 2));
      await refresh();
    } catch (e) {
      setTestResult(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 py-8 sm:px-8">
      <header className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
            Signal copier
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Mundane
          </h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Live status, latest channel message, and trade queue.
          </p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <div
            className={`rounded border px-3 py-2 font-mono text-sm font-medium ${
              live
                ? "border-buy/50 bg-buy/10 text-buy"
                : "border-warn/50 bg-warn/10 text-warn"
            }`}
          >
            {live ? "● LIVE TRADING" : "○ DRY RUN"}
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded border border-line bg-panel px-3 py-2 text-sm text-foreground transition hover:border-accent"
          >
            Refresh
            {lastRefresh ? (
              <span className="ml-2 text-xs text-muted">
                {relativeTime(lastRefresh)}
              </span>
            ) : null}
          </button>
        </div>
      </header>

      <nav className="flex gap-1 border-b border-line">
        {(
          [
            ["monitor", "Monitor"],
            ["manual", "Manual test"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm transition ${
              tab === id
                ? "border-accent text-foreground"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && (
        <p className="rounded border border-sell/40 bg-sell/10 px-3 py-2 text-sm text-sell">
          {error}
        </p>
      )}

      {tab === "monitor" && (
        <>
          {health && live && !systemsOk && (
            <p className="rounded border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
              Live mode is on, but listener or bridge looks offline. Check the
              Windows scripts / MT5.
            </p>
          )}

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-line bg-panel/80 px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-muted">Mode</p>
              <p
                className={`mt-1 font-mono text-lg ${
                  live ? "text-buy" : "text-warn"
                }`}
              >
                {live ? "LIVE" : "DRY RUN"}
              </p>
              <p className="mt-1 text-xs text-muted">
                Auto execute {health?.autoExecute ? "on" : "off"} ·{" "}
                {health?.tradesPerSignal ?? "—"} legs / signal
              </p>
            </div>

            <div className="rounded border border-line bg-panel/80 px-4 py-3">
              <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
                <Dot on={Boolean(health?.listener.online)} /> Telegram listener
              </p>
              <p className="font-mono text-lg">
                {health?.listener.online ? "Online" : "Offline"}
              </p>
              <p className="mt-1 text-xs text-muted">
                Seen {relativeTime(health?.listener.lastSeenAt)}
              </p>
            </div>

            <div className="rounded border border-line bg-panel/80 px-4 py-3">
              <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
                <Dot on={Boolean(health?.bridge.online)} /> MT5 bridge
              </p>
              <p className="font-mono text-lg">
                {health?.bridge.online ? "Online" : "Offline"}
              </p>
              <p className="mt-1 text-xs text-muted">
                Seen {relativeTime(health?.bridge.lastSeenAt)}
                {health?.bridge.detail ? ` · ${health.bridge.detail}` : ""}
              </p>
            </div>

            <div className="rounded border border-line bg-panel/80 px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-muted">Queue</p>
              <p className="mt-1 font-mono text-lg">
                {health?.counts.openish ?? 0}{" "}
                <span className="text-sm text-muted">open</span>
              </p>
              <p className="mt-1 text-xs text-muted">
                {health?.counts.pending ?? 0} pending ·{" "}
                {health?.counts.submitted ?? 0} submitted ·{" "}
                {health?.counts.closing ?? 0} closing ·{" "}
                {health?.counts.failed ?? 0} failed
              </p>
            </div>
          </section>

          <section className="rounded border border-line bg-panel/60 p-4">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-lg font-medium">Latest channel message</h2>
              <span className="font-mono text-[11px] text-muted">
                {latest
                  ? `msg ${latest.sourceMessageId ?? "—"} · ${relativeTime(latest.receivedAt)}`
                  : "Waiting for listener…"}
              </span>
            </div>

            {!latest ? (
              <p className="text-sm text-muted">
                No channel message received yet. Restart{" "}
                <code className="text-foreground">telegram_listener.py</code>{" "}
                after deploy so every post is reported here.
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted">
                    Raw text
                  </p>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded border border-line bg-background/70 p-3 font-mono text-xs leading-relaxed text-foreground">
                    {latest.text}
                  </pre>
                </div>
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted">
                    Evaluation
                  </p>
                  <div
                    className={`mb-3 rounded border px-3 py-2 font-mono text-sm ${verdictStyle(
                      latest.evaluation.verdict
                    )}`}
                  >
                    {verdictLabel(latest.evaluation.verdict)}
                  </div>
                  {latest.evaluation.reason && (
                    <p className="mb-3 text-sm text-muted">
                      {latest.evaluation.reason}
                    </p>
                  )}
                  {latest.evaluation.parsed && (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-xs">
                      <div>
                        <dt className="text-muted">Symbol</dt>
                        <dd>{latest.evaluation.parsed.symbol}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">Side</dt>
                        <dd
                          className={
                            latest.evaluation.parsed.side === "BUY"
                              ? "text-buy"
                              : "text-sell"
                          }
                        >
                          {latest.evaluation.parsed.side}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Entry zone</dt>
                        <dd>
                          {latest.evaluation.parsed.entryLow}–
                          {latest.evaluation.parsed.entryHigh}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Stop loss</dt>
                        <dd>{latest.evaluation.parsed.stopLoss}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted">Take profits</dt>
                        <dd>
                          {latest.evaluation.parsed.takeProfits
                            .map(
                              (tp) =>
                                `TP${tp.level}:${tp.price}${tp.isOpen ? " OPEN" : ""}`
                            )
                            .join(" · ")}
                        </dd>
                      </div>
                      {latest.signalId && (
                        <div className="col-span-2">
                          <dt className="text-muted">Signal id</dt>
                          <dd className="truncate">{latest.signalId}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                  {!latest.evaluation.parsed && !latest.evaluation.reason && (
                    <p className="text-sm text-muted">
                      Channel chatter — ignored for trading.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded border border-line bg-panel/60 p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-medium">Recent signals</h2>
                <span className="font-mono text-[11px] text-muted">
                  Latest {relativeTime(health?.latestSignalAt)}
                </span>
              </div>
              {signals.length === 0 ? (
                <p className="text-sm text-muted">No signals yet.</p>
              ) : (
                <ul className="flex max-h-48 flex-col gap-2 overflow-auto sm:max-h-56">
                  {signals.slice(0, 8).map((s) => (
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
                          {relativeTime(s.receivedAt)}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted">
                        Zone {s.entryLow}–{s.entryHigh} · SL {s.stopLoss} · TP1{" "}
                        {s.takeProfits.find((t) => t.level === 1)?.price ?? "—"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded border border-line bg-panel/60 p-4">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-lg font-medium">Trade queue</h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    "all",
                    "pending",
                    "submitted",
                    "closing",
                    "failed",
                    "skipped",
                    "filled",
                  ] as const
                ).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`rounded border px-2 py-1 font-mono text-[11px] uppercase tracking-wide transition ${
                      statusFilter === key
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line text-muted hover:border-accent/50"
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>
            {filteredTrades.length === 0 ? (
              <p className="text-sm text-muted">No trades in this filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">Leg</th>
                      <th className="py-2 pr-3 font-medium">Side</th>
                      <th className="py-2 pr-3 font-medium">Symbol</th>
                      <th className="py-2 pr-3 font-medium">Entry</th>
                      <th className="py-2 pr-3 font-medium">SL / TP1</th>
                      <th className="py-2 pr-3 font-medium">Lots</th>
                      <th className="py-2 pr-3 font-medium">Ticket / error</th>
                      <th className="py-2 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrades.map((t) => (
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
                        <td className="py-2.5 pr-3 font-mono text-xs">
                          {t.stopLoss} / {t.takeProfits?.[0]?.price ?? "—"}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          {t.volume || "—"}
                        </td>
                        <td
                          className="max-w-[12rem] truncate py-2.5 pr-3 font-mono text-xs text-muted"
                          title={t.error ?? String(t.mt5Ticket ?? "")}
                        >
                          {t.mt5Ticket ?? t.error ?? "—"}
                        </td>
                        <td className="py-2.5 font-mono text-xs text-muted">
                          {relativeTime(t.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {tab === "manual" && (
        <section className="rounded border border-line bg-panel/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-medium">Manual test</h2>
            <span className="text-xs text-muted">
              {live ? "Queues real pending trades" : "Safe dry-run queue"}
            </span>
          </div>
          <p className="mb-3 text-sm text-muted">
            Paste a signal to verify parsing without waiting for the channel.
          </p>
          <textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={14}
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
        </section>
      )}

      <footer className="border-t border-line pt-4 text-xs text-muted">
        Redis {health?.hasRedis ? "connected" : "missing"} · Bridge secret{" "}
        {health?.hasBridgeSecret ? "set" : "missing"} · Symbols{" "}
        {health?.allowedSymbols?.join(", ") ?? "—"}
      </footer>
    </div>
  );
}
