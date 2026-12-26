// Shared by the browser controller and Railway. Only allowlisted game fields enter a replay.
function localId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
}

export function beginReplay(state, options, mode, id = localId()) {
  const { roundNumber, dealerIndex, diTile, wangTile } = state;
  return {
    version: 1, id, started: Date.now(), mode, roundNumber,
    dealerIndex, diTile, wangTile, options: { ...options },
    names: state.players.map(p => typeof p.name === 'string' ? p.name.slice(0, 16) : '玩家'),
    initial: state.players.map(p => p.score), frames: [],
  };
}

export function frame(record, state, action, actor, tile = null, source = null) {
  if (!record || record.ended) return;
  const hands = state.hands ?? [state.handTiles, ...state.npcHands.slice(1)];
  record.frames.push(JSON.parse(JSON.stringify({
    ms: Date.now() - record.started, action, actor, tile, source, hands,
    exposed: state.exposed, discards: state.discards, remaining: state.deckRemaining,
    ting: state.firstTurnTing ?? state.npcFirstTurnTing, dice: state.dice,
    candidates: state.pendingGangDraw?.tiles,
  })));
}

export function finishReplay(record, state, result) {
  if (!record || record.ended) return;
  const { winnerIndex, winnerIndexes, zhaHu, settlementReference, winTile, winWasDiscard } = result;
  frame(record, state, zhaHu ? 'falseHu' : winnerIndex < 0 ? 'drawGame' : 'hu',
    zhaHu?.playerIndex ?? winnerIndex, winTile);
  Object.assign(record, {
    ended: Date.now(), winners: winnerIndexes ?? (winnerIndex < 0 ? [] : [winnerIndex]),
    changes: state.players.map((p, i) => p.score - record.initial[i]),
    falseHu: zhaHu?.playerIndex, winTile, winWasDiscard,
    settlement: settlementReference ?? zhaHu,
  });
  return record;
}

export function summary({ id, mode, roundNumber, ended, names, changes, winners, falseHu, settlement }) {
  return { id, mode, roundNumber, ended, names, changes, winners, falseHu, huType: settlement?.huType };
}

// Only the requesting seat's voluntary discards. Never expose future frames or private opponents' tiles.
export function samples(record, seat) {
  return record.frames.flatMap((f, step) => {
    if (f.actor !== seat || f.action !== 'discard' || f.source !== 'human') return [];
    const prev = record.frames[step - 1];
    const hand = prev.hands[seat];
    if (!hand.includes(f.tile) || new Set(hand).size < 2) return [];
    return [{
      version: 1, round: record.id, step, mode: record.mode, options: record.options,
      seat, dealer: record.dealerIndex, wang: record.wangTile, di: record.diTile,
      hand, choices: [...new Set(hand)], remaining: prev.remaining, ting: prev.ting,
      discards: prev.discards, exposed: prev.exposed.map((groups, i) =>
        groups.map(g => i !== seat && g.type === 'angang' ? { type: 'angang' } : g)),
      action: 'discard', tile: f.tile, reward: record.changes[seat],
    }];
  });
}
