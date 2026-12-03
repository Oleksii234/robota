// app.js — інтерфейс. Дані зберігаються тільки на телефоні (localStorage).
import * as C from './calc.js';
import { parseWorkbook, buildWorkbook, parsePasted } from './excel.js';

const KEY = 'robota.v1';
const $ = (s) => document.querySelector(s);
const main = $('#main');
const overlay = $('#overlay');
const sheet = $('#sheet');

// ---------- дані ----------
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.days)) return { days: s.days, fuels: s.fuels || [], odo: s.odo || null };
  } catch { /* пошкоджені дані — почнемо з нуля */ }
  return { days: [], fuels: [], odo: null };
}
let state = load();
function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Просимо браузер не видаляти дані автоматично.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- формат ----------
const nf0 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
const kc = (n) => (n == null || !isFinite(n) ? '—' : nf0.format(Math.round(n)) + ' Kč');
const km = (n) => (n == null || !isFinite(n) ? '—' : nf0.format(Math.round(n)) + ' км');
const l100 = (n) => (n == null || !isFinite(n) || n <= 0 ? '—' : nf1.format(n) + ' л/100');
const DOW = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень',
  'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
function dmy(iso, year = false) {
  const [y, m, d] = iso.split('-');
  return year ? `${d}.${m}.${y}` : `${d}.${m}`;
}
const dow = (iso) => DOW[C.parseISO(iso).getUTCDay()];
const monthName = (key) => {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function parseNum(s) {
  if (s == null) return null;
  const t = String(s).trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return isFinite(n) ? n : NaN;
}
const showNum = (n) => (n == null ? '' : String(n).replace('.', ','));

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------- екрани ----------
let tab = 'home';
const TITLES = { home: 'Робота', days: 'Робочі дні', fuels: 'Заправки', more: 'За весь час' };

function render() {
  const a = C.analyze(state, C.todayISO());
  main.innerHTML = VIEWS[tab](a);
  $('#title').textContent = TITLES[tab];
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
}

function fuelLine(agg) {
  if (!agg.count) return `<div class="row"><span>Бензин на роботу</span><span class="muted">—</span></div>`;
  if (agg.noFuel && agg.fuelWork === 0) return `<div class="row"><span>Бензин на роботу</span><span class="muted">немає заправок</span></div>`;
  const approx = agg.estimated || agg.noFuel ? '≈ ' : '';
  return `<div class="row"><span>Бензин на роботу</span><span class="minus">${approx}−${kc(agg.fuelWork)}</span></div>`;
}

// Чиста сума тижня для списку: ≈ — є оцінка бензину; без заправок — тільки після %.
function netText(w) {
  if (w.noFuel && !w.fuelWork) return `${kc(w.afterFee)}<span class="muted small"> без бенз.</span>`;
  return (w.estimated || w.noFuel ? '≈ ' : '') + kc(w.net);
}

function moneyRows(agg, rateLabel) {
  return `
    <div class="row"><span>Заробіток</span><span>${kc(agg.gross)}</span></div>
    <div class="row"><span>Флотилія ${rateLabel}</span><span class="minus">−${kc(agg.fee)}</span></div>
    <div class="row"><span>Після %</span><span>${kc(agg.afterFee)}</span></div>
    ${fuelLine(agg)}
    <div class="row total"><span>Чистими (мінус % і бензин)</span><span>${agg.noFuel && !agg.fuelWork ? '<span class="muted">додай заправку</span>' : (agg.estimated || agg.noFuel ? '≈ ' : '') + kc(agg.net)}</span></div>`;
}

const VIEWS = {
  home(a) {
    const w = a.curWeek;
    const m = a.curMonth;
    const nt = C.nextTier(w.gross);
    const hint = nt
      ? `До ${nt.rate} % флотилії цього тижня: ще <b>${kc(nt.need)}</b>`
      : `Цього тижня найменший відсоток — 6 %`;
    const empty = !state.days.length ? `
      <section class="card empty">
        <p><b>Ще немає записів.</b><br><span class="muted">Можна підтягнути твій файл РОБОТА.xlsx із OneDrive.</span></p>
        <div class="stack">
          <button class="btn primary wide" data-act="paste">📋 Вставити з Excel</button>
          <button class="btn wide" data-act="import">📥 Імпорт файлу .xlsx</button>
        </div>
      </section>` : '';
    return `
      <div class="actions">
        <button class="btn primary big" data-act="add-day">＋ Робочий день</button>
        <button class="btn big" data-act="add-fuel">⛽ Заправка</button>
      </div>
      ${empty}
      <section class="card">
        <h2>Цей тиждень <span class="muted">${dmy(w.start)} – ${dmy(w.end)}</span></h2>
        <div class="big">${kc(w.afterFee)}</div>
        <div class="big-label">після відсотка флотилії</div>
        <div class="rows">
          ${moneyRows(w, `(${w.rate} %)`)}
          <div class="row"><span>Проїхав по роботі</span><span>${km(w.km)} · ${w.count} дн.</span></div>
        </div>
        <div class="hint">${hint}${a.weekOpen ? '<br><span class="muted small">Тиждень ще не закінчився (до нд 23:59) — % може змінитися.</span>' : ''}</div>
      </section>
      <section class="card">
        <h2>Місяць <span class="muted">${monthName(m.key)}</span></h2>
        <div class="big">${kc(m.afterFee)}</div>
        <div class="big-label">після відсотка флотилії</div>
        <div class="rows">
          ${moneyRows(m, '')}
          <div class="row"><span>Проїхав по роботі</span><span>${km(m.km)} · ${m.count} дн.</span></div>
          <div class="row"><span>Розхід (авто)</span><span>${l100(m.carCons)}</span></div>
        </div>
      </section>`;
  },

  days(a) {
    if (!a.rows.length) return `<section class="card empty"><p class="muted">Записів ще немає.</p>
      <button class="btn primary wide" data-act="add-day">＋ Робочий день</button></section>`;
    const byWeek = new Map();
    for (const r of [...a.rows].reverse()) {
      if (!byWeek.has(r.week)) byWeek.set(r.week, []);
      byWeek.get(r.week).push(r);
    }
    let html = `<div class="actions" style="grid-template-columns:1fr"><button class="btn primary big" data-act="add-day">＋ Робочий день</button></div>`;
    for (const w of a.weeks) {
      const list = byWeek.get(w.key) || [];
      html += `<section class="card">
        <div class="wk-head"><b>${dmy(w.start)} – ${dmy(w.end, true)}</b><span class="pill">${w.rate} %</span></div>
        <div class="row small"><span>${kc(w.gross)} − ${kc(w.fee)}</span><span><b>${kc(w.afterFee)}</b> після %</span></div>
        <div class="row small"><span>${km(w.km)}</span><span>${w.noFuel && !w.fuelWork
          ? '<span class="muted">мінус бензин: додай заправку</span>'
          : `мінус бензин: <b>${w.estimated || w.noFuel ? '≈ ' : ''}${kc(w.net)}</b>`}</span></div>
        <div class="list" style="margin-top:6px">
          ${list.map((r) => `
            <button class="item" data-edit-day="${esc(r.id)}">
              <span class="t">${dow(r.date)}, ${dmy(r.date)}</span><span class="r">${kc(r.money)}</span>
              <span class="s">${km(r.km)} · ${l100(r.cons)}</span><span class="s r">−${r.rate} % = ${kc(r.afterFee)}</span>
            </button>`).join('')}
        </div>
      </section>`;
    }
    return html;
  },

  fuels(a) {
    const f = a.total.fuel;
    const odo = C.odometer(state.odo, state.fuels);
    let html = `<div class="actions" style="grid-template-columns:1fr"><button class="btn primary big" data-act="add-fuel">⛽ Заправка</button></div>`;
    html += odo
      ? `<section class="card"><h2>Одометр <button class="btn small" style="padding:6px 12px" data-act="odo">Змінити</button></h2>
          <div class="big">${km(odo.current)}</div>
          <div class="big-label" style="margin-bottom:0">від ${km(odo.start)} (${dmy(odo.date, true)}): додаю пробіг кожної заправки, а якщо вписав одометр з приладки — беру його</div></section>`
      : `<section class="card"><h2>Одометр</h2>
          <p class="muted small" style="margin:0 0 10px">Впиши, скільки зараз на одометрі — після кожної заправки додаватиму пробіг автоматично.</p>
          <button class="btn wide" data-act="odo">Вписати одометр</button></section>`;
    if (!a.intervals.length) return html + `<section class="card empty"><p class="muted">Заправок ще немає.<br>Після заправки впиши: скільки заплатив, літри, де, а також пробіг і розхід з бортового компʼютера від минулої заправки.</p></section>`;
    html += `<section class="card"><h2>Підсумок</h2><div class="rows">
      <div class="row"><span>Витрачено на бензин</span><span>${kc(f.spent)}</span></div>
      <div class="row"><span>Залито</span><span>${nf1.format(f.liters)} л</span></div>
      <div class="row"><span>Розхід за авто</span><span>${l100(f.carCons)}</span></div>
      <div class="row"><span>Розхід за моїм розрахунком</span><span>${l100(f.myCons)}</span></div>
    </div></section>`;
    html += `<section class="card"><div class="list">`;
    for (const it of [...a.intervals].reverse()) {
      const x = it.fuel;
      const price = x.pricePerL || (x.total && x.liters ? x.total / x.liters : 0);
      const split = it.share != null
        ? `робота ${km(it.workKm)} (${kc(it.workCost)}) · особисто ${km(it.personalKm)} (${kc(it.personalCost)})`
        : 'впиши пробіг від минулої заправки, щоб поділити на роботу/особисте';
      const warn = it.share != null && it.workKm > x.kmSince
        ? `<span class="s warn" style="grid-column:1/-1">⚠ робочих км (${km(it.workKm)}) більше, ніж пробіг з авто — перевір цифри</span>` : '';
      html += `<button class="item" data-edit-fuel="${esc(x.id)}">
        <span class="t">${dmy(x.date, true)}${x.place ? ' · ' + esc(x.place) : ''}</span><span class="r">${kc(x.total)}</span>
        <span class="s">${x.liters ? nf2.format(x.liters) + ' л' : '—'}${price ? ' · ' + nf2.format(price) + ' Kč/л' : ''}${x.kmSince ? ' · ' + km(x.kmSince) : ''}</span>
        <span class="s r">авто ${l100(x.cons)} · мій ${l100(it.myCons)}</span>
        ${odo && odo.at[x.id] != null ? `<span class="s" style="grid-column:1/-1">одометр ${x.odoReading ? '(приладка)' : '(розрахунок)'}: ${km(odo.at[x.id])}</span>` : ''}
        ${it.prevPrice != null && it.price != null ? `<span class="s" style="grid-column:1/-1">ціна для розрахунку: (${nf2.format(it.prevPrice)} + ${nf2.format(it.price)}) / 2 = <b>${nf2.format(it.avgPrice)} Kč/л</b>${it.cost != null ? ' → бензин ' + kc(it.cost) : ''}</span>` : ''}
        <span class="s" style="grid-column:1/-1">${split}</span>${warn}
      </button>`;
    }
    return html + `</div></section>`;
  },

  more(a) {
    const t = a.total;
    const f = t.fuel;
    const first = a.rows.length ? dmy(a.rows[0].date, true) : '—';
    return `
      <section class="card">
        <h2>Робота <span class="muted">з ${first}</span></h2>
        <div class="rows">
          <div class="row"><span>Робочих днів</span><span>${t.count}</span></div>
          <div class="row"><span>Проїхав по роботі</span><span>${km(t.km)}</span></div>
          ${moneyRows(t, '')}
          <div class="row"><span>Розхід (авто, по днях)</span><span>${l100(t.carCons)}</span></div>
        </div>
      </section>
      ${a.weeks.length ? `<section class="card">
        <h2>По тижнях <span class="muted">чистими</span></h2>
        <div class="list">
          ${a.weeks.map((w) => `
            <button class="item" data-week="${esc(w.key)}">
              <span class="t">${dmy(w.start)} – ${dmy(w.end, true)}</span><span class="r">${netText(w)} ›</span>
              <span class="s">${w.count} дн. · ${km(w.km)} · ${w.rate} %</span><span class="s r">заробив ${kc(w.gross)}</span>
            </button>`).join('')}
        </div>
        <p class="muted small" style="margin:8px 0 0">Чистими = заробіток − % флотилії − бензин на роботу. Натисни на тиждень, щоб побачити деталі.</p>
      </section>` : ''}
      <section class="card">
        <h2>Бензин і машина</h2>
        <div class="rows">
          <div class="row"><span>Одометр</span><span>${(() => { const o = C.odometer(state.odo, state.fuels); return o ? km(o.current) : '<button class="btn small" style="padding:4px 10px" data-act="odo">вписати</button>'; })()}</span></div>
          <div class="row"><span>Заправок</span><span>${f.count}</span></div>
          <div class="row"><span>Витрачено на бензин</span><span>${kc(f.spent)}</span></div>
          <div class="row"><span>з них особисто</span><span>${kc(f.personalCost)}</span></div>
          <div class="row"><span>Залито</span><span>${nf1.format(f.liters)} л</span></div>
          <div class="row"><span>Пробіг між заправками (авто)</span><span>${km(f.kmCar)}</span></div>
          <div class="row"><span>з них особисто</span><span>${km(f.personalKm)}</span></div>
          <div class="row"><span>Розхід за авто</span><span>${l100(f.carCons)}</span></div>
          <div class="row"><span>Розхід за моїм розрахунком</span><span>${l100(f.myCons)}</span></div>
        </div>
        <p class="muted small" style="margin:10px 0 0">Мій розрахунок: літри заправки ÷ км від минулої заправки × 100 (точно, якщо заправляєшся до повного бака). Бензин ділю на роботу й особисте пропорційно км.</p>
      </section>
      <section class="card stack">
        <h2>Excel</h2>
        <button class="btn primary wide" data-act="export">📤 Експорт у Excel</button>
        <button class="btn wide" data-act="paste">📋 Вставити з Excel (копіювати клітинки)</button>
        <button class="btn wide" data-act="import">📥 Імпорт файлу .xlsx</button>
        <p class="muted small" style="margin:0">Експорт: файл у форматі твого РОБОТА.xlsx (+ листи «Заправки» і «Тижні»). Збережи його в OneDrive замість старого. Імпорт замінює всі записи в додатку даними з файлу.</p>
      </section>
      <p class="muted small" style="text-align:center">Дані зберігаються тільки на цьому телефоні. Роби експорт раз на тиждень — це твоя резервна копія.</p>`;
  },
};

// ---------- форми ----------
function field(name, label, value, opts = {}) {
  const type = opts.type || 'text';
  const mode = opts.mode ? ` inputmode="${opts.mode}"` : '';
  const list = opts.list ? ` list="${opts.list}"` : '';
  const ph = opts.ph ? ` placeholder="${esc(opts.ph)}"` : '';
  return `<label class="field" data-f="${name}"><span>${label}</span>
    <input name="${name}" type="${type}"${mode}${list}${ph} value="${esc(value ?? '')}" enterkeyhint="next"></label>`;
}

function openSheet(html, onSubmit, onInput) {
  sheet.innerHTML = html;
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  sheet.onsubmit = (e) => { e.preventDefault(); onSubmit(new FormData(sheet)); };
  sheet.oninput = onInput || null;
  if (onInput) onInput();
  // фокус на першому числовому полі — одразу клавіатура
  const first = sheet.querySelector('input[inputmode]');
  if (first) setTimeout(() => first.focus(), 60);
}
function closeSheet() {
  overlay.hidden = true;
  document.body.style.overflow = '';
  sheet.innerHTML = '';
}
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSheet(); });
sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { e.preventDefault(); closeSheet(); return; }
  // Минуле місце заправки: натиснув — і воно вписалось
  const chip = e.target.closest('[data-place]');
  if (chip) {
    sheet.querySelector('[name=place]').value = chip.dataset.place;
    sheet.querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', b === chip));
  }
});
// Enter / «Далі» на клавіатурі переходить до наступного поля, на останньому — зберігає.
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  const inputs = [...sheet.querySelectorAll('input:not([type=date])')];
  const i = inputs.indexOf(e.target);
  if (i >= 0 && i < inputs.length - 1) {
    e.preventDefault();
    inputs[i + 1].focus();
  }
});

