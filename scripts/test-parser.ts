import assert from "node:assert/strict";
import {
  entryPriceFromZone,
  isTradingSignal,
  parseTradingSignal,
  primaryTakeProfit,
} from "../src/lib/parser";
import { lotSizeFromBalance } from "../src/lib/sizing";

/** Exact FOREX TRADEMASTERS BUY template from the channel */
const sampleBuy = `FOREX TRADEMASTERS 🇬🇧🇺🇸
📊 XAUUSD BUY SIGNAL

Entry Zone: 4060-4065
Stop Loss (SL): 4050

🎯 Take Profit Targets:
TP1: 4070
TP2: 4075
TP3: 4080
TP4: OPEN(4085)

⚠️ Ensure strict risk management and always protect your capital.`;

/** Exact FOREX TRADEMASTERS SELL template (entry listed high→low) */
const sampleSell = `FOREX TRADEMASTERS 🇬🇧 🇺🇸
📊 XAUUSD SELL SIGNAL

Entry Zone: 4077-4067
Stop Loss (SL): 4087

🎯 Take Profit Targets:
TP1: 4062
TP2: 4057
TP3: 4052
TP4: OPEN (4047)

⚠️ Ensure strict risk management and always protect your capital.`;

const sampleEnDash = `📊 XAUUSD BUY SIGNAL

Entry Zone: 4054–4064
Stop Loss (SL): 4044

🎯 Take Profit Targets:
TP1: 4069
TP2: 4074
TP3: 4079
TP4:OPEN (4084)

⚠️ Ensure strict risk management and always protect your capital.`;

const noise = "Good morning traders, market is volatile today.";
const almostSignal = `📊 XAUUSD BUY SIGNAL
Entry Zone: 4060-4065
Stop Loss (SL): 4050`; // missing Take Profit Targets — ignore

assert.equal(isTradingSignal(noise), false);
assert.equal(isTradingSignal(almostSignal), false);
assert.equal(isTradingSignal(sampleBuy), true);
assert.equal(isTradingSignal(sampleSell), true);

const a = parseTradingSignal(sampleBuy);
assert.equal(a.ok, true);
if (a.ok) {
  assert.equal(a.signal.symbol, "XAUUSD");
  assert.equal(a.signal.side, "BUY");
  assert.equal(a.signal.entryLow, 4060);
  assert.equal(a.signal.entryHigh, 4065);
  assert.equal(a.signal.stopLoss, 4050);
  assert.equal(a.signal.takeProfits.length, 4);
  assert.equal(a.signal.takeProfits[3]?.isOpen, true);
  assert.equal(a.signal.takeProfits[3]?.price, 4085);
  assert.equal(entryPriceFromZone(a.signal.entryHigh), 4064);
  assert.equal(primaryTakeProfit(a.signal.takeProfits)?.price, 4070);
}

const sell = parseTradingSignal(sampleSell);
assert.equal(sell.ok, true);
if (sell.ok) {
  assert.equal(sell.signal.side, "SELL");
  assert.equal(sell.signal.entryLow, 4067);
  assert.equal(sell.signal.entryHigh, 4077);
  assert.equal(sell.signal.stopLoss, 4087);
  assert.equal(sell.signal.takeProfits[0]?.price, 4062);
  assert.equal(sell.signal.takeProfits[3]?.isOpen, true);
  assert.equal(sell.signal.takeProfits[3]?.price, 4047);
  assert.equal(entryPriceFromZone(sell.signal.entryHigh), 4076);
  assert.equal(primaryTakeProfit(sell.signal.takeProfits)?.price, 4062);
}

const b = parseTradingSignal(sampleEnDash);
assert.equal(b.ok, true);
if (b.ok) {
  assert.equal(b.signal.entryLow, 4054);
  assert.equal(b.signal.entryHigh, 4064);
  assert.equal(b.signal.takeProfits[3]?.price, 4084);
  assert.equal(entryPriceFromZone(b.signal.entryHigh), 4063);
}

assert.equal(lotSizeFromBalance(99), null);
assert.equal(lotSizeFromBalance(100), 0.05);
assert.equal(lotSizeFromBalance(600), 0.1);

console.log("parser tests passed");
