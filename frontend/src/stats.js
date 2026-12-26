import { samples } from '../../server/replay.js';
import { emptyStyle, roundStyle, mergeStyle } from './playStyle.js';
import { analyze, portrait } from './portrait.js';

// Reduce once on open so switching filters never scans the full frames again.
export function personalRound({ replay, seat, responses }) {
  const { ended, mode, winners, changes, falseHu, settlement, winWasDiscard } = replay;
  const win = falseHu == null && winners.includes(seat);
  // Some multi-winner and gang settlements have no discard flag. The payment
  // list identifies the sole liable player even in those older replays.
  const payments = settlement?.payments;
  const solePayer = payments?.length === 1 ? payments[0].payer : null;
  const discardWin = solePayer != null || winWasDiscard === true;
  const discards = samples(replay, seat);
  const profile = portrait();
  analyze(profile, { ended, discards, responses: (responses ?? []).filter(r => r.seat === seat) });
  return {
    ended, mode, score: changes[seat], win,
    selfDraw: win && !discardWin,
    liable: !win && falseHu == null && winners.length > 0 && discardWin &&
      (solePayer != null ? solePayer === seat : changes[seat] < 0),
    samples: discards.length, profile,
    style: roundStyle(replay, seat, win, discards, responses),
  };
}

export function statistics(rounds, mode, limit) {
  const selected = rounds.filter(r => !mode || r.mode === mode)
    .sort((a,b) => a.ended - b.ended).slice(-limit);
  const result = { count: selected.length, wins: 0, selfDraws: 0, liable: 0, style: emptyStyle(), profile: portrait(),
    total: 0, trend: [0], samples: 0, sampledRounds: 0, single: 0, multi: 0 };
  for (const r of selected) {
    mergeStyle(result.style, r.style);
    for (const [key, rate] of Object.entries(r.profile.rates)) {
      const total = result.profile.rates[key] ??= { hits:0, chances:0 };
      total.hits += rate.hits;
      total.chances += rate.chances;
    }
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
