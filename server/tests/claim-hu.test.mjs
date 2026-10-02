import assert from 'node:assert/strict';
import test from 'node:test';
import { GameRoom } from '../GameRoom.js';
import { HuCalculator } from '../game/HuCalculator.js';
import { NpcStrategy } from '../../frontend/src/ai/NpcStrategy.js';
import { makeGame } from './helpers/single-game.mjs';

const target = 18;
const hands = {
  wild: [11, 12, 13, 21, 22, 23, 31, 32, 39, 25, 25],
  original: [11, 12, 13, 21, 22, 23, 37, 38, 39, 25, 25],
  special: [11, 12, 13, 14, 15, 16, 17, 18, 39, 12, 12],
  three: [11, 12, 13, 21, 22, 23, 39, 39, 39, 25, 25],
};
const removedTiles = type => type === 'peng' ? [18, 18] : [17, 19];
const exposedGroup = type => ({ type, tiles: type === 'peng' ? [18, 18, 18] : [17, 18, 19] });
const checkShape = (hand, type) => HuCalculator.checkHu(hand, 39, 38, false, {
  exposedGroups: [exposedGroup(type)], allowEarthHu: false,
});

// Force the NPC to choose the claim, then run the real controller and real discard strategy.
// This also exercises the case where a player chooses a meld instead of the initial hu offer.
class ClaimStrategy extends NpcStrategy {
  shouldPeng() { return true; }
  shouldChi(combinations) { return combinations.find(combo => combo.includes(17) && combo.includes(19)); }
}

function claimSingle(hand, type, human = false) {
  const game = makeGame({ strategy: ClaimStrategy });
  const player = human ? 0 : 1;
  const source = human ? 3 : 0;
  game.state.handTiles = [];
  game.state.npcHands = [[], [], [], []];
  game.state.npcFirstTurnTing = [false, false, false, false];
  game.state.deckRemaining = 50;
  const preClaimHand = [...hand, ...removedTiles(type)];
  if (human) game.state.handTiles = preClaimHand;
  else game.state.npcHands[player] = preClaimHand;
  game.state.currentPlayerIndex = source;
  game.state.discards = [{ value: target }];
  game.run('singleHandLocks = [null, null, null, null];');
  if (human) {
    game.run(`promptPlayerAction(${source}, ${target}, { canChi: true, canPeng: true,
      chiCombinations: [[17, 19]] }); ${type === 'peng' ? 'handlePeng()' : 'handleChiWithCombo([17, 19])'};`);
  } else {
    game.run(`executeNpcAction(${player}, '${type}', ${target}, ${source});`);
    game.tick();
  }
  assert.equal(game.state.exposed[player][0]?.type, type, 'claim must actually execute');
  assert.equal((human ? game.state.handTiles : game.state.npcHands[player]).length, 11);
  return game;
}

function claimServer(hand, type) {
  const room = new GameRoom('CLAIM-HU', () => {}, { zhaNiao: false });
  room.players = Array.from({ length: 4 }, (_, index) => ({
    name: `P${index}`, score: 0, ws: { readyState: 1, send: () => {} },
  }));
  room.state = 'PLAYING';
  room.wangTile = 39;
  room.diTile = 38;
  room.wallTiles = Array(108).fill(11);
  room.deckRemaining = 50;
  room.hands[1] = [...hand, ...removedTiles(type)];
  room.lastDiscard = { tile: target, fromPlayer: 0 };
  room.discards = [{ value: target, from: 0 }];
  if (type === 'peng') room.executePeng(1, target);
  else room.executeChi(1, target, [17, 19]);
  return room;
}

