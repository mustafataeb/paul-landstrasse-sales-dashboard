# Bakery sales dashboard, Landstraße

A sales and operations dashboard for a Paul Bakery branch in Landstraße, the 3rd district of Vienna. It shows a director how the branch is doing, why, where money is lost, and what to do next.

> **All data is simulated.** Sales, prices, costs, weather and events are invented by the program in `src/`. Nothing comes from Paul. This is an independent project, not made or approved by Paul.

## Open it

- **Without installing anything:** download [`docs/index.html`](docs/index.html) and double-click it. The whole dashboard is in that one file.
- **On the web:** https://mustafataeb.github.io/paul-landstrasse-sales-dashboard/ (GitHub Pages, branch `main`).
- **From the code:** `npm start`, then open http://localhost:4173.

## Pages

| Page | Question it answers |
|---|---|
| Today | How did the day go, why, and what does the team prepare next? Views for director, manager and staff. |
| Against last year | How is this year going against the same dates a year before, and why does it differ? |
| Overview | Is the branch healthy, and what should happen next? |
| Why | What moved sales away from the plan? Which days, events and offers? |
| Products | What sells much or little, what earns, and why? |
| Counters | How do the two croissant bars and the other counters compare? |
| Time | Which weekdays and hours are strong or weak? |
| Money lost | How much went to waste, empty shelves, queues and idle staff? |
| Shift plan | What should the team bake, and how many people does each hour need? |
| Import data | Load an Excel file with up to two years of data. |
| About the data | What do the terms mean? Download the numbers. |

There is no sign-in. Anyone who can open the page sees every page.

## Import data from Excel

The file [`data/bakery-landstrasse-simulated-year.xlsx`](data/bakery-landstrasse-simulated-year.xlsx) holds the simulated days up to 31 December 2026. Open the **Import data** page and choose it, or any file with the same sheets and columns. Every page is then calculated from that file. Wrong cells are listed by sheet and row, and nothing changes until the file is correct.

For daily use, choose the day on the same page, press **Download the day file**, fill it in after closing, and import it. It takes the place of the simulated day. [`data/simulated-day-file.xlsx`](data/simulated-day-file.xlsx) is a filled example for 1 and 2 January 2027. The dashboard keeps the latest 800 days.

The file is read inside the browser and kept there. It isn't uploaded, so each person imports it on their own device. The simulated-data label stays on unless the Settings sheet says `Real`.

## The simulated branch

1 December 2025 to 31 December 2027. The dashboard follows the calendar in Vienna: each day appears after 20:00 that evening, and later days stay hidden. The days are generated in advance, so no server is needed. To go past 2027, raise `DAYS` in `src/config.mjs` and add the next year's holidays and events.

Five counters, 29 products, prices without VAT. The simulation runs hour by hour: customers arrive, wait or leave, and buy until the shelf is empty. Weather, holidays, a flu wave, an oven fault, two offers, station works, a butter price rise and a new competitor change the results.

The dashboard works out its explanations from the sales data and the branch diary. It doesn't read the simulation's hidden settings.

## Compared with last year

Months and years are compared with the same dates a year earlier. A single day is compared with the same weekday 52 weeks earlier, a public holiday with the same holiday, and 24 December to 6 January with the same date. The reasons (weekdays, everyday demand, weather, diary events, sell-outs, queues, discounts) add up exactly to the difference in sales.

## Change it

Edit `src/config.mjs` (branch, counters, products, prices, events), then:

```sh
npm run generate   # writes data/*.csv and site/data.json
npm run build      # writes docs/index.html
npm test           # data and calculations and Excel files
npm ci && npx playwright install chromium && npm run test:e2e   # real browser
```

To use real sales, fill the Excel file and import it. Tills don't record missed sales or customers who leave a queue, so those need estimates or a door counter.

## Folders

`src/` simulation, `data/` CSV files, `site/` dashboard source, `docs/` built page, `tests/` tests.

The PAUL name and logo belong to their owner and are shown only to identify the example branch. The logo file comes from paul-bakeries.com.

Fonts: Bricolage Grotesque and Hanken Grotesk, SIL Open Font License (see `site/fonts/`).
