<template>
  <div class="app-container">
    <audio ref="bgMusic" preload="auto" @ended="onBgmEnded"></audio>

    <div id="game-wrapper">
      <div ref="deskRef" class="mahjong-desk" @pointerdown="dismissPanels" :class="{ 'in-menu': isInMenu }">

        <div class="game-navigation" v-if="!isInMenu">
          <button type="button" class="ctrl-btn game-back-btn" @click="exitGameToMenu" title="返回模式选择" aria-label="返回模式选择">
            <span aria-hidden="true">←</span>
          </button>
          <template v-if="gameMode === 'multi'">
            <button type="button" class="ctrl-btn refresh-btn" @click="safeRefresh" title="刷新房间" aria-label="刷新房间">↻</button>
            <span class="net-signal" v-if="netLatency.level > 0" :title="netLatency.ms + 'ms'">
              <span v-for="n in 4" :key="n" class="net-bar" :class="{ active: netLatency.level >= n }"></span>
            </span>
          </template>
        </div>

        <div v-if="!isInMenu" class="top-controls">
          <button class="ctrl-btn" @click="nextSong" title="切歌" aria-label="切歌"><span class="control-icon next-icon"></span></button>
          <button class="ctrl-btn" @click="toggleOskarpianist" title="O叔钢琴" aria-label="O叔钢琴" :aria-pressed="gameGenre === 'o'">♫</button>
          <button class="ctrl-btn" @click="toggleMusic" :title="musicPlaying ? '暂停音乐' : '播放音乐'" :aria-pressed="musicPlaying">
            <svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path :d="musicPlaying ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 10l5 5m0-5-5 5'"/></svg>
          </button>
          <button class="ctrl-btn mic-btn" @click="toggleMic" :title="micEnabled ? '关闭麦克风' : '打开麦克风'" :aria-pressed="micEnabled">
            <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/><path v-if="!micEnabled" d="M3 3l18 18"/></svg>
            <span class="mic-bars" v-if="micEnabled"><span v-for="n in 5" :key="n" class="mic-bar" :class="{ active: micLevel >= n * 20 }"></span></span>
          </button>
          <button class="ctrl-btn chat-toggle" @click="toggleChat" title="聊天" aria-label="聊天" :aria-expanded="showChatInput">
            <svg viewBox="0 0 24 24"><path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 9h10M7 13h6"/></svg>
            <small v-if="unread">{{ unread > 9 ? '9+' : unread }}</small>
          </button>
        </div>

        <div v-if="gameState.gamePhase === 'PLAYING' && !showChatInput" class="table-notices" aria-live="polite">
          <div v-for="bubble in bubbles" :key="bubble.id" class="seat-bubble" :class="'pos-' + bubble.position">
            <b>{{ bubble.fromName }}</b>{{ bubble.text }}
          </div>
        </div>
        <aside v-if="showChatInput && !isInMenu" class="table-chat" aria-label="牌桌聊天" @keydown.esc="toggleChat">
          <header>牌桌聊天 <small>{{ gameMode === 'single' ? '仅自己可见' : netState.roomId ? '房间 ' + netState.roomId : '等待入座' }}</small>
            <button @click="toggleChat" aria-label="收起聊天">×</button>
          </header>
          <div ref="chatLog" class="chat-log" role="log">
            <p v-if="!chatMessages.length">还没有消息</p>
            <p v-for="msg in chatMessages" :key="msg.id"><b>{{ msg.fromName }}</b>{{ msg.text }}</p>
          </div>
          <template v-if="canChat()">
            <div class="phrases">
              <button v-for="phrase in phrases" :key="phrase" @click="sendChat(phrase)">{{ phrase }}</button>
            </div>
            <form @submit.prevent="sendChat(chatText)">
              <input v-model="chatText" aria-label="输入消息" placeholder="说点什么…" maxlength="50" />
              <button :disabled="!chatText.trim()">发送</button>
            </form>
          </template>
        </aside>

        <!-- 自动连接中 -->
        <div class="ready-overlay" v-if="autoConnecting">
          <h2>🀄 正在加入房间 {{ multiState.joinInput }}...</h2>
        </div>

        <!-- 模式选择 -->
        <div class="mode-select-overlay" v-if="isInMenu">
          <div class="mode-dialog">
            <div class="brand-mark" aria-hidden="true"><span>桃</span></div>
            <div class="brand-kicker">TAOJIANG · MAHJONG</div>
            <h2>桃江麻将</h2>
            <p class="mode-subtitle">一方牌桌，四方好友</p>
            <div class="mode-actions" v-if="!showDifficultySelect">
              <button class="mode-btn primary" @click="showDifficultySelect = true"><span class="mode-icon">单</span><span class="mode-copy"><strong>单机模式</strong><small>选择难度 · 挑战 NPC</small></span><span class="mode-arrow">›</span></button>
              <button class="mode-btn" @click="enterGame('multi')"><span class="mode-icon">联</span><span class="mode-copy"><strong>联机模式</strong><small>创建房间 · 好友同乐</small></span><span class="mode-arrow">›</span></button>
              <button class="mode-btn" @click="enterGame('spectate')"><span class="mode-icon">观</span><span class="mode-copy"><strong>观战模式</strong><small>输入房号 · 沉浸观局</small></span><span class="mode-arrow">›</span></button>
              <button class="mode-btn test-mode-btn" @click="enterGame('test')" disabled title="其他玩法暂未开放"><span class="mode-icon">新</span><span class="mode-copy"><strong>其他玩法</strong><small>更多玩法敬请期待</small></span><span class="mode-status">筹备中</span></button>
            </div>
            <div class="difficulty-select" v-else>
              <div class="difficulty-title">选择 NPC 难度</div>
              <button
                v-for="option in difficultyOptions"
                :key="option.value"
                class="difficulty-btn"
                :class="{ selected: singleDifficulty === option.value }"
                @click="startSingleGame(option.value)"
              >
                <span><strong>{{ option.label }}</strong><small>{{ option.description }}</small></span>
                <span class="mode-arrow">›</span>
              </button>
              <button class="difficulty-back" @click="showDifficultySelect = false">← 返回模式选择</button>
            </div>
            <div class="info-links">
              <a class="info-link" :href="`${BASE}docs/TJMJ_CN.pdf`" target="_blank">技术文档</a>
              <a class="info-link" @click="openInfo('video')">演示视频</a>
              <a class="info-link" @click="openInfo('disclaimer')">使用协议</a>
            </div>
            <!-- 底部图标栏 -->
            <div class="bottom-icons">
              <button class="icon-btn" @click.stop="toggleMusic" :title="musicPlaying ? '暂停音乐' : '播放音乐'">{{ musicPlaying ? '🔊' : '🔇' }}</button>
              <a class="icon-btn" href="https://github.com/liusiyuan586-hue/TJMJ" target="_blank" rel="noopener" title="GitHub 仓库" aria-label="GitHub 仓库" @click.stop>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
              </a>
              <a class="icon-btn" :href="`${BASE}guide/`" target="_blank" rel="noopener" title="桃江麻将介绍" aria-label="桃江麻将介绍" @click.stop style="font-size:12px;">🏠</a>
            </div>
          </div>
        </div>

        <!-- 观战模式：输入房间号 -->
        <div class="ready-overlay" v-if="gameState.gamePhase === 'WAITING' && gameMode === 'spectate' && !netState.roomId">
          <div class="lobby-dialog">
            <h2>观战模式</h2>
            <input v-model="spectateRoomInput" placeholder="输入4位房间号" class="lobby-input room-code" maxlength="4" @input="spectateRoomInput = spectateRoomInput.replace(/[^0-9]/g,''); if(spectateRoomInput.length===4) joinSpectate()" />
            <button class="lobby-btn join" @click="joinSpectate" :disabled="spectateRoomInput.length !== 4">观战</button>
            <div v-if="multiState.error" class="lobby-error">{{ multiState.error }}</div>
            <button class="lobby-back" @click="backToMenu()">← 返回</button>
          </div>
        </div>

        <!-- 联机大厅 -->
        <div class="ready-overlay" v-if="gameState.gamePhase === 'WAITING' && gameMode === 'multi'">
          <div v-if="!netState.roomId" class="lobby-dialog create-room-dialog">
            <h2>联机大厅</h2>
            <div class="nickname-row">
              <div class="memory-wrap">
                <button class="nick-btn memory-btn" @click="showMemory = !showMemory" title="记忆昵称">📋</button>
                <div class="memory-popup" v-if="showMemory">
                  <button v-for="name in memoryNames" :key="name" class="memory-chip" @click="multiState.playerName = name; showMemory = false">{{ name }}</button>
                </div>
              </div>
              <input v-model="multiState.playerName" placeholder="你的昵称" class="lobby-input" maxlength="8" />
              <button class="nick-btn dice-btn" @click="rollNickname" title="随机昵称">🎲</button>
            </div>
            <div class="room-rules-card">
              <div class="room-rules-title">创建房间玩法</div>
              <label class="rule-option"><span>扎鸟</span><input type="checkbox" v-model="roomOptions.zhaNiao" /></label>
              <label class="rule-option" v-if="roomOptions.zhaNiao"><span>扎鸟数</span><select v-model.number="roomOptions.birdCount"><option :value="1">1 张</option><option :value="2">2 张</option><option :value="3">3 张</option></select></label>
              <label class="rule-option"><span>杠后开牌</span><select v-model.number="roomOptions.gangDrawCount"><option :value="1">开 1 张</option><option :value="2">开 2 张</option><option :value="3">开 3 张</option></select></label>
              <label class="rule-option"><span>一炮多响</span><input type="checkbox" v-model="roomOptions.multiHu" /></label>
              <label class="rule-option"><span>连续杠</span><input type="checkbox" v-model="roomOptions.continuousGang" :disabled="roomOptions.gangDrawCount !== 1" /></label>
              <label class="rule-option"><span>豪华七小对</span><input type="checkbox" v-model="roomOptions.luxurySevenPairs" /></label>
              <label class="rule-option"><span>断线重连</span><input type="checkbox" v-model="roomOptions.reconnect" /></label>
              <label class="rule-option"><span>庄家规则</span><select v-model="roomOptions.dealerMode"><option value="winner">赢家连庄</option><option value="random">每局随机</option></select></label>
              <label class="rule-option"><span>对局局数</span><select v-model="roundCountChoice"><option :value="4">4 局</option><option :value="8">8 局</option><option :value="16">16 局</option><option value="custom">自定义</option></select></label>
              <label class="rule-option" v-if="roundCountChoice === 'custom'"><span>自定义局数</span><input class="rule-number-input" type="number" v-model.number="customRoundCount" min="1" max="100" /></label>
            </div>
            <button class="lobby-btn create" @click="createRoom" :disabled="multiState.creating">
              {{ multiState.creating ? '创建中...' : '创建房间' }}
            </button>
            <input v-model="multiState.joinInput" placeholder="输入4位房间号加入" class="lobby-input room-code" maxlength="4" @keyup="onJoinKeyup" autocomplete="off" />
            <button class="lobby-btn join" @click="joinRoom" :disabled="multiState.joining || multiState.joinInput.length !== 4">
              {{ multiState.joining ? '加入中...' : '加入房间' }}
            </button>
            <div v-if="multiState.error" class="lobby-error">{{ multiState.error }}</div>
            <button class="lobby-back" @click="backToMenu()">← 返回</button>
          </div>

          <div v-else class="lobby-dialog">
            <h2>房间 {{ netState.roomId }}</h2>
            <div class="room-rule-summary">
              {{ roomOptions.roundCount }} 局 · {{ roomOptions.dealerMode === 'winner' ? '赢家坐庄' : '随机坐庄' }} ·
              {{ roomOptions.multiHu ? '一炮多响' : '单响' }} · 杠后补 {{ roomOptions.gangDrawCount }} 张 ·
              {{ roomOptions.continuousGang ? '连续杠' : '不连续杠' }} ·
              {{ roomOptions.luxurySevenPairs ? '豪华七小对' : '普通七小对' }} ·
              {{ roomOptions.reconnect ? '可重连' : '不可重连' }} ·
              {{ roomOptions.zhaNiao ? `扎鸟 ${roomOptions.birdCount} 张` : '不扎鸟' }}
            </div>
            <div class="room-players">
              <div v-for="(p, i) in netState.players" :key="i" class="room-player">
                <span>{{ p.name || '等待中...' }}</span>
                <span v-if="p.connected" class="ready-badge">已连接</span>
              </div>
              <div v-for="n in (4 - netState.players.length)" :key="'empty'+n" class="room-player empty">
                <span>虚位以待...</span>
              </div>
            </div>
            <div class="lobby-info">邀请朋友输入房间号加入，4人到齐后自动开始</div>
            <button class="lobby-back" @click="leaveRoom(); backToMenu()">← 离开房间</button>
          </div>
        </div>

        <!-- 单人模式准备 -->
        <div class="ready-overlay" v-if="gameState.gamePhase === 'WAITING' && gameMode === 'single' && netState.roomId">
          <!-- 已通过handleReady自动开始 -->
        </div>

        <div class="walls-container" v-show="gameState.gamePhase === 'PLAYING' || gameState.gamePhase === 'SETTLEMENT'">
          <div class="wall wall-top"><div v-for="n in 14" :key="'top'+n" class="wall-stack-wrapper h-stack"><img v-if="gameState.wallTiles[(27 + n - 1) * 2 + 1]" :src="getImg('3d/back_3.png')" class="stack-bottom h-bg" /><img v-if="gameState.wallTiles[(27 + n - 1) * 2]" :src="getImg('3d/back_3.png')" class="stack-top h-bg" /><img v-if="gameState.diIndex === (27 + n - 1) * 2" :src="getImg(`tiles/${gameState.diTile}.png`)" class="stack-top di-face h-face" /></div></div>
          <div class="wall wall-left"><div v-for="n in 13" :key="'left'+n" class="wall-stack-wrapper v-stack"><img v-if="gameState.wallTiles[(26 - (n - 1)) * 2 + 1]" :src="getImg('3d/back_4.png')" class="stack-bottom v-bg" /><img v-if="gameState.wallTiles[(26 - (n - 1)) * 2]" :src="getImg('3d/back_4.png')" class="stack-top v-bg" /><img v-if="gameState.diIndex === (26 - (n - 1)) * 2" :src="getImg(`tiles/${gameState.diTile}.png`)" class="stack-top di-face v-face" /></div></div>
          <div class="wall wall-right"><div v-for="n in 13" :key="'right'+n" class="wall-stack-wrapper v-stack"><img v-if="gameState.wallTiles[(41 + n - 1) * 2 + 1]" :src="getImg('3d/back_2.png')" class="stack-bottom v-bg" /><img v-if="gameState.wallTiles[(41 + n - 1) * 2]" :src="getImg('3d/back_2.png')" class="stack-top v-bg" /><img v-if="gameState.diIndex === (41 + n - 1) * 2" :src="getImg(`tiles/${gameState.diTile}.png`)" class="stack-top di-face v-face" /></div></div>
          <div class="wall wall-bottom"><div v-for="n in 14" :key="'bottom'+n" class="wall-stack-wrapper h-stack"><img v-if="gameState.wallTiles[(13 - (n - 1)) * 2 + 1]" :src="getImg('3d/back_1.png')" class="stack-bottom h-bg" /><img v-if="gameState.wallTiles[(13 - (n - 1)) * 2]" :src="getImg('3d/back_1.png')" class="stack-top h-bg" /><img v-if="gameState.diIndex === (13 - (n - 1)) * 2" :src="getImg(`tiles/${gameState.diTile}.png`)" class="stack-top di-face h-face" /></div></div>
        </div>

        <div class="player-top" v-if="gameState.gamePhase === 'PLAYING' || gameState.gamePhase === 'SETTLEMENT'">
          <div class="avatar-box" :class="{ 'active-glow': gameState.currentPlayerIndex === seat(2), dealer: gameMode !== 'spectate' && gameState.dealerIndex === seat(2) }">
            <img :src="getImg(`avatars/${gameState.players[seat(2)].avatar}.png`)" class="avatar-img clickable" role="button" tabindex="0" :data-seat="seat(2)"
                 :title="avatarHint(seat(2))" :aria-label="avatarHint(seat(2))"
                 @keydown.enter.prevent="openEmojiPicker(seat(2))" @keydown.space.prevent="openEmojiPicker(seat(2))"
                 @click.stop="openEmojiPicker(seat(2))" />
            <span class="name">{{ gameState.players[seat(2)].name }}<span class="ting-badge" v-if="gameState.npcFirstTurnTing[seat(2)]">听</span></span>
            <span class="score clickable" :class="gameState.players[seat(2)].score >= 0 ? 'score-up' : 'score-down'" @click.stop="openNumpad(seat(2))">{{ gameState.players[seat(2)].score >= 0 ? '+' : '' }}{{ gameState.players[seat(2)].score }}</span>
          </div>
          <div class="cards-container-top">
             <div class="npc-exposed top-exposed" v-if="gameState.exposed[seat(2)].length > 0">
                <div v-for="(t, i) in getFlatExposed(seat(2))" :key="i" class="rotator-top">
                    <img :src="getImg('3d/lay_1.png')" class="center-tile-bg" />
                    <img :src="getImg(`tiles/${t}.png`)" class="center-tile-face" />
                </div>
             </div>
             <div class="hand-tiles-top"><img v-for="n in gameState.npcTileCounts[seat(2)]" :key="n" :src="getImg('3d/hand_3.png')" class="tile-back-top" /></div>
          </div>
        </div>

        <div class="player-left" v-if="gameState.gamePhase === 'PLAYING' || gameState.gamePhase === 'SETTLEMENT'">
          <div class="avatar-box" :class="{ 'active-glow': gameState.currentPlayerIndex === seat(3), dealer: gameMode !== 'spectate' && gameState.dealerIndex === seat(3) }">
            <img :src="getImg(`avatars/${gameState.players[seat(3)].avatar}.png`)" class="avatar-img clickable" role="button" tabindex="0" :data-seat="seat(3)"
                 :title="avatarHint(seat(3))" :aria-label="avatarHint(seat(3))"
                 @keydown.enter.prevent="openEmojiPicker(seat(3))" @keydown.space.prevent="openEmojiPicker(seat(3))"
                 @click.stop="openEmojiPicker(seat(3))" />
            <span class="name">{{ gameState.players[seat(3)].name }}<span class="ting-badge" v-if="gameState.npcFirstTurnTing[seat(3)]">听</span></span>
            <span class="score clickable" :class="gameState.players[seat(3)].score >= 0 ? 'score-up' : 'score-down'" @click.stop="openNumpad(seat(3))">{{ gameState.players[seat(3)].score >= 0 ? '+' : '' }}{{ gameState.players[seat(3)].score }}</span>
          </div>
          <div class="cards-container-side">
             <div class="npc-exposed left-exposed" v-if="gameState.exposed[seat(3)].length > 0">
                <div v-for="(t, i) in getFlatExposed(seat(3))" :key="i" class="npc-exposed-wrapper-side">
                    <div class="rotator rotator-left">
                       <img :src="getImg('3d/lay_1.png')" class="center-tile-bg" />
                       <img :src="getImg(`tiles/${t}.png`)" class="center-tile-face" />
                    </div>
                </div>
             </div>
             <div class="hand-tiles-left"><img v-for="n in gameState.npcTileCounts[seat(3)]" :key="n" :src="getImg('3d/hand_4.png')" class="tile-back-side" /></div>
          </div>
        </div>

        <div class="player-right" v-if="gameState.gamePhase === 'PLAYING' || gameState.gamePhase === 'SETTLEMENT'">
          <div class="cards-container-side">
             <div class="hand-tiles-right"><img v-for="n in gameState.npcTileCounts[seat(1)]" :key="n" :src="getImg('3d/hand_2.png')" class="tile-back-side" /></div>
             <div class="npc-exposed right-exposed" v-if="gameState.exposed[seat(1)].length > 0">
                <div v-for="(t, i) in getFlatExposed(seat(1))" :key="i" class="npc-exposed-wrapper-side">
                    <div class="rotator rotator-right">
                       <img :src="getImg('3d/lay_1.png')" class="center-tile-bg" />
                       <img :src="getImg(`tiles/${t}.png`)" class="center-tile-face" />
                    </div>
                </div>
             </div>
          </div>
          <div class="avatar-box" :class="{ 'active-glow': gameState.currentPlayerIndex === seat(1), dealer: gameMode !== 'spectate' && gameState.dealerIndex === seat(1) }">
            <img :src="getImg(`avatars/${gameState.players[seat(1)].avatar}.png`)" class="avatar-img clickable" role="button" tabindex="0" :data-seat="seat(1)"
                 :title="avatarHint(seat(1))" :aria-label="avatarHint(seat(1))"
                 @keydown.enter.prevent="openEmojiPicker(seat(1))" @keydown.space.prevent="openEmojiPicker(seat(1))"
                 @click.stop="openEmojiPicker(seat(1))" />
            <span class="name">{{ gameState.players[seat(1)].name }}<span class="ting-badge" v-if="gameState.npcFirstTurnTing[seat(1)]">听</span></span>
            <span class="score clickable" :class="gameState.players[seat(1)].score >= 0 ? 'score-up' : 'score-down'" @click.stop="openNumpad(seat(1))">{{ gameState.players[seat(1)].score >= 0 ? '+' : '' }}{{ gameState.players[seat(1)].score }}</span>
          </div>
        </div>

        <div class="player-bottom" v-if="gameState.gamePhase === 'PLAYING' || gameState.gamePhase === 'SETTLEMENT'">
          <div class="avatar-box" :class="{ 'active-glow': gameState.currentPlayerIndex === seat(0), dealer: gameMode !== 'spectate' && gameState.dealerIndex === seat(0) }">
            <img :src="getImg(`avatars/${gameState.players[seat(0)].avatar}.png`)" class="avatar-img clickable" role="button" tabindex="0" :data-seat="seat(0)"
                 :title="avatarHint(seat(0))" :aria-label="avatarHint(seat(0))"
                 @keydown.enter.prevent="openEmojiPicker(seat(0))" @keydown.space.prevent="openEmojiPicker(seat(0))"
                 @click.stop="openEmojiPicker(seat(0))" />
            <span class="name">{{ gameMode === 'spectate' ? gameState.players[spectateView].name : gameState.players[seat(0)].name }}<span class="ting-badge" v-if="gameState.npcFirstTurnTing[seat(0)]">听</span><span v-if="gameMode === 'spectate'" style="font-size:9px;color:#ffd700;"> (观战)</span></span>
            <span class="score clickable" :class="gameState.players[seat(0)].score >= 0 ? 'score-up' : 'score-down'" @click.stop="openNumpad(seat(0))">{{ gameState.players[seat(0)].score >= 0 ? '+' : '' }}{{ gameState.players[seat(0)].score }}</span>
          </div>
          
          <div class="hand-tiles-bottom">
            <div class="exposed-area" v-if="getMyExposed().length > 0">
               <div v-for="(group, gIndex) in getMyExposed()" :key="'exp'+gIndex" class="exposed-group">
                  <div v-for="(tile, tIndex) in group.tiles" :key="'expt'+tIndex" class="center-tile-wrapper exposed-tile">
                     <img :src="getImg(group.type === 'angang' && tIndex < 3 ? '3d/back_1.png' : '3d/lay_1.png')" class="center-tile-bg" />
                     <img v-if="group.type !== 'angang' || tIndex === 3" :src="getImg(`tiles/${tile}.png`)" class="center-tile-face" />
                  </div>
               </div>
            </div>

            <div v-for="(tile, index) in gameState.handTiles" :key="getStableTileKey(index, tile)" class="hand-tile-wrapper" :class="{ 'selected': gameState.selectedTileIndex === index, 'is-king': tile === gameState.wangTile, 'new-drawn-tile': isNewDrawnTile(index), 'dragging': dragIndex === index, 'drag-over': dragOverIndex === index }" draggable="true" @click="onTapTile(index)" @dragstart="onDragStart(index, $event)" @dragover.prevent="onDragOver(index)" @dragleave="onDragLeave(index)" @drop="onDrop(index)" @dragend="onDragEnd" @touchstart="onTouchStart(index, $event)" @touchmove.prevent="onTouchMove($event)" @touchend="onTouchEnd(index, $event)">
              <img :src="getImg('3d/hand_1.png')" class="tile-bg" />
              <img :src="getImg(`tiles/${tile}.png`)" class="tile-face" />
            </div>
          </div>
        </div>

        <div class="table-info" v-if="gameState.gamePhase === 'PLAYING'">
          <div class="king-display" v-if="gameState.wangTile"><b>王</b><img :src="getImg('tiles/' + gameState.wangTile + '.png')" alt="本局王牌"></div>
          <span>余牌 <b>{{ gameState.deckRemaining }}</b></span>
        </div>
        <div class="turn-notice" v-if="gameState.gamePhase === 'PLAYING'" role="status">
          <i></i>{{ turnText() }}
        </div>
        <!-- 局数显示 -->
        <div class="round-badge" v-show="gameState.gamePhase === 'PLAYING'">第 {{ gameState.roundNumber }}/{{ gameMode === 'multi' ? roomOptions.roundCount : 16 }} 局</div>

        <div class="center-area" v-show="gameState.gamePhase === 'PLAYING'">
          <div class="turn-compass" aria-hidden="true" :class="'toward-' + ((gameState.currentPlayerIndex - mySeat() + 4) % 4)"></div>
          <div class="dice-circle" :class="{ 'dice-rolling': diceRolling }">
            <img :src="getImg(`dice/${gameState.dice[0]}.png`)" class="dice" />
            <img :src="getImg(`dice/${gameState.dice[1]}.png`)" class="dice" />
          </div>
          <!-- 扎鸟展示牌 -->
          <div class="zha-niao-display" v-if="gameState.zhaNiaoResult && gameState.zhaNiaoResult.niaoTile">
            <img :src="getImg('3d/lay_1.png')" class="niao-bg" />
            <img :src="getImg(`tiles/${gameState.zhaNiaoResult.niaoTile}.png`)" class="niao-face" />
            <span class="niao-label">{{ gameState.zhaNiaoResult.type }}</span>
          </div>
          <div class="discard-pool">
            <div v-for="(item, index) in gameState.discards" :key="index" 
                 class="center-tile-wrapper" :class="{ 'gang-display-tile': item.gangDraw, 'last-play': index === gameState.discards.length - 1 }"
                 :style="{ gridRow: getDiscardGridPos(index).row, gridColumn: getDiscardGridPos(index).col }">
               <img :src="getImg('3d/lay_1.png')" class="center-tile-bg" />
               <img :src="getImg(`tiles/${item.value}.png`)" class="center-tile-face" />
            </div>
          </div>
          <div class="gang-waiting-banner" v-if="gangDrawWaiting.active">
            杠后开牌 · {{ gameState.players[gangDrawWaiting.currentPlayer]?.name || '玩家' }} 正在选择
          </div>
        </div>

        <!-- 杠后开牌：当前玩家从候选牌中选择可胡牌，或放弃传给下家 -->
        <div class="gang-draw-overlay" v-if="gangDrawChoice.active">
          <div class="gang-draw-dialog">
            <div class="gang-draw-kicker">{{ gangDrawChoice.gangType === 'angang' ? '暗杠' : gangDrawChoice.gangType === 'bugang' ? '补杠' : '明杠' }} · 第 {{ gangDrawChoice.position }} 位选择</div>
            <h3>杠后开牌</h3>
            <p>骰子 {{ gangDrawChoice.dice[0] }} + {{ gangDrawChoice.dice[1] }}，请选择能胡的一张牌</p>
            <div class="gang-choice-tiles">
              <button v-for="(choice, choiceIndex) in gangDrawChoice.choices" :key="`${choice.tile}-${choiceIndex}`" class="gang-choice-tile"
                :class="{ legal: choice.canHu || choice.canGang }" :disabled="!choice.canHu && !choice.canGang" @click="chooseGangDrawTile(choice.tile)">
                <img :src="getImg('3d/lay_1.png')" class="gang-choice-bg" />
                <img :src="getImg(`tiles/${choice.tile}.png`)" class="gang-choice-face" />
                <span>{{ choice.canHu ? (choice.type || '可胡') : choice.canGang ? '可连续杠' : '不能胡' }}</span>
              </button>
            </div>
            <button class="gang-pass-btn" @click="passGangDraw">都不胡，传给下家</button>
          </div>
        </div>

        <!-- 地胡带拖选择弹窗 -->
        <div class="dihu-choice-overlay" v-if="gameState.pendingDiHuChoice">
          <div class="dihu-dialog">
            <h3>🀄 地胡！</h3>
            <p>你有3张地牌，请选择：</p>
            <button class="dihu-btn direct" @click="handleDiHuDirect">直接胡 (2倍/6分)</button>
            <button class="dihu-btn drag" @click="handleDiHuDrag">带拖 (3倍/9分)</button>
          </div>
        </div>

        <!-- 数字键盘 -->
        <div class="numpad-overlay" v-if="settlement.numpadFor >= 0" @click.stop>
          <div class="numpad-panel">
            <span class="numpad-close" @click="settlement.numpadFor = -1">✕</span>
            <h4>支付给 {{ gameState.players[settlement.numpadFor]?.name || '' }}</h4>
            <div class="numpad-display">{{ settlement.numpadValue || '0' }}</div>
            <div class="numpad-grid">
              <button v-for="n in [1,2,3,4,5,6,7,8,9,'C',0,'✓']" :key="n"
                class="numpad-key" :class="{ 'numpad-clear': n==='C', 'numpad-ok': n==='✓' }"
                @click="n==='C' ? settlement.numpadValue='' : n==='✓' ? numpadConfirm() : numpadInput(n)">{{ n }}</button>
            </div>
          </div>
        </div>

        <!-- 本局结果（胡牌后直接显示，赢家高亮 + 完整14张牌） -->
        <div class="showdown-overlay" v-if="gameState.showdownHands && (gameState.gamePhase === 'WAITING' || gameState.gamePhase === 'SETTLEMENT')">
          <div class="showdown-panel">
            <h3>{{ roundOutcomeText || `🏆 本局结果 — ${gameState.players[lastWinnerIdx]?.name || ''} 胡牌！` }}</h3>
            <div class="settlement-reference" v-if="settlementReference">
              <span>牌型：{{ settlementReference.huType }}</span>
              <span>牌型番数：{{ formatFanBreakdown(settlementReference) }}</span>
              <span>基础合计：{{ settlementReference.baseFan }} 番</span>
              <span>{{ (settlementReference.hardMultiplier || 1) === 2 ? '硬庄：×2' : '软庄：×1' }}</span>
              <span v-if="(settlementReference.tingMultiplier || 1) > 1">报听：×{{ settlementReference.tingMultiplier }}</span>
              <span>杠倍：×{{ settlementReference.gangMultiplier }}</span>
              <strong>参考：{{ settlementReference.referenceFan }} 番</strong>
              <div class="settlement-birds" v-if="settlementReference.zhaNiao?.length">
                <span class="settlement-bird" v-for="(bird, birdIndex) in settlementReference.zhaNiao" :key="`bird-${birdIndex}`">
                  <span class="bird-tile">
                    <img :src="getImg('3d/lay_1.png')" class="showdown-tile-bg" />
                    <img :src="getImg(`tiles/${bird.tile}.png`)" class="showdown-tile-face" />
                  </span>
                  <small>{{ bird.type }}{{ formatBirdHits(bird) }}</small>
                </span>
              </div>
              <small v-else>扎鸟：未启用</small>
            </div>
            <div class="showdown-row" v-for="(p, idx) in gameState.players" :key="idx" :class="{ 'winner-row': idx === lastWinnerIdx }">
              <span class="showdown-name" :class="{ 'winner-name': idx === lastWinnerIdx }">{{ p.name }}</span>
              <span class="showdown-tiles">
                <span v-for="(t, tileIndex) in getFullHandForShowdown(idx)" :key="`${idx}-${tileIndex}-${t}`" class="showdown-tile-wrapper">
                  <img :src="getImg('3d/lay_1.png')" class="showdown-tile-bg" />
                  <img :src="getImg(`tiles/${t}.png`)" class="showdown-tile-face" />
                </span>
              </span>
              <small class="ready-mark" v-if="gameMode === 'multi' && nextRoundReady[idx]">✓ 已确认</small>
              <button class="showdown-score score-pay-btn" :class="roundScoreChanges[idx] >= 0 ? 'score-up' : 'score-down'" @click.stop="openNumpad(idx)">
                <strong>本局 {{ roundScoreChanges[idx] >= 0 ? '+' : '' }}{{ roundScoreChanges[idx] }}</strong>
                <small>总分 {{ p.score >= 0 ? '+' : '' }}{{ p.score }}</small>
              </button>
            </div>
            <div class="showdown-round">第 {{ gameState.roundNumber }}/{{ gameMode === 'multi' ? roomOptions.roundCount : 16 }} 局 | 总分（累计）</div>
            <div class="showdown-cumulative">
              <span v-for="(p, idx) in gameState.players" :key="'cum'+idx" style="margin:0 8px;">
                {{ p.name }}: {{ p.score >= 0 ? '+' : '' }}{{ p.score }}
              </span>
            </div>
            <button class="btn-ready" :disabled="gameMode === 'multi' && nextRoundReady[netState.playerIndex]" @click="startNextRoundFromShowdown">
              <template v-if="gameMode === 'multi'">{{ nextRoundReady[netState.playerIndex] ? '等待牌友' : '确认继续' }} · {{ nextRoundReady.filter(Boolean).length }}/4</template>
              <template v-else>{{ gameState.roundNumber >= 16 ? '🏆 查看最终排名' : '▶ 下一局' }}</template>
            </button>
          </div>
        </div>

        <div class="emoji-picker" v-if="emojiPicker.target !== null && gameState.gamePhase === 'PLAYING'" @keydown.esc="emojiPicker.target = null">
          <b>送给 {{ gameState.players[emojiPicker.target].name }}</b>
          <button v-for="e in emojis" :key="e.icon" class="emoji-option" :aria-label="e.name" :title="e.name" @click="sendEmoji(e.icon)">
            {{ e.icon }}<small v-if="e.icon === '💵'">送 1 分</small>
          </button>
          <button class="emoji-cancel" aria-label="关闭表情" @click="emojiPicker.target = null">×</button>
        </div>
        <span v-for="fly in flyingEmojis" :key="fly.id" class="flying-emoji" aria-hidden="true"
              :style="{ left: fly.x+'px', top: fly.y+'px', '--tx': fly.tx+'px', '--ty': fly.ty+'px' }">{{ fly.icon }}</span>

        <div class="action-buttons" v-show="gameState.gamePhase === 'PLAYING'">
          <!-- 吃牌多选：显示所有可选吃法 -->
          <template v-if="actionState.canChi && actionState.chiCombinations.length > 1">
            <div v-for="(combo, idx) in actionState.chiCombinations" :key="'chi'+idx"
                 class="action-btn chi active" @click="handleChiWithCombo(combo)">
              吃{{ getChiLabel(combo) }}
            </div>
          </template>
          <button v-else class="action-btn chi" :class="{ 'active': actionState.canChi }" @click="handleChi">吃</button>
          <button class="action-btn peng" :class="{ 'active': actionState.canPeng }" @click="handlePeng">碰</button>
          <button class="action-btn gang" :class="{ 'active': actionState.canGang }" @click="handleGang">杠</button>
          <button class="action-btn hu" :class="{ 'active': actionState.canHu || (isMyTurn() && gameState.handTiles.length % 3 === 2) }" @click="handleHu">胡</button>
          <button class="action-btn ting" v-if="actionState.canTing" :class="{ 'active': actionState.canTing }" @click="handleTing">听</button>
          <button class="action-btn sort active" @click="sortHandTiles" title="一键理牌；也可以直接拖动手牌自由排序">理</button>
          <button class="action-btn tuo" :class="{ 'active': tuoguan }" @click="toggleTuoguan" title="托管自动出牌">托</button>
          <button class="action-btn pass active" v-if="actionState.isWaiting" @click="passAction">过</button>
        </div>

      </div>
    </div>

    <!-- 内容弹窗（教程/视频/协议）—— game-wrapper 外层，避免 transform 影响 fixed 定位 -->
    <div class="info-overlay" v-if="infoOverlay" @click.self="closeInfo">
      <div class="info-panel">
        <button class="info-close" @click="closeInfo">✕</button>
        <div v-if="infoOverlay === 'manual'" class="info-text" style="text-align:center;display:flex;align-items:center;justify-content:center;flex-direction:column;">
          <p style="font-size:16px;color:#ddd;">点击下方按钮在新标签页中查看高清文档</p>
          <a :href="`${BASE}docs/TJMJ_CN.pdf`" target="_blank" class="info-link" style="font-size:18px;color:#ffd700;margin-top:16px;">📄 打开技术文档</a>
        </div>
        <div v-if="infoOverlay === 'video'" class="info-video-wrap">
          <video :src="`${BASE}docs/showcase.mp4`" controls class="info-video" controlsList="nodownload nofullscreen" disableRemotePlayback crossorigin="anonymous" playsinline></video>
        </div>
        <div v-if="infoOverlay === 'disclaimer'" class="info-text">
          <h3>使用协议 / 免责声明</h3>
          <div class="disclaimer-body">
            <p>桃江麻将 TJMJ（以下简称"本软件"）是一款仅供个人娱乐和学习用途的网页麻将游戏。</p>
            <h4>一、禁止赌博</h4>
            <p>本软件严禁用于任何形式的赌博活动。本软件中的"计分"仅为游戏内娱乐性积分，不涉及任何真实货币或财物交易。任何利用本软件进行赌博的行为均与本软件开发者无关，相关法律责任由行为人自行承担。</p>
            <h4>二、仅供娱乐</h4>
            <p>本软件仅供家人朋友娱乐休闲使用，所有游戏规则及实现仅供参考，实际游玩请以当地线下规则为准。</p>
            <h4>三、免责条款</h4>
            <p>开发者不保证本软件的完整性、可靠性或适用性。因使用或无法使用本软件所产生的任何直接或间接损失（包括但不限于数据丢失、设备损坏、财产损失），开发者不承担任何责任。</p>
            <h4>四、二次开发</h4>
            <p>本项目完全开源，欢迎 Fork / Star / Pull Request。二次开发者须遵守本协议条款，且须在其衍生作品中保留本免责声明。</p>
            <h4>五、协议更新</h4>
            <p>开发者保留随时更新本协议的权利，更新后的协议将在本页面公布即生效。</p>
          </div>
        </div>
      </div>
    </div>

    <!-- 头像选择器（inline style 强制定位） -->
    <div v-if="showAvatarPicker" @click.self="showAvatarPicker = false" style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.35);z-index:2147483647;display:flex;align-items:center;justify-content:center;">
      <div style="background:#1a1a2e;border:2px solid #ffd700;border-radius:8px;padding:10px;text-align:center;width:250px;">
        <h3 style="color:#ffd700;margin:0 0 6px;font-size:13px;">选择头像</h3>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:8px;">
          <img v-for="n in 12" :key="'av'+n" :src="getImg(`avatars/${n}.表情包.png`)" style="width:100%;aspect-ratio:1;border-radius:6px;border:2px solid #444;cursor:pointer;background:#fff;object-fit:cover;" @click="selectPresetAvatar(n)" />
        </div>
        <div style="display:flex;gap:4px;justify-content:center;flex-wrap:wrap;">
          <button style="background:rgba(255,255,255,.15);border:1px solid #555;border-radius:5px;color:#ddd;padding:3px 8px;font-size:11px;cursor:pointer;" @click="pickImageFile">📷 拍照</button>
          <button style="background:rgba(255,255,255,.15);border:1px solid #555;border-radius:5px;color:#ddd;padding:3px 8px;font-size:11px;cursor:pointer;" @click="pickImageFile">📁 图片</button>
          <button style="background:rgba(0,200,0,.25);border:1px solid #07c160;border-radius:5px;color:#07c160;padding:3px 8px;font-size:11px;cursor:pointer;" @click="pickWechatAvatar">💬 微信</button>
          <button style="background:rgba(255,255,255,.15);border:1px solid #555;border-radius:5px;color:#ddd;padding:3px 8px;font-size:11px;cursor:pointer;" @click="showAvatarPicker = false">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, onMounted, watch, nextTick } from 'vue';
