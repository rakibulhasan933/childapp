import {WS_BASE_URL} from '../config';
import {getAppState, setConnectionStatus, setCurrentState} from '../state/appState';
import type {
  ErrorEnvelope,
  SignalingEnvelope,
  StatusState,
  StatusUpdatePayload,
} from '../types/signaling';
import {errorMessage, logError, logInfo, shortId} from '../utils/logger';
import {
  handleWebrtcAnswer,
  handleIceCandidate,
  handleLiveScreenRequest,
  handleRemoteLiveScreenEnded,
  handleWebrtcOffer,
  logIncomingSignalingMessage,
  setSignalingSender,
} from './liveScreenController';

let socket: WebSocket | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let shouldReconnect = false;
let activeCredentials:
  | {childId: string; childToken: string; deviceUuid: string}
  | null = null;
let reconnectAttempts = 0;

export const connectWebSocket = (
  childId: string,
  childToken: string,
  deviceUuid: string,
) => {
  const sameCredentials =
    activeCredentials?.childId === childId &&
    activeCredentials.childToken === childToken &&
    activeCredentials.deviceUuid === deviceUuid;

  if (
    sameCredentials &&
    socket &&
    (socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING)
  ) {
    console.log('[CHILD_WS_DEBUG] connect skipped existing socket', {
      readyState: socket.readyState,
      childId: shortId(childId),
      deviceUuid: shortId(deviceUuid),
    });
    return;
  }

  activeCredentials = {childId, childToken, deviceUuid};
  shouldReconnect = true;
  setConnectionStatus('connecting');

  cleanupSocket(true);

  const url = `${WS_BASE_URL}/ws?role=child&token=${encodeURIComponent(
    childToken,
  )}&childId=${encodeURIComponent(childId)}&deviceUuid=${encodeURIComponent(
    deviceUuid,
  )}`;

  console.log('[CHILD_WS_DEBUG] connecting', {
    url: redactToken(url),
    childId: shortId(childId),
    deviceUuid: shortId(deviceUuid),
  });
  socket = new WebSocket(url);
  setSignalingSender(sendEnvelope);

  socket.onopen = () => {
    console.log('[CHILD_WS_DEBUG] open', {
      url: redactToken(url),
      childId: shortId(childId),
      deviceUuid: shortId(deviceUuid),
    });
    logInfo('WS', `open url=${redactToken(url)}`);
    reconnectAttempts = 0;
    setConnectionStatus('connected');
    const currentState = getAppState().currentState;
    sendStatusUpdate(
      currentState === 'LIVE_SCREEN_ACTIVE' ||
        currentState === 'LIVE_SCREEN_ENDING'
        ? currentState
        : 'MONITORING_ACTIVE',
    );
    startHeartbeat();
  };

  socket.onmessage = event => {
    const message = parseEnvelope(event.data);
    if (!message) {
      return;
    }

    console.log('[CHILD_WS_DEBUG] received', {
      type: message.type,
      payload: 'payload' in message ? message.payload : undefined,
    });
    logIncomingSignalingMessage(message);

    switch (message.type) {
      case 'PING':
        sendEnvelope({type: 'PONG'});
        break;
      case 'LIVE_SCREEN_REQUEST':
        handleLiveScreenRequest(message.payload);
        break;
      case 'WEBRTC_OFFER':
        handleWebrtcOffer(message.payload);
        break;
      case 'WEBRTC_ANSWER':
        handleWebrtcAnswer(message.payload);
        break;
      case 'WEBRTC_ICE_CANDIDATE':
        handleIceCandidate(message.payload);
        break;
      case 'ERROR':
        handleServerError(message);
        break;
      case 'LIVE_SCREEN_ENDED':
        logInfo('WS', `live-screen ended by server reason=${message.payload.reason}`);
        handleRemoteLiveScreenEnded(message.payload);
        break;
      default:
        logInfo('WS', `ignored message type=${message.type}`);
    }
  };

  socket.onerror = event => {
    console.log('[CHILD_WS_DEBUG] error', event);
    logError('WS', `error ${JSON.stringify(event)}`);
  };

  socket.onclose = event => {
    console.log('[CHILD_WS_DEBUG] close', {
      code: event.code,
      reason: event.reason || 'none',
    });
    logInfo('WS', `close code=${event.code} reason=${event.reason || 'none'}`);
    setConnectionStatus('disconnected');
    stopHeartbeat();

    // WebSocket closed; 4001/4002 mean auth problems, so require re-pair instead of reconnect.
    if (event.code === 4001 || event.code === 4002) {
      shouldReconnect = false;
      setCurrentState('UNPAIRED', null);
      return;
    }

    const closeCode = event.code ?? 1006;
    if (shouldReconnect && closeCode !== 1000) {
      scheduleReconnect();
    }
  };
};

