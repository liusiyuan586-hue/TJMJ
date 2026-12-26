<script setup>
import { ref, shallowRef, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { localRounds, cloud, storageError, profileId } from '../history.js';
import { samples } from '../../../server/replay.js';
import StatsPanel from './StatsPanel.vue';
import TrainingLibrary from './TrainingLibrary.vue';
import { responseLines } from '../playStyle.js';

defineEmits(['close']);
const dialog = ref();
const rows = shallowRef([]);
const local = shallowRef([]);
const localStatus = ref('');
const readingLocal = ref(false);
const tab = ref('history');
const tabs = { history: '对局记录', overview: '战绩概览', style: '打法风格分析', library: '样本库' };
const visitedStats = ref(false);
let listScroll = 0;
function changeMode(key) {
  if (filter.value === key) return;
  filter.value = key;
  listScroll = 0;
  if (key && record.value && record.value.mode !== key) backToList();
}
function switchTab(key) {
  if (tab.value === key) return;
  pause();
  if (tab.value === 'history' && !record.value) listScroll = dialog.value.scrollTop;
  if (key === 'overview' || key === 'style') visitedStats.value = true;
  tab.value = key;
  nextTick(() => { dialog.value.scrollTop = key === 'history' && !record.value ? listScroll : 0; });
}
function backToList() {
  pause();
  selected.value = null;
  message.value = '';
  nextTick(() => { dialog.value.scrollTop = listScroll; });
}
const selected = shallowRef(null);
const index = ref(0);
const playing = ref(false);
const speed = ref(1);
const filter = ref('');
const status = ref('');
const message = ref('');
const busy = ref(false);
const record = computed(() => selected.value?.replay);
const current = computed(() => record.value.frames[index.value]);
// 与牌桌理牌顺序一致，只排序展示副本，保留牌谱中的摸牌顺序。
const sortedHands = computed(() => current.value.hands.map(hand => [...hand].sort((a, b) => a - b)));
const last = computed(() => record.value.frames.length - 1);
const visible = computed(() => rows.value.filter(r => !filter.value || filter.value === r.mode));
const actions = {
  deal: '坐庄 · 发牌', draw: '摸', discard: '打', peng: '碰', chi: '吃', ting: '报听',
  angang: '暗杠', minggang: '明杠', bugang: '补杠', tryGang: '申请补杠', pass: '过',
  gangChoice: '杠后选牌', gangDiscard: '杠牌入池', replacement: '杠后补牌',
  hu: '胡', falseHu: '诈胡', drawGame: '流局', drag: '地胡带拖',
};
const mode = row => row.mode === 'single' ? '单机' : '联机';
const tile = t => t ? t % 10 + ['', '万', '筒', '条'][Math.floor(t / 10)] : '';
const points = n => n > 0 ? '+' + n : n;
const face = t => import.meta.env.BASE_URL + 'images/tiles/' + t + '.png';
const result = r => r.falseHu != null ? r.names[r.falseHu] + ' 诈胡'
  : r.winners.length ? r.winners.map(i => r.names[i]).join('、') + ' · ' + (r.huType || r.settlement?.huType || '胡牌') : '流局';

async function refresh() {
  busy.value = true;
  message.value = '';
  status.value = '正在读取…';
  localStatus.value = '正在读取本机牌谱…';
  readingLocal.value = true;
  try {
    local.value = await localRounds();
    localStatus.value = '';
  } catch {
    local.value = [];
    localStatus.value = message.value = '无法读取本机存储';
  } finally { readingLocal.value = false; }
  const merged = new Map([...local.value].reverse().map(r => [r.id, r]));
  rows.value = [...merged.values()];
  status.value = '正在查询云端…';
  try {
    const { list } = await cloud();
    for (const r of list) merged.set(r.id, { ...r, ...merged.get(r.id), synced: true });
    rows.value = [...merged.values()].sort((a,b) => b.ended - a.ended);
    status.value = '已同步最近 50 局联机记录';
  } catch (e) { status.value = e.message + ' · 仅显示本机记录'; }
  finally { busy.value = false; }
}

async function openRound(row) {
  listScroll = dialog.value.scrollTop;
  message.value = '';
  try {
    const data = row.replay ? row : await cloud(row.id);
    if (data.replay?.version !== 1 || !data.replay.frames?.length) throw Error('无法读取此版本牌谱');
    index.value = 0;
    selected.value = data;
    if (tab.value === 'history') dialog.value.scrollTop = 0;
  } catch (e) { message.value = e.message; }
}
function download(records, responses = false) {
  const lines = records.filter(r => r.replay).flatMap(r => responses ? responseLines(r) : samples(r.replay, r.seat));
  if (!lines.length) { message.value = responses ? '没有可导出的手动响应' : '没有可导出的自主出牌'; return; }
  let profile;
  try { profile = profileId(); }
  catch { message.value = '无法保存训练编号，请允许本机存储后重试'; return; }
  const url = URL.createObjectURL(new Blob([lines.map(x => JSON.stringify({ profile, ...x })).join('\n') + '\n'], { type: 'application/x-ndjson' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (responses ? 'tjmj-responses-' : 'tjmj-discards-') + Date.now() + '.jsonl';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  message.value = '已生成 ' + lines.length + ' 条样本';
}
let timer;
function pause() {
  clearInterval(timer);
  playing.value = false;
}
function toggle() {
  if (playing.value) return pause();
  if (index.value === last.value) index.value = 0;
  playing.value = true;
  timer = setInterval(() => {
    if (++index.value >= last.value) pause();
  }, 1000 / speed.value);
}
onMounted(() => { dialog.value.showModal(); refresh(); });
onUnmounted(pause);
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="archive" aria-label="对局记录与我的数据" @cancel="$emit('close')">
      <div class="top">
        <header>
          <strong>对局记录与我的数据</strong>
          <button @click="$emit('close')">关闭</button>
        </header>
        <nav class="views" aria-label="切换视图">
          <button v-for="(label,key) in tabs" :key="key" :aria-pressed="tab === key" @click="switchTab(key)">{{ label }}</button>
        </nav>
      </div>
      <nav v-if="tab !== 'history' || !record" class="modes" aria-label="对局模式">
        <button v-for="(label,key) in { '':'全部模式', single:'单机', multi:'联机' }" :key="key"
          :aria-pressed="filter === key" @click="changeMode(key)">{{ label }}</button>
        <button v-if="tab === 'history'" :disabled="busy" @click="refresh">刷新</button>
      </nav>
      <p v-if="storageError">{{ storageError }}</p>
      <p v-if="tab === 'library' && readingLocal">{{ localStatus }}</p>
      <TrainingLibrary v-else-if="tab === 'library'" :local="local" :mode="filter" :status="localStatus" />
      <StatsPanel v-if="visitedStats" v-show="tab === 'overview' || tab === 'style'" :local="local" :status="localStatus"
        :mode="filter" :show-style="tab === 'style'" />
      <template v-if="tab === 'history'">
        <template v-if="!record">
          <p>{{ status }} · 本机最多保留 100 局</p>
          <button v-for="r in visible" :key="r.id" class="entry" @click="openRound(r)">
            <span>{{ mode(r) }} · 第 {{ r.roundNumber }} 局 · {{ result(r) }}
              <small>{{ new Date(r.ended).toLocaleString() }} · {{ r.synced ? '云端' : '本机' }}</small>
            </span>
            <b>{{ points(r.changes[r.seat]) }} 分 ›</b>
          </button>
          <p v-if="!visible.length && !busy">暂无已结算的对局。完成一局后可在这里回放。</p>
          <details>
            <summary>个性化 NPC 样本</summary>
            <p>导出本机随机训练编号、本人自主出牌、当时可见的牌面和本局得分，不含昵称、其他人手牌或托管操作。文件仅下载到本机，不自动训练。</p>
            <button @click="download(visible)">导出当前筛选的本机样本</button>
            <p>响应样本包含别人出牌或补杠时的可选动作、吃牌组合和本人选择（含过）。仅限新版在本机记录的手动响应。</p>
            <button @click="download(visible, true)">导出当前筛选的响应样本</button>
          </details>
        </template>
        <template v-else>
          <nav>
            <button @click="backToList">‹ 列表</button>
            <b>{{ mode(record) }} · 第 {{ record.roundNumber }} 局</b>
          </nav>
          <p>庄家 {{ record.names[record.dealerIndex] }}　地 {{ tile(record.diTile) }}　王 {{ tile(record.wangTile) }}　余 {{ current.remaining }} 张</p>
          <section v-for="(hand,i) in sortedHands" :key="i" :class="{ active: current.actor === i }">
            <b>{{ record.names[i] }}{{ i === selected.seat ? '（我）' : '' }}{{ current.ting[i] ? ' · 听' : '' }}</b>
            <span v-if="index === last">　{{ points(record.changes[i]) }} 分</span>
            <div>
              <img v-for="(t,n) in hand" :key="n" :src="face(t)" :alt="tile(t)" :class="{ wang: t === record.wangTile }">
              <span v-for="(group,g) in current.exposed[i]" :key="g" class="meld">
                {{ actions[group.type] }}<img v-for="(t,n) in group.tiles" :key="n" :src="face(t)" :alt="tile(t)">
              </span>
            </div>
          </section>
          <section>弃牌池
            <img v-for="(d,n) in current.discards" :key="n" :src="face(d.value)" :alt="tile(d.value)" :title="record.names[d.from]">
          </section>
          <p v-if="index === last">{{ result(record) }}
            {{ record.winWasDiscard ? '接炮' : '' }}
            {{ record.settlement?.referenceFan ? record.settlement.referenceFan + ' 番' : '' }}
            {{ record.settlement?.zhaNiao?.length ? '扎鸟 ' + record.settlement.zhaNiao.map(b => tile(b.tile)).join('、') : '' }}
          </p>
          <button @click="download([selected])">导出本局本人出牌样本（含随机训练编号）</button>
          <button v-if="selected.responses?.length" @click="download([selected], true)">导出本局响应样本</button>
          <footer>
            <b>{{ index + 1 }}/{{ last + 1 }}　{{ record.names[current.actor] }} {{ actions[current.action] }} {{ tile(current.tile) }} {{ current.candidates?.map(tile).join('、') }}</b>
            <input type="range" min="0" :max="last" v-model.number="index" @input="pause" aria-label="回放进度">
            <nav>
              <button :disabled="!index" @click="pause(); index--">上一步</button>
              <button @click="toggle">{{ playing ? '暂停' : index === last ? '重播' : '播放' }}</button>
              <button :disabled="index === last" @click="pause(); index++">下一步</button>
              <select v-model.number="speed" aria-label="播放速度" @change="pause">
                <option v-for="s in [0.5,1,2,4]" :key="s" :value="s">{{ s }}×</option>
              </select>
            </nav>
          </footer>
        </template>
        <p role="status" v-if="message">{{ message }}</p>
      </template>
    </dialog>
  </Teleport>
</template>

<style scoped>
.archive { margin:auto; width:min(760px,95vw); max-height:94dvh; overflow:auto; box-sizing:border-box; padding:14px; border:1px solid #bb995e; border-radius:18px; background:#092c24; color:#f6edd7; font:15px/1.5 system-ui; text-align:left; }
.archive::backdrop { background:#021510d9; }
.archive {
  color-scheme: dark;
  scrollbar-width: thin;
  scrollbar-color: #568677 #092c24;
}
@supports selector(::-webkit-scrollbar) {
  .archive { scrollbar-width: auto; scrollbar-color: auto; }
  .archive::-webkit-scrollbar { width: 10px; }
  .archive::-webkit-scrollbar-track { background: #092c24; }
  .archive::-webkit-scrollbar-thumb {
    background: #568677;
    border: 2px solid #092c24;
    border-radius: 10px;
  }
  .archive::-webkit-scrollbar-thumb:hover { background: #bb995e; }
  .archive::-webkit-scrollbar-button { display: none; }
}
header,nav,.entry { display:flex; align-items:center; justify-content:space-between; gap:5px; }
strong,b { color:#ffda8e; }
strong { font-size:20px; }
button,select { font:inherit; background:#20483d; color:inherit; padding:7px 10px; border:1px solid #ffffff26; border-radius:9px; cursor:pointer; }
button:hover,button[aria-pressed=true] { background:#835d2d; }
button:disabled { opacity:.5; }
nav,details { margin-top:10px; }
summary { cursor:pointer; }
.top { position:sticky; top:-14px; z-index:2; padding-top:12px; margin-top:-12px; background:#092c24; }
.views { border-bottom:1px solid #ffffff20; }
.views button { flex:1; border:0; border-radius:0; background:transparent; color:#bdd6cb; padding-inline:0; }
.views button:nth-child(3) { flex:1.45; }
.views button:last-child { flex:.8; }
@media(max-width:380px){ .views { gap:1px; font-size:12px; } }
.views button[aria-pressed=true] { color:#ffda8e; background:transparent; box-shadow:inset 0 -2px #ffda8e; }
.modes button[aria-pressed] { flex:1; }
.modes button[aria-pressed=true] { background:#f3d299; color:#18352c; }
@media(max-width:420px){ .top { top:-9px; } header strong { font-size:17px; } .modes button { padding-inline:3px; } }
@media(max-height:500px){ .top { position:static; } }
.entry { width:100%; margin:7px 0; text-align:left; overflow-wrap:anywhere; }
.entry b { white-space:nowrap; }
p,small { display:block; margin:7px 0; color:#c2d9cd; font-size:13px; }
section { margin:4px 0; padding:4px 8px; background:#ffffff08; border-radius:7px; font-size:13px; }
.active { background:#71563288; }
img { width:clamp(15px,5vw,31px); vertical-align:middle; background:ivory; border-radius:3px; margin:1px; }
.wang { outline:2px solid #f6a221; }
.meld { margin-left:6px; white-space:nowrap; }
footer { position:sticky; bottom:-14px; background:#092c24; padding:8px 0 14px; }
input { display:block; width:100%; accent-color:#f5c36c; }
@media(max-width:420px){ .archive { padding:9px; font-size:13px; } button,select { padding:7px; } }
</style>
