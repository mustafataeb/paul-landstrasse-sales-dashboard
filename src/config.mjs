// Everything that describes the branch lives here. Change it, then run
// `npm run generate && npm run build`. All figures are invented.

export const SEED = 1030;
export const START = '2025-12-01';
export const DAYS = 761;              // through 31 December 2027; the dashboard shows each day only once it has passed
export const FILES_TO = '2026-12-31'; // the CSV and Excel files stop here

export const BRANCH = {
  name: 'Paul Bakery', place: 'Landstraße', city: 'Vienna',
  labourRate: 23,          // euros per counter staff hour, fully loaded
  fixedPerMonth: 82000,    // rent, energy, bakers, administration and brand fees
};

export const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
export const CLOSED = ['2025-12-25', '2026-01-01', '2026-12-25', '2027-01-01', '2027-12-25'];
export const HOLIDAYS = {
  '2025-12-08': 'Immaculate Conception', '2025-12-26': "St Stephen's Day",
  '2026-01-06': 'Epiphany', '2026-04-06': 'Easter Monday', '2026-05-01': 'National Holiday',
  '2026-05-14': 'Ascension Day', '2026-05-25': 'Whit Monday', '2026-06-04': 'Corpus Christi',
  '2026-08-15': 'Assumption Day', '2026-10-26': 'Austrian National Day', '2026-11-01': "All Saints' Day",
  '2026-12-08': 'Immaculate Conception', '2026-12-26': "St Stephen's Day",
  '2027-01-06': 'Epiphany', '2027-03-29': 'Easter Monday', '2027-05-01': 'National Holiday',
  '2027-05-06': 'Ascension Day', '2027-05-17': 'Whit Monday', '2027-05-27': 'Corpus Christi',
  '2027-08-15': 'Assumption Day', '2027-10-26': 'Austrian National Day', '2027-11-01': "All Saints' Day",
  '2027-12-08': 'Immaculate Conception', '2027-12-26': "St Stephen's Day",
};
// School breaks thin out commuters and lift weekday café visits slightly.
export const SCHOOL_BREAKS = [
  ['2025-12-24', '2026-01-06'], ['2026-02-02', '2026-02-08'], ['2026-03-28', '2026-04-06'],
  ['2026-07-04', '2026-09-06'], ['2026-10-26', '2026-10-31'],
  ['2026-12-24', '2027-01-06'], ['2027-02-01', '2027-02-07'], ['2027-03-20', '2027-03-29'],
  ['2027-07-03', '2027-09-05'], ['2027-10-26', '2027-10-31'], ['2027-12-24', '2027-12-31'],
];

// From this date the branch plans for more, and demand at each counter drifts away from that plan.
export const GROWTH = { from: '2027-01-01', plan: .02, demand: { street: .03, bread: .01, patisserie: -.03, cafe: .04 } };
// Days when the weather is set by hand: [from, to, lowest top temperature, random extra, rain].
export const WEATHER = [['2026-01-20', '2026-01-22', -4, 0, 9], ['2026-08-08', '2026-08-16', 33, 2, 0], ['2027-07-17', '2027-07-22', 32, 2, 0]];

// dow: Monday..Sunday multiplier on weekday traffic. cap: customers one person serves per hour.
export const COUNTERS = [
  { id: 'street', name: 'Street croissant bar', open: 6, base: 232, cap: 38, dow: [.98, 1, 1, 1.02, 1.05, .95, .8],
    week: [5, 12, 16, 12, 8, 6, 6, 6, 6, 8, 7, 5, 2, 1], end: [1, 4, 9, 15, 17, 14, 9, 7, 7, 7, 5, 3, 1, 1],
    season: [.05, 0], rain: -.06, hot: -.1 },
  { id: 'station', name: 'Station croissant bar', open: 6, base: 392, cap: 38, dow: [1.03, 1.05, 1.04, 1.02, .95, .55, .42],
    week: [8, 18, 19, 9, 5, 5, 6, 5, 4, 5, 7, 6, 2, 1], end: [3, 7, 11, 13, 12, 10, 9, 8, 7, 7, 6, 4, 2, 1],
    season: [.05, 0], rain: .02, hot: -.05 },
  { id: 'bread', name: 'Bread and sandwiches', open: 7, base: 240, cap: 32, dow: [.94, .95, .97, 1, 1.12, 1.36, .75],
    week: [0, 5, 7, 6, 6, 11, 17, 11, 5, 5, 8, 11, 7, 1], end: [0, 6, 12, 16, 17, 14, 10, 7, 5, 4, 4, 3, 1, 1],
    season: [.04, 0], rain: -.08, hot: -.09 },
  { id: 'patisserie', name: 'Pâtisserie', open: 9, base: 88, cap: 22, dow: [.72, .8, .88, .95, 1.15, 1.62, 1.5],
    week: [0, 0, 0, 5, 7, 8, 10, 10, 12, 16, 15, 11, 5, 1], end: [0, 0, 0, 6, 11, 14, 11, 10, 14, 15, 10, 6, 2, 1],
    season: [.09, 0], rain: -.1, hot: -.24 },
  { id: 'cafe', name: 'Café tables', open: 8, base: 128, cap: 14, dow: [.86, .88, .93, .98, 1.1, 1.42, 1.46],
    week: [0, 0, 8, 11, 11, 9, 13, 12, 10, 10, 8, 5, 2, 1], end: [0, 0, 6, 13, 17, 16, 13, 10, 8, 8, 5, 2, 1, 1],
    season: [.03, 0], rain: .05, hot: -.08 },
];

