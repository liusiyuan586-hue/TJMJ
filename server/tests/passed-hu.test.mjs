import assert from 'node:assert/strict';
import test from 'node:test';
import { GameRoom } from '../GameRoom.js';
import { makeGame } from './helpers/single-game.mjs';

// 45万两面听，三万和六万都能抓炮。
const hand = [14, 15, 21, 22, 23, 24, 25, 26, 31, 32, 33, 28, 28];
function roomFor(t) {
  const room = new GameRoom('PASS', () => {}, { zhaNiao: false });
  room.players = Array.from({ length: 4 }, () => ({
    score: 0, connected: true, ws: { readyState: 1, send() {} },
  }));
  Object.assign(room, { state: 'PLAYING', wangTile: 39, diTile: 38,
    wallTiles: Array(108).fill(29), deckRemaining: 50 });
  room.hands[0] = [...hand];
  t.after(() => clearTimeout(room.pendingActions?.timeoutId));
  return room;
}
function discard(room, from, tile) {
  room.currentPlayerIndex = from;
  room.lastDiscard = { fromPlayer: from, tile };
  room.checkIntercepts(from, tile);
  return room.pendingActions?.actions.hu ?? [];
}

test('联机过胡只限制本人同牌，其他玩家和另一听口仍可胡', t => {
  const room = roomFor(t);
  assert.deepEqual(discard(room, 1, 13), [0]);
  room.handlePass(0);
  assert.equal(room.currentPlayerIndex, 2);
  room.hands[3] = [...hand];
  assert.deepEqual(discard(room, 2, 13), [3]);
  room.handleAction(0, 'hu');
  assert.equal(room.state, 'PLAYING');
  room.handlePass(3);
  assert.deepEqual(discard(room, 3, 16), [0]);
  room.handleAction(0, 'hu');
  assert.deepEqual(room.winContext, { type: 'discard', payer: 3 });
});

test('超时与主动过可累计，本人实际摸牌清除全部限制', t => {
  const room = roomFor(t);
  discard(room, 1, 13);
  room.resolveActions(); // 超时回调
  discard(room, 2, 16);
  room.handlePass(0);
  assert.deepEqual([...room.passedHu[0]], [13, 16]);
  room.wallTiles[room.drawCursor] = 13;
  assert.deepEqual(discard(room, 3, 13), []);
  assert.equal(room.pendingActions.actions.chi, 0);
  room.handlePass(0);
  assert.equal(room.passedHu[0].size, 0);
  room.handleAction(0, 'hu');
  assert.deepEqual(room.winContext, { type: 'selfDraw' });
});

test('联机吃牌不能绕过过胡，出牌后仍保留，重新摸牌后可抓炮', t => {
  const room = roomFor(t);
  discard(room, 3, 13);
  room.handleAction(0, 'chi', [14, 15]);
  room.handleAction(0, 'hu');
  assert.equal(room.state, 'PLAYING');
  assert.equal(room.winContext, null);
  room.handleDiscard(0, 28);
  assert.ok(room.passedHu[0].has(13));
  room.currentPlayerIndex = 0;
  room.handleDraw(0);
  assert.equal(room.passedHu[0].size, 0);
  room.hands[0] = [...hand];
  room.exposed[0] = [];
  assert.deepEqual(discard(room, 1, 13), [0]);
});

test('报听带王可抓原听口，过胡优先于报听，摸牌后恢复', t => {
  const room = roomFor(t);
  room.dealerIndex = 2;
  room.hands[0][2] = 39;
  room.handleAction(0, 'ting');
  assert.ok(room.tingLocks[0].has(13));
  assert.deepEqual(discard(room, 1, 13), [0]);
  room.handlePass(0);
  assert.deepEqual(discard(room, 2, 13), []);
  room.nextTurn();
  room.handleDiscard(0, 29);
  assert.deepEqual(discard(room, 1, 13), [0]);
  room.handleAction(0, 'hu');
  assert.deepEqual(room.winContext, { type: 'discard', payer: 1 });
});

function single() {
  const game = makeGame();
  game.state.handTiles = [...hand];
  game.state.npcHands = [[], [], [], []];
  game.state.deckRemaining = 50;
  return game;
}
test('单机过胡后仍可吃同牌，吃后不能再胡，下一次摸牌能自摸', () => {
  const game = single();
  game.run('gameState.currentPlayerIndex = 1; handleTileDiscarded(1, 13); passAction()');
  game.tick();
  game.clearTimers();
  game.run('gameState.currentPlayerIndex = 3; handleTileDiscarded(3, 13)');
  assert.equal(game.run('actionState.canHu'), false);
  assert.equal(game.run('actionState.canChi'), true);
  game.run('handleChi(); handleHu()');
  assert.equal(game.state.gamePhase, 'PLAYING');
  assert.equal(game.run('canDeclareHu()'), false);
  game.run('playTile(10)');
  assert.ok(game.run('singlePassedHu[0].has(13)'));
  game.draw(28, 0);
  game.run('handleHu()');
  assert.equal(game.run('lastWinnerIdx.value'), 0);
  assert.equal(game.run('lastWinWasDiscard.value'), false);
});

test('单机过三万仍能胡六万，新局清除限制', () => {
  const game = single();
  game.run('gameState.currentPlayerIndex = 1; handleTileDiscarded(1, 13); passAction()');
  game.run('handleTileDiscarded(2, 16); handleHu()');
  assert.equal(game.run('lastWinTile.value'), 16);
  game.run('startRound()');
  assert.equal(game.run('singlePassedHu[0].size'), 0);
});

test('只可碰不能抓炮时，过不限制后续胡牌', t => {
  const room = roomFor(t);
  assert.deepEqual(discard(room, 1, 28), []);
  assert.ok(room.pendingActions.actions.peng.includes(0));
  room.handlePass(0);
  assert.equal(room.passedHu[0].size, 0);
});
