import assert from 'node:assert/strict';
import { GameRoom } from '../GameRoom.js';
import { RuleChecker } from '../game/RuleChecker.js';

const makeRoom = () => {
  const messages = [[], [], [], []];
  const room = new GameRoom('INTEGRITY', () => {}, { gangDrawCount: 1, zhaNiao: false });
  room.players = messages.map((queue, index) => ({
    name: `P${index}`, avatar: '', score: 0, ready: false, connected: true,
    ws: { readyState: 1, send: data => queue.push(JSON.parse(data)) },
  }));
  room.state = 'PLAYING';
  room.wallTiles = Array.from({ length: 108 }, (_, index) => 11 + (index % 9));
  room.deckRemaining = 108;
  room.drawCursor = 0;
  room.hands = [[], [], [], []];
  room.exposed = [[], [], [], []];
  return { room, messages };
};

{
  const room = new GameRoom('DEVICE', () => {});
  const socketA = { readyState: 1, send: () => {} };
  const socketB = { readyState: 1, send: () => {} };
  assert.equal(room.addPlayer(socketA, 'NPC49', '', 'same-device'), 0);
  assert.equal(
    room.addPlayer(socketB, 'NPC49', '', 'same-device'),
    -2,
    '同一设备不能在同一房间重复占用座位',
  );
}

{
  const { room, messages } = makeRoom();
  room.dealerIndex = 0;
  room.wangTile = 39;
  room.diTile = 31;
  room.hands[1] = [11, 11, 11, 12, 13, 14, 15, 16, 17, 18, 18, 18, 22];
  room.handleAction(1, 'ting');
  assert.equal(room.firstTurnTing[1], true, '闲家合法起手听牌应允许主动报听');
  assert.ok(room.tingLocks[1]?.has(22), '报听后必须锁定服务端复核得到的听口');
  assert.equal(messages[0].at(-1)?.type, 'first_turn_ting');
  assert.equal(room.canPlayerFirstTurnTing(1), false, '报听成功后不应重复显示报听入口');
}

{
  const { room, messages } = makeRoom();
  room.dealerIndex = 0;
  room.wangTile = 39;
  room.diTile = 31;
  room.hands[1] = [11, 12, 14, 16, 18, 21, 23, 25, 27, 29, 31, 33, 35];
  room.handleAction(1, 'ting');
  assert.equal(room.firstTurnTing[1], false, '未听牌的闲家不能伪报听');
  assert.equal(messages[1].at(-1)?.type, 'error');
}

{
  const { room, messages } = makeRoom();
  room.dealerIndex = 0;
  room.firstTurnTing[1] = true;
  room.lastHuResult = {
    canHu: true, type: '平胡', types: ['平胡'], fanBreakdown: [{ name: '平胡', fan: 1 }],
    baseFan: 1, hardMultiplier: 1,
  };
  room.winContext = { type: 'selfDraw' };
  room.endRound(1);
  assert.deepEqual(room.players.map(player => player.score), [-2, 6, -2, -2], '报听后自摸应在原结算基础上翻倍');
  const result = messages[0].findLast(message => message.type === 'round_end');
  assert.equal(result.settlementReference.tingMultiplier, 2);
  assert.equal(result.settlementReference.referenceFan, 2);
}

{
  const { room } = makeRoom();
  room.wallTiles = [null, 12, null, 13];
  room.drawCursor = 0;
  room.deckRemaining = 2;
  assert.equal(room.physicalDraw(), 12, '普通摸牌必须跳过杠后留下的空位');
  assert.equal(room.deckRemaining, 1);
}

{
  const { room } = makeRoom();
  room.currentPlayerIndex = 0;
  room.wangTile = 39;
  room.hands[0] = [11, 12, 13, 21, 22, 23, 31, 32, 33, 25, 19];
  room.exposed[0] = [{ type: 'peng', tiles: [19, 19, 19] }];
  const options = RuleChecker.canBuGang(room.hands[0], room.exposed[0], room.wangTile);
  assert.equal(options.length, 1, '碰牌后摸到第四张且杠后听牌时应识别补杠');
  room.handleAction(0, 'gang');
  assert.equal(room.exposed[0][0].type, 'bugang', '补杠应升级原碰牌，而不是新建一组副露');
  assert.equal(room.exposed[0][0].tiles.length, 4);
  assert.equal(room.hands[0].includes(19), false, '补杠牌应从手牌移出');
  assert.ok(room.pendingGangDraw, '补杠后必须进入杠后开牌流程');
  clearTimeout(room.pendingGangDraw.timeoutId);
}

{
  const { room } = makeRoom();
  room.currentPlayerIndex = 0;
  room.wangTile = 39;
  room.hands[0] = [11, 12, 13, 21, 22, 23, 31, 32, 33, 28, 25];
  room.exposed[0] = [{ type: 'peng', tiles: [25, 25, 25] }];
  room.hands[1] = [11, 12, 13, 21, 22, 23, 31, 32, 33, 24, 26, 28, 28];
  room.handleAction(0, 'gang');
  assert.ok(room.pendingActions?.robGang, '有人可胡补杠牌时应进入抢杠响应流程');
  room.handleAction(1, 'hu');
  assert.equal(room.state, 'SETTLEMENT', '合法抢杠胡应结束本局');
  assert.equal(room.winTile, 25);
}

{
  const { room } = makeRoom();
  room.lastDiscard = { tile: 11, fromPlayer: 0 };
  room.pendingActions = {
    actions: { hu: [], gang: [], peng: [1], chi: null },
    actionResponded: 0,
    actionResults: [],
    responderCount: 2,
    eligiblePlayers: new Set([1, 2]),
    respondedPlayers: new Set(),
    timeoutId: null,
  };
  room.handleAction(1, 'peng');
  room.handleAction(1, 'peng');
  assert.equal(room.pendingActions.actionResponded, 1, '同一玩家重复点击只能计为一次响应');
  assert.equal(room.pendingActions.actionResults.length, 1);
}

{
  const { room, messages } = makeRoom();
  room.wangTile = 12;
  room.hands[0] = [12, 14, 15, 25];
  room.exposed[0] = [
    { type: 'angang', tiles: [31, 31, 31, 31] },
    { type: 'peng', tiles: [37, 37, 37] },
    { type: 'peng', tiles: [38, 38, 38] },
  ];
  room.gangLocks[0] = new Set([25]);
  room.hands[1] = [11, 12, 13, 21, 22, 23, 31, 32, 33, 24, 26, 28, 28];
  room.checkIntercepts(1, 25);
  assert.equal(messages[0].at(-1)?.type, 'action_prompt', '开杠锁定后的原听牌应提示抓炮');
  assert.equal(messages[0].at(-1)?.canHu, true);
  assert.equal(messages[0].at(-1)?.canChi, false, '开杠后不得再吃牌改变牌型');
  clearTimeout(room.pendingActions?.timeoutId);
}

console.log('action-integrity.test: ok');
