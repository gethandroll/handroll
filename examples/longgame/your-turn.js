// "Your turn" messages for games with a friend. This file does nothing by itself: an app's script has to be called
// script.js and needs its owner's yes, which an app added from an example cannot bring along. So the person's agent turns
// it on: copy this file to script.js with write_app_files, publish, and ask with change_script_grants for
//   { "on_record": ["turn"], "records": { "turn": "read" }, "notify": true }
// Then both players switch notifications on in the app's settings. Handroll sends a message to everybody in the app, not
// to one person, so it says whose turn it is: the one who just moved gets it too. At most 20 go out a day.

const SAYS = {
  offer: (one) => [`${one} offers a draw`, 'Open the game to answer.'],
  accept: () => ['Draw agreed', 'The game is over.'],
  decline: (one) => ['No draw', `${one} plays on.`],
  resign: (one) => [`${one} gave up`, 'The game is over.'],
  close: () => ['Game closed', 'Nobody lost.'],
};

/** The message for one turn. A move's number tells the side: White made numbers 0, 2, 4 and so on. */
export function messageFor({ match, act, number, move }) {
  const url = `/#friend/${match}`;
  if (act === 'move') {
    const [mover, next] = number % 2 ? ['Black', 'White'] : ['White', 'Black'];
    return { title: `${next}, it is your turn`, body: `${mover} moved ${move.slice(0, 2)} to ${move.slice(2, 4)}, move ${Math.floor(number / 2) + 1}.`, url };
  }
  const [title, body] = SAYS[act]('Your friend');
  return { title, body, url };
}

export async function onRecord(events, ctx) {
  // The last thing that happened in each game: a batch can hold several, and one message a game is enough.
  const latest = new Map();
  for (const { action, after } of events) if (action === 'record.create' && after && after.act !== 'forget') latest.set(after.match, after);
  let sent = 0;
  for (const turn of latest.values()) {
    try {
      await ctx.notify(messageFor(turn));
      sent++;
    } catch (error) {
      if (error.code !== 'conflict') throw error;
      ctx.log('No more messages today: the day’s 20 are used up');
      break;
    }
  }
  return { sent };
}
