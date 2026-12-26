<script setup>
import { computed } from 'vue';
const props = defineProps({ data:Object });
const groups = [
  ['应对与座位',['主动吃碰杠','有胡未胡','庄家吃碰杠','闲家吃碰杠']],
  ['报听与出牌',['对手未报听打熟张','对手报听后打熟张','清一色方向舍杂色']],
  ['王与拆牌',['打出王牌','拆对子','拆搭子','拆顺子']],
  ['阶段变化',['前期打孤张','中期打孤张','后期打孤张']],
];
const pct = r => r?.chances ? Number((100*r.hits/r.chances).toFixed(1))+'%' : '—';
const summary = computed(() => {
  const r = props.data.rates;
  const notes = [];
  const claim = r['主动吃碰杠'];
  if (claim?.chances >= 10) notes.push('无胡牌选项时，你在 '+claim.chances+' 次机会中选择吃碰杠 '+claim.hits+' 次。');
  for (const [a,b,label] of [['庄家吃碰杠','闲家吃碰杠','坐庄时的吃碰杠率比闲家时'],
      ['后期打孤张','前期打孤张','后期打孤张的比例比前期'],
      ['对手报听后打熟张','对手未报听打熟张','对手报听后打熟张的比例比平时']]) {
    if (r[a]?.chances >= 10 && r[b]?.chances >= 10) {
      const delta = Math.round(100*(r[a].hits/r[a].chances-r[b].hits/r[b].chances));
      notes.push(label+(delta ? (delta>0?'高':'低')+Math.abs(delta)+' 个百分点。' : '相近。'));
    }
  }
  const flush = r['清一色方向舍杂色'];
  if (flush?.chances >= 10) notes.push('同一花色达到九张时，你有 '+pct(flush)+' 的可比出牌选择了舍杂色。');
  return notes.join('') || '继续积累对局。每组至少有 10 次可比机会后显示对比摘要。';
});
</script>

<template>
  <section class="portrait">
    <h3>打法画像</h3>
    <p class="summary">{{ summary }}</p>
    <div class="grid">
      <div v-for="[title,keys] in groups" :key="title">
        <h4>{{ title }}</h4>
        <div v-for="key in keys" :key="key" class="metric">
          <span>{{ key }}</span>
          <small>{{ data.rates[key]?.hits ?? 0 }} / {{ data.rates[key]?.chances ?? 0 }}</small>
          <b>{{ pct(data.rates[key]) }}</b>
        </div>
      </div>
    </div>
    <details>
      <summary>如何理解这些数字？</summary>
      <p>每行显示选择次数 / 可比机会。「—」表示暂无机会。吃碰杠排除同时能胡的提示，有胡未胡只统计手动响应，无法据此判断是否刻意追求大牌。</p>
      <p>熟张指当前弃牌池出现过的牌。对手报听只认公开报听，熟张也可能放炮。手中同时有熟张和生张才计入。</p>
      <p>清一色方向指手牌与副露中同一花色至少九张，副露没有杂色，手中有主色和杂色可选。排除王及打王操作，只观察舍牌方向。</p>
      <p>拆对子指打出恰好两张中的一张。拆顺子指打出完整顺子中没有重复的牌，拆搭子指打出能与同花色相邻或隔一张的牌搭配、未成顺的单张。王单列。只统计有其他类别可选的出牌。</p>
      <p>按余牌划分，前期至少 37 张，中期 19 至 36 张，后期至多 18 张。孤张排除王、重复牌和同花色相距一至两点的牌。</p>
    </details>
  </section>
</template>

<style scoped>
.portrait { padding:14px; background:#143b31; border-radius:12px; margin:10px 0; font-size:13px; color:#d7e7db; }
h3,h4,p { margin:0; }
h3 { color:#fff0cd; font-size:16px; }
h4,b { color:#ffda8e; }
.summary { margin-top:8px; border-left:2px solid #e7c889; padding-left:10px; }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,252px),1fr)); gap:16px; margin:14px 0; }
.metric { display:grid; grid-template-columns:1fr auto 4em; align-items:center; margin-top:6px; }
small,b { font-variant-numeric:tabular-nums; text-align:right; }
small { color:#aacebd; font-size:12px; }
summary { cursor:pointer; color:#9cd8be; }
details p { margin-top:6px; }
</style>