for (const type of ['chi', 'peng']) {
  test(`${type}: NPC cannot turn a plain wildcard hand into self-draw after claiming`, () => {
    const result = checkShape(hands.wild, type);
    assert.equal(result.canHu, true);
    assert.deepEqual(result.types, ['平胡']);
    assert.equal(result.wangUsedAsWild, 1);
    assert.equal(result.canCatchCannon, false);
    const game = claimSingle(hands.wild, type);
    game.tick();
    assert.equal(game.state.gamePhase, 'PLAYING');
    assert.equal(game.run('lastWinnerIdx.value'), -1);
    assert.deepEqual(Array.from(game.state.players, player => player.score), [0, 0, 0, 0]);
    assert.equal(game.state.npcHands[1].length, 10, 'NPC must discard and continue');
    assert.equal(game.run('singleClaimedDiscards[1]'), null);
  });

  test(`${type}: human and server reject ordinary wildcard hu after claiming`, () => {
    const game = claimSingle(hands.wild, type, true);
    game.run('handleHu()');
    assert.equal(game.run('lastWinnerIdx.value'), -1);
    assert.ok(game.run('roundOutcomeText.value').includes('诈胡'));
    const room = claimServer(hands.wild, type);
    room.handleAction(1, 'hu');
    assert.equal(room.lastHuResult, null);
    assert.notEqual(room.winContext?.type, 'selfDraw');
    assert.equal(room.state, 'SETTLEMENT', 'illegal declaration retains the existing penalty flow');
  });

  for (const shape of ['original', 'special']) {
    test(`${type}: ${shape} wang interpretation remains legal and only the discarder pays`, () => {
      const result = checkShape(hands[shape], type);
      assert.equal(result.canCatchCannon, true);
      assert.equal(result.wangUsedAsWild, shape === 'original' ? 0 : 1);
      for (const human of [false, true]) {
        const winner = human ? 0 : 1;
        const source = human ? 3 : 0;
        const game = claimSingle(hands[shape], type, human);
        if (human) game.run('handleHu()');
        else game.tick();
        assert.equal(game.run('lastWinnerIdx.value'), winner);
        assert.equal(game.run('lastWinWasDiscard.value'), true);
        assert.equal(game.run('lastWinTile.value'), target, 'winning tile is already in the exposed meld');
        assert.ok(game.state.players[winner].score > 0);
        assert.equal(game.state.players[source].score, -game.state.players[winner].score);
        for (let index = 0; index < 4; index++) {
          if (index !== winner && index !== source) assert.equal(game.state.players[index].score, 0);
        }
      }
      const room = claimServer(hands[shape], type);
      room.handleAction(1, 'hu');
      assert.equal(room.lastHuResult.canHu, true);
      assert.deepEqual(room.winContext, { type: 'discard', payer: 0 });
      assert.equal(room.winWasDiscard, true);
      assert.equal(room.winTile, target);
      assert.deepEqual(room.calculatePayments(1, 1, []).map(payment => payment.payer), [0]);
    });
  }

  test(`${type}: three wang still cannot win on a claimed discard`, () => {
    assert.equal(checkShape(hands.three, type).canCatchCannon, false);
    const game = claimSingle(hands.three, type);
    game.tick();
    assert.equal(game.run('lastWinnerIdx.value'), -1);
    assert.equal(game.state.npcHands[1].length, 10);
    const room = claimServer(hands.three, type);
    room.handleAction(1, 'hu');
    assert.equal(room.lastHuResult, null);
  });
}

test('a later wall draw clears the claim source and permits ordinary wildcard self-draw', () => {
  for (const human of [false, true]) {
    const player = human ? 0 : 1;
    const game = claimSingle(hands.wild, 'peng', human);
    const hand = human ? game.state.handTiles : game.state.npcHands[1];
    hand.pop();
    game.clearTimers();
    game.draw(25, player);
    assert.equal(game.run(`singleClaimedDiscards[${player}]`), null);
    if (human) game.run('handleHu()');
    else game.tick();
    assert.equal(game.run('lastWinnerIdx.value'), player);
    assert.equal(game.run('lastWinWasDiscard.value'), false);
    assert.ok(game.state.players.every((item, index) => index === player ? item.score > 0 : item.score < 0));
  }
  const room = claimServer(hands.wild, 'peng');
  room.hands[1].pop();
  room.wallTiles[room.drawCursor] = 25;
  room.handleDraw(1);
  assert.equal(room.claimedDiscards[1], null);
  room.handleAction(1, 'hu');
  assert.equal(room.lastHuResult.canHu, true);
  assert.deepEqual(room.winContext, { type: 'selfDraw' });
});

test('discarding and starting a new round remove the old claim source', () => {
  const game = claimSingle(hands.wild, 'chi', true);
  game.run('playTile(0)');
  assert.equal(game.run('singleClaimedDiscards[0]'), null);
  game.run('singleClaimedDiscards[1] = { tile: 18, fromPlayer: 0 }; startRound();');
  assert.equal(game.run('singleClaimedDiscards.every(item => item === null)'), true);
  const room = claimServer(hands.wild, 'chi');
  room.checkIntercepts = () => {};
  room.handleDiscard(1, room.hands[1][0]);
  assert.equal(room.claimedDiscards[1], null);
  room.claimedDiscards[1] = { tile: 18, fromPlayer: 0 };
  room.startGame();
  assert.ok(room.claimedDiscards.every(item => item === null));
});