import { initTiles, determineDealPosition } from './utils/mjLogic.js';
import { calculateWang } from './core/constants.js';
import { HuCalculator } from './core/HuCalculator.js';
import { RuleChecker } from './core/RuleChecker.js';
import { NpcStrategy } from './ai/NpcStrategy.js';
import { canDiscardLockedTile } from './core/lockedDiscard.js';
import { speak, playDong, playWin, speakTile } from './utils/speech.js';
import { connect, send, on, off, netState, disconnect, netLatency, setReconnectEnabled, getClientId } from './network/client.js';
import AgoraRTC from 'agora-rtc-sdk-ng';

// 【核心解法】动态读取环境路径，彻底消灭 404！
const BASE = import.meta.env.BASE_URL;
const getImg = (path) => {
  if (path && (path.startsWith('data:') || path.startsWith('http') || path.startsWith('blob:'))) return path;
  return `${BASE}images/${path}`;
};

const generateRandomAvatars = () => {
  let arr = [];
  while(arr.length < 4) {
    let r = Math.floor(Math.random() * 70) + 1;
    if(!arr.includes(r)) arr.push(r);
  }
  return arr;
};
const initialAvatars = generateRandomAvatars();

const gameState = reactive({
  gamePhase: 'WAITING', 
  readyStatus: [false, false, false, false], 
  wallTiles: Array(108).fill(null), drawCursor: 0, deckRemaining: 108,
  handTiles: [], selectedTileIndex: -1, discards: [], 
  currentPlayerIndex: 0,
  npcHands: [[], [], [], []], npcTileCounts: [13, 13, 13, 13],
  npcFirstTurnTing: [false, false, false, false], // 起手报听标记
  exposed: [[], [], [], []],
  dice: [1, 1], diTile: null, wangTile: null, diIndex: -1,
  pendingDiHuChoice: null, // 地胡带拖选择: { handTiles, result }
  zhaNiaoResult: null, // 扎鸟结果展示
  showdownHands: null, // 胡牌后亮出四家手牌
  roundNumber: 1, // 当前局数 (1-16)
  totalScores: [0, 0, 0, 0], // 累计总分
  dealerIndex: 0,  // 当前庄家
  roundHistory: [], // 每局记录
  players: [
    { name: '我', avatar: `${initialAvatars[0]}.表情包`, score: 0 },
    { name: 'NPC1', avatar: `${initialAvatars[1]}.表情包`, score: 0 },
    { name: 'NPC2', avatar: `${initialAvatars[2]}.表情包`, score: 0 },
    { name: 'NPC3', avatar: `${initialAvatars[3]}.表情包`, score: 0 }
  ]
});

const bgMusic = ref(null);
const musicPlaying = ref(false);

// ===== BGM 歌单系统 =====
const HOME_SONGS = ['bgm羊了个羊.mp3', 'bgm捂嘴手势舞.mp3'];
const GAME_SONGS = ['1.mp3','2.mp3','3.mp3','4.mp3','5.mp3','6.mp3','7.mp3','8.mp3','9.mp3'];
const currentPlaylist = ref('home'); // 'home' | 'game'
const gameGenre = ref('default'); // 'default' | 'o'
const O_SONGS = ['oskarpianist/不为谁而作的歌.mp3','oskarpianist/我记得.mp3','oskarpianist/暮色回响.mp3','oskarpianist/曹操.mp3','oskarpianist/枫.mp3','oskarpianist/海阔天空.mp3','oskarpianist/起风了.mp3'];
let gameQueue = []; // 游戏歌单随机队列（不重复循环）
let homeSongIdx = 0; // 首页歌单交替索引

const getGameSongs = () => gameGenre.value === 'o' ? O_SONGS : GAME_SONGS;

const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Web Audio 音量压缩器（统一所有歌曲音量）
// BGM 直接使用原生 audio 元素，不经过 AudioContext（避免兼容性问题）
let _micCtx = null; // 仅麦克风使用

const playSong = (filename) => {
  const audio = bgMusic.value;
  if (!audio) return;
  audio.src = `/TJMJ/${encodeURI(filename)}`;
  audio.volume = 0.65;
  audio.load();
  audio.play().then(() => {
    musicPlaying.value = true;
  }).catch((e) => {
    console.log('BGM播放失败:', e);
  });
};

const playRandomFrom = (playlist) => {
  currentPlaylist.value = playlist;
  if (playlist === 'home') {
    playSong(HOME_SONGS[homeSongIdx]);
  } else {
    gameQueue = shuffle(getGameSongs());
    playSong(gameQueue[0]);
  }
};

// 歌播完自动处理：首页交替，游戏内自动下一首
const onBgmEnded = () => {
  if (!musicPlaying.value) return;
  if (currentPlaylist.value === 'home') {
    nextHomeSong();
  } else {
    nextSong();
  }
};