export const disconnectWebSocket = () => {
  shouldReconnect = false;
  cleanupSocket(true);
  setConnectionStatus('disconnected');
};

export const sendEnvelope = (message: SignalingEnvelope) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    logError('WS', `send skipped type=${message.type} socket_not_open`);
    return false;
  }

  console.info('[client-ws] sending', message);
  socket.send(JSON.stringify(message));
  logInfo('WS', `sent type=${message.type}`);
  return true;
};

export const sendStatusUpdate = (stateOverride?: StatusState) => {
  const snapshot = getAppState();
  const nextState = stateOverride ?? snapshot.currentState;
  if (!snapshot.childId || !snapshot.deviceUuid) {
    logError('STATUS', 'update skipped missing childId or deviceUuid');
    return false;
  }

  const payload: StatusUpdatePayload = {
    childId: snapshot.childId,
    deviceUuid: snapshot.deviceUuid,
    state: nextState,
    timestamp: new Date().toISOString(),
  };

  const sent = sendEnvelope({type: 'STATUS_UPDATE', payload});
  if (sent) {
    setCurrentState(nextState, snapshot.currentSessionId);
    logInfo('STATUS', `update sent state=${nextState}`);
  }
  return sent;
};

const parseEnvelope = (raw: unknown): SignalingEnvelope | null => {
  try {
    const data = typeof raw === 'string' ? raw : String(raw);
    const parsed = JSON.parse(data) as SignalingEnvelope;
    if (!parsed || typeof parsed.type !== 'string') {
      throw new Error('missing type');
    }
    logInfo('WS', `received type=${parsed.type}`);
    return parsed;
  } catch (error) {
    logError('WS', `invalid message ${errorMessage(error)}`);
    return null;
  }
};

const handleServerError = (message: ErrorEnvelope) => {
  logError('WS', `server error code=${message.payload.code ?? 'none'} message=${message.payload.message}`);
  setCurrentState('ERROR');
};

const startHeartbeat = () => {
  stopHeartbeat();
  // Backend uses a 120s window to determine presence; 45s keeps the child visible with margin.
  heartbeatTimer = setInterval(() => {
    sendStatusUpdate();
  }, 45000);
};

const stopHeartbeat = () => {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
};

const scheduleReconnect = () => {
  if (reconnectTimer || !activeCredentials) {
    return;
  }
  const delayMs = Math.min(1000 * 2 ** reconnectAttempts, 15000);
  reconnectAttempts += 1;
  console.log('[CHILD_WS_DEBUG] scheduling reconnect', {
    delayMs,
    attempt: reconnectAttempts,
    currentState: getAppState().currentState,
  });
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (shouldReconnect && activeCredentials) {
      logInfo('WS', `reconnect childId=${shortId(activeCredentials.childId)}`);
      connectWebSocket(
        activeCredentials.childId,
        activeCredentials.childToken,
        activeCredentials.deviceUuid,
      );
    }
  }, delayMs);
};

const cleanupSocket = (close: boolean) => {
  stopHeartbeat();
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (close && socket.readyState !== WebSocket.CLOSED) {
      socket.close();
    }
    socket = null;
  }
};

const redactToken = (url: string) => url.replace(/token=[^&]+/, 'token=***');
