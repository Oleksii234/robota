// Тест імпорту/експорту Excel. Потрібен пакет exceljs:
//   EXCELJS_DIR=<тека з node_modules> ROBOTA_XLSX=<копія твого файлу> node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseWorkbook, buildWorkbook } from '../excel.js';
import { analyze } from '../calc.js';

const dir = process.env.EXCELJS_DIR;
const ExcelJS = dir ? createRequire(path.join(dir, 'x.js'))('exceljs') : null;

test('експорт і повторний імпорт дають ті самі дані', { skip: !ExcelJS && 'немає EXCELJS_DIR' }, async () => {
  const state = {
    days: [
      { date: '2026-11-23', km: 100, money: 1500, cons: 8.5 },
      { date: '2026-11-24', km: 110, money: 1150, cons: 8.5 },
    ],
    fuels: [{ date: '2026-11-24', liters: 40, pricePerL: 36.9, total: 1476, kmSince: 480, cons: 8.4, place: 'Orlen Ostrava', odoReading: 201234 }],
  };
  const wb = buildWorkbook(ExcelJS, state, analyze(state, '2026-11-26'));
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  const back = parseWorkbook(wb2);
  assert.deepEqual(back.days, state.days);
  assert.equal(back.hasFuelSheet, true);
  assert.deepEqual(back.fuels, state.fuels);
  assert.equal(wb2.worksheets[0].getCell('F2').value.formula, 'SUM(B2:B100)');
});

const xlsx = process.env.ROBOTA_XLSX;
test('імпорт твого файлу РОБОТА.xlsx', { skip: !(ExcelJS && xlsx) && 'немає ROBOTA_XLSX' }, async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsx);
  const { days, hasFuelSheet } = parseWorkbook(wb);
  assert.ok(days.length > 0);
  for (const d of days) {
    assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d.km >= 0 && d.money >= 0);
  }
  if (process.env.ROBOTA_DAYS) assert.equal(days.length, Number(process.env.ROBOTA_DAYS));
  assert.equal(typeof hasFuelSheet, 'boolean');
});
