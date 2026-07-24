import assert from 'node:assert/strict';
import { NpcStrategy } from '../../frontend/src/ai/NpcStrategy.js';
import { canDiscardLockedTile } from '../../frontend/src/core/lockedDiscard.js';

{
  const strategy = new NpcStrategy(
    [11, 12, 13, 14, 15, 16, 21, 23, 27, 29, 31, 35, 39, 39],
    39,
  );
  assert.notEqual(strategy.chooseDiscard(), 39, 'NPC不应把高价值王作为普通首选弃牌');
}

{
  const strategy = new NpcStrategy(
    [11, 11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 25, 29, 31],
    39,
  );
  assert.equal(strategy.targetPattern.name, '清一色', '单一花色占绝对多数时应选择清一色路线');
  assert.ok([21, 25, 29, 31].includes(strategy.chooseDiscard()), '清一色路线应优先清理异色牌');
}

{
  const strategy = new NpcStrategy(
    [11, 11, 12, 12, 13, 13, 21, 21, 22, 22, 31, 31, 35],
    39,
  );
  assert.equal(strategy.targetPattern.name, '七小对');
  assert.equal(strategy.shouldPeng(11), false, '七小对路线不应主动碰牌破坏牌型');
}

{
  const hand = [11, 12, 13, 14, 15, 16, 21, 23, 27, 29, 31, 35, 39, 39];
  for (const difficulty of ['easy', 'normal', 'hard', 'expert']) {
    const strategy = new NpcStrategy(hand, 39, [], [], 72, { difficulty, random: () => 0.5 });
    assert.ok(hand.includes(strategy.chooseDiscard()), `${difficulty} 难度必须选择手牌中的合法牌`);
  }
}

{
  const lock = new Set([11, 12]);
  assert.equal(canDiscardLockedTile(lock, 13, 13), true, '锁定后应允许打出补进的牌值');
  assert.equal(canDiscardLockedTile(lock, 13, 12), false, '锁定后不应允许改打原手牌');
  assert.equal(canDiscardLockedTile(null, null, 12), true, '未锁定时不限制出牌');
}

{
  const hand = [11, 12, 14, 16, 18, 21, 23, 25, 27, 29, 31, 33, 35];
  const expert = new NpcStrategy(hand, 12, [], [], 72, {
    difficulty: 'expert',
    random: () => 0.5,
  });
  assert.equal(
    expert.shouldChi([[11, 12]], 13),
    null,
    '专家 NPC 不应为了吃牌把手中王固定进副露',
  );
}

console.log('npc-strategy.test: ok');
