import { is258 } from './constants.js';

const ALL_TILES = [1, 2, 3].flatMap(suit =>
  Array.from({ length: 9 }, (_, index) => suit * 10 + index + 1)
);

const DEFAULT_FAN = Object.freeze({
  '平胡': 1,
  '碰碰胡': 2,
  '清一色': 2,
  '七小对': 2,
  '豪华七小对': 3,
  '将将胡': 2,
  '起手胡': 2,
  '天胡': 3,
  '天天胡': 5,
  '地胡': 2,
  '黑天胡': 2,
});

const validTile = tile => Number.isInteger(tile)
  && tile >= 11 && tile <= 39
  && tile % 10 >= 1 && tile % 10 <= 9
  && Math.floor(tile / 10) >= 1 && Math.floor(tile / 10) <= 3;

const groupTiles = groups => (groups || []).flatMap(group => group?.tiles || []);

export class HuCalculator {
  // 仅用于普通弃牌。锁牌听口已由调用方复核，三王及以上仍只能自摸。
  static canWinDiscard(result, locked, passedTiles, tile) {
    return result.canHu && !passedTiles.has(tile)
      && (result.canCatchCannon || (!!locked && result.wangCount < 3));
  }

  /**
   * 桃江麻将胡牌搜索。
   * options: exposedGroups, isFirstTurn, isDealer, luxurySevenPairs, fanTable
   */
  static checkHu(handTiles, wangTile, diTile = null, isFirstTurn = false, options = {}) {
    if (typeof isFirstTurn === 'object') {
      options = isFirstTurn || {};
      isFirstTurn = !!options.isFirstTurn;
    }
    const hand = [...(handTiles || [])];
    const exposedGroups = options.exposedGroups || [];
    const exposedTiles = groupTiles(exposedGroups);
    const empty = {
      canHu: false, type: '', types: [], score: 0, baseFan: 0,
      totalFan: 0, hasWang: false, wangCount: 0, wangUsedAsWild: 0,
      isHardDealer: false, hardMultiplier: 1, canCatchCannon: false,
      canDrag: false,
    };
    if (!hand.every(validTile) || !exposedTiles.every(validTile)) return empty;

    const wangCount = hand.filter(tile => tile === wangTile).length;
    const hasWang = wangCount > 0;
    const diCount = hand.filter(tile => tile === diTile).length;
    const concealedMelds = 4 - exposedGroups.length;
    const expectedLength = 2 + concealedMelds * 3;
    const normalLength = hand.length === expectedLength;
    const fullHandLength = hand.length + exposedGroups.length * 3 === 14;
    const fanTable = { ...DEFAULT_FAN, ...(options.fanTable || {}) };

    const blackHeaven = !!isFirstTurn && fullHandLength
      && wangCount === 0
      && !hand.some(is258)
      && !this.hasAnySentence(hand);
    const earthHu = options.allowEarthHu !== false
      && fullHandLength && diTile != null && diCount >= 3;
    const interpretations = [];
    // 每张王都可按原牌或万能牌使用；相同王只需枚举“作万能牌的数量”。
    for (let wildCount = 0; wildCount <= wangCount; wildCount++) {
      const concrete = [...hand];
      for (let i = 0; i < wildCount; i++) concrete.splice(concrete.indexOf(wangTile), 1);
      concrete.sort((a, b) => a - b);

      const allConcrete = [...concrete, ...exposedTiles];
      const suits = new Set(allConcrete.map(tile => Math.floor(tile / 10)));
      const qingYiSeCandidate = suits.size <= 1;
      const exposedAllTriplets = exposedGroups.every(group => group.type !== 'chi');
      // 王只有在本解释中确实作为万能牌移除后，才能替代 2/5/8 构成将将胡。
      const jiangJiang = fullHandLength && allConcrete.every(is258);

      let normal = { canHu: false, isPengPeng: false, pairTile: null };
      if (normalLength) {
        normal = this.checkNormalHu(concrete, wildCount, concealedMelds, true);
        // 特例：碰碰胡或清一色允许任意相同牌作对子，不要求 2/5/8。
        // 即使258拆法已经能胡，也必须继续搜索任意对子拆法；后者可能同时成立碰碰胡。
        const anyPair = this.checkNormalHu(concrete, wildCount, concealedMelds, false);
        const qualifiesForPairException = anyPair.canHu
          && (qingYiSeCandidate || (anyPair.isPengPeng && exposedAllTriplets));
        if (qualifiesForPairException
          && (!normal.canHu || (anyPair.isPengPeng && !normal.isPengPeng))) normal = anyPair;
      }
      const seven = exposedGroups.length === 0 && hand.length === 14
        && this.check7Pairs(concrete, wildCount);
      const legalStructure = normal.canHu || seven.canHu || jiangJiang;
      if (!legalStructure && !earthHu && !blackHeaven) continue;

      const qingYiSe = suits.size <= 1;
      const pengPeng = normal.canHu && normal.isPengPeng && exposedAllTriplets;

      const types = [];
      if (legalStructure && !pengPeng && !qingYiSe && !seven.canHu && !jiangJiang) types.push('平胡');
      if (pengPeng) types.push('碰碰胡');
      if (qingYiSe && legalStructure) types.push('清一色');
      if (seven.canHu) {
        types.push(seven.luxury && options.luxurySevenPairs ? '豪华七小对' : '七小对');
      }
      if (jiangJiang) types.push('将将胡');
      if (isFirstTurn && options.isDealer === true && legalStructure) types.push('起手胡');
      if (wangCount === 3 && legalStructure) types.push('天胡');
      if (wangCount === 4 && legalStructure) types.push('天天胡');
      if (earthHu) types.push('地胡');
      if (blackHeaven) types.push('黑天胡');

      const uniqueTypes = [...new Set(types)];
      const fanBreakdown = uniqueTypes.map(name => ({ name, fan: fanTable[name] || 0 }));
      const baseFan = uniqueTypes.reduce((sum, name) => sum + (fanTable[name] || 0), 0);
      const isHardDealer = wildCount === 0;
      const hardMultiplier = isHardDealer ? 2 : 1;
      const totalFan = Math.max(1, baseFan) * hardMultiplier;
      const specialCannon = wangCount <= 2
        && uniqueTypes.some(type => ['碰碰胡', '清一色', '将将胡', '七小对', '豪华七小对'].includes(type));
      const canCatchCannon = wangCount < 3 && (isHardDealer || specialCannon);

      interpretations.push({
        canHu: true,
        type: uniqueTypes.join('·') || '平胡',
        types: uniqueTypes,
        fanBreakdown,
        score: totalFan * 3,
        baseFan: Math.max(1, baseFan),
        totalFan,
        hasWang,
        wangCount,
        wangUsedAsWild: wildCount,
        isHardDealer,
        hardMultiplier,
        canCatchCannon,
        canDrag: earthHu,
        isPengPeng: pengPeng,
        isQingYiSe: qingYiSe,
        isSevenPairs: seven.canHu,
        isJiangJiang: jiangJiang,
        pairTile: normal.pairTile ?? null,
      });
    }

    if (!interpretations.length) return { ...empty, hasWang, wangCount };
    interpretations.sort((a, b) =>
      b.totalFan - a.totalFan
      || Number(b.canCatchCannon) - Number(a.canCatchCannon)
      || a.wangUsedAsWild - b.wangUsedAsWild
    );
    return interpretations[0];
  }

