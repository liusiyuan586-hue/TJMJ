import { HuCalculator } from './core/HuCalculator.js';

// Theoretical self-draw waits after the chosen discard, excluding tiles
// already exhausted in the player's own hand and the visible table.
export function waitCount(s) {
  const hand = [...s.hand];
  hand.splice(hand.indexOf(s.tile),1);
  const exposedGroups = s.exposed[s.seat];
  if (hand.length + exposedGroups.length * 3 !== 13) return null;
  const seen = [...s.hand, ...s.discards.map(d => d.value),
    ...s.exposed.flatMap(groups => groups.flatMap(g => g.tiles || []))];
  return HuCalculator.getWinningTiles(hand,s.wang,s.di,{ exposedGroups })
    .filter(t => seen.filter(v => v === t).length < 4).length;
}
