const $ = selector => document.querySelector(selector);
const faces = {
  wan: { name: '万', plural: '万子', description: '看牌面上的汉字数目。' },
  tong: { name: '筒', plural: '筒子', description: '圆点有几个，就是几筒。' },
  tiao: { name: '条', plural: '条子', description: '数牌面上的竹条。一条用鸟形表示。' },
};
const ranks = '一二三四五六七八九';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const tileName = (suit, rank) => ranks[rank - 1] + faces[suit].name;
const tileImage = (suit, rank) => `assets/tiles/${suit}-${rank}.png`;

function choose(group, handle) {
  const buttons = [...group.querySelectorAll('button[data-value]')];
  group.addEventListener('click', event => {
    const button = event.target.closest('button[data-value]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    for (const candidate of buttons) {
      candidate.setAttribute('aria-pressed', String(candidate === button));
    }
    handle(button.dataset.value);
  });
}

function animate(node, frames, options = {}) {
  if (motion.matches || !node.animate) return;
  node.getAnimations().forEach(animation => animation.cancel());
  node.animate(frames, { duration: 520, easing: 'cubic-bezier(.22, 1, .36, 1)', ...options });
}

const suitCards = document.querySelector('#suit-tiles');
const suitCaption = document.querySelector('#suit-caption');
choose(document.querySelector('#suit-picker'), suit => {
  const face = faces[suit];
  suitCards.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'));
  suitCards.setAttribute('aria-label', `${face.plural}牌面`);
  suitCaption.textContent = face.description;
  [...suitCards.children].forEach((card, index) => {
    const rank = index + 1;
    const img = card.querySelector('img');
    img.alt = tileName(suit, rank);
    img.src = tileImage(suit, rank);
    card.lastElementChild.textContent = tileName(suit, rank);
    animate(card, [{ opacity: .25, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 460, delay: index * 26, fill: 'backwards' });
  });
});

suitCards.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const suit = $('#suit-picker [aria-pressed=true]').dataset.value;
  const rank = [...suitCards.children].indexOf(button.parentNode) + 1;
  suitCards.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === button));
  suitCaption.textContent = `${tileName(suit, rank)} · ${faces[suit].plural} · ${rank} 点。${faces[suit].description}`;
});

const earth = { suit: 'wan', rank: 9 };
const wangResult = document.querySelector('#wang-result');
const rankRule = document.querySelector('#rank-rule');
const earthGraphic = {
  tile: document.querySelector('#earth-tile'),
  image: document.querySelector('#earth-image'),
  label: document.querySelector('#earth-name'),
};
const kingGraphic = {
  tile: document.querySelector('#king-tile'),
  image: document.querySelector('#king-image'),
  label: document.querySelector('#king-name'),
};

function updateTile(graphic, suit, rank, delay) {
  const name = tileName(suit, rank);
  graphic.image.src = tileImage(suit, rank);
  graphic.image.alt = name;
  graphic.label.textContent = name;
  animate(graphic.tile, [
    { transform: 'perspective(320px) rotateY(-78deg)', opacity: .34 },
    { transform: 'perspective(320px) rotateY(0deg)', opacity: 1 },
  ], { delay, fill: 'backwards' });
}

function showWang() {
  const { suit, rank } = earth;
  const next = (rank % 9) + 1;
  updateTile(earthGraphic, suit, rank, 0);
  updateTile(kingGraphic, suit, next, 270);
  animate($('.formula-connector'), [{opacity:0,transform:'scaleX(.5)'},{opacity:1,transform:'none'}], {duration:320});
  rankRule.textContent = rank === 9 ? '九回到一' : '同花色加一';
  wangResult.textContent = `翻到${tileName(suit, rank)}，本局四张${tileName(suit, next)}都是王。`;
}

choose(document.querySelector('#earth-suit'), suit => {
  earth.suit = suit;
  showWang();
});
choose(document.querySelector('#earth-rank'), rank => {
  earth.rank = Number(rank);
  showWang();
});