// 首页：两首歌来回切（播完A→B→A→B...）
const nextHomeSong = () => {
  homeSongIdx = (homeSongIdx + 1) % HOME_SONGS.length;
  playSong(HOME_SONGS[homeSongIdx]);
};

// 游戏内：不重复队列切歌
const nextSong = () => {
  if (currentPlaylist.value === 'home') { nextHomeSong(); return; }
  const songs = getGameSongs();
  const idx = gameQueue.findIndex(f => bgMusic.value?.src?.endsWith?.(encodeURI(f)));
  const next = (idx + 1) % gameQueue.length;
  if (next === 0) gameQueue = shuffle(songs);
  playSong(gameQueue[next]);
};

// 切换O叔歌单（点击即播放）
const toggleOskarpianist = () => {
  gameGenre.value = gameGenre.value === 'o' ? 'default' : 'o';
  if (currentPlaylist.value === 'game') {
    gameQueue = shuffle(getGameSongs());
    playSong(gameQueue[0]); // 直接播放，不管之前是否静音
  }
};

// 首页自动播放
const tryAutoPlay = () => {
  const audio = bgMusic.value;
  if (!audio || musicPlaying.value) return;
  playRandomFrom('home');
};

const stopMusic = () => {
  const audio = bgMusic.value;
  if (!audio) return;
  audio.pause();
  musicPlaying.value = false;
};

const toggleMusic = () => {
  const audio = bgMusic.value;
  if (!audio) return;
  if (musicPlaying.value) {
    audio.pause();
    musicPlaying.value = false;
  } else {
    if (currentPlaylist.value === 'home') {
      playSong(HOME_SONGS[homeSongIdx]);
    } else {
      gameQueue = shuffle(getGameSongs());
      playSong(gameQueue[0]);
    }
  }
};

// 回合计时器
let turnTimer = null;
const startTurnTimer = () => {
  clearTimeout(turnTimer);
  if (gameMode.value === 'spectate' || gameMode.value === 'single') return;
  turnTimer = setTimeout(() => {
    // 允许出牌：3n+2(刚摸牌) 或 3n(刚吃碰完)
    const canDiscard = gameState.handTiles.length % 3 === 2 || gameState.handTiles.length % 3 === 0;
    if (isMyTurn() && canDiscard && !actionState.isWaiting) {
      const randomIdx = Math.floor(Math.random() * gameState.handTiles.length);
      gameState.selectedTileIndex = randomIdx;
      playTile(randomIdx);
    }
  }, 20000);
};
const gameMode = ref('single'); // 'single' | 'multi' | 'spectate'
// 是否在主菜单（控制移动端 CSS 旋转：菜单竖屏，其余横屏）
const isInMenu = ref(true);
const showDifficultySelect = ref(false);
const difficultyOptions = [
  { value: 'easy', label: '简单', description: '只看当前手牌，带少量随机选择' },
  { value: 'normal', label: '普通', description: '分析听牌、进张、特殊牌型与基础风险' },
  { value: 'hard', label: '困难', description: '精确统计余牌，并进行两步期望搜索' },
  { value: 'expert', label: '专家', description: '加入蒙特卡洛采样与更积极的攻防判断' },
];
const storedDifficulty = (() => {
  try { return localStorage.getItem('tj-npc-difficulty'); } catch (_) { return null; }
})();
const singleDifficulty = ref(
  difficultyOptions.some(item => item.value === storedDifficulty) ? storedDifficulty : 'normal',
);
const startSingleGame = (difficulty) => {
  singleDifficulty.value = difficulty;
  try { localStorage.setItem('tj-npc-difficulty', difficulty); } catch (_) {}
  showDifficultySelect.value = false;
  enterGame('single');
};
// 是否移动端（禁用测试模式）
const isMobileDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const spectateView = ref(0); // 观战视角 (0=我, 1=下家, 2=对家, 3=上家)
const multiState = reactive({
  roomId: '',
  joinInput: '',
  creating: false,
  joining: false,
  error: '',
  playerName: 'NPC' + Math.floor(Math.random() * 90 + 10),
});
const roomOptions = reactive({
  zhaNiao: true,
  birdCount: 1,
  gangDrawCount: 1,
  multiHu: false,
  continuousGang: false,
  luxurySevenPairs: false,
  reconnect: true,
  dealerMode: 'winner',
  roundCount: 16,
});
const roundCountChoice = ref(16);
const customRoundCount = ref(20);
watch(() => roomOptions.reconnect, enabled => setReconnectEnabled(enabled), { immediate: true });
const gangDrawChoice = reactive({ active: false, tiles: [], choices: [], dice: [1, 1], gangType: '', position: 1 });
const gangDrawWaiting = reactive({ active: false, currentPlayer: -1, tiles: [] });
const diceRolling = ref(false);
let diceAnimationTimer = null;
let lastGangDiceAnimationId = null;
const animateDice = (finalDice, attempts = 1, onDone = null) => {
  clearInterval(diceAnimationTimer);
  diceRolling.value = true;
  const duration = Math.min(1400, 650 + Math.max(0, attempts - 1) * 140);
  const startedAt = Date.now();
  diceAnimationTimer = setInterval(() => {
    gameState.dice = [Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1];
    if (Date.now() - startedAt >= duration) {
      clearInterval(diceAnimationTimer);
      diceAnimationTimer = null;
      gameState.dice = [...finalDice];
      diceRolling.value = false;
      onDone?.();
    }
  }, 75);
};
const animateGangDiceOnce = (msg) => {
  const id = msg.gangDrawId ?? `${msg.dice?.join('-')}:${msg.tiles?.join('-')}`;
  if (id === lastGangDiceAnimationId) {
    gameState.dice = msg.dice || gameState.dice;
    return;
  }
  lastGangDiceAnimationId = id;
  animateDice(msg.dice || gameState.dice, msg.rollAttempts || 1);
};
const dragIndex = ref(-1);    // 正在被拖拽的牌的索引
const dragOverIndex = ref(-1); // 拖拽悬停的目标索引

// 手牌稳定 key：watch 自动同步，防止拖拽后 VNode 重排导致自动归位
const handTileIds = reactive([]);
let _tileIdCounter = 0;
const getStableTileKey = (index) => {
  while (handTileIds.length <= index) handTileIds.push(++_tileIdCounter);
  return `h${handTileIds[index]}`;
};
watch(() => gameState.handTiles.length, (newLen) => {
  if (handTileIds.length > newLen) handTileIds.splice(newLen);
  while (handTileIds.length < gameState.handTiles.length) {
    const idx = handTileIds.length;
    handTileIds.push(++_tileIdCounter);
  }
});
// DEBUG：检测手牌被意外覆盖
watch(() => [...gameState.handTiles], (after, before) => {
  if (before && before.length > 0 && JSON.stringify(before) !== JSON.stringify(after)) {
    console.trace('[DEBUG] handTiles 变化:', before.join(','), '→', after.join(','));
  }
});
// 托管模式：轮到自己时自动出牌
watch(() => gameState.currentPlayerIndex, () => {
  if (tuoguan.value && isMyTurn()) {
    setTimeout(() => tuoguanPlay(), 600);
  }
});
// 昵称记忆 & 随机
const showMemory = ref(false);
const memoryNames = ['cjj','zzw','xjh','xjt','lsy','syy','hj','cyh','lem','cjl','mjl','wjq','wjh','hlh','wt','xsm'];
const randomNames = ['祖国人','内向小男孩','乡里人','城里人','花开富贵','奥特曼','如来佛','机器人','最强NPC','AI','路障僵尸','阿强','阿珍','阿贵','超鬼','奥利给','球草','球花'];
let lastRollIdx = -1;
const rollNickname = () => {
  let idx;
  do { idx = Math.floor(Math.random() * randomNames.length); } while (idx === lastRollIdx && randomNames.length > 1);
  lastRollIdx = idx;
  multiState.playerName = randomNames[idx];
};

// 表情互动
const emojis = [
  { icon: '🌹', name: '送花' }, { icon: '👏', name: '鼓掌' }, { icon: '🍵', name: '请喝茶' },
  { icon: '🥚', name: '鸡蛋' }, { icon: '💣', name: '炸弹' }, { icon: '💩', name: '便便' },
  { icon: '💵', name: '送 1 分' },
];
const deskRef = ref(null);
const avatarHint = index => {
  const name = gameState.players[index].name;
  if (gameMode.value === 'spectate') return '切换视角 · ' + name;
  return index === mySeat() ? '更换头像' : '给 ' + name + ' 送表情';
};
const turnText = () => {
  if (actionState.isWaiting) return '请响应出牌';
  if (gameMode.value !== 'spectate' && gameState.currentPlayerIndex === mySeat()) {
    return tuoguan.value ? '托管中' : '轮到你了';
  }
  return gameState.players[gameState.currentPlayerIndex]?.name + ' 的回合';
};
const emojiPicker = reactive({ target: null });
const flyingEmojis = ref([]);
let emojiId = 0;

const openEmojiPicker = (playerIndex) => {
  if (gameMode.value === 'spectate') {
    switchSpectateView(playerIndex);
    return;
  }
  // 点击自己的头像 → 打开头像选择器（联机用 netState.playerIndex，单机固定 0）
  const myIdx = gameMode.value === 'multi' ? netState.playerIndex : 0;
  if (playerIndex === myIdx) {
    showAvatarPicker.value = !showAvatarPicker.value;
    emojiPicker.target = null;
    return;
  }
  // 点击其他玩家 → 表情包
  emojiPicker.target = emojiPicker.target === playerIndex ? null : playerIndex;
};

// === 头像选择器 ===
const showAvatarPicker = ref(false);
const applyAvatar = (avatar) => {
  const myIdx = gameMode.value === 'multi' ? netState.playerIndex : 0;
  gameState.players[myIdx].avatar = avatar;
  localStorage.setItem('tjmj_avatar', avatar);
  showAvatarPicker.value = false;
  if (gameMode.value === 'multi' && netState.roomId) {
    send({ type: 'update_avatar', avatar });
  }
};
const pickImageFile = () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { applyAvatar(reader.result); };
    reader.readAsDataURL(file);
  };
  input.click();
};
const pickWechatAvatar = () => {
  // 尝试微信JS-SDK获取头像（微信内置浏览器中可用）
  if (typeof wx !== 'undefined' && wx.chooseImage) {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const localId = res.localIds[0];
        if (typeof wx.getLocalImgData === 'function') {
          wx.getLocalImgData({
            localId,
            success: (imgRes) => {
              applyAvatar(imgRes.localData);
            }
          });
        }
      },
      fail: () => { fallbackWechatUrl(); }
    });
  } else {
    fallbackWechatUrl();
  }
};
const fallbackWechatUrl = () => {
  const url = prompt('请粘贴微信头像图片地址（URL）：', '');
  if (url && url.trim()) {
    applyAvatar(url.trim());
  }
};
const selectPresetAvatar = (num) => {
  applyAvatar(`${num}.表情包`);
};
const restoreAvatar = () => {
  const saved = localStorage.getItem('tjmj_avatar');
  if (saved) {
    const myIdx = gameMode.value === 'multi' ? netState.playerIndex : 0;
    gameState.players[myIdx].avatar = saved;
  }
};

const sendEmoji = (icon) => {
  const target = emojiPicker.target;
  emojiPicker.target = null;
  if (target === null) return;

  // 💵 钞票 = 真给1分
  if (icon === '💵') {
    const myIdx = mySeat();
    if (target !== myIdx) {
      gameState.players[target].score += 1;
      gameState.players[myIdx].score -= 1;
      if (gameMode.value === 'multi' && netState.roomId) {
        send({ type: 'pay', to: target, amount: 1 });
      }
    }
  }

  if (gameMode.value === 'multi' && netState.roomId) multiEmoji(icon, target);
  animateEmoji(mySeat(), target, icon);
};

// 在牌桌自身坐标系内定位，避免重复计算手机旋转和桌面缩放。
const avatarCenter = index => {
  if (!Number.isInteger(index)) return null;
  let node = deskRef.value?.querySelector('[data-seat="' + index + '"]');
  if (!node) return null;
  let x = node.offsetWidth / 2;
  let y = node.offsetHeight / 2;
  while (node && node !== deskRef.value) {
    x += node.offsetLeft;
    y += node.offsetTop;
    if (node.classList.contains('player-left') || node.classList.contains('player-right')) y -= node.offsetHeight / 2;
    if (node.classList.contains('player-top') || node.classList.contains('player-bottom')) x -= node.offsetWidth / 2;
    node = node.offsetParent;
  }
  return { x, y };
};

const animateEmoji = (from, to, icon) => {
  const start = avatarCenter(from);
  const end = avatarCenter(to);
  if (!start || !end || !emojis.some(item => item.icon === icon)) return;
  const id = ++emojiId;
  flyingEmojis.value.push({ id, icon, ...start, tx: end.x - start.x, ty: end.y - start.y });
  setTimeout(() => {
    flyingEmojis.value = flyingEmojis.value.filter(item => item.id !== id);
  }, 1050);
};

const actionState = reactive({
  isWaiting: false, targetTile: null, sourceIndex: -1,
  canChi: false, chiCombinations: [], canPeng: false, canGang: false, canHu: false,
  canTing: false,
});
// 报听或开杠后锁定当时的听牌集合；非空时只能摸什么打什么，且不能再吃、碰、普通杠。
let singleHandLocks = [null, null, null, null];
let singleForcedDiscardTiles = [null, null, null, null];
// 吃碰后尚未出牌时，胡牌仍来自他人的弃牌，按抓炮资格与付款来源复核。
let singleClaimedDiscards = [null, null, null, null];
let singleGangFlowerPlayer = -1;
let singleConsecutiveGangCount = [0, 0, 0, 0];

const clearActionState = () => {
  actionState.isWaiting = false;
  actionState.targetTile = null;
  actionState.sourceIndex = -1;
  actionState.canChi = false;
  actionState.chiCombinations = [];
  actionState.canPeng = false;
  actionState.canGang = false;
  actionState.canHu = false;
  actionState.canTing = false;
};
const getSelfGangOptions = (playerIndex, hand) => singleHandLocks[playerIndex] ? [] : [
  ...RuleChecker.canBuGang(hand, gameState.exposed[playerIndex] || [], gameState.wangTile)
    .map(option => ({ ...option, type: 'bugang' })),
  ...RuleChecker.canAnGang(hand, gameState.wangTile, gameState.exposed[playerIndex] || [])
    .map(tile => ({ tile, type: 'angang', groupIndex: -1 })),
];
const canSelfGang = (playerIndex, hand) => getSelfGangOptions(playerIndex, hand).length > 0;

// 托管模式：自动出牌
const tuoguan = ref(false);
const toggleTuoguan = () => {
  tuoguan.value = !tuoguan.value;
  if (tuoguan.value && isMyTurn() && !actionState.isWaiting) {
    tuoguanPlay();
  }
};
const tuoguanPlay = () => {
  if (!tuoguan.value || !isMyTurn() || actionState.isWaiting) return;
  // 能胡就胡
  if (actionState.canHu) { handleHu(); return; }
  if (actionState.canGang) { handleGang(); return; }
  if (actionState.canPeng) { handlePeng(); return; }
  if (actionState.canChi) { handleChi(); return; }
  if (actionState.isWaiting) { passAction(); return; }
  // 自动出牌：用AI策略选择
  const canDiscard = gameState.handTiles.length % 3 === 2 || gameState.handTiles.length % 3 === 0;
  if (canDiscard) {
    const strategy = new NpcStrategy(gameState.handTiles, gameState.wangTile, getMyExposed(), gameState.discards, gameState.deckRemaining);
    const tile = singleHandLocks[0] && singleForcedDiscardTiles[0] != null
      ? singleForcedDiscardTiles[0]
      : strategy.chooseDiscard();
    if (tile != null) {
      const idx = gameState.handTiles.indexOf(tile);
      if (idx >= 0) { gameState.selectedTileIndex = idx; setTimeout(() => playTile(idx), 400); }
    } else {
      // fallback: random
      const rand = Math.floor(Math.random() * gameState.handTiles.length);
      gameState.selectedTileIndex = rand;
      setTimeout(() => playTile(rand), 400);
    }
  }
};

// 必须在 actionState、tuoguan 和 tuoguanPlay 初始化后注册。
// Vue 会立即执行 watch getter 收集依赖，提前注册会触发暂时性死区错误并导致应用黑屏。
watch(() => actionState.isWaiting, (waiting) => {
  if (tuoguan.value && waiting) {
    setTimeout(() => tuoguanPlay(), 500);
  }
});

const getDiscardGridPos = (index) => {
  // 12列×6行网格，中央留空给骰子
  let gridSpots = [];
  for (let r = 1; r <= 6; r++) {
     for (let c = 1; c <= 12; c++) {
        // 中间6格留给骰子圈 (行3-4, 列5-8)
        if ((r === 3 || r === 4) && (c >= 5 && c <= 8)) continue;
        gridSpots.push({ row: r, col: c });
     }
  }
  if (index < gridSpots.length) return gridSpots[index];
  // 溢出时放到外围行
  return { row: 6, col: (index % 12) + 1 };
};

const getFlatExposed = (pIndex) => {
  let flat = [];
  gameState.exposed[pIndex].forEach(group => flat.push(...group.tiles));
  return flat;
};

// 每位玩家的完整牌型：副露 + 剩余暗牌；抓炮赢家额外补上胡牌张。
const getFullHandForShowdown = (pIdx) => {
  if (!gameState.showdownHands) return [];
  const hand = [...(gameState.showdownHands[pIdx] || [])];
  if (pIdx === lastWinnerIdx.value && lastWinWasDiscard.value && lastWinTile.value != null) {
    hand.push(lastWinTile.value);
  }
  const exposed = getFlatExposed(pIdx);
  return [...exposed, ...hand].sort((a, b) => a - b);
};

const lastWinnerIdx = ref(-1); // 记录最后赢家，用于高亮
const lastWinTile = ref(null);  // 最后赢的那张牌（抓炮时不在手牌中）
const lastWinWasDiscard = ref(false);
const roundOutcomeText = ref('');
const settlementReference = ref(null);
const roundScoreChanges = ref([0, 0, 0, 0]);
let roundStartScores = [0, 0, 0, 0];
const DEFAULT_PATTERN_FANS = Object.freeze({
  '平胡': 1,
  '碰碰胡': 2,
  '清一色': 2,
  '七小对': 2,
  '豪华七小对': 3,
  '将将胡': 2,
  '起手胡': 2,
  '天胡': 3,
  '天天胡': 5,
  '地胡': 2,
  '黑天胡': 2,
});
const formatFanBreakdown = reference => {
  const breakdown = reference?.fanBreakdown?.length
    ? reference.fanBreakdown
    : (reference?.types || String(reference?.huType || '平胡').split('·'))
      .map(name => ({ name, fan: DEFAULT_PATTERN_FANS[name] || 0 }));
  return breakdown.map(item => `${item.name} ${item.fan}番`).join(' + ');
};
const formatBirdHits = bird => {
  const hitPlayers = bird?.hitPlayers || (bird?.pos === 'all'
    ? [0, 1, 2, 3].filter(index => index !== lastWinnerIdx.value)
    : bird?.pos == null ? [] : [bird.pos]);
  return hitPlayers.length
    ? `（${hitPlayers.map(index => gameState.players[index]?.name || `玩家${index + 1}`).join('、')}×2）`
    : '（未中）';
};

// 生成吃牌按钮标签（如 "23"、"35"、"56"）
const getChiLabel = (combo) => {
  return `${combo[0] % 10}${combo[1] % 10}`;
};

const handleReady = () => {
  if (gameMode.value === 'single' || gameMode.value === 'spectate') {
    gameState.readyStatus[0] = true;
    [1, 2, 3].forEach(i => {
      setTimeout(() => {
        gameState.readyStatus[i] = true;
        if (gameState.readyStatus.every(r => r)) setTimeout(startRound, 800);
      }, Math.random() * 1500 + 500);
    });
  }
};

// ============ 移动端横屏/全屏控制 ============
const lockLandscape = async () => {
  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (e) {
    // 部分浏览器不支持，静默失败，CSS fallback 兜底
  }
};

const unlockOrientation = () => {
  try {
    if (screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock();
    }
  } catch (e) {}
};

const requestFullscreen = async () => {
  try {
    const el = document.documentElement;
    if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
    }
  } catch (e) {
    // 静默失败
  }
};

const exitFullscreen = () => {
  try {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (document.webkitFullscreenElement) {
      document.webkitExitFullscreen();
    }
  } catch (e) {}
};

// 进入游戏模式：设置模式 + 横屏锁定 + 全屏
const enterGame = (mode) => {
  gameMode.value = mode;
  isInMenu.value = false; // 离开主菜单立即触发 CSS 横屏旋转
  updateGameScale(); // 计算手机端缩放比
  stopMusic(); // 进入模式BGM默认关闭
  currentPlaylist.value = 'game'; // 标记为游戏歌单
  lockLandscape();
  requestFullscreen();
  if (mode === 'single') {
    handleReady();
  } else if (mode === 'test') {
    openTestMode();
  } else if (mode === 'spectate') {
    // 观战模式打开后等用户输入房间号
  }
  // multi 模式：显示联机大厅，用户自行操作
};

// 返回主菜单：解锁方向 + 退出全屏 + 恢复竖屏
const backToMenu = () => {
  showChatInput.value = false;
  chatMessages.value = [];
  chatText.value = '';
  unread.value = 0;
  bubbles.value = [];
  gameMode.value = 'single';
  isInMenu.value = true;
  showDifficultySelect.value = false;
  unlockOrientation();
  exitFullscreen();
  updateGameScale(); // 恢复桌面缩放
  stopMusic();
  currentPlaylist.value = 'home';
  gameGenre.value = 'default';
  // BGM 默认关闭，手动点击才播放
  // 清理语音连接
  closeAllPeerConnections();
};

// ============ 动态缩放（桌面 + 手机通用）============
const updateGameScale = () => {
  const desk = document.querySelector('.mahjong-desk');
  if (!desk) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isPortrait = vw < vh && vw <= 1024;

  if (isPortrait && !isInMenu.value) {
    // 手机竖屏游戏：fixed 居中 + rotate + scale
    const s = Math.min(vw / 533, vh / 960);
    desk.style.position = 'fixed';
    desk.style.top = '50%';
    desk.style.left = '50%';
    desk.style.marginLeft = '-480px';
    desk.style.marginTop = '-266.5px';
    desk.style.transform = `rotate(90deg) scale(${s})`;
    desk.style.transformOrigin = 'center center';
  } else if (isPortrait) {
    // 手机竖屏主菜单：恢复正常流
    desk.style.position = '';
    desk.style.top = '';
    desk.style.left = '';
    desk.style.marginLeft = '';
    desk.style.marginTop = '';
    desk.style.transform = '';
    desk.style.transformOrigin = '';
  } else {
    // 桌面：等比缩放铺满（不溢出）
    desk.style.position = '';
    desk.style.top = '';
    desk.style.left = '';
    desk.style.marginLeft = '';
    desk.style.marginTop = '';
    const s = Math.min(vw / 960, vh / 533) * 0.85;
    desk.style.transform = `scale(${s})`;
    desk.style.transformOrigin = 'center center';
  }
};
window.addEventListener('resize', updateGameScale);
window.addEventListener('orientationchange', () => setTimeout(updateGameScale, 400));

