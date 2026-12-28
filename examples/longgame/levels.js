// The eight players. `way` is what a level's moves go by, in the order habits() in people.js gives: how much it dislikes a
// move that looks worse at once, after one more move, after three and after five; the same four in pieces lost; then its
// habits. The numbers come from games in Lichess's open database (CC0), a band of ratings each, but for two set by hand:
// how sharply a player goes by it all, and the last of the four in pieces, which has it finish a game it has won. The last
// two players have no `way`: they play the best they find in so many positions.
//
// `strength` is on the scale of Stockfish 16's own strengths, true to about 70 points either way for the four strongest and
// less sure for the others, each of whom is measured against the next one up. It is not a site's rating or a federation's.
export const LEVELS = [
  {
    id: 'chick',
    name: 'Chick',
    strength: 540,
    about: 'Learned the moves last week. Takes what it sees, and leaves its own pieces lying about.',
    depths: [0, 1, 3],
    way: [-4.43, -1.98, 0.0, 0.0, 0.0, -1.3, 0.19, 1.01, -0.09, 1.06, 1.86, -1.5, 0.46, 0.23, -0.26, -0.4, 0.08, -0.56, 0.2, 0.91, -2.51, 0.73, -0.54, 0.78, -0.58, -1.89, 0.28, -0.61, 1.27],
  },
  {
    id: 'cow',
    name: 'Cow',
    strength: 760,
    about: 'Plays after dinner. Sees what you attack now, and not what comes next.',
    depths: [0, 1, 3, 5],
    way: [-4.06, -1.13, -2.77, -3.1, 0.0, 0.0, 0.0, -1.4, -0.51, 1.08, 0.12, 0.93, 2.08, -0.49, 0.67, 0.19, -0.18, -0.24, 0.32, -0.4, -0.55, 0.84, -2.74, 0.52, 0.12, 0.52, -0.06, -1.98, -0.81, -0.57, 1.29],
  },
  {
    id: 'duck',
    name: 'Duck',
    strength: 900,
    about: 'Looks calm. Trades happily, and forgets what a moved piece was guarding.',
    depths: [0, 1, 3, 5],
    way: [-4.84, -1.83, -1.74, -4.94, 0.0, 0.0, 0.0, -2.2, 1.6, 0.87, 0.05, 0.92, 2.46, -1.2, 0.97, 0.33, -0.59, -0.19, 0.26, -0.09, -0.55, 0.87, -2.26, 0.61, -0.71, 0.96, -0.19, -1.76, 0.25, -0.62, 0.97],
  },
  {
    id: 'hare',
    name: 'Hare',
    strength: 1200,
    about: 'Quick with a check. Falls for forks and traps two moves deep.',
    depths: [0, 1, 3, 5],
    way: [-8.79, -1.84, -5.86, -4.38, 0.0, 0.0, 0.0, -3.5, 0.47, 1.01, 0.28, 1.26, 2.54, -0.84, 1.01, 0.03, -0.74, -0.64, -0.43, -0.35, -0.03, 1.2, -3.65, 0.66, 0.22, 0.64, -0.43, -2.54, 0.33, -0.61, 1.19],
  },
  {
    id: 'heron',
    name: 'Heron',
    strength: 1440,
    about: 'Stands still and waits. Punishes a loose piece, and can be outplayed slowly.',
    depths: [0, 1, 3, 5],
    way: [-10.25, -4.28, -6.87, -10.41, 0.0, 0.0, 0.0, -5.0, 0.2, 1.46, 0.14, 0.83, 2.78, -0.67, 1.36, 0.38, -0.51, -0.19, -0.25, -0.03, -0.35, 0.77, -5.21, 0.43, -1.07, 1.1, -1.07, -2.73, 0.07, -0.39, -0.36],
  },
  {
    id: 'badger',
    name: 'Badger',
    strength: 1720,
    about: 'Digs in and holds on. Small slips, few gifts.',
    depths: [0, 1, 3, 5],
    way: [-11.82, -1.86, -15.83, -18.45, 0.0, 0.0, 0.0, -6.0, -1.04, 1.58, 1.16, 1.75, 3.65, -0.38, 1.63, 0.68, -0.28, -0.19, -0.55, -0.15, -0.13, 1.1, -6.48, 0.15, -1.41, 1.1, -0.17, -2.62, -0.82, -0.72, 1.01],
  },
  {
    id: 'fox',
    name: 'Fox',
    strength: 1880,
    about: 'Sees every trick a few moves off. Give it nothing.',
    nodes: 4_000,
  },
  {
    id: 'owl',
    name: 'Owl',
    strength: 2600,
    about: 'Looks far ahead and never tires. Few people could beat it.',
    nodes: 150_000,
  },
];

export const level = (id) => LEVELS.find((l) => l.id === id);
