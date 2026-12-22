// Round-robin leaderboard and version comparison, both driven by playDuel.

import { playDuel } from './engine.js';

// Every pair meets on the same seed set; a duel already swaps seats, so each
// pairing is seat-fair. League points: 3 win, 1 draw, 0 loss.
export function roundRobinLeaderboard(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const fixtures = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = playDuel(bots[i], bots[j], seed);
        const a = table.get(bots[i].id);
        const b = table.get(bots[j].id);
        const scoreA = log.total[bots[i].id];
        const scoreB = log.total[bots[j].id];
        a.played++; b.played++;
        a.scoreFor += scoreA; a.scoreAgainst += scoreB;
        b.scoreFor += scoreB; b.scoreAgainst += scoreA;
        if (scoreA > scoreB) { a.wins++; b.losses++; a.points += 3; }
        else if (scoreB > scoreA) { b.wins++; a.losses++; b.points += 3; }
        else { a.draws++; b.draws++; a.points += 1; b.points += 1; }
        fixtures.push({ a: bots[i].id, b: bots[j].id, seed, scoreA, scoreB, hash: log.hash });
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.scoreFor / r.played, diff: r.scoreFor - r.scoreAgainst }))
    .sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore);
  return { rows, fixtures, seeds };
}

// Version X vs version Y against the same opponents on the same seeds.
// Lists every order whose winner or profit changed between the two versions.
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const duels = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = playDuel(versionX, opponent, seed);
      const logY = playDuel(versionY, opponent, seed);
      totalX += logX.total[versionX.id];
      totalY += logY.total[versionY.id];
      duels.push({
        opponent: opponent.id, seed,
        scoreX: logX.total[versionX.id], scoreY: logY.total[versionY.id],
        opponentVsX: logX.total[opponent.id], opponentVsY: logY.total[opponent.id],
        hashX: logX.hash, hashY: logY.hash,
      });
      for (const leg of ['leg1', 'leg2']) {
        logX[leg].forEach((rowX, i) => {
          const rowY = logY[leg][i];
          const versionSeat = leg === 'leg1' ? 0 : 1;
          const winnerX = rowX.winner < 0 ? 'none' : rowX.winner === versionSeat ? versionX.id : opponent.id;
          const winnerY = rowY.winner < 0 ? 'none' : rowY.winner === versionSeat ? versionY.id : opponent.id;
          if (winnerX !== winnerY || rowX.profit !== rowY.profit) {
            changedOrders.push({
              opponent: opponent.id, seed, leg, index: rowX.index,
              size: rowX.size, ceiling: rowX.ceiling,
              bidX: rowX.bids[versionSeat], bidY: rowY.bids[versionSeat],
              winnerX, winnerY, profitX: rowX.profit, profitY: rowY.profit,
              whyX: rowX.why, whyY: rowY.why,
            });
          }
        });
      }
    }
  }
  return { versionX, versionY, opponents, seeds, duels, changedOrders, totalX, totalY, delta: totalY - totalX };
}