  static checkNormalHu(tiles, wangCount, meldsNeeded = 4, require258Pair = true) {
    if (tiles.length + wangCount !== 2 + meldsNeeded * 3) return { canHu: false };
    let best = null;
    const pairCandidates = [...new Set(require258Pair ? tiles.filter(is258) : tiles)];
    for (const tile of pairCandidates) {
      const count = tiles.filter(value => value === tile).length;
      for (const realUsed of [2, 1]) {
        const wildUsed = 2 - realUsed;
        if (count < realUsed || wangCount < wildUsed) continue;
        const remaining = [...tiles];
        for (let i = 0; i < realUsed; i++) remaining.splice(remaining.indexOf(tile), 1);
        const result = this.checkSentences(remaining, wangCount - wildUsed, true, meldsNeeded);
        if (result.canHu) {
          const candidate = { ...result, pairTile: tile };
          if (!best || (candidate.isPengPeng && !best.isPengPeng)) best = candidate;
        }
      }
    }
    if (wangCount >= 2) {
      const result = this.checkSentences([...tiles], wangCount - 2, true, meldsNeeded);
      if (result.canHu) {
        const candidate = { ...result, pairTile: null };
        if (!best || (candidate.isPengPeng && !best.isPengPeng)) best = candidate;
      }
    }
    return best || { canHu: false };
  }

