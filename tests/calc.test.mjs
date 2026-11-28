// Тести розрахунків: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calc.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('відсоток флотилії за сумою тижня', () => {
  assert.equal(C.fleetRate(0), 8);
  assert.equal(C.fleetRate(9999), 8);
  assert.equal(C.fleetRate(9999.99), 8);
  assert.equal(C.fleetRate(10000), 7);
  assert.equal(C.fleetRate(14999), 7);
  assert.equal(C.fleetRate(15000), 6);
  assert.equal(C.fleetRate(40000), 6);
  assert.deepEqual(C.nextTier(8000), { rate: 7, need: 2000 });
  assert.deepEqual(C.nextTier(12000), { rate: 6, need: 3000 });
  assert.equal(C.nextTier(16000), null);
});

test('тиждень з понеділка по неділю', () => {
  assert.equal(C.weekStart('2026-11-26'), '2026-11-23'); // четвер
  assert.equal(C.weekStart('2026-11-29'), '2026-11-23'); // неділя
  assert.equal(C.weekStart('2026-11-30'), '2026-11-30'); // понеділок
  assert.equal(C.weekStart('2026-11-23'), '2026-11-23');
  assert.equal(C.weekStart('2027-01-01'), '2026-12-28'); // через рік
});

test('процент береться з усієї суми тижня', () => {
  const a = C.analyze({ days: [
    { date: '2026-11-23', km: 100, money: 6000, cons: 8 },
    { date: '2026-11-25', km: 100, money: 6000, cons: 8 },
    { date: '2026-11-30', km: 50, money: 1000, cons: 8 },
  ], fuels: [] }, '2026-11-30');
  const w1 = a.weeks.find((w) => w.key === '2026-11-23');
  assert.equal(w1.rate, 7);
  near(w1.fee, 840);
  near(w1.afterFee, 11160);
  const w2 = a.weeks.find((w) => w.key === '2026-11-30');
  assert.equal(w2.rate, 8);
  near(w2.fee, 80);
  assert.equal(a.curWeek.key, '2026-11-30');
  // Без заправок бензин не віднімається, позначаємо що даних немає
  assert.equal(w1.noFuel, true);
  near(w1.net, w1.afterFee);
});

test('бензин: робоча і особиста частина між заправками', () => {
  const a = C.analyze({
    days: [
      { date: '2026-11-05', km: 100, money: 1000, cons: 8 },
      { date: '2026-11-08', km: 200, money: 2000, cons: 8 },
      { date: '2026-11-12', km: 50, money: 500, cons: 8 },
    ],
    fuels: [
      { date: '2026-11-01', liters: 40, pricePerL: 25, total: 1000, kmSince: 500, cons: 7.5, place: 'A' },
      { date: '2026-11-10', liters: 48, pricePerL: 25, total: 1200, kmSince: 600, cons: 7.6, place: 'B' },
    ],
  }, '2026-11-12');
  const b = a.intervals[1];
  near(b.costPerKm, 2);
  near(b.myCons, 8);
  assert.equal(b.workKm, 300);
  assert.equal(b.personalKm, 300);
  near(b.workCost, 600);
  near(b.personalCost, 600);
  const r = Object.fromEntries(a.rows.map((x) => [x.date, x]));
  near(r['2026-11-05'].fuelCost, 200);
  near(r['2026-11-08'].fuelCost, 400);
  assert.equal(r['2026-11-08'].fuelEstimated, false);
  // день після останньої заправки — оцінка за останньою ціною км
  near(r['2026-11-12'].fuelCost, 100);
  assert.equal(r['2026-11-12'].fuelEstimated, true);
  // чистий = гроші − % − бензин
  near(r['2026-11-05'].net, 1000 - 80 - 200);
  near(a.total.fuel.spent, 2200);
  near(a.total.fuel.myCons, (88 / 1100) * 100);
});

