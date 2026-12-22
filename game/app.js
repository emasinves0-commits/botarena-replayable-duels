// BotArena screens: arena live duel, replay, leaderboard, version
// comparison, developer page. Every number comes from engine.js playDuel.

import { playDuel, exportDuelLogJson, importDuelLogJson, ORDERS_PER_LEG } from './engine.js';
import { BUILT_IN_BOTS, botById } from './bots.js';
import { roundRobinLeaderboard, compareBotVersions } from './league.js';

const params = new URLSearchParams(location.hash.replace(/^#/, ''));
const state = {
  screen: params.get('screen') || 'arena',
  botA: params.get('a') || 'taktik',
  botB: params.get('b') || 'marge',
  seed: Number(params.get('seed') || 42137),
  leg: Number(params.get('leg') || 1),
  step: Number(params.get('step') || 9),
  playing: false,
  timer: null,
  imported: null,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function currentLog() {
  return state.imported || playDuel(botById(state.botA), botById(state.botB), state.seed);
}

function botOptions(selected) {
  return BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');
}

function renderTabs() {
  const tabs = [['arena', 'Arena'], ['replay', 'Replay'], ['board', 'Leaderboard'], ['compare', 'Compare versions'], ['dev', 'Developer']];
  $('tabs').innerHTML = tabs.map(([id, label]) =>
    `<button data-screen="${id}" class="${state.screen === id ? 'on' : ''}">${label}</button>`).join('');
  $('tabs').querySelectorAll('button').forEach((btn) =>
    btn.addEventListener('click', () => { state.screen = btn.dataset.screen; stopPlay(); render(); }));
}

function headSeed(log) {
  $('head-seed').textContent = 'seed ' + log.seed;
  $('head-hash').textContent = 'duel log ' + log.hash;
}

// One order in full: both hidden bids revealed, winner, capacity, score, why.
function orderView(log, leg, step, title) {
  const rows = leg === 1 ? log.leg1 : log.leg2;
  const row = rows[Math.min(step, ORDERS_PER_LEG) - 1];
  const seatBots = leg === 1 ? [botById(log.botA), botById(log.botB)] : [botById(log.botB), botById(log.botA)];
  const card = (s) => `
    <section class="botcard ${s === 0 ? 'a' : 'b'}${row.winner === s ? ' winner' : ''}">
      <h2>${esc(seatBots[s].name)} ${row.winner === s ? '★ WINS' : ''}</h2>
      <div class="tag">seat ${s + 1}${s === 0 ? ' · tie priority' : ''} · ${esc(seatBots[s].tagline)}</div>
      <div class="bidlabel">SEALED BID</div>
      <div class="bignum">${row.bids[s] === null ? 'PASS' : row.bids[s]}</div>
      <div>${row.problems[s] ? 'invalid: ' + esc(row.problems[s]) : 'valid · profit if won: ' + (row.bids[s] - row.cost) + ' pts'}</div>
      <div class="capbar"><div class="capfill" style="width:${row.capacityAfter[s] / 24 * 100}%"></div></div>
      <div class="stats">
        <div><small>CAPACITY LEFT</small>${row.capacityAfter[s]} / 24</div>
        <div><small>LEG SCORE</small>${row.scoreAfter[s]} pts</div>
      </div>
    </section>`;
  const strip = rows.map((r) =>
    `<div class="cell ${r.winner === 0 ? 'wa' : r.winner === 1 ? 'wb' : 'none'}${r.index === row.index ? ' cur' : ''}" data-step="${r.index}">${r.index}</div>`).join('');
  return `
    <div class="duelgrid">${card(0)}
      <section class="ordercard">
        <h3>${title} · LEG ${leg}/2 · ORDER ${row.index}/${ORDERS_PER_LEG}</h3>
        <div class="ordernums">
          <div><b>${row.size}</b><span>CAPACITY UNITS</span></div>
          <div><b>${row.ceiling}</b><span>PRICE CEILING</span></div>
          <div><b>${row.cost}</b><span>COST 3×${row.size}</span></div>
        </div>
        <div class="ruleline">lowest valid bid wins · bid must beat cost ${row.cost}, ≤ ceiling ${row.ceiling}</div>
        <div style="font-size:22px;font-weight:800;margin-top:10px">winner earns bid − cost = ${row.profit} pts · spends ${row.winner >= 0 ? row.size : 0} capacity</div>
      </section>${card(1)}
    </div>
    <div class="why">Why: ${esc(row.why)}<small>duel total so far — ${esc(botById(log.botA).name)} ${log.total[log.botA]} pts vs ${esc(botById(log.botB).name)} ${log.total[log.botB]} pts over both legs · seats swap in leg 2, capacity resets to 24</small></div>
    <div class="strip">${strip}</div>`;
}

function stepControls() {
  return `<div class="controls">
    <button class="btn" id="prev">◀ step back</button>
    <button class="btn" id="play">${state.playing ? '❚❚ pause' : '▶ play'}</button>
    <button class="btn" id="next">step forward ▶</button>
    <label>leg <select id="leg"><option value="1"${state.leg === 1 ? ' selected' : ''}>1</option><option value="2"${state.leg === 2 ? ' selected' : ''}>2 (seats swapped)</option></select></label>
    <label>order <input id="step" type="number" min="1" max="30" value="${state.step}" style="width:90px"></label>
  </div>`;
}

function wireSteps() {
  const go = (step) => { state.step = Math.max(1, Math.min(30, step)); render(); };
  $('prev').onclick = () => go(state.step - 1);
  $('next').onclick = () => go(state.step + 1);
  $('step').onchange = (e) => go(Number(e.target.value));
  $('leg').onchange = (e) => { state.leg = Number(e.target.value); render(); };
  $('play').onclick = () => state.playing ? stopPlay() : startPlay();
  document.querySelectorAll('.cell').forEach((c) => c.onclick = () => go(Number(c.dataset.step)));
}

function startPlay() {
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.step >= 30 && state.leg === 2) return stopPlay();
    if (state.step >= 30) { state.leg = 2; state.step = 1; } else state.step++;
    render();
  }, 900);
  render();
}
function stopPlay() { state.playing = false; clearInterval(state.timer); }

