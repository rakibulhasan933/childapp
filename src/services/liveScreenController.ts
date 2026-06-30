import {
  MediaStream,
  MediaStreamTrack,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';
import {NativeModules} from 'react-native';
import {
  clearPendingLiveScreenRequest,
  getAppState,
  setCurrentSessionId,
  setCurrentState,
  setPendingLiveScreenRequest,
  setScreenSharing,
} from '../state/appState';
import type {
  LiveScreenEndedPayload,
  LiveScreenRequestPayload,
  SignalingEnvelope,
  WebrtcAnswerPayload,
  WebrtcIceCandidatePayload,
  WebrtcOfferPayload,
} from '../types/signaling';
import {errorDetails, errorMessage, logError, logInfo} from '../utils/logger';

type NativeScreenCaptureTrack = {
  id: string;
  kind: string;
  remote: boolean;
  constraints: Record<string, unknown>;
  enabled: boolean;
  settings: Record<string, unknown>;
  peerConnectionId: number;
  readyState: 'live';
};

type NativeScreenCaptureResult = {
  streamId: string;
  track: NativeScreenCaptureTrack;
};

type LiveScreenCaptureNativeModule = {
  startCapture: () => Promise<NativeScreenCaptureResult>;
  stopCapture: () => Promise<boolean>;
};

const {LiveScreenCaptureModule} = NativeModules as {
  LiveScreenCaptureModule: LiveScreenCaptureNativeModule;
};

type SignalingSender = (message: SignalingEnvelope) => boolean;
type IceCandidateEvent = {
  candidate?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  } | null;
};
type EventCapablePeerConnection = RTCPeerConnection & {
  addEventListener: (
    type: 'icecandidate' | 'connectionstatechange',
    listener: (event: IceCandidateEvent) => void,
  ) => void;
  onicecandidate?: (event: IceCandidateEvent) => void;
  onconnectionstatechange?: () => void;
};

let sendSignal: SignalingSender | null = null;
let peerConnection: RTCPeerConnection | null = null;
let screenStream: MediaStream | null = null;
let activeSessionId: string | null = null;
let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
let pendingIceCandidates: WebrtcIceCandidatePayload[] = [];
let remoteDescriptionReady = false;
let screenCaptureReady: Promise<void> | null = null;
let isScreenSharing = false;

export const setSignalingSender = (sender: SignalingSender) => {
  sendSignal = sender;
};

export const logIncomingSignalingMessage = (message: SignalingEnvelope) => {
  console.log('[LIVE_SCREEN_CONTROLLER_INCOMING]', {
    type: message.type,
    payload: 'payload' in message ? message.payload : undefined,
  });
  logInfo('LIVE', `incoming signaling type=${message.type}`);
};

export const handleLiveScreenRequest = async (
  payload: LiveScreenRequestPayload,
) => {
  logInfo(
    'LIVE',
    `request sessionId=${payload.sessionId} childId=${payload.childId}`,
  );
  console.log('[LIVE_SCREEN_DEBUG] request received', payload);

  const storedChildId = getAppState().childId;
  if (storedChildId && storedChildId !== payload.childId) {
    const reason = `child mismatch stored=${storedChildId} requested=${payload.childId}`;
    console.log('[LIVE_SCREEN_DEBUG] rejecting mismatch', {
      storedChildId,
      requestedChildId: payload.childId,
      sessionId: payload.sessionId,
    });
    send({
      type: 'LIVE_SCREEN_REJECTED',
      payload: {
        sessionId: payload.sessionId,
        childId: payload.childId,
        reason,
      },
    });
    return;
  }

  if (activeSessionId) {
    console.log('[LIVE_SCREEN_DEBUG] rejecting already active', {
      activeSessionId,
      requestedSessionId: payload.sessionId,
    });
    send({
      type: 'LIVE_SCREEN_REJECTED',
      payload: {
        sessionId: payload.sessionId,
        childId: payload.childId,
        reason: 'session already active',
      },
    });
    return;
  }

  setPendingLiveScreenRequest(payload);
  console.log('[LIVE_SCREEN_DEBUG] pending request stored for UI', {
    sessionId: payload.sessionId,
    childId: payload.childId,
  });
};

