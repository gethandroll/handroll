import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import {
  N, ROUNDS, VAL, NAME, PRICE, ARMY_MAX, TACTICS, BOSSES,
  newRun, startRound, moves, applyMove, clone, threatened, deploySquares, enemiesLeft,
  enemyChoose, bossTick, captureReward, finishRound, makeShop, has,
} from './game.js';
import { pieceSvg } from './pieces.js';

const SAVE = 'pawnroll-run-v1';
const $ = (s) => document.querySelector(s);

let run = null;
let sel = null; // {kind: 'board', i} | {kind: 'reserve', k}
let busy = false;

function save() {
  if (run && run.phase !== 'over') localStorage.setItem(SAVE, JSON.stringify(run));
  else localStorage.removeItem(SAVE);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function show(id) {
  for (const s of ['title', 'battle', 'shop', 'over']) $(`#${s}`).hidden = s !== id;
}

function say(text) { $('#msg').textContent = text; }

// Populate title crest with woodcut SVG pieces
function initCrest() {
  const crest = $('#crest-pieces');
  if (!crest) return;
  const left = pieceSvg('N', 'mine');
  const mid = pieceSvg('K', 'mine');
  mid.classList.add('hero');
  const right = pieceSvg('W', 'foe');
  crest.replaceChildren(left, mid, right);
}

// ---------- Title ----------

async function renderTitle() {
  show('title');
  $('#continue').hidden = !localStorage.getItem(SAVE);
  const best = $('#best');
  try {
    const { records } = await handroll.records.list({ kind: 'run', limit: 200 });
    const top = records
      .map((r) => r.data)
      .sort((a, b) => (b.won - a.won) || (b.rounds_cleared - a.rounds_cleared) || (b.captures - a.captures))
      .slice(0, 5);
    best.replaceChildren(...top.map((d) => {
      const li = el('li', d.won ? 'is-win' : null);
      li.append(
        el('span', null, d.won ? '★ Victory' : `Round ${d.rounds_cleared}/${ROUNDS}`),
        el('span', null, `${d.captures} cap · ${d.gold_earned ?? 0}g`),
      );
      return li;
    }));
    $('#empty').hidden = top.length > 0;
  } catch {
    $('#empty').hidden = true;
    best.replaceChildren(el('li', 'muted', 'Best runs are unavailable offline.'));
  }
}

// ---------- Battle ----------

function targetsFor(bt) {
  if (!sel) return [];
  return sel.kind === 'board' ? moves(run, bt, sel.i) : deploySquares(run, bt);
}

function risky(bt, to) {
  const sim = clone(bt);
  if (sel.kind === 'board') applyMove(run, sim, sel.i, to);
  else sim.board[to] = { t: bt.reserve[sel.k], s: 'p' };
  return threatened(run, sim, to, 'e');
}

function renderBattle() {
  show('battle');
  const bt = run.bt;
  $('#hud-round').textContent = `${run.round}/${ROUNDS}`;
  $('#hud-gold').textContent = `${run.gold}g`;
  const left = bt.limit - bt.turn + 1;
  $('#hud-turn').textContent = `${bt.turn}/${bt.limit}`;
  $('#hud-turn').classList.toggle('warn', left <= 4);

  const boss = BOSSES[run.round];
  $('#boss').hidden = !boss;
  if (boss) $('#boss').textContent = `BOSS · ${boss.name} — ${boss.desc}`;

  const targets = targetsFor(bt);
  const cells = bt.board.map((p, i) => {
    const [r, c] = [Math.floor(i / N), i % N];
    const b = el('button', `cell ${(r + c) % 2 ? 'dark' : 'light'}`);
    b.type = 'button';
    const label = [`${'abcdef'[c]}${N - r}`];
    if (bt.fallen.includes(i)) { b.classList.add('fallen'); label.push('collapsed'); }
    if (bt.cracked.includes(i)) { b.classList.add('cracked'); label.push('cracked'); }
    if (bt.cursed.includes(i)) { b.classList.add('cursed'); label.push('cursed'); }
    if (bt.last?.includes(i)) b.classList.add('last');
    if (p) {
      b.append(pieceSvg(p.t, p.s === 'p' ? 'mine' : 'foe'));
      label.push(`${p.s === 'p' ? 'your' : 'enemy'} ${NAME[p.t]}`);
    }
    if (sel?.kind === 'board' && sel.i === i) b.classList.add('sel');
    if (targets.includes(i)) {
      b.classList.add(p ? 'cap' : 'move');
      if (risky(bt, i)) { b.classList.add('risky'); label.push('exposed'); }
      label.push(p ? 'capture' : 'move here');
    }
    b.setAttribute('aria-label', label.join(', '));
    b.addEventListener('click', () => onCell(i));
    return b;
  });
  $('#board').replaceChildren(...cells);

  const reserve = $('#reserve');
  reserve.replaceChildren(...bt.reserve.map((t, k) => {
    const b = el('button', 'chip');
    b.type = 'button';
    b.append(pieceSvg(t, 'mine'), el('span', null, NAME[t]));
    b.setAttribute('aria-pressed', String(sel?.kind === 'reserve' && sel.k === k));
    b.addEventListener('click', () => {
      if (busy) return;
      sel = sel?.kind === 'reserve' && sel.k === k ? null : { kind: 'reserve', k };
      if (sel) say(`Deploy your ${NAME[t]} onto a highlighted square. Uses your move.`);
      renderBattle();
    });
    return b;
  }));
  if (!bt.reserve.length) reserve.replaceChildren(el('span', 'muted', 'Empty'));
  renderTacticChips($('#tactics'));
  $('#wait').disabled = busy;
}

function renderTacticChips(box) {
  box.replaceChildren(...run.tactics.map((id) => {
    const s = el('span', 'chip static', TACTICS[id].name);
    s.title = TACTICS[id].desc;
    return s;
  }));
  if (!run.tactics.length) box.replaceChildren(el('span', 'muted', 'None yet'));
}

function onCell(i) {
  if (busy || run.phase !== 'battle') return;
  const bt = run.bt;
  if (sel && targetsFor(bt).includes(i)) {
    if (sel.kind === 'board') playerMove(sel.i, i);
    else playerDeploy(sel.k, i);
    return;
  }
  const p = bt.board[i];
  sel = p && p.s === 'p' && !(sel?.kind === 'board' && sel.i === i) ? { kind: 'board', i } : null;
  if (sel) say(`${NAME[p.t]} selected.`);
  renderBattle();
}

function playerMove(from, to) {
  const bt = run.bt;
  const cap = applyMove(run, bt, from, to);
  sel = null;
  bt.last = null;
  if (cap) {
    const { gain, conscripted } = captureReward(run, cap);
    say(`Captured ${NAME[cap.t]}: +${gain}g.${conscripted ? ' A conscript joins your reserve.' : ''}`);
  } else say('');
  if (!enemiesLeft(bt)) return winRound();
  if (cap && has(run, 'momentum') && !bt.momentumUsed) {
    bt.momentumUsed = true;
    say(`Captured ${NAME[cap.t]}. Momentum: move again!`);
    save();
    return renderBattle();
  }
  endPlayerTurn();
}

function playerDeploy(k, i) {
  const bt = run.bt;
  const t = bt.reserve.splice(k, 1)[0];
  bt.board[i] = { t, s: 'p' };
  sel = null;
  if (has(run, 'quick') && !bt.quickUsed) {
    bt.quickUsed = true;
    say(`${NAME[t]} deployed. Quick Deploy: you still have your move.`);
    save();
    return renderBattle();
  }
  say(`${NAME[t]} deployed.`);
  endPlayerTurn();
}

function endPlayerTurn() {
  busy = true;
  run.bt.enemyPending = true;
  save();
  renderBattle();
  setTimeout(enemyTurn, 420);
}

function enemyTurn() {
  const bt = run.bt;
  bt.enemyPending = false;
  const m = enemyChoose(run, bt);
  if (m) {
    const mover = bt.board[m.from];
    const cap = applyMove(run, bt, m.from, m.to);
    bt.last = [m.from, m.to];
    if (cap?.t === 'K') return lose('Your Commander was captured.');
    if (cap) say(`Enemy ${NAME[mover.t]} took your ${NAME[cap.t]}.`);
  }
  bt.enemyMoves++;
  const lost = bossTick(bt);
  if (lost.some((p) => p.s === 'p' && p.t === 'K')) return lose('Your Commander fell through the floor.');
  const mine = lost.filter((p) => p.s === 'p');
  if (lost.length) say(`The floor gave way${mine.length ? `: lost ${mine.map((p) => NAME[p.t]).join(', ')}` : ''}.`);
  if (!enemiesLeft(bt)) return winRound();
  bt.turn++;
  if (bt.turn > bt.limit) {
    if (run.round === ROUNDS) return lose('The clock ran out before the Hex Warden fell.');
    return winRound(false);
  }
  busy = false;
  save();
  renderBattle();
}

function winRound(cleared = true) {
  busy = false;
  const { bonus, lost } = finishRound(run, cleared);
  if (run.round === ROUNDS) return endRun(true, 'You cleared all eight rounds.');
  run.round++;
  run.phase = 'shop';
  makeShop(run);
  run.shop.note = cleared
    ? `Round cleared! +${bonus}g bonus.`
    : `Time ran out — retreated${lost.length ? `, losing ${lost.map((t) => NAME[t]).join(', ')}` : ''}.${bonus ? ` War Chest: +${bonus}g.` : ''}`;
  save();
  renderShop();
}

function lose(why) {
  busy = false;
  endRun(false, why);
}

async function endRun(won, why) {
  const cleared = won ? ROUNDS : run.round - 1;
  const army = run.bt
    ? [...run.bt.board.filter((p) => p && p.s === 'p' && p.t !== 'K').map((p) => p.t), ...run.bt.reserve]
    : run.army;
  run.phase = 'over';
  run.result = { won, why, cleared };
  save();
  renderOver();
  // A tap meant for the game presses none of the result's buttons: they wait until the tapping stops.
  // The enemy takes 420 ms to answer, so a player's taps can come most of a second apart.
  settle($('#over'), { quiet: 1000 });
  try {
    await handroll.records.create('run', {
      rounds_cleared: cleared, won, captures: run.captures, gold_earned: run.earned,
      tactics: run.tactics.map((id) => TACTICS[id].name), army: army.map((t) => NAME[t]),
    });
  } catch (e) {
    toast(`Run not saved: ${e.message}`);
  }
}

// ---------- Shop ----------

function tarotCard({ art, title, desc, price, onBuy, disabled }) {
  const b = el('button', 'card');
  b.type = 'button';
  const top = el('div', 'card-top');
  const artWrap = el('span', 'card-art');
  artWrap.append(art);
  top.append(artWrap, el('span', 'price', `${price}g`));
  b.append(top, el('strong', null, title), el('span', 'desc', desc));
  b.disabled = disabled;
  b.addEventListener('click', onBuy);
  return b;
}

function renderShop() {
  show('shop');
  const shop = run.shop;
  $('#shop-round').textContent = `Round ${run.round}/${ROUNDS}`;
  $('#shop-gold').textContent = `${run.gold}g`;
  const boss = BOSSES[run.round];
  $('#shop-note').textContent = [shop.note, boss ? `Boss ahead: ${boss.name}. ${boss.desc}` : ''].filter(Boolean).join(' ');

  const full = run.army.length >= ARMY_MAX;
  $('#shop-pieces').replaceChildren(...shop.pieces.map((t, k) => {
    if (!t) return el('div', 'card sold', 'Recruited');
    return tarotCard({
      art: pieceSvg(t, 'mine'),
      title: NAME[t],
      desc: full ? 'Army is full' : `Value ${VAL[t]}`,
      price: PRICE[t],
      disabled: full || run.gold < PRICE[t],
      onBuy: () => {
        run.gold -= PRICE[t];
        run.army.push(t);
        shop.pieces[k] = null;
        save();
        renderShop();
      },
    });
  }));

  $('#shop-tactics').replaceChildren(...shop.tactics.map((id, k) => {
    if (!id) return el('div', 'card sold', 'Learned');
    const tac = TACTICS[id];
    return tarotCard({
      art: el('span', 'card-sigil', '✦'),
      title: tac.name,
      desc: tac.desc,
      price: tac.cost,
      disabled: run.gold < tac.cost,
      onBuy: () => {
        run.gold -= tac.cost;
        run.tactics.push(id);
        shop.tactics[k] = null;
        save();
        renderShop();
      },
    });
  }));
  if (!shop.tactics.length) $('#shop-tactics').replaceChildren(el('p', 'muted', 'You know every tactic.'));

  const reroll = $('#reroll');
  reroll.textContent = `Reroll offers (${shop.reroll}g)`;
  reroll.disabled = run.gold < shop.reroll;

  $('#army-count').textContent = `${run.army.length}/${ARMY_MAX} + Commander`;
  $('#army').replaceChildren(...run.army.map((t, k) => {
    const gain = Math.max(1, Math.floor((PRICE[t] ?? 2) / 2));
    const b = el('button', 'chip');
    b.type = 'button';
    b.append(pieceSvg(t, 'mine'), el('span', null, NAME[t]), el('span', 'chip-sub', `+${gain}g`));
    b.setAttribute('aria-label', `Sell ${NAME[t]} for ${gain} gold`);
    b.addEventListener('click', () => {
      run.army.splice(k, 1);
      run.gold += gain;
      shop.note = `Sold ${NAME[t]} for +${gain}g.`;
      save();
      renderShop();
    });
    return b;
  }));
  if (!run.army.length) $('#army').replaceChildren(el('span', 'muted', 'Only your Commander remains.'));
  renderTacticChips($('#owned'));
  $('#next').textContent = `Start round ${run.round}`;
}

$('#reroll').addEventListener('click', () => {
  const cost = run.shop.reroll;
  if (run.gold < cost) return;
  run.gold -= cost;
  makeShop(run);
  run.shop.reroll = cost + 1;
  save();
  renderShop();
});

$('#next').addEventListener('click', () => {
  startRound(run);
  sel = null;
  say(BOSSES[run.round] ? 'A boss round. Watch the board.' : 'Capture every enemy piece.');
  save();
  renderBattle();
});

// ---------- Over ----------

function renderOver() {
  show('over');
  const { won, why, cleared } = run.result;
  $('#over-title').textContent = won ? 'Victory' : 'Defeat';
  $('#over-why').textContent = why;
  const stats = [
    ['Rounds survived', `${cleared}/${ROUNDS}`],
    ['Captures', run.captures],
    ['Gold earned', `${run.earned}g`],
    ['Tactics', run.tactics.map((id) => TACTICS[id].name).join(', ') || 'None'],
  ];
  $('#over-stats').replaceChildren(...stats.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, String(v))]));
}

