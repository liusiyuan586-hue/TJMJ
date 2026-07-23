#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { NpcStrategy } from '../../frontend/src/ai/NpcStrategy.js';
import { HuCalculator } from '../game/HuCalculator.js';
import { RuleChecker } from '../game/RuleChecker.js';
import { calculateWang } from '../game/constants.js';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(TOOL_DIR, '..');
const REPO_DIR = path.resolve(SERVER_DIR, '..');

const parseArgs = argv => {
  const options = {
    games: 100,
    seed: 20260723,
    maxTurns: 500,
    output: path.join(REPO_DIR, 'tmp', 'npc-simulations'),
    verbose: false,
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--games') options.games = Number(argv[++index]);
    else if (arg === '--seed') options.seed = Number(argv[++index]);
    else if (arg === '--max-turns') options.maxTurns = Number(argv[++index]);
    else if (arg === '--output') options.output = path.resolve(argv[++index]);
    else if (arg === '--verbose') options.verbose = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`未知参数: ${arg}`);
  }
  if (!Number.isInteger(options.games) || options.games < 1) throw new Error('--games 必须是正整数');
  if (!Number.isInteger(options.seed)) throw new Error('--seed 必须是整数');
  if (!Number.isInteger(options.maxTurns) || options.maxTurns < 1) throw new Error('--max-turns 必须是正整数');
  return options;
};

const usage = () => {
  console.log(`四 NPC 桃江麻将测试工具

用法:
  node server/tools/npc-simulator.mjs [选项]

选项:
  --games N       对局数，默认 100
  --seed N        随机种子，默认 20260723
  --max-turns N   单局最大动作数，默认 500
  --output PATH   日志目录，默认 tmp/npc-simulations
  --verbose       同时在控制台输出每个动作
  --help          显示帮助

输出:
  events.jsonl    每次摸牌、出牌、吃碰杠胡和流局事件
  summary.json    胜率、平均回合、出牌与操作统计
`);
};

