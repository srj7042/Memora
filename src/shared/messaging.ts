import type { ExtractedMessage } from '../adapters/types';
import type { ActiveTabContext, AppSettings, MemoryMode, ProviderId } from './types';

export interface ExtractedConversationPayload {
  provider: ProviderId;
  externalConversationId: string | null;
  title: string;
  url: string;
  messages: ExtractedMessage[];
}

export type RuntimeMessage =
  | { type: 'PING' }
  | { type: 'GET_ACTIVE_TAB_CONTEXT' }
  | { type: 'CONTENT_GET_STATE' }
  | { type: 'CONTENT_EXTRACT_CONVERSATION' }
  | { type: 'CONTENT_INSERT_CONTEXT'; payload: { text: string } }
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; payload: Partial<AppSettings> }
  | { type: 'OPEN_DASHBOARD'; route?: string }
  | {
      type: 'AUTO_BACKUP_MESSAGES';
      payload: ExtractedConversationPayload;
    }
  | {
      type: 'CAPTURE_SNAPSHOT_REQUEST';
      payload: {
        mode: MemoryMode;
        projectId: string | null;
      };
    }
  | {
      type: 'DROP_MEMORY_REQUEST';
      payload: {
        snapshotId: string;
        mode: MemoryMode;
      };
    }
  | {
      type: 'PROVIDER_STATUS_REPORT';
      payload: {
        provider: ProviderId;
        url: string;
        conversationId: string | null;
        title: string | null;
      };
    };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; code: string; error: string };

export async function sendRuntimeMessage<T = unknown>(
  message: RuntimeMessage
): Promise<RuntimeResponse<T>> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse<T> | undefined;
    if (!response) {
      return { ok: false, code: 'UNKNOWN_ERROR', error: 'No response from background service worker.' };
    }
    return response;
  } catch (err) {
    return {
      ok: false,
      code: 'UNKNOWN_ERROR',
      error: err instanceof Error ? err.message : 'Failed to communicate with extension background.',
    };
  }
}

export async function sendTabMessage<T = unknown>(
  tabId: number,
  message: RuntimeMessage
): Promise<RuntimeResponse<T>> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, message)) as RuntimeResponse<T> | undefined;
    if (!response) {
      return { ok: false, code: 'PROVIDER_UNSUPPORTED', error: 'Content script did not respond.' };
    }
    return response;
  } catch (err) {
    return {
      ok: false,
      code: 'PROVIDER_UNSUPPORTED',
      error: err instanceof Error ? err.message : 'Unable to reach page content script.',
    };
  }
}

export function createEmptyTabContext(): ActiveTabContext {
  return {
    tabId: null,
    url: null,
    provider: null,
    providerName: null,
    supported: false,
    adapterReady: false,
    conversationId: null,
    conversationTitle: null,
    messageCount: 0,
    error: null,
  };
}