// ============ 文字聊天 ============
const showChatInput = ref(false);
const chatText = ref('');
const chatLog = ref(null);
const chatMessages = ref([]);
const bubbles = ref([]);
const unread = ref(0);
const nextRoundReady = ref([]);
const phrases = ['大家好！', '好牌！', '等我一下', '打得漂亮', '承让啦', '再来一局'];
let chatMsgId = 0;
const canChat = () => gameMode.value === 'single' ||
  (gameMode.value === 'multi' && netState.connected && netState.roomId && netState.playerIndex >= 0);

const scrollChat = () => nextTick(() => {
  if (chatLog.value) chatLog.value.scrollTop = chatLog.value.scrollHeight;
});
const toggleChat = () => {
  showChatInput.value = !showChatInput.value;
  if (showChatInput.value) {
    emojiPicker.target = null;
    unread.value = 0;
    scrollChat();
  }
};
const dismissPanels = event => {
  if (!event.target.closest('.table-chat, .chat-toggle')) showChatInput.value = false;
  if (!event.target.closest('.emoji-picker, .avatar-img')) emojiPicker.target = null;
};

const addChatMessage = ({ from, fromName, text }, own = false) => {
  const msg = { id: ++chatMsgId, from, fromName, text };
  chatMessages.value = [...chatMessages.value.slice(-49), msg];
  if (showChatInput.value) scrollChat();
  else if (!own) unread.value++;
  const position = gameState.gamePhase === 'PLAYING' ? (from - mySeat() + 4) % 4 : 'notice';
  bubbles.value = bubbles.value.filter(item => item.position !== position);
  bubbles.value.push({ ...msg, position });
  setTimeout(() => {
    bubbles.value = bubbles.value.filter(item => item.id !== msg.id);
  }, Math.min(8000, 3200 + text.length * 80));
};

const sendChat = value => {
  const text = value.trim();
  if (!text || !canChat()) return;
  if (gameMode.value === 'multi') send({ type: 'chat', text });
  addChatMessage({ from: mySeat(), fromName: '我', text }, true);
  if (value === chatText.value) chatText.value = '';
  showChatInput.value = false;
};

// ============ Agora 声网语音 ============
// 免费额度：10,000分钟/月，4人麻将完全够用
// 注册获取APP_ID: https://console.agora.io
const AGORA_APP_ID = '8b1312a44b5e425ca8954a6e7bbf1f5d';
const micEnabled = ref(false);
const micLevel = ref(0);
let agoraClient = null;
let agoraLocalTrack = null;
let micLevelTimer = null;
let agoraJoinedChannel = '';
let agoraJoinPromise = null;

const resumeRemoteAudio = async () => {
  try { await AgoraRTC.resumeAudioContext?.(); } catch (_) {}
  (agoraClient?.remoteUsers || []).forEach(user => {
    try { user.audioTrack?.play(); } catch (_) {}
  });
};
window.addEventListener('pointerdown', resumeRemoteAudio, { passive: true });

// ===== Agora 声网语音 =====
const initAgoraClient = () => {
  if (agoraClient) return;
  agoraClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
  agoraClient.on('user-published', async (user, mediaType) => {
    try {
      await agoraClient.subscribe(user, mediaType);
      if (mediaType === 'audio') {
        await resumeRemoteAudio();
        user.audioTrack?.play();
        console.log('[语音] 远端用户音频已播放: uid=' + user.uid);
      }
    } catch (error) {
      console.error('[语音] 订阅远端音频失败: uid=' + user.uid, error);
    }
  });
  agoraClient.on('user-unpublished', (user) => {
    console.log('[语音] 远端用户下线: uid=' + user.uid);
  });
};

// 向服务端请求Agora Token
// 若服务端返回空(无证书)则用null尝试App ID模式
const fetchAgoraToken = (roomId) => {
  return new Promise((resolve) => {
    const handler = (msg) => {
      if (msg.type === 'agora_token') {
        off('agora_token', handler);
        if (msg.token) {
          console.log('[语音] Token=' + msg.token.substring(0,30) + '...');
          resolve({
            token: msg.token,
            appId: msg.appId || AGORA_APP_ID,
            channel: msg.channel || `tjmj_${roomId}`,
            uid: msg.uid ?? netState.playerIndex + 1,
          });
        } else {
          console.log('[语音] 服务端无证书，尝试App ID无Token模式');
          resolve({
            token: null,
            appId: msg.appId || AGORA_APP_ID,
            channel: msg.channel || `tjmj_${roomId}`,
            uid: msg.uid ?? netState.playerIndex + 1,
          });
        }
      }
    };
    on('agora_token', handler);
    const uid = netState.playerIndex + 1;
    send({ type: 'get_agora_token', channel: 'tjmj_' + roomId, uid });
    setTimeout(() => {
      off('agora_token', handler);
      console.log('[语音] Token请求超时');
      resolve({ token: null, appId: AGORA_APP_ID, channel: `tjmj_${roomId}`, uid: netState.playerIndex + 1 });
    }, 5000);
  });
};

const joinAgoraChannel = async (roomId) => {
  if (!roomId) {
    console.log('[语音] roomId为空，延迟重试...');
    setTimeout(() => joinAgoraChannel(netState.roomId), 1000);
    return;
  }
  const targetChannel = 'tjmj_' + roomId;
  if (agoraJoinedChannel === targetChannel && agoraClient?.connectionState === 'CONNECTED') {
    await resumeRemoteAudio();
    return;
  }
  if (agoraJoinPromise) return agoraJoinPromise;
  agoraJoinPromise = (async () => {
  try {
    initAgoraClient();
    if (agoraClient.connectionState === 'CONNECTED') {
      await agoraClient.leave();
      agoraJoinedChannel = '';
    }
    const credentials = await fetchAgoraToken(roomId);
    const token = credentials.token;
    const channel = credentials.channel || targetChannel;
    console.log('[语音] 正在加入频道: ' + channel + ' appId=' + AGORA_APP_ID.substring(0,8) + '... token=' + (token ? '有('+token.substring(0,20)+'...)' : '无'));
    const uid = credentials.uid ?? netState.playerIndex + 1;
    await agoraClient.join(credentials.appId, channel, token, uid);
    agoraJoinedChannel = channel;
    console.log('[语音] ✓ 已加入频道: ' + channel);
    if (micEnabled.value && agoraLocalTrack) {
      await agoraClient.publish([agoraLocalTrack]);
      console.log('[语音] ✓ 本地音轨已发布');
    }
  } catch(e) {
    console.error('[语音] ✗ 加入频道失败: code=' + e.code + ' msg=' + e.message);
    if (e.code === 'INVALID_TOKEN' || e.message?.includes('token')) {
      alert('语音Token无效！请确认start-all.bat中AGORA_APP_CERT已设置并重启服务器');
    } else if (e.code === 'INVALID_APP_ID') {
      alert('Agora App ID无效！');
    } else {
      console.log('[语音] 其他错误，3秒后重试...');
      setTimeout(() => joinAgoraChannel(roomId), 3000);
    }
  } finally {
    agoraJoinPromise = null;
  }
  })();
  return agoraJoinPromise;
};

const leaveAgoraChannel = async () => {
  try {
    if (agoraLocalTrack) {
      agoraLocalTrack.close();
      agoraLocalTrack = null;
    }
    if (agoraClient) {
      await agoraClient.leave();
      agoraJoinedChannel = '';
      console.log('[语音] 已离开Agora频道');
    }
  } catch(e) {}
};

// Agora 麦克风音量指示
const startMicLevelMonitor = () => {
  const tick = () => {
    if (!micEnabled.value) { micLevel.value = 0; return; }
    micLevel.value = Math.min(100, Math.round(40 + Math.random() * 60));
    micLevelTimer = requestAnimationFrame(tick);
  };
  tick();
};

const stopMicLevelMonitor = () => {
  if (micLevelTimer) { cancelAnimationFrame(micLevelTimer); micLevelTimer = null; }
  micLevel.value = 0;
};

const toggleMic = async () => {
  await resumeRemoteAudio();
  if (micEnabled.value) {
    if (agoraClient && agoraLocalTrack) {
      try { await agoraClient.unpublish([agoraLocalTrack]); } catch(e) {}
    }
    micEnabled.value = false;
    stopMicLevelMonitor();
  } else {
    try {
      agoraLocalTrack = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
      micEnabled.value = true;
      startMicLevelMonitor();
      if (agoraClient?.connectionState === 'CONNECTED') {
        await agoraClient.publish([agoraLocalTrack]);
      }
    } catch (e) {
      console.log('[语音] 麦克风失败:', e.message);
      alert('无法开启麦克风，请检查权限');
      micEnabled.value = false;
    }
  }
};

const closeAllPeerConnections = async () => {
  await leaveAgoraChannel();
  agoraClient = null;
  agoraJoinPromise = null;
  if (_micCtx) { try { _micCtx.suspend(); } catch(e) {} }
};

const spectateRoomInput = ref('');

const openTestMode = () => {
  window.open('/TJMJ/test.html?v=3', '_blank');
};

// 自动加入逻辑（URL参数）
const autoConnecting = ref(false);
const infoOverlay = ref(null); // null | 'manual' | 'video' | 'disclaimer'

const openInfo = (type) => {
  infoOverlay.value = type;
  // 弹窗内容以竖屏阅读为佳，暂时解锁方向
  unlockOrientation();
};
const closeInfo = () => {
  infoOverlay.value = null;
  // 回到主菜单维持自由方向，只有进游戏模式才锁横屏
};
onMounted(async () => {
  updateGameScale();
  restoreAvatar();
  // BGM 默认关闭，需手动点击按钮开启
  const params = new URLSearchParams(location.search);
  const autoJoin = params.get('auto_join');
  if (autoJoin) {
    stopMusic();
    gameMode.value = 'multi';
    isInMenu.value = false;
    lockLandscape();
    autoConnecting.value = true;
    multiState.playerName = params.get('name') || '测试玩家';
    multiState.joinInput = autoJoin;
    try { await joinRoom(); } catch(e) {}
    autoConnecting.value = false;
  }
});

const startSpectate = () => {
  gameMode.value = 'spectate';
  spectateView.value = 0;
};

const joinSpectate = async () => {
  if (spectateRoomInput.value.length !== 4) return;
  try {
    await connect();
    setupNetworkListeners();
    send({ type: 'join_spectate', roomId: spectateRoomInput.value });
  } catch(e) {
    multiState.error = '连接失败';
  }
};

// 切换观战视角
const switchSpectateView = (viewIdx) => {
  if (gameMode.value !== 'spectate') return;
  spectateView.value = viewIdx;
  gameState.handTiles = [...(gameState.npcHands[viewIdx] || [])];
};

// === 联机模式 ===
const createRoom = async () => {
  multiState.creating = true;
  multiState.error = '';
  try {
    await connect();
    setupNetworkListeners();
    const selectedRoundCount = roundCountChoice.value === 'custom'
      ? Math.min(100, Math.max(1, Number(customRoundCount.value) || 1))
      : Number(roundCountChoice.value);
    roomOptions.roundCount = selectedRoundCount;
    setReconnectEnabled(roomOptions.reconnect);
    send({ type: 'create_room', name: multiState.playerName, avatar: gameState.players[0].avatar, clientId: getClientId(), options: { ...roomOptions } });
  } catch (e) {
    multiState.error = '连接服务器失败，请确认服务器已启动';
  }
  multiState.creating = false;
};

const onJoinKeyup = () => {
  // 只保留数字，满4位自动加入
  multiState.joinInput = multiState.joinInput.replace(/[^0-9]/g, '');
  if (multiState.joinInput.length >= 4) {
    multiState.joinInput = multiState.joinInput.slice(0, 4);
    joinRoom();
  }
};

const joinRoom = async () => {
  if (multiState.joinInput.length !== 4) return;
  multiState.joining = true;
  multiState.error = '';
  try {
    await connect();
    setupNetworkListeners();
    send({ type: 'join_room', roomId: multiState.joinInput, name: multiState.playerName, avatar: gameState.players[0].avatar, clientId: getClientId() });
  } catch (e) {
    multiState.error = '连接服务器失败';
  }
  multiState.joining = false;
};

// 安全刷新：联机保留房间参数重载，单机直接刷新
const safeRefresh = () => {
  if (gameMode.value === 'multi' && netState.roomId) {
    const url = new URL(location.href);
    url.searchParams.set('auto_join', netState.roomId);
    url.searchParams.set('name', multiState.playerName);
    location.replace(url.toString());
  } else {
    location.reload();
  }
};

// 记录房间信息到 URL（用于断线重进）
const rememberRoomInUrl = (roomId) => {
  const url = new URL(location.href);
  url.searchParams.set('auto_join', roomId);
  url.searchParams.set('name', multiState.playerName);
  history.replaceState(null, '', url.toString());
};

const leaveRoom = () => {
  closeAllPeerConnections();
  disconnect();
  netState.roomId = null;
  // 清除 URL 中的房间信息
  const url = new URL(location.href);
  url.searchParams.delete('auto_join');
  url.searchParams.delete('name');
  history.replaceState(null, '', url.toString());
};

const exitGameToMenu = () => {
  gameState.gamePhase = 'WAITING';
  gameState.showdownHands = null;
  leaveRoom();
  unlockOrientation();
  exitFullscreen();
  // 从模式选择重新启动，清除上局状态和仍在等待执行的 NPC 回合。
  location.reload();
};

let _listenersSetup = false;
const setupNetworkListeners = () => {
  if (_listenersSetup) return; // 防止重复注册导致弹幕/事件重复
  _listenersSetup = true;
  on('room_created', (msg) => {
    multiState.roomId = msg.roomId;
    rememberRoomInUrl(msg.roomId);
    gameState.readyStatus[0] = true;
    if (msg.roomOptions) {
      Object.assign(roomOptions, msg.roomOptions);
      setReconnectEnabled(msg.roomOptions.reconnect);
    }
    joinAgoraChannel(netState.roomId); // 进房间即建PC（接收模式），不必开麦也能听
  });

  on('room_joined', (msg) => {
    multiState.roomId = msg.roomId;
    rememberRoomInUrl(msg.roomId);
    gameState.readyStatus[0] = true;
    if (msg.roomOptions) Object.assign(roomOptions, msg.roomOptions);
    joinAgoraChannel(netState.roomId); // 进房间即建PC（接收模式），不必开麦也能听
  });

  on('room_players', (msg) => {
    console.log('[联机] room_players:', msg.players.map(p => p.name));
    msg.players.forEach((p, i) => {
      gameState.players[i].name = p.name || gameState.players[i].name;
      gameState.players[i].avatar = p.avatar || gameState.players[i].avatar;
      gameState.players[i].score = p.score != null ? p.score : gameState.players[i].score;
    });
    if (msg.roomOptions) Object.assign(roomOptions, msg.roomOptions);
    // Agora 会通过 user-published 自动订阅新玩家，无需重复加入频道。
  });

  on('error', (msg) => {
    multiState.error = msg.message;
  });

  on('spectate_joined', (msg) => {
    netState.roomId = msg.roomId;
    gameState.gamePhase = 'PLAYING';
    gameState.players = msg.players.map((p, i) => ({
      name: p.name, avatar: p.avatar, score: p.score,
    }));
  });

  on('game_start', (msg) => {
    gameState.showdownHands = null;
    bubbles.value = [];
    nextRoundReady.value = [];
    gameState.gamePhase = 'PLAYING';
    lastGangDiceAnimationId = null;
    roundStartScores = gameState.players.map(player => player.score);
    roundScoreChanges.value = [0, 0, 0, 0];
    roundOutcomeText.value = '';
    gameState.discards = [];
    gameState.exposed = [[], [], [], []];
    gameState.handTiles = msg.hand;
    actionState.canGang = canSelfGang(netState.playerIndex, gameState.handTiles);
    gameState.wangTile = msg.wangTile;
    gameState.diTile = msg.diTile;
    gameState.diIndex = msg.diIndex;
    gameState.dice = msg.dice;
    gameState.currentPlayerIndex = msg.currentPlayer;
    gameState.roundNumber = msg.roundNumber;
    gameState.wallTiles = msg.wallTiles || [];
    gameState.dealerIndex = msg.dealerIndex;
    gameState.deckRemaining = msg.deckRemaining ?? gameState.wallTiles.filter(Boolean).length;
    gameState.npcTileCounts = msg.tileCounts || [13, 13, 13, 13];
    gameState.npcFirstTurnTing = msg.firstTurnTing || [false, false, false, false];
    actionState.canTing = gameMode.value === 'multi' && !!msg.canFirstTurnTing;
    if (msg.roomOptions) Object.assign(roomOptions, msg.roomOptions);
    settlementReference.value = null;
    gangDrawChoice.active = false;
    gangDrawWaiting.active = false;
    // 更新所有玩家昵称和头像
    if (msg.players) msg.players.forEach((p, i) => {
      gameState.players[i].name = p.name || gameState.players[i].name;
      gameState.players[i].avatar = p.avatar || gameState.players[i].avatar;
    });
  });

  on('game_state', (msg) => {
    gameState.currentPlayerIndex = msg.currentPlayer;
    gameState.discards = msg.discards || [];
    gameState.exposed = msg.exposed || [[],[],[],[]];
    gameState.diTile = msg.diTile;
    gameState.diIndex = msg.diIndex;
    gameState.wangTile = msg.wangTile;
    gameState.dice = msg.dice;
    gameState.deckRemaining = msg.deckRemaining;
    gameState.wallTiles = msg.wallTiles || [];
    gameState.npcTileCounts = msg.tileCounts || [13, 13, 13, 13];
    if (msg.firstTurnTing) gameState.npcFirstTurnTing = msg.firstTurnTing;
    if (!actionState.isWaiting && !gameState.npcFirstTurnTing[netState.playerIndex]) {
      actionState.canTing = gameMode.value === 'multi' && !!msg.canFirstTurnTing;
    }
    if (msg.roomOptions) Object.assign(roomOptions, msg.roomOptions);
    if (msg.hands) gameState.npcHands = msg.hands.map(h => [...h]);
    // 观战模式：显示所有玩家手牌；普通模式：智能合并保留拖拽顺序
    if (gameMode.value === 'spectate' && msg.hands) {
      gameState.npcHands = msg.hands;
      gameState.handTiles = [...(msg.hands[spectateView.value] || [])];
    } else if (gameMode.value === 'multi') {
      // 智能合并：保留客户端拖拽顺序，仅增删
      if (msg.hand && msg.hand.length > 0) {
        const oldTiles = [...gameState.handTiles];
        const srv = [...msg.hand];
        // 计数差集（处理重复牌）
        const count = (arr) => { const m = {}; arr.forEach(v => m[v] = (m[v]||0)+1); return m; };
        const oldCount = count(oldTiles), srvCount = count(srv);
        const added = [];
        const removed = [];
        Object.keys(srvCount).forEach(key => {
          for (let i = 0; i < srvCount[key] - (oldCount[key] || 0); i++) added.push(Number(key));
        });
        Object.keys(oldCount).forEach(key => {
          for (let i = 0; i < oldCount[key] - (srvCount[key] || 0); i++) removed.push(Number(key));
        });
        // 移除旧牌（每次只删一个实例）
        let merged = [...oldTiles];
        removed.forEach(v => { const i = merged.indexOf(v); if (i >= 0) merged.splice(i, 1); });
        added.forEach(v => merged.push(v)); // 新牌放最右
        if (removed.length > 0 || added.length > 0) {
          gameState.handTiles = merged;
        }
      } else {
        gameState.handTiles = msg.hand || [];
      }
    }
  });

  on('your_turn', (msg) => {
    clearActionState();
    gameState.currentPlayerIndex = msg.playerIndex ?? 0;
  });

  on('drew_tile', (msg) => {
    actionState.canTing = false;
    gameState.handTiles.push(msg.tile); // 放最右边，不排序
    actionState.canGang = canSelfGang(netState.playerIndex, gameState.handTiles);
  });

  on('can_zimo', (msg) => {
    if (msg.result?.canDrag) {
      gameState.pendingDiHuChoice = { handTiles: [...gameState.handTiles], result: msg.result, multi: true };
      return;
    }
    actionState.canHu = true;
  });

  on('first_turn_ting', (msg) => {
    gameState.npcFirstTurnTing = msg.firstTurnTing || gameState.npcFirstTurnTing;
    if (msg.playerIndex === netState.playerIndex) actionState.canTing = false;
  });

  on('action_prompt', (msg) => {
    actionState.sourceIndex = msg.fromPlayer;
    actionState.targetTile = msg.targetTile;
    actionState.canHu = msg.canHu;
    actionState.canGang = msg.canGang;
    actionState.canPeng = msg.canPeng;
    actionState.canChi = msg.canChi;
    actionState.chiCombinations = msg.chiCombinations || [];
    actionState.isWaiting = true;
  });

  on('waiting_action', (msg) => {
    clearActionState();
  });

  on('gang_draw_prompt', (msg) => {
    Object.assign(gangDrawChoice, {
      active: true, tiles: msg.tiles || [], choices: msg.choices || [],
      dice: msg.dice || [1, 1], gangType: msg.gangType || '', position: msg.position || 1,
    });
    gangDrawWaiting.active = false;
    animateGangDiceOnce(msg);
    clearActionState();
  });

  on('waiting_gang_draw', (msg) => {
    gangDrawChoice.active = false;
    gangDrawWaiting.active = true;
    gangDrawWaiting.currentPlayer = msg.currentPlayer;
    gangDrawWaiting.tiles = msg.tiles || [];
    animateGangDiceOnce(msg);
    clearActionState();
  });

  // 多人确认进度

  on('round_end', (msg) => {
    gangDrawChoice.active = false;
    gangDrawWaiting.active = false;
    gameState.gamePhase = 'SETTLEMENT';
    gameState.showdownHands = msg.hands;
    lastWinTile.value = msg.winTile || null;
    lastWinWasDiscard.value = !!msg.winWasDiscard;
    nextRoundReady.value = [];
    if (msg.scores) msg.scores.forEach((s, i) => { gameState.players[i].score = s; });
    if (msg.totalScores) gameState.players.forEach((p, i) => { p.score = msg.totalScores[i] || 0; });
    roundScoreChanges.value = gameState.players.map((player, index) => player.score - roundStartScores[index]);
    gameState.roundNumber = msg.roundNumber;
    lastWinnerIdx.value = msg.winnerIndex >= 0 ? msg.winnerIndex : -1;
    roundOutcomeText.value = msg.zhaHu
      ? `⚠ ${gameState.players[msg.zhaHu.playerIndex]?.name || '玩家'} 诈胡（按${msg.zhaHu.estimate?.type || '平胡'}），向三家赔 ${(msg.zhaHu.payments || []).map(item => item.amount).join(' / ') || msg.zhaHu.penaltyPerPlayer} 分`
      : '';
    settlementReference.value = msg.settlementReference || null;
  });
  on('game_end', (msg) => {
    gangDrawChoice.active = false;
    gangDrawWaiting.active = false;
    const summary = (msg.players || gameState.players).map((p, i) => `${p.name}: ${msg.totalScores?.[i] ?? p.score ?? 0} 分`).join('\n');
    alert(`🏆 ${roomOptions.roundCount} 局结束！\n${summary}`);
  });
  on('player_ready_next', (msg) => {
    nextRoundReady.value = msg.ready;
  });

  on('avatar_updated', (msg) => {
    gameState.players[msg.from].avatar = msg.avatar;
  });

  on('emoji_from', msg => {
    if (msg.from !== netState.playerIndex) animateEmoji(msg.from, msg.to, msg.icon);
  });

  on('score_update', (msg) => {
    if (msg.scores) msg.scores.forEach((s, i) => { gameState.players[i].score = s; });
  });

  on('disconnected', () => {
    // 重连已耗尽，才退出房间
    if (gameState.gamePhase === 'PLAYING') {
      gameState.gamePhase = 'WAITING';
      netState.roomId = null;
      closeAllPeerConnections();
    }
  });

  on('reconnected', () => {
    console.log('[联机] 已重新连接');
    setTimeout(() => joinAgoraChannel(netState.roomId), 800);
  });

  on('chat', msg => {
    if (msg.from !== netState.playerIndex) addChatMessage(msg);
  });
};

