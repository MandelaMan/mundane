import { ignoreReason, isTradingSignal, parseTradingSignal } from "./parser";
import type { TradingSignal } from "./types";

export type MessageVerdict =
  | "not_signal"
  | "signal_invalid"
  | "signal_queued"
  | "signal_skipped";

export interface ChannelMessageEvaluation {
  looksLikeSignal: boolean;
  verdict: MessageVerdict;
  reason: string | null;
  parsed: Omit<TradingSignal, "id" | "receivedAt" | "rawText"> | null;
}

export interface ChannelMessageRecord {
  text: string;
  receivedAt: string;
  sourceMessageId?: number;
  sourceChatId?: number | string;
  evaluation: ChannelMessageEvaluation;
  signalId?: string;
  skipped?: string | null;
}

/**
 * Evaluate a channel post. Only FOREX TRADEMASTERS BUY/SELL SIGNAL
 * templates are actionable; all other messages are not_signal.
 */
export function evaluateChannelText(text: string): ChannelMessageEvaluation {
  const looksLikeSignal = isTradingSignal(text);
  if (!looksLikeSignal) {
    return {
      looksLikeSignal: false,
      verdict: "not_signal",
      reason: ignoreReason(),
      parsed: null,
    };
  }

  const parsed = parseTradingSignal(text);
  if (!parsed.ok) {
    return {
      looksLikeSignal: true,
      verdict: "signal_invalid",
      reason: parsed.reason,
      parsed: null,
    };
  }

  const { rawText: _raw, ...rest } = parsed.signal;
  void _raw;
  return {
    looksLikeSignal: true,
    verdict: "signal_queued",
    reason: null,
    parsed: rest,
  };
}