function bad(name, on) {
  const f = sheet.querySelector(`[data-f="${name}"]`);
  if (f) f.classList.toggle('bad', on);
  return on;
}

function dayForm(day) {
  const d = day || { date: C.todayISO() };
  openSheet(`
    <h3>${day ? 'Робочий день' : 'Новий робочий день'}<button type="button" class="x" data-close aria-label="Закрити">×</button></h3>
    ${field('date', 'Дата', d.date, { type: 'date' })}
    <div class="grid2">
      ${field('km', 'Проїхав, км', showNum(d.km), { mode: 'decimal', ph: '0' })}
      ${field('money', 'Заробив, Kč', showNum(d.money), { mode: 'decimal', ph: '0' })}
    </div>
    ${field('cons', 'Розхід з авто, л/100 км', showNum(d.cons), { mode: 'decimal', ph: 'напр. 8,5' })}
    <div class="sheet-actions${day ? '' : ' one'}">
      ${day ? '<button type="button" class="btn danger" data-del>Видалити</button>' : ''}
      <button type="submit" class="btn primary">Зберегти</button>
    </div>`,
  (fd) => {
    const date = fd.get('date');
    const kmV = parseNum(fd.get('km'));
    const money = parseNum(fd.get('money'));
    const cons = parseNum(fd.get('cons'));
    let err = bad('date', !date);
    err = bad('km', kmV == null || isNaN(kmV) || kmV < 0) || err;
    err = bad('money', money == null || isNaN(money) || money < 0) || err;
    err = bad('cons', cons != null && (isNaN(cons) || cons < 0 || cons > 40)) || err;
    if (err) return toast('Перевір червоні поля');
    const rec = { id: day ? day.id : uid(), date, km: kmV, money, cons: cons || null };
    if (day) state.days = state.days.map((x) => (x.id === day.id ? rec : x));
    else state.days.push(rec);
    save(); closeSheet(); render();
    toast(day ? 'Змінено' : `Збережено: ${kc(money)}, ${km(kmV)}`);
  });
  const del = sheet.querySelector('[data-del]');
  if (del) del.onclick = () => {
    if (!confirm(`Видалити день ${dmy(day.date, true)}?`)) return;
    state.days = state.days.filter((x) => x.id !== day.id);
    save(); closeSheet(); render(); toast('Видалено');
  };
}