const mulberry32 = seed => {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const createDeck = random => {
  const deck = [];
  for (const base of [10, 20, 30]) {
    for (let rank = 1; rank <= 9; rank++) {
      for (let copy = 0; copy < 4; copy++) deck.push(base + rank);
    }
  }
  for (let index = deck.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }
  return deck;
};

const removeCopies = (hand, tile, count) => {
  for (let index = 0; index < count; index++) {
    const tileIndex = hand.indexOf(tile);
    if (tileIndex < 0) throw new Error(`手牌缺少 ${tile}，无法移除 ${count} 张`);
    hand.splice(tileIndex, 1);
  }
};

const chooseDiscard = (state, player) => {
  const strategy = new NpcStrategy(
    state.hands[player],
    state.wangTile,
    state.exposed[player],
    state.discards.map(item => item.tile),
    state.deck.length,
  );
  return strategy.chooseDiscard();
};

const huFor = (state, player, hand) => HuCalculator.checkHu(
  hand,
  state.wangTile,
  state.diTile,
  false,
  { exposedGroups: state.exposed[player] },
);

const simulateGame = ({ gameIndex, seed, maxTurns, emit }) => {
  const random = mulberry32(seed);
  const deck = createDeck(random);
  const dealer = gameIndex % 4;
  const diTile = deck.pop();
  const wangTile = calculateWang(diTile);
  const state = {
    hands: [[], [], [], []],
    exposed: [[], [], [], []],
    discards: [],
    deck,
    diTile,
    wangTile,
    dealer,
    current: dealer,
    turn: 0,
  };

  for (let round = 0; round < 13; round++) {
    for (let distance = 0; distance < 4; distance++) {
      state.hands[(dealer + distance) % 4].push(deck.shift());
    }
  }
  state.hands[dealer].push(deck.shift());
  emit({ event: 'game_start', game: gameIndex, seed, dealer, diTile, wangTile, deckRemaining: deck.length });

  let needsDraw = false;
  while (state.deck.length > 4 && state.turn < maxTurns) {
    const player = state.current;
    state.turn++;

    if (needsDraw) {
      const tile = state.deck.shift();
      state.hands[player].push(tile);
      emit({ event: 'draw', game: gameIndex, turn: state.turn, player, tile, deckRemaining: state.deck.length });
    }

    let result = huFor(state, player, state.hands[player]);
    if (result.canHu) {
      emit({ event: 'hu', game: gameIndex, turn: state.turn, player, source: 'self_draw', result });
      return { winner: player, reason: 'self_draw', turns: state.turn };
    }

    // 自动执行合法暗杠；补牌从牌墙尾部取得，便于压力测试杠后牌数。
    const gangTile = RuleChecker.canAnGang(
      state.hands[player],
      state.wangTile,
      state.exposed[player],
    )[0];
    if (gangTile != null && state.deck.length > 4) {
      removeCopies(state.hands[player], gangTile, 4);
      state.exposed[player].push({ type: 'angang', tiles: [gangTile, gangTile, gangTile, gangTile] });
      const replacement = state.deck.pop();
      state.hands[player].push(replacement);
      emit({ event: 'angang', game: gameIndex, turn: state.turn, player, tile: gangTile, replacement });
      result = huFor(state, player, state.hands[player]);
      if (result.canHu) {
        emit({ event: 'hu', game: gameIndex, turn: state.turn, player, source: 'gang_flower', result });
        return { winner: player, reason: 'gang_flower', turns: state.turn };
      }
    }

    const discardedTile = chooseDiscard(state, player);
    if (discardedTile == null || !state.hands[player].includes(discardedTile)) {
      emit({ event: 'invalid_action', game: gameIndex, turn: state.turn, player, discardedTile });
      return { winner: -1, reason: 'invalid_action', turns: state.turn };
    }
    removeCopies(state.hands[player], discardedTile, 1);
    state.discards.push({ player, tile: discardedTile });
    emit({
      event: 'discard',
      game: gameIndex,
      turn: state.turn,
      player,
      tile: discardedTile,
      hand: [...state.hands[player]],
      exposed: state.exposed[player],
    });

    let claimed = false;
    // 胡优先，并按出牌者下家、对家、上家顺序裁决。
    for (let distance = 1; distance <= 3; distance++) {
      const candidate = (player + distance) % 4;
      const candidateResult = huFor(state, candidate, [...state.hands[candidate], discardedTile]);
      if (candidateResult.canHu && candidateResult.canCatchCannon) {
        emit({
          event: 'hu',
          game: gameIndex,
          turn: state.turn,
          player: candidate,
          from: player,
          tile: discardedTile,
          source: 'discard',
          result: candidateResult,
        });
        return { winner: candidate, reason: 'discard', turns: state.turn };
      }
    }

    for (let distance = 1; distance <= 3 && !claimed; distance++) {
      const candidate = (player + distance) % 4;
      const strategy = new NpcStrategy(
        state.hands[candidate],
        state.wangTile,
        state.exposed[candidate],
        state.discards.map(item => item.tile),
        state.deck.length,
      );
      if (RuleChecker.canMingGang(
        state.hands[candidate],
        discardedTile,
        state.wangTile,
        state.exposed[candidate],
      ) && strategy.shouldGang(discardedTile) && state.deck.length > 4) {
        removeCopies(state.hands[candidate], discardedTile, 3);
        state.exposed[candidate].push({
          type: 'minggang',
          tiles: [discardedTile, discardedTile, discardedTile, discardedTile],
        });
        const replacement = state.deck.pop();
        state.hands[candidate].push(replacement);
        emit({ event: 'minggang', game: gameIndex, turn: state.turn, player: candidate, from: player, tile: discardedTile, replacement });
        state.current = candidate;
        needsDraw = false;
        claimed = true;
      }
    }

    for (let distance = 1; distance <= 3 && !claimed; distance++) {
      const candidate = (player + distance) % 4;
      const strategy = new NpcStrategy(
        state.hands[candidate],
        state.wangTile,
        state.exposed[candidate],
        state.discards.map(item => item.tile),
        state.deck.length,
      );
      if (RuleChecker.canPeng(state.hands[candidate], discardedTile) && strategy.shouldPeng(discardedTile)) {
        removeCopies(state.hands[candidate], discardedTile, 2);
        state.exposed[candidate].push({ type: 'peng', tiles: [discardedTile, discardedTile, discardedTile] });
        emit({ event: 'peng', game: gameIndex, turn: state.turn, player: candidate, from: player, tile: discardedTile });
        state.current = candidate;
        needsDraw = false;
        claimed = true;
      }
    }

    if (!claimed) {
      const candidate = (player + 1) % 4;
      const combinations = RuleChecker.canChi(state.hands[candidate], discardedTile);
      if (combinations) {
        const strategy = new NpcStrategy(
          state.hands[candidate],
          state.wangTile,
          state.exposed[candidate],
          state.discards.map(item => item.tile),
          state.deck.length,
        );
        const combo = strategy.shouldChi(combinations, discardedTile);
        if (combo) {
          combo.forEach(tile => removeCopies(state.hands[candidate], tile, 1));
          state.exposed[candidate].push({
            type: 'chi',
            tiles: [...combo, discardedTile].sort((a, b) => a - b),
          });
          emit({ event: 'chi', game: gameIndex, turn: state.turn, player: candidate, from: player, tile: discardedTile, combo });
          state.current = candidate;
          needsDraw = false;
          claimed = true;
        }
      }
    }

    if (!claimed) {
      state.current = (player + 1) % 4;
      needsDraw = true;
    }
  }

  const reason = state.turn >= maxTurns ? 'max_turns' : 'wall_exhausted';
  emit({ event: 'draw_game', game: gameIndex, turn: state.turn, reason, deckRemaining: state.deck.length });
  return { winner: -1, reason, turns: state.turn };
};

const main = () => {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { usage(); return; }
  fs.mkdirSync(options.output, { recursive: true });
  const eventPath = path.join(options.output, 'events.jsonl');
  const summaryPath = path.join(options.output, 'summary.json');
  const eventStream = fs.createWriteStream(eventPath, { encoding: 'utf8' });
  const stats = {
    games: options.games,
    seed: options.seed,
    wins: [0, 0, 0, 0],
    reasons: {},
    totalTurns: 0,
    events: {},
    discardedTiles: {},
  };
  const emit = event => {
    eventStream.write(`${JSON.stringify(event)}\n`);
    stats.events[event.event] = (stats.events[event.event] || 0) + 1;
    if (event.event === 'discard') {
      stats.discardedTiles[event.tile] = (stats.discardedTiles[event.tile] || 0) + 1;
    }
    if (options.verbose) console.log(JSON.stringify(event));
  };

  for (let gameIndex = 0; gameIndex < options.games; gameIndex++) {
    const result = simulateGame({
      gameIndex: gameIndex + 1,
      seed: options.seed + gameIndex,
      maxTurns: options.maxTurns,
      emit,
    });
    if (result.winner >= 0) stats.wins[result.winner]++;
    stats.reasons[result.reason] = (stats.reasons[result.reason] || 0) + 1;
    stats.totalTurns += result.turns;
  }
  stats.averageTurns = Number((stats.totalTurns / options.games).toFixed(2));
  stats.winRates = stats.wins.map(wins => Number((wins / options.games).toFixed(4)));
  stats.generatedAt = new Date().toISOString();
  eventStream.end();
  fs.writeFileSync(summaryPath, `${JSON.stringify(stats, null, 2)}\n`, 'utf8');
  console.log(`完成 ${options.games} 局四 NPC 模拟`);
  console.log(`事件日志: ${eventPath}`);
  console.log(`统计摘要: ${summaryPath}`);
  console.log(`胜局: ${stats.wins.join(' / ')}，流局/异常: ${options.games - stats.wins.reduce((a, b) => a + b, 0)}`);
};

try {
  main();
} catch (error) {
  console.error(`[npc-simulator] ${error.stack || error.message}`);
  process.exitCode = 1;
}
