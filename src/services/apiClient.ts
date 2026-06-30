import {API_BASE_URL} from '../config';
import {errorMessage, logError, logInfo, shortId} from '../utils/logger';

export type PairDeviceRequest = {
  pairingCode: string;
  deviceUuid?: string;
  platform?: 'android' | 'ios' | 'web';
  osVersion?: string;
  appVersion?: string;
};

export type PairDeviceResponse = {
  childId: string;
  childToken: string;
  deviceUuid: string;
};

export const pairDevice = async (
  pairingCode: string,
  deviceUuid?: string,
): Promise<PairDeviceResponse> => {
  logInfo('API', 'POST /api/child/pair started');

  try {
    const request: PairDeviceRequest = {
      pairingCode,
      deviceUuid,
      platform: 'android',
    };

    const response = await fetch(`${API_BASE_URL}/api/child/pair`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(request),
    });

    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      const reason =
        typeof data?.message === 'string' ? data.message : response.statusText;
      logError('API', `pair failed status=${response.status} reason=${reason}`);
      throw new Error(reason || 'Pairing request failed');
    }

    const pairResponse = data as PairDeviceResponse;
    logInfo('API', `PairDeviceResponse childId=${shortId(pairResponse.childId)}`);
    return pairResponse;
  } catch (error) {
    logError('API', `pair error ${errorMessage(error)}`);
    throw error;
  }
};
