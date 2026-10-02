import assert from 'node:assert/strict';
import test from 'node:test';
import { GameRoom } from '../GameRoom.js';
import { HuCalculator } from '../game/HuCalculator.js';
import { RuleChecker } from '../game/RuleChecker.js';
import { calculateWang } from '../game/constants.js';
import { makeGame } from './helpers/single-game.mjs';

const waitingHand = [11, 11, 11, 12, 13, 14, 15, 16, 17, 18, 18, 18, 22];

function makeServer(hand, diTile = 38) {
  const room = new GameRoom('TING-LOCK', () => {}, { zhaNiao: false });
  room.players = Array.from({ length: 4 }, (_, p) => ({
    name: `P${p}`, score: 0, ws: { readyState: 1, send: () => {} },
  }));
  room.state = 'PLAYING';
  room.dealerIndex = 0;
  room.diTile = diTile;
  room.wangTile = calculateWang(diTile);
  room.hands = [[], [...hand], [], []];
  room.handleAction(1, 'ting');
  return room;
}

test('NPC opening declaration records the same winning tiles as server tingLocks', () => {
  for (const { hand, diTile } of [
    { hand: waitingHand, diTile: 38 },
    // Three earth tiles must be included in the opening check, as on the server.
    { hand: [31, 31, 31, 11, 14, 17, 19, 21, 24, 27, 29, 33, 36], diTile: 31 },
  ]) {
    const game = makeGame({ hand, diTile });
    const room = makeServer(hand, diTile);
    assert.equal(game.state.npcFirstTurnTing[1], true);
    assert.deepEqual(Array.from(game.run('singleHandLocks[1]')), [...room.tingLocks[1]]);
    assert.equal(game.run('singleHandLocks[0]'), null, 'dealer must not declare ting');
    assert.equal(game.state.npcFirstTurnTing[2], false, 'non-ready NPC remains unlocked');
  }
});

test('locked NPC discards each drawn tile and preserves its original hand at every difficulty', () => {
  for (const difficulty of ['easy', 'normal', 'hard', 'expert']) {
    const game = makeGame();
    const originalLock = Array.from(game.run('singleHandLocks[1]'));
    game.run(`singleDifficulty.value = '${difficulty}';
      gameState.handTiles = []; gameState.npcHands[2] = []; gameState.npcHands[3] = [];`);
    for (const tile of [29, 11, 35]) {
      game.draw(tile);
      game.tick();
      assert.equal(game.state.discards.at(-1).value, tile, difficulty);
      assert.deepEqual([...game.state.npcHands[1]].sort(), [...waitingHand].sort());
      assert.equal(game.state.npcTileCounts[1], 13);
      assert.equal(game.run('singleForcedDiscardTiles[1]'), null);
      assert.deepEqual(Array.from(game.run('singleHandLocks[1]')), originalLock);
      game.clearTimers();
    }
  }
});

test('locked NPC cannot chi, peng or minggang a discard, but an unlocked NPC can', () => {
  assert.ok(RuleChecker.canChi(waitingHand, 13));
  assert.ok(RuleChecker.canPeng(waitingHand, 11));
  assert.ok(RuleChecker.canMingGang(waitingHand, 11, 39, []));
  for (const [tile, action] of [[13, 'canChi'], [11, 'canPeng'], [11, 'canGang']]) {
    const game = makeGame();
    // Seat 2's seven-pairs win takes priority; seat 1's meld offers remain in the queue.
    game.state.npcHands[2] = [21, 21, 22, 22, 23, 23, 24, 24, 25, 25, 26, 26, tile];
    game.state.npcHands[3] = [];
    game.run(`handleTileDiscarded(0, ${tile});`);
    assert.equal(game.state.exposed[1].length, 0);
    assert.equal(game.run('singleInterceptQueue.some(candidate => candidate.player === 1)'), false);
    game.clearTimers();
    // The action should still be offered when the very same shape is not locked.
    game.run(`singleHandLocks[1] = null; handleTileDiscarded(0, ${tile});`);
    assert.equal(game.run(`singleInterceptQueue.find(candidate => candidate.player === 1)?.${action}`), true);
  }
});

