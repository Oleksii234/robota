// calc.js — усі розрахунки (чисті функції, без DOM), щоб їх можна було тестувати в Node.
// Дати зберігаємо як рядки 'YYYY-MM-DD'.

// Відсоток флотилії за договором: береться з УСІЄЇ суми тижня (пн 0:00 – нд 23:59).
export const TIERS = [
  { min: 15000, rate: 6 },
  { min: 10000, rate: 7 },
  { min: 0, rate: 8 },
];

export function fleetRate(weekGross) {
  for (const t of TIERS) if (weekGross >= t.min) return t.rate;
  return 8;
}

// Скільки ще треба заробити до меншого відсотка (або null, якщо вже 6 %).
export function nextTier(weekGross) {
  if (weekGross < 10000) return { rate: 7, need: 10000 - weekGross };
  if (weekGross < 15000) return { rate: 6, need: 15000 - weekGross };
  return null;
}

// ---------- дати ----------
export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function toISO(dt) {
  return dt.toISOString().slice(0, 10);
}
export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}
// Понеділок тижня, до якого належить дата.
export function weekStart(iso) {
  const d = parseISO(iso);
  const dow = (d.getUTCDay() + 6) % 7; // пн = 0 … нд = 6
  d.setUTCDate(d.getUTCDate() - dow);
  return toISO(d);
}
export function monthKey(iso) {
  return iso.slice(0, 7);
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

// ---------- бензин ----------
// Ціна літра заправки: вписана, або сума ÷ літри.
export function priceOf(f) {
  if (f.pricePerL > 0) return f.pricePerL;
  if (f.total > 0 && f.liters > 0) return f.total / f.liters;
  return null;
}

// Кожна заправка закриває інтервал (попередня заправка, ця заправка].
// У цьому інтервалі їдеш на бензині з попередньої заправки, а ця його доливає,
// тому ціна літра = середнє двох заправок (попередньої і цієї).
// Бензин інтервалу = літри цієї заправки × середня ціна; ÷ км = ціна 1 км.
// Літри / км × 100 = мій розрахунок розходу (якщо заправляєшся до повного).
export function fuelIntervals(fuels, days) {
  const s = [...fuels].sort(byDate);
  const d = [...days].sort(byDate);
  return s.map((f, i) => {
    let from = i ? s[i - 1].date : null;
    if (from === null && f.kmSince > 0) {
      // Для першої заправки початок невідомий: беремо стільки останніх робочих днів,
      // скільки вміщається в пробіг з бортового компʼютера.
      let sum = 0;
      for (let j = d.length - 1; j >= 0; j--) {
        if (d[j].date > f.date) continue;
        sum += num(d[j].km);
        if (sum > f.kmSince) { from = d[j].date; break; }
      }
    }
    const price = priceOf(f);
    const prevPrice = i ? priceOf(s[i - 1]) : null;
    const avgPrice = price != null && prevPrice != null ? (price + prevPrice) / 2 : (price ?? prevPrice);
    let costPerKm = null;
    if (f.kmSince > 0 && f.liters > 0 && avgPrice) costPerKm = (f.liters * avgPrice) / f.kmSince;
    else if (f.kmSince > 0 && f.total > 0) costPerKm = f.total / f.kmSince;
    const myCons = f.kmSince > 0 && f.liters > 0 ? (f.liters / f.kmSince) * 100 : null;
    // Після цієї заправки їдеш на її бензині: оцінка ціни 1 км = розхід × її ціна.
    const nextCpk = myCons != null && price ? (myCons / 100) * price : costPerKm;
    return { fuel: f, from, to: f.date, price, prevPrice, avgPrice, costPerKm,
      cost: costPerKm != null ? costPerKm * f.kmSince : null, nextCpk, myCons, workKm: 0 };
  });
}

function inInterval(iso, it) {
  return (it.from === null || iso > it.from) && iso <= it.to;
}

// Ціна 1 км для робочого дня. estimated = true, якщо це оцінка
// (день після останньої заправки або немає точних даних).
export function costPerKmFor(day, intervals, lastPrice) {
  const it = intervals.find((x) => inInterval(day.date, x));
  if (it && it.costPerKm != null) return { cpk: it.costPerKm, estimated: false };
  if (!it) {
    const after = intervals.length && day.date > intervals[intervals.length - 1].to;
    if (after) {
      for (let i = intervals.length - 1; i >= 0; i--)
        if (intervals[i].nextCpk != null) return { cpk: intervals[i].nextCpk, estimated: true };
    }
  }
  if (day.cons > 0 && lastPrice > 0) return { cpk: (day.cons / 100) * lastPrice, estimated: true };
  return { cpk: null, estimated: true };
}

function lastPricePerL(fuels) {
  const s = [...fuels].sort(byDate).reverse();
  for (const f of s) {
    if (f.pricePerL > 0) return f.pricePerL;
    if (f.total > 0 && f.liters > 0) return f.total / f.liters;
  }
  return 0;
}

// ---------- одометр ----------
// odo = { start, date, setAt }: показання, які ти вписав, і коли.
// Кожна наступна заправка додає свій пробіг «від минулої заправки».
// Якщо при заправці вписано одометр з приладки (odoReading) — беремо саме його.
export function odometer(odo, fuels) {
  const all = (fuels || []).filter((f) => f && f.date).sort((a, b) =>
    (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0)));
  const hasOdo = odo && odo.start >= 0;
  let list;
  let current;
  let start;
  let date;
  if (hasOdo) {
    const after = (f) => f.date > odo.date || (f.date === odo.date && (f.ts || 0) > (odo.setAt || 0));
    list = all.filter(after);
    current = start = odo.start;
    date = odo.date;
  } else {
    // Одометр не вписаний окремо — починаємо з першої заправки з показанням приладки.
    const i = all.findIndex((f) => f.odoReading > 0);
    if (i < 0) return null;
    list = all.slice(i);
    current = start = all[i].odoReading;
    date = all[i].date;
  }
  const at = {};
  const prev = {};
  for (const f of list) {
    prev[f.id] = current;
    current = f.odoReading > 0 ? f.odoReading : current + num(f.kmSince);
    at[f.id] = current;
  }
  return { start, date, current, at, prev };
}

