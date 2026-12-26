<script setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { localRounds, storageError } from '../history.js';
import { personalRound, statistics } from '../stats.js';
import { actions } from '../playStyle.js';

defineEmits(['close']);
const dialog = ref();
const rounds = shallowRef([]);
const status = ref('正在读取本机牌谱…');
const mode = ref('');
const limit = ref(10);
const showStyle = ref(false);
const modes = [['', '全部模式'], ['single', '单机'], ['multi', '联机']];
const ranges = [[10, '近 10 局'], [50, '近 50 局'], [0, '全部']];
const stats = computed(() => statistics(rounds.value, mode.value, limit.value));
const styleData = computed(() => stats.value.style);
const types = computed(() => [...styleData.value.types].sort((a,b) => b[1]-a[1]));
const percent = (n,total) => total ? Number((100*n/total).toFixed(1)) + '%' : '—';
const step = ref(0);
watch(stats, data => { step.value = data.count; });
function inspect(event) {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  const count = stats.value.count;
  step.value = Math.max(1, Math.min(count, Math.round((event.clientX - left) / width * count)));
}
const signed = n => n > 0 ? '+' + n : String(n);
const rate = n => percent(n, stats.value.count);
const chart = computed(() => {
  const { trend, count } = stats.value;
  const high = Math.max(...trend), low = Math.min(...trend);
  const y = n => high === low ? 70 : 12 + 116 * (high - n) / (high - low);
  const points = trend.map((v,i) => [600 * i / count, y(v)]);
  return { high, low, zero: y(0), points: points.join(' '), coords: points };
});

