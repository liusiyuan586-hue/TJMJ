import assert from 'node:assert/strict';
import { GameRoom } from '../GameRoom.js';

const messages = [[], [], [], []];
const room = new GameRoom('TEST', () => {}, {
  gangDrawCount: 3,
  roundCount: 8,
  zhaNiao: false,
  dealerMode: 'winner',
});

room.players = messages.map((queue, index) => ({
  name: `P${index}`,
  avatar: '1.表情包',
  score: 0,
  ready: false,
  connected: true,
  ws: { readyState: 1, send: data => queue.push(JSON.parse(data)) },
}));
room.state = 'PLAYING';
room.wallTiles = Array.from({ length: 108 }, (_, index) => 11 + (index % 9));
room.deckRemaining = 108;
room.drawCursor = 0;
room.hands = [
  [11, 12, 13, 14, 15, 16, 17, 18, 19, 21],
  [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24],
  [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24],
  [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24],
];

room.startGangDraw(0, 'angang');
assert.equal(room.pendingGangDraw.tiles.length, 3, '应按房间设置开出三张牌');
assert.equal(room.pendingGangDraw.currentPlayer, 0, '开杠者应最先选择');
assert.equal(messages[0].at(-1).type, 'gang_draw_prompt');

for (let player = 0; player < 4; player++) room.handleGangDrawChoice(player, null);

assert.equal(room.pendingGangDraw, null, '四家放弃后应结束候选流程');
assert.equal(room.discards.filter(item => item.gangDraw).length, 3, '候选牌应进入展示牌堆');
assert.equal(room.currentPlayerIndex, 1, '无人胡牌后应进入开杠者下家回合');
assert.equal(room.options.roundCount, 8, '房间局数设置应保留');

const customRoom = new GameRoom('CUSTOM', () => {}, {
  roundCount: 20,
  reconnect: false,
  birdCount: 2,
  multiHu: true,
  luxurySevenPairs: true,
});
assert.equal(customRoom.options.roundCount, 20, '应支持1至100局的自定义局数');
assert.equal(customRoom.options.reconnect, false, '应保留断线重连开关');
assert.equal(customRoom.options.birdCount, 2);
assert.equal(customRoom.options.multiHu, true);
assert.equal(customRoom.options.luxurySevenPairs, true);

console.log('gang-flow.test: ok');
