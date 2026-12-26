// Exercise a real server with four independent clients, no fixtures or forced wall.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { NpcStrategy } from '../../frontend/src/ai/NpcStrategy.js';
import { HuCalculator } from '../game/HuCalculator.js';
import { samples } from '../replay.js';

const url = process.argv[2];
if (!url || !/^wss:\/\/|^ws:\/\/(localhost|127\.0\.0\.1):/.test(url)) {
  throw Error('Pass wss://host or ws://127.0.0.1:port and optionally --cloud');
}
const checkCloud = process.argv.includes('--cloud');
const forceDraw = process.argv.includes('--draw');
const clients = new Set();
const key = () => randomBytes(32).toString('hex');
const keys = Array.from({ length: 4 }, key);
const send = (ws, msg) => ws.send(JSON.stringify(msg));
const signal = AbortSignal.timeout(240000);

async function connect() {
  // Only retry a failed handshake. Never replay an action or retry a failed assertion.
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    const socket = new WebSocket(url, { handshakeTimeout: 20000 });
    try {
      await once(socket, 'open', { signal });
      clients.add(socket);
      return socket;
    } catch (error) {
      socket.on('error', () => {});
      socket.terminate();
      if (attempt >= 4 || !['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error.code)) throw error;
      console.warn('Retrying handshake:', error.code, attempt);
      await delay(500 * attempt, undefined, { signal });
    }
  }
}

async function history(historyKey, id) {
  const socket = await connect();
  try {
    send(socket, { type: 'history', historyKey, id });
    const [data] = await once(socket, 'message', { signal });
    const result = JSON.parse(data);
    assert.equal(result.type, 'history');
    return result;
  } finally { socket.close(); }
}

try {
  const completed = [];
  let roomId;
  for (const [seat, historyKey] of keys.entries()) {
    const socket = await connect();
    const joined = once(socket, 'message', { signal });
    completed.push(new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      socket.on('error', reject);
      socket.on('close', () => reject(Error('Client disconnected')));
      socket.on('message', data => {
        try {
          const m = JSON.parse(data);
          if (m.type === 'error') throw Error(m.message);
          if (m.type === 'action_prompt') {
            send(socket, m.canHu && !forceDraw ? { type: 'action', action: 'hu' } : { type: 'pass' });
          }
          if (m.type === 'game_state' && m.currentPlayer === seat && m.hand.length % 3 === 2) {
            const hu = HuCalculator.checkHu(m.hand, m.wangTile, m.diTile, false, { exposedGroups: m.yourExposed });
            if (hu.canHu && !forceDraw) send(socket, { type: 'action', action: 'hu' });
            else {
              const npc = new NpcStrategy(m.hand, m.wangTile, m.yourExposed, m.discards, m.deckRemaining);
              send(socket, { type: 'discard', tile: npc.chooseDiscard(), source: 'auto' });
            }
          }
          if (m.type === 'replay_saved') {
            assert.equal(m.seat, seat);
            resolve(m.replay);
          }
        } catch (error) { reject(error); }
      });
    }));
    send(socket, { type: seat ? 'join_room' : 'create_room', roomId, clientId: randomUUID(),
      historyKey, name: '验收' + (seat + 1), options: { roundCount: 1 } });
    const [data] = await joined;
    const m = JSON.parse(data);
    assert.equal(m.playerIndex, seat);
    roomId = m.roomId;
  }
  const [record, ...peers] = await Promise.all(completed);
  for (const replay of peers) assert.deepEqual(replay, record);
  assert.equal(record.frames[0].action, 'deal');
  assert.equal(record.changes.reduce((a,b) => a + b), 0);
  assert.equal(record.falseHu, undefined);
  if (forceDraw) assert.equal(record.frames.at(-1).action, 'drawGame');
  for (const i of keys.keys()) assert.deepEqual(samples(record, i), []);
  console.log('Four clients agreed:', record.id, record.frames.length, 'frames',
    record.frames.at(-1).action, record.changes);
  for (const socket of clients) socket.close();
  if (checkCloud) {
    let list;
    for (const ms of [500, 1500, 3000, 6000, 10000]) {
      await delay(ms);
      const reply = await history(keys[0]);
      list = reply.list;
      if (list?.some(row => row.id === record.id)) break;
      console.log(reply.error ?? 'Awaiting archive');
    }
    assert.ok(list?.some(row => row.id === record.id), 'Round missing from cloud');
    for (const [seat, token] of keys.entries()) {
      const data = await history(token, record.id);
      assert.equal(data.seat, seat);
      assert.deepEqual(data.replay, record);
    }
    const outsider = key();
    assert.deepEqual((await history(outsider)).list, []);
    assert.equal((await history(outsider, record.id)).error, '记录不存在或已过期');
    console.log('Cloud round-trip and participant isolation passed');
  }
} finally {
  for (const socket of clients) socket.terminate();
}
