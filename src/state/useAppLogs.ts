import {useSyncExternalStore} from 'react';

export type LogLevel = 'info' | 'error';

export type LogEntry = {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
};

let logs: LogEntry[] = [];
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach(listener => listener());
};

const pushLog = (level: LogLevel, message: string) => {
  logs = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
    },
    ...logs,
  ].slice(0, 200);
  emit();
};

export const logInfo = (message: string) => pushLog('info', message);

export const logError = (message: string) => pushLog('error', message);

export const clearLogs = () => {
  logs = [];
  emit();
};

export const getLogs = () => logs;

export const useAppLogs = () =>
  useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLogs,
    getLogs,
  );
