import { HuCalculator } from '../core/HuCalculator.js';
import { is258 } from '../core/constants.js';

const ALL_TILES = [1, 2, 3].flatMap(suit =>
  Array.from({ length: 9 }, (_, index) => suit * 10 + index + 1)
);

const tileSuit = tile => Math.floor(tile / 10);
const tileRank = tile => tile % 10;

/**
 * 桃江麻将普通难度 NPC。
 * 以规则合法性为前提，综合听牌、有效进张、牌型潜力、王价值和防守风险。
 */
export class NpcStrategy {
  constructor(handTiles, wangTile, exposed = [], discards = [], deckRemaining = 108, options = {}) {
    this.hand = [...handTiles];
    this.wangTile = wangTile;
    this.exposed = exposed || [];
    this.discards = (discards || []).map(item => typeof item === 'object' ? item.value ?? item.tile : item);
    this.deckRemaining = deckRemaining;
    this.difficulty = ['easy', 'normal', 'hard', 'expert'].includes(options.difficulty)
      ? options.difficulty
      : 'normal';
    this.random = typeof options.random === 'function' ? options.random : Math.random;
    this.visibleCounts = this.buildVisibleCounts();
    this.targetPattern = this.chooseTargetPattern(this.hand, this.exposed);
  }

  huOptions(extraGroups = this.exposed) {
    return { exposedGroups: extraGroups || [] };
  }

  buildVisibleCounts() {
    const counts = new Map();
    const add = tile => {
      if (Number.isInteger(tile)) counts.set(tile, (counts.get(tile) || 0) + 1);
    };
    this.hand.forEach(add);
    this.discards.forEach(add);
    this.exposed.flatMap(group => group.tiles || []).forEach(add);
    return counts;
  }

  chooseDiscard() {
    if (!this.hand.length) return null;
    const unique = [...new Set(this.hand)];
    const candidates = unique.map(tile => ({
      tile,
      score: this.difficulty === 'easy' ? this.evaluateEasyDiscard(tile) : this.evaluateDiscard(tile),
    }));
    candidates.sort((a, b) =>
      b.score - a.score
      || this.defenseRisk(a.tile) - this.defenseRisk(b.tile)
      || a.tile - b.tile
    );
    if (this.difficulty === 'easy' && candidates.length > 1 && this.random() < 0.3) {
      const top = candidates.slice(0, Math.min(3, candidates.length));
      return top[Math.floor(this.random() * top.length)]?.tile ?? candidates[0]?.tile ?? null;
    }
    return candidates[0]?.tile ?? null;
  }

  evaluateEasyDiscard(tile) {
    const remaining = [...this.hand];
    remaining.splice(remaining.indexOf(tile), 1);
    const wangLoss = tile === this.wangTile && remaining.some(value => value !== this.wangTile) ? 100 : 0;
    return this.structureScore(remaining) * 10 - wangLoss;
  }

  evaluateDiscard(tile) {
    const remaining = [...this.hand];
    remaining.splice(remaining.indexOf(tile), 1);
    const winningTiles = this.getWinningTiles(remaining);
    const ukeire = winningTiles.reduce(
      (sum, value) => sum + Math.max(0, 4 - (this.visibleCounts.get(value) || 0)),
      0,
    );
    const structure = this.structureScore(remaining);
    const pattern = this.patternPotential(remaining, this.targetPattern);
    const distance = this.distanceScore(remaining);
    const wangLoss = tile === this.wangTile ? 70 : 0;
    const riskWeight = this.shouldDefend()
      ? (this.difficulty === 'expert' ? 42 : this.difficulty === 'hard' ? 36 : 30)
      : (this.difficulty === 'expert' ? 20 : this.difficulty === 'hard' ? 16 : 12);
    const risk = this.defenseRisk(tile);
    let score = (
      (winningTiles.length ? 1000 : 0)
      + distance * 100
      + ukeire * 8
      + pattern * 15
      + structure * 12
      - wangLoss
      - risk * riskWeight
    );
    if (this.difficulty === 'hard') score += this.expectedNextDrawScore(remaining, 8) * 0.18;
    if (this.difficulty === 'expert') score += this.monteCarloScore(remaining, 500) * 0.2;
    return score;
  }

  quickStateScore(hand) {
    return this.distanceScore(hand) * 10
      + this.structureScore(hand) * 2
      + this.patternPotential(hand, this.targetPattern) * 3;
  }

  remainingTilePool() {
    return ALL_TILES.flatMap(tile =>
      Array.from({ length: Math.max(0, 4 - (this.visibleCounts.get(tile) || 0)) }, () => tile)
    );
  }