export const acceptLiveScreenRequest = async (
  payload: LiveScreenRequestPayload,
) => {
  console.log('[LIVE_SCREEN_DEBUG] accept pressed', {
    sessionId: payload.sessionId,
    childId: payload.childId,
  });

  const storedChildId = getAppState().childId;
  if (storedChildId && storedChildId !== payload.childId) {
    rejectLiveScreenRequest(
      payload,
      `child mismatch stored=${storedChildId} requested=${payload.childId}`,
    );
    return;
  }

  if (activeSessionId && activeSessionId !== payload.sessionId) {
    rejectLiveScreenRequest(payload, 'session already active');
    return;
  }

  activeSessionId = payload.sessionId;
  setCurrentSessionId(payload.sessionId);
  clearPendingLiveScreenRequest(payload.sessionId);

  try {
    logInfo('LIVE', `starting capture flow sessionId=${payload.sessionId}`);
    screenCaptureReady = prepareScreenCapture(payload);
    await screenCaptureReady;
    screenCaptureReady = null;
    console.log('[LIVE_SCREEN_DEBUG] screen capture ready', {
      sessionId: payload.sessionId,
    });
    const offerSdp = await createOffer(payload.sessionId);
    console.log('[LIVE_SCREEN_DEBUG] sending accept after capture ready', {
      sessionId: payload.sessionId,
      childId: payload.childId,
    });
    const acceptedSent = send({
      type: 'LIVE_SCREEN_ACCEPTED',
      payload: {
        sessionId: payload.sessionId,
        childId: payload.childId,
      },
    });
    if (!acceptedSent) {
      throw new Error('signaling unavailable while sending accept');
    }
    if (!sendOffer(payload.sessionId, offerSdp)) {
      throw new Error('signaling unavailable while sending offer');
    }
    setCurrentState('LIVE_SCREEN_ACTIVE', payload.sessionId);
    sendStatus('LIVE_SCREEN_ACTIVE');
    startMaxDurationTimer(payload.maxDurationSec);
    logInfo('LIVE', `accepted sessionId=${payload.sessionId}`);
  } catch (error) {
    screenCaptureReady = null;
    const reason = errorMessage(error);
    logError(
      'LIVE',
      `screen capture start failed sessionId=${payload.sessionId} details=${errorDetails(error)}`,
    );
    console.log('[LIVE_SCREEN_DEBUG] screen capture failed', {
      sessionId: payload.sessionId,
      reason,
    });
    send({
      type: 'LIVE_SCREEN_REJECTED',
      payload: {sessionId: payload.sessionId, childId: payload.childId, reason},
    });
    setCurrentState('MONITORING_ACTIVE', null);
    sendStatus('MONITORING_ACTIVE');
    resetSessionObjects();
    logError('LIVE', `rejected sessionId=${payload.sessionId} reason=${reason}`);
  }
};

export const rejectLiveScreenRequest = (
  payload: LiveScreenRequestPayload,
  reason = 'rejected by child',
) => {
  console.log('[LIVE_SCREEN_DEBUG] sending reject', {
    sessionId: payload.sessionId,
    childId: payload.childId,
    reason,
  });
  send({
    type: 'LIVE_SCREEN_REJECTED',
    payload: {
      sessionId: payload.sessionId,
      childId: payload.childId,
      reason,
    },
  });
  clearPendingLiveScreenRequest(payload.sessionId);
  if (activeSessionId === payload.sessionId) {
    resetSessionObjects();
  }
  setCurrentState('MONITORING_ACTIVE', null);
  sendStatus('MONITORING_ACTIVE');
};

const prepareScreenCapture = async (payload: LiveScreenRequestPayload) => {
  console.log('[LIVE_SCREEN_DEBUG] preparing screen capture', {
    sessionId: payload.sessionId,
  });
  try {
    logInfo('LIVE', `creating peer connection sessionId=${payload.sessionId}`);
    peerConnection = createPeerConnection(payload.sessionId);
    logInfo('LIVE', `requesting native screen capture sessionId=${payload.sessionId}`);

    const capture = await LiveScreenCaptureModule.startCapture();
    screenStream = new MediaStream({
      streamId: capture.streamId,
      streamReactTag: capture.streamId,
      tracks: [capture.track],
    });
    const tracks = screenStream.getTracks();
    console.log('[LIVE_SCREEN_DEBUG] screen capture started', {
      sessionId: payload.sessionId,
      trackCount: tracks.length,
    });
    logInfo(
      'LIVE',
      `screen capture started sessionId=${payload.sessionId} tracks=${tracks.length}`,
    );
    setScreenSharingActive(payload.sessionId, true);

    tracks.forEach((track: MediaStreamTrack) => {
      try {
        peerConnection?.addTrack(track, screenStream as MediaStream);
        console.log('[LIVE_SCREEN_DEBUG] screen track added to peer connection', {
          sessionId: payload.sessionId,
          kind: track.kind,
          id: track.id,
          readyState: track.readyState,
        });
        logInfo('LIVE', `screen track added sessionId=${payload.sessionId} kind=${track.kind}`);
      } catch (trackError) {
        logError(
          'LIVE',
          `failed to add screen track sessionId=${payload.sessionId} kind=${track.kind} details=${errorDetails(trackError)}`,
        );
        throw trackError;
      }
    });
    console.log('[LIVE_SCREEN_DEBUG] tracks attached to peer connection', {
      sessionId: payload.sessionId,
      trackCount: tracks.length,
      kinds: tracks.map((track: MediaStreamTrack) => track.kind),
    });
    logInfo('LIVE', `tracks attached sessionId=${payload.sessionId} trackCount=${tracks.length}`);
  } catch (error) {
    logError(
      'LIVE',
      `prepare screen capture failed sessionId=${payload.sessionId} details=${errorDetails(error)}`,
    );
    throw error;
  }
};

