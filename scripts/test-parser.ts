import assert from "node:assert/strict";
import {
  entryPriceFromZone,
  isTradingSignal,
  parseTradingSignal,
  primaryTakeProfit,
} from "../src/lib/parser";
import { lotSizeFromBalance } from "../src/lib/sizing";

const sampleBuy = `📊 XAUUSD BUY SIGNAL

Entry Zone: 4060-4065
Stop Loss (SL): 4050

🎯 Take Profit Targets:
TP1: 4070
TP2: 4075
TP3: 4080
TP4: OPEN(4085)

⚠️ Ensure strict risk management and always protect your capital.`;

const sampleSell = `📊 XAUUSD SELL SIGNAL

Entry Zone: 4100-4105
Stop Loss (SL): 4115

🎯 Take Profit Targets:
TP1: 4090
TP2: 4085
TP3: 4080
TP4: OPEN(4075)`;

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

assert.equal(isTradingSignal(noise), false);
assert.equal(isTradingSignal(sampleBuy), true);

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
  assert.equal(entryPriceFromZone(sell.signal.entryHigh), 4104);
  assert.equal(primaryTakeProfit(sell.signal.takeProfits)?.price, 4090);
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
assert.equal(lotSizeFromBalance(150), 0.05);
assert.equal(lotSizeFromBalance(200), 0.06);
assert.equal(lotSizeFromBalance(300), 0.07);
assert.equal(lotSizeFromBalance(400), 0.08);
assert.equal(lotSizeFromBalance(500), 0.09);
assert.equal(lotSizeFromBalance(600), 0.1);
assert.equal(lotSizeFromBalance(2500), 0.1);

console.log("parser tests passed");
