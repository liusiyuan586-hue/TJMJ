// frontend/src/network/client.js — WebSocket 多人联机客户端（含断线重连）
import { reactive } from 'vue';

// 服务器地址：生产环境通过 VITE_WS_URL 注入，未配置时仅连接本机服务器。
export const WS_URL = (() => {
  const configuredUrl = import.meta.env.VITE_WS_URL?.trim();
  if (configuredUrl) return configuredUrl;
  const isLocal = location.hostname === 'localhost';
  if (isLocal) return 'ws://localhost:8080';
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
})();

export const netState = reactive({
  connected: false,
  roomId: null,
  playerIndex: -1,
  players: [],
  error: null,
});

let ws = null;
let listeners = new Map();
let sendQueue = [];
let reconnectTimer = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 8;
let lastRoomId = null;
let lastPlayerName = '';
let lastAvatar = '';
let reconnectEnabled = true;
export const historyKey = (() => {
  try {
    const key = 'tjmj_history_v1';
    const saved = localStorage.getItem(key);
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved;
    const value = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, value);
    return value;
  } catch { return null; }
})();
const clientId = (() => {
  const key = 'tjmj_client_id';
  try {
    let value = localStorage.getItem(key);
    if (!value) {
      value = globalThis.crypto?.randomUUID?.()
        || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(key, value);
    }
    return value;
  } catch (_) {
    return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
})();

export const getClientId = () => clientId;

export const setReconnectEnabled = enabled => {
  reconnectEnabled = enabled !== false;
  if (!reconnectEnabled && reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
};

// 连接服务器
export const connect = () => {
  return new Promise((resolve, reject) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      resolve();
      return;
    }
    try {
      ws = new WebSocket(WS_URL);
    } catch (e) {
      netState.error = '无法连接服务器';
      reject(e);
      return;
    }

    ws.onopen = () => {
      netState.connected = true;
      netState.error = null;
      reconnectAttempts = 0;
      if (sendQueue.length > 0) {
        console.log('[client] 冲刷缓冲消息:', sendQueue.length, '条');
        sendQueue.forEach(m => ws.send(JSON.stringify(m)));
        sendQueue = [];
      }
      resolve();
    };

    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch (err) { return; }
      handleMessage(msg);
    };

    ws.onclose = () => {
      netState.connected = false;
      // 尝试自动重连（指数退避）
      if (lastRoomId && reconnectEnabled) {
        scheduleReconnect();
      } else {
        emit('disconnected');
      }
    };

    ws.onerror = () => {
      netState.error = '连接错误';
    };
  });
};

// 断线重连（指数退避：1s → 2s → 4s → ... → 最大 128s）
const scheduleReconnect = () => {
  if (!reconnectEnabled) {
    emit('disconnected');
    return;
  }
  if (reconnectAttempts >= MAX_RECONNECT) {
    console.log('[client] 重连失败，已达最大尝试次数');
    emit('disconnected');
    return;
  }
  const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 120000);
  reconnectAttempts++;
  console.log(`[client] ${delay/1000}s 后尝试第 ${reconnectAttempts} 次重连...`);
  reconnectTimer = setTimeout(async () => {
    try {
      await connect();
      // 重连成功后自动重新加入房间
      if (lastRoomId && lastPlayerName) {
        send({
          type: 'join_room',
          roomId: lastRoomId,
          name: lastPlayerName,
          avatar: lastAvatar,
          clientId,
        });
        console.log('[client] 重连成功，已重新加入房间', lastRoomId);
      }
      emit('reconnected');
    } catch (e) {
      scheduleReconnect();
    }
  }, delay);
};

// 记录当前房间信息（用于重连）
export const setRoomInfo = (roomId, playerName, avatar) => {
  lastRoomId = roomId;
  lastPlayerName = playerName;
  lastAvatar = avatar;
};

// 断开连接（主动断开，不重连）
export const disconnect = () => {
  lastRoomId = null;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  reconnectAttempts = 0;
  if (ws) ws.close();
  ws = null;
  netState.connected = false;
  netState.roomId = null;
  netState.playerIndex = -1;
};

// 发送消息
const _lastSend = {};
const _THROTTLE = 400;
const _NO_THROTTLE = ['webrtc_offer', 'webrtc_answer', 'webrtc_ice', 'chat'];
export const send = (msg) => {
  if (['join_room', 'create_room'].includes(msg.type)) msg = { ...msg, historyKey };
  const now = Date.now();
  if (!_NO_THROTTLE.includes(msg.type)) {
    const last = _lastSend[msg.type] || 0;
    if (now - last < _THROTTLE) {
      console.log('[client] 节流跳过:', msg.type, `(距上次${now - last}ms)`);
      return;
    }
    _lastSend[msg.type] = now;
  }
  console.log('[client] send:', msg.type, 'ws状态:', ws?.readyState);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  } else if (ws && ws.readyState === WebSocket.CONNECTING) {
    sendQueue.push(msg);
  } else {
    console.error('[client] 无法发送! ws=', ws, 'readyState=', ws?.readyState);
  }
};

// 心跳（保持连接活跃，防 NAT 超时断开）+ 延迟测量
let heartbeatTimer = null;
let pingSentTime = 0;
export const netLatency = reactive({ ms: 0, level: 0 }); // 0=离线 1-4=信号格数
const startHeartbeat = () => {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      pingSentTime = Date.now();
      send({ type: 'ping' });
    } else {
      netLatency.level = 0;
    }
  }, 10000); // 每 10 秒测一次
};
const stopHeartbeat = () => {
  if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
};

// 更新延迟等级
const updateLatency = (ms) => {
  netLatency.ms = ms;
  if (ms <= 0) netLatency.level = 0;
  else if (ms < 100) netLatency.level = 4;
  else if (ms < 200) netLatency.level = 3;
  else if (ms < 400) netLatency.level = 2;
  else netLatency.level = 1;
};

// 事件监听
export const on = (event, fn) => {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
};

export const off = (event, fn) => {
  const set = listeners.get(event);
  if (set) set.delete(fn);
};

const emit = (event, data) => {
  const set = listeners.get(event);
  if (set) set.forEach(fn => fn(data));
};

// 处理服务器消息
const handleMessage = (msg) => {
  switch (msg.type) {
    case 'room_created':
    case 'room_joined':
      netState.roomId = msg.roomId;
      netState.playerIndex = msg.playerIndex;
      setRoomInfo(msg.roomId, msg.name || lastPlayerName, msg.avatar || lastAvatar);
      startHeartbeat();
      break;

    case 'room_players':
      netState.players = msg.players;
      break;

    case 'pong':
      updateLatency(Date.now() - pingSentTime);
      break;

    case 'error':
      netState.error = msg.message;
      break;

    default:
      break;
  }
  emit(msg.type, msg);
};
