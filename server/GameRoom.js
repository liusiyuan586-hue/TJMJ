// server/GameRoom.js — 多人房间状态机
import { v4 as uuid } from 'uuid';
import { initTiles, determineDealPosition } from './game/mjLogic.js';
import { calculateWang, is258 } from './game/constants.js';
import { HuCalculator } from './game/HuCalculator.js';
import { RuleChecker } from './game/RuleChecker.js';

import { beginReplay, frame, finishReplay } from './replay.js';

export class GameRoom {
  constructor(roomId, onDestroy, options = {}) {
    this.id = roomId;
    this.players = [];       // [{ ws, name, avatar, score, ready }]
    this.observers = [];     // 观战者 ws 列表
    this.state = 'LOBBY';    // LOBBY | PLAYING | SETTLEMENT
    this.onDestroy = onDestroy;
    this.dealerIndex = 0;    // 庄家
    this.roundNumber = 1;
    this.totalScores = [0, 0, 0, 0];
    this.options = {
      zhaNiao: options.zhaNiao !== false,
      gangDrawCount: [1, 2, 3].includes(Number(options.gangDrawCount)) ? Number(options.gangDrawCount) : 1,
      dealerMode: options.dealerMode === 'random' ? 'random' : 'winner',
      roundCount: Number.isInteger(Number(options.roundCount))
        && Number(options.roundCount) >= 1
        && Number(options.roundCount) <= 100
        ? Number(options.roundCount) : 16,
      multiHu: options.multiHu === true,
      continuousGang: options.continuousGang === true && Number(options.gangDrawCount) === 1,
      luxurySevenPairs: options.luxurySevenPairs === true,
      birdCount: [1, 2, 3].includes(Number(options.birdCount)) ? Number(options.birdCount) : 1,
      reconnect: options.reconnect !== false,
    };
    this.firstTurnTing = [false, false, false, false];
    this.lastHuResult = null;
    this.gangFlowerPlayer = -1;
    this.pendingGangDraw = null;
    this.gangDrawSerial = 0;
    this.tingLocks = [null, null, null, null];
    this.gangLocks = [null, null, null, null];
    this.lastDrawnTiles = [null, null, null, null];
    this.claimedDiscards = [null, null, null, null];
    this.draggedEarthHu = [false, false, false, false];
    this.consecutiveGangCount = [0, 0, 0, 0];
    this.winContext = null;
    this.firstTurnOpportunity = [true, true, true, true];
    this.additionalHuResults = [];

    // 游戏运行时状态
    this.wallTiles = [];
    this.drawCursor = 0;
    this.deckRemaining = 108;
    this.diIndex = -1;
    this.diTile = null;
    this.wangTile = null;
    this.dice = [1, 1];
    this.hands = [[], [], [], []];
    this.discards = [];
    this.exposed = [[], [], [], []];
    this.currentPlayerIndex = 0;
    this.lastDiscard = null;      // { tile, fromPlayer }
    this.pendingActions = null;   // { actions: {...}, deadline }
    this.winTile = null;          // 胡的那张牌（用于亮牌展示）
    this.winWasDiscard = false;
    this.actionResponded = 0;
    this.actionResults = [];
  }

  addObserver(ws) {
    this.observers.push(ws);
    console.log(`[服务器] 观战者加入房间 ${this.id}`);
    // 立刻发送当前状态
    const obsMsg = this.buildObserverState();
    if (ws.readyState === 1) ws.send(JSON.stringify(obsMsg));
  }

  buildObserverState() {
    return {
      type: 'game_state',
      currentPlayer: this.currentPlayerIndex,
      discards: this.discards,
      exposed: this.exposed,
      diTile: this.diTile,
      diIndex: this.diIndex,
      wangTile: this.wangTile,
      dice: this.dice,
      deckRemaining: this.deckRemaining,
      wallTiles: this.wallTiles,
      tileCounts: this.hands.map(h => h.length),
      hands: this.hands.map(h => [...h]),
      scores: this.players.map(p => p.score),
      lastDiscard: this.lastDiscard,
    };
  }

  addPlayer(ws, name, avatar, clientId = '') {
    if (this.players.length >= 4) return -1;
    if (clientId && this.players.some(player => player.connected && player.clientId === clientId)) {
      return -2;
    }
    const idx = this.players.length;
    const player = {
      id: idx,
      ws, name, avatar, clientId,
      score: 0,
      ready: false,
      connected: true,
    };
    this.players.push(player);
    return idx; // 返回座位号 0/1/2/3
  }

  removePlayer(ws) {
    const idx = this.players.findIndex(p => p.ws === ws);
    if (idx >= 0) {
      this.players[idx].connected = false;
      // 如果还没开始，直接移除
      if (this.state === 'LOBBY') {
        this.players.splice(idx, 1);
      }
    }
    if (this.players.every(p => !p.connected)) {
      this.onDestroy(this.id);
    }
    return idx;
  }

  // 广播给所有人
  record(...args) {
    frame(this.replay, this, ...args);
  }

  settle(result) {
    this.broadcast(result);
    const replay = finishReplay(this.replay, this, result);
    if (!replay) return;
    this.players.forEach((_, seat) => this.sendTo(seat, { type: 'replay_saved', replay, seat }));
    this.onReplay?.(replay, this.players.map(p => p.historyOwner));
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    this.players.forEach(p => {
      if (p.ws.readyState === 1) p.ws.send(data);
    });
  }

  // 发给指定玩家
  sendTo(playerIndex, msg) {
    const p = this.players[playerIndex];
    if (!p) { console.log(`[服务器] sendTo(${playerIndex}): 玩家不存在`); return; }
    if (p.ws.readyState !== 1) { console.log(`[服务器] sendTo(${playerIndex}): ws状态=${p.ws.readyState}`); return; }
    try {
      p.ws.send(JSON.stringify(msg));
    } catch(e) {
      console.log(`[服务器] sendTo(${playerIndex}): 发送失败 ${e.message}`);
    }
  }

