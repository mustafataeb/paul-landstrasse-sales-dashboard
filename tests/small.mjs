// A second, invented bakery: other counters, products, opening hours and names, ten days, no diary.
export function small() {
  const counters = [{ id: 'main', name: 'Main & <img src=x onerror=alert(1)> counter', cap: 20 }, { id: 'kiosk', name: 'Kiosk', cap: 15 }], products = [{ id: 'roll', name: 'Roll "plain"', cat: 'Bread', price: 1, cost: .3, fresh: 1 }, { id: 'tea', name: 'Tea', cat: 'Drinks', price: 2, cost: .2, fresh: 0 }];
  const days = [], lines = [], hourly = [], productHours = [];
  for (let d = 0; d < 10; d++) {
    const date = new Date(Date.parse('2027-02-24') + d * 864e5).toISOString().slice(0, 10), closed = d === 4; days.push({ date, dow: (new Date(date).getUTCDay() + 6) % 7, holiday: null, closed, break: false, temp: null, rain: 0, plan: closed ? [0, 0] : [180, 180] }); if (closed) continue;
    counters.forEach((_, c) => { lines.push([d, c, 0, 100, 80 + d, d === 3 ? 5 : 0, d === 3 ? 21 : 0, 80 + d, 0, .3], [d, c, 1, 50, 50, 0, 0, 100, 0, .2]); [5, 22].forEach(h => hourly.push([d, c, h, 40, h === 5 ? 38 : 40, (180 + d) / 2, 2, h === 5 ? 6 : 0])); });
  }
  return { simulated: false, branch: { labourRate: 20, fixedPerMonth: 1000 }, start: '2027-02-24', counters, products, events: [], days, lines, hourly, productHours };
}