function arenaScreen() {
  const log = currentLog();
  headSeed(log);
  $('screen').innerHTML = `
    <div class="controls">
      <label>Bot A <select id="botA">${botOptions(state.botA)}</select></label>
      <label>Bot B <select id="botB">${botOptions(state.botB)}</select></label>
      <label>Seed <input id="seed" type="number" value="${state.seed}" style="width:140px"></label>
      <button class="btn" id="run">Run duel</button>
      <span style="font-size:20px;font-weight:800">30 orders × 2 legs (seats swapped) · start capacity 24 · cost 3/unit</span>
    </div>
    ${stepControls()}
    ${orderView(log, state.leg, state.step, 'LIVE DUEL')}`;
  $('run').onclick = () => {
    state.botA = $('botA').value; state.botB = $('botB').value;
    state.seed = Number($('seed').value); state.imported = null; state.step = 1; state.leg = 1; render();
  };
  wireSteps();
}

function replayScreen() {
  const log = currentLog();
  headSeed(log);
  $('screen').innerHTML = `
    <div class="panel" style="margin-bottom:12px">
      <span class="bigseed">seed ${log.seed}</span>
      <span class="bigseed" style="color:#f5b301"> · ${log.hash}</span>
      <div style="font-size:23px;font-weight:700">Replay: ${esc(botById(log.botA).name)} vs ${esc(botById(log.botB).name)} — same seed + same bots always rebuild this exact log. Final: ${log.total[log.botA]}–${log.total[log.botB]} (${log.winner === 'draw' ? 'draw' : esc(botById(log.winner).name) + ' wins the duel'}).</div>
      <div class="controls" style="margin-top:10px">
        <label>open seed <input id="rseed" type="number" value="${state.seed}" style="width:140px"></label>
        <label>Bot A <select id="botA">${botOptions(state.botA)}</select></label>
        <label>Bot B <select id="botB">${botOptions(state.botB)}</select></label>
        <button class="btn" id="open">Open replay</button>
      </div>
    </div>
    ${stepControls()}
    ${orderView(log, state.leg, state.step, 'REPLAY')}`;
  $('open').onclick = () => {
    state.seed = Number($('rseed').value); state.botA = $('botA').value; state.botB = $('botB').value;
    state.imported = null; render();
  };
  wireSteps();
}

function boardScreen() {
  const seeds = [42137, 777, 20261228];
  const { rows, fixtures } = roundRobinLeaderboard(BUILT_IN_BOTS, seeds);
  $('head-seed').textContent = '3 seeds';
  $('head-hash').textContent = fixtures.length + ' duels · every pair, seats swapped per duel';
  $('screen').innerHTML = `
    <div class="panel">
      <h2>Round-robin leaderboard — ${BUILT_IN_BOTS.length} bots, ${fixtures.length} duels (3 seeds × 15 pairs)</h2>
      <div style="font-size:21px;font-weight:700;margin-bottom:8px">league points 3 win / 1 draw / 0 loss · each duel = 30 orders twice, seats swapped, capacity 24</div>
      <table><tr><th># bot</th><th>played</th><th>W</th><th>D</th><th>L</th><th>league pts</th><th>avg score</th><th>diff</th></tr>
      ${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i + 1}. ${esc(r.bot.name)} <small style="font-weight:600">${esc(r.bot.tagline)}</small></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.points}</td><td>${r.avgScore.toFixed(1)}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}
      </table>
      <div style="font-size:20px;margin-top:10px">Developer: a bot is <span class="mono">bid(state) → integer | null</span> (visible state only) · duel logs export/import as JSON, import refuses hash mismatch · add a bot in <span class="mono">game/bots.js</span></div>
      <div style="font-size:20px;margin-top:6px" class="mono">latest fixture: ${esc(fixtures[fixtures.length - 1].a)} ${fixtures[fixtures.length - 1].scoreA}–${fixtures[fixtures.length - 1].scoreB} ${esc(fixtures[fixtures.length - 1].b)} · ${fixtures[fixtures.length - 1].hash}</div>
    </div>`;
}

