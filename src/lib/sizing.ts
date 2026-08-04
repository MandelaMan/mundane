/**
 * Balance-tier lot size for each of the 4 legs opened per signal.
 *
 *   balance >= 600 → 0.10
 *   balance >= 500 → 0.09
 *   balance >= 400 → 0.08
 *   balance >= 300 → 0.07
 *   balance >= 200 → 0.06
 *   balance >= 100 → 0.05
 *   balance < 100  → null (skip)
 */
export function lotSizeFromBalance(balance: number): number | null {
  if (!Number.isFinite(balance) || balance < 100) return null;
  if (balance >= 600) return 0.1;
  if (balance >= 500) return 0.09;
  if (balance >= 400) return 0.08;
  if (balance >= 300) return 0.07;
  if (balance >= 200) return 0.06;
  return 0.05;
}

/** How many identical MT5 orders to open per parsed signal. */
export const TRADES_PER_SIGNAL_DEFAULT = 4;
