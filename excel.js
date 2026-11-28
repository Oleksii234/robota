// excel.js — імпорт і експорт у формат файлу РОБОТА.xlsx.
// Лист 1 = як у твоєму файлі: ДАТА | КМ | ГРОШІ | РАЗХОД, справа підсумки (F–H).
// Лист «Заправки» і лист «Тижні» додаються при експорті.

import { odometer } from './calc.js';

export const FUEL_SHEET = 'Заправки';
export const WEEK_SHEET = 'Тижні';

// Значення клітинки без формул/форматування.
export function cellVal(v) {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return v.result;
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text;
    if ('formula' in v || 'sharedFormula' in v) return null;
  }
  return v;
}

export function toNum(v) {
  v = cellVal(v);
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  // прибираємо пробіли, «Kč» тощо; кома = десяткова крапка
  const t = String(v).replace(/[^\d,.\-]/g, '').replace(',', '.');
  if (t === '' || t === '-' || t === '.') return null;
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
}

export function toISODate(v) {
  v = cellVal(v);
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // серійне число Excel
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  }
  if (typeof v === 'string') {
    const s = v.trim();
    const p2 = (x) => x.padStart(2, '0');
    const yy = (y) => (y.length === 2 ? '20' + y : y);
    // 24.09.2026, 24.9.26
    let m = s.match(/^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2}|\d{4})$/);
    if (m) return `${yy(m[3])}-${p2(m[2])}-${p2(m[1])}`;
    // 2026-09-24
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    // 9/24/2026 (американський формат Excel)
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    if (m) return `${yy(m[3])}-${p2(m[1])}-${p2(m[2])}`;
  }
  return null;
}

// Читає книгу Excel -> { days, fuels, hasFuelSheet }.
export function parseWorkbook(wb) {
  const ws = wb.worksheets.find((s) => s.name !== FUEL_SHEET && s.name !== WEEK_SHEET);
  const days = [];
  if (ws) {
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const date = toISODate(row.getCell(1).value);
      if (!date) return;
      const km = toNum(row.getCell(2).value);
      const money = toNum(row.getCell(3).value);
      const cons = toNum(row.getCell(4).value);
      if (km == null && money == null) return;
      days.push({ date, km: km || 0, money: money || 0, cons: cons || null });
    });
  }
  const fs = wb.getWorksheet(FUEL_SHEET);
  const fuels = [];
  if (fs) {
    fs.eachRow((row, i) => {
      if (i === 1) return;
      const date = toISODate(row.getCell(1).value);
      if (!date) return;
      const place = cellVal(row.getCell(5).value);
      fuels.push({
        date,
        liters: toNum(row.getCell(2).value) || 0,
        pricePerL: toNum(row.getCell(3).value) || 0,
        total: toNum(row.getCell(4).value) || 0,
        place: place == null ? '' : String(place),
        kmSince: toNum(row.getCell(6).value) || 0,
        cons: toNum(row.getCell(7).value) || null,
        odoReading: toNum(row.getCell(14).value) || null,
      });
    });
  }
  return { days, fuels, hasFuelSheet: !!fs };
}

// Текст, скопійований з Excel (виділив клітинки → «Копіювати»): рядки, колонки через Tab.
// Колонки як у файлі: ДАТА | КМ | ГРОШІ | РАЗХОД. Заголовок і зайві рядки пропускаються.
export function parsePasted(text) {
  const days = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = line.includes('\t') ? line.split('\t') : line.split(/;|\s{2,}/);
    const date = toISODate(cells[0]);
    if (!date) continue;
    const km = toNum(cells[1]);
    const money = toNum(cells[2]);
    const cons = toNum(cells[3]);
    if (km == null && money == null) continue;
    days.push({ date, km: km || 0, money: money || 0, cons: cons || null });
  }
  return days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function asDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function header(ws, titles) {
  const r = ws.getRow(1);
  titles.forEach((t, i) => { if (t) r.getCell(i + 1).value = t; });
  r.font = { bold: true };
}

