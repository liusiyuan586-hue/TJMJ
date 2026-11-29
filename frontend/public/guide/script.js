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
  if (motion.matches) return;
  node.getAnimations().forEach(animation => animation.cancel());
  node.animate(frames, { duration: 520, easing: 'cubic-bezier(.22, 1, .36, 1)', ...options });
}

const suitCards = document.querySelector('#suit-tiles');
const suitCaption = document.querySelector('#suit-caption');
choose(document.querySelector('#suit-picker'), suit => {
  const face = faces[suit];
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
  updateTile(kingGraphic, suit, next, 95);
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
const tabs = [...tablist.querySelectorAll('[role="tab"]')];
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
function showStep(index, focus = false) {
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
choose(document.querySelector('#bird-rank'), rank => {
  const hits = birdHits[rank];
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
  animate(winnerScore, [{ opacity: .5 }, { opacity: 1 }], { duration: 360 });
});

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
matchMedia('(max-width: 43rem)').addEventListener('change', event => {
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
  document.querySelectorAll('.reveal, .reveal-phrase').forEach(node => observer.observe(node));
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