const createOffer = async (sessionId: string) => {
  if (!peerConnection) {
    throw new Error('peer connection is not ready');
  }

  console.log('[LIVE_SCREEN_DEBUG] creating WebRTC offer', {sessionId});
  try {
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    const sdp = offer.sdp ?? '';
    console.log('[LIVE_SCREEN_DEBUG] WebRTC offer created', {
      sessionId,
      sdpLength: sdp.length,
    });
    logInfo('LIVE', `offer created sessionId=${sessionId} sdpLength=${sdp.length}`);
    return sdp;
  } catch (error) {
    logError('LIVE', `offer creation failed sessionId=${sessionId} details=${errorDetails(error)}`);
    throw error;
  }
};

const sendOffer = (sessionId: string, sdp: string) => {
  const sent = send({
    type: 'WEBRTC_OFFER',
    payload: {
      sessionId,
      fromRole: 'child',
      sdp,
    },
  });
  console.log('[LIVE_SCREEN_DEBUG] WebRTC offer sent', {
    sessionId,
    sdpLength: sdp.length,
    sent,
  });
  logInfo('LIVE', `offer sent sessionId=${sessionId} sdpLength=${sdp.length}`);
  return sent;
};

export const handleWebrtcOffer = async (payload: WebrtcOfferPayload) => {
  try {
    console.log('[LIVE_SCREEN_DEBUG] offer received', {
      sessionId: payload.sessionId,
    });
    ensureSession(payload.sessionId);
    if (screenCaptureReady) {
      try {
        await screenCaptureReady;
      } catch {
        console.log('[LIVE_SCREEN_DEBUG] offer ignored capture not ready', {
          sessionId: payload.sessionId,
        });
        return;
      }
      screenCaptureReady = null;
    }
    if (!peerConnection) {
      peerConnection = createPeerConnection(payload.sessionId);
    }

    logInfo('LIVE', `offer received sessionId=${payload.sessionId}`);
    await peerConnection.setRemoteDescription(
      new RTCSessionDescription({type: 'offer', sdp: payload.sdp}),
    );
    remoteDescriptionReady = true;

    await flushPendingIceCandidates();

    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    const answerSent = send({
      type: 'WEBRTC_ANSWER',
      payload: {
        sessionId: payload.sessionId,
        fromRole: 'child',
        sdp: answer.sdp ?? '',
      },
    });
    if (!answerSent) {
      throw new Error('signaling unavailable while sending answer');
    }
    console.log('[LIVE_SCREEN_DEBUG] WebRTC answer sent', {
      sessionId: payload.sessionId,
      sdpLength: answer.sdp?.length ?? 0,
    });
    logInfo('LIVE', `answer sent sessionId=${payload.sessionId}`);
  } catch (error) {
    logError('LIVE', `offer handling failed ${errorMessage(error)}`);
    endSession('offer handling failed');
  }
};

export const handleWebrtcAnswer = async (payload: WebrtcAnswerPayload) => {
  try {
    console.log('[LIVE_SCREEN_DEBUG] answer received', {
      sessionId: payload.sessionId,
      fromRole: payload.fromRole,
    });
    ensureSession(payload.sessionId);
    if (!peerConnection || payload.fromRole !== 'admin') {
      return;
    }

    console.log('[LIVE_SCREEN_DEBUG] applying admin answer', {
      sessionId: payload.sessionId,
      sdpLength: payload.sdp.length,
    });
    await peerConnection.setRemoteDescription(
      new RTCSessionDescription({type: 'answer', sdp: payload.sdp}),
    );
    remoteDescriptionReady = true;
    await flushPendingIceCandidates();
    logInfo('LIVE', `answer applied sessionId=${payload.sessionId}`);
  } catch (error) {
    logError('LIVE', `answer handling failed ${errorMessage(error)}`);
    endSession('answer handling failed');
  }
};

