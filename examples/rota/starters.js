// The chores most homes have, to pick from, and a picture for one that is typed. `[name, points, repeat]`, the weekdays spread
// so that a week does not have everything on Saturday.
export const STARTERS = [
  [
    'Kitchen',
    [
      ['Dishes', 'dishes', 1, { how: 'days', n: 1 }],
      ['Empty the dishwasher', 'dishwasher', 1, { how: 'needed' }],
      ['Cook dinner', 'cooking', 3, { how: 'days', n: 1 }],
      ['Set the table', 'table', 1, { how: 'days', n: 1 }],
      ['Wipe the kitchen', 'counter', 2, { how: 'days', n: 2 }],
      ['Clean out the fridge', 'fridge', 3, { how: 'months', n: 1, date: 1 }],
      ['Food shopping', 'shopping', 3, { how: 'weeks', n: 1, days: [5] }],
    ],
  ],
  [
    'Clothes and beds',
    [
      ['Wash clothes', 'laundry', 2, { how: 'needed' }],
      ['Fold clothes', 'clothes', 2, { how: 'needed' }],
      ['Change the beds', 'bed', 3, { how: 'weeks', n: 2, days: [0] }],
    ],
  ],
  [
    'Around the home',
    [
      ['Vacuum', 'vacuum', 3, { how: 'weeks', n: 1, days: [6] }],
      ['Mop the floors', 'mop', 3, { how: 'weeks', n: 1, days: [6] }],
      ['Clean the bathroom', 'bathroom', 4, { how: 'weeks', n: 1, days: [4] }],
      ['Clean the toilet', 'toilet', 3, { how: 'weeks', n: 1, days: [1] }],
      ['Tidy up', 'tidy', 1, { how: 'days', n: 1 }],
      ['Clean the windows', 'windows', 4, { how: 'months', n: 3, date: 15 }],
    ],
  ],
  [
    'Out it goes, and the living things',
    [
      ['Take out the bins', 'bins', 1, { how: 'weeks', n: 1, days: [2] }],
      ['Recycling', 'recycling', 1, { how: 'weeks', n: 2, days: [2] }],
      ['Water the plants', 'plants', 1, { how: 'after', n: 4 }],
      ['Feed the pets', 'pets', 1, { how: 'days', n: 1 }],
      ['Walk the dog', 'dog', 2, { how: 'days', n: 1 }],
      ['Water the garden', 'garden', 1, { how: 'after', n: 3 }],
      ['Mow the lawn', 'lawn', 4, { how: 'after', n: 14 }],
      ['Wash the car', 'car', 3, { how: 'after', n: 30 }],
    ],
  ],
];

const WORDS = [
  ['dishwasher', /dish ?washer/],
  ['dishes', /dish|washing.?up|plates/],
  ['bins', /\bbins?\b|rubbish|trash|garbage/],
  ['recycling', /recycl|bottles|glass|compost/],
  ['fridge', /fridge|freezer/],
  ['counter', /kitchen|wipe|oven|stove|counter|dust/],
  ['cooking', /cook|dinner|lunch|breakfast|meal|bake/],
  ['table', /table/],
  ['shopping', /shop|grocer|food/],
  ['car', /\bcar\b|bike/],
  ['clothes', /fold|iron|sock/],
  ['laundry', /laundry|clothes|wash|dry/],
  ['bed', /\bbeds?\b|sheets/],
  ['vacuum', /vacuum|hoover/],
  ['mop', /mop|floor|sweep/],
  ['toilet', /toilet|\bloo\b/],
  ['bathroom', /bath|shower|sink/],
  ['windows', /window|mirror/],
  ['dog', /\bdogs?\b|puppy/],
  ['pets', /\bcats?\b|\bpets?\b|feed|fish|hamster|rabbit|litter/],
  ['lawn', /lawn|mow|grass/],
  ['garden', /garden|weed|leaves/],
  ['plants', /plant|flower|water/],
  ['homework', /homework|read|school|practi/],
  ['post', /post\b|mail|paper|bills?\b/],
  ['tidy', /tidy|toys|room|clean/],
];
/** The drawing for a chore by its name, or the star. */
export const pictureFor = (name) => WORDS.find(([, words]) => words.test(String(name).toLowerCase()))?.[0] ?? 'star';