  // === 游戏开始 ===
  startGame() {
    if (this.players.length < 4) return;
    this.state = 'PLAYING';
    this.pendingActions = null; // 清除上一局残留
    this.winTile = null;
    this.winWasDiscard = false;
    this.hands = [[], [], [], []];
    this.discards = [];
    this.exposed = [[], [], [], []];
    this.firstTurnTing = [false, false, false, false];
    this.lastHuResult = null;
    this.gangFlowerPlayer = -1;
    this.pendingGangDraw = null;
    this.pendingActions = null;
    this.tingLocks = [null, null, null, null];
    this.gangLocks = [null, null, null, null];
    this.lastDrawnTiles = [null, null, null, null];
    this.claimedDiscards = [null, null, null, null];
    this.draggedEarthHu = [false, false, false, false];
    this.consecutiveGangCount = [0, 0, 0, 0];
    this.winContext = null;
    this.firstTurnOpportunity = [true, true, true, true];
    this.additionalHuResults = [];

    if (this.roundNumber === 1 || this.options.dealerMode === 'random') {
      this.dealerIndex = Math.floor(Math.random() * 4);
    }

    const deck = initTiles();
    this.wallTiles = [...deck];
    this.deckRemaining = 108;

    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    this.dice = [d1, d2];

    const dealPos = determineDealPosition(d1, d2, this.dealerIndex);
    this.drawCursor = dealPos.drawCursorStart;
    this.diIndex = dealPos.diIndex;
    this.diTile = this.wallTiles[this.diIndex];
    this.wangTile = calculateWang(this.diTile);

    // 从庄家开始，三轮每家四张，再各补一张，庄家额外补一张。
    for (let round = 0; round < 3; round++) {
      for (let offset = 0; offset < 4; offset++) {
        const player = (this.dealerIndex + offset) % 4;
        for (let n = 0; n < 4; n++) this.hands[player].push(this.physicalDraw());
      }
    }
    for (let offset = 0; offset < 4; offset++) {
      const player = (this.dealerIndex + offset) % 4;
      this.hands[player].push(this.physicalDraw());
    }
    this.hands[this.dealerIndex].push(this.physicalDraw());
    // 不排序，保留发牌顺序（玩家可拖拽自定义排列）
    this.currentPlayerIndex = this.dealerIndex;

    this.replay = beginReplay(this, this.options, 'multi', uuid());
    this.record('deal', this.dealerIndex);
    // 起手胡与起手报听：庄家可选择胡；闲家由客户端明确选择是否报听。
    const dealerCheck = HuCalculator.checkFirstTurn(this.hands[this.dealerIndex], this.wangTile, true, this.diTile);
    this.firstTurnOpportunity[this.dealerIndex] = false;
    // 通知每个人他的牌和王
    this.players.forEach((_, i) => {
      this.sendTo(i, {
        type: 'game_start',
        hand: this.hands[i],
        wangTile: this.wangTile,
        diTile: this.diTile,
        diIndex: this.diIndex,
        dice: this.dice,
        dealerIndex: this.dealerIndex,
        currentPlayer: this.currentPlayerIndex,
        roundNumber: this.roundNumber,
        wallTiles: this.wallTiles,
        tileCounts: this.hands.map(h => h.length),
        players: this.playersInfo(),
        roomOptions: this.options,
        firstTurnTing: this.firstTurnTing,
        canFirstTurnTing: this.canPlayerFirstTurnTing(i),
      });
    });

    // 广播公共状态 + 通知庄家出牌
    this.broadcastPublic();
    if (dealerCheck.canFirstTurnHu) {
      this.sendTo(this.dealerIndex, { type: 'can_zimo', result: dealerCheck });
    }
    this.sendTo(this.dealerIndex, { type: 'your_turn', playerIndex: this.dealerIndex });
  }

  physicalDraw() {
    // 杠后开牌会留下空位；普通摸牌必须跳过空位，不能把 null 加进手牌。
    for (let scanned = 0; scanned < this.wallTiles.length; scanned++) {
      const index = this.drawCursor;
      this.drawCursor = (this.drawCursor + 1) % this.wallTiles.length;
      const tile = this.wallTiles[index];
      if (tile == null) continue;
      this.wallTiles[index] = null;
      this.deckRemaining--;
      return tile;
    }
    return null;
  }

  // === 玩家操作 ===
  handleDiscard(playerIndex, tile, source = 'unknown') {
    console.log(`[服务器] handleDiscard: p${playerIndex} tile=${tile} curP=${this.currentPlayerIndex} pending=${!!this.pendingActions} handLen=${this.hands[playerIndex]?.length}`);
    if (playerIndex !== this.currentPlayerIndex) { console.log('[服务器] 不是你的回合!'); return; }
    if (this.pendingActions || this.pendingGangDraw) { console.log('[服务器] 有待处理动作!'); return; }

    const hand = this.hands[playerIndex];
    if (hand.length % 3 !== 2) { console.log('[服务器] 当前手牌数量不允许出牌'); return; }
    const idx = hand.indexOf(tile);
    console.log(`[服务器] hand中查找${tile}: idx=${idx}, hand前5=[${hand.slice(0,5)}]`);
    if (idx === -1) { console.log('[服务器] 手牌中找不到该牌!'); return; }
    const locked = this.tingLocks[playerIndex] || this.gangLocks[playerIndex];
    if (locked && this.lastDrawnTiles[playerIndex] != null && tile !== this.lastDrawnTiles[playerIndex]) {
      this.sendTo(playerIndex, { type: 'error', message: '报听或开杠后必须摸什么打什么' });
      return;
    }

    hand.splice(idx, 1); // 不排序，保持新牌在最右侧
    this.firstTurnOpportunity[playerIndex] = false;
    this.lastDrawnTiles[playerIndex] = null;
    this.claimedDiscards[playerIndex] = null;
    this.discards.push({ value: tile, from: playerIndex });
    this.lastDiscard = { tile, fromPlayer: playerIndex };
    this.record('discard', playerIndex, tile, locked ? 'forced' : source);
    console.log(`[服务器] 玩家${playerIndex} 打出 ${tile}, 弃牌池共 ${this.discards.length} 张`);
    this.broadcastPublic(); // 立即同步弃牌

    // 检查其他人能否拦截
    this.checkIntercepts(playerIndex, tile);
  }

