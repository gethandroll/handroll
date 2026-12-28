// What the players say while they play: a line when a game starts, when something falls, at a check and at the end.
const LINES = {
  chick: {
    start: ['Is the horse the one that jumps?', 'I know all the moves. Nearly.'],
    took: ['Mine! I got one!', 'Ooh, shiny.', 'Does this one bite?'],
    lost: ['Hey! I was using that.', 'Was that one important?', 'Oh no. Which one was that?'],
    check: ['Check! I think?', 'Your king looks worried.', 'Check! Did I say it right?'],
    won: ['I WON? I won! Tell everyone!'],
    beaten: ['Again! Again! Again!', 'So that is what checkmate looks like.'],
  },
  cow: {
    start: ['No hurry. There is always more grass.', 'After you. I am still chewing.'],
    took: ['Mmm. Tasty.', 'You left the gate open.', 'Do not mind if I do.'],
    lost: ['Moo. Fair enough.', 'I never liked that one.', 'That leaves more room to graze.'],
    check: ['Check. Sorry.', 'Mind your king.', 'Check. Take your time.'],
    won: ['Well now. That went nicely.'],
    beaten: ['Good game. I need a lie down.', 'You are quicker than you look.'],
  },
  duck: {
    start: ['Calm on top. Paddling like mad below.', 'Let us trade a few things.'],
    took: ['Quack and gone.', 'Thank you kindly.', 'One for the pond.'],
    lost: ['Water off my back.', 'Oh. That was guarding something.', 'I will act as if I meant that.'],
    check: ['Check, dear.', 'Duck!', 'Check. Mind your feathers.'],
    won: ['Smooth as a pond.'],
    beaten: ['You have ruffled me.', 'Back to the pond.'],
  },
  hare: {
    start: ['Ready? Go!', 'I have already thought of my move.'],
    took: ['Too slow!', 'Snatched it.', 'Blink and it is gone!'],
    lost: ['Did not see that. Going too fast.', 'Whoops. Keep moving!', 'Ouch. Next!'],
    check: ['Check! Run!', 'Check, check, check!', 'Check! Quick, quick!'],
    won: ['Done already? I barely warmed up.'],
    beaten: ['All right, tortoise. You win.', 'I blinked. Rematch?'],
  },
  heron: {
    start: ['I can wait.', 'Still water. Your move.'],
    took: ['I saw it ten minutes ago.', 'Patience, then lunch.', 'One quiet step.'],
    lost: ['A ripple. No more.', 'You were standing very still. I respect that.', 'I was watching the wrong fish.'],
    check: ['Check. Do not rush.', 'There.', 'Check. You felt it coming.'],
    won: ['It was only a matter of standing here.'],
    beaten: ['You waited longer than I did.', 'Beautifully done.'],
  },
  badger: {
    start: ['This is my hill. Come and get it.', 'I dig in. You knock.'],
    took: ['That is going in the burrow.', 'Mine now.', 'Finders keepers.'],
    lost: ['I will remember that.', 'Grr. Good move.', 'You will pay for that one.'],
    check: ['Check. Mind the claws.', 'Out of there.', 'Check. Out you come.'],
    won: ['Nobody shifts a badger.'],
    beaten: ['You dug me out. Not many do.', 'Hm. Same time tomorrow.'],
  },
  fox: {
    start: ['Leave the henhouse open, will you?', 'I like you already.'],
    took: ['You did leave it open.', 'Careless. Delicious.', 'Thank you, I was peckish.'],
    lost: ['Bait. Probably.', 'Clever. Who taught you that?', 'Now that is interesting. For me.'],
    check: ['Check. Which way will you run?', 'Boo.', 'Check. Oh, was that the door?'],
    won: ['It was over three moves ago. I did not like to say.'],
    beaten: ['Outfoxed. Do not tell the others.', 'That stings. Well played.'],
  },
  owl: {
    start: ['Good evening. Shall we?', 'I have read this one before.'],
    took: ['As expected.', 'Page twelve.', 'A footnote, really.'],
    lost: ['Interesting.', 'I shall have to look that up.', 'Hm. That is not in my copy.'],
    check: ['Check, I believe.', 'Your king is awake, I hope?', 'Check. Do wake up.'],
    won: ['A pleasure. Do look at move by move afterwards.'],
    beaten: ['Remarkable. Who are you?', 'I have been up all night for this.'],
  },
};

/** A line for a moment of a game. `n` picks which, so that a game does not say one thing twice running. */
export const line = (who, moment, n = 0) => LINES[who][moment][n % LINES[who][moment].length];
