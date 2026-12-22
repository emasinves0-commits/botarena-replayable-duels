// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A bot is a function bid(state) -> integer bid | null (pass). State shows
// only what the rules allow: order size, price ceiling, own capacity left,
// orders left, own score, seat, and the public history of revealed bids.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// mulberry32: small seeded PRNG, identical in every browser and in Node.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel come from the seed alone: size 1..5, ceiling 8..28.
export function ordersFromSeed(seed) {
  const rand = seededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function costOf(order) {
  return COST_PER_UNIT * order.size;
}

// A bid counts only above cost, at or under the ceiling, with capacity left.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'pass';
  if (!Number.isInteger(bid)) return 'not an integer';
  if (bid <= costOf(order)) return 'at or below cost ' + costOf(order);
  if (bid > order.ceiling) return 'above ceiling ' + order.ceiling;
  if (order.size > capacityLeft) return 'needs ' + order.size + ' capacity, only ' + capacityLeft + ' left';
  return null;
}

function clampBid(bot, state) {
  const raw = bot.bid(state);
  return raw === null || raw === undefined ? null : Math.round(raw);
}

// One leg: both bots bid hidden on each order; lowest valid bid wins, the
// seat-1 bot takes equal bids (fixed seat priority, shown in the app).
export function playLeg(botSeat1, botSeat2, orders, legNumber) {
  const seats = [
    { bot: botSeat1, capacity: START_CAPACITY, score: 0, won: 0 },
    { bot: botSeat2, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const history = [];
  const rows = orders.map((order, i) => {
    const bids = seats.map((seat, s) =>
      clampBid(seat.bot, {
        order, ordersLeft: ORDERS_PER_LEG - i, capacityLeft: seat.capacity,
        score: seat.score, seat: s + 1, history: history.slice(),
      }));
    const problems = bids.map((bid, s) => bidProblem(bid, order, seats[s].capacity));
    const valid = problems.map((p) => p === null);
    let winner = -1;
    if (valid[0] && valid[1]) winner = bids[0] <= bids[1] ? 0 : 1;
    else if (valid[0]) winner = 0;
    else if (valid[1]) winner = 1;
    let profit = 0;
    if (winner >= 0) {
      profit = bids[winner] - costOf(order);
      seats[winner].capacity -= order.size;
      seats[winner].score += profit;
      seats[winner].won += 1;
    }
    const row = {
      leg: legNumber, index: order.index, size: order.size, ceiling: order.ceiling,
      cost: costOf(order), bids, problems, winner, profit,
      capacityAfter: [seats[0].capacity, seats[1].capacity],
      scoreAfter: [seats[0].score, seats[1].score],
      why: explainRow(order, bids, problems, winner, seats),
    };
    history.push(row);
    return row;
  });
  return {
    rows,
    score: [seats[0].score, seats[1].score],
    capacityLeft: [seats[0].capacity, seats[1].capacity],
    won: [seats[0].won, seats[1].won],
  };
}

// Plain-words reason an order was won, lost, tied or left unfilled, plus the
// counterfactual a developer actually wants: the dearest bid that still won.
export function explainRow(order, bids, problems, winner, seats) {
  const cost = costOf(order);
  if (winner < 0) {
    if (order.ceiling <= cost) return 'unfilled: ceiling ' + order.ceiling + ' never beats cost ' + cost;
    return 'unfilled: no valid bid (' + problems.map((p) => p || 'valid').join(' / ') + ')';
  }
  const loser = 1 - winner;
  if (problems[loser]) return 'seat ' + (winner + 1) + ' alone valid; rival: ' + problems[loser];
  if (bids[0] === bids[1]) return 'equal bids ' + bids[0] + ': seat 1 priority decides';
  const headroom = bids[loser] - 1 - bids[winner];
  return 'lowest bid wins by ' + (bids[loser] - bids[winner]) +
    '; winner could have bid ' + (bids[winner] + headroom) + ' and still won (+' + headroom + ' pts left on table)';
}

// A duel is the same 30 orders twice, seats swapped, capacity reset to 24.
export function playDuel(botA, botB, seed) {
  const orders = ordersFromSeed(seed);
  const leg1 = playLeg(botA, botB, orders, 1);
  const leg2 = playLeg(botB, botA, orders, 2);
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    game: 'BotArena', version: 1, seed,
    botA: botA.id, botB: botB.id,
    seatPriority: 'seat 1 wins equal bids',
    orders, leg1: leg1.rows, leg2: leg2.rows,
    legScores: { leg1: leg1.score, leg2: leg2.score },
    total: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? 'draw' : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = duelLogHash(log);
  return log;
}

// FNV-1a over the canonical log text: same seed + same bots, same hash.
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'fnv1a-' + h.toString(16).padStart(8, '0');
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// Import replays the log through the engine and refuses a hash mismatch.
export function importDuelLogJson(text, botById) {
  const log = JSON.parse(text);
  if (log.game !== 'BotArena') throw new Error('not a BotArena duel log');
  const rebuilt = playDuel(botById(log.botA), botById(log.botB), log.seed);
  if (rebuilt.hash !== log.hash) throw new Error('hash mismatch: log ' + log.hash + ' vs replay ' + rebuilt.hash);
  return rebuilt;
}