  handleDraw(playerIndex) {
    if (playerIndex !== this.currentPlayerIndex) return;
    if (this.pendingActions || this.pendingGangDraw) return;
    if (this.hands[playerIndex].length % 3 !== 1) return;
    if (this.deckRemaining <= 4) {
      this.endRound(-1); // 流局
      return;
    }
    const tile = this.physicalDraw();
    this.hands[playerIndex].push(tile); // 不排序，保留玩家自定义顺序
    this.lastDrawnTiles[playerIndex] = tile;
    this.claimedDiscards[playerIndex] = null;
    this.record('draw', playerIndex, tile);
    this.sendTo(playerIndex, { type: 'drew_tile', tile });
    this.broadcastPublic();

    // 自摸检测
    const huCheck = this.checkPlayerHu(playerIndex, this.hands[playerIndex], {
      firstTurn: this.firstTurnOpportunity[playerIndex],
    });
    if (huCheck.canHu) {
      this.sendTo(playerIndex, { type: 'can_zimo', result: huCheck });
    }
  }

  handleAction(playerIndex, actionType, combo = null) {
    try {
      if (actionType === 'ting') {
        if (playerIndex === this.dealerIndex || !this.firstTurnOpportunity[playerIndex]
          || this.firstTurnTing[playerIndex] || this.exposed[playerIndex]?.length) {
          this.sendTo(playerIndex, { type: 'error', message: '当前不能报听' });
          return;
        }
        const check = HuCalculator.checkFirstTurn(
          this.hands[playerIndex],
          this.wangTile,
          false,
          this.diTile,
        );
        if (!check.canFirstTurnTing || !check.winningTiles?.length) {
          this.sendTo(playerIndex, { type: 'error', message: '当前牌型未听牌，不能报听' });
          return;
        }
        this.firstTurnTing[playerIndex] = true;
        this.record('ting', playerIndex);
        this.tingLocks[playerIndex] = new Set(check.winningTiles);
        this.firstTurnOpportunity[playerIndex] = false;
        this.broadcast({
          type: 'first_turn_ting',
          playerIndex,
          firstTurnTing: this.firstTurnTing,
        });
        return;
      }
      if (this.pendingGangDraw) { this.sendTo(playerIndex, { type: 'error', message: '请先完成开杠选牌' }); return; }
      console.log(`[服务器] handleAction: p${playerIndex} ${actionType} combo=${combo} pending=${!!this.pendingActions}`);
      const pa = this.pendingActions;
      if (pa?.respondedPlayers?.has(playerIndex)) {
        this.sendTo(playerIndex, { type: 'error', message: '本次操作已经提交，请勿重复点击' });
        return;
      }

      // 胡牌始终由服务端按真实手牌复核；非法胡牌直接按诈胡结算。
      if (actionType === 'hu') {
        if (!pa && playerIndex !== this.currentPlayerIndex) {
          this.sendTo(playerIndex, { type: 'error', message: '还没有轮到你胡牌' });
          return;
        }
        const isRobGangHu = !!pa?.robGang;
        const claimedDiscard = !pa ? this.claimedDiscards[playerIndex] : null;
        const isDiscardHu = !!((pa && this.lastDiscard && !isRobGangHu) || claimedDiscard);
        const externalTile = isRobGangHu ? pa.robGang.tile : (claimedDiscard || this.lastDiscard)?.tile;
        // 吃碰的牌已经进入副露，不能再加进手牌，也不能据此按自摸结算。
        const handToCheck = ((isDiscardHu && !claimedDiscard) || isRobGangHu)
          ? [...this.hands[playerIndex], externalTile]
          : [...this.hands[playerIndex]];
        let huCheck = this.checkPlayerHu(playerIndex, handToCheck, {
          robGang: isRobGangHu,
          discardWin: isDiscardHu || isRobGangHu,
        });
        if (huCheck.canDrag && combo === 'dihu_drag') {
          this.draggedEarthHu[playerIndex] = true;
          this.record('drag', playerIndex);
          if (pa) {
            pa.respondedPlayers.add(playerIndex);
            pa.actionResponded = pa.respondedPlayers.size;
            if (pa.actionResponded >= pa.responderCount) this.resolveActions();
          }
          this.sendTo(playerIndex, { type: 'dihu_dragged' });
          return;
        } else if (huCheck.canDrag && combo === 'dihu_direct') {
          huCheck = { ...huCheck, type: '地胡', score: 6, canDrag: false };
        }
        const wasPromptedForHu = !!claimedDiscard || !(isDiscardHu || isRobGangHu) || pa.actions.hu.includes(playerIndex);
        const legalHu = huCheck.canHu && wasPromptedForHu && (isRobGangHu || !isDiscardHu || huCheck.canCatchCannon);
        if (!legalHu) {
          this.applyZhaHu(playerIndex);
          return;
        }
        this.lastHuResult = huCheck;
        this.winContext = isRobGangHu
          ? { type: 'robGang', payer: pa.robGang.playerIndex }
          : isDiscardHu
            ? { type: 'discard', payer: (claimedDiscard || this.lastDiscard).fromPlayer }
            : { type: 'selfDraw' };

        this.winTile = (isDiscardHu || isRobGangHu)
          ? externalTile
          : this.hands[playerIndex][this.hands[playerIndex].length - 1];
        this.winWasDiscard = isDiscardHu || isRobGangHu;
        if (!pa) {
          this.endRound(playerIndex);
          return;
        }
        pa.respondedPlayers.add(playerIndex);
        pa.actionResponded = pa.respondedPlayers.size;
        pa.actionResults.push({ player: playerIndex, action: 'hu', combo: null, huCheck });
        if (pa.actionResponded >= pa.responderCount) this.resolveActions();
        return;
      }

      if (!pa && actionType === 'gang') {
        if (playerIndex !== this.currentPlayerIndex) {
          this.sendTo(playerIndex, { type: 'error', message: '当前不能杠牌' }); return;
        }
        const buGang = RuleChecker.canBuGang(this.hands[playerIndex], this.exposed[playerIndex], this.wangTile)[0];
        if (buGang) { this.beginBuGang(playerIndex, buGang); return; }
        const gangTile = RuleChecker.canAnGang(this.hands[playerIndex], this.wangTile, this.exposed[playerIndex])[0];
        if (gangTile == null) { this.sendTo(playerIndex, { type: 'error', message: '当前不能杠牌' }); return; }
        this.executeAnGang(playerIndex, gangTile);
        return;
      }
      if (!pa) {
        this.sendTo(playerIndex, { type: 'error', message: '操作超时，已进入下一回合' });
        return;
      }
      const allowed = actionType === 'chi'
        ? pa.actions.chi === playerIndex
        : Array.isArray(pa.actions[actionType]) && pa.actions[actionType].includes(playerIndex);
      if (!allowed) { this.sendTo(playerIndex, { type: 'error', message: '无效操作' }); return; }

      pa.respondedPlayers.add(playerIndex);
      pa.actionResponded = pa.respondedPlayers.size;
      pa.actionResults.push({ player: playerIndex, action: actionType, combo });

      // 等所有人回应后再结算
      if (pa.actionResponded >= pa.responderCount) {
        this.resolveActions();
      }
    } catch(e) {
      console.log('[服务器] handleAction错误:', e.message);
    }
  }