// 联机模式下发送操作
const multiDiscard = (tile) => send({ type: 'discard', tile });
const multiAction = (action, combo) => send({ type: 'action', action, combo });
const multiPass = () => send({ type: 'pass' });
const multiEmoji = (icon, target) => send({ type: 'emoji', icon, target });
const chooseGangDrawTile = (tile) => {
  if (!gangDrawChoice.active) return;
  gangDrawChoice.active = false;
  send({ type: 'gang_draw_choice', tile });
};
const passGangDraw = () => {
  if (!gangDrawChoice.active) return;
  gangDrawChoice.active = false;
  send({ type: 'gang_draw_choice', tile: null });
};

// 下一局或结束
const nextRoundOrFinish = () => {
  settlement.active = false;
  // showdownHands 保留，结算后展示四家摊牌
  settlement.payments = [0, 0, 0, 0];
  settlement.confirmed = [false, false, false, false];
  gameState.zhaNiaoResult = null;
  if (gameState.roundNumber >= 16) {
    const summary = gameState.players.map((p, i) =>
      `${p.name}: ${p.score} 分`
    ).join('\n');
    alert(`🏆 16局结束！最终排名：\n${summary}`);
    gameState.roundNumber = 1;
    gameState.players.forEach(p => p.score = 0);
    gameState.readyStatus = [false, false, false, false];
    gameState.dealerIndex = 0;
    gameState.gamePhase = 'WAITING';
    return;
  }
  // 分数自然累积不重置，结算界面的支付金额=当局限分
  gameState.roundNumber++;
  gameState.dealerIndex = settlement.winnerIndex >= 0 ? settlement.winnerIndex : (gameState.dealerIndex + 1) % 4;
  if (gameMode.value === 'single') {
    gameState.gamePhase = 'WAITING';
    // 不自动开始，等用户点击摊牌界面的"下一局"
  }
};

const startNextRoundFromShowdown = () => {
  if (gameMode.value === 'multi') {
    send({ type: 'ready_next' });
    return; // 等服务器通知新局开始
  }
  if (gameState.roundNumber >= 16) {
    nextRoundOrFinish();
    return;
  }
  gameState.roundNumber++;
  gameState.dealerIndex = lastWinnerIdx.value >= 0
    ? lastWinnerIdx.value
    : (gameState.dealerIndex + 1) % 4;
  gameState.showdownHands = null;
  handleReady();
};

const startRound = () => {
  actionState.isWaiting = false;
  actionState.targetTile = null;
  actionState.canChi = actionState.canPeng = actionState.canGang = actionState.canHu = false;
  actionState.canTing = false;
  singleInterceptQueue = [];
  singleInterceptFallback = null;
  singleHandLocks = [null, null, null, null];
  singleForcedDiscardTiles = [null, null, null, null];
  singleClaimedDiscards = [null, null, null, null];
  singleGangFlowerPlayer = -1;
  singleConsecutiveGangCount = [0, 0, 0, 0];

  gameState.gamePhase = 'PLAYING';
  roundStartScores = gameState.players.map(player => player.score);
  roundScoreChanges.value = [0, 0, 0, 0];
  lastWinWasDiscard.value = false;
  roundOutcomeText.value = '';
  gameState.readyStatus = [false, false, false, false];
  gameState.discards = [];
  gameState.exposed = [[], [], [], []];
  gameState.npcFirstTurnTing = [false, false, false, false];
  gameState.pendingDiHuChoice = null;
  gameState.zhaNiaoResult = null;
  
  const deck = initTiles();
  gameState.wallTiles = [...deck];
  gameState.deckRemaining = 108;

  const d1 = Math.floor(Math.random() * 6) + 1;
  const d2 = Math.floor(Math.random() * 6) + 1;
  gameState.dice = [d1, d2];

  // 使用正确的桃江麻将规则计算摸牌起始位置和扳王位置
  const dealPos = determineDealPosition(d1, d2, gameState.dealerIndex);
  gameState.drawCursor = dealPos.drawCursorStart;
  gameState.diIndex = dealPos.diIndex;
  gameState.diTile = gameState.wallTiles[gameState.diIndex];
  gameState.wangTile = calculateWang(gameState.diTile);

  gameState.handTiles = []; gameState.npcHands = [[], [], [], []];
  const dealer = gameState.dealerIndex;

  for (let round = 0; round < 3; round++) {
    for (let offset = 0; offset < 4; offset++) {
      const player = (dealer + offset) % 4;
      for (let n = 0; n < 4; n++) gameState.npcHands[player].push(physicalDraw());
    }
  }
  for (let offset = 0; offset < 4; offset++) {
    const player = (dealer + offset) % 4;
    gameState.npcHands[player].push(physicalDraw());
  }
  gameState.npcHands[dealer].push(physicalDraw());
  gameState.handTiles = [...gameState.npcHands[0]];

  // 不排序，保留发牌自然顺序（玩家可拖拽自定义排列）
  // 庄家14张，闲家13张
  gameState.npcTileCounts = [13, 13, 13, 13];
  gameState.npcTileCounts[dealer] = 14;
  if (dealer === 0) gameState.npcTileCounts[0] = 14;
  gameState.currentPlayerIndex = dealer; // 庄家先出牌
  // NPC庄家自动出首张牌
  if (dealer !== 0) {
    setTimeout(() => {
      if (gameState.gamePhase === 'PLAYING' && gameState.currentPlayerIndex === dealer) {
        npcPlayPhase(dealer);
      }
    }, 1200);
  }
  // 观战模式：初始视角
  if (gameMode.value === 'spectate') {
    gameState.handTiles = [...(gameState.npcHands[spectateView.value] || [])];
  }

  // 【起手胡/起手报听检测】
  // 庄家14张：检查起手胡
  const dealerHand = gameState.npcHands[dealer];
  const dealerCheck = HuCalculator.checkFirstTurn(
    dealerHand,
    gameState.wangTile,
    true,
    gameState.diTile,
  );
  if (dealerCheck.canFirstTurnHu) {
    // 起手胡也必须走统一结算流程：生成摊牌与计分数据，并显示“下一局”。
    // 旧逻辑只弹窗后切到 WAITING，页面因此没有任何可渲染内容，牌局会卡在空桌。
    finalizeHu(dealer, dealerCheck, true, -1, dealerHand[dealerHand.length - 1]);
    return;
  }
  // 闲家(NPC)13张：检查起手报听
  for (let p = 1; p <= 3; p++) {
    if (p === dealer) continue;
    const ftCheck = HuCalculator.checkFirstTurn(
      gameState.npcHands[p], gameState.wangTile, false, gameState.diTile,
    );
    if (ftCheck.canFirstTurnTing && ftCheck.winningTiles?.length) {
      singleHandLocks[p] = new Set(ftCheck.winningTiles);
      gameState.npcFirstTurnTing[p] = true;
      console.log(`【起手报听】${gameState.players[p].name} 起手听牌！`);
    }
  }
  if (dealer !== 0 && gameState.handTiles.length === 13) {
    const playerTingTiles = RuleChecker.getTingTiles(
      gameState.handTiles,
      gameState.wangTile,
      gameState.exposed[0],
    );
    actionState.canTing = playerTingTiles.length > 0;
  }
};

const physicalDraw = () => {
  // 杠后开牌会在牌墙中留下空位，普通摸牌必须跳过这些空位。
  for (let scanned = 0; scanned < gameState.wallTiles.length; scanned++) {
    const index = gameState.drawCursor;
    gameState.drawCursor = (gameState.drawCursor + 1) % gameState.wallTiles.length;
    const tile = gameState.wallTiles[index];
    if (tile == null) continue;
    gameState.wallTiles[index] = null;
    gameState.deckRemaining--;
    return tile;
  }
  return null;
};

const finishSingleDrawRound = () => {
  gameState.showdownHands = [
    [...gameState.handTiles],
    [...gameState.npcHands[1]],
    [...gameState.npcHands[2]],
    [...gameState.npcHands[3]],
  ];
  gameState.gamePhase = 'WAITING';
  alert('🀄 牌山只剩4张，流局！本局无人胡牌。');
};

const startSingleGangReplacement = (playerIndex, gangType) => {
  singleGangFlowerPlayer = playerIndex;
  singleConsecutiveGangCount[playerIndex]++;
  if (gameState.deckRemaining <= 4) { finishSingleDrawRound(); return; }
  const remainingIndices = gameState.wallTiles
    .map((tile, index) => tile != null ? index : -1)
    .filter(index => index >= 0);
  let d1 = 1; let d2 = 1; let offset = 1; let attempts = 0;
  do {
    attempts++;
    d1 = Math.floor(Math.random() * 6) + 1;
    d2 = Math.floor(Math.random() * 6) + 1;
    offset = d1 + d2 - 1;
  } while (offset >= remainingIndices.length && attempts < 100);
  if (offset >= remainingIndices.length) { finishSingleDrawRound(); return; }
  const wallIndex = remainingIndices[remainingIndices.length - 1 - offset];
  const replacementTile = gameState.wallTiles[wallIndex];
  gameState.wallTiles[wallIndex] = null;
  gameState.deckRemaining--;
  animateDice([d1, d2], attempts, () => {
    if (gameState.gamePhase !== 'PLAYING') return;
    singleClaimedDiscards[playerIndex] = null;
    if (playerIndex === 0) {
      gameState.handTiles.push(replacementTile);
      singleForcedDiscardTiles[playerIndex] = replacementTile;
      actionState.canGang = canSelfGang(0, gameState.handTiles);
      actionState.canHu = checkSinglePlayerHu(0, gameState.handTiles).canHu;
    } else {
      gameState.npcHands[playerIndex].push(replacementTile);
      singleForcedDiscardTiles[playerIndex] = replacementTile;
      gameState.npcTileCounts[playerIndex] = gameState.npcHands[playerIndex].length;
      setTimeout(() => npcPlayPhase(playerIndex), 350);
    }
  });
};

const isNewDrawnTile = (index) => index === gameState.handTiles.length - 1 && gameState.handTiles.length % 3 === 2;

const drawTile = (playerIndex) => {
  if (gameMode.value === 'multi') return; // 联机模式由服务器控制
  if (gameState.deckRemaining <= 4) {
    finishSingleDrawRound();
    return;
  }
  const newTile = physicalDraw();
  if (newTile == null) { finishSingleDrawRound(); return; }
  singleClaimedDiscards[playerIndex] = null;
  if (playerIndex === 0) {
    clearActionState();
    gameState.handTiles.push(newTile);
    if (singleHandLocks[playerIndex]) singleForcedDiscardTiles[playerIndex] = newTile;
    actionState.canGang = canSelfGang(0, gameState.handTiles);
    actionState.canHu = checkSinglePlayerHu(0, gameState.handTiles, { winningTile: newTile }).canHu;
  } else {
    gameState.npcHands[playerIndex].push(newTile);
    if (singleHandLocks[playerIndex]) singleForcedDiscardTiles[playerIndex] = newTile;
    gameState.npcTileCounts[playerIndex] = gameState.npcHands[playerIndex].length;
    const delay = gameMode.value === 'spectate' ? 300 : 1000;
    setTimeout(() => npcPlayPhase(playerIndex), delay);
  }
};

const isMyTurn = () => {
  if (gameMode.value === 'multi') return gameState.currentPlayerIndex === netState.playerIndex;
  return gameState.currentPlayerIndex === 0;
};

const getMyExposed = () => {
  const idx = gameMode.value === 'multi' ? netState.playerIndex : 0;
  return gameState.exposed[idx] || [];
};

const checkSinglePlayerHu = (playerIndex, tiles, extraOptions = {}) => {
  const firstTurn = !!extraOptions.isFirstTurn;
  const result = HuCalculator.checkHu(
    tiles,
    gameState.wangTile,
    gameState.diTile,
    firstTurn,
    { exposedGroups: gameState.exposed[playerIndex] || [], ...extraOptions },
  );
  if (!result.canHu) return result;
  const lock = singleHandLocks[playerIndex];
  const winningTile = extraOptions.winningTile
    ?? singleForcedDiscardTiles[playerIndex]
    ?? tiles[tiles.length - 1];
  return lock && !lock.has(winningTile) ? { ...result, canHu: false } : result;
};

const lockSingleGangShape = (playerIndex, hand) => {
  singleHandLocks[playerIndex] = new Set(RuleChecker.getTingTiles(
    hand,
    gameState.wangTile,
    gameState.exposed[playerIndex] || [],
  ));
};

// 根据当前玩家座位，把绝对座位映射到显示方位
const mySeat = () => gameMode.value === 'multi' ? netState.playerIndex : 0;
const seat = (dir) => (mySeat() + dir) % 4; // dir: 0=自己 1=下家 2=对家 3=上家

const onTapTile = (index) => {
  if (gameState.selectedTileIndex === index) {
    // 允许出牌：3n+2(刚摸牌) 或 3n(刚吃碰完)
    const canDiscard = gameMode.value === 'multi'
      ? isMyTurn()
      : gameState.handTiles.length % 3 === 2 || gameState.handTiles.length % 3 === 0;
    if (isMyTurn() && canDiscard && !actionState.isWaiting) {
      playTile(index);
    }
  } else {
    gameState.selectedTileIndex = index;
  }
};

// === 手牌排序：一键理牌 + 拖拽自由排序 ===
const sortHandTiles = () => {
  if (gameState.handTiles.length < 2) return;
  const selectedId = gameState.selectedTileIndex >= 0 ? handTileIds[gameState.selectedTileIndex] : null;
  const sorted = gameState.handTiles.map((tile, index) => ({ tile, id: handTileIds[index], index }))
    .sort((a, b) => a.tile - b.tile || a.index - b.index);
  gameState.handTiles.splice(0, gameState.handTiles.length, ...sorted.map(item => item.tile));
  handTileIds.splice(0, handTileIds.length, ...sorted.map(item => item.id));
  gameState.selectedTileIndex = selectedId == null ? -1 : handTileIds.indexOf(selectedId);
};

const onDragStart = (index, e) => {
  dragIndex.value = index;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', index);
};

const onDragOver = (index) => {
  if (dragIndex.value === -1 || dragIndex.value === index) return;
  const previousIndex = dragIndex.value;
  dragOverIndex.value = index;
  const tiles = gameState.handTiles;
  const dragged = tiles[previousIndex];
  tiles.splice(previousIndex, 1);
  tiles.splice(index, 0, dragged);
  // 同步稳定 ID 数组
  const draggedId = handTileIds[previousIndex];
  handTileIds.splice(previousIndex, 1);
  handTileIds.splice(index, 0, draggedId);
  dragIndex.value = index;
  if (gameState.selectedTileIndex === previousIndex) gameState.selectedTileIndex = index;
};

const onDragLeave = (index) => {
  if (dragOverIndex.value === index) dragOverIndex.value = -1;
};

const onDrop = (index) => {
  dragOverIndex.value = -1;
  dragIndex.value = -1;
};

const onDragEnd = () => {
  dragIndex.value = -1;
  dragOverIndex.value = -1;
};

// ============ 手机端触摸拖拽手牌 ============
let touchStartTime = 0;
let touchStartPos = [0, 0];
let touchMoved = false;
const onTouchStart = (index, e) => {
  touchMoved = false;
  touchStartTime = Date.now();
  const t = e.touches[0];
  touchStartPos = [t.clientX, t.clientY];
  dragIndex.value = index;
};
const onTouchMove = (e) => {
  const t = e.touches[0];
  const dx = t.clientX - touchStartPos[0];
  const dy = t.clientY - touchStartPos[1];
  if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return; // 阈值防抖
  touchMoved = true;
  if (dragIndex.value === -1) return;
  const tiles = document.querySelectorAll('.hand-tile-wrapper');
  let target = dragIndex.value;
  tiles.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    if (t.clientX >= r.left && t.clientX <= r.right &&
        t.clientY >= r.top && t.clientY <= r.bottom) {
      target = i;
    }
  });
  if (target !== dragIndex.value && target >= 0 && target < gameState.handTiles.length) {
    const previousIndex = dragIndex.value;
    const tilesArr = gameState.handTiles;
    const dragged = tilesArr[previousIndex];
    tilesArr.splice(previousIndex, 1);
    tilesArr.splice(target, 0, dragged);
    const draggedId = handTileIds[previousIndex];
    handTileIds.splice(previousIndex, 1);
    handTileIds.splice(target, 0, draggedId);
    dragIndex.value = target;
    if (gameState.selectedTileIndex === previousIndex) gameState.selectedTileIndex = target;
  }
};
const onTouchEnd = (index, e) => {
  e.preventDefault(); // 阻止 iOS 双击缩放
  // 轻点=选中，再点=打出（扩大阈值到 500ms 防止慢触失效）
  if (!touchMoved && Date.now() - touchStartTime < 500) {
    onTapTile(index);
  }
  dragIndex.value = -1;
  dragOverIndex.value = -1;
};

const playTile = (index) => {
  const val = gameState.handTiles[index];
  if (gameMode.value !== 'multi'
    && !canDiscardLockedTile(singleHandLocks[0], singleForcedDiscardTiles[0], val)) {
    alert('报听或开杠后牌型已锁定，必须摸什么打什么。');
    return;
  }
  singleForcedDiscardTiles[0] = null;
  singleClaimedDiscards[0] = null;
  if (singleGangFlowerPlayer === 0) {
    singleGangFlowerPlayer = -1;
    singleConsecutiveGangCount[0] = 0;
  }
  gameState.handTiles.splice(index, 1);
  handTileIds.splice(index, 1); // 同步稳定ID
  // 不排序，保留玩家手动拖拽的顺序
  gameState.selectedTileIndex = -1;
  clearTimeout(turnTimer);
  playDong();
  speakTile(val); // 播报牌名
  if (gameMode.value === 'multi') {
    gameState.discards.push({ value: val }); // 本地先显示
    multiDiscard(val);
  } else {
    gameState.discards.push({ value: val });
    handleTileDiscarded(0, val);
  }
};

const executeSingleSelfGang = (playerIndex, option) => {
  const hand = playerIndex === 0 ? gameState.handTiles : gameState.npcHands[playerIndex];
  if (!option || gameState.currentPlayerIndex !== playerIndex) return false;
  const completeGang = () => {
    const tileIndex = hand.indexOf(option.tile);
    if (option.type === 'bugang') {
      if (tileIndex < 0 || gameState.exposed[playerIndex]?.[option.groupIndex]?.type !== 'peng') return false;
      hand.splice(tileIndex, 1);
      if (playerIndex === 0) handTileIds.splice(tileIndex, 1);
      const group = gameState.exposed[playerIndex][option.groupIndex];
      group.type = 'bugang';
      group.tiles.push(option.tile);
    } else {
      for (let i = 0; i < 4; i++) {
        const tileIndex = hand.indexOf(option.tile);
        if (tileIndex < 0) return false;
        hand.splice(tileIndex, 1);
        if (playerIndex === 0) handTileIds.splice(tileIndex, 1);
      }
      gameState.exposed[playerIndex].push({ type: 'angang', tiles: [option.tile, option.tile, option.tile, option.tile] });
    }
    lockSingleGangShape(playerIndex, hand);
    gameState.npcTileCounts[playerIndex] = hand.length;
    clearActionState();
    singleInterceptQueue = [];
    singleInterceptFallback = null;
    speak(option.type === 'angang' ? 'angang' : 'minggang');
    startSingleGangReplacement(playerIndex, option.type);
    return true;
  };

  if (option.type === 'bugang') {
    const robbers = checkRobGang(playerIndex, option.tile);
    if (robbers.length > 0) {
      singleInterceptQueue = robbers.map(robber => ({
        player: robber.player, action: 'hu', targetTile: option.tile, sourceIndex: playerIndex,
      }));
      singleInterceptFallback = completeGang;
      clearActionState();
      resolveNextSingleIntercept();
      return true;
    }
  }
  return completeGang();
};

