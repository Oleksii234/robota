# Robota — earnings and fuel tracker for couriers (PWA)

**Made for couriers and delivery drivers** who use their own car: working kilometres, earnings, refuelling and
the fleet's weekly cut — so you see what you **actually** earned. Installs on an iPhone from Safari, works offline, no server, no account.

**Live app:** https://oleksii234.github.io/robota/

> The interface is in Ukrainian, amounts are in Czech crowns (Kč). Installation guide for the user:
> [README.ru.md](README.ru.md) (in Russian).

| Week and month summary | Working days | Refuelling |
|---|---|---|
| <img src="docs/home.png" width="260" alt="Home screen: earnings, fleet fee, fuel and net income for the week"> | <img src="docs/days.png" width="260" alt="List of working days grouped by week"> | <img src="docs/fuels.png" width="260" alt="Refuelling history with odometer and consumption"> |

<sub>Demo data.</sub>

## Why it is handy for couriers

- **Fast to fill in** after a shift: date, kilometres, money — big buttons, made for one thumb.
- **Refuelling in the same app:** the fuel burnt for work is separated from private driving automatically.
- **Real income at a glance:** earnings minus fleet fee minus work fuel, per week and per month.
- **Works without signal** and needs no registration; it opens from the home screen like a normal app.
- **Free**, and your numbers stay on your phone.

> The fleet fee tiers (8 / 7 / 6 %) match one particular fleet. If yours differs, change them in `calc.js`.

## Features

- **Fleet fee** calculated from the whole week (Mon–Sun): 8 % up to 9,999 Kč, 7 % for 10,000–14,999 Kč,
  6 % from 15,000 Kč. The app shows how much is missing to reach the next tier.
- **Work vs. private fuel:** each refuelling is split by the share of working kilometres; days after the last
  refuelling are estimated and marked with ≈.
- **Fuel consumption** calculated from litres and distance, shown next to the car's on-board computer value.
- **Odometer:** enter it once, every refuelling adds the distance.
- **Excel import and export** in the format of the spreadsheet used before the app, plus import by pasting
  copied cells.
- **Private by design:** data stays in the browser's `localStorage` on the phone.

## Tech stack

- Vanilla JavaScript (ES modules), HTML, CSS — no framework, no build step
- Progressive Web App: web manifest + service worker (offline)
- [ExcelJS](https://github.com/exceljs/exceljs) (bundled in `vendor/`, MIT) for `.xlsx` files
- Node.js built-in test runner
- GitHub Pages hosting

## Run locally

```bash
python -m http.server 8765
```

Then open http://localhost:8765.

## Tests

```bash
node --test tests/calc.test.mjs tests/paste.test.mjs
```

`tests/excel.test.mjs` additionally needs ExcelJS: install `exceljs` into any folder and set `EXCELJS_DIR` to it.

After changing app files, bump `CACHE` in `sw.js` so installed phones pick up the new version.
Icons are generated with `python tools/make_icons.py`.