  canPlayerFirstTurnTing(playerIndex) {
    if (playerIndex === this.dealerIndex || !this.firstTurnOpportunity[playerIndex]
      || this.firstTurnTing[playerIndex] || this.exposed[playerIndex]?.length) return false;
    const check = HuCalculator.checkFirstTurn(
      this.hands[playerIndex],
      this.wangTile,
      false,
      this.diTile,
      this.huOptions(playerIndex),
    );
    return !!(check.canFirstTurnTing && check.winningTiles?.length);
  }

  handlePass(playerIndex) {
    if (!this.pendingActions) return;
    const pa = this.pendingActions;
    if (!pa.eligiblePlayers?.has(playerIndex) || pa.respondedPlayers?.has(playerIndex)) return;
    this.record('pass', playerIndex);
    pa.respondedPlayers.add(playerIndex);
    pa.actionResponded = pa.respondedPlayers.size;
    if (pa.actionResponded >= pa.responderCount) {
      this.resolveActions();
    }
  }

  // 检查吃碰杠胡拦截
  checkIntercepts(discarderIndex, targetTile) {
    const actions = { hu: [], gang: [], peng: [], chi: null };
    let chiCombos = null;

    for (let i = 1; i <= 3; i++) {
      const p = (discarderIndex + i) % 4;
      const hand = this.hands[p];

      const huCheck = this.checkPlayerHu(p, [...hand, targetTile], { discardWin: true });
      const locked = this.tingLocks[p] || this.gangLocks[p];
      // 报听/开杠前已经锁定的听口可抓炮；仍由 checkPlayerHu 保证只能胡锁定牌。
      if (huCheck.canHu && (huCheck.canCatchCannon || locked)) actions.hu.push(p);
      if (!locked && RuleChecker.canMingGang(hand, targetTile, this.wangTile, this.exposed[p])) actions.gang.push(p);
      if (!locked && RuleChecker.canPeng(hand, targetTile)) actions.peng.push(p);
      if (!locked && i === 1) {
        const combos = RuleChecker.canChi(hand, targetTile);
        if (combos) { actions.chi = p; chiCombos = combos; }
      }
    }

    const hasActions = actions.hu.length > 0 || actions.gang.length > 0 || actions.peng.length > 0 || actions.chi !== null;

    if (!hasActions) {
      this.advanceAfterUnclaimedDiscard(discarderIndex);
      return;
    }

    // 通知相关玩家可选操作
    const relevantPlayers = new Set();
    actions.hu.forEach(p => relevantPlayers.add(p));
    actions.gang.forEach(p => relevantPlayers.add(p));
    actions.peng.forEach(p => relevantPlayers.add(p));
    if (actions.chi !== null) relevantPlayers.add(actions.chi);

    const responderCount = relevantPlayers.size;
    // 超时处理：15秒内未全部响应，根据已有响应裁决（而非粗暴跳过）
    const timeoutId = setTimeout(() => {
      if (this.pendingActions === pendingRef) {
        console.log('[服务器] 操作超时，已有响应=' + this.pendingActions.actionResponded + '/' + responderCount);
        // 有玩家已响应：按已有结果裁决
        if (this.pendingActions.actionResponded > 0) {
          this.resolveActions();
        } else {
          // 完全无人响应才跳过
          this.resolveActions();
        }
      }
    }, 15000);
    const pendingRef = {
      actions, actionResponded: 0, actionResults: [], responderCount, timeoutId,
      eligiblePlayers: relevantPlayers,
      respondedPlayers: new Set(),
    };
    this.pendingActions = pendingRef;

    relevantPlayers.forEach(p => {
      this.sendTo(p, {
        type: 'action_prompt',
        targetTile,
        fromPlayer: discarderIndex,
        canHu: actions.hu.includes(p),
        canGang: actions.gang.includes(p),
        canPeng: actions.peng.includes(p),
        canChi: actions.chi === p,
        chiCombinations: actions.chi === p ? chiCombos : null,
      });
    });

    // 其他人等待
    this.players.forEach((_, i) => {
      if (!relevantPlayers.has(i)) {
        this.sendTo(i, { type: 'waiting_action', targetTile, fromPlayer: discarderIndex });
      }
    });
  }