// price: net of VAT. cost: ingredients per unit. fresh: baked for the day, unsold units are thrown away.
export const PRODUCTS = [
  ['croissant', 'Butter croissant', 'Viennoiserie', 2.35, .62, 1],
  ['pac', 'Pain au chocolat', 'Viennoiserie', 2.75, .78, 1],
  ['almond', 'Almond croissant', 'Viennoiserie', 3.55, 1.05, 1],
  ['raisins', 'Pain aux raisins', 'Viennoiserie', 3.0, .86, 1],
  ['chausson', 'Chausson aux pommes', 'Viennoiserie', 3.1, .88, 1],
  ['brioche', 'Sugar brioche', 'Viennoiserie', 2.5, .6, 1],
  ['baguette', 'Baguette tradition', 'Bread', 2.9, .55, 1],
  ['flute', 'Flûte ancienne', 'Bread', 3.1, .6, 1],
  ['campagne', 'Pain de campagne', 'Bread', 5.2, 1.2, 1],
  ['cereal', 'Six-cereal loaf', 'Bread', 5.6, 1.4, 1],
  ['fougasse', 'Olive fougasse', 'Bread', 3.8, .95, 1],
  ['jambon', 'Jambon-beurre', 'Savoury', 5.9, 1.85, 1],
  ['chicken', 'Chicken crudités', 'Savoury', 6.5, 2.2, 1],
  ['goat', 'Goat cheese baguette', 'Savoury', 6.3, 2.1, 1],
  ['quiche', 'Quiche lorraine', 'Savoury', 5.8, 1.6, 1],
  ['croque', 'Croque-monsieur', 'Savoury', 8.4, 2.3, 0],
  ['eclair', 'Chocolate éclair', 'Pâtisserie', 4.4, 1.2, 1],
  ['strawberry', 'Strawberry tart', 'Pâtisserie', 5.4, 1.9, 1],
  ['lemon', 'Lemon tart', 'Pâtisserie', 4.9, 1.35, 1],
  ['millefeuille', 'Mille-feuille', 'Pâtisserie', 5.2, 1.5, 1],
  ['macaron', 'Macaron', 'Pâtisserie', 2.1, .6, 1],
  ['parisbrest', 'Paris-Brest', 'Pâtisserie', 5.3, 1.7, 1],
  ['espresso', 'Espresso', 'Drinks', 2.5, .3, 0],
  ['cappuccino', 'Cappuccino', 'Drinks', 3.7, .6, 0],
  ['latte', 'Café latte', 'Drinks', 4.0, .7, 0],
  ['hotchoc', 'Hot chocolate', 'Drinks', 4.2, .85, 0],
  ['iced', 'Iced coffee', 'Drinks', 4.5, .8, 0],
  ['juice', 'Fresh orange juice', 'Drinks', 4.3, 1.6, 0],
  ['water', 'Mineral water', 'Drinks', 2.3, .5, 0],
].map(([id, name, cat, price, cost, fresh]) => ({ id, name, cat, price, cost, fresh }));

