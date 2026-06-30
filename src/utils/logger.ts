import {
  logError as pushErrorLog,
  logInfo as pushInfoLog,
} from '../state/useAppLogs';

const format = (tag: string, message: string) => `[${tag}] ${message}`;

export const logInfo = (tag: string, message: string) => {
  const entry = format(tag, message);
  console.log(entry);
  pushInfoLog(entry);
};

export const logError = (tag: string, message: string) => {
  const entry = format(tag, message);
  console.log(entry);
  pushErrorLog(entry);
};

export const shortId = (value?: string | null) =>
  value ? `${value.slice(0, 8)}...` : 'none';

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const errorDetails = (error: unknown) => {
  if (error instanceof Error) {
    return error.stack ? `${error.name}: ${error.message}\n${error.stack}` : `${error.name}: ${error.message}`;
  }

  return String(error);
};