export const handleIceCandidate = async (payload: WebrtcIceCandidatePayload) => {
  try {
    ensureSession(payload.sessionId);
    if (!remoteDescriptionReady) {
      // ICE can arrive before the offer is applied; queue it until remoteDescription exists.
      pendingIceCandidates.push(payload);
      logInfo('LIVE', `ice queued sessionId=${payload.sessionId}`);
      return;
    }
    await addIceCandidate(payload);
  } catch (error) {
    logError('LIVE', `ice handling failed ${errorMessage(error)}`);
  }
};

export const endSession = async (reason = 'ended') => {
  const sessionId = activeSessionId;
  if (!sessionId) {
    logInfo('LIVE', `end ignored reason=${reason}`);
    return;
  }

  logInfo('LIVE', `session ending reason=${reason}`);
  setCurrentState('LIVE_SCREEN_ENDING', sessionId);
  sendStatus('LIVE_SCREEN_ENDING');
  const childId = getAppState().childId;
  if (childId) {
    send({type: 'LIVE_SCREEN_ENDED', payload: {sessionId, childId, reason}});
  } else {
    logError('LIVE', 'end message skipped missing childId');
  }

  clearMaxDurationTimer();
  await stopNativeScreenCapture();
  setScreenSharingActive(sessionId, false);
  screenStream?.release();
  screenStream = null;
  peerConnection?.close();
  peerConnection = null;
  pendingIceCandidates = [];
  remoteDescriptionReady = false;
  activeSessionId = null;
  screenCaptureReady = null;
  setCurrentSessionId(null);
  setCurrentState('MONITORING_ACTIVE', null);
  sendStatus('MONITORING_ACTIVE');
  logInfo('LIVE', `session ended reason=${reason}`);
};

export const handleRemoteLiveScreenEnded = async (
  payload: LiveScreenEndedPayload,
) => {
  clearPendingLiveScreenRequest(payload.sessionId);
  if (!activeSessionId || activeSessionId !== payload.sessionId) {
    setCurrentState('MONITORING_ACTIVE', null);
    setScreenSharingActive(payload.sessionId, false);
    return;
  }

  logInfo('LIVE', `remote end reason=${payload.reason ?? 'ended'}`);
  await stopLocalSessionObjects(payload.sessionId);
  setCurrentState('MONITORING_ACTIVE', null);
  sendStatus('MONITORING_ACTIVE');
};

const createPeerConnection = (sessionId: string) => {
  const pc = new RTCPeerConnection({
    iceServers: [{urls: 'stun:stun.l.google.com:19302'}],
  }) as EventCapablePeerConnection;

  const handleLocalIceCandidate = (event: IceCandidateEvent) => {
    if (event.candidate) {
      console.log('[LIVE_SCREEN_DEBUG] local ICE candidate created', {
        sessionId,
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
      });
      send({
        type: 'WEBRTC_ICE_CANDIDATE',
        payload: {
          sessionId,
          fromRole: 'child',
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
          },
        },
      });
      logInfo('LIVE', `local ice sent sessionId=${sessionId}`);
    }
  };

  const handleConnectionStateChange = () => {
    console.log('[LIVE_SCREEN_DEBUG] peer connection state changed', {
      sessionId,
      state: pc.connectionState,
    });
    logInfo('LIVE', `peer state=${pc.connectionState}`);
    if (pc.connectionState === 'failed') {
      logError('LIVE', `peer connection failed sessionId=${sessionId}`);
      // Keep the capture alive unless the admin or timeout ends the session.
      // Some Android emulator/WebRTC combinations briefly report failure before
      // the remote side finishes negotiating.
      return;
    }

    if (pc.connectionState === 'closed') {
      logInfo('LIVE', `peer connection closed sessionId=${sessionId}`);
    }
  };

  if (typeof pc.addEventListener === 'function') {
    pc.addEventListener('icecandidate', handleLocalIceCandidate);
    pc.addEventListener('connectionstatechange', handleConnectionStateChange);
  } else {
    pc.onicecandidate = handleLocalIceCandidate;
    pc.onconnectionstatechange = handleConnectionStateChange;
  }

  return pc;
};