const tablist = document.querySelector('#round-tabs');
let stage = 0;
const tabs = [...tablist.querySelectorAll('[role="tab"]')];
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
function showStep(index, focus = false) {
  stage = index;
  $('#step').value = (stage + 1) + ' / 4';
  $('.round-image img').style.objectPosition = '50% ' + [62, 40, 76, 25][stage] + '%';
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[position].hidden = !selected;
  });
  animate(panels[index], [{ opacity: .25, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }]);
  if (focus) tabs[index].focus();
}
tabs.forEach((tab, index) => tab.addEventListener('click', () => showStep(index)));
tablist.addEventListener('keydown', event => {
  const active = tabs.indexOf(event.target);
  if (active < 0) return;
  const indices = {
    ArrowRight: (active + 1) % tabs.length,
    ArrowLeft: (active - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  if (!Object.hasOwn(indices, event.key)) return;
  event.preventDefault();
  showStep(indices[event.key], true);
});

const birdHits = {
  1: ['lower', 'opposite', 'upper'], 2: ['lower'], 3: ['opposite'], 4: ['upper'],
  5: ['lower', 'opposite', 'upper'], 6: ['lower'], 7: ['opposite'], 8: ['upper'],
  9: ['lower', 'opposite', 'upper'],
};
const scoreRows = [...document.querySelectorAll('#score-bars [data-seat]')];
const birdResult = document.querySelector('#bird-result');
const winnerScore = document.querySelector('#winner-score');
$('#prev').onclick = () => showStep((stage + 3) % 4);
$('#next').onclick = () => showStep((stage + 1) % 4);
choose($('#bird-rank'), showBird);
function showBird(rank) {
  $('#bird img').src = tileImage('tong', rank);
  $('#bird img').alt = tileName('tong', rank);
  animate($('#bird'), [{transform:'perspective(250px) rotateY(90deg)'},{transform:'none'}]);
  const hits = birdHits[rank];
  document.querySelectorAll('[data-place]').forEach(el => el.classList.toggle('hit', hits.includes(el.dataset.place)));
  let total = 0;
  for (const row of scoreRows) {
    const hit = hits.includes(row.dataset.seat);
    const score = hit ? 32 : 16;
    row.classList.toggle('hit', hit);
    row.querySelector('.score-value').textContent = score;
    total += score;
  }
  const who = hits.length === 3 ? '三家全中' :
    scoreRows.find(row => row.dataset.seat === hits[0]).querySelector('dt').textContent + '中鸟';
  birdResult.textContent = `翻到 ${rank}，${who}。`;
  winnerScore.textContent = total;
  animate(winnerScore, [{opacity:.5,transform:'translateY(6px)'},{opacity:1,transform:'none'}], {duration:360});
}

function press(group, value) {
  $(group).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.value === String(value)));
}
const pick = n => Math.floor(Math.random() * n);
function shuffle() {
  earth.suit = Object.keys(faces)[pick(3)];
  earth.rank = 1 + pick(9);
  press('#earth-suit', earth.suit);
  press('#earth-rank', earth.rank);
  showWang();
}
$('#draw').onclick = () => {
  const rank = 1 + pick(9);
  press('#bird-rank', rank);
  showBird(rank);
};
$('#shuffle').onclick = shuffle;
let pendingFlip;
$('.button-primary').onclick = event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  pendingFlip?.disconnect();
  if (!window.IntersectionObserver || motion.matches) return shuffle();
  pendingFlip = new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    shuffle();
  }, {threshold: .6});
  pendingFlip.observe($('.matchup'));
};
$('#wang').addEventListener('click', () => pendingFlip?.disconnect(), true);

const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('#mobile-menu');
toggle.addEventListener('click', () => {
  menu.showModal();
  toggle.setAttribute('aria-expanded', 'true');
});
menu.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => menu.close()));
menu.addEventListener('click', event => {
  if (event.target !== menu) return;
  const bounds = menu.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right) menu.close();
});
matchMedia('(max-width: 58rem)').addEventListener('change', event => {
  if (!event.matches && menu.open) menu.close();
});

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: .065, rootMargin: '0px 0px 10% 0px' });
  document.querySelectorAll('.reveal').forEach(node => observer.observe(node));
  document.documentElement.classList.add('enhanced');
}

const navLinks = [...document.querySelectorAll('nav a[href^="#"]')];
const sectionIds = [...new Set(navLinks.map(link => link.hash))];
const sections = sectionIds.map(hash => document.querySelector(hash));
const progress = document.querySelector('#reading-progress');
let updatePending = false;
let currentSection;

