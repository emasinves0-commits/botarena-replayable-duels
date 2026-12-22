// Built-in deterministic bots. Each is { id, name, tagline, bid(state) }.
// bid returns an integer above cost (3/unit) and at most the ceiling, or
// null to pass. No bot reads the rival's hidden bid or the future orders.

import { COST_PER_UNIT, seededRandom } from './engine.js';

function legal(state, wanted) {
  const cost = COST_PER_UNIT * state.order.size;
  if (state.order.size > state.capacityLeft) return null;
  const bid = Math.min(state.order.ceiling, Math.max(cost + 1, Math.round(wanted)));
  return bid > cost ? bid : null;
}

// Sprint: bids cost+1, wins volume, starves on margin.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', tagline: 'cost+1, wins volume',
  bid: (s) => legal(s, COST_PER_UNIT * s.order.size + 1),
};

// Sprint v2: same hunger, but skips fat low-ceiling orders that eat capacity.
export const sprintV2Bot = {
  id: 'sprint-v2', name: 'Sprint v2', tagline: 'cost+2, skips capacity traps',
  bid: (s) => {
    const marginPerUnit = (s.order.ceiling - COST_PER_UNIT * s.order.size) / s.order.size;
    if (s.order.size >= 4 && marginPerUnit < 1.2) return null;
    return legal(s, COST_PER_UNIT * s.order.size + 2);
  },
};

// Marge: asks 85% of the ceiling, keeps margin, loses cheap orders.
export const margeBot = {
  id: 'marge', name: 'Marge', tagline: '85% of ceiling, margin first',
  bid: (s) => legal(s, s.order.ceiling * 0.85),
};

// Taktik: price of capacity rises as capacity falls and orders run out.
export const taktikBot = {
  id: 'taktik', name: 'Taktik', tagline: 'adapts to capacity + orders left',
  bid: (s) => {
    const cost = COST_PER_UNIT * s.order.size;
    const scarcity = 1 - s.capacityLeft / 24;
    const urgency = s.ordersLeft <= 6 ? -0.25 : 0;
    const share = 0.62 + scarcity * 0.38 + urgency;
    return legal(s, cost + (s.order.ceiling - cost) * Math.max(0.08, share));
  },
};

// Ledger: shadow-prices each capacity unit from revealed history; passes
// when the ceiling cannot pay the going rate for the units it would burn.
export const ledgerBot = {
  id: 'ledger', name: 'Ledger', tagline: 'shadow price per capacity unit',
  bid: (s) => {
    const cost = COST_PER_UNIT * s.order.size;
    const won = s.history.filter((r) => r.winner >= 0);
    const goingRate = won.length
      ? won.reduce((sum, r) => sum + r.profit / r.size, 0) / won.length
      : 2.4;
    const reserve = s.capacityLeft <= 8 ? 1.35 : 1;
    const wanted = cost + goingRate * reserve * s.order.size;
    if (wanted > s.order.ceiling && s.ordersLeft > 5) return null;
    return legal(s, wanted);
  },
};

// Zufall-fix: seeded pseudo-random, reseeded from visible state only, so the
// same duel always replays identically.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random',
  bid: (s) => {
    const rand = seededRandom(1000 * s.seat + 97 * s.order.index + 13 * s.capacityLeft + s.score);
    const cost = COST_PER_UNIT * s.order.size;
    if (rand() < 0.15) return null;
    return legal(s, cost + 1 + rand() * (s.order.ceiling - cost - 1));
  },
};

export const BUILT_IN_BOTS = [sprintBot, sprintV2Bot, margeBot, taktikBot, ledgerBot, zufallFixBot];

export function botById(id) {
  const bot = BUILT_IN_BOTS.find((b) => b.id === id);
  if (!bot) throw new Error('unknown bot: ' + id);
  return bot;
}