function emptyAgg(key) {
  return { key, gross: 0, fee: 0, afterFee: 0, fuelWork: 0, net: 0, km: 0, count: 0,
    estimated: false, noFuel: false, consSum: 0, consKm: 0 };
}
function addRow(a, r) {
  a.gross += r.money; a.fee += r.fee; a.afterFee += r.afterFee;
  a.fuelWork += r.fuelCost; a.net += r.net; a.km += r.km; a.count++;
  if (r.fuelEstimated) a.estimated = true;
  if (r.noFuel) a.noFuel = true;
  if (r.cons > 0 && r.km > 0) { a.consSum += r.cons * r.km; a.consKm += r.km; }
}
function finishAgg(a) {
  a.carCons = a.consKm ? a.consSum / a.consKm : null;
  return a;
}

// Головна функція: усі підсумки по днях, тижнях, місяцях і за весь час.
export function analyze(state, today = todayISO()) {
  const days = (state.days || []).filter((d) => d && d.date).map((d) => ({
    ...d, km: num(d.km), money: num(d.money), cons: num(d.cons),
  })).sort(byDate);
  const fuels = (state.fuels || []).filter((f) => f && f.date).map((f) => ({
    ...f, liters: num(f.liters), pricePerL: num(f.pricePerL), total: num(f.total),
    kmSince: num(f.kmSince), cons: num(f.cons),
  })).sort(byDate);

  const intervals = fuelIntervals(fuels, days);
  const lastPrice = lastPricePerL(fuels);

  // Сума тижня -> відсоток флотилії для кожного дня цього тижня.
  const weekGross = new Map();
  for (const d of days) {
    const w = weekStart(d.date);
    weekGross.set(w, (weekGross.get(w) || 0) + d.money);
  }

  const rows = days.map((d) => {
    const week = weekStart(d.date);
    const rate = fleetRate(weekGross.get(week));
    const fee = (d.money * rate) / 100;
    const { cpk, estimated } = costPerKmFor(d, intervals, lastPrice);
    const fuelCost = cpk == null ? 0 : d.km * cpk;
    return { ...d, week, month: monthKey(d.date), rate, fee, afterFee: d.money - fee,
      fuelCost, fuelEstimated: cpk != null && estimated, noFuel: cpk == null,
      net: d.money - fee - fuelCost };
  });

  // Робочі та особисті км у кожному інтервалі між заправками.
  for (const r of rows) {
    const it = intervals.find((x) => inInterval(r.date, x));
    if (it) it.workKm += r.km;
  }
  for (const it of intervals) {
    const km = it.fuel.kmSince;
    it.personalKm = km > 0 ? Math.max(0, km - it.workKm) : null;
    it.share = km > 0 ? Math.min(1, it.workKm / km) : null;
    const cost = it.cost != null ? it.cost : it.fuel.total;
    it.workCost = it.share != null ? cost * it.share : null;
    it.personalCost = it.share != null ? cost - it.workCost : null;
  }

  const weeks = new Map();
  const months = new Map();
  const total = emptyAgg('all');
  for (const r of rows) {
    if (!weeks.has(r.week)) weeks.set(r.week, emptyAgg(r.week));
    if (!months.has(r.month)) months.set(r.month, emptyAgg(r.month));
    addRow(weeks.get(r.week), r);
    addRow(months.get(r.month), r);
    addRow(total, r);
  }
  for (const w of weeks.values()) {
    finishAgg(w);
    w.start = w.key;
    w.end = addDays(w.key, 6);
    w.rate = fleetRate(w.gross);
  }
  for (const m of months.values()) finishAgg(m);
  finishAgg(total);

  // Загальні дані по бензину.
  let liters = 0, spent = 0, kmCar = 0, litersWithKm = 0, carConsSum = 0, carConsKm = 0, personal = 0;
  for (const f of fuels) {
    liters += f.liters; spent += f.total;
    if (f.kmSince > 0) {
      kmCar += f.kmSince;
      if (f.liters > 0) litersWithKm += f.liters;
      if (f.cons > 0) { carConsSum += f.cons * f.kmSince; carConsKm += f.kmSince; }
    }
  }
  for (const it of intervals) if (it.personalCost != null) personal += it.personalCost;

  const kmWithLiters = fuels.filter((f) => f.kmSince > 0 && f.liters > 0).reduce((s, f) => s + f.kmSince, 0);
  total.fuel = {
    count: fuels.length,
    liters,
    spent,
    kmCar,
    personalCost: personal,
    personalKm: intervals.reduce((s, it) => s + (it.personalKm || 0), 0),
    myCons: kmWithLiters ? (litersWithKm / kmWithLiters) * 100 : null,
    carCons: carConsKm ? carConsSum / carConsKm : null,
    lastPrice,
  };

  const cw = weekStart(today);
  const curWeek = weeks.get(cw) || Object.assign(finishAgg(emptyAgg(cw)), {
    start: cw, end: addDays(cw, 6), rate: 8 });
  const cm = monthKey(today);
  const curMonth = months.get(cm) || finishAgg(emptyAgg(cm));

  return {
    rows,
    weeks: [...weeks.values()].sort((a, b) => (a.key < b.key ? 1 : -1)),
    months: [...months.values()].sort((a, b) => (a.key < b.key ? 1 : -1)),
    intervals,
    total,
    curWeek,
    curMonth,
    weekOpen: today <= curWeek.end,
  };
}
