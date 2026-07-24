import assert from 'node:assert/strict';
import { HuCalculator } from '../game/HuCalculator.js';
import { RuleChecker } from '../game/RuleChecker.js';
import { GameRoom } from '../GameRoom.js';

const hu = (hand, wang = 39, di = null, options = {}) =>
  HuCalculator.checkHu(hand, wang, di, false, options);

assert.equal(
  hu([12, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 31, 31, 31]).canHu,
  false,
  '顺子不得跨花色',
);
assert.equal(RuleChecker.canChi([20, 21], 19), false, '吃牌不得跨花色或使用非法牌值');

const wangAtSequenceStart = hu(
  [12, 12, 11, 12, 13, 21, 22, 23, 31, 32, 33, 38, 39, 36],
  36,
);
assert.equal(wangAtSequenceStart.canHu, true, '王应能补在七八九顺子的开头');

const jiang = hu([12, 12, 12, 15, 15, 15, 18, 18, 18, 22, 22, 25, 25, 28]);
assert.equal(jiang.canHu, true, '将将胡不要求拆成普通结构');
assert.ok(jiang.types.includes('将将胡'));

const earth = hu([11, 11, 11, 13, 14, 16, 17, 19, 21, 23, 24, 26, 27, 29], 39, 11);
assert.equal(earth.canHu, true, '三张真实地牌可以直接地胡');
assert.equal(earth.canDrag, true);
const discardedThirdEarth = hu(
  [11, 11, 11, 13, 14, 16, 17, 19, 21, 23, 24, 26, 27, 29],
  39,
  11,
  { allowEarthHu: false },
);
assert.equal(discardedThirdEarth.canHu, false, '他人打出的第三张地不能触发即时地胡抓炮');

const wangOriginal = hu([12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 19, 31, 31, 31], 19);
assert.equal(wangOriginal.wangUsedAsWild, 0, '王应能全部作为原牌解释');
assert.equal(wangOriginal.isHardDealer, true, '王全部作原牌应算硬庄');
assert.equal(wangOriginal.canCatchCannon, false, '三王即使作原牌也只能自摸');

const specialWithWang = hu([12, 12, 12, 15, 15, 15, 18, 18, 18, 22, 22, 22, 25, 28], 28);
assert.ok(specialWithWang.types.includes('将将胡'));
assert.equal(specialWithWang.canCatchCannon, true, '不超过两张王的特殊牌型允许抓炮');

const screenshotHand = hu(
  [12, 12, 16, 16, 17, 18, 19, 32, 33, 34, 38, 22, 23, 24],
  12,
);
assert.equal(screenshotHand.canHu, true, '截图手牌应允许两张二万王补成八筒刻子');
assert.equal(screenshotHand.wangUsedAsWild, 2);

const pengPengWithOrdinaryPair = hu([
  11, 11,
  12, 12, 12,
  13, 13, 13,
  21, 21, 21,
  31, 31, 31,
]);
assert.equal(pengPengWithOrdinaryPair.canHu, true, '碰碰胡允许非258的相同牌作对子');
assert.ok(pengPengWithOrdinaryPair.types.includes('碰碰胡'));

const pureSuitWithOrdinaryPair = hu([
  11, 11,
  11, 12, 13,
  13, 14, 15,
  15, 16, 17,
  17, 18, 19,
]);
assert.equal(pureSuitWithOrdinaryPair.canHu, true, '清一色允许非258的相同牌作对子');
assert.ok(pureSuitWithOrdinaryPair.types.includes('清一色'));

const pureTripletsCombination = hu([
  11, 11, 11,
  12, 12, 12,
  14, 14, 14,
  15, 15, 15,
  19, 19,
]);
assert.deepEqual(
  pureTripletsCombination.types,
  ['碰碰胡', '清一色'],
  '同一副牌同时满足清一色和碰碰胡时必须叠加识别',
);
assert.equal(pureTripletsCombination.baseFan, 4);

const softJiangJiang = hu(
  [11, 12, 12, 15, 15, 18, 18, 22, 22, 25, 25, 28, 28, 28],
  11,
);
assert.ok(softJiangJiang.types.includes('将将胡'));
assert.equal(softJiangJiang.wangUsedAsWild, 1, '非258的王必须作为万能牌才能组成将将胡');
assert.equal(softJiangJiang.hardMultiplier, 1, '使用万能王的将将胡应为软庄');

const ordinaryHandWithInvalidPair = hu([
  11, 11,
  11, 12, 13,
  21, 22, 23,
  24, 25, 26,
  37, 38, 39,
]);
assert.equal(ordinaryHandWithInvalidPair.canHu, false, '普通混色牌型仍必须使用258将对');

const exposedMixedSuit = hu(
  [12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 19],
  39,
  null,
  { exposedGroups: [{ type: 'peng', tiles: [21, 21, 21] }] },
);
assert.equal(exposedMixedSuit.isQingYiSe, false, '清一色必须检查副露');

const exposedScreenshotHu = hu(
  [12, 14, 15, 25, 25],
  12,
  null,
  {
    exposedGroups: [
      { type: 'angang', tiles: [31, 31, 31, 31] },
      { type: 'peng', tiles: [37, 37, 37] },
      { type: 'peng', tiles: [38, 38, 38] },
    ],
  },
);
assert.equal(exposedScreenshotHu.canHu, true, '有三组副露时应按剩余一组加一对复核胡牌');
assert.equal(exposedScreenshotHu.wangUsedAsWild, 1, '二万王可补三万组成二三四万');

const postPengBuGang = RuleChecker.canBuGang(
  [21, 11, 12, 13, 14, 15, 16, 17, 18, 22, 22],
  [{ type: 'peng', tiles: [21, 21, 21] }],
  39,
);
assert.deepEqual(
  postPengBuGang,
  [{ tile: 21, groupIndex: 0 }],
  '碰牌后手里保留第四张同牌且补杠后仍听牌时，应立即提供补杠候选',
);

const black = HuCalculator.checkHu(
  [11, 13, 14, 16, 17, 19, 21, 23, 24, 26, 27, 29, 31, 33],
  39,
  null,
  true,
  { isDealer: false },
);
assert.ok(black.types.includes('黑天胡'), '四名玩家首轮都应能判断黑天胡');
assert.equal(black.types.includes('起手胡'), false, '闲家黑天胡不应被标成庄家起手胡');

const messages = [[], [], [], []];
const room = new GameRoom('RULES', () => {}, { zhaNiao: false });
room.players = messages.map((queue, index) => ({
  name: `P${index}`, avatar: '', score: 0, ready: false, connected: true,
  ws: { readyState: 1, send: data => queue.push(JSON.parse(data)) },
}));
room.state = 'PLAYING';
room.dealerIndex = 2;
room.endRound(-1);
assert.equal(room.dealerIndex, 2, '流局后原庄继续坐庄');

console.log('rules-v1.test: ok');