test('ting lock suppresses both concealed and added self-gang options', () => {
  const game = makeGame();
  game.draw(11);
  assert.ok(RuleChecker.canAnGang(game.state.npcHands[1], 39, []).includes(11));
  assert.equal(game.run('getSelfGangOptions(1, gameState.npcHands[1]).length'), 0);
  game.state.npcHands[1] = [11, 12, 13, 21, 22, 23, 31, 32, 33, 25, 19];
  game.state.exposed[1] = [{ type: 'peng', tiles: [19, 19, 19] }];
  assert.equal(RuleChecker.canBuGang(game.state.npcHands[1], game.state.exposed[1], 39).length, 1);
  assert.equal(game.run('getSelfGangOptions(1, gameState.npcHands[1]).length'), 0);
  game.run('singleHandLocks[1] = null');
  assert.equal(game.run('getSelfGangOptions(1, gameState.npcHands[1])[0].type'), 'bugang');
});

test('original winning tile still permits self-draw and discard wins', () => {
  const self = makeGame();
  self.draw(22);
  self.tick();
  assert.equal(self.state.gamePhase, 'WAITING');
  assert.equal(self.run('lastWinnerIdx.value'), 1);
  assert.equal(self.run('lastWinTile.value'), 22);
  assert.equal(self.run('settlementReference.value.tingMultiplier'), 2);

  const discard = makeGame();
  discard.run('handleTileDiscarded(0, 22)');
  discard.tick();
  assert.equal(discard.state.gamePhase, 'WAITING');
  assert.equal(discard.run('lastWinnerIdx.value'), 1);
  assert.equal(discard.run('lastWinWasDiscard.value'), true);
});

test('a locked original wait permits catching a discard even with a wildcard', () => {
  const hand = waitingHand.map((tile, index) => index === 0 ? 39 : tile);
  const game = makeGame({ hand });
  const room = makeServer(hand);
  const result = room.checkPlayerHu(1, [...hand, 22], { discardWin: true });
  assert.equal(result.canHu, true);
  assert.equal(result.canCatchCannon, false, 'fixture must require the locked-wait exception');
  assert.ok(room.tingLocks[1].has(22));
  game.run('handleTileDiscarded(0, 22)');
  game.tick();
  assert.equal(game.run('lastWinnerIdx.value'), 1);
  assert.equal(game.run('lastWinWasDiscard.value'), true);
});

test('new winning shapes cannot expand the recorded opening wait, matching server checks', () => {
  const game = makeGame();
  const room = makeServer(waitingHand);
  const changedHand = waitingHand.map(tile => tile === 22 ? 25 : tile);
  const tiles = [...changedHand, 25];
  assert.equal(HuCalculator.checkHu(tiles, 39, 38).canHu, true);
  assert.equal(room.checkPlayerHu(1, tiles).canHu, false);
  game.state.npcHands[1] = changedHand;
  assert.equal(game.run('checkSinglePlayerHu(1, [...gameState.npcHands[1], 25]).canHu'), false);
  game.run('handleTileDiscarded(0, 25)');
  assert.equal(game.run('lastWinnerIdx.value'), -1);
  assert.equal(game.run('checkRobGang(0, 25).some(player => player.player === 1)'), false);
  game.clearTimers();
  game.draw(25);
  game.tick();
  assert.equal(game.state.gamePhase, 'PLAYING');
  assert.equal(game.state.discards.at(-1).value, 25);
});

test('new rounds clear opening locks and drawn-tile restrictions', () => {
  const game = makeGame({ dealer: 2 });
  assert.equal(game.state.npcFirstTurnTing[2], false, 'NPC dealer must not declare ting');
  game.draw(29);
  game.run('gameState.dealerIndex = 1; startRound();');
  assert.equal(game.state.npcFirstTurnTing[1], false);
  assert.equal(game.run('singleHandLocks[1]'), null);
  assert.equal(game.run('singleForcedDiscardTiles[1]'), null);
});
