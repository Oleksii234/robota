// Тест вставки скопійованих з Excel клітинок.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePasted } from '../excel.js';

test('вставка з Excel: заголовок, коми, різні формати дат', () => {
  const text = [
    'ДАТА\tКМ\tГРОШІ\tРАЗХОД\t\tКМ\tГРОШІ\tРАЗХОД',
    '24.09.2026\t115\t1900\t8,5\t\t2639\t35850\t8,5',
    '28.9.26\t172\t2 500 Kč\t7,6',
    '10/2/2026\t65\t800\t7.7',
    '',
    '\t\t\t',
    'Разом\t2639\t35850\t',
  ].join('\r\n');
  assert.deepEqual(parsePasted(text), [
    { date: '2026-09-24', km: 115, money: 1900, cons: 8.5 },
    { date: '2026-09-28', km: 172, money: 2500, cons: 7.6 },
    { date: '2026-10-02', km: 65, money: 800, cons: 7.7 },
  ]);
});

test('порожня вставка', () => {
  assert.deepEqual(parsePasted(''), []);
  assert.deepEqual(parsePasted('просто текст'), []);
});
