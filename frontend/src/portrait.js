import { samples } from '../../server/replay.js';
import { responseLines } from './playStyle.js';

export function trainingRound(row) {
  const { replay, seat } = row;
  return { version: 1, id: replay.id, mode: replay.mode, ended: replay.ended,
    discards: samples(replay, seat), responses: responseLines(row) };
}

export function portrait() {
  return { rounds: 0, discards: 0, responses: 0, first: Infinity, last: 0, rates: {} };
}

export function analyze(p, round) {
  if (!round.discards.length && !round.responses.length) return;
  p.rounds++;
  p.first = Math.min(p.first, round.ended);
  p.last = Math.max(p.last, round.ended);
  p.discards += round.discards.length;
  p.responses += round.responses.length;
  const mark = (name, hit) => {
    const r = p.rates[name] ??= { hits: 0, chances: 0 };
    r.chances++;
    if (hit) r.hits++;
  };
  for (const r of round.responses) {
    if (r.choices.includes('hu')) {
      mark('有胡未胡', r.action !== 'hu');
    } else if (r.choices.some(a => ['chi','peng','gang'].includes(a))) {
      const claim = r.action !== 'pass';
      mark('主动吃碰杠', claim);
      mark(r.seat === r.dealer ? '庄家吃碰杠' : '闲家吃碰杠', claim);
    }
  }
  for (const s of round.discards) {
    const { tile, choices, hand, wang, remaining } = s;
    const compare = (label, predicate) => {
      if (choices.some(predicate) && !choices.every(predicate)) mark(label, predicate(tile));
    };
    const count = t => hand.filter(v => v === t).length;
    const neighbor = (t,d) => hand.some(v => v !== wang && Math.floor(t/10) === Math.floor(v/10) && Math.abs(t-v) === d);
    const isolated = t => t !== wang && count(t) === 1 && !neighbor(t,1) && !neighbor(t,2);
    const sequence = t => [-2,-1,0].some(offset => [0,1,2].every(i => {
      const v = t + offset + i;
      return v !== wang && Math.floor(v/10) === Math.floor(t/10) && hand.includes(v);
    }));
    compare('打出王牌', t => t === wang);
    compare('拆对子', t => t !== wang && count(t) === 2);
    compare('拆顺子', t => count(t) === 1 && sequence(t));
    compare('拆搭子', t => t !== wang && count(t) === 1 && !sequence(t) && (neighbor(t,1) || neighbor(t,2)));
    // Only count genuine off-suit choices. An exposed off-suit meld would
    // already prevent a pure suit hand.
    const suit = t => Math.floor(t/10);
    const melds = s.exposed[s.seat].flatMap(g => g.tiles ?? []);
    const natural = [...hand,...melds].filter(t => t !== wang);
    const main = [1,2,3].find(k => natural.filter(t => suit(t) === k).length >= 9);
    if (main && melds.every(t => suit(t) === main) && tile !== wang &&
        choices.some(t => t !== wang && suit(t) === main) &&
        choices.some(t => t !== wang && suit(t) !== main)) {
      mark('清一色方向舍杂色', suit(tile) !== main);
    }
    if (Number.isFinite(remaining)) compare(remaining >= 37 ? '前期打孤张' : remaining >= 19 ? '中期打孤张' : '后期打孤张', isolated);
    const seen = new Set(s.discards?.map(d => d.value));
    const pressure = s.ting?.some((flag,i) => flag && i !== s.seat);
    compare(pressure ? '对手报听后打熟张' : '对手未报听打熟张', t => seen.has(t));
  }
}
