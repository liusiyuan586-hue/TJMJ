import { historyKey, WS_URL } from './network/client.js';
import { summary } from '../../server/replay.js';
import { archiveRows, addRounds } from './training.js';
import { trainingRound } from './portrait.js';

// Keep the export label independent of both room identity and the history access credential.
export function profileId() {
  const name = 'tjmj_training_profile';
  const saved = localStorage.getItem(name);
  if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(name, id);
  return id;
}

let database;
export let storageError = '';
async function transaction(mode, run) {
  database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('tjmj-replays', 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('rounds', { keyPath: 'id' });
      store.createIndex('ended', 'ended');
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('rounds', mode);
    const request = run(tx.objectStore('rounds'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export let trainingError = '';
let migrated;
export function syncTraining(rows) {
  return migrated ??= (async () => {
    try {
      await archiveRows(rows ?? await localRounds());
      trainingError = '';
    } catch {
      migrated = null;
      trainingError = '样本库同步失败，请检查本机存储空间后重试';
    }
  })();
}

export async function saveReplay(replay, seat, responses = []) {
  try {
    // Serialize Vue proxies before IndexedDB structured cloning.
    const row = JSON.parse(JSON.stringify({ ...summary(replay), seat, replay, responses }));
    // Start reading the previous 100 before eviction. Replay saving must still
    // work if the independent sample store is unavailable.
    const archive = syncTraining().then(() => addRounds([trainingRound(row)])).catch(() => {
      migrated = null;
      trainingError = '本局样本未入库，请检查本机存储空间后重试';
    });
    await transaction('readwrite', store => {
      store.put(row);
      const keys = store.index('ended').getAllKeys();
      keys.onsuccess = () => keys.result.slice(0, -100).forEach(id => store.delete(id));
    });
    await archive;
  } catch {
    storageError = '本机存储不可用或已满，部分牌局未保存';
  }
}

export const localRounds = () => transaction('readonly', store => store.index('ended').getAll());

// A short-lived connection keeps history requests independent of lobby reconnect state.
export function cloud(id) {
  return new Promise((resolve, reject) => {
    if (!historyKey) return reject(Error('本机无法保存云端访问凭证'));
    const ws = new WebSocket(WS_URL);
    function finish(data) {
      clearTimeout(timer);
      ws.onclose = null;
      ws.close();
      if (data?.error) reject(Error(data.error));
      else if (!data) reject(Error('云端连接失败'));
      else resolve(data);
    }
    const timer = setTimeout(() => finish(), 8000);
    ws.onclose = () => finish();
    ws.onopen = () => ws.send(JSON.stringify({ type: 'history', historyKey, id }));
    ws.onmessage = event => {
      const data = JSON.parse(event.data);
      if (data.type === 'history') finish(data);
    };
  });
}