  resolveActions() {
    if (!this.pendingActions) return;
    const pa = this.pendingActions;
    if (pa.timeoutId) clearTimeout(pa.timeoutId);
    const { actions, actionResults } = pa;
    this.pendingActions = null;

    // 优先级：胡 > 杠 > 碰 > 吃；同级按距出牌者逆时针最近者优先，不能按网络到达顺序。
    const discarder = pa.robGang?.playerIndex ?? this.lastDiscard?.fromPlayer ?? 0;
    const nearest = (results) => results.sort((a, b) =>
      ((a.player - discarder + 4) % 4) - ((b.player - discarder + 4) % 4)
    )[0];
    const huResults = actionResults.filter(r => r.action === 'hu' && actions.hu.includes(r.player));
    const huResult = nearest(huResults);
    if (huResult) {
      this.winContext = pa.robGang
        ? { type: 'robGang', payer: pa.robGang.playerIndex }
        : { type: 'discard', payer: discarder };
      this.lastHuResult = huResult.huCheck || this.lastHuResult;
      this.additionalHuResults = this.options.multiHu
        ? huResults.filter(result => result.player !== huResult.player)
        : [];
      this.endRound(huResult.player);
      return;
    }

    const gangResult = nearest(actionResults.filter(r => r.action === 'gang' && actions.gang.includes(r.player)));
    if (gangResult) {
      this.executeGang(gangResult.player, this.lastDiscard.tile);
      return;
    }

    console.log(`[服务器] resolveActions: results=${JSON.stringify(actionResults)} actions=${JSON.stringify(actions)}`);
    const pengResult = nearest(actionResults.filter(r => r.action === 'peng' && actions.peng.includes(r.player)));
    if (pengResult) {
      console.log(`[服务器] 执行碰: p${pengResult.player} tile=${this.lastDiscard?.tile}`);
      this.executePeng(pengResult.player, this.lastDiscard.tile);
      return;
    }

    const chiResult = actionResults.find(r => r.action === 'chi' && actions.chi === r.player);
    if (chiResult) {
      this.executeChi(chiResult.player, this.lastDiscard.tile, chiResult.combo);
      return;
    }

    if (pa.onAllPass) {
      pa.onAllPass();
      return;
    }

    this.advanceAfterUnclaimedDiscard(discarder);
  }

  advanceAfterUnclaimedDiscard(discarderIndex) {
    this.nextTurn();
  }

  applyZhaHu(playerIndex) {
    const estimate = HuCalculator.estimateZhaHu(
      this.hands[playerIndex],
      this.wangTile,
      this.huOptions(playerIndex),
    );
    if (this.pendingActions?.timeoutId) clearTimeout(this.pendingActions.timeoutId);
    this.pendingActions = null;
    if (this.pendingGangDraw?.timeoutId) clearTimeout(this.pendingGangDraw.timeoutId);
    this.pendingGangDraw = null;
    const gangMultiplier = this.gangFlowerPlayer === playerIndex
      ? 2 ** Math.max(1, this.consecutiveGangCount[playerIndex]) : 1;
    const birds = this.options.zhaNiao ? this.drawBirdReferences(playerIndex) : [];
    const payments = [];
    for (let i = 0; i < this.players.length; i++) {
      if (i === playerIndex) continue;
      const birdMultiplier = birds.some(bird => bird.hitPlayers?.includes(i)) ? 2 : 1;
      const amount = estimate.baseFan * estimate.hardMultiplier * gangMultiplier * birdMultiplier;
      payments.push({ payer: playerIndex, receiver: i, amount, birdMultiplier });
      this.players[playerIndex].score -= amount;
      this.players[i].score += amount;
      this.totalScores[playerIndex] -= amount;
      this.totalScores[i] += amount;
    }
    this.state = 'SETTLEMENT';
    this.dealerIndex = playerIndex;
    this.settle({
      type: 'round_end', winnerIndex: -1, hands: this.hands, winTile: null,
      totalScores: this.totalScores, roundNumber: this.roundNumber,
      scores: this.players.map(p => p.score),
      zhaHu: {
        playerIndex,
        penaltyPerPlayer: payments[0]?.amount || 0,
        estimate,
        gangMultiplier,
        zhaNiao: birds,
        payments,
      },
    });
  }

  beginBuGang(playerIndex, option) {
    const hand = this.hands[playerIndex];
    const group = this.exposed[playerIndex]?.[option.groupIndex];
    const handIndex = hand.indexOf(option.tile);
    if (handIndex < 0 || group?.type !== 'peng' || group.tiles[0] !== option.tile) {
      this.sendTo(playerIndex, { type: 'error', message: '补杠状态已失效' });
      return;
    }

    // 补杠牌先从手牌移出；若被抢杠，原碰保持不变，该牌归胡牌者。
    hand.splice(handIndex, 1);
    this.record('tryGang', playerIndex, option.tile);
    const robbers = [];
    for (let distance = 1; distance <= 3; distance++) {
      const player = (playerIndex + distance) % 4;
      const result = this.checkPlayerHu(player, [...this.hands[player], option.tile], {
        robGang: true,
        discardWin: true,
      });
      if (result.canHu && result.wangCount < 3) robbers.push(player);
    }

    const completeBuGang = () => {
      const currentGroup = this.exposed[playerIndex]?.[option.groupIndex];
      if (!currentGroup || currentGroup.type !== 'peng') return;
      currentGroup.type = 'bugang';
      currentGroup.tiles.push(option.tile);
      this.record('bugang', playerIndex, option.tile);
      this.lockGangShape(playerIndex);
      this.currentPlayerIndex = playerIndex;
      this.broadcastPublic();
      this.startGangDraw(playerIndex, 'bugang');
    };

    if (!robbers.length) { completeBuGang(); return; }
    const eligiblePlayers = new Set(robbers);
    const actions = { hu: robbers, gang: [], peng: [], chi: null };
    const pendingRef = {
      actions,
      actionResponded: 0,
      actionResults: [],
      responderCount: robbers.length,
      eligiblePlayers,
      respondedPlayers: new Set(),
      robGang: { playerIndex, tile: option.tile },
      onAllPass: completeBuGang,
      timeoutId: null,
    };
    pendingRef.timeoutId = setTimeout(() => {
      if (this.pendingActions === pendingRef) this.resolveActions();
    }, 15000);
    this.pendingActions = pendingRef;
    this.broadcastPublic();
    robbers.forEach(player => this.sendTo(player, {
      type: 'action_prompt', targetTile: option.tile, fromPlayer: playerIndex,
      canHu: true, canGang: false, canPeng: false, canChi: false, chiCombinations: null,
      robGang: true,
    }));
    this.players.forEach((_, index) => {
      if (!eligiblePlayers.has(index)) {
        this.sendTo(index, { type: 'waiting_action', targetTile: option.tile, fromPlayer: playerIndex, robGang: true });
      }
    });
  }

