import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoom } from '../GameRoom.js';
import { makeGame } from './helpers/single-game.mjs';
import { samples } from '../replay.js';
import { archive, lookup, historyOwner } from '../history.js';

function roomFixture() {
  const room = new GameRoom('1000', () => {}, { zhaNiao: false });
  const messages = [[], [], [], []];
  messages.forEach((out, i) => room.addPlayer({
    readyState: 1, send: data => out.push(JSON.parse(data)),
  }, 'Player' + i, 'secret avatar', 'device' + i));
  room.startGame();
  return { room, messages };
}

test('single controller saves once at settlement and freezes pre-discard state', () => {
  const game = makeGame();
  const before = [...game.state.handTiles];
  game.run('playTile(0)');
  assert.equal(game.saved.length, 0);
  game.run('finishSingleDrawRound(); finishSingleDrawRound()');
  assert.equal(game.saved.length, 1);
  const [{ record, seat }] = game.saved;
  assert.equal(seat, 0);
  assert.equal(record.frames.at(-1).action, 'drawGame');
  const [sample] = samples(record, 0);
  assert.deepEqual(sample.hand, before);
  assert.equal(sample.tile, before[0]);
  assert.deepEqual(sample.discards, []);
  assert.deepEqual(samples(record, 1), []);
});

test('single controller excludes forced and automatic moves and records false hu', () => {
  for (const source of ['auto', 'timeout', 'forced']) {
    const game = makeGame();
    if (source === 'forced') game.run('singleHandLocks[0] = new Set([11]); singleForcedDiscardTiles[0] = gameState.handTiles[0]');
    game.run("playTile(0, '" + (source === 'forced' ? 'human' : source) + "'); handleZhaHu(0)");
    const [{ record }] = game.saved;
    assert.equal(record.falseHu, 0);
    assert.ok(record.changes[0] < 0);
    assert.equal(record.frames.find(f => f.action === 'discard').source, source);
    assert.deepEqual(samples(record, 0), []);
  }
});

test('only settled games reach players, with server-approved actions and no device data', () => {
  const { room, messages } = roomFixture();
  const actor = room.dealerIndex;
  room.handleDiscard(actor, 999, 'human');
  assert.equal(room.replay.frames.length, 1);
  room.checkIntercepts = () => {};
  const tile = room.hands[actor][0];
  room.handleDiscard(actor, tile, 'human');
  assert.ok(messages.flat().every(m => m.type !== 'replay_saved'));
  room.lastHuResult = { type: '平胡', baseFan: 1 };
  room.winContext = { type: 'selfDraw' };
  room.endRound(actor);
  for (const [i, out] of messages.entries()) {
    const { replay, seat } = out.find(m => m.type === 'replay_saved');
    assert.equal(seat, i);
    assert.deepEqual(replay.winners, [actor]);
    assert.ok(replay.changes[actor] > 0);
    assert.doesNotMatch(JSON.stringify(replay), /device|secret avatar|wallTiles/);
    const [sample] = samples(replay, actor);
    assert.equal(sample.hand.length, 14);
    assert.equal(sample.tile, tile);
    assert.doesNotMatch(JSON.stringify(sample), /Player|hands|winners/);
  }
});

test('Supabase REST stores one compressed round and filters both reads by participant', async t => {
  t.after(() => { delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; });
  delete process.env.SUPABASE_URL;
  const key = 'a'.repeat(64);
  const owner = historyOwner(key);
  assert.equal(historyOwner('short'), null);
  assert.ok((await lookup(key)).error);
  process.env.SUPABASE_URL = 'https://example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
  let row;
  const headers = [];
  const queries = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    headers.push(init.headers);
    assert.equal(url.pathname, '/rest/v1/tjmj_rounds');
    if (init.method === 'POST') {
      row = JSON.parse(init.body);
      return { ok: true };
    }
    queries.push(url.searchParams);
    return { ok: true, json: async () => [row] };
  });
  const { room } = roomFixture();
  room.endRound(-1);
  const record = room.replay;
  await archive(record, [null, owner, null, null]);
  assert.ok(row.payload.length < JSON.stringify(record).length);
  assert.ok(!JSON.stringify(row).includes(key));
  const { list } = await lookup(key);
  assert.equal(list[0].seat, 1);
  assert.equal(list[0].frames, undefined);
  assert.equal(queries[0].get('select'), 'owners,summary');
  const detail = await lookup(key, record.id);
  assert.deepEqual(detail.replay, JSON.parse(JSON.stringify(record)));
  assert.equal(queries[1].get('id'), 'eq.' + record.id);
  assert.ok(queries.every(q => q.get('owners') === 'cs.{' + owner + '}'));
  assert.ok((await lookup('b'.repeat(64), record.id)).error);
  assert.deepEqual((await lookup('b'.repeat(64))).list, []);
  assert.equal(headers[0].Authorization, 'Bearer test');
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_example';
  await lookup(key);
  assert.equal(headers.at(-1).apikey, 'sb_secret_example');
  assert.equal(headers.at(-1).Authorization, undefined);
});