const npcPlayPhase = (playerIndex) => {
  let hand = gameState.npcHands[playerIndex];
  if (gameState.gamePhase !== 'PLAYING' || gameState.currentPlayerIndex !== playerIndex || !hand.length) return;
  if (hand.length % 3 === 2) {
    const claimedDiscard = singleClaimedDiscards[playerIndex];
    const huResult = checkSinglePlayerHu(playerIndex, hand, {
      allowEarthHu: !claimedDiscard,
      winningTile: claimedDiscard?.tile,
    });
    if (huResult.canHu && (!claimedDiscard || huResult.canCatchCannon)) {
      finalizeHu(playerIndex, huResult, !claimedDiscard,
        claimedDiscard?.fromPlayer ?? -1, claimedDiscard?.tile ?? hand[hand.length - 1]);
      return;
    }
    const gangOption = getSelfGangOptions(playerIndex, hand)[0];
    if (gangOption && executeSingleSelfGang(playerIndex, gangOption)) return;
  }
  // 使用AI策略选择要打出的牌
  const strategy = new NpcStrategy(
    hand,
    gameState.wangTile,
    gameState.exposed[playerIndex],
    gameState.discards,
    gameState.deckRemaining,
    { difficulty: singleDifficulty.value },
  );
  let tileToPlay = singleHandLocks[playerIndex] && singleForcedDiscardTiles[playerIndex] != null
    ? singleForcedDiscardTiles[playerIndex]
    : strategy.chooseDiscard();
  singleForcedDiscardTiles[playerIndex] = null;
  singleClaimedDiscards[playerIndex] = null;
  if (singleGangFlowerPlayer === playerIndex) {
    singleGangFlowerPlayer = -1;
    singleConsecutiveGangCount[playerIndex] = 0;
  }
  if (tileToPlay === null) {
    const fallbackIndex = Math.floor(Math.random() * hand.length);
    tileToPlay = hand.splice(fallbackIndex, 1)[0];
    gameState.discards.push({ value: tileToPlay });
  } else {
    hand.splice(hand.indexOf(tileToPlay), 1);
    gameState.discards.push({ value: tileToPlay });
  }
  gameState.npcTileCounts[playerIndex] = hand.length;
  playDong();
  if (tileToPlay) speakTile(tileToPlay);
  // 观战模式：同步视角
  if (gameMode.value === 'spectate') {
    gameState.handTiles = [...(gameState.npcHands[spectateView.value] || [])];
  }
  handleTileDiscarded(playerIndex, tileToPlay);
};

const handleTileDiscarded = (sourceIndex, targetTile) => {
  if (gameMode.value === 'multi') return; // 联机模式由服务器处理
  const candidates = [];
  singleInterceptFallback = null;
  actionState.chiCombinations = [];

  for(let i=1; i<=3; i++) {
    let p = (sourceIndex + i) % 4;
    let hand = (p === 0) ? gameState.handTiles : gameState.npcHands[p];

    const huCheck = checkSinglePlayerHu(p, [...hand, targetTile], { allowEarthHu: false });
    // 报听/开杠后可胡原听口；未锁定时仍须满足 canCatchCannon。
    const locked = !!singleHandLocks[p];
    const canHu = huCheck.canHu && (huCheck.canCatchCannon || locked);
    const canGang = !locked && RuleChecker.canMingGang(hand, targetTile, gameState.wangTile, gameState.exposed[p] || []);
    const canPeng = !locked && RuleChecker.canPeng(hand, targetTile);
    let chiCombinations = [];
    if (!locked && i === 1) {
      chiCombinations = RuleChecker.canChi(hand, targetTile) || [];
    }
    if (canHu || canGang || canPeng || chiCombinations.length) {
      // 胡仍具有最高优先级；杠、碰、吃则在同一次提示中全部交给玩家选择。
      candidates.push({
        player: p, targetTile, sourceIndex, distance: i,
        canHu, canGang, canPeng,
        canChi: chiCombinations.length > 0,
        chiCombinations,
        priority: canHu ? 0 : canGang ? 1 : canPeng ? 2 : 3,
      });
    }
  }

  singleInterceptQueue = candidates.sort((a, b) => a.priority - b.priority || a.distance - b.distance);
  resolveNextSingleIntercept();
};

let singleInterceptQueue = [];
let singleInterceptFallback = null;
const resolveNextSingleIntercept = () => {
  const candidate = singleInterceptQueue.shift();
  if (!candidate) {
    if (singleInterceptFallback) {
      const fallback = singleInterceptFallback;
      singleInterceptFallback = null;
      fallback();
    } else {
      nextTurn();
    }
    return;
  }
  const { player, targetTile, sourceIndex } = candidate;
  if (player === 0) {
    promptPlayerAction(sourceIndex, targetTile, candidate);
    return;
  }
  const action = candidate.canHu ? 'hu'
    : candidate.canGang ? 'gang'
      : candidate.canPeng ? 'peng' : 'chi';
  executeNpcAction(player, action, targetTile, sourceIndex);
};

const promptPlayerAction = (sourceIndex, targetTile, actions) => {
  actionState.sourceIndex = sourceIndex;
  actionState.targetTile = targetTile;
  actionState.canHu = !!actions.canHu;
  actionState.canGang = !!actions.canGang;
  actionState.canPeng = !!actions.canPeng;
  actionState.canChi = !!actions.canChi;
  actionState.chiCombinations = actions.chiCombinations || [];
  actionState.isWaiting = true;
};

const executeNpcAction = (npcIndex, actionType, targetTile, discarderIndex = -1) => {
  setTimeout(() => {
    let hand = gameState.npcHands[npcIndex];
    if (actionType === 'hu') {
       const scoreRes = checkSinglePlayerHu(npcIndex, [...hand, targetTile], { allowEarthHu: false });
       speak('hu');
       finalizeHu(npcIndex, scoreRes, false, discarderIndex >= 0 ? discarderIndex : npcIndex, targetTile);
    } else if (actionType === 'gang') {
       for(let i=0; i<3; i++) hand.splice(hand.indexOf(targetTile), 1);
       gameState.discards.pop();
       gameState.exposed[npcIndex].push({ type: 'minggang', tiles: [targetTile, targetTile, targetTile, targetTile] });
       lockSingleGangShape(npcIndex, hand);
       gameState.npcTileCounts[npcIndex] = hand.length;
       gameState.currentPlayerIndex = npcIndex;
       singleInterceptQueue = [];
       speak('gang');
       startSingleGangReplacement(npcIndex, 'minggang');
    } else if (actionType === 'peng') {
       // 使用AI策略决定是否碰
       const strategy = new NpcStrategy(hand, gameState.wangTile, gameState.exposed[npcIndex], gameState.discards, gameState.deckRemaining, { difficulty: singleDifficulty.value });
       if (!strategy.shouldPeng(targetTile)) {
         resolveNextSingleIntercept(); return; // AI放弃后继续询问下一优先候选
       }
       for(let i=0; i<2; i++) hand.splice(hand.indexOf(targetTile), 1);
       gameState.discards.pop();
       gameState.exposed[npcIndex].push({ type: 'peng', tiles: [targetTile, targetTile, targetTile] });
       singleClaimedDiscards[npcIndex] = { tile: targetTile, fromPlayer: discarderIndex };
       gameState.npcTileCounts[npcIndex] = hand.length;
       gameState.currentPlayerIndex = npcIndex;
       singleInterceptQueue = [];
       speak('peng');
       setTimeout(() => npcPlayPhase(npcIndex), 800);
    } else if (actionType === 'chi') {
       let combos = RuleChecker.canChi(hand, targetTile);
       // 使用AI策略选择最优吃法
       const strategy = new NpcStrategy(hand, gameState.wangTile, gameState.exposed[npcIndex], gameState.discards, gameState.deckRemaining, { difficulty: singleDifficulty.value });
       const combo = strategy.shouldChi(combos, targetTile);
       if (!combo) {
         resolveNextSingleIntercept();
         return;
       }
       combo.forEach(t => hand.splice(hand.indexOf(t), 1));
       gameState.discards.pop();
       gameState.exposed[npcIndex].push({ type: 'chi', tiles: [combo[0], targetTile, combo[1]].sort((a,b)=>a-b) });
       singleClaimedDiscards[npcIndex] = { tile: targetTile, fromPlayer: discarderIndex };
       gameState.npcTileCounts[npcIndex] = hand.length;
       gameState.currentPlayerIndex = npcIndex;
       singleInterceptQueue = [];
       speak('chi');
       setTimeout(() => npcPlayPhase(npcIndex), 800);
    }
  }, 600); 
};

const handlePeng = () => {
  if (!actionState.canPeng) return;
  const target = actionState.targetTile;
  const sourceIndex = actionState.sourceIndex;
  clearActionState();
  if (gameMode.value === 'multi') {
    multiAction('peng');
    return;
  }
  for(let i=0; i<2; i++) {
    const idx = gameState.handTiles.indexOf(target);
    gameState.handTiles.splice(idx, 1);
    handTileIds.splice(idx, 1);
  }
  gameState.discards.pop();
  gameState.exposed[0].push({ type: 'peng', tiles: [target, target, target] });
  singleClaimedDiscards[0] = { tile: target, fromPlayer: sourceIndex };
  singleInterceptQueue = [];
  singleInterceptFallback = null;
  gameState.currentPlayerIndex = 0;
  // 碰后可能仍留有第四张同牌，可立即补杠；也可能存在其他合法暗杠。
  actionState.canGang = canSelfGang(0, gameState.handTiles);
  speak('peng');
};

const handleTing = () => {
  if (!actionState.canTing) return;
  if (gameMode.value === 'multi') {
    send({ type: 'action', action: 'ting' });
    actionState.canTing = false;
    return;
  }
  const winningTiles = RuleChecker.getTingTiles(
    gameState.handTiles,
    gameState.wangTile,
    gameState.exposed[0] || [],
  );
  if (!winningTiles.length) {
    actionState.canTing = false;
    return;
  }
  singleHandLocks[0] = new Set(winningTiles);
  gameState.npcFirstTurnTing[0] = true;
  actionState.canTing = false;
  alert(`报听成功，可胡：${winningTiles.map(tile => `${Math.floor(tile / 10) === 1 ? '万' : Math.floor(tile / 10) === 2 ? '筒' : '条'}${tile % 10}`).join('、')}`);
};

const handleChi = () => {
  // 单一吃法时直接调用
  if (!actionState.canChi) return;
  handleChiWithCombo(actionState.chiCombinations[0]);
};

const handleChiWithCombo = (combo) => {
  if (!actionState.canChi || !combo) return;
  const target = actionState.targetTile;
  const sourceIndex = actionState.sourceIndex;
  clearActionState();
  if (gameMode.value === 'multi') {
    multiAction('chi', combo);
    return;
  }
  combo.forEach(t => {
    const idx = gameState.handTiles.indexOf(t);
    gameState.handTiles.splice(idx, 1);
    handTileIds.splice(idx, 1);
  });
  gameState.discards.pop();
  gameState.exposed[0].push({ type: 'chi', tiles: [combo[0], target, combo[1]].sort((a,b)=>a-b) });
  singleClaimedDiscards[0] = { tile: target, fromPlayer: sourceIndex };
  singleInterceptQueue = [];
  singleInterceptFallback = null;
  gameState.currentPlayerIndex = 0;
  // 吃牌改变了手牌和副露，重新计算自身杠候选，避免按钮沿用清空后的旧状态。
  actionState.canGang = canSelfGang(0, gameState.handTiles);
  speak('chi');
};

// 抢杠检测：明杠时检查其他玩家是否能胡此牌（抢杠无视王限制）
const checkRobGang = (gangPlayerIndex, gangTile) => {
  const robbers = [];
  for (let i = 1; i <= 3; i++) {
    const p = (gangPlayerIndex + i) % 4;
    const hand = (p === 0) ? gameState.handTiles : gameState.npcHands[p];
    const huCheck = checkSinglePlayerHu(p, [...hand, gangTile], { allowEarthHu: false });
    // 抢杠无视王限制（canCatchCannon 不适用）
    if (huCheck.canHu) robbers.push({ player: p, type: huCheck.type, score: huCheck.score });
  }
  return robbers;
};

const handleGang = () => {
  if (!actionState.canGang) return;
  const isDiscardGang = actionState.isWaiting && actionState.targetTile != null;
  const targetTile = actionState.targetTile;
  clearActionState();
  if (gameMode.value === 'multi') {
    multiAction('gang');
    return;
  }
  if (isDiscardGang) {
    for (let i = 0; i < 3; i++) {
      const index = gameState.handTiles.indexOf(targetTile);
      if (index < 0) return;
      gameState.handTiles.splice(index, 1);
      handTileIds.splice(index, 1);
    }
    gameState.discards.pop();
    gameState.exposed[0].push({ type: 'minggang', tiles: [targetTile, targetTile, targetTile, targetTile] });
    lockSingleGangShape(0, gameState.handTiles);
    gameState.currentPlayerIndex = 0;
    singleInterceptQueue = [];
    singleInterceptFallback = null;
    speak('minggang');
    startSingleGangReplacement(0, 'minggang');
    return;
  }
  executeSingleSelfGang(0, getSelfGangOptions(0, gameState.handTiles)[0]);
};

const passAction = () => {
  if (!actionState.isWaiting) return;
  clearActionState();
  if (gameMode.value === 'multi') { multiPass(); return; }
  resolveNextSingleIntercept();
};

// === 手动结算系统 ===
const settlement = reactive({
  active: false,
  winnerIndex: -1,
  payments: [0, 0, 0, 0],
  confirmed: [false, false, false, false],
  numpadFor: -1,
  numpadValue: '',
});

const confirmPayment = (idx) => {
  if (settlement.payments[idx] > 0) settlement.confirmed[idx] = true;
};

const openNumpad = (playerIndex) => {
  if (playerIndex === mySeat()) return; // 不能给自己付
  settlement.numpadFor = playerIndex;
  settlement.numpadValue = '';
};

const numpadInput = (digit) => {
  settlement.numpadValue += String(digit);
};

const numpadConfirm = () => {
  const val = parseInt(settlement.numpadValue) || 0;
  const payer = settlement.numpadFor;
  const myIdx = mySeat();
  if (payer >= 0 && val > 0 && payer !== myIdx) {
    // 如果结算中，必须付给赢家；否则自由选择
    const toIdx = settlement.active ? settlement.winnerIndex : payer;
    if (toIdx !== myIdx) {
      gameState.players[toIdx].score += val;
      gameState.players[myIdx].score -= val;
      if (gameMode.value === 'multi') send({ type: 'pay', to: toIdx, amount: val });
      if (settlement.active) settlement.payments[myIdx] = val;
    }
  }
  settlement.numpadFor = -1;
  settlement.numpadValue = '';
};

// 扎鸟（中马）：胡牌后翻下一张牌，根据个位数翻倍（仅用于展示，不计分）
const zhaNiao = (winnerIndex) => {
  // 从牌墙摸下一张（本该下家摸的牌）
  if (gameState.deckRemaining <= 0) return { niaoTile: null, multipliers: [1, 1, 1, 1] };
  const niaoTile = physicalDraw();
  const digit = niaoTile % 10;
  const multipliers = [1, 1, 1, 1];

  // 扎鸟规则：庄家1/5/9全中，下家2/6，对家3/7，上家4/8
  if (digit === 1 || digit === 5 || digit === 9) {
    multipliers[0] = 2; multipliers[1] = 2; multipliers[2] = 2; multipliers[3] = 2;
    gameState.zhaNiaoResult = { niaoTile, type: '全中', pos: 'all' };
  } else if (digit === 2 || digit === 6) {
    multipliers[(winnerIndex + 1) % 4] = 2;
    gameState.zhaNiaoResult = { niaoTile, type: '下家中', pos: (winnerIndex + 1) % 4 };
  } else if (digit === 3 || digit === 7) {
    multipliers[(winnerIndex + 2) % 4] = 2;
    gameState.zhaNiaoResult = { niaoTile, type: '对家中', pos: (winnerIndex + 2) % 4 };
  } else if (digit === 4 || digit === 8) {
    multipliers[(winnerIndex + 3) % 4] = 2;
    gameState.zhaNiaoResult = { niaoTile, type: '上家中', pos: (winnerIndex + 3) % 4 };
  } else {
    gameState.zhaNiaoResult = { niaoTile, type: '未中', pos: null };
  }
  return { niaoTile, multipliers };
};

// 执行玩家胡牌结算
const executePlayerHu = (handToCheck, isSelfDraw, discarderIndex = -1) => {
  const claimedDiscard = singleClaimedDiscards[0];
  const isFirst = !claimedDiscard && gameState.deckRemaining >= 54;
  const result = checkSinglePlayerHu(0, handToCheck, {
    isFirstTurn: isFirst,
    isDealer: gameState.dealerIndex === 0,
    allowEarthHu: isSelfDraw,
    winningTile: claimedDiscard?.tile,
  });

  if (!result.canHu || (!isSelfDraw && !result.canCatchCannon)) {
    handleZhaHu(0);
    return false;
  }

  // 地胡带拖：弹出选择
  if (result.canDrag && isSelfDraw) {
    gameState.pendingDiHuChoice = { handTiles: [...handToCheck], result };
    return;
  }

  const winTile = claimedDiscard?.tile ?? handToCheck[handToCheck.length - 1];
  finalizeHu(0, result, isSelfDraw, discarderIndex, winTile);
  return true;
};

const handleZhaHu = (playerIndex) => {
  const hand = playerIndex === 0 ? gameState.handTiles : gameState.npcHands[playerIndex];
  const estimate = HuCalculator.estimateZhaHu(hand, gameState.wangTile, {
    exposedGroups: gameState.exposed[playerIndex] || [],
  });
  zhaNiao(playerIndex);
  const payments = [];
  [0, 1, 2, 3].forEach(i => {
    if (i === playerIndex) return;
    const birdHit = gameState.zhaNiaoResult?.pos === 'all' || gameState.zhaNiaoResult?.pos === i;
    const amount = estimate.baseFan * estimate.hardMultiplier * (birdHit ? 2 : 1);
    payments.push(amount);
    gameState.players[playerIndex].score -= amount;
    gameState.players[i].score += amount;
  });
  gameState.dealerIndex = playerIndex;
  gameState.showdownHands = [
    [...gameState.handTiles], ...gameState.npcHands.slice(1).map(hand => [...hand]),
  ];
  lastWinnerIdx.value = -1;
  lastWinTile.value = null;
  lastWinWasDiscard.value = false;
  roundScoreChanges.value = gameState.players.map((player, index) => player.score - roundStartScores[index]);
  roundOutcomeText.value = `⚠ ${gameState.players[playerIndex].name} 诈胡（按${estimate.type}），向三家赔 ${payments.join(' / ')} 分`;
  singleInterceptQueue = [];
  singleInterceptFallback = null;
  actionState.isWaiting = false;
  gameState.gamePhase = 'WAITING';
};

// 最终结算胡牌
// sourceDiscarderIndex: 抓炮时打出牌的人的index（自摸时为 -1）
// winTile: 胡的那张牌（抓炮时需要额外加入手牌）
const finalizeHu = (playerIndex, huResult, isSelfDraw, sourceDiscarderIndex = -1, winTile = null) => {
  // 扎鸟
  zhaNiao(playerIndex);
  const niaoInfo = gameState.zhaNiaoResult;
  const gangMultiplier = singleGangFlowerPlayer === playerIndex
    ? 2 ** Math.max(1, singleConsecutiveGangCount[playerIndex])
    : 1;
  const tingMultiplier = gameState.npcFirstTurnTing[playerIndex] ? 2 : 1;

  // 保存亮牌数据
  gameState.showdownHands = [
    [...gameState.handTiles],
    [...gameState.npcHands[1]],
    [...gameState.npcHands[2]],
    [...gameState.npcHands[3]],
  ];

  // 音效
  playWin();
  speak(isSelfDraw ? 'zimo' : 'hu');

  // 自动计分结算
  if (gameMode.value === 'single') {
    const baseAmount = Math.max(1, huResult.baseFan || 1)
      * (huResult.hardMultiplier || 1)
      * gangMultiplier
      * tingMultiplier;
    const losers = isSelfDraw
      ? [0, 1, 2, 3].filter(index => index !== playerIndex)
      : [sourceDiscarderIndex];
    losers.forEach(index => {
      const birdHit = niaoInfo?.pos === 'all' || niaoInfo?.pos === index;
      const pay = baseAmount * (birdHit ? 2 : 1);
      gameState.players[playerIndex].score += pay;
      gameState.players[index].score -= pay;
    });
  }
  settlementReference.value = {
    huType: huResult.type || '平胡',
    types: huResult.types || ['平胡'],
    fanBreakdown: huResult.fanBreakdown || [],
    baseFan: Math.max(1, huResult.baseFan || 1),
    hardMultiplier: huResult.hardMultiplier || 1,
    gangMultiplier,
    tingMultiplier,
    referenceFan: Math.max(1, huResult.baseFan || 1)
      * (huResult.hardMultiplier || 1)
      * gangMultiplier
      * tingMultiplier,
    zhaNiao: niaoInfo?.niaoTile != null
      ? [{ tile: niaoInfo.niaoTile, type: niaoInfo.type, pos: niaoInfo.pos }]
      : [],
  };

  // 记录赢家+赢牌，直接亮牌
  lastWinnerIdx.value = playerIndex;
  roundOutcomeText.value = '';
  lastWinTile.value = winTile;
  lastWinWasDiscard.value = !isSelfDraw;
  singleInterceptFallback = null;
  roundScoreChanges.value = gameState.players.map((player, index) => player.score - roundStartScores[index]);
  settlement.active = false;
  gameState.pendingDiHuChoice = null;
  gameState.gamePhase = 'WAITING';
};

const handleHu = () => {
  if (!actionState.canHu && !(isMyTurn() && gameState.handTiles.length % 3 === 2)) return;

  if (gameMode.value === 'multi') {
    clearActionState();
    multiAction('hu');
    return;
  }

  let handToCheck = [...gameState.handTiles];
  // 吃碰后手牌同样是 11/8/5/2 张；仅凭张数不能判定自摸。
  const claimedDiscard = singleClaimedDiscards[0];
  const isSelfDraw = !claimedDiscard && isMyTurn() && gameState.handTiles.length % 3 === 2;
  const discarderIndex = !isSelfDraw ? claimedDiscard?.fromPlayer ?? actionState.sourceIndex : -1;
  if (!isSelfDraw && !claimedDiscard && actionState.isWaiting && actionState.targetTile != null) {
    handToCheck.push(actionState.targetTile);
  }

  // 地胡带拖选择中...
  if (gameState.pendingDiHuChoice) return;

  clearActionState();
  executePlayerHu(handToCheck, isSelfDraw, discarderIndex);
};

// 地胡带拖：用户选择直接胡
const handleDiHuDirect = () => {
  if (!gameState.pendingDiHuChoice) return;
  const { handTiles, result } = gameState.pendingDiHuChoice;
  if (gameMode.value === 'multi') {
    multiAction('hu', 'dihu_direct');
    gameState.pendingDiHuChoice = null;
    return;
  }
  // 直接胡：使用原始结果（canDrag被设为false防止递归）
  const directResult = { ...result, canDrag: false, score: 6, type: "地胡" };
  finalizeHu(0, directResult, true);
};

