export const actions = { chi: '吃', peng: '碰', gang: '杠', hu: '胡' };

// Capture the player's intent before the prompt is cleared. Another seat can
// still win priority. No network message or shared replay contains this data.
export function responseSample(state, prompt, seat, action, combo) {
  if (!prompt.isWaiting || prompt.targetTile == null || prompt.sourceIndex === seat) return;
  const choices = Object.keys(actions).filter(key =>
    prompt['can' + key[0].toUpperCase() + key.slice(1)]);
  if (!choices.length || (action !== 'pass' && !choices.includes(action))) return;
  return {
    version: 1, kind: 'response', seat, dealer: state.dealerIndex,
    wang: state.wangTile, di: state.diTile, remaining: state.deckRemaining,
    from: prompt.sourceIndex, target: prompt.targetTile, robGang: !!prompt.robGang,
    ting: [...(state.npcFirstTurnTing || [])], hand: [...state.handTiles],
    discards: state.discards.map(({ value, from }) => ({ value, from })),
    exposed: state.exposed.map((groups,i) => groups.map(({ type, tiles }) =>
      type === 'angang' && i !== seat ? { type } : { type, tiles: [...(tiles || [])] })),
    choices: [...choices, 'pass'],
    combinations: prompt.chiCombinations.map(pair => [...pair]),
    action, combo: combo ? [...combo] : undefined,
  };
}

export function responseLines({ replay, seat, responses = [] }) {
  return responses.filter(r => r.seat === seat).map((r, index) => ({
    ...r, round: replay.id, mode: replay.mode, index, reward: replay.changes[seat],
  }));
}

export const habits = ['王牌', '对子', '连张', '一九牌', '孤张'];
const counts = keys => Object.fromEntries(keys.map(key => [key, { hits: 0, chances: 0 }]));

export function emptyStyle() {
  return { types: new Map(), actual: { chi: 0, peng: 0, gang: 0, hu: 0 },
    responses: 0, passes: 0, decisions: counts(Object.keys(actions)), keep: counts(habits) };
}

function addRetention(keep, { hand, choices, tile, wang }) {
  // Count one decision per category only when an alternative exists.
  const natural = hand.filter(t => t !== wang);
  const features = choices.map(t => {
    const same = natural.filter(v => v === t).length;
    const near = natural.some(v => Math.floor(v/10) === Math.floor(t/10) && Math.abs(v-t) === 1);
    const isolated = same === 1 && !near && !natural.some(v =>
      Math.floor(v/10) === Math.floor(t/10) && Math.abs(v-t) === 2);
    return [t === wang, same === 2, t !== wang && near,
      t !== wang && [1,9].includes(t%10), isolated];
  });
  habits.forEach((key,i) => {
    if (!features.some(f => f[i]) || features.every(f => f[i])) return;
    keep[key].chances++;
    if (!features[choices.indexOf(tile)][i]) keep[key].hits++;
  });
}

export function roundStyle(replay, seat, win, discards, responses = []) {
  const style = emptyStyle();
  if (win) {
    style.actual.hu = 1;
    const settlement = replay.winners[0] === seat ? replay.settlement
      : replay.settlement?.additionalWinners?.find(w => w.winnerIndex === seat);
    const names = settlement?.types?.length ? settlement.types : (settlement?.huType || '未分类').split('·');
    for (const name of names) style.types.set(name, 1);
  }
  for (const f of replay.frames) {
    if (f.actor !== seat) continue;
    if (['minggang','angang','bugang'].includes(f.action)) style.actual.gang++;
    if (f.action === 'chi' || f.action === 'peng') style.actual[f.action]++;
  }
  for (const response of responses) {
    if (response.seat !== seat) continue;
    style.responses++;
    if (response.action === 'pass') style.passes++;
    for (const key of Object.keys(actions)) {
      if (!response.choices.includes(key)) continue;
      style.decisions[key].chances++;
      if (response.action === key) style.decisions[key].hits++;
    }
  }
  for (const discard of discards) addRetention(style.keep, discard);
  return style;
}

export function mergeStyle(total, style) {
  for (const [type,n] of style.types) total.types.set(type, (total.types.get(type) || 0) + n);
  for (const key of Object.keys(actions)) total.actual[key] += style.actual[key];
  total.responses += style.responses;
  total.passes += style.passes;
  for (const group of ['decisions','keep']) {
    for (const [key, value] of Object.entries(style[group])) {
      total[group][key].hits += value.hits;
      total[group][key].chances += value.chances;
    }
  }
}