  executePeng(playerIndex, tile) {
    const hand = this.hands[playerIndex];
    for (let i = 0; i < 2; i++) hand.splice(hand.indexOf(tile), 1);
    this.discards.pop();
    this.exposed[playerIndex].push({ type: 'peng', tiles: [tile, tile, tile] });
    this.record('peng', playerIndex, tile);
    this.claimedDiscards[playerIndex] = { tile, fromPlayer: this.lastDiscard.fromPlayer };
    this.lastDrawnTiles[playerIndex] = null;
    this.firstTurnOpportunity[playerIndex] = false;
    this.currentPlayerIndex = playerIndex;
    this.broadcastPublic();
    // 通知碰牌玩家出牌
    this.sendTo(playerIndex, { type: 'your_turn', playerIndex });
  }

  executeGang(playerIndex, tile) {
    const hand = this.hands[playerIndex];
    for (let i = 0; i < 3; i++) hand.splice(hand.indexOf(tile), 1);
    this.discards.pop();
    this.exposed[playerIndex].push({ type: 'minggang', tiles: [tile, tile, tile, tile] });
    this.record('minggang', playerIndex, tile);
    this.lockGangShape(playerIndex);
    this.currentPlayerIndex = playerIndex;
    this.broadcastPublic();
    this.startGangDraw(playerIndex, 'minggang');
  }

  executeAnGang(playerIndex, tile) {
    const hand = this.hands[playerIndex];
    for (let i = 0; i < 4; i++) hand.splice(hand.indexOf(tile), 1);
    this.exposed[playerIndex].push({ type: 'angang', tiles: [tile, tile, tile, tile] });
    this.record('angang', playerIndex, tile);
    this.lockGangShape(playerIndex);
    this.currentPlayerIndex = playerIndex;
    this.broadcastPublic();
    // 暗杠不检查抢杠，直接进入骰子开牌流程。
    this.startGangDraw(playerIndex, 'angang');
  }

  startGangDraw(playerIndex, gangType) {
    this.gangFlowerPlayer = playerIndex;
    this.consecutiveGangCount[playerIndex]++;
    const count = this.options.gangDrawCount;
    const remainingIndices = this.wallTiles.map((tile, index) => tile != null ? index : -1).filter(index => index >= 0);
    if (remainingIndices.length < count) { this.endRound(-1); return; }

    // 从牌墙末端按骰子点数定位；若定位后不足以取得设定张数则重新投掷。
    let d1, d2, offset;
    let rollAttempts = 0;
    let validRoll = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      rollAttempts++;
      d1 = Math.floor(Math.random() * 6) + 1;
      d2 = Math.floor(Math.random() * 6) + 1;
      offset = d1 + d2 - 1;
      if (offset + count <= remainingIndices.length) { validRoll = true; break; }
    }
    if (!validRoll) { this.endRound(-1); return; }
    this.dice = [d1, d2];
    const selectedIndices = [];
    for (let i = 0; i < count; i++) selectedIndices.push(remainingIndices[remainingIndices.length - 1 - offset - i]);
    const tiles = selectedIndices.map(index => this.wallTiles[index]);
    selectedIndices.forEach(index => { this.wallTiles[index] = null; this.deckRemaining--; });