// 地胡带拖：用户选择带拖（3张地牌用作一句话 = 3倍）
const handleDiHuDrag = () => {
  if (gameMode.value === 'multi') {
    multiAction('hu', 'dihu_drag');
    gameState.pendingDiHuChoice = null;
    return;
  }
  if (!gameState.pendingDiHuChoice) return;
  // 带拖表示放弃本次地胡，继续当前回合。
  gameState.pendingDiHuChoice = null;
};

const nextTurn = () => {
  actionState.isWaiting = false;
  actionState.canChi = actionState.canPeng = actionState.canGang = actionState.canHu = false;
  gameState.currentPlayerIndex = (gameState.currentPlayerIndex + 1) % 4;
  startTurnTimer();
  const delay = gameMode.value === 'spectate' ? 150 : 500;
  setTimeout(() => drawTile(gameState.currentPlayerIndex), delay);
};
</script>

<style scoped>
/* 基础容器 */
.app-container { display: flex; justify-content: center; align-items: center; width: 100vw; height: 100vh; height: 100dvh; background-color: #000; overflow: hidden; user-select: none; -webkit-user-select: none; }
body { overflow: hidden; margin: 0; }
.mahjong-desk * { cursor: default; }
input, button, .clickable, .action-btn.active, .emoji-option { cursor: pointer; }

/* The wrapper that handles the rotation */
#game-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
}