  static checkSentences(tiles, wangCount, isPengPeng = true, meldsNeeded = null, memo = new Map()) {
    const sorted = [...tiles].sort((a, b) => a - b);
    if (meldsNeeded == null) meldsNeeded = (sorted.length + wangCount) / 3;
    if (meldsNeeded === 0) return { canHu: sorted.length === 0 && wangCount === 0, isPengPeng };
    if (sorted.length + wangCount !== meldsNeeded * 3) return { canHu: false };
    if (sorted.length === 0) return { canHu: wangCount === meldsNeeded * 3, isPengPeng };
    const key = `${sorted.join(',')}|${wangCount}|${isPengPeng}|${meldsNeeded}`;
    if (memo.has(key)) return memo.get(key);

    const first = sorted[0];
    const count = sorted.filter(tile => tile === first).length;
    const realTriplet = Math.min(3, count);
    const tripletWild = 3 - realTriplet;
    if (wangCount >= tripletWild) {
      const rest = [...sorted];
      for (let i = 0; i < realTriplet; i++) rest.splice(rest.indexOf(first), 1);
      const result = this.checkSentences(rest, wangCount - tripletWild, isPengPeng, meldsNeeded - 1, memo);
      if (result.canHu) { memo.set(key, result); return result; }
    }

    const rank = first % 10;
    const suitBase = Math.floor(first / 10) * 10;
    // 王可以补在顺子的前、中、后，因此要枚举所有包含首张牌的顺子。
    for (const startRank of [rank - 2, rank - 1, rank]) {
      if (startRank < 1 || startRank > 7) continue;
      const sequence = [0, 1, 2].map(offset => suitBase + startRank + offset);
      const rest = [...sorted];
      let needed = 0;
      for (const tile of sequence) {
        const index = rest.indexOf(tile);
        if (index >= 0) rest.splice(index, 1);
        else needed++;
      }
      if (needed > wangCount) continue;
      const result = this.checkSentences(rest, wangCount - needed, false, meldsNeeded - 1, memo);
      if (result.canHu) { memo.set(key, result); return result; }
    }
    const failed = { canHu: false };
    memo.set(key, failed);
    return failed;
  }

  static check7Pairs(tiles, wangCount) {
    if (tiles.length + wangCount !== 14) return { canHu: false, luxury: false };
    const counts = new Map();
    tiles.forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    let singles = 0;
    let luxury = false;
    counts.forEach(count => {
      singles += count % 2;
      if (count >= 4) luxury = true;
    });
    const remainingWild = wangCount - singles;
    return {
      canHu: remainingWild >= 0 && remainingWild % 2 === 0,
      luxury,
    };
  }

