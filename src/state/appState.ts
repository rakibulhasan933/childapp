import AsyncStorage from '@react-native-async-storage/async-storage';
import {useSyncExternalStore} from 'react';
import type {LiveScreenRequestPayload, StatusState} from '../types/signaling';
import {logError, logInfo} from '../utils/logger';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export type AppStateSnapshot = {
  childId: string | null;
  childToken: string | null;
  deviceUuid: string | null;
  connectionStatus: ConnectionStatus;
  currentState: StatusState;
  currentSessionId: string | null;
  isScreenSharing: boolean;
  pendingLiveScreenRequest: LiveScreenRequestPayload | null;
  hydrated: boolean;
};

const STORAGE_KEYS = {
  childId: 'savegard.childId',
  childToken: 'savegard.childToken',
  deviceUuid: 'savegard.deviceUuid',
};

let state: AppStateSnapshot = {
  childId: null,
  childToken: null,
  deviceUuid: null,
  connectionStatus: 'disconnected',
  currentState: 'UNPAIRED',
  currentSessionId: null,
  isScreenSharing: false,
  pendingLiveScreenRequest: null,
  hydrated: false,
};

const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach(listener => listener());
};

const setState = (patch: Partial<AppStateSnapshot>) => {
  state = {...state, ...patch};
  emit();
};

export const getAppState = () => state;

export const useAppState = () =>
  useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getAppState,
    getAppState,
  );

export const loadStoredChildSession = async () => {
  try {
    const [[, childId], [, childToken], [, deviceUuid]] =
      await AsyncStorage.multiGet([
        STORAGE_KEYS.childId,
        STORAGE_KEYS.childToken,
        STORAGE_KEYS.deviceUuid,
      ]);

    setState({
      childId,
      childToken,
      deviceUuid,
      currentState: childToken && deviceUuid ? 'PAIRED_IDLE' : 'UNPAIRED',
      isScreenSharing: false,
      hydrated: true,
    });
    logInfo('STATE', `stored session loaded childId=${shortId(childId)}`);
  } catch (error) {
    setState({hydrated: true});
    logError('STATE', `failed to load stored session ${getErrorMessage(error)}`);
  }
};

export const saveChildSession = async (
  childId: string,
  childToken: string,
  deviceUuid: string,
) => {
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.childId, childId],
    [STORAGE_KEYS.childToken, childToken],
    [STORAGE_KEYS.deviceUuid, deviceUuid],
  ]);

  setState({
    childId,
    childToken,
    deviceUuid,
    connectionStatus: 'disconnected',
    currentState: 'PAIRED_IDLE',
    currentSessionId: null,
    isScreenSharing: false,
    pendingLiveScreenRequest: null,
    hydrated: true,
  });
};

export const clearChildSession = async () => {
  await AsyncStorage.multiRemove([
    STORAGE_KEYS.childId,
    STORAGE_KEYS.childToken,
    STORAGE_KEYS.deviceUuid,
  ]);
  setState({
    childId: null,
    childToken: null,
    deviceUuid: null,
    connectionStatus: 'disconnected',
    currentState: 'UNPAIRED',
    currentSessionId: null,
    isScreenSharing: false,
    pendingLiveScreenRequest: null,
  });
};

export const setConnectionStatus = (connectionStatus: ConnectionStatus) => {
  setState({connectionStatus});
};

export const setCurrentState = (
  currentState: StatusState,
  currentSessionId: string | null = state.currentSessionId,
) => {
  setState({currentState, currentSessionId});
};

export const setCurrentSessionId = (currentSessionId: string | null) => {
  setState({currentSessionId});
};

export const setScreenSharing = (isScreenSharing: boolean) => {
  setState({isScreenSharing});
};

export const setPendingLiveScreenRequest = (
  pendingLiveScreenRequest: LiveScreenRequestPayload,
) => {
  setState({pendingLiveScreenRequest});
};

export const clearPendingLiveScreenRequest = (sessionId?: string) => {
  if (
    sessionId &&
    state.pendingLiveScreenRequest &&
    state.pendingLiveScreenRequest.sessionId !== sessionId
  ) {
    return;
  }

  setState({pendingLiveScreenRequest: null});
};

const shortId = (value: string | null) =>
  value ? `${value.slice(0, 8)}...` : 'none';

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
