import { trainingRound } from './portrait.js';

let connection;
function database() {
  return connection ??= new Promise((resolve,reject) => {
    const req = indexedDB.open('tjmj-training', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('samples', { keyPath: 'id' });
      req.result.createObjectStore('waits');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { connection = null; reject(req.error); };
  });
}

export async function transaction(storeName, mode, run) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(storeName,mode);
    tx.onabort = () => reject(tx.error);
    const req = run(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req?.result);
  });
}

// Check and add in the same transaction, including across concurrent tabs.
export async function addRounds(rounds) {
  let added = 0;
  await transaction('samples','readwrite',store => {
    for (const r of rounds) {
      if (!r.discards.length && !r.responses.length) continue;
      const check = store.getKey(r.id);
      check.onsuccess = () => {
        if (check.result == null) { store.put(r); added++; }
      };
    }
  });
  return added;
}

export async function archiveRows(rows) {
  const ids = new Set(await transaction('samples','readonly',s => s.getAllKeys()));
  return addRounds(rows.filter(row => !ids.has(row.id)).map(trainingRound));
}

// A cursor avoids loading an entire collection of hands when computing a profile.
export function scanRounds(mode, visit) {
  return transaction('samples','readonly',store => {
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (!mode || cursor.value.mode === mode) visit(cursor.value);
      cursor.continue();
    };
  });
}

export async function exportLibrary(kind, mode, profile) {
  const parts = [];
  await scanRounds(kind === 'backup' ? '' : mode, r => {
    if (kind === 'backup') parts.push(JSON.stringify(r) + '\n');
    else for (const line of r[kind]) parts.push(JSON.stringify({ ...line, profile }) + '\n');
  });
  if (!parts.length) return 0;
  const url = URL.createObjectURL(new Blob(parts, {type:'application/x-ndjson'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'tjmj-library-' + kind + '-' + Date.now() + '.jsonl';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return parts.length;
}

const validTile = n => Number.isInteger(n) && n >= 11 && n <= 39 && n%10 !== 0;
const seat = n => Number.isInteger(n) && n >= 0 && n <= 3;
const fields = (obj, keys) => obj && Object.keys(obj).every(k => keys.includes(k));
const common = ['version','round','mode','seat','dealer','wang','di','hand','choices','remaining',
  'ting','discards','exposed','action','reward'];
function validLine(s, r, response) {
  const extra = response ? ['kind','index','from','target','robGang','combinations','combo'] : ['step','options','tile'];
  if (!fields(s,[...common,...extra]) || s.version !== 1 || s.round !== r.id || s.mode !== r.mode ||
    !seat(s.seat) || !seat(s.dealer) || !validTile(s.wang) || !validTile(s.di) ||
    !Number.isFinite(s.reward) || !Number.isFinite(s.remaining) ||
    !Array.isArray(s.hand) || !s.hand.length || s.hand.length > 14 || !s.hand.every(validTile) ||
    !Array.isArray(s.choices) || s.choices.length < 2 ||
    !Array.isArray(s.ting) || !s.ting.every(t => typeof t === 'boolean') ||
    !Array.isArray(s.discards) || !s.discards.every(d => fields(d,['value','from','gangDraw']) &&
      validTile(d.value) && (d.from == null || seat(d.from)) && (d.gangDraw == null || typeof d.gangDraw === 'boolean')) ||
    !Array.isArray(s.exposed) || s.exposed.length !== 4 ||
    !s.exposed.every((groups,i) => Array.isArray(groups) && groups.every(g =>
      fields(g,['type','tiles']) && ['chi','peng','minggang','angang','bugang'].includes(g.type) &&
      (g.type === 'angang' && i !== s.seat ? !g.tiles : Array.isArray(g.tiles) && g.tiles.every(validTile))))) return false;
  if (response) {
    const pair = a => Array.isArray(a) && a.length === 2 && a.every(validTile);
    return s.kind === 'response' && Number.isInteger(s.index) && seat(s.from) && s.from !== s.seat &&
      validTile(s.target) && (s.robGang == null || typeof s.robGang === 'boolean') &&
      s.choices.includes('pass') && s.choices.includes(s.action) &&
      s.choices.every(a => ['chi','peng','gang','hu','pass'].includes(a)) &&
      Array.isArray(s.combinations) && s.combinations.every(pair) &&
      (s.action === 'chi' ? pair(s.combo) && s.combinations.some(a => a.join() === s.combo.join()) : !s.combo);
  }
  const options = s.options ?? {};
  return fields(options,['difficulty','zhaNiao','gangDrawCount','dealerMode','roundCount','multiHu',
    'continuousGang','luxurySevenPairs','birdCount','reconnect']) &&
    Object.values(options).every(v => typeof v === 'boolean' || typeof v === 'number' ||
      ['winner','random','easy','normal','hard','expert'].includes(v)) &&
    Number.isInteger(s.step) && s.action === 'discard' && s.choices.includes(s.tile) &&
    s.choices.length === new Set(s.hand).size && new Set(s.choices).size === s.choices.length &&
    s.choices.every(t => s.hand.includes(t));
}

export function parseBackup(text) {
  const rounds = new Map();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (!fields(r,['id','version','ended','mode','discards','responses']) || r.version !== 1 ||
      typeof r.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(r.id) ||
      !Number.isSafeInteger(r.ended) || r.ended <= 0 || !['multi','single'].includes(r.mode) ||
      !Array.isArray(r.discards) || !Array.isArray(r.responses) || !(r.discards.length+r.responses.length) ||
      !r.discards.every(s => validLine(s,r,false)) || !r.responses.every(s => validLine(s,r,true)) ||
      new Set([...r.discards,...r.responses].map(s => s.seat)).size !== 1 ||
      new Set(r.discards.map(s => s.step)).size !== r.discards.length ||
      new Set(r.responses.map(s => s.index)).size !== r.responses.length) throw Error('Invalid backup');
    rounds.set(r.id,r);
  }
  if (!rounds.size) throw Error('Empty backup');
  return [...rounds.values()];
}