  static hasAnySentence(tiles) {
    const counts = new Map();
    tiles.forEach(tile => counts.set(tile, (counts.get(tile) || 0) + 1));
    for (const tile of counts.keys()) {
      if (counts.get(tile) >= 3) return true;
      const rank = tile % 10;
      if (rank <= 7 && counts.has(tile + 1) && counts.has(tile + 2)
        && Math.floor((tile + 2) / 10) === Math.floor(tile / 10)) return true;
    }
    return false;
  }

  static getWinningTiles(handTiles, wangTile, diTile = null, options = {}) {
    if ((handTiles.length + (options.exposedGroups?.length || 0) * 3) % 3 !== 1) return [];
    return ALL_TILES.filter(tile =>
      this.checkHu([...handTiles, tile], wangTile, diTile, false, options).canHu
    );
  }

  /**
   * 诈胡参考牌型：在不改变副露的前提下，寻找与当前暗手重合牌数最多的合法普通结构。
   * 王先按原牌计算；剩余王可覆盖目标结构中的缺牌。重合数相同时取番数最高者。
   */
  static estimateZhaHu(handTiles, wangTile, options = {}) {
    const hand = [...(handTiles || [])].filter(validTile);
    const exposedGroups = options.exposedGroups || [];
    const meldsNeeded = 4 - exposedGroups.length;
    const expectedLength = 2 + meldsNeeded * 3;
    if (hand.length !== expectedLength || meldsNeeded < 0) {
      return { type: '平胡', baseFan: 1, hardMultiplier: 1, replacements: expectedLength };
    }
    const source = new Map();
    hand.forEach(tile => source.set(tile, (source.get(tile) || 0) + 1));
    const wangCount = source.get(wangTile) || 0;
    const exposedTiles = groupTiles(exposedGroups);
    const exposedAllTriplets = exposedGroups.every(group => group.type !== 'chi');
    const melds = [
      ...ALL_TILES.map(tile => [tile, tile, tile]),
      ...[1, 2, 3].flatMap(suit =>
        Array.from({ length: 7 }, (_, index) => {
          const start = suit * 10 + index + 1;
          return [start, start + 1, start + 2];
        })
      ),
    ];
    let best = null;
    const target = new Map();
    const add = tile => target.set(tile, (target.get(tile) || 0) + 1);
    const remove = tile => {
      const next = (target.get(tile) || 0) - 1;
      if (next) target.set(tile, next); else target.delete(tile);
    };
    const evaluate = allTriplets => {
      const suits = new Set([...target.keys(), ...exposedTiles].map(tile => Math.floor(tile / 10)));
      const qingYiSe = suits.size <= 1;
      const pairTiles = qingYiSe || (allTriplets && exposedAllTriplets)
        ? ALL_TILES
        : ALL_TILES.filter(is258);
      for (const pair of pairTiles) {
        add(pair); add(pair);
        let concreteOverlap = 0;
        let wangTargetCount = 0;
        target.forEach((count, tile) => {
          if (tile === wangTile) wangTargetCount = count;
          else concreteOverlap += Math.min(count, source.get(tile) || 0);
        });
        const originalWangUsed = Math.min(wangCount, wangTargetCount);
        const missingAfterConcrete = expectedLength - concreteOverlap - originalWangUsed;
        const wildUsed = Math.min(wangCount - originalWangUsed, Math.max(0, missingAfterConcrete));
        const replacements = Math.max(0, missingAfterConcrete - wildUsed);
        const types = [];
        if (allTriplets && exposedAllTriplets) types.push('碰碰胡');
        if (qingYiSe) types.push('清一色');
        if (!types.length) types.push('平胡');
        const baseFan = types.reduce((sum, type) => sum + (DEFAULT_FAN[type] || 0), 0);
        const hardMultiplier = originalWangUsed === wangCount ? 2 : 1;
        const totalFan = Math.max(1, baseFan) * hardMultiplier;
        const candidate = {
          type: types.join('·'), types, baseFan: Math.max(1, baseFan),
          hardMultiplier, totalFan, replacements,
        };
        if (!best || replacements < best.replacements
          || (replacements === best.replacements && totalFan > best.totalFan)) best = candidate;
        remove(pair); remove(pair);
      }
    };
    const search = (startIndex, remaining, allTriplets) => {
      if (remaining === 0) { evaluate(allTriplets); return; }
      for (let index = startIndex; index < melds.length; index++) {
        const meld = melds[index];
        meld.forEach(add);
        search(index, remaining - 1, allTriplets && meld[0] === meld[1]);
        meld.forEach(remove);
      }
    };
    search(0, meldsNeeded, true);
    if (exposedGroups.length === 0 && expectedLength === 14) {
      let states = [{ slots: 0, overlap: 0, wangTarget: 0, luxury: false }];
      for (const [tile, count] of source) {
        const next = [...states];
        for (const state of states) {
          for (let pairs = 1; pairs <= Math.min(2, Math.ceil(count / 2)); pairs++) {
            if (state.slots + pairs > 7) continue;
            next.push({
              slots: state.slots + pairs,
              overlap: state.overlap + Math.min(count, pairs * 2),
              wangTarget: state.wangTarget + (tile === wangTile ? pairs * 2 : 0),
              luxury: state.luxury || pairs === 2,
            });
          }
        }
        states = next;
      }
      for (const state of states) {
        if (state.slots > 7) continue;
        const originalWangUsed = Math.min(wangCount, state.wangTarget);
        const concreteWithoutWang = state.overlap - originalWangUsed;
        const missing = 14 - concreteWithoutWang - originalWangUsed;
        const wildUsed = Math.min(wangCount - originalWangUsed, Math.max(0, missing));
        const replacements = Math.max(0, missing - wildUsed);
        const luxury = state.luxury && options.luxurySevenPairs;
        const baseFan = luxury ? 3 : 2;
        const hardMultiplier = originalWangUsed === wangCount ? 2 : 1;
        const candidate = {
          type: luxury ? '豪华七小对' : '七小对',
          types: [luxury ? '豪华七小对' : '七小对'],
          baseFan, hardMultiplier, totalFan: baseFan * hardMultiplier, replacements,
        };
        if (!best || replacements < best.replacements
          || (replacements === best.replacements && candidate.totalFan > best.totalFan)) best = candidate;
      }
    }
    if (exposedTiles.every(is258)) {
      const nonJiang = hand.filter(tile => tile !== wangTile && !is258(tile)).length;
      const wangIsJiang = is258(wangTile);
      const jiangCandidate = {
        type: '将将胡', types: ['将将胡'], baseFan: 2,
        hardMultiplier: wangIsJiang ? 2 : 1,
        totalFan: wangIsJiang ? 4 : 2,
        replacements: nonJiang,
      };
      if (!best || jiangCandidate.replacements < best.replacements
        || (jiangCandidate.replacements === best.replacements
          && jiangCandidate.totalFan > best.totalFan)) best = jiangCandidate;
    }
    return best || { type: '平胡', baseFan: 1, hardMultiplier: 1, totalFan: 1, replacements: expectedLength };
  }

  static checkFirstTurn(handTiles, wangTile, isDealer, diTile = null, options = {}) {
    if (isDealer && handTiles.length === 14) {
      const result = this.checkHu(handTiles, wangTile, diTile, true, { ...options, isDealer: true });
      if (result.canHu) return { ...result, canFirstTurnHu: true, canFirstTurnTing: false };
    }
    if (!isDealer && handTiles.length === 13) {
      const winningTiles = this.getWinningTiles(handTiles, wangTile, diTile, options);
      if (winningTiles.length) {
        return {
          canFirstTurnHu: false, canFirstTurnTing: true,
          type: '起手报听', score: 6, winningTiles,
        };
      }
    }
    return { canFirstTurnHu: false, canFirstTurnTing: false, type: '', score: 0, winningTiles: [] };
  }
}