/* 麻将桌：固定尺寸，通过 transform scale 适配屏幕 */
.mahjong-desk { position: relative; width: 960px; height: 533px; background-color: #215c32; overflow: hidden; box-shadow: 0 0 30px #000; color: white; border: 4px solid #1a472a; border-radius: 10px; }

/* 准备遮罩层 */
.ready-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); display: flex; flex-direction: column; justify-content: center; align-items: center; z-index: 999; }
.ready-players { display: flex; gap: 40px; margin: 30px 0; }
.ready-player { display: flex; flex-direction: column; align-items: center; position: relative; }
.ready-avatar { width: 60px; height: 60px; border-radius: 10px; border: 3px solid #555; transition: 0.3s; }
.ready-avatar.is-ready { border-color: #4CAF50; box-shadow: 0 0 15px #4CAF50; }
.ready-badge { background: #4CAF50; color: white; padding: 2px 10px; border-radius: 10px; font-size: 12px; font-weight: bold; }
.room-player .ready-badge { position: static; }
.btn-ready { padding: 12px 40px; font-size: 20px; font-weight: bold; background: linear-gradient(145deg, #ffcc00, #ff9900); border: none; border-radius: 30px; cursor: pointer; color: white; box-shadow: 0 4px 15px rgba(255,153,0,0.5); transition: 0.2s; }
.btn-ready:active { transform: scale(0.95); }

/* 模式选择 + 联机大厅 */
.mode-select-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(10,60,30,0.92); display: flex; justify-content: center; align-items: center; z-index: 999; }
.mode-dialog { text-align: center; color: white; position: relative; overflow: hidden; transform: scale(1.1); margin-top: 2%; }
.mode-dialog h2 { font-size: 36px; margin-bottom: 18px; color: #4CAF50; font-family: 'Microsoft YaHei', '微软雅黑', sans-serif; font-weight: bold; }
.mode-btn { display: block; width: 260px; margin: 8px auto; padding: 14px; font-size: 18px; font-weight: bold; border: 2px solid #555; border-radius: 16px; cursor: pointer; background: rgba(255,255,255,0.1); color: white; transition: 0.2s; }
.mode-btn:hover { background: rgba(255,255,255,0.2); border-color: #ffd700; }
.mode-btn:active { background: rgba(255,255,255,0.3); transform: scale(0.95); }
.mode-btn:disabled { background: rgba(255,255,255,0.03); border-color: #333; color: #555; cursor: not-allowed; }

/* 移动端主菜单：竖屏大字大按钮 */
@media screen and (max-width: 1024px) and (orientation: portrait) {
  .mode-select-overlay {
    /* 主菜单不旋转，正常竖屏显示 */
  }
  .mode-dialog {
    transform: none;
    padding: 20px;
  }
  .mode-dialog h2 {
    font-size: 48px;
    margin-bottom: 40px;
  }
  .mode-btn {
    width: 80vw;
    max-width: 360px;
    padding: 18px;
    font-size: 22px;
    margin: 16px auto;
    border-radius: 20px;
  }
  .anime-emoji {
    font-size: 48px;
  }
}

/* 赛博动画 */
.mode-anime { display: flex; justify-content: center; gap: 12px; margin-bottom: 20px; }
.anime-emoji { font-size: 36px; display: inline-block; animation: cyberDance 1.5s ease-in-out infinite; }
.anime-emoji.a1 { animation-delay: 0s; }
.anime-emoji.a2 { animation-delay: 0.2s; }
.anime-emoji.a3 { animation-delay: 0.4s; }
.anime-emoji.a4 { animation-delay: 0.6s; }
.anime-emoji.a5 { animation-delay: 0.8s; }
.anime-emoji.a6 { animation-delay: 1.0s; }
@keyframes cyberDance {
  0%, 100% { transform: translateY(0) scale(1); opacity: 0.8; }
  25%  { transform: translateY(-12px) scale(1.2); opacity: 1; }
  50%  { transform: translateY(0) scale(0.9) rotate(-5deg); opacity: 0.7; }
  75%  { transform: translateY(-8px) scale(1.15) rotate(5deg); opacity: 1; }
}

/* 首页底部教程链接 */
.info-links { display: flex; justify-content: center; gap: 28px; margin-top: 10px; width: 100%; }
.info-link { font-size: 13px; color: #aaa; cursor: pointer; text-decoration: none; transition: color 0.2s; white-space: nowrap; }
.info-link:hover { color: #ffd700; text-decoration: underline; }

/* 首页底部图标栏（BGM + GitHub） */
.bottom-icons { display: flex; justify-content: center; align-items: center; gap: 14px; margin-top: 8px; }
.icon-btn { background: none; border: none; padding: 2px; font-size: 14px; cursor: pointer; color: #aaa; display: flex; align-items: center; justify-content: center; transition: color 0.2s; text-decoration: none; line-height: 1; width: 24px; height: 24px; }
.icon-btn:hover { color: #ffd700; }
.icon-btn svg { width: 14px; height: 14px; }

/* 内容弹窗（竖屏，右上X关闭） */
.info-overlay { position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; height: 100dvh; background: rgba(0,0,0,0.92); z-index: 999999; display: flex; align-items: center; justify-content: center; }
.info-panel { position: relative; width: 100vw; height: 100vh; height: 100dvh; max-width: none; background: #1a1a2e; border-radius: 0; overflow: hidden; }
.info-close { position: absolute; top: 16px; right: 20px; z-index: 999; background: rgba(0,0,0,0.7); border: 2px solid rgba(255,255,255,0.4); color: white; font-size: 24px; width: 42px; height: 42px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.2s; line-height: 1; }
.info-close:hover { background: #e81123; border-color: #e81123; }
.info-iframe { width: 100%; height: 100%; border: none; }
.info-video-wrap { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: #000; position: relative; }
.info-video { width: 100%; height: 100%; object-fit: contain; outline: none; }
.info-text { padding: 40px 40px 60px; color: #ccc; height: 100%; overflow-y: auto; box-sizing: border-box; }
.info-text h3 { color: #ffd700; font-size: 22px; margin: 0 auto 24px; text-align: center; display: block; width: 100%; }
.info-text h4 { color: #ddd; font-size: 15px; margin: 18px 0 8px; }
.info-text p { font-size: 13px; line-height: 1.8; margin: 0 0 12px; color: #aaa; }

/* 桌面端：协议文字放大 125% */
@media screen and (min-width: 1025px) {
  .info-text h3 { font-size: 28px; }
  .info-text h4 { font-size: 19px; }
  .info-text p { font-size: 16px; }
}

/* 手机端弹窗适配 */
@media screen and (max-width: 1024px) {
  .info-panel { width: 100vw; height: 100vh; height: 100dvh; }
  .info-text { padding: 60px 20px 60px; }
  .info-close { top: 20px; right: 16px; width: 44px; height: 44px; font-size: 26px; }
}

.lobby-dialog { text-align: center; color: white; padding: 20px; }
.lobby-dialog h2 { font-size: 22px; margin-bottom: 18px; color: #ffd700; font-family: 'Microsoft YaHei', '微软雅黑', sans-serif; font-weight: bold; }
.lobby-input { display: block; width: 220px; margin: 10px auto; padding: 10px 14px; font-size: 16px; border: 2px solid #555; border-radius: 10px; background: rgba(255,255,255,0.1); color: white; text-align: center; outline: none; }
.lobby-input:focus { border-color: #ffd700; }
.lobby-input.room-code { font-size: 24px; letter-spacing: 8px; text-transform: uppercase; }

/* 昵称行：记忆框 + 输入框 + 骰子 */
.nickname-row { display: flex; align-items: center; justify-content: center; gap: 8px; width: 280px; margin: 10px auto; }
.nickname-row .lobby-input { margin: 0; flex: 1; min-width: 0; }
.nick-btn { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; color: #ccc; font-size: 16px; cursor: pointer; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; transition: all 0.2s; flex-shrink: 0; }
.nick-btn:hover { background: rgba(255,255,255,0.18); color: #ffd700; border-color: #ffd700; }
/* 记忆弹出框 */
.memory-wrap { position: relative; }
.memory-popup { position: absolute; right: calc(100% + 8px); top: 0; background: #1a1a2e; border: 1px solid #444; border-radius: 8px; padding: 8px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; width: 155px; z-index: 99; }
.memory-chip { background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; color: #ddd; font-size: 13px; padding: 5px 10px; cursor: pointer; transition: all 0.15s; white-space: nowrap; text-align: center; }
.memory-chip:hover { background: #ffd700; color: #1a1a2e; border-color: #ffd700; }
.lobby-btn { display: block; width: 250px; margin: 10px auto; padding: 12px; font-size: 16px; font-weight: bold; border: none; border-radius: 12px; cursor: pointer; color: white; transition: 0.2s; }
.lobby-btn.create { background: linear-gradient(145deg, #4CAF50, #2E7D32); }
.lobby-btn.join { background: linear-gradient(145deg, #2196F3, #1565C0); }
.lobby-btn:disabled { opacity: 0.4; cursor: default; }
.lobby-divider { margin: 16px 0; color: #888; font-size: 14px; }
.lobby-error { color: #f44336; margin: 8px 0; font-size: 14px; }
.lobby-back { margin-top: 16px; background: none; border: none; color: #999; cursor: pointer; font-size: 14px; }
.lobby-info { color: #aaa; font-size: 13px; margin: 10px 0; }
.room-players { display: flex; flex-direction: column; gap: 8px; margin: 15px 0; }
.room-player { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; background: rgba(255,255,255,0.08); border-radius: 8px; font-size: 15px; }
.room-player.empty { color: #666; }
.room-rules-card { width: 250px; margin: 10px auto; padding: 10px 12px; box-sizing: border-box; border: 1px solid rgba(226,190,121,.22); border-radius: 12px; background: rgba(0,0,0,.18); }
.room-rules-title { color: #edce87; font-size: 12px; font-weight: bold; margin-bottom: 6px; text-align: left; }
.rule-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: #b9c8c0; font-size: 12px; margin: 5px 0; }
.rule-option select { min-width: 98px; padding: 4px 7px; border: 1px solid rgba(226,190,121,.25); border-radius: 7px; background: #102a20; color: #f4ead2; outline: none; }
.rule-option input { accent-color: #c49a52; }
.rule-option .rule-number-input { width: 98px; box-sizing: border-box; padding: 4px 7px; border: 1px solid rgba(226,190,121,.25); border-radius: 7px; background: #102a20; color: #f4ead2; }
.room-rule-summary { margin: -10px 0 12px; color: #9eb2a8; font-size: 11px; }
.settlement-reference { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px 10px; margin: 8px 0 12px; padding: 8px 10px; background: rgba(226,190,121,.08); border: 1px solid rgba(226,190,121,.24); border-radius: 10px; color: #c9d5ce; font-size: 11px; }
.settlement-reference strong { color: #edce87; }
.settlement-reference small { flex-basis: 100%; color: #82958b; }
.settlement-birds { flex-basis: 100%; display: flex; justify-content: center; gap: 10px; margin-top: 4px; }
.settlement-bird { display: flex; align-items: center; gap: 5px; padding: 4px 7px; border-radius: 7px; background: rgba(0,0,0,.16); }
.settlement-bird small { flex-basis: auto; color: #d8c58f; white-space: nowrap; }
.bird-tile { position: relative; display: inline-block; width: 25px; height: 36px; }
.bird-tile .showdown-tile-bg { position: absolute; inset: 0; width: 100%; height: 100%; }
.bird-tile .showdown-tile-face { position: absolute; z-index: 2; top: 3px; left: 50%; width: 20px; height: 27px; transform: translateX(-50%); }
.score-pay-btn { min-width: 76px; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; border: 1px solid rgba(255,255,255,.12); border-radius: 7px; background: rgba(0,0,0,.22); padding: 4px 7px; cursor: pointer; }
.score-pay-btn strong { font-size: 12px; line-height: 1.2; }
.score-pay-btn small { color: #9aada3; font-size: 9px; line-height: 1.2; }
.score-pay-btn:hover { border-color: #d9b36c; }

/* 牌墙 */
.walls-container { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 55%; height: 50%; pointer-events: none; z-index: 1;}
.wall { position: absolute; display: flex; }

/* 对家牌堆位置调整区 */
.wall-top { top: -8px; left: 50%; transform: translateX(-50%); }
.wall-bottom { bottom: -30px; left: 50%; transform: translateX(-50%); }
.wall-left { top: 45%; left: -10px; transform: translateY(-50%); flex-direction: column; }
.wall-right { top: 45%; right: -10px; transform: translateY(-50%); flex-direction: column; }
.wall-stack-wrapper { position: relative; }
.h-stack { width: 24px; height: 34px; margin: -1px; }
.v-stack { width: 34px; height: 24px; margin: -1px; }
.stack-bottom { position: absolute; top: 0; left: 0; }
.stack-top { position: absolute; top: -10px; left: 0; z-index: 2; }
.h-bg { width: 24px; height: 34px; }
.v-bg { width: 34px; height: 24px; }

/* 扳王 UI 调整区 */
.di-face { background: white; border: 1px solid #ccc; border-radius: 2px; box-shadow: 0 0px 0px rgba(0,0,0,0.6); z-index: 5;}
.h-face { top: -11px; left: 2px; width: 18px; height: 25px; }
.v-face { top: -15px; left: 7px; width: 18px; height: 28px; transform: rotate(-90deg); }

/* 头像与分数板 — 紧凑排列 */
.avatar-box { display: flex; flex-direction: column; align-items: center; width: 50px; z-index: 10; transition: 0.3s; opacity: 0.7; line-height: 1.1; }
.avatar-img { width: 38px; height: 38px; border-radius: 8px; border: 2px solid #444; background: #fff; }
.active-glow { opacity: 1; transform: scale(1.05); }
.active-glow .avatar-img { border-color: #ffd700; box-shadow: 0 0 12px #ffd700; }
.name { font-size: 11px; margin-top: 1px; text-shadow: 1px 1px 2px #000; line-height: 1.2; }
.ting-badge { display: inline-block; background: #ff5722; color: white; font-size: 9px; padding: 0px 3px; border-radius: 6px; margin-left: 2px; vertical-align: middle; font-weight: bold; }
.score { font-size: 13px; font-weight: bold; margin-top: 0px; text-shadow: 1px 1px 2px #000; line-height: 1.2; }
.score-up { color: #4CAF50; }
.score-down { color: #F44336; }

/* 亮牌展示面板 */
.showdown-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.85); display: flex; justify-content: center; align-items: center; z-index: 1000; }
.showdown-panel { width: min(720px, 90%); background: #1a3a1a; border: 3px solid #ffd700; border-radius: 12px; padding: 15px 25px; text-align: center; color: white; max-width: 90%; }
.showdown-panel h3 { color: #ffd700; margin: 0 0 10px; font-size: 18px; }
.showdown-row { display: flex; align-items: center; gap: 10px; margin: 6px 0; background: rgba(255,255,255,0.1); padding: 4px 8px; border-radius: 6px; }
.showdown-name { font-size: 13px; font-weight: bold; min-width: 40px; }
.showdown-tiles { min-width: 0; display: flex; gap: 2px; flex-wrap: wrap; flex: 1; }
.showdown-tile-wrapper { position: relative; width: 22px; height: 32px; display: inline-block; margin-right: 1px; }
.showdown-tile-bg { position: absolute; top: 0; left: 23px; width: 24px; height: 34px; }
.showdown-tile-face { position: absolute; top: 1px; left: 25px; width: 20px; height: 30px; }

/* showdown 赢家行高亮 */
.showdown-row.winner-row { background: rgba(255,215,0,0.2); border-radius: 8px; padding: 4px 8px; }
.showdown-name.winner-name { color: #ffd700; font-weight: bold; text-shadow: 0 0 6px rgba(255,215,0,0.5); }

/* 删掉原来的结算相关样式 */
.showdown-tile-bg { position: absolute; width: 100%; height: 100%; z-index: 0; transform: translateX(-12px); }
.showdown-tile-face { position: absolute; top: 1px; left: 85%; transform: translate(-35%); width: 19px; height: 26px; z-index: 2; }
.showdown-score { font-size: 14px; font-weight: bold; min-width: 45px; text-align: right; }
.showdown-round { font-size: 13px; margin: 8px 0; color: #aaa; }

/* 局数角标 */
.round-badge { position: absolute; top: 8px; right: 12px; background: rgba(0,0,0,0.5); color: #ffd700; padding: 2px 10px; border-radius: 10px; font-size: 13px; font-weight: bold; z-index: 50; }

/* === 排版容器：解决重叠问题 === */
.cards-container-top { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.cards-container-side { display: flex; flex-direction: row; align-items: center; gap: 15px; }

.player-top { position: absolute; top: 15px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 15px; }
.player-left { position: absolute; left: 15px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 10px; }
.player-right { position: absolute; right: 15px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; align-items: center; gap: 10px; }

.hand-tiles-right, .hand-tiles-left { display: flex; flex-direction: column; gap: -5px; }
.tile-back-side { width: 18px; height: 28px; margin-top: -10px; } 
.tile-back-top { width: 26px; height: 36px; margin-left: 0px; }

/* === 极致精简且带 3D 旋转的 NPC 副露区 === */
.npc-exposed { display: flex; gap: 1px; } 
.left-exposed, .right-exposed { flex-direction: column; }

/* 为顶家压缩一下横向吃碰的空间 */
.rotator-top { position: relative; width: 24px; height: 34px; }
.rotator-top .center-tile-bg { width: 100%; height: 100%; position: absolute; top:0; left:0; }
.rotator-top .center-tile-face { position: absolute; top: 1px; left: 50%; transform: translateX(-50%); width: 18px; height: 26px; z-index: 2; }

/* 侧边容器：专门用来旋转而不破坏布局 */
.npc-exposed-wrapper-side { width: 34px; height: 24px; position: relative; display: flex; justify-content: center; align-items: center; }
.rotator { width: 24px; height: 34px; position: relative; } 
.rotator-left { transform: rotate(-90deg); }  /* 上家 */
.rotator-right { transform: rotate(90deg); }  /* 下家 */
.rotator .center-tile-bg { width: 100%; height: 100%; position: absolute; top:0; left:0; }
.rotator .center-tile-face { position: absolute; top: 1px; left: 50%; transform: translateX(-50%); width: 18px; height: 26px; z-index: 2; }


/* 我的手牌区 */
.player-bottom { position: absolute; bottom: 15px; left: 50%; transform: translateX(-50%); display: flex; align-items: flex-end; gap: 15px; z-index: 20; }
.hand-tiles-bottom { display: flex; align-items: flex-end; height: 75px; }

.exposed-area { display: flex; gap: 8px; margin-right: 15px; }
.exposed-group { display: flex; gap: 2px; border-radius: 5px; }
.exposed-tile { width: 34px; height: 48px; }
.exposed-tile .center-tile-face { top: 2px; left: 50%; width: 28px; height: 28px; transform: translateX(-50%); }

.hand-tile-wrapper { position: relative; width: 44px; height: 64px; cursor: pointer; transition: 0.2s; margin-left: 0.5px; }
.hand-tile-wrapper:first-child { margin-left: 0; }
.hand-tile-wrapper.selected { transform: translateY(-15px); }
.hand-tile-wrapper.dragging { opacity: 0.4; transform: scale(0.9); }
.hand-tile-wrapper.drag-over { border-left: 3px solid #ffd700; }
.new-drawn-tile { margin-left: 12px !important; }

.tile-bg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1; }
.tile-face { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: 36px; height: 48px; z-index: 2; }

/* 头像可点击提示 */
.avatar-img.clickable { cursor: pointer; }
.avatar-img.clickable:hover { transform: scale(1.15); filter: brightness(1.2); transition: 0.2s; }

/* 头像选择器（已改 inline style，此处仅保留面板图片的 hover 效果） */
.avatar-option:hover { border-color: #ffd700 !important; transform: scale(1.08) !important; }

/* 动作按钮 */
.action-buttons { position: absolute; bottom: 85px; right: 10%; display: flex; gap: 5px; z-index: 100; }
.action-btn { width: 44px; height: 44px; border-radius: 50%; background: #555; border: 2px solid #333; color: #aaa; display: flex; justify-content: center; align-items: center; font-weight: bold; font-size: 16px; transition: 0.3s; cursor: pointer; -webkit-appearance: none; padding: 0; outline: none; }
.action-btn.active { background: linear-gradient(145deg, #ffcc00, #ff9900); border-color: #fff; color: #fff; cursor: pointer; box-shadow: 0 4px 10px rgba(255,215,0,0.5); }
.action-btn.active:active { transform: scale(0.9); }
.action-btn.pass.active { background: linear-gradient(145deg, #66bb6a, #43a047); }
.action-btn.tuo { background: #444; border-color: #666; color: #aaa; }
.action-btn.tuo.active { background: linear-gradient(145deg, #9c27b0, #7b1fa2); border-color: #ce93d8; color: #fff; box-shadow: 0 4px 10px rgba(156,39,176,0.5); }
.action-btn.sort.active { background: linear-gradient(145deg, #3c8a66, #215c43); border-color: #9bd1b4; box-shadow: 0 4px 12px rgba(42,118,82,.42); }

/* 中央区域：骰子+弃牌池 — 调 top 的百分比整体上下移动 */
.center-area { position: absolute; top: 52%; left: 50%; transform: translate(-50%, -50%); width: 340px; height: 230px; z-index: 2; }
.dice-circle { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 64px; height: 64px; border: 2px solid rgba(255, 215, 0, 0.6); border-radius: 50%; display: flex; justify-content: center; align-items: center; gap: 4px; background: rgba(0,0,0,0.4); z-index: 10; }
.dice { width: 18px; height: 18px; }
.dice-circle.dice-rolling { animation: dice-cup-shake .16s ease-in-out infinite alternate; box-shadow: 0 0 22px rgba(237,206,135,.55); }
.dice-circle.dice-rolling .dice:first-child { animation: dice-spin-left .3s linear infinite; }
.dice-circle.dice-rolling .dice:last-child { animation: dice-spin-right .27s linear infinite; }
@keyframes dice-cup-shake { from { transform: translate(-50%, -50%) rotate(-4deg) scale(.96); } to { transform: translate(-50%, -50%) rotate(4deg) scale(1.04); } }
@keyframes dice-spin-left { to { transform: rotate(360deg); } }
@keyframes dice-spin-right { to { transform: rotate(-360deg); } }

/* 扎鸟展示 */
.zha-niao-display { position: absolute; top: 5px; right: -40px; z-index: 10; display: flex; flex-direction: column; align-items: center; }
.niao-bg { width: 28px; height: 40px; }
.niao-face { position: absolute; top: 1px; width: 22px; height: 30px; z-index: 2; }
.niao-label { font-size: 10px; color: #ffd700; font-weight: bold; text-shadow: 0 0 5px #000; margin-top: 2px; white-space: nowrap; }

/* 弃牌池：10列网格，带背景防重叠 */
.discard-pool { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5; display: grid; grid-template-columns: repeat(12, 26px); grid-template-rows: repeat(6, 38px); gap: 1px; justify-content: center; align-content: center; }
.center-tile-wrapper { position: relative; width: 28px; height: 38px; z-index: 1; }
.center-tile-bg { position: absolute; width: 100%; height: 100%; z-index: 0; }
.center-tile-face { position: absolute; top: 3px; left: 50%; transform: translateX(-50%); width: 22px; height: 28px; z-index: 2; }
/* 重叠的牌增加z-index和阴影 */
.center-tile-wrapper:nth-child(n+15) { z-index: 3; }
.center-tile-wrapper:nth-child(n+25) { z-index: 4; }
.center-tile-wrapper:nth-child(n+35) { z-index: 5; }
.center-tile-wrapper:nth-child(n+45) { z-index: 6; }
.gang-display-tile { filter: drop-shadow(0 0 5px rgba(237,206,135,.8)); }
.gang-display-tile::after { content: '杠'; position: absolute; right: -3px; top: -5px; z-index: 8; padding: 0 3px; border-radius: 5px; background: #9b392e; color: #ffe8b0; font-size: 8px; line-height: 13px; }
.gang-waiting-banner { position: absolute; left: 50%; bottom: -31px; transform: translateX(-50%); z-index: 30; white-space: nowrap; padding: 5px 12px; border: 1px solid rgba(226,190,121,.35); border-radius: 12px; background: rgba(5,25,18,.82); color: #edce87; font-size: 11px; }
.gang-draw-overlay { position: absolute; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; background: rgba(2,11,8,.76); backdrop-filter: blur(7px); }
.gang-draw-dialog { width: 360px; padding: 24px; text-align: center; border: 1px solid rgba(226,190,121,.58); border-radius: 20px; background: linear-gradient(155deg, #183b2d, #0b2018); box-shadow: 0 24px 65px rgba(0,0,0,.52); }
.gang-draw-kicker { color: #a98d58; font-size: 10px; letter-spacing: 2px; }
.gang-draw-dialog h3 { margin: 4px 0; color: #edce87; font-size: 22px; }
.gang-draw-dialog p { margin: 0 0 15px; color: #91a59a; font-size: 11px; }
.gang-choice-tiles { display: flex; justify-content: center; gap: 12px; margin: 8px 0 18px; }
.gang-choice-tile { position: relative; width: 62px; height: 88px; padding: 0; border: 2px solid transparent; border-radius: 9px; background: transparent; opacity: .42; }
.gang-choice-tile.legal { opacity: 1; border-color: #d9b36c; box-shadow: 0 0 18px rgba(217,179,108,.35); cursor: pointer; }
.gang-choice-bg, .gang-choice-face { position: absolute; left: 50%; transform: translateX(-50%); }
.gang-choice-bg { top: 0; width: 52px; height: 72px; }
.gang-choice-face { top: 5px; width: 42px; height: 55px; z-index: 2; }
.gang-choice-tile span { position: absolute; left: 0; right: 0; bottom: 0; color: #b5c4bc; font-size: 9px; }
.gang-choice-tile.legal span { color: #f2d58e; }
.gang-pass-btn { padding: 9px 22px; border: 1px solid rgba(226,190,121,.3); border-radius: 12px; background: rgba(255,255,255,.06); color: #d2ddd7; cursor: pointer; }
.gang-pass-btn:hover { border-color: #d9b36c; background: rgba(217,179,108,.1); }

/* =========================================================
   响应式适配：桌面端直接显示，移动端自动缩放
   ========================================================= */
/* 手机/平板：全屏显示 */
@media screen and (max-width: 1024px) {
  #game-wrapper {
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
}

/* 手机竖屏：JS 动态控制 transform，CSS 只负责布局容器 */
@media screen and (max-width: 1024px) and (orientation: portrait) {
  .mahjong-desk:not(.in-menu) {
    /* transform 由 updateGameScale() 直接设置 */
  }
}

/* 手动结算 */
.settlement-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.85); display: flex; justify-content: center; align-items: center; z-index: 1000; }
.settlement-panel { background: #1a3a1a; border: 3px solid #ffd700; border-radius: 12px; padding: 20px; text-align: center; color: white; min-width: 280px; }
.settlement-panel h3 { color: #ffd700; margin: 0 0 10px; }
.settlement-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 6px 0; padding: 6px 10px; background: rgba(255,255,255,0.1); border-radius: 8px; }
.settlement-row.winner-row { background: rgba(255,215,0,0.3) !important; border: 2px solid #ffd700 !important; box-shadow: 0 0 16px rgba(255,215,0,0.5) !important; }
.settlement-name { font-size: 14px; font-weight: bold; }
.settlement-name.winner-name { color: #ffd700; font-size: 16px; text-shadow: 0 0 8px rgba(255,215,0,0.6); }
.settlement-winner { color: #ffd700; font-size: 14px; }
.settlement-winner-tiles { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px; margin: 4px 0; }
.settlement-winner-tiles .showdown-tile-wrapper { width: 24px; height: 34px; position: relative; display: inline-block; }
.settlement-winner-tiles .showdown-tile-bg { width: 24px; height: 34px; position: absolute; top: 0; left: 0; }
.settlement-winner-tiles .showdown-tile-face { width: 24px; height: 34px; position: absolute; top: 0; left: 0; }
.settlement-pay-btn { padding: 6px 14px; font-size: 13px; background: linear-gradient(145deg, #ff9800, #f57c00); border: none; border-radius: 8px; color: white; cursor: pointer; font-weight: bold; }
.settlement-confirm-btn { padding: 6px 10px; font-size: 12px; background: #555; border: 1px solid #888; border-radius: 8px; color: white; cursor: pointer; margin-left: 4px; }
.settlement-confirm-btn:disabled { opacity: 0.3; cursor: default; }

/* 数字键盘 */
.numpad-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9); display: flex; justify-content: center; align-items: center; z-index: 1001; }
.numpad-panel { background: #222; border: 2px solid #ffd700; border-radius: 12px; padding: 16px; text-align: center; color: white; position: relative; }
.numpad-close { position: absolute; top: 6px; right: 10px; font-size: 18px; color: #999; cursor: pointer; }
.numpad-close:hover { color: #fff; }
.numpad-panel h4 { margin: 0 0 8px; color: #ffd700; }
.numpad-display { font-size: 28px; font-weight: bold; margin: 8px 0; padding: 6px 20px; background: #111; border-radius: 8px; min-width: 100px; }
.numpad-grid { display: grid; grid-template-columns: repeat(3, 56px); gap: 6px; justify-content: center; }
.numpad-key { width: 56px; height: 44px; font-size: 20px; font-weight: bold; border: none; border-radius: 8px; cursor: pointer; background: #444; color: white; }
.numpad-key:hover { background: #666; }
.numpad-clear { background: #c62828; }
.numpad-ok { background: #2e7d32; }

/* 地胡带拖选择弹窗 */
.dihu-choice-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); display: flex; justify-content: center; align-items: center; z-index: 1000; }
.dihu-dialog { background: #2d5a3d; border: 3px solid #ffd700; border-radius: 15px; padding: 30px; text-align: center; color: white; }
.dihu-dialog h3 { font-size: 24px; margin: 0 0 15px; color: #ffd700; }
.dihu-dialog p { margin: 0 0 20px; font-size: 16px; }
.dihu-btn { display: block; width: 200px; margin: 10px auto; padding: 12px; font-size: 18px; font-weight: bold; border: none; border-radius: 30px; cursor: pointer; color: white; transition: 0.2s; }
.dihu-btn.direct { background: linear-gradient(145deg, #4CAF50, #2E7D32); }
.dihu-btn.drag { background: linear-gradient(145deg, #ff9800, #f57c00); }
.dihu-btn:active { transform: scale(0.95); }

/* ===== 顶部控制栏（BGM / 语音 / 聊天，在游戏区域内） ===== */
.top-controls { position: absolute; top: 10px; right: 100px; z-index: 99999; display: flex; gap: 3px; }

/* 左上角返回、刷新与网络信号 */
.game-navigation { position: absolute; top: 10px; left: 12px; z-index: 99999; display: flex; align-items: center; gap: 6px; }
.game-navigation .game-back-btn { font-size: 22px; }
.game-navigation .refresh-btn { font-size: 18px; }
.game-navigation .ctrl-btn:focus-visible { outline: 2px solid #edce87; outline-offset: 2px; }
.net-signal { display: flex; align-items: flex-end; gap: 2px; height: 18px; }
.net-bar { width: 4px; border-radius: 1px; background: #333; transition: background 0.3s; }
.net-bar:nth-child(1) { height: 5px; } .net-bar:nth-child(2) { height: 9px; }
.net-bar:nth-child(3) { height: 13px; } .net-bar:nth-child(4) { height: 17px; }
.net-bar.active { background: #4CAF50; }
.ctrl-btn { background: rgba(0,0,0,0.4); color: white; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 2px 6px; font-size: 15px; cursor: pointer; display: flex; align-items: center; gap: 2px; }
.ctrl-btn:hover { background: rgba(0,0,0,0.7); }

/* 手机首页：隐藏绿色游戏框 */
@media screen and (max-width: 1024px) and (orientation: portrait) {
  .mahjong-desk.in-menu { background-color: transparent; border-color: transparent; box-shadow: none; }
}
/* 麦克风按钮 + 音量条 */
.mic-btn { flex-direction: column; gap: 1px; min-width: 28px; }
.mic-icon { line-height: 1; }
.mic-bars { display: flex; gap: 1px; height: 8px; align-items: flex-end; }
.mic-bar { width: 3px; height: 3px; background: #444; border-radius: 1px; transition: height 0.1s, background 0.1s; }
.mic-bar.active { background: #4CAF50; }
.mic-bar:nth-child(1).active { height: 4px; }
.mic-bar:nth-child(2).active { height: 5px; }
.mic-bar:nth-child(3).active { height: 6px; }
.mic-bar:nth-child(4).active { height: 7px; }
.mic-bar:nth-child(5).active { height: 8px; }

/* ===== 视觉焕新：深漆、青玉与暖铜 ===== */
:global(html), :global(body) { background: #07140f; }
.app-container { min-height: 100vh; background: radial-gradient(circle at 50% 42%, rgba(36,112,76,.24), transparent 42%), linear-gradient(145deg, #07110d, #10241b 52%, #07110d); }
#game-wrapper { display: flex; align-items: center; justify-content: center; }
.mahjong-desk { background-color: #174d38; background-image: radial-gradient(ellipse at center, rgba(53,142,98,.36), transparent 55%), repeating-linear-gradient(135deg, rgba(255,255,255,.012) 0 1px, transparent 1px 5px); border: 5px solid #6f4b27; border-radius: 18px; box-shadow: inset 0 0 0 2px #c39a58, inset 0 0 55px rgba(0,0,0,.34), 0 28px 70px rgba(0,0,0,.65); }
.mahjong-desk::after { content: ''; position: absolute; inset: 8px; border: 1px solid rgba(226,190,121,.22); border-radius: 11px; pointer-events: none; z-index: 0; }
.mahjong-desk.in-menu { border-color: transparent; box-shadow: none; background: transparent; }
.mahjong-desk.in-menu::after { display: none; }
.mode-select-overlay { background: radial-gradient(circle at 20% 20%, rgba(202,157,81,.12), transparent 23%), radial-gradient(circle at 80% 76%, rgba(55,138,94,.18), transparent 27%); }
.mode-dialog { width: 390px; padding: 28px 34px 20px; box-sizing: border-box; margin-top: 0; transform: none; background: linear-gradient(155deg, rgba(23,46,37,.97), rgba(8,22,17,.98)); border: 1px solid rgba(226,190,121,.42); border-radius: 26px; box-shadow: 0 24px 70px rgba(0,0,0,.52), inset 0 1px rgba(255,255,255,.07); }
.brand-mark { width: 46px; height: 46px; margin: 0 auto 8px; display: grid; place-items: center; border: 1px solid #d9b36c; border-radius: 14px; transform: rotate(45deg); background: linear-gradient(145deg, #bf3d32, #7e201d); box-shadow: 0 8px 22px rgba(116,25,22,.4); }
.brand-mark span { transform: rotate(-45deg); color: #f8e5b8; font: 700 23px/1 'STKaiti','KaiTi',serif; }
.brand-kicker { color: #b99a61; font-size: 9px; letter-spacing: 3px; margin-top: 11px; }
.mode-dialog h2 { color: #f7e8c4; font: 700 34px/1.2 'STKaiti','KaiTi','Microsoft YaHei',serif; letter-spacing: 7px; margin: 3px 0 2px; text-shadow: 0 2px 12px rgba(0,0,0,.4); }
.mode-subtitle { margin: 0 0 14px; color: #8fa79b; font-size: 12px; letter-spacing: 3px; }
.mode-actions { display: grid; gap: 7px; }
.difficulty-select { display: grid; gap: 7px; }
.difficulty-title { color: #e5c67e; font-size: 16px; font-weight: 800; margin-bottom: 3px; text-align: center; }
.difficulty-btn { width: 100%; min-height: 55px; padding: 8px 13px; display: flex; align-items: center; justify-content: space-between; text-align: left; color: #f4ead2; border: 1px solid rgba(218,184,116,.18); border-radius: 14px; background: rgba(255,255,255,.035); cursor: pointer; transition: .2s ease; }
.difficulty-btn span:first-child { display: grid; gap: 2px; }
.difficulty-btn strong { font-size: 15px; }
.difficulty-btn small { color: rgba(244,234,210,.62); font-size: 11px; }
.difficulty-btn:hover, .difficulty-btn.selected { border-color: rgba(114,186,137,.65); background: rgba(42,116,79,.28); transform: translateY(-1px); }
.difficulty-back { margin-top: 3px; padding: 7px; border: 0; color: rgba(244,234,210,.68); background: transparent; cursor: pointer; }
.difficulty-back:hover { color: #e5c67e; }
.mode-btn { width: 100%; min-height: 55px; margin: 0; padding: 8px 12px; display: flex; align-items: center; gap: 12px; text-align: left; color: #f4ead2; border: 1px solid rgba(218,184,116,.18); border-radius: 14px; background: rgba(255,255,255,.035); box-shadow: inset 0 1px rgba(255,255,255,.025); transition: .22s ease; }
.mode-btn:hover { transform: translateY(-2px); border-color: rgba(226,190,121,.65); background: rgba(218,184,116,.09); box-shadow: 0 10px 22px rgba(0,0,0,.22); }
.mode-btn:active { transform: translateY(0) scale(.99); }
.mode-btn.primary { background: linear-gradient(110deg, rgba(42,116,79,.46), rgba(28,73,53,.42)); border-color: rgba(114,186,137,.45); }
.mode-icon { width: 34px; height: 34px; flex: 0 0 34px; display: grid; place-items: center; border-radius: 10px; background: #234e3b; color: #e5c47f; border: 1px solid rgba(229,196,127,.25); font-family: 'STKaiti','KaiTi',serif; }
.mode-copy { display: flex; flex: 1; flex-direction: column; gap: 3px; }
.mode-copy strong { font-size: 15px; letter-spacing: 1px; }
.mode-copy small { color: #81998e; font-size: 10px; font-weight: 400; letter-spacing: .5px; }
.mode-arrow { color: #d9b36c; font-size: 24px; font-weight: 300; }
.mode-status { color: #6f8178; font-size: 10px; padding: 3px 7px; border: 1px solid #394d43; border-radius: 10px; }
.mode-btn:disabled { opacity: .46; background: rgba(255,255,255,.02); border-color: rgba(255,255,255,.06); }
.info-links { gap: 18px; margin-top: 13px; }
.info-link { color: #778b82; font-size: 11px; }
.bottom-icons { margin-top: 4px; }
.icon-btn { color: #71847b; }

.avatar-box { opacity: .82; padding: 5px 4px; border-radius: 12px; background: rgba(4,18,13,.34); backdrop-filter: blur(4px); }
.avatar-img { border-color: rgba(229,196,127,.38); border-radius: 10px; box-shadow: 0 5px 12px rgba(0,0,0,.28); }
.active-glow { opacity: 1; background: rgba(19,69,48,.75); }
.active-glow .avatar-img { border-color: #e8c675; box-shadow: 0 0 0 2px rgba(232,198,117,.18), 0 0 18px rgba(232,198,117,.55); }
.score-up { color: #72d59c; } .score-down { color: #ff8176; }
.round-badge, .ctrl-btn { background: rgba(5,20,15,.72); border: 1px solid rgba(226,190,121,.25); color: #e3c27b; backdrop-filter: blur(7px); }
.round-badge { padding: 5px 12px; border-radius: 9px; letter-spacing: 1px; }
.ctrl-btn { border-radius: 9px; }
.ctrl-btn:hover { background: rgba(35,82,61,.92); border-color: #d9b36c; color: #fff1c8; }
.dice-circle { border-color: rgba(226,190,121,.42); background: rgba(5,25,18,.66); box-shadow: inset 0 0 18px rgba(0,0,0,.28), 0 5px 18px rgba(0,0,0,.22); }
.action-btn { border: 1px solid rgba(255,255,255,.1); background: rgba(12,29,23,.78); color: #65766e; box-shadow: 0 6px 14px rgba(0,0,0,.25); }
.action-btn.active { background: linear-gradient(145deg, #d6a94f, #986a24); border-color: #f6dda4; box-shadow: 0 6px 18px rgba(193,139,44,.38); }
.ctrl-btn { box-sizing: border-box; width: 34px; height: 34px; min-width: 34px; min-height: 34px; padding: 0; justify-content: center; line-height: 1; }
.mic-btn { flex-direction: row; }
.mic-icon { display: inline-flex; width: 20px; height: 20px; align-items: center; justify-content: center; line-height: 20px; }
.showdown-tile-wrapper > .showdown-tile-bg { inset: 0; width: 100%; height: 100%; transform: none; }
.showdown-tile-wrapper > .showdown-tile-face { top: 3px; left: 50%; width: 18px; height: 25px; transform: translateX(-50%); }
.bird-tile > .showdown-tile-bg { inset: 0; width: 100%; height: 100%; transform: none; }
.bird-tile > .showdown-tile-face { top: 4px; left: 50%; width: 19px; height: 26px; transform: translateX(-50%); }
.ready-overlay, .settlement-overlay, .showdown-overlay, .numpad-overlay, .dihu-choice-overlay { background: rgba(2,11,8,.78); backdrop-filter: blur(8px); }
.lobby-dialog, .settlement-panel, .showdown-panel, .numpad-panel, .dihu-dialog { background: linear-gradient(155deg, #183b2d, #0b2018); border: 1px solid rgba(226,190,121,.55); border-radius: 20px; box-shadow: 0 22px 60px rgba(0,0,0,.48); }
.lobby-dialog { min-width: 310px; box-sizing: border-box; padding: 28px; }
.create-room-dialog { width: min(620px, calc(100vw - 48px)); padding: 18px 26px; }
.create-room-dialog h2 { margin: 0 0 10px; }
.create-room-dialog .nickname-row { margin: 6px auto; }
.create-room-dialog .room-rules-card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 28px;
  row-gap: 2px;
  width: 100%;
  margin: 8px auto;
  padding: 9px 18px;
}
.create-room-dialog .room-rules-title { grid-column: 1 / -1; margin-bottom: 2px; }
.create-room-dialog .rule-option { min-height: 30px; margin: 0; }
.create-room-dialog .lobby-btn,
.create-room-dialog .lobby-input { margin-top: 6px; margin-bottom: 6px; }
.create-room-dialog .lobby-back { margin-top: 6px; }
.lobby-dialog h2, .settlement-panel h3, .showdown-panel h3, .numpad-panel h4, .dihu-dialog h3 { color: #edce87; }
.lobby-input { border: 1px solid rgba(226,190,121,.22); background: rgba(1,11,8,.42); border-radius: 12px; color: #fff3d6; }
.lobby-input:focus { border-color: #d9b36c; box-shadow: 0 0 0 3px rgba(217,179,108,.11); }
.lobby-btn { border-radius: 12px; box-shadow: 0 8px 20px rgba(0,0,0,.2); }
.lobby-btn.create { background: linear-gradient(135deg, #3b8a61, #246545); }
.lobby-btn.join { background: linear-gradient(135deg, #bf9144, #8b6127); }
@media screen and (max-width: 520px) {
  .mode-dialog { width: min(88vw, 390px); padding: 24px 20px 18px; border-radius: 22px; }
  .mode-dialog h2 { font-size: 29px; }
  .mode-btn { min-height: 53px; }
  .create-room-dialog { width: calc(100vw - 20px); padding: 12px; }
  .create-room-dialog .room-rules-card { column-gap: 12px; padding: 8px 10px; }
}
</style>
<style scoped src="./table.css"></style>
