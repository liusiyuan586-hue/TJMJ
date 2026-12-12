// The template uses only bundled data. Search text never enters HTML.
(() => {
  const root = $('#atlas');
  const byId = id => guidePatterns.find(item => item.id === id);
  const suits = ['', 'wan', 'tiao', 'tong'];
  const suit = t => suits[Math.floor(t / 10)];
  const name = t => tileName(suit(t), t % 10);
  const categories = ['全部', ...new Set(guidePatterns.map(p => p.category))];
  root.innerHTML = `
    <div class="filters"><div role="group" aria-label="牌型分类">${categories.map((cat,i) =>
      `<button data-cat="${cat}" aria-pressed="${!i}">${cat}</button>`).join('')}</div>
      <input type="search" placeholder="搜索牌型或条件" aria-label="搜索牌型或条件" id="query"></div>
    <div class="catalog">
      <div id="directory" role="group" aria-label="选择牌型"></div>
      <article id="entry">
        <div id="explain"></div>
        <button id="split" class="action" aria-pressed="false">查看组合结构</button>
        <div id="hand"></div>
        <div id="relation"></div>
        <div id="notes"></div>
      </article>
      <p hidden role="status" id="no-result">没有找到牌型，请更换关键词或分类。</p>
    </div>`;
  let category = '全部', current = guidePatterns[0], split = false, part = null;
  const directory = $('#directory');
  const query = $('#query');
  const entry = $('#entry');
  function label(group) {
    if (current.id === 'earth') return group[0] === 11 ? '真实地牌' : '其余牌';
    if (current.id === 'black') return faces[suit(group[0])].plural;
    if (current.id === 'jiang') return group[0] % 10 + ' 点';
    if (group.length === 4) return '明杠';
    if (group.length === 2) return current.groups.length === 7 ? '对子' : '将对';
    return group[0] === group[1] ? '刻子' : '顺子';
  }
  function renderHand() {
    const hand = $('#hand');
    hand.classList.toggle('split', split);
    $('#split').textContent = split ? '还原手牌' : '查看组合结构';
    $('#split').setAttribute('aria-pressed', split);
    hand.innerHTML = current.groups.map((group,i) => {
      let tag = label(group);
      let key = true;
      if (part === 'pure') tag = faces[suit(group[0])].plural;
      if (part === 'jiang') tag = group[0] % 10 + ' 点';
      if (part === 'peng') key = tag === '刻子';
      if (part === 'lux') key = group[0] === current.groups[0][0];
      return `<div class="meld ${key ? '' : 'dim'}" style="--order:${i}">
        ${group.map(t => `<span class="tile"><img alt="${name(t)}" src="${tileImage(suit(t),t%10)}" loading="lazy"></span>`).join('')}
        <small>${tag}</small></div>`;
    }).join('');
    const active = part ? byId(part) : current;
    $('#condition').textContent = part ? active.rule + active.note : active.rule;
    $('#condition').classList.toggle('key',split);
    document.querySelectorAll('[data-part]').forEach(b => b.setAttribute('aria-pressed', b.dataset.part === part));
  }
  function render() {
    const p = current, c = p.context;
    const parts = p.parts?.map(byId) || [];
    const linked = guidePatterns.filter(x => x.parts?.includes(p.id));
    const sum = (c.also || []).map(byId);
    const fan = (p.fan || 0) + sum.reduce((v,x) => v+x.fan,0);
    const king = Math.floor(c.di/10)*10 + (c.di%10)%9 + 1;
    const score = p.fan ? p.fan + ' 番' : c.factor === 1 ? '无额外倍率' : '× ' + c.factor;
    $('#explain').innerHTML = `<p class="meta">${p.category}　/　${p.groups.flat().length} 张 · ${c.gang ? '含一组明杠' : '无副露'}</p>
      <h3 aria-live="polite">${p.name}<span>${score}</span></h3><p id="condition"></p>`;
    $('#relation').innerHTML = parts.length ? parts.map(x =>
      `<button data-part="${x.id}" aria-pressed="false">${x.name} ${x.fan} 番</button>`).join(' ＋ ') + ' ＝ ' + fan + ' 番' : '';
    $('#notes').innerHTML = `<p><b>读牌</b>${p.note}</p>
      <p><b>牌例</b>地为${name(c.di)}，王为${name(king)}。${p.groups.flat().includes(king) ? '王按原牌使用。' : '手中无王。'}${c.win ? '胡张为'+name(c.win)+'。' : ''}</p>
      <p><b>计分</b>${sum.map(x => x.name+' '+x.fan+' 番').join(' ＋ ')}${sum.length && p.fan ? ' ＋ '+p.name+' '+p.fan+' 番。' : sum.length ? '。' : ''}本例基础番合计 ${fan} 番，硬庄 × 2${c.gang ? '，杠上花再 × 2' : ''}，扎鸟前每份 ${fan*2*(c.gang?2:1)} 分。</p>
      ${linked.length ? '<p><b>组合</b>'+linked.map(x => x.name).join('、')+'</p>' : ''}
      <a href="rules-v1.md" class="read-rules">规则 v1.0　§ ${p.section}、16　↗</a>`;
    renderHand();
    animate($('#explain'),[{opacity:.2},{opacity:1}],{duration:220});
    animate($('#notes'),[{opacity:0},{opacity:1}],{duration:280,delay:110,fill:'backwards'});
  }
  let fade;
  function select(item, immediate = false) {
    current = item;
    part = null;
    split = false;
    directory.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === item.id));
    fade?.cancel();
    if (immediate || motion.matches || !entry.animate) return render();
    fade = entry.animate([{opacity:1},{opacity:.25}],{duration:150});
    fade.onfinish = render;
  }
  function filter() {
    const q = query.value.trim().replaceAll('七对','七小对');
    const matches = guidePatterns.filter(p => (category === '全部' || p.category === category)
      && (p.name+p.rule+p.note).includes(q));
    entry.hidden = !matches.length;
    $('#no-result').hidden = !!matches.length;
    directory.innerHTML = matches.map(p => `<button data-id="${p.id}">${p.name}</button>`).join('');
    directory.scrollTop = directory.scrollLeft = 0;
    if (matches.length) select(matches[0],true);
    else fade?.cancel();
  }
  query.oninput = filter;
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const {cat,id,part:key} = button.dataset;
    if (cat) {
      category = cat;
      root.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b === button));
      filter();
    } else if (id) {
      select(byId(id));
    } else if (button.id === 'split' || key) {
      if (fade?.playState === 'running') { fade.cancel(); render(); }
      split = key ? true : !split;
      part = key && part !== key ? key : null;
      renderHand();
    }
  });
  filter();
})();