// Units per customer at each counter.
export const MIX = {
  street: { croissant: .52, pac: .2, almond: .1, raisins: .07, chausson: .06, brioche: .06, espresso: .16, cappuccino: .34, latte: .16, hotchoc: .06, iced: .03, juice: .07, water: .04 },
  station: { croissant: .52, pac: .21, almond: .07, brioche: .05, jambon: .1, espresso: .18, cappuccino: .36, latte: .18, iced: .05, juice: .06, water: .1 },
  bread: { baguette: .48, flute: .16, campagne: .14, cereal: .13, fougasse: .08, jambon: .17, chicken: .15, goat: .09, quiche: .1, water: .1 },
  patisserie: { eclair: .5, strawberry: .3, lemon: .26, millefeuille: .22, macaron: 1.2, parisbrest: .13 },
  cafe: { croissant: .35, croque: .28, quiche: .16, eclair: .16, strawberry: .13, lemon: .08, espresso: .35, cappuccino: .6, latte: .3, hotchoc: .16, iced: .08, juice: .2, water: .2 },
};

// kind: demand (changes how many people come), operations (limits what can be served), cost.
// counters: null means the whole branch.
export const EVENTS = [
  { id: 'snow', kind: 'demand', from: '2026-01-20', to: '2026-01-22', counters: null, name: 'Heavy snow', note: 'Trams disrupted and fewer people on the street.', traffic: -.2 },
  { id: 'flu', kind: 'operations', from: '2026-02-09', to: '2026-02-20', counters: ['station', 'bread', 'cafe'], name: 'Flu wave in the team', note: 'One person fewer per busy shift at three counters.', staff: -1 },
  { id: 'oven', kind: 'operations', from: '2026-03-17', to: '2026-03-19', counters: ['street', 'station', 'bread'], name: 'Oven fault', note: 'One deck oven down, so less was baked for three days.', bake: .55 },
  { id: 'lunch', kind: 'demand', from: '2026-04-13', to: '2026-05-10', counters: ['bread'], name: 'Lunch menu offer', note: '10% off sandwiches and quiche.', traffic: .17, discount: { cat: 'Savoury', rate: .1 } },
  { id: 'espresso', kind: 'operations', from: '2026-06-09', to: '2026-06-12', counters: ['station'], name: 'Espresso machine down', note: 'The station bar served at about half speed.', capacity: .5 },
  { id: 'works', kind: 'demand', from: '2026-07-06', to: '2026-08-02', counters: ['station'], name: 'Station passage works', note: 'The passage was partly closed and commuters were rerouted.', traffic: -.32 },
  { id: 'butter', kind: 'cost', from: '2026-09-01', to: '2027-02-28', counters: null, name: 'Butter price rise', note: 'Supplier raised butter, adding 14% to viennoiserie and 8% to pâtisserie ingredients.', cost: { Viennoiserie: .14, 'Pâtisserie': .08 } },
  { id: 'cake', kind: 'demand', from: '2026-10-05', to: '2026-10-25', counters: ['patisserie'], name: 'Pâtisserie discount', note: '20% off all cakes at the pâtisserie counter.', traffic: .07, discount: { cat: 'Pâtisserie', rate: .2 } },
  { id: 'kiosk', kind: 'demand', from: '2026-11-02', to: '2027-03-14', counters: ['station'], name: 'New coffee kiosk nearby', note: 'A competitor opened at the station entrance.', traffic: -.12 },
  { id: 'breakfast', kind: 'demand', from: '2027-01-11', to: '2027-01-31', counters: ['station'], name: 'Coffee offer at the station', note: '15% off hot and cold drinks to win back commuters from the kiosk.', traffic: .1, discount: { cat: 'Drinks', rate: .15 } },
  { id: 'mixer', kind: 'operations', from: '2027-02-16', to: '2027-02-17', counters: ['bread'], name: 'Dough mixer fault', note: 'Less bread was baked for two days.', bake: .6 },
  { id: 'street-party', kind: 'demand', from: '2027-05-08', to: '2027-05-09', counters: ['street', 'cafe'], name: 'Street festival', note: 'The street was closed to cars and full of visitors.', traffic: .22 },
  { id: 'tram', kind: 'demand', from: '2027-07-05', to: '2027-08-01', counters: ['street', 'bread'], name: 'Tram track works', note: 'The stop outside was moved for four weeks.', traffic: -.16 },
  { id: 'training', kind: 'operations', from: '2027-09-06', to: '2027-09-17', counters: ['cafe'], name: 'New team members in training', note: 'The café served more slowly for two weeks.', capacity: .78 },
  { id: 'tarts', kind: 'demand', from: '2027-10-04', to: '2027-10-24', counters: ['patisserie'], name: 'Autumn tart weeks', note: 'New seasonal window, without a discount.', traffic: .14 },
  { id: 'terminal', kind: 'operations', from: '2027-11-12', to: '2027-11-12', counters: null, name: 'Card terminals down', note: 'Only cash was accepted for most of the day.', capacity: .6 },
];