// ---------- Wiring ----------

function resume() {
  if (run.phase === 'battle') renderBattle();
  else if (run.phase === 'shop') renderShop();
  else renderOver();
}

function begin() {
  run = newRun();
  sel = null;
  busy = false;
  say('Capture every enemy piece. Tap one of your pieces to move it.');
  save();
  renderBattle();
}

$('#new-run').addEventListener('click', begin);
$('#again').addEventListener('click', begin);
$('#home').addEventListener('click', renderTitle);
$('#continue').addEventListener('click', () => {
  run = JSON.parse(localStorage.getItem(SAVE));
  sel = null;
  busy = false;
  if (run.phase === 'battle') say('Welcome back.');
  resume();
  if (run.phase === 'battle' && run.bt.enemyPending) endPlayerTurn();
});
$('#how-btn').addEventListener('click', () => { $('#how').hidden = !$('#how').hidden; });
$('#wait').addEventListener('click', () => {
  if (busy) return;
  sel = null;
  say('You hold position.');
  endPlayerTurn();
});
$('#forfeit').addEventListener('click', () => {
  if (busy) return;
  $('#forfeit-dialog').showModal();
});
$('#forfeit-cancel').addEventListener('click', () => $('#forfeit-dialog').close());
$('#forfeit-confirm').addEventListener('click', () => {
  $('#forfeit-dialog').close();
  lose('You forfeited the run.');
});

handroll.on('write-failed', (error) => toast(`Not saved: ${error.message}`));
handroll.on('auth-required', () => toast('Sign in again to save your runs.', { action: { label: 'Sign in', onAction: () => location.assign('/install') } }));

initCrest();
renderTitle();