function compareScreen() {
  const opponents = [botById('marge'), botById('taktik'), botById('ledger')];
  const seeds = [42137, 777, 20261228];
  const cmp = compareBotVersions(botById('sprint'), botById('sprint-v2'), opponents, seeds);
  $('head-seed').textContent = '3 seeds';
  $('head-hash').textContent = 'same 3 opponents · same seeds · only the version changes';
  const shown = cmp.changedOrders.slice(0, 5);
  $('screen').innerHTML = `
    <div class="panel">
      <h2>Version comparison: Sprint → Sprint v2</h2>
      <div style="display:flex;gap:36px;align-items:center">
        <div><div class="delta">${cmp.delta >= 0 ? '+' : ''}${cmp.delta} pts</div><div style="font-size:21px;font-weight:700">v2 total ${cmp.totalY} vs v1 ${cmp.totalX} over ${cmp.duels.length} duels</div></div>
        <table style="flex:1"><tr><th>opponent</th><th>seed</th><th>v1</th><th>v2</th><th>Δ</th></tr>
        ${cmp.duels.map((d) => `<tr><td>${esc(botById(d.opponent).name)}</td><td>${d.seed}</td><td>${d.scoreX}</td><td>${d.scoreY}</td><td>${d.scoreY - d.scoreX >= 0 ? '+' : ''}${d.scoreY - d.scoreX}</td></tr>`).join('')}
        </table>
      </div>
      <h2 style="margin-top:14px">${cmp.changedOrders.length} orders changed result (first ${shown.length})</h2>
      <table class="changed"><tr><th>vs</th><th>leg/order</th><th>size/ceiling</th><th>bid v1→v2</th><th>winner v1→v2</th><th>profit v1→v2</th></tr>
      ${shown.map((c) => `<tr><td>${esc(botById(c.opponent).name)} s${c.seed}</td><td>${c.leg} #${c.index}</td><td>${c.size} / ${c.ceiling}</td><td>${c.bidX ?? 'pass'} → ${c.bidY ?? 'pass'}</td><td>${esc(c.winnerX)} → ${esc(c.winnerY)}</td><td>${c.profitX} → ${c.profitY}</td></tr>`).join('')}
      </table>
    </div>`;
}

function devScreen() {
  const log = currentLog();
  headSeed(log);
  $('screen').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <section class="panel"><h2>Bot interface</h2>
        <div style="font-size:21px;font-weight:600">A bot is one function. It sees only the visible state and returns an integer bid or <span class="mono">null</span> to pass. Valid: above cost 3×size, at most the ceiling, enough capacity left.</div>
        <pre>export const myBot = {
  id: 'my-bot', name: 'MyBot',
  bid(state) {
    // state: { order:{index,size,ceiling},
    //   ordersLeft, capacityLeft, score,
    //   seat, history }  // revealed bids only
    const cost = 3 * state.order.size;
    if (state.order.size &gt; state.capacityLeft) return null;
    return Math.min(state.order.ceiling, cost + 2);
  }
};
// add it to BUILT_IN_BOTS in game/bots.js</pre>
        <div style="font-size:20px">Built-ins: ${BUILT_IN_BOTS.map((b) => esc(b.name)).join(' · ')}</div>
      </section>
      <section class="panel"><h2>Duel log JSON export / import</h2>
        <div style="font-size:21px;font-weight:600">Export the full log (seed ${log.seed}, ${log.hash}); import replays it through the engine and refuses any hash mismatch.</div>
        <div class="controls" style="margin:10px 0">
          <button class="btn" id="export">Export JSON</button>
          <button class="btn" id="import">Import + verify hash</button>
          <span id="devmsg" style="font-size:20px;font-weight:800"></span>
        </div>
        <textarea id="logjson" placeholder="duel log JSON"></textarea>
      </section>
    </div>`;
  $('export').onclick = () => { $('logjson').value = exportDuelLogJson(log); $('devmsg').textContent = 'exported ' + log.hash; };
  $('import').onclick = () => {
    try {
      state.imported = importDuelLogJson($('logjson').value, botById);
      state.screen = 'replay'; render();
    } catch (err) { $('devmsg').textContent = 'refused: ' + err.message; }
  };
}

function render() {
  renderTabs();
  ({ arena: arenaScreen, replay: replayScreen, board: boardScreen, compare: compareScreen, dev: devScreen })[state.screen]();
}
render();
