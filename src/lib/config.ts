import { TRADES_PER_SIGNAL_DEFAULT } from "./sizing";
import type { AppConfig } from "./types";

function envBool(key: string, fallback: boolean): boolean {
  const value = process.env[key];
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function envNumber(key: string, fallback: number): number {
  const value = process.env[key];
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function getConfig(): AppConfig {
  const symbols = (process.env.ALLOWED_SYMBOLS ?? "XAUUSD")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const tradesPerSignal = Math.max(
    1,
    Math.floor(envNumber("TRADES_PER_SIGNAL", TRADES_PER_SIGNAL_DEFAULT))
  );

  return {
    lotSize: envNumber("DEFAULT_LOT_SIZE", 0),
    // Default leaves room for 3 signals × 4 legs
    maxOpenTrades: envNumber("MAX_OPEN_TRADES", tradesPerSignal * 3),
    tradesPerSignal,
    autoExecute: envBool("AUTO_EXECUTE", true),
    allowedSymbols: symbols,
    dryRun: envBool("DRY_RUN", true),
  };
}

export function getTelegramToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN is not set");
  }
  return token;
}

export function getWebhookSecret(): string | undefined {
  return process.env.TELEGRAM_WEBHOOK_SECRET;
}

export function getBridgeSecret(): string {
  return process.env.BRIDGE_API_SECRET ?? "";
}

export function requireBridgeAuth(header: string | null): boolean {
  const secret = getBridgeSecret();
  if (!secret) return true; // local/dev without secret
  return header === `Bearer ${secret}`;
}
