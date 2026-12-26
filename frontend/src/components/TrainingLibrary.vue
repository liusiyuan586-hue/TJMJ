<script setup>
import { ref, shallowRef, watch, onUnmounted } from 'vue';
import { exportLibrary, addRounds, parseBackup } from '../training.js';
import { profileId, syncTraining, trainingError } from '../history.js';
import Portrait from './Portrait.vue';

const props = defineProps({ local:Array, mode:String, status:String });
const profile = shallowRef(null);
const waits = ref(null);
const progress = ref(0);
const error = ref('');
const message = ref('');
const busy = ref(false);
const file = ref();
const date = n => new Date(n).toLocaleDateString();
let worker, revision = 0;
function stop() {
  revision++;
  worker?.terminate();
}
async function load() {
  stop();
  const ticket = revision;
  profile.value = waits.value = null;
  progress.value = 0;
  error.value = '';
  try {
    if (!props.status) await syncTraining(props.local);
    if (ticket !== revision) return;
    if (trainingError) error.value = trainingError;
    worker = new Worker(new URL('../portrait.worker.js', import.meta.url), { type:'module' });
    const failed = () => { error.value = '读取或分析样本失败，请检查浏览器存储权限和剩余空间。'; };
    worker.onerror = failed;
    worker.onmessage = ({data}) => {
      if (ticket !== revision) return;
      if (data.error) failed();
      if (data.profile) profile.value = data.profile;
      if (data.progress != null) progress.value = data.progress;
      if (data.waits) waits.value = data.waits;
    };
    worker.postMessage(props.mode);
  } catch { error.value = '样本库暂不可用，请重试。'; }
}
watch(() => [props.mode, props.status, props.local], () => { message.value = ''; load(); }, {immediate:true});
onUnmounted(stop);

async function download(kind) {
  busy.value = true;
  try {
    const n = await exportLibrary(kind, props.mode, kind === 'backup' ? null : profileId());
    message.value = kind === 'backup' ? '已生成全库备份，共 '+n+' 局。' : '已生成 '+n+' 条训练样本。';
  } catch { message.value = '导出失败，请检查存储权限。'; }
  finally { busy.value = false; }
}
async function restore() {
  const source = file.value.files[0];
  file.value.value = '';
  if (!source) return;
  busy.value = true;
  try {
    const rows = parseBackup(await source.text());
    if (!confirm('将 '+rows.length+' 局备份合并到本机个人样本库？已有同局数据会保留。请只导入你自己的备份。')) return;
    const added = await addRounds(rows);
    message.value = '新增 '+added+' 局，跳过已有 '+(rows.length-added)+' 局。';
    await load();
  } catch { message.value = '恢复失败。请使用完整的全库备份，并检查本机剩余空间。'; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="library">
    <p v-if="status">{{ status }}，仅展示已入库的样本。</p>
    <p v-if="error" role="alert">{{ error }} <button @click="load">重试</button></p>
    <p v-if="!profile && !error">正在整理本机样本…</p>
    <section v-if="profile">
      <h3>个人训练样本库 <small>长期累计</small></h3>
      <div class="numbers">
        <div><b>{{ profile.rounds }}</b>有效局数</div>
        <div><b>{{ profile.discards }}</b>自主出牌</div>
        <div><b>{{ profile.responses }}</b>手动响应</div>
      </div>
      <p v-if="profile.rounds">{{ date(profile.first) }} 至 {{ date(profile.last) }} · 按当前模式统计</p>
      <p v-else>当前模式暂无样本。完成包含自主出牌或手动响应的对局后，结算时自动入库。</p>
      <div class="buttons">
        <button :disabled="busy || !profile.discards" @click="download('discards')">导出出牌样本</button>
        <button :disabled="busy || !profile.responses" @click="download('responses')">导出响应样本</button>
      </div>
    </section>
    <section>
      <h3>备份与恢复</h3>
      <p>独立保存在本浏览器，不随最近 100 局淘汰。清除网站数据、浏览器回收空间或换设备会影响访问，请定期备份。备份覆盖全部模式，仅含个人决策样本，不含完整牌谱。</p>
      <div class="buttons">
        <button :disabled="busy || !profile" @click="download('backup')">备份全部模式</button>
        <button :disabled="busy" @click="file.click()">恢复备份</button>
      </div>
      <input ref="file" hidden type="file" accept=".jsonl" @change="restore">
      <p role="status">{{ message }}</p>
    </section>
    <template v-if="profile?.rounds">
      <Portrait :data="profile" />
      <section v-if="profile.discards">
        <h3>听牌质量 <small>自主出牌后</small></h3>
        <template v-if="waits">
          <p>形成或保持听牌 {{ waits.ready }} / {{ waits.total }} 次。其中至少有两种可胡牌的 {{ waits.wide }} 次。</p>
          <p>按自摸规则计算，排除可见四张已齐的牌。听口种类不代表牌墙实际余量。</p>
        </template>
        <p v-else-if="!error">后台计算中 {{ progress }}%</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.library { font-size:14px; }
section { margin:10px 0; background:#143b31; padding:14px; border-radius:12px; }
h3 { display:flex; justify-content:space-between; font-size:16px; margin:0; }
p,small,.numbers { color:#bdd6cb; font-size:13px; font-weight:normal; }
p { margin:7px 0 0; }
.numbers,.buttons { display:flex; gap:8px; margin-top:12px; text-align:center; }
.numbers div,button { flex:1; }
b { display:block; color:#ffda8e; font-size:22px; }
button { color:#ffe3a8; background:#20483d; font:inherit; padding:8px 4px; border:1px solid #ffffff26; border-radius:8px; cursor:pointer; }
button:hover { border-color:#bb995e; }
button:disabled { opacity:.5; cursor:default; }
[role=status] { color:#ffda8e; }
</style>
