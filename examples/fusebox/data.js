export const AREAS = [
  ['house', 'House'],
  ['systems', 'Systems'],
  ['yard', 'Yard'],
  ['garden', 'Garden'],
  ['other', 'Other'],
];

// Crop timing in weeks relative to a frost date. ref 'last' = last spring frost, 'first' = first autumn frost.
// Typical guidance; the packet wins.
export const CROPS = [
  { name: 'Onion', steps: [['Start indoors', 'last', -12, -10], ['Plant out', 'last', -4, -2]] },
  { name: 'Pepper', steps: [['Start indoors', 'last', -10, -8], ['Plant out', 'last', 2, 4]] },
  { name: 'Eggplant', steps: [['Start indoors', 'last', -9, -7], ['Plant out', 'last', 2, 4]] },
  { name: 'Tomato', steps: [['Start indoors', 'last', -8, -6], ['Plant out', 'last', 1, 3]] },
  { name: 'Broccoli', steps: [['Start indoors', 'last', -8, -6], ['Plant out', 'last', -3, -1]] },
  { name: 'Kale', steps: [['Start indoors', 'last', -8, -6], ['Plant out', 'last', -4, -2]] },
  { name: 'Basil', steps: [['Start indoors', 'last', -6, -4], ['Plant out', 'last', 2, 4]] },
  { name: 'Peas', steps: [['Direct sow', 'last', -6, -3]] },
  { name: 'Spinach', steps: [['Direct sow', 'last', -6, -3], ['Fall sow', 'first', -8, -6]] },
  { name: 'Lettuce', steps: [['Direct sow', 'last', -4, 2], ['Fall sow', 'first', -8, -5]] },
  { name: 'Radish', steps: [['Direct sow', 'last', -4, 4]] },
  { name: 'Potato', steps: [['Plant', 'last', -3, 0]] },
  { name: 'Carrot', steps: [['Direct sow', 'last', -3, 2]] },
  { name: 'Beans', steps: [['Direct sow', 'last', 1, 4]] },
  { name: 'Squash', steps: [['Direct sow', 'last', 1, 3]] },
  { name: 'Cucumber', steps: [['Direct sow', 'last', 1, 3]] },
  { name: 'Garlic', steps: [['Plant cloves', 'first', 1, 4]] },
  { name: 'Tulips', steps: [['Plant bulbs', 'first', 0, 6]] },
];

const j = (title, area, rule, extra = {}) => ({ title, area, ...rule, starter: true, ...extra });
const every = (every_n, every_unit) => ({ every_n, every_unit });
const months = (...m) => ({ months: m });

// Jobs most homes have, which the empty jobs list offers to add in one go. Each is marked `starter`, so the owner or
// their agent can tell them from the jobs added by hand.
export const STARTER_JOBS = [
  j('Swap furnace filter', 'systems', every(3, 'months'), { how: 'Note the size printed on the old filter. With pets, lean toward every 2 months.', parts: ['Furnace filter'] }),
  j('Furnace tune-up', 'systems', months(10), { who: 'HVAC pro', how: 'Before the first cold snap: burner, flame sensor, CO check.' }),
  j('AC tune-up', 'systems', months(5), { who: 'HVAC pro', how: 'Hose off the condenser fins and clear debris before summer.' }),
  j('Flush water heater', 'systems', every(1, 'years'), { how: 'Drain a few gallons until it runs clear.' }),
  j('Test radon', 'house', every(2, 'years'), { how: 'Short-term kit in the lowest lived-in room, winter is best.', parts: ['Radon test kit'] }),
  j('Test smoke and CO alarms', 'house', months(3, 11), { how: 'Press test on every unit when the clocks change. Swap batteries yearly.' }),
  j('Test GFCI outlets', 'house', every(6, 'months'), { how: 'Kitchen, baths, garage, outside. Test then reset.' }),
  j('Clean dryer vent', 'house', every(1, 'years'), { how: 'Pull the duct, brush it out, clear the outside flap.' }),
  j('Clean dishwasher filter', 'house', every(1, 'months')),
  j('Clean range hood filter', 'house', every(3, 'months'), { how: 'Soak in hot water with dish soap and baking soda.' }),
  j('Vacuum fridge coils', 'house', every(1, 'years'), { how: 'Unplug, pull the kick plate, vacuum.' }),
  j('Check weatherstripping and caulk', 'house', months(10), { how: 'Doors and windows. Recaulk any gaps before winter.' }),
  j('Check the roof', 'house', every(1, 'years'), { how: 'Look for lifted or missing shingles, loose flashing and granules in the gutters.' }),
  j('Clean gutters', 'house', months(4, 11), { how: 'After the leaves drop, and again in spring.' }),
  j('Shut off and drain hose bibs', 'house', months(10), { how: 'Before the first hard freeze. Disconnect hoses so the frost-free bibs can drain.' }),
  j('Reopen hose bibs', 'house', months(5), { how: 'After the last frost.' }),
  j('Sprinkler blowout', 'yard', months(10), { who: 'Irrigation pro', how: 'Before the first hard freeze. Shut the main valve first.' }),
  j('Start sprinklers and check heads', 'yard', months(5), { how: 'Open slowly, check the backflow, walk every zone for broken heads.' }),
  j('Fall fertilize and winterize lawn', 'yard', months(10), { how: 'Late October to early November, while the grass is still green.' }),
  j('Core aerate lawn', 'yard', months(9), { how: 'Fall aeration, then overseed any thin or bare patches.' }),
  j('Spring lawn feed', 'yard', months(5), { how: 'Light feeding once the lawn is actively growing.' }),
  j('Sharpen mower blade and tune up', 'yard', months(4), { parts: ['Spark plug', 'Air filter'] }),
  j('Winterize mower', 'yard', months(11), { how: 'Fuel stabilizer or run it dry.', parts: ['Fuel stabilizer'] }),
  j('Prune trees and shrubs', 'garden', months(2), { how: 'While dormant. Leave spring bloomers until after they flower.' }),
  j('Mulch beds and perennials', 'garden', months(11), { how: 'After the ground starts to freeze.' }),
];