function fuelForm(fuel) {
  const f = fuel || { date: C.todayISO() };
  // Підказки місць: найчастіші зверху
  const counts = {};
  for (const x of state.fuels) if (x.place) counts[x.place] = (counts[x.place] || 0) + 1;
  const places = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  openSheet(`
    <h3>${fuel ? 'Заправка' : 'Нова заправка'}<button type="button" class="x" data-close aria-label="Закрити">×</button></h3>
    ${field('date', 'Дата', f.date, { type: 'date' })}
    <div class="grid2">
      ${field('total', 'Заплатив, Kč', showNum(f.total), { mode: 'decimal', ph: '0' })}
      ${field('liters', 'Літрів', showNum(f.liters), { mode: 'decimal', ph: '0' })}
    </div>
    ${field('pricePerL', 'Ціна за літр, Kč', showNum(f.pricePerL), { mode: 'decimal', ph: 'необовʼязково' })}
    ${field('place', 'Де заправлявся', f.place, { list: 'places', ph: 'напр. Orlen біля дому' })}
    <datalist id="places">${places.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    ${places.length ? `<div class="chips" role="group" aria-label="Минулі заправки">${places.slice(0, 12).map((p) =>
      `<button type="button" class="chip" data-place="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
    <div class="muted small" style="margin:4px 0 8px">З бортового компʼютера — від минулої заправки до цієї:</div>
    <div class="grid2">
      ${field('kmSince', 'Проїхав, км', showNum(f.kmSince), { mode: 'decimal', ph: '0' })}
      ${field('cons', 'Розхід, л/100', showNum(f.cons), { mode: 'decimal', ph: 'напр. 8,4' })}
    </div>
    ${field('odoReading', 'Одометр на приладці зараз, км', showNum(f.odoReading), { mode: 'numeric', ph: 'необовʼязково' })}
    <div class="calc" id="calc"></div>
    <div class="sheet-actions${fuel ? '' : ' one'}">
      ${fuel ? '<button type="button" class="btn danger" data-del>Видалити</button>' : ''}
      <button type="submit" class="btn primary">Зберегти</button>
    </div>`,
  (fd) => {
    const date = fd.get('date');
    const total = parseNum(fd.get('total'));
    const liters = parseNum(fd.get('liters'));
    const price = parseNum(fd.get('pricePerL'));
    let kmSince = parseNum(fd.get('kmSince'));
    const cons = parseNum(fd.get('cons'));
    const reading = parseNum(fd.get('odoReading'));
    let err = bad('date', !date);
    err = bad('total', total == null || isNaN(total) || total <= 0) || err;
    err = bad('liters', liters != null && (isNaN(liters) || liters < 0)) || err;
    err = bad('pricePerL', price != null && (isNaN(price) || price < 0)) || err;
    err = bad('kmSince', kmSince != null && (isNaN(kmSince) || kmSince < 0)) || err;
    err = bad('cons', cons != null && (isNaN(cons) || cons < 0 || cons > 40)) || err;
    err = bad('odoReading', reading != null && (isNaN(reading) || reading < 0)) || err;
    if (err) return toast('Перевір червоні поля');
    // Пробіг не вписаний, але є одометр — рахуємо різницю з минулою заправкою
    if (kmSince == null && reading > 0) {
      const p = prevOdo(date, fuel);
      if (p != null && reading > p) kmSince = reading - p;
    }
    const rec = { id: fuel ? fuel.id : uid(), date, total, liters: liters || 0, pricePerL: price || 0,
      place: String(fd.get('place') || '').trim(), kmSince: kmSince || 0, cons: cons || null,
      odoReading: reading > 0 ? reading : null, ts: fuel ? fuel.ts || 0 : Date.now() };
    if (fuel) state.fuels = state.fuels.map((x) => (x.id === fuel.id ? rec : x));
    else state.fuels.push(rec);
    save(); closeSheet(); render();
    toast(fuel ? 'Змінено' : `Заправку збережено: ${kc(total)}`);
  },
  () => {
    // Живий підрахунок «мого» розходу поруч із розходом авто
    const g = (n) => parseNum(sheet.querySelector(`[name=${n}]`)?.value);
    const l = g('liters'), k = g('kmSince'), t = g('total'), c = g('cons');
    const parts = [];
    if (l > 0 && k > 0) {
      const my = (l / k) * 100;
      let s = `Мій розрахунок: <b>${nf1.format(my)} л/100</b>`;
      if (c > 0) s += ` (авто ${nf1.format(c)}, різниця ${my - c >= 0 ? '+' : ''}${nf1.format(my - c)})`;
      parts.push(s);
    }
    if (t > 0 && l > 0) parts.push(`Виходить ${nf2.format(t / l)} Kč/л`);
    // Одометр: з приладки, або розрахунок «минулий + проїхав»
    const date = sheet.querySelector('[name=date]')?.value || C.todayISO();
    const r = g('odoReading');
    const p = prevOdo(date, fuel);
    if (r > 0 && p != null) {
      let s = `За одометром від минулої заправки: <b>${km(r - p)}</b>`;
      if (k > 0 && Math.abs(r - p - k) >= 1) s += ` (компʼютер ${km(k)}, різниця ${km(r - p - k)})`;
      else if (!(k > 0) && r > p) s += ' — впишу як пробіг';
      parts.push(s);
    } else if (!(r > 0) && p != null) {
      parts.push(`Одометр після заправки (розрахунок): <b>${km(p + (k > 0 ? k : 0))}</b>`);
    }
    sheet.querySelector('#calc').innerHTML = parts.join('<br>');
  });
  const del = sheet.querySelector('[data-del]');
  if (del) del.onclick = () => {
    if (!confirm(`Видалити заправку ${dmy(fuel.date, true)}?`)) return;
    state.fuels = state.fuels.filter((x) => x.id !== fuel.id);
    save(); closeSheet(); render(); toast('Видалено');
  };
}

// Деталі одного тижня: гроші, % флотилії, бензин і кожен робочий день.
function weekSheet(key) {
  const a = C.analyze(state, C.todayISO());
  const w = a.weeks.find((x) => x.key === key);
  if (!w) return;
  const rows = a.rows.filter((r) => r.week === key);
  const nt = C.nextTier(w.gross);
  openSheet(`
    <h3>${dmy(w.start)} – ${dmy(w.end, true)}<button type="button" class="x" data-close aria-label="Закрити">×</button></h3>
    <div class="big">${netText(w)}</div>
    <div class="big-label">чистими за тиждень</div>
    <div class="rows">
      ${moneyRows(w, `(${w.rate} %)`)}
      <div class="row"><span>Проїхав по роботі</span><span>${km(w.km)} · ${w.count} дн.</span></div>
      <div class="row"><span>Розхід (авто)</span><span>${l100(w.carCons)}</span></div>
      ${w.count ? `<div class="row"><span>В середньому за день</span><span>${kc(w.gross / w.count)}</span></div>` : ''}
    </div>
    ${nt ? `<div class="hint">До ${nt.rate} % ${key === a.curWeek.key ? 'ще треба' : 'не вистачило'} ${kc(nt.need)}</div>` : ''}
    <div class="list" style="margin-top:10px">
      ${rows.map((r) => `
        <div class="item" style="cursor:default">
          <span class="t">${dow(r.date)}, ${dmy(r.date)}</span><span class="r">${kc(r.money)}</span>
          <span class="s">${km(r.km)} · ${l100(r.cons)}</span>
          <span class="s r">−${r.rate} % ${r.noFuel ? '' : `− бенз. ${r.fuelEstimated ? '≈' : ''}${kc(r.fuelCost)} `}= <b>${kc(r.noFuel ? r.afterFee : r.net)}</b></span>
        </div>`).join('')}
    </div>
    <div class="sheet-actions one"><button type="button" class="btn" data-close>Закрити</button></div>`, () => {});
}

// Одометр перед заправкою з датою date (без самої редагованої заправки).
function prevOdo(date, fuel) {
  const tmp = { id: '_tmp', date, kmSince: 0, ts: fuel ? fuel.ts || 0 : Date.now() };
  const o = C.odometer(state.odo, [...state.fuels.filter((x) => !fuel || x.id !== fuel.id), tmp]);
  return o && o.prev._tmp != null ? o.prev._tmp : null;
}

// Одометр: вписуєш поточне значення, далі заправки додають свій пробіг.
function odoForm() {
  const cur = C.odometer(state.odo, state.fuels);
  openSheet(`
    <h3>Одометр<button type="button" class="x" data-close aria-label="Закрити">×</button></h3>
    <p class="muted small" style="margin:0 0 10px">Скільки зараз показує одометр машини. Після кожної заправки я додаю «проїхав від минулої заправки».</p>
    ${field('odo', 'Зараз на одометрі, км', cur ? String(Math.round(cur.current)) : '', { mode: 'numeric', ph: 'напр. 200000' })}
    <div class="sheet-actions one"><button type="submit" class="btn primary">Зберегти</button></div>`,
  (fd) => {
    const v = parseNum(fd.get('odo'));
    if (bad('odo', v == null || isNaN(v) || v < 0)) return toast('Впиши число');
    state.odo = { start: v, date: C.todayISO(), setAt: Date.now() };
    save(); closeSheet(); render();
    toast(`Одометр: ${km(v)}`);
  });
}

// Імпорт без файлу: у Excel на телефоні виділяєш клітинки, «Копіювати», тут — «Вставити».
function pasteForm() {
  openSheet(`
    <h3>Вставити з Excel<button type="button" class="x" data-close aria-label="Закрити">×</button></h3>
    <ol class="muted small" style="margin:0 0 10px;padding-left:18px">
      <li>Відкрий таблицю РОБОТА в Excel.</li>
      <li>Торкнись клітинки <b>A1</b> і потягни виділення до останнього рядка в колонці <b>D</b> (або торкнись заголовків колонок A–D).</li>
      <li>«Копіювати», повернись сюди, натисни в поле нижче → «Вставити».</li>
    </ol>
    <label class="field"><span>Дані (ДАТА · КМ · ГРОШІ · РАЗХОД)</span>
      <textarea name="data" rows="6" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);font-size:16px"></textarea></label>
    <div class="calc" id="calc"></div>
    <div class="sheet-actions one"><button type="submit" class="btn primary">Імпортувати</button></div>`,
  (fd) => {
    const days = parsePasted(fd.get('data'));
    if (!days.length) return toast('Не знайшов рядків з датою — перевір, що скопіював колонки A–D');
    const sum = days.reduce((s, d) => s + d.money, 0);
    if (state.days.length && !confirm(`Знайдено ${days.length} днів (${kc(sum)}).\nЗамінити ними записи в додатку? Заправки залишаться.`)) return;
    state.days = days.map((d) => ({ id: uid(), ...d }));
    save(); closeSheet(); render();
    toast(`Імпортовано ${days.length} днів, ${kc(sum)}`);
  },
  () => {
    const ta = sheet.querySelector('textarea');
    const days = parsePasted(ta ? ta.value : '');
    const sum = days.reduce((s, d) => s + d.money, 0);
    sheet.querySelector('#calc').innerHTML = days.length
      ? `Знайдено <b>${days.length}</b> днів: ${dmy(days[0].date, true)} – ${dmy(days[days.length - 1].date, true)}, ${kc(sum)}`
      : '';
  });
  setTimeout(() => sheet.querySelector('textarea')?.focus(), 60);
}

// ---------- Excel ----------
let excelLoading;
function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  excelLoading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/exceljs.min.js';
    s.onload = () => res(window.ExcelJS);
    s.onerror = () => { excelLoading = null; rej(new Error('Не вдалося завантажити ExcelJS')); };
    document.head.appendChild(s);
  });
  return excelLoading;
}