const addIceCandidate = async (payload: WebrtcIceCandidatePayload) => {
  if (!peerConnection) {
    return;
  }
  console.log('[LIVE_SCREEN_DEBUG] adding remote ICE candidate', {
    sessionId: payload.sessionId,
    fromRole: payload.fromRole,
    sdpMid: payload.candidate.sdpMid,
    sdpMLineIndex: payload.candidate.sdpMLineIndex,
  });
  await peerConnection.addIceCandidate(
    new RTCIceCandidate({
      candidate: payload.candidate.candidate,
      sdpMid: payload.candidate.sdpMid ?? undefined,
      sdpMLineIndex: payload.candidate.sdpMLineIndex ?? undefined,
    }),
  );
  logInfo('LIVE', `ice added sessionId=${payload.sessionId}`);
};

const flushPendingIceCandidates = async () => {
  const queued = [...pendingIceCandidates];
  pendingIceCandidates = [];
  for (const candidate of queued) {
    await addIceCandidate(candidate);
  }
};

const ensureSession = (sessionId: string) => {
  if (!activeSessionId) {
    activeSessionId = sessionId;
    setCurrentSessionId(sessionId);
  }
  if (activeSessionId !== sessionId) {
    throw new Error(`unexpected session ${sessionId}`);
  }
};

const startMaxDurationTimer = (maxDurationSec?: number) => {
  clearMaxDurationTimer();
  if (!maxDurationSec || maxDurationSec <= 0) {
    return;
  }
  maxDurationTimer = setTimeout(() => {
    endSession('timeout');
  }, maxDurationSec * 1000);
};

const clearMaxDurationTimer = () => {
  if (maxDurationTimer) {
    clearTimeout(maxDurationTimer);
    maxDurationTimer = null;
  }
};

const resetSessionObjects = () => {
  const sessionId = activeSessionId;
  clearMaxDurationTimer();
  void stopNativeScreenCapture();
  screenStream?.release();
  if (sessionId) {
    setScreenSharingActive(sessionId, false);
  } else {
    setScreenSharing(false);
    isScreenSharing = false;
  }
  screenStream = null;
  peerConnection?.close();
  peerConnection = null;
  activeSessionId = null;
  screenCaptureReady = null;
  pendingIceCandidates = [];
  remoteDescriptionReady = false;
  setCurrentSessionId(null);
};

const stopLocalSessionObjects = async (sessionId: string) => {
  clearMaxDurationTimer();
  await stopNativeScreenCapture();
  screenStream?.release();
  setScreenSharingActive(sessionId, false);
  screenStream = null;
  peerConnection?.close();
  peerConnection = null;
  activeSessionId = null;
  screenCaptureReady = null;
  pendingIceCandidates = [];
  remoteDescriptionReady = false;
  setCurrentSessionId(null);
};

const setScreenSharingActive = (sessionId: string, nextValue: boolean) => {
  if (isScreenSharing === nextValue) {
    setScreenSharing(nextValue);
    return;
  }

  isScreenSharing = nextValue;
  setScreenSharing(nextValue);
  const status = nextValue ? 'STARTED' : 'STOPPED';
  console.log(`[LIVE_SCREEN] screen sharing ${status} for session ${sessionId}`);
  logInfo('LIVE', `screen sharing ${status.toLowerCase()} sessionId=${sessionId}`);
};

const sendStatus = (state: 'MONITORING_ACTIVE' | 'LIVE_SCREEN_ACTIVE' | 'LIVE_SCREEN_ENDING') => {
  const snapshot = getAppState();
  if (!snapshot.childId || !snapshot.deviceUuid) {
    logError('LIVE', 'status send skipped missing childId or deviceUuid');
    return;
  }

  send({
    type: 'STATUS_UPDATE',
    payload: {
      childId: snapshot.childId,
      deviceUuid: snapshot.deviceUuid,
      state,
      timestamp: new Date().toISOString(),
    },
  });
};

const send = (message: SignalingEnvelope) => {
  if (!sendSignal?.(message)) {
    logError('LIVE', `signal send failed type=${message.type}`);
    return false;
  }
  return true;
};

const stopNativeScreenCapture = async () => {
  try {
    await LiveScreenCaptureModule.stopCapture();
  } catch (error) {
    logError(
      'LIVE',
      `native screen capture stop failed details=${errorDetails(error)}`,
    );
  }
};
