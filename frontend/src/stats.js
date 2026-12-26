import { samples } from '../../server/replay.js';

// Reduce once on open so switching filters never scans the full frames again.
export function personalRound({ replay, seat }) {
  const { ended, mode, winners, changes, falseHu, settlement, winWasDiscard } = replay;
  const win = falseHu == null && winners.includes(seat);
  // Some multi-winner and gang settlements have no discard flag. The payment
  // list identifies the sole liable player even in those older replays.
  const payments = settlement?.payments;
  const solePayer = payments?.length === 1 ? payments[0].payer : null;
  const discardWin = solePayer != null || winWasDiscard === true;
  return {
    ended, mode, score: changes[seat], win,
    selfDraw: win && !discardWin,
    liable: !win && falseHu == null && winners.length > 0 && discardWin &&
      (solePayer != null ? solePayer === seat : changes[seat] < 0),
    samples: samples(replay, seat).length,
  };
}

export function statistics(rounds, mode, limit) {
  const selected = rounds.filter(r => !mode || r.mode === mode)
    .sort((a,b) => a.ended - b.ended).slice(-limit);
  const result = { count: selected.length, wins: 0, selfDraws: 0, liable: 0,
    total: 0, trend: [0], samples: 0, sampledRounds: 0, single: 0, multi: 0 };
  for (const r of selected) {
    if (r.win) result.wins++;
    if (r.selfDraw) result.selfDraws++;
    if (r.liable) result.liable++;
    result.total += r.score;
    result.trend.push(result.total);
    result.samples += r.samples;
    if (r.samples) result.sampledRounds++;
    if (r.mode === 'single') result.single += r.samples;
    else result.multi += r.samples;
  }
  return result;
}