  bestQuickDiscardScore(hand) {
    return Math.max(...[...new Set(hand)].map(tile => {
      const next = [...hand];
      next.splice(next.indexOf(tile), 1);
      return this.quickStateScore(next);
    }));
  }

  expectedNextDrawScore(hand, maxTileTypes = 8) {
    const candidates = ALL_TILES
      .map(tile => ({ tile, count: Math.max(0, 4 - (this.visibleCounts.get(tile) || 0)) }))
      .filter(item => item.count > 0)
      .map(item => ({ ...item, score: this.bestQuickDiscardScore([...hand, item.tile]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, maxTileTypes);
    const total = candidates.reduce((sum, item) => sum + item.count, 0);
    return total
      ? candidates.reduce((sum, item) => sum + item.score * item.count, 0) / total
      : 0;
  }

  monteCarloScore(hand, samples = 500) {
    const pool = this.remainingTilePool();
    if (!pool.length) return 0;
    let total = 0;
    for (let index = 0; index < samples; index++) {
      const drawn = pool[Math.floor(this.random() * pool.length)];
      total += this.bestQuickDiscardScore([...hand, drawn]);
    }
    return total / samples;
  }

  getWinningTiles(hand, exposed = this.exposed) {
    return HuCalculator.getWinningTiles(hand, this.wangTile, null, {
      exposedGroups: exposed || [],
    });
  }

  isHandTing(hand, exposed = this.exposed) {
    return this.getWinningTiles(hand, exposed).length > 0;
  }

  /**
   * 启发式距离分：完成刻/顺、对子、搭子越多，距离听牌越近。
   * 精确的 0 向听由 getWinningTiles 判定。
   */
  distanceScore(hand) {
    const counts = new Map();
    hand.forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    let melds = this.exposed.length;
    let pairs = 0;
    let links = 0;
    counts.forEach(count => {
      melds += Math.floor(count / 3);
      if (count % 3 >= 2) pairs++;
    });
    for (const tile of counts.keys()) {
      const suit = tileSuit(tile);
      if (counts.has(tile + 1) && tileSuit(tile + 1) === suit) links++;
      if (counts.has(tile + 2) && tileSuit(tile + 2) === suit) links += 0.6;
    }
    return melds * 2.2 + Math.min(1, pairs) * 1.4 + Math.min(4 - melds, links) * 0.8;
  }

  structureScore(hand) {
    const counts = new Map();
    hand.forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    let score = 0;
    for (const [tile, count] of counts) {
      if (tile === this.wangTile) { score += 4; continue; }
      if (count >= 3) score += 3.2;
      else if (count === 2) score += is258(tile) ? 2.8 : 1.8;
      const suit = tileSuit(tile);
      const left = counts.has(tile - 1) && tileSuit(tile - 1) === suit;
      const right = counts.has(tile + 1) && tileSuit(tile + 1) === suit;
      if (left && right) score += 1.6;
      else if (left || right) score += 1;
      else if ((counts.has(tile - 2) && tileSuit(tile - 2) === suit)
        || (counts.has(tile + 2) && tileSuit(tile + 2) === suit)) score += 0.5;
    }
    return score;
  }

  chooseTargetPattern(hand, exposed) {
    const counts = new Map();
    [...hand, ...exposed.flatMap(group => group.tiles || [])]
      .forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    const pairCount = [...counts.values()].filter(count => count >= 2).length;
    const tripletCount = [...counts.values()].filter(count => count >= 3).length
      + exposed.filter(group => group.type !== 'chi').length;
    const jiangCount = hand.filter(tile => tile === this.wangTile || is258(tile)).length;
    const suitCounts = [1, 2, 3].map(suit =>
      [...hand, ...exposed.flatMap(group => group.tiles || [])].filter(tile => tileSuit(tile) === suit).length
    );
    const bestSuit = suitCounts.indexOf(Math.max(...suitCounts)) + 1;
    if (!exposed.length && pairCount >= 5) return { name: '七小对' };
    if (jiangCount >= Math.max(8, hand.length - 3)) return { name: '将将胡' };
    const totalKnown = hand.length + exposed.flatMap(group => group.tiles || []).length;
    if (Math.max(...suitCounts) >= Math.max(8, Math.ceil(totalKnown * 0.7))
      && exposed.every(group => (group.tiles || []).every(tile => tileSuit(tile) === bestSuit))) {
      return { name: '清一色', suit: bestSuit };
    }
    if (pairCount >= 4 || pairCount + tripletCount >= 5) return { name: '碰碰胡' };
    return { name: '平胡' };
  }

  patternPotential(hand, target = this.targetPattern) {
    if (target.name === '清一色') {
      return hand.filter(tile => tile === this.wangTile || tileSuit(tile) === target.suit).length
        - hand.filter(tile => tile !== this.wangTile && tileSuit(tile) !== target.suit).length * 2;
    }
    if (target.name === '将将胡') {
      return hand.filter(tile => tile === this.wangTile || is258(tile)).length
        - hand.filter(tile => tile !== this.wangTile && !is258(tile)).length * 2;
    }
    const counts = new Map();
    hand.forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    if (target.name === '七小对') {
      return [...counts.values()].reduce((sum, count) => sum + Math.floor(count / 2) * 2, 0);
    }
    if (target.name === '碰碰胡') {
      return [...counts.values()].reduce((sum, count) => sum + (count >= 3 ? 3 : count === 2 ? 1.8 : 0), 0);
    }
    return this.structureScore(hand);
  }

  defenseRisk(tile) {
    const shown = this.discards.filter(value => value === tile).length;
    if (shown >= 3) return 0;
    let risk = shown > 0 ? -1.2 : 1.5;
    const rank = tileRank(tile);
    if (rank >= 4 && rank <= 6) risk += 1;
    if (is258(tile)) risk += 0.8;
    if (this.deckRemaining < 36) risk += 1;
    return Math.max(0, risk);
  }

  shouldDefend() {
    return this.deckRemaining < 28 || this.exposed.some(group => group?.opponentTing);
  }

  actionStateScore(hand, exposed) {
    const winning = this.getWinningTiles(hand, exposed);
    return (winning.length ? 1000 + winning.length * 20 : 0)
      + this.distanceScore(hand) * 100
      + this.structureScore(hand) * 12
      + this.patternPotential(hand, this.chooseTargetPattern(hand, exposed)) * 15;
  }

  bestPostClaimScore(hand, exposed) {
    if (hand.length % 3 !== 2) return this.actionStateScore(hand, exposed);
    return Math.max(...[...new Set(hand)].map(tile => {
      const remaining = [...hand];
      remaining.splice(remaining.indexOf(tile), 1);
      return this.actionStateScore(remaining, exposed);
    }));
  }

  shouldChi(combinations, targetTile) {
    if (!combinations?.length || this.targetPattern.name === '七小对'
      || this.targetPattern.name === '碰碰胡' || this.targetPattern.name === '将将胡') return null;
    // 王虽然可以按原牌参加吃，但困难/专家 NPC 不会主动把手中王固定进副露。
    const protectedCombinations = ['hard', 'expert'].includes(this.difficulty)
      ? combinations.filter(combo => !combo.includes(this.wangTile))
      : combinations;
    if (!protectedCombinations.length) return null;
    const before = this.actionStateScore(this.hand, this.exposed);
    let best = null;
    for (const combo of protectedCombinations) {
      const hand = [...this.hand];
      combo.forEach(tile => hand.splice(hand.indexOf(tile), 1));
      const group = { type: 'chi', tiles: [...combo, targetTile].sort((a, b) => a - b) };
      const exposed = [...this.exposed, group];
      const score = this.bestPostClaimScore(hand, exposed)
        + (this.targetPattern.name === '清一色' && tileSuit(targetTile) === this.targetPattern.suit ? 45 : 0)
        - (combo.includes(this.wangTile) ? 120 : 0)
        - 18;
      if (!best || score > best.score) best = { combo, score };
    }
    if (this.difficulty === 'easy') return this.random() < 0.5
      ? protectedCombinations[Math.floor(this.random() * protectedCombinations.length)]
      : null;
    const threshold = this.difficulty === 'expert' ? 2 : this.difficulty === 'hard' ? 5 : 8;
    return best && best.score > before + threshold ? best.combo : null;
  }

  shouldPeng(targetTile) {
    if (this.targetPattern.name === '七小对') return false;
    const hand = [...this.hand];
    for (let index = 0; index < 2; index++) hand.splice(hand.indexOf(targetTile), 1);
    const exposed = [...this.exposed, { type: 'peng', tiles: [targetTile, targetTile, targetTile] }];
    if (this.isHandTing(hand, exposed)) return true;
    const before = this.actionStateScore(this.hand, this.exposed);
    const after = this.bestPostClaimScore(hand, exposed);
    const patternBonus = this.targetPattern.name === '碰碰胡' ? 55
      : this.targetPattern.name === '清一色' && tileSuit(targetTile) === this.targetPattern.suit ? 35 : 0;
    if (this.difficulty === 'easy') return this.random() < 0.6;
    const threshold = this.difficulty === 'expert' ? 5 : this.difficulty === 'hard' ? 8 : 12;
    return after + patternBonus > before + threshold;
  }

  shouldGang() {
    // 合法性层已保证开杠后仍听牌；普通难度选择合法杠。
    return true;
  }
}