// Створює книгу для експорту. ExcelJS передаємо ззовні (у браузері — глобальний, у тестах — з npm).
export function buildWorkbook(ExcelJS, state, a) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Робота';

  // --- Лист 1: точно як у твоєму файлі ---
  const ws = wb.addWorksheet('Лист1');
  header(ws, ['ДАТА', 'КМ', 'ГРОШІ', 'РАЗХОД', null, 'КМ', 'ГРОШІ', 'РАЗХОД']);
  const days = [...state.days].sort((x, y) => (x.date < y.date ? -1 : 1));
  days.forEach((d, i) => {
    const r = ws.getRow(i + 2);
    r.getCell(1).value = asDate(d.date);
    r.getCell(1).numFmt = 'dd.mm.yyyy';
    r.getCell(2).value = d.km;
    r.getCell(3).value = d.money;
    if (d.cons) r.getCell(4).value = d.cons;
  });
  const last = Math.max(100, days.length + 1);
  ws.getCell('F2').value = { formula: `SUM(B2:B${last})` };
  ws.getCell('G2').value = { formula: `SUM(C2:C${last})` };
  ws.getCell('H2').value = { formula: `AVERAGE(D2:D${last})` };
  ws.getColumn(1).width = 12;

  // --- Лист «Заправки» ---
  const fs = wb.addWorksheet(FUEL_SHEET);
  header(fs, ['ДАТА', 'ЛІТРИ', 'ЦІНА ЗА Л', 'СУМА', 'ДЕ', 'КМ ВІД МИНУЛОЇ', 'РОЗХІД (АВТО)',
    'РОЗХІД (МІЙ РОЗРАХУНОК)', 'РОБОЧІ КМ', 'ОСОБИСТІ КМ', 'БЕНЗИН НА РОБОТУ', 'БЕНЗИН ОСОБИСТО', 'ОДОМЕТР', 'ОДОМЕТР (ПРИЛАДКА)', 'ЦІНА ДЛЯ РОЗРАХУНКУ']);
  const odo = odometer(state.odo, state.fuels);
  a.intervals.forEach((it, i) => {
    const f = it.fuel;
    const r = fs.getRow(i + 2);
    r.getCell(1).value = asDate(f.date);
    r.getCell(1).numFmt = 'dd.mm.yyyy';
    r.getCell(2).value = f.liters || null;
    r.getCell(3).value = f.pricePerL || null;
    r.getCell(4).value = f.total || null;
    r.getCell(5).value = f.place || '';
    r.getCell(6).value = f.kmSince || null;
    r.getCell(7).value = f.cons || null;
    r.getCell(8).value = it.myCons != null ? Math.round(it.myCons * 10) / 10 : null;
    r.getCell(9).value = it.workKm;
    r.getCell(10).value = it.personalKm;
    r.getCell(11).value = it.workCost != null ? Math.round(it.workCost) : null;
    r.getCell(12).value = it.personalCost != null ? Math.round(it.personalCost) : null;
    r.getCell(13).value = odo && odo.at[f.id] != null ? odo.at[f.id] : null;
    r.getCell(14).value = f.odoReading || null;
    r.getCell(15).value = it.avgPrice != null ? Math.round(it.avgPrice * 100) / 100 : null;
  });
  fs.getColumn(1).width = 12;
  fs.getColumn(5).width = 24;

  // --- Лист «Тижні» ---
  const ww = wb.addWorksheet(WEEK_SHEET);
  header(ww, ['ПОНЕДІЛОК', 'НЕДІЛЯ', 'КМ', 'ЗАРОБІТОК', '% ФЛОТИЛІЇ', 'ФЛОТИЛІЯ', 'ПІСЛЯ %',
    'БЕНЗИН НА РОБОТУ', 'ЧИСТИЙ']);
  [...a.weeks].reverse().forEach((w, i) => {
    const r = ww.getRow(i + 2);
    r.getCell(1).value = asDate(w.start); r.getCell(1).numFmt = 'dd.mm.yyyy';
    r.getCell(2).value = asDate(w.end); r.getCell(2).numFmt = 'dd.mm.yyyy';
    r.getCell(3).value = w.km;
    r.getCell(4).value = w.gross;
    r.getCell(5).value = w.rate / 100; r.getCell(5).numFmt = '0%';
    r.getCell(6).value = Math.round(w.fee * 100) / 100;
    r.getCell(7).value = Math.round(w.afterFee * 100) / 100;
    r.getCell(8).value = Math.round(w.fuelWork);
    r.getCell(9).value = Math.round(w.net);
  });
  ww.getColumn(1).width = 12;
  ww.getColumn(2).width = 12;
  return wb;
}