function updateNavigation() {
  const doc = document.documentElement;
  const maxScroll = doc.scrollHeight - innerHeight;
  const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
  progress.style.transform = `scaleX(${ratio})`;
  const marker = Math.min(250, innerHeight * .35);
  const active = sections.findLast(section => section.getBoundingClientRect().top <= marker)?.id;
  if (active !== currentSection) {
    currentSection = active;
    for (const link of navLinks) {
      if (link.hash === '#' + active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  updatePending = false;
}

function scheduleNavigation() {
  if (updatePending) return;
  updatePending = true;
  requestAnimationFrame(updateNavigation);
}

addEventListener('scroll', scheduleNavigation, { passive: true });
addEventListener('resize', scheduleNavigation);
addEventListener('load', scheduleNavigation);
document.querySelector('.term-list').addEventListener('toggle', scheduleNavigation, true);
scheduleNavigation();

$('#lookup').oninput = event => {
  let count = 0;
  document.querySelectorAll('details').forEach(el => {
    el.hidden = !el.textContent.includes(event.target.value.trim());
    if (!el.hidden) count++;
  });
  $('#empty').textContent = count ? '' : '没有匹配的术语';
  scheduleNavigation();
};

const reader = $('#reader');
const rulesBody = $('#rules-body');
const ruleSections = new Map();

function renderRules(markdown) {
  // 只读取本站规则。禁用原始 HTML 和图片，仅保留文档内的目录链接。
  const parser = new marked.Marked({ renderer: {
    html: () => '',
    image: () => '',
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      return /^#[\w\u4e00-\u9fff-]+$/.test(href) ? '<a href="' + href + '">' + label + '</a>' : label;
    },
  } });
  rulesBody.innerHTML = parser.parse(markdown);
  ruleSections.clear();
  for (const heading of rulesBody.querySelectorAll('h1,h2')) {
    const title = heading.textContent.trim();
    const key = title.split(/\s/)[0].replace(/\.$/, '');
    heading.tabIndex = -1;
    ruleSections.set(key, heading);
  }
  ruleSections.get('目录').nextElementSibling.classList.add('rule-index');
  for (const table of rulesBody.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'rule-table';
    table.before(wrap);
    wrap.append(table);
  }
}

function jumpToRule(key) {
  const heading = ruleSections.get(key);
  if (!heading) return;
  heading.focus({preventScroll:true});
  rulesBody.scrollTop += heading.getBoundingClientRect().top - rulesBody.getBoundingClientRect().top - 20;
}

reader.addEventListener('click', event => {
  const target = event.target.closest('[data-jump], .rule-index a');
  if (!target) return;
  event.preventDefault();
  jumpToRule(target.dataset.jump || target.hash.slice(1).split('-')[0]);
});

let rulesRequest;
document.addEventListener('click', async event => {
  const link = event.target.closest('.read-rules');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || location.protocol === 'file:') return;
  event.preventDefault();
  reader.showModal();
  rulesBody.scrollTop = 0;
  try {
    if (!rulesRequest) {
      rulesBody.textContent = '正在读取规则…';
      rulesRequest = fetch(reader.querySelector('[download]').href).then(response => {
        if (!response.ok) throw Error();
        return response.text();
      }).then(renderRules);
    }
    await rulesRequest;
    if (reader.open && link.dataset.section) jumpToRule(link.dataset.section);
  } catch {
    rulesRequest = null;
    rulesBody.textContent = '暂时无法读取，请下载原文。';
  }
});

const hero = $('.hero');
const pointer = matchMedia('(hover:hover) and (pointer:fine) and (min-width: 58rem)');
let visible = true;
let frame = 0;
function syncMotion() {
  const paused = !visible || document.hidden || motion.matches;
  hero.classList.toggle('resting', paused);
  if (paused || !pointer.matches) {
    cancelAnimationFrame(frame);
    frame = 0;
    hero.style.removeProperty('--x');
    hero.style.removeProperty('--y');
  }
}
if (window.IntersectionObserver) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(hero);
}
hero.addEventListener('pointermove', event => {
  if (frame || !pointer.matches || hero.classList.contains('resting')) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    hero.style.setProperty('--x', (event.clientX / innerWidth - .5) * 9 + 'px');
    hero.style.setProperty('--y', (event.clientY / innerHeight - .5) * 7 + 'px');
  });
});
document.addEventListener('visibilitychange', syncMotion);
[motion,pointer].forEach(m => m.addEventListener('change', syncMotion));
syncMotion();
if (window.ResizeObserver) new ResizeObserver(scheduleNavigation).observe(document.body);
function fallback(image) {
  if (image.classList.contains('hero-image') && !image.dataset.retry) {
    image.dataset.retry = '1';
    image.removeAttribute('srcset');
    image.src = 'assets/mahjong-table.webp';
    hero.classList.add('backup');
  } else if (image.closest('.tile')) {
    if (image.hidden) { image.nextSibling.textContent = image.alt; return; }
    image.hidden = true;
    const text = document.createElement('span');
    text.textContent = image.alt;
    image.after(text);
    image.onload = () => {
      image.hidden = false;
      text.remove();
      image.onload = null;
    };
  }
}
document.addEventListener('error', e => {
  if (e.target instanceof HTMLImageElement) fallback(e.target);
}, true);
for (const img of [...document.images]) if (img.complete && !img.naturalWidth) fallback(img);
