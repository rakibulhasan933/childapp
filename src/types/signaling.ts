export type Envelope<TType extends string, TPayload = undefined> =
  TPayload extends undefined
    ? {
        type: TType;
      }
    : {
        type: TType;
        payload: TPayload;
      };

export type StatusState =
  | 'UNPAIRED'
  | 'IDLE'
  | 'PAIRED_IDLE'
  | 'MONITORING_ACTIVE'
  | 'LIVE_SCREEN_ACTIVE'
  | 'LIVE_SCREEN_ENDING'
  | 'ERROR';

export type StatusUpdatePayload = {
  childId: string;
  deviceUuid: string;
  state: StatusState;
  timestamp: string;
};

export type LiveScreenRequestPayload = {
  sessionId: string;
  childId: string;
  adminId: string;
  quality: 'low' | 'medium' | 'high';
  maxDurationSec?: number;
};

export type LiveScreenAcceptedPayload = {
  sessionId: string;
  childId: string;
};

export type LiveScreenRejectedPayload = {
  sessionId: string;
  childId: string;
  reason: string;
};

export type LiveScreenEndedPayload = {
  sessionId: string;
  childId: string;
  reason?: string;
};

export type WebrtcOfferPayload = {
  sessionId: string;
  fromRole: 'admin' | 'child';
  sdp: string;
};

export type WebrtcAnswerPayload = {
  sessionId: string;
  fromRole: 'admin' | 'child';
  sdp: string;
};

export type IceCandidatePayload = {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};

export type WebrtcIceCandidatePayload = {
  sessionId: string;
  fromRole: 'admin' | 'child';
  candidate: IceCandidatePayload;
};

export type ErrorPayload = {
  code?: string | number;
  message: string;
};

export type PingEnvelope = Envelope<'PING'>;
export type PongEnvelope = Envelope<'PONG'>;
export type StatusUpdateEnvelope = Envelope<'STATUS_UPDATE', StatusUpdatePayload>;
export type LiveScreenRequestEnvelope = Envelope<
  'LIVE_SCREEN_REQUEST',
  LiveScreenRequestPayload
>;
export type LiveScreenAcceptedEnvelope = Envelope<
  'LIVE_SCREEN_ACCEPTED',
  LiveScreenAcceptedPayload
>;
export type LiveScreenRejectedEnvelope = Envelope<
  'LIVE_SCREEN_REJECTED',
  LiveScreenRejectedPayload
>;
export type LiveScreenEndedEnvelope = Envelope<
  'LIVE_SCREEN_ENDED',
  LiveScreenEndedPayload
>;
export type WebrtcOfferEnvelope = Envelope<'WEBRTC_OFFER', WebrtcOfferPayload>;
export type WebrtcAnswerEnvelope = Envelope<'WEBRTC_ANSWER', WebrtcAnswerPayload>;
export type WebrtcIceCandidateEnvelope = Envelope<
  'WEBRTC_ICE_CANDIDATE',
  WebrtcIceCandidatePayload
>;
export type ErrorEnvelope = Envelope<'ERROR', ErrorPayload>;

export type SignalingEnvelope =
  | PingEnvelope
  | PongEnvelope
  | StatusUpdateEnvelope
  | LiveScreenRequestEnvelope
  | LiveScreenAcceptedEnvelope
  | LiveScreenRejectedEnvelope
  | LiveScreenEndedEnvelope
  | WebrtcOfferEnvelope
  | WebrtcAnswerEnvelope
  | WebrtcIceCandidateEnvelope
  | ErrorEnvelope;
