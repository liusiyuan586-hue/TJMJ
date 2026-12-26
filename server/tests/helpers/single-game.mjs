import { beginReplay, frame, finishReplay } from '../../replay.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { HuCalculator } from '../../game/HuCalculator.js';
import { RuleChecker } from '../../game/RuleChecker.js';
import { calculateWang } from '../../game/constants.js';
import { NpcStrategy } from '../../../frontend/src/ai/NpcStrategy.js';
import { canDiscardLockedTile } from '../../../frontend/src/core/lockedDiscard.js';
import { responseSample } from '../../../frontend/src/playStyle.js';

// Run the actual single-player controller; browser effects and timers are stubbed.
const appSource = readFileSync(new URL('../../../frontend/src/App.vue', import.meta.url), 'utf8')
  .split('<script setup>')[1].split('</script>')[0]
  .replace(/^import .*;\r?$/gm, '')
  .replaceAll('import.meta.env.BASE_URL', "'/'");
const waitingHand = [11, 11, 11, 12, 13, 14, 15, 16, 17, 18, 18, 18, 22];
const looseHand = [11, 12, 14, 16, 18, 21, 23, 25, 27, 29, 31, 33, 35];

export function makeGame({ hand = waitingHand, dealer = 0, diTile = 38, strategy = NpcStrategy } = {}) {
  const timers = [];
  const saved = [];
  const hands = Array.from({ length: 4 }, (_, p) => [...(p === 1 ? hand : looseHand)]);
  hands[dealer].push(19);
  const deck = [];
  for (let round = 0; round < 3; round++) {
    for (let offset = 0; offset < 4; offset++) {
      deck.push(...hands[(dealer + offset) % 4].slice(round * 4, round * 4 + 4));
    }
  }
  for (let offset = 0; offset < 4; offset++) deck.push(hands[(dealer + offset) % 4][12]);
  deck.push(hands[dealer][13]);
  while (deck.length < 108) deck.push(diTile);
  const noop = () => {};
  const context = createContext({
    beginReplay, frame, finishReplay, responseSample,
    saveReplay: (record, seat, responses) => saved.push({ record, seat, responses }),
    reactive: value => value, ref: value => ({ value }), watch: noop, onMounted: noop,
    window: { addEventListener: noop }, navigator: { maxTouchPoints: 0 },
    localStorage: { getItem: () => null }, console: { log: noop }, alert: noop,
    setTimeout: callback => { timers.push(callback); return timers.length; },
    clearTimeout: noop, setInterval: noop, clearInterval: noop,
    speak: noop, speakTile: noop, playDong: noop, playWin: noop,
    HuCalculator, RuleChecker, NpcStrategy: strategy, calculateWang, canDiscardLockedTile,
    initTiles: () => [...deck],
    determineDealPosition: () => ({ drawCursorStart: 0, diIndex: 107 }),
  });
  runInContext(appSource, context, { filename: 'App.vue' });
  const run = code => runInContext(code, context);
  run(`gameState.dealerIndex = ${dealer}; startRound();`);
  timers.length = 0;
  return {
    run, saved,
    state: run('gameState'),
    draw(tile, player = 1) {
      run(`gameState.currentPlayerIndex = ${player};
        gameState.wallTiles[gameState.drawCursor] = ${tile}; drawTile(${player});`);
    },
    tick() { assert.ok(timers.length, 'expected a scheduled NPC action'); timers.shift()(); },
    clearTimers() { timers.length = 0; },
  };
}