onMounted(async () => {
  dialog.value.showModal();
  try {
    rounds.value = (await localRounds()).map(personalRound);
    status.value = '';
  } catch {
    status.value = '无法读取本机牌谱，请检查浏览器存储权限后重新打开。';
  }
});
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" aria-label="我的数据" @cancel="$emit('close')">
      <header><h2>我的数据</h2><button @click="$emit('close')">关闭</button></header>
      <nav aria-label="数据视图">
        <button :aria-pressed="!showStyle" @click="showStyle=false">战绩概览</button>
        <button :aria-pressed="showStyle" @click="showStyle=true">打法风格分析</button>
      </nav>
      <div class="filters">
        <div role="group" aria-label="对局模式">
          <button v-for="[id,label] in modes" :key="id" :aria-pressed="mode===id" @click="mode=id">{{ label }}</button>
        </div>
        <div role="group" aria-label="统计范围">
          <button v-for="[n,label] in ranges" :key="n" :aria-pressed="limit===n" @click="limit=n">{{ label }}</button>
        </div>
      </div>
      <p v-if="storageError">{{ storageError }}</p>
      <p v-if="status" role="status">{{ status }}</p>
      <section v-else-if="!stats.count" class="empty">
        <h3>暂无{{ mode === 'single' ? '单机' : mode === 'multi' ? '联机' : '' }}对局数据</h3>
        <p>完成一局并结算后，回到这里查看战绩和出牌样本。</p>
      </section>
      <template v-else-if="showStyle">
        <section>
          <h3>常见胡牌类型 <small>{{ stats.count }} 局中胡牌 {{ stats.wins }} 局</small></h3>
          <div v-for="[name,n] in types" :key="name" class="bar">
            <span>{{ name }}</span>
            <i><u :style="{width:percent(n,stats.wins)}"></u></i>
            <span>{{ n }} 局</span><strong>{{ percent(n,stats.wins) }}</strong>
          </div>
          <p>{{ stats.wins ? '按本人胡牌局数计算。组合牌型分别计入，占比之和可能超过 100%。' : '所选牌局中还没有胡牌。' }}</p>
        </section>
        <section>
          <h3>吃碰杠胡偏好 <small>手动响应 {{ styleData.responses }} 次</small></h3>
          <div class="metrics">
            <div v-for="(label,key) in actions" :key="key">{{ label }} · 实际次数<b>{{ styleData.actual[key] }}</b></div>
          </div>
          <template v-if="styleData.responses">
            <p>面对他人的出牌或补杠，你选择了 {{ styleData.passes }} 次「过」。下表为选择次数 / 可选次数。</p>
            <div v-for="(item,key) in styleData.decisions" :key="key" class="bar">
              <span>{{ actions[key] }}</span>
              <i><u :style="{width:item.chances ? percent(item.hits,item.chances) : '0'}"></u></i>
              <span>{{ item.hits }} / {{ item.chances }}</span><strong>{{ percent(item.hits,item.chances) }}</strong>
            </div>
          </template>
          <p v-else>暂无手动响应。新版对局中选择吃、碰、杠、胡或过，结算后即可查看选择率。</p>
          <p>实际次数含自摸和自杠。选择率只看新版记录的手动响应，即使被他人优先截胡也按你的选择统计。</p>
        </section>
        <section>
          <h3>留牌习惯 <small>自主出牌 {{ stats.samples }} 次</small></h3>
          <template v-if="stats.samples">
            <p>有其他牌可打时，保留该类牌的次数 / 可选次数</p>
            <div v-for="(item,name) in styleData.keep" :key="name" class="bar keep">
              <span>{{ name }}</span>
              <i><u :style="{width:item.chances ? percent(item.hits,item.chances) : '0'}"></u></i>
              <span>{{ item.hits }} / {{ item.chances }}</span><strong>{{ percent(item.hits,item.chances) }}</strong>
            </div>
            <p>打出其他类别才算保留。对子指恰好两张相同牌，连张指同花色相邻牌，孤张指同花色中没有相同或相差一、两点的牌。王单独统计。</p>
          </template>
          <p v-else>暂无有效自主出牌，托管和强制摸打不计入分析。</p>
        </section>
        <p>「—」表示没有可比较的机会。响应样本仅保存在本机，可在「对局记录」中单独导出。</p>
      </template>
      <template v-else>
        <section>
          <h3>个人战绩 <small>共 {{ stats.count }} 局</small></h3>
          <div class="metrics">
            <div>胜率<b>{{ rate(stats.wins) }}</b>{{ stats.wins }} 局胡牌</div>
            <div>自摸率<b>{{ rate(stats.selfDraws) }}</b>{{ stats.selfDraws }} 局自摸</div>
            <div>放炮率<b>{{ rate(stats.liable) }}</b>{{ stats.liable }} 局放炮</div>
            <div>场均净分<b>{{ signed(Number((stats.total/stats.count).toFixed(2))) }}</b>分 / 局</div>
          </div>
        </section>
        <section>
          <h3>积分变化 <span>累计 {{ signed(stats.total) }} 分</span></h3>
          <div class="plot">
            <div class="axis"><span>{{ signed(chart.high) }}</span><span v-if="chart.low!==chart.high">{{ signed(chart.low) }}</span></div>
            <svg viewBox="0 0 600 140" preserveAspectRatio="none" role="img" :aria-label="'逐局累计净分 ' + stats.trend.join('，')"
              @pointerdown="inspect" @pointermove="inspect">
              <defs><linearGradient id="gain" x2="0" y2="1">
                <stop stop-color="#eccc84" stop-opacity=".25"/><stop offset="1" stop-color="#eccc84" stop-opacity="0"/>
              </linearGradient></defs>
              <path d="M0 12H600M0 70H600M0 128H600" stroke="#ffffff16"/>
              <path :d="'M0 '+chart.zero+'H600'" stroke="#9fbfb1" stroke-dasharray="5 5"/>
              <polygon :points="chart.points+' 600,140 0,140'" fill="url(#gain)"/>
              <polyline :points="chart.points" fill="none" stroke="#ffd687" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
              <g :transform="'translate('+chart.coords[step][0]+' 0)'">
                <path d="M0 12V128" stroke="#ffda8e" stroke-dasharray="3 4"/>
                <circle :cy="chart.coords[step][1]" r="5" fill="#ffe2a3"/>
              </g>
            </svg>
            <div class="labels"><span>起点 · 0 分</span><span>第 {{ stats.count }} 局</span></div>
          </div>
          <div class="inspect">
            <button aria-label="上一局" :disabled="step<=1" @click="step--">‹</button>
            第 {{ step }} 局 · {{ signed(stats.trend[step]-stats.trend[step-1]) }} 分 · 累计 {{ signed(stats.trend[step]) }}
            <button aria-label="下一局" :disabled="step>=stats.count" @click="step++">›</button>
          </div>
        </section>
        <section>
          <h3>训练样本 <span>{{ stats.samples }} 条</span></h3>
          <p>有效出牌来自 {{ stats.sampledRounds }} 局 · 单机 {{ stats.single }} 条 · 联机 {{ stats.multi }} 条</p>
          <p>另有 {{ styleData.responses }} 条手动响应样本，含 {{ styleData.passes }} 次过。</p>
          <p>仅统计本人有多种选择的自主出牌。可在「对局记录」导出，尚未用于自动训练。</p>
        </section>
      </template>
      <p>仅统计本机保存的最近 100 局，按模式筛选后取所选局数。<template v-if="!showStyle">战绩比率以所选已结算局数为分母，放炮含抢杠等单人赔付，一炮多响只计一局。</template></p>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog { margin:auto; box-sizing:border-box; width:min(700px,95vw); max-height:94dvh; overflow:auto; padding:clamp(12px,3vw,24px); border:1px solid #bb995e; border-radius:18px; background:#092c24; color:#f6edd7; font:15px/1.5 system-ui; text-align:left; color-scheme:dark; scrollbar-color:#568677 #092c24; scrollbar-width:thin; font-variant-numeric:tabular-nums; }
dialog::backdrop { background:#021510cf; }
header,h3,.filters,.labels { display:flex; justify-content:space-between; align-items:center; }
h2,h3,p { margin:0; }
h2,h3 span,b { color:#ffda8e; }
h2 { font-size:22px; }
h3 { font-size:16px; }
small,p,.axis,.labels,.metrics { font-size:13px; color:#bdd6cb; font-weight:400; }
button { background:#20483d; color:inherit; font:inherit; border:1px solid #ffffff24; border-radius:9px; padding:6px 11px; cursor:pointer; }
button:hover { border-color:#e7c889; }
button[aria-pressed=true] { background:#f3d299; color:#18352c; }
nav { display:flex; margin-top:10px; border-bottom:1px solid #ffffff20; }
nav button,nav button[aria-pressed=true] { border:0; border-radius:0; background:transparent; color:#bdd6cb; }
nav button[aria-pressed=true] { color:#ffda8e; box-shadow:inset 0 -2px #ffda8e; }
.bar { display:grid; grid-template-columns:5em 1fr 6em 4em; align-items:center; gap:5px; font-size:13px; margin:9px 0; }
.bar i,.bar u { display:block; height:7px; background:#ffffff14; border-radius:8px; }
.bar u { background:#edc581; }
.keep u { background:#83cdb0; }
.bar strong,.bar span:last-of-type { text-align:right; }
.bar strong { color:#ffda8e; }
.filters { flex-wrap:wrap; gap:8px; margin:14px 0; }
.filters div { display:flex; gap:5px; }
section { background:#143b31; padding:14px; border-radius:12px; margin:10px 0; }
.metrics { display:grid; grid-template-columns:repeat(4,1fr); text-align:center; margin-top:12px; }
.metrics div+div { border-left:1px solid #ffffff19; }
b { display:block; font-size:clamp(17px,3vw,24px); }
.plot { display:grid; grid-template-columns:auto 1fr; gap:2px 10px; margin:6px 6px 0 0; }
.axis { display:flex; flex-direction:column; justify-content:space-between; text-align:right; padding:2px 0; }
.axis span:only-child { margin:auto; }
svg { width:100%; height:140px; overflow:visible; cursor:crosshair; touch-action:pan-y; }
.inspect { display:flex; align-items:center; justify-content:space-between; gap:4px; margin-top:6px; font-size:13px; }
.inspect button { padding:0 12px; font-size:20px; }
button:disabled { opacity:.45; cursor:default; }
.labels { grid-column:2; }
p { margin-top:6px; }
.empty { text-align:center; padding-block:42px; }
@media(max-width:540px) {
  .filters div { width:100%; }
  .filters button { flex:1; padding-inline:2px; }
  section { padding:10px; }
  .metrics { font-size:11px; grid-template-columns:repeat(2,1fr); row-gap:12px; }
  .metrics div:nth-child(3) { border:0; }
}
</style>
