// frontend/src/core/RuleChecker.js

import { HuCalculator } from './HuCalculator.js';

export class RuleChecker {

  /**
   * 判断能否【碰】
   * 规则：手里有 >= 2 张与打出牌完全相同的牌
   */
  static canPeng(handTiles, targetTile) {
    const count = handTiles.filter(t => t === targetTile).length;
    return count >= 2;
  }

  /**
   * 判断能否【明杠】（别人打出一张，你手里有三张）
   * 新增规则：杠掉后必须听牌
   * @param {Array} handTiles 手牌数组
   * @param {Number} targetTile 别人打出的牌
   * @param {Number} wangTile 王牌(癞子)
   * @returns {Boolean}
   */
  static canMingGang(handTiles, targetTile, wangTile, exposedGroups = []) {
    const count = handTiles.filter(t => t === targetTile).length;
    if (count < 3) return false;

    // 模拟: 从手牌中移除3张 targetTile，检查剩余牌是否听牌
    const remaining = [...handTiles];
    for (let i = 0; i < 3; i++) {
      remaining.splice(remaining.indexOf(targetTile), 1);
    }

    // 杠后手牌数应为 3n+1 形式（差一张成胡）
    if (remaining.length % 3 !== 1) return false;

    return RuleChecker.isTing(remaining, wangTile, [
      ...exposedGroups,
      { type: 'minggang', tiles: [targetTile, targetTile, targetTile, targetTile] },
    ]);
  }

  /**
   * 判断能否【暗杠】（你自己摸到四张）
   * 新增规则：杠掉后必须听牌
   * @param {Array} handTiles 手牌数组
   * @param {Number} wangTile 王牌(癞子)
   * @returns {Array} 返回所有可以暗杠的牌值列表
   */
  static canAnGang(handTiles, wangTile, exposedGroups = []) {
    const counts = {};
    for (let tile of handTiles) {
      counts[tile] = (counts[tile] || 0) + 1;
    }

    const gangTiles = [];
    for (let [tile, count] of Object.entries(counts)) {
      if (count >= 4) {
        const tileVal = parseInt(tile);
        // 模拟: 从手牌中移除4张该牌，检查剩余牌是否听牌
        const remaining = [...handTiles];
        for (let i = 0; i < 4; i++) {
          remaining.splice(remaining.indexOf(tileVal), 1);
        }

        // 杠后手牌数应为 3n+1 形式
        const prospectiveGroups = [
          ...exposedGroups,
          { type: 'angang', tiles: [tileVal, tileVal, tileVal, tileVal] },
        ];
        if (remaining.length % 3 === 1 && RuleChecker.isTing(remaining, wangTile, prospectiveGroups)) {
          gangTiles.push(tileVal);
        }
      }
    }
    return gangTiles;
  }

  /** 碰牌后自摸到第四张时，可将该碰升级为补杠；杠后仍须听牌。 */
  static canBuGang(handTiles, exposedGroups, wangTile) {
    const results = [];
    (exposedGroups || []).forEach((group, groupIndex) => {
      if (group.type !== 'peng' || !group.tiles?.length) return;
      const tile = group.tiles[0];
      if (!handTiles.includes(tile)) return;
      const remaining = [...handTiles];
      remaining.splice(remaining.indexOf(tile), 1);
      if (remaining.length % 3 === 1 && RuleChecker.isTing(remaining, wangTile, exposedGroups)) {
        results.push({ tile, groupIndex });
      }
    });
    return results;
  }

  /**
   * 判断当前手牌是否【听牌】（差任意一张牌就能胡）
   *
   * 原理：枚举所有可能摸到的牌（34种），如果任意一种能使手牌胡，则听牌
   * 效率优化：只枚举手牌中已有花色 ±2 范围内的牌
   *
   * @param {Array} handTiles 手牌（3n+1 张）
   * @param {Number} wangTile 王牌(癞子)
   * @returns {Boolean}
   */
  static isTing(handTiles, wangTile, exposedGroups = []) {
    return HuCalculator.getWinningTiles(handTiles, wangTile, null, { exposedGroups }).length > 0;
  }

  static getTingTiles(handTiles, wangTile, exposedGroups = []) {
    return HuCalculator.getWinningTiles(handTiles, wangTile, null, { exposedGroups });
  }

  /**
   * 判断能否【吃】（只能吃上家打出的牌）
   * 规则：手里的两张牌和打出的牌能凑成顺子 (不能用王代替，必须是真牌)
   * @returns {Array|false} 返回所有能吃的组合 [ [...2cards], ... ]
   */
  static canChi(handTiles, targetTile) {
    const suit = Math.floor(targetTile / 10);
    const rank = targetTile % 10;
    if (suit < 1 || suit > 3 || rank < 1 || rank > 9) return false;
    // 提取手牌中所有的唯一牌值（去重，方便判断）
    const uniqueTiles = [...new Set(handTiles)];
    const has = (tile) => uniqueTiles.includes(tile);

    let combinations = [];

    // 组合1: 目标牌是最大的 (比如打出 3，你手里有 1 和 2)
    if (rank >= 3 && has(targetTile - 2) && has(targetTile - 1)) {
      combinations.push([targetTile - 2, targetTile - 1]);
    }
    // 组合2: 目标牌在中间 (比如打出 3，你手里有 2 和 4)
    if (rank >= 2 && rank <= 8 && has(targetTile - 1) && has(targetTile + 1)) {
      combinations.push([targetTile - 1, targetTile + 1]);
    }
    // 组合3: 目标牌是最小的 (比如打出 3，你手里有 4 和 5)
    if (rank <= 7 && has(targetTile + 1) && has(targetTile + 2)) {
      combinations.push([targetTile + 1, targetTile + 2]);
    }

    return combinations.length > 0 ? combinations : false;
  }
}