    this.pendingGangDraw = { id: ++this.gangDrawSerial, gangPlayer: playerIndex, gangType, tiles, currentPlayer: playerIndex, checkedCount: 0, dice: [d1, d2], rollAttempts };
    this.broadcastPublic();
    this.promptGangDrawPlayer();
  }

  promptGangDrawPlayer() {
    const pending = this.pendingGangDraw;
    if (!pending) return;
    if (pending.timeoutId) clearTimeout(pending.timeoutId);
    const playerIndex = pending.currentPlayer;
    this.record('gangChoice', playerIndex);
    const choices = pending.tiles.map(tile => {
      const result = this.checkPlayerHu(playerIndex, [...this.hands[playerIndex], tile], {
        discardWin: playerIndex !== pending.gangPlayer,
      });
      const canContinuousGang = this.options.continuousGang
        && this.options.gangDrawCount === 1
        && playerIndex === pending.gangPlayer;
      const gangTiles = canContinuousGang
        ? RuleChecker.canAnGang(
          [...this.hands[playerIndex], tile],
          this.wangTile,
          this.exposed[playerIndex],
        )
        : [];
      return {
        tile,
        canHu: result.canHu,
        canGang: gangTiles.length > 0,
        gangTile: gangTiles[0] ?? null,
        type: result.type || '',
        score: result.score || 0,
      };
    });
    this.sendTo(playerIndex, {
      type: 'gang_draw_prompt', gangPlayer: pending.gangPlayer, gangType: pending.gangType,
      gangDrawId: pending.id, tiles: pending.tiles, choices, dice: pending.dice,
      rollAttempts: pending.rollAttempts,
      position: pending.checkedCount + 1,
    });
    this.players.forEach((_, i) => {
      if (i !== playerIndex) this.sendTo(i, { type: 'waiting_gang_draw', gangDrawId: pending.id, gangPlayer: pending.gangPlayer, currentPlayer: playerIndex, tiles: pending.tiles, dice: pending.dice, rollAttempts: pending.rollAttempts });
    });
    pending.timeoutId = setTimeout(() => {
      if (this.pendingGangDraw === pending && pending.currentPlayer === playerIndex) {
        this.handleGangDrawChoice(playerIndex, null);
      }
    }, 15000);
  }

  handleGangDrawChoice(playerIndex, tile = null) {
    const pending = this.pendingGangDraw;
    if (!pending || pending.currentPlayer !== playerIndex) return;
    if (pending.timeoutId) { clearTimeout(pending.timeoutId); pending.timeoutId = null; }
    if (tile != null) {
      if (!pending.tiles.includes(tile)) { this.applyZhaHu(playerIndex); return; }
      const result = this.checkPlayerHu(playerIndex, [...this.hands[playerIndex], tile], {
        discardWin: playerIndex !== pending.gangPlayer,
      });
      if (!result.canHu) {
        const canContinuousGang = this.options.continuousGang
          && this.options.gangDrawCount === 1
          && playerIndex === pending.gangPlayer;
        const gangTile = canContinuousGang
          ? RuleChecker.canAnGang(
            [...this.hands[playerIndex], tile],
            this.wangTile,
            this.exposed[playerIndex],
          )[0]
          : null;
        if (gangTile == null) { this.applyZhaHu(playerIndex); return; }
        this.pendingGangDraw = null;
        this.hands[playerIndex].push(tile);
        this.executeAnGang(playerIndex, gangTile);
        return;
      }
      this.pendingGangDraw = null;
      const isGangPlayer = playerIndex === pending.gangPlayer;
      this.lastHuResult = isGangPlayer
        ? { ...result, type: `${result.type}·杠上花`, types: [...result.types, '杠上花'] }
        : result;
      this.winTile = tile;
      this.winContext = isGangPlayer
        ? { type: 'gangFlower' }
        : { type: 'gangOther', payer: pending.gangPlayer };
      this.gangFlowerPlayer = isGangPlayer ? playerIndex : -1;
      this.endRound(playerIndex);
      return;
    }

    this.record('pass', playerIndex);
    pending.checkedCount++;
    if (pending.checkedCount >= 4) {
      pending.tiles.forEach(value => this.discards.push({ value, from: pending.gangPlayer, gangDraw: true }));
      this.record('gangDiscard', pending.gangPlayer);
      const gangPlayer = pending.gangPlayer;
      this.pendingGangDraw = null;
      this.gangFlowerPlayer = -1;
      this.currentPlayerIndex = gangPlayer;
      this.nextTurn();
      return;
    }
    pending.currentPlayer = (pending.gangPlayer + pending.checkedCount) % 4;
    this.promptGangDrawPlayer();
  }

  executeChi(playerIndex, tile, combo) {
    const hand = this.hands[playerIndex];
    console.log(`[服务器] executeChi: p${playerIndex} tile=${tile} combo=[${combo}] hand=[${hand}]`);
    if (!combo || combo.length !== 2) { console.log('[服务器] chi combo无效'); return; }
    for (const t of combo) {
      const idx = hand.indexOf(t);
      if (idx === -1) { console.log(`[服务器] chi失败: 手牌中无${t}`); return; }
      hand.splice(idx, 1);
    }
    this.discards.pop();
    const chiTiles = [combo[0], tile, combo[1]].sort((a, b) => a - b);
    this.exposed[playerIndex].push({ type: 'chi', tiles: chiTiles });
    this.record('chi', playerIndex, tile);
    this.claimedDiscards[playerIndex] = { tile, fromPlayer: this.lastDiscard.fromPlayer };
    this.lastDrawnTiles[playerIndex] = null;
    this.firstTurnOpportunity[playerIndex] = false;
    this.currentPlayerIndex = playerIndex;
    this.broadcastPublic();
    // 通知吃牌玩家出牌
    this.sendTo(playerIndex, { type: 'your_turn', playerIndex });
  }

  nextTurn() {
    this.gangFlowerPlayer = -1;
    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % 4;
    this.lastDiscard = null;
    this.broadcastPublic();
    // 通知当前玩家摸牌
    const cp = this.currentPlayerIndex;
    this.sendTo(cp, { type: 'your_turn', playerIndex: cp });
    if (this.deckRemaining <= 4) {
      this.endRound(-1);
      return;
    }
    const tile = this.physicalDraw();
    if (!this.firstTurnTing[cp]) this.firstTurnOpportunity[cp] = false;
    this.hands[cp].push(tile); // 不排序，新牌留在最右侧
    this.lastDrawnTiles[cp] = tile;
    this.claimedDiscards[cp] = null;
    this.record('draw', cp, tile);
    this.sendTo(cp, { type: 'drew_tile', tile });
    const firstResult = this.checkPlayerHu(cp, this.hands[cp], {
      firstTurn: this.firstTurnOpportunity[cp],
    });
    if (firstResult.canHu) this.sendTo(cp, { type: 'can_zimo', result: firstResult });
    this.broadcastPublic();
  }

  endRound(winnerIndex) {
    if (this.pendingGangDraw?.timeoutId) clearTimeout(this.pendingGangDraw.timeoutId);
    this.pendingGangDraw = null;
    this.state = 'SETTLEMENT';
    // 赢家坐庄；流局原庄继续。
    if (winnerIndex >= 0) {
      if (this.options.dealerMode === 'winner') this.dealerIndex = winnerIndex;
    }
    // 联机不自动改分，仅提供牌型、番数、扎鸟、杠倍参考，玩家自行转分。
    let settlementReference = null;
    if (winnerIndex >= 0) {
      const hu = this.lastHuResult || this.checkPlayerHu(winnerIndex, this.hands[winnerIndex]);
      const baseFan = hu.baseFan || Math.max(1, Math.round((hu.score || 3) / 3));
      const hardMultiplier = hu.hardMultiplier || 1;
      const tingMultiplier = this.firstTurnTing[winnerIndex] ? 2 : 1;
      const gangMultiplier = this.gangFlowerPlayer === winnerIndex
        ? 2 ** Math.max(1, this.consecutiveGangCount[winnerIndex]) : 1;
      const birds = this.options.zhaNiao ? this.drawBirdReferences(winnerIndex) : [];
      const payments = this.calculatePayments(winnerIndex, baseFan * hardMultiplier * gangMultiplier * tingMultiplier, birds);
      payments.forEach(({ payer, amount }) => {
        this.players[payer].score -= amount;
        this.players[winnerIndex].score += amount;
        this.totalScores[payer] -= amount;
        this.totalScores[winnerIndex] += amount;
      });
      settlementReference = {
        huType: hu.type || '平胡',
        types: hu.types || ['平胡'],
        fanBreakdown: hu.fanBreakdown || [],
        baseFan,
        hardMultiplier,
        zhaNiao: birds,
        gangMultiplier,
        tingMultiplier,
        payments,
        referenceFan: baseFan * hardMultiplier * gangMultiplier * tingMultiplier,
      };
      const additionalSettlements = this.additionalHuResults.map(({ player, huCheck }) => {
        const extraBaseFan = huCheck.baseFan || 1;
        const extraHard = huCheck.hardMultiplier || 1;
        const extraBirds = this.options.zhaNiao ? this.drawBirdReferences(player) : [];
        const extraTing = this.firstTurnTing[player] ? 2 : 1;
        const extraPayments = this.calculatePayments(player, extraBaseFan * extraHard * extraTing, extraBirds);
        extraPayments.forEach(({ payer, amount }) => {
          this.players[payer].score -= amount;
          this.players[player].score += amount;
          this.totalScores[payer] -= amount;
          this.totalScores[player] += amount;
        });
        return { winnerIndex: player, huType: huCheck.type, tingMultiplier: extraTing, payments: extraPayments, zhaNiao: extraBirds };
      });
      settlementReference.additionalWinners = additionalSettlements;
    }
    this.settle({
      type: 'round_end',
      winnerIndex,
      winnerIndexes: winnerIndex >= 0
        ? [winnerIndex, ...this.additionalHuResults.map(result => result.player)]
        : [],
      hands: this.hands,
      winTile: this.winTile || null,
      winWasDiscard: this.winWasDiscard,
      totalScores: this.totalScores,
      roundNumber: this.roundNumber,
      scores: this.players.map(p => p.score),
      settlementReference,
    });
    // 等待玩家点击"继续"（不再自动开始）
  }

  drawBirdReference(winnerIndex) {
    if (this.deckRemaining <= 0) return { enabled: true, type: '无牌可扎', hitPlayers: [], tile: null };
    const tile = this.physicalDraw();
    const value = tile % 10;
    if ([1, 5, 9].includes(value)) {
      return { enabled: true, type: '全中', hitPlayers: [1, 2, 3].map(d => (winnerIndex + d) % 4), tile };
    }
    const labels = { 2: '下家中', 6: '下家中', 3: '对家中', 7: '对家中', 4: '上家中', 8: '上家中' };
    const distance = ({ 2: 1, 6: 1, 3: 2, 7: 2, 4: 3, 8: 3 })[value];
    return { enabled: true, type: labels[value] || '未中', hitPlayers: distance ? [(winnerIndex + distance) % 4] : [], tile, winnerIndex };
  }

  drawBirdReferences(winnerIndex) {
    return Array.from({ length: this.options.birdCount }, () => this.drawBirdReference(winnerIndex));
  }

  calculatePayments(winnerIndex, baseAmount, birds) {
    const ordinaryPayers = [1, 2, 3].map(distance => (winnerIndex + distance) % 4);
    const amountFor = payer => {
      const birdMultiplier = birds.some(bird => bird.hitPlayers?.includes(payer)) ? 2 : 1;
      return { payer, amount: baseAmount * birdMultiplier, birdMultiplier };
    };
    if (this.winContext?.type === 'discard') return [amountFor(this.winContext.payer)];
    if (['robGang', 'gangOther'].includes(this.winContext?.type)) {
      const components = ordinaryPayers.map(amountFor);
      return [{
        payer: this.winContext.payer,
        amount: components.reduce((sum, item) => sum + item.amount, 0),
        birdMultiplier: null,
        components,
      }];
    }
    return ordinaryPayers.map(amountFor);
  }

  huOptions(playerIndex) {
    return {
      exposedGroups: this.exposed[playerIndex],
      luxurySevenPairs: this.options.luxurySevenPairs,
    };
  }

  checkPlayerHu(playerIndex, tiles, { robGang = false, firstTurn = false, discardWin = false } = {}) {
    const result = HuCalculator.checkHu(tiles, this.wangTile, this.diTile, firstTurn, {
      ...this.huOptions(playerIndex),
      isDealer: playerIndex === this.dealerIndex,
      allowEarthHu: !discardWin,
    });
    if (!result.canHu) return result;
    const lock = this.gangLocks[playerIndex] || this.tingLocks[playerIndex];
    const winningTile = tiles[tiles.length - 1];
    if (lock && !lock.has(winningTile)) return { ...result, canHu: false };
    if (this.draggedEarthHu[playerIndex] && result.types?.length === 1 && result.types[0] === '地胡') {
      return { ...result, canHu: false };
    }
    if (robGang && result.wangCount >= 3) return { ...result, canHu: false };
    return result;
  }

  lockGangShape(playerIndex) {
    // 此方法在副露已经更新后调用，保存开杠后仍允许胡的原听牌集合。
    const winningTiles = RuleChecker.getTingTiles(
      this.hands[playerIndex], this.wangTile, this.exposed[playerIndex]
    );
    this.gangLocks[playerIndex] = new Set(winningTiles);
  }

  // 玩家确认继续（联机模式四人全部确认后开新局）
  playerReadyForNext(playerIndex) {
    if (this.state !== 'SETTLEMENT') return;
    this.players[playerIndex].ready = true;
    this.broadcast({ type: 'player_ready_next', playerIndex, ready: this.players.map(p => p.ready) });
    if (this.players.length === 4 && this.players.every(p => p.ready)) {
      if (this.roundNumber >= this.options.roundCount) {
        this.broadcast({ type: 'game_end', totalScores: this.totalScores, players: this.playersInfo() });
        this.state = 'LOBBY';
        return;
      }
      this.roundNumber++;
      this.players.forEach(p => p.ready = false);
      this.startGame();
    }
  }

  // === 状态广播 ===
  broadcastPublic() {
    const online = this.players.filter(p => p.ws.readyState === 1).length;
    console.log(`[服务器] 广播状态: ${online}/${this.players.length} 在线 + ${this.observers.length}观战, 弃牌${this.discards.length}张`);
    this.players.forEach((_, i) => {
      this.sendTo(i, {
        type: 'game_state',
        currentPlayer: this.currentPlayerIndex,
        discards: this.discards,
        exposed: this.exposed,
        yourExposed: this.exposed[i],
        diTile: this.diTile,
        diIndex: this.diIndex,
        wangTile: this.wangTile,
        dice: this.dice,
        deckRemaining: this.deckRemaining,
        wallTiles: this.wallTiles,
        tileCounts: this.hands.map(h => h.length),
        hand: this.hands[i],
        scores: this.players.map(p => p.score),
        lastDiscard: this.lastDiscard,
        pendingActions: !!this.pendingActions,
        firstTurnTing: this.firstTurnTing,
        canFirstTurnTing: this.canPlayerFirstTurnTing(i),
        roomOptions: this.options,
      });
    });
    // 广播给观战者
    const obsMsg = this.buildObserverState();
    this.observers.forEach(ws => {
      if (ws.readyState === 1) ws.send(JSON.stringify(obsMsg));
    });
  }

  playersInfo() {
    return this.players.map((p, i) => ({
      id: i,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      connected: p.connected,
    }));
  }
}