test('перша заправка охоплює лише стільки днів, скільки вміщає пробіг', () => {
  const a = C.analyze({
    days: [
      { date: '2026-10-20', km: 300, money: 3000, cons: 10 },
      { date: '2026-10-25', km: 300, money: 3000, cons: 8 },
      { date: '2026-10-30', km: 100, money: 1000, cons: 8 },
    ],
    fuels: [{ date: '2026-11-01', liters: 40, pricePerL: 25, total: 1000, kmSince: 500, cons: 8, place: '' }],
  }, '2026-11-01');
  assert.equal(a.intervals[0].from, '2026-10-20');
  assert.equal(a.intervals[0].workKm, 400);
  const r = Object.fromEntries(a.rows.map((x) => [x.date, x]));
  near(r['2026-10-25'].fuelCost, 600); // 300 км × 2 Kč
  assert.equal(r['2026-10-25'].fuelEstimated, false);
  // старий день — оцінка: 10 л/100 × 25 Kč/л = 2,5 Kč/км
  near(r['2026-10-20'].fuelCost, 750);
  assert.equal(r['2026-10-20'].fuelEstimated, true);
});

test('одометр додає пробіг заправок після вписаного значення', () => {
  const odo = { start: 200000, date: '2026-11-26', setAt: 1000 };
  const fuels = [
    { id: 'old', date: '2026-11-20', kmSince: 500 },          // до вписування — не рахується
    { id: 'same-old', date: '2026-11-26', kmSince: 300 },     // того ж дня, але раніше
    { id: 'a', date: '2026-11-26', kmSince: 100, ts: 2000 },  // того ж дня, пізніше
    { id: 'c', date: '2026-12-10', kmSince: 450 },
    { id: 'b', date: '2026-12-01', kmSince: 520 },
  ];
  const o = C.odometer(odo, fuels);
  assert.equal(o.current, 201070);
  assert.deepEqual(o.at, { a: 200100, b: 200620, c: 201070 });
  assert.equal(C.odometer(null, fuels), null);
  assert.equal(C.odometer(odo, []).current, 200000);
});

test('ціна бензину — середнє двох заправок', () => {
  const a = C.analyze({
    days: [
      { date: '2026-11-05', km: 100, money: 1000, cons: 8 },
      { date: '2026-11-12', km: 50, money: 500, cons: 8 },
    ],
    fuels: [
      { date: '2026-11-01', liters: 40, pricePerL: 36, total: 1440, kmSince: 500, cons: 8 },
      // ціна не вписана — рахується з суми: 1520 / 40 = 38
      { date: '2026-11-10', liters: 40, pricePerL: 0, total: 1520, kmSince: 500, cons: 8 },
    ],
  }, '2026-11-12');
  const b = a.intervals[1];
  near(b.prevPrice, 36);
  near(b.price, 38);
  near(b.avgPrice, 37);
  near(b.costPerKm, (40 * 37) / 500); // 2,96 Kč/км
  near(b.cost, 1480);
  const r = Object.fromEntries(a.rows.map((x) => [x.date, x]));
  near(r['2026-11-05'].fuelCost, 100 * 2.96);
  // після останньої заправки їдеш на її бензині: 8 л/100 × 38 Kč
  near(r['2026-11-12'].fuelCost, 50 * 0.08 * 38);
  assert.equal(r['2026-11-12'].fuelEstimated, true);
  // особисте = вартість інтервалу − робоча частина
  near(b.workCost + b.personalCost, 1480);
});

test('одометр з приладки перекриває розрахунок', () => {
  const odo = { start: 200000, date: '2026-11-01', setAt: 0 };
  const fuels = [
    { id: 'a', date: '2026-11-05', kmSince: 500 },
    { id: 'b', date: '2026-11-10', kmSince: 480, odoReading: 200990 },
    { id: 'c', date: '2026-11-15', kmSince: 300 },
  ];
  const o = C.odometer(odo, fuels);
  assert.deepEqual(o.at, { a: 200500, b: 200990, c: 201290 });
  assert.equal(o.prev.b, 200500);
  assert.equal(o.current, 201290);
  // без вписаного одометра — старт з першого показання приладки
  const o2 = C.odometer(null, fuels);
  assert.equal(o2.start, 200990);
  assert.deepEqual(o2.at, { b: 200990, c: 201290 });
  assert.equal(C.odometer(null, [{ id: 'x', date: '2026-11-01', kmSince: 5 }]), null);
});

test('порожні дані не ламають розрахунок', () => {
  const a = C.analyze({ days: [], fuels: [] }, '2026-11-26');
  assert.equal(a.total.gross, 0);
  assert.equal(a.curWeek.start, '2026-11-23');
  assert.equal(a.curWeek.end, '2026-11-29');
  assert.equal(a.total.fuel.myCons, null);
});
