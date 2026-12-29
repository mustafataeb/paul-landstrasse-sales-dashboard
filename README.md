# Bakery sales dashboard, Landstraße

A sales and operations dashboard for a Paul Bakery branch in Landstraße, the 3rd district of Vienna. It shows a director how the branch is doing, why, where money is lost, and what to do next.

> **All data is simulated.** Sales, prices, costs, weather and events are invented by the program in `src/`. Nothing comes from Paul. This is an independent project, not made or approved by Paul.

## Open it

- **Without installing anything:** download [`docs/index.html`](docs/index.html) and double-click it. The whole dashboard is in that one file.
- **On the web:** in the repository, open Settings, then Pages. Choose "Deploy from a branch", branch `main`, folder `/docs`.
- **From the code:** `npm start`, then open http://localhost:4173.

## Pages

| Page | Question it answers |
|---|---|
| Overview | Is the branch healthy, and what should happen next? |
| Why | What moved sales away from the plan? Which days, events and offers? |
| Products | What sells much or little, what earns, and why? |
| Counters | How do the two croissant bars and the other counters compare? |
| Time | Which weekdays and hours are strong or weak? |
| Money lost | How much went to waste, empty shelves, queues and idle staff? |
| Shift plan | What should the team bake, and how many people does each hour need? |
| About the data | What do the terms mean? Download the numbers. |

There is no sign-in. Anyone who can open the page sees every page.

## The simulated branch

One year, 1 December 2025 to 30 November 2026. Five counters, 29 products, prices without VAT. The simulation runs hour by hour: customers arrive, wait or leave, and buy until the shelf is empty. Weather, holidays, a flu wave, an oven fault, two offers, station works, a butter price rise and a new competitor change the results.

The dashboard works out its explanations from the sales data and the branch diary. It doesn't read the simulation's hidden settings.

## Change it

Edit `src/config.mjs` (branch, counters, products, prices, events), then:

```sh
npm run generate   # writes data/*.csv and site/data.json
npm run build      # writes docs/index.html
npm test           # data and calculations (26 tests)
npm ci && npx playwright install chromium && npm run test:e2e   # real browser (17 tests)
```

To use real sales, produce a `site/data.json` with the same layout. Tills don't record missed sales or customers who leave a queue, so those need estimates or a door counter.

## Folders

`src/` simulation, `data/` CSV files, `site/` dashboard source, `docs/` built page, `tests/` tests.

Fonts: Bricolage Grotesque and Hanken Grotesk, SIL Open Font License (see `site/fonts/`).
