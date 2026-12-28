// The three doors: who is behind each, how they talk and how long they take. How each plays is in players.js.
export const DOORS = {
  pip: {
    number: 1,
    name: 'Pip',
    short: 'Knocks fast',
    long: 'Pip knocks the moment it is allowed. Keep your loose cards low from the first turn.',
    pace: 480,
    says: {
      start: ['Quick one?', 'Go, go, go!', 'Ready when you are.'],
      take: ['Ooh, mine!', 'Yes please!'],
      won: ['Too slow!', 'Knock knock!', 'And done!'],
      lost: ['Hey! I was busy.', 'Again! Again!', 'Fine. Faster next time.'],
      game: ['Told you I was quick.', 'Beaten! One more?'],
    },
  },
  otto: {
    number: 2,
    name: 'Otto',
    short: 'Waits for gin',
    long: 'Otto holds on for gin and hardly ever knocks, but has little loose if you do. Knock early, and low.',
    pace: 1050,
    says: {
      start: ['No hurry.', 'Sit. We have all night.', 'Mm. Cards.'],
      take: ['That will do nicely.', 'Mm. Yes.'],
      won: ['Good things come.', 'Worth the wait.', 'I had time.'],
      lost: ['Mm. One card short.', 'You were in a hurry.', 'It happens.'],
      game: ['Patience. It pays.', 'Well played. Sit down, let’s go again.'],
    },
  },
  vera: {
    number: 3,
    name: 'Vera',
    short: 'Remembers all',
    long: 'Vera remembers what you take and throw, keeps back what you may want, and knocks only when the odds are good.',
    pace: 720,
    says: {
      start: ['I will be watching.', 'Mind what you throw.', 'Show me something new.'],
      take: ['You should have kept that.', 'Thank you. I hoped so.'],
      saw: ['Noted.', 'I saw that.', 'So that is what you collect.'],
      won: ['You told me everything.', 'As I thought.', 'I counted.'],
      lost: ['I did not see that.', 'Clever.', 'I will remember that.'],
      game: ['I knew by the third hand.', 'You surprised me. Again.'],
    },
  },
};
