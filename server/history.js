import { createHash } from 'node:crypto';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { summary } from './replay.js';

const compress = promisify(gzip);
const decompress = promisify(gunzip);
const enabled = () => process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY;

export function historyOwner(key) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) return null;
  return createHash('sha256').update(key).digest('hex');
}

async function request(query, row) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = new URL('/rest/v1/tjmj_rounds', process.env.SUPABASE_URL);
  url.search = new URLSearchParams(query);
  const response = await fetch(url, {
    method: row ? 'POST' : 'GET',
    headers: {
      apikey: secret,
      // Only legacy service_role keys are JWTs.
      ...(secret.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + secret }),
      'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal',
    },
    body: row ? JSON.stringify(row) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!row) return response.json();
}

export async function archive(record, owners) {
  if (!enabled() || !owners.some(Boolean)) return;
  try {
    const payload = (await compress(JSON.stringify(record))).toString('base64');
    const row = { id: record.id, owners, summary: summary(record), payload };
    for (let attempt = 1; ; attempt++) {
      try { return await request({ on_conflict: 'id' }, row); }
      catch (e) {
        if (attempt === 3) throw e;
        await new Promise(resolve => setTimeout(resolve, attempt * 1000));
      }
    }
  } catch {
    console.warn('[history] 云端归档失败，保留客户端副本', record.id);
  }
}

// Bound total REST reads even if a caller repeatedly opens new sockets.
let budget = 60;
let updated = Date.now();
function consumeRead() {
  const now = Date.now();
  budget = Math.min(60, budget + Math.max(0, now - updated) / 500);
  updated = now;
  if (budget < 1) return false;
  budget--;
  return true;
}

export async function lookup(key, id) {
  const owner = historyOwner(key);
  if (!enabled()) return { error: '服务器未配置云存储' };
  if (!owner || (id != null && (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)))) {
    return { error: '查询参数无效' };
  }
  if (!consumeRead()) return { error: '查询频繁，请稍后刷新' };
  const rows = await request({
    owners: 'cs.{' + owner + '}', order: 'created_at.desc',
    ...(id ? { id: 'eq.' + id, select: 'owners,payload', limit: 1 }
      : { select: 'owners,summary', limit: 50 }),
  });
  const mine = rows.filter(row => row.owners.includes(owner));
  if (!id) return { list: mine.map(row => ({ ...row.summary, seat: row.owners.indexOf(owner) })) };
  if (!mine.length) return { error: '记录不存在或已过期' };
  const [row] = mine;
  const replay = JSON.parse(await decompress(Buffer.from(row.payload, 'base64'), { maxOutputLength: 2000000 }));
  return { replay, seat: row.owners.indexOf(owner) };
}