async function doExport() {
  try {
    toast('Готую файл…');
    const ExcelJS = await loadExcelJS();
    const wb = buildWorkbook(ExcelJS, state, C.analyze(state, C.todayISO()));
    const buf = await wb.xlsx.writeBuffer();
    const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const file = new File([buf], 'РОБОТА.xlsx', { type });
    // На iPhone відкриється меню «Поділитися» → «Зберегти у Файли» / OneDrive
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'РОБОТА.xlsx' });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = 'РОБОТА.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    toast('Помилка експорту: ' + e.message);
  }
}

async function doImport(file) {
  try {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const { days, fuels, hasFuelSheet } = parseWorkbook(wb);
    if (!days.length && !fuels.length) return toast('У файлі не знайшов записів');
    const sum = days.reduce((s, d) => s + d.money, 0);
    const msg = `У файлі: ${days.length} днів (${kc(sum)})${hasFuelSheet ? `, ${fuels.length} заправок` : ''}.\n\n`
      + `Замінити ними записи в додатку?` + (hasFuelSheet ? '' : '\n(Заправки в додатку залишаться — у файлі їх немає.)');
    if (!confirm(msg)) return;
    state.days = days.map((d) => ({ id: uid(), ...d }));
    if (hasFuelSheet) state.fuels = fuels.map((f) => ({ id: uid(), ...f }));
    save(); render();
    toast(`Імпортовано ${days.length} днів`);
  } catch (e) {
    toast('Не вдалося прочитати файл: ' + e.message);
  }
}

// ---------- події ----------
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  tab = b.dataset.tab;
  render();
  window.scrollTo(0, 0);
});

main.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act],[data-edit-day],[data-edit-fuel],[data-week]');
  if (!t) return;
  if (t.dataset.week) return weekSheet(t.dataset.week);
  if (t.dataset.editDay) return dayForm(state.days.find((x) => x.id === t.dataset.editDay));
  if (t.dataset.editFuel) return fuelForm(state.fuels.find((x) => x.id === t.dataset.editFuel));
  const act = t.dataset.act;
  if (act === 'add-day') dayForm();
  else if (act === 'add-fuel') fuelForm();
  else if (act === 'export') doExport();
  else if (act === 'import') $('#file').click();
  else if (act === 'paste') pasteForm();
  else if (act === 'odo') odoForm();
});

$('#file').addEventListener('change', (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) doImport(f);
});

// Ярлики з іконки: ?add=day / ?add=fuel
const q = new URLSearchParams(location.search).get('add');
render();
if (q === 'day') dayForm();
if (q === 'fuel') fuelForm();

// Офлайн-робота
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
