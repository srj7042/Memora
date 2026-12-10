import { detectProviderFromUrl } from '../adapters/registry';
import { db, seedDefaultProvidersIfEmpty } from '../db/database';
import { upsertCapturedConversation } from '../db/repositories/captureRepo';
import { getSettings, updateSettings } from '../db/repositories/settingsRepo';
import { createMemorySnapshotFromConversation } from '../db/repositories/snapshotRepo';
import { formatDropMemoryPrompt } from '../engine/promptFormatter';
import { toUserFriendlyError } from '../shared/errors';
import {
  createEmptyTabContext,
  sendTabMessage,
  type ExtractedConversationPayload,
  type RuntimeMessage,
  type RuntimeResponse,
} from '../shared/messaging';
import type { ActiveTabContext } from '../shared/types';

export const ALLOWED_DASHBOARD_ROUTES = new Set([
  'overview',
  'conversations',
  'projects',
  'memory-library',
  'providers',
  'storage',
  'settings',
  'privacy',
]);

const PRIVILEGED_MESSAGE_TYPES = new Set<string>([
  'GET_ACTIVE_TAB_CONTEXT',
  'GET_SETTINGS',
  'UPDATE_SETTINGS',
  'OPEN_DASHBOARD',
  'CAPTURE_SNAPSHOT_REQUEST',
  'DROP_MEMORY_REQUEST',
]);

export function sanitizeDashboardRoute(route?: string): string | undefined {
  if (!route) return undefined;
  return ALLOWED_DASHBOARD_ROUTES.has(route) ? route : undefined;
}

export function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  if (typeof chrome === 'undefined' || !chrome.runtime?.id) return false;
  if (sender.id !== chrome.runtime.id) return false;
  const extensionOrigin = chrome.runtime.getURL('');
  return typeof sender.url === 'string' && sender.url.startsWith(extensionOrigin);
}

export function validateContentProviderSender(
  sender: chrome.runtime.MessageSender,
  claimedProvider: unknown
): { ok: true } | { ok: false; error: string } {
  if (!sender.tab) {
    return { ok: false, error: 'Content script message must originate from a tab.' };
  }
  const tabUrl = sender.tab.url;
  if (!tabUrl) {
    return { ok: false, error: 'Sender tab URL is unavailable.' };
  }
  const detected = detectProviderFromUrl(tabUrl);
  if (!detected || detected.provider !== claimedProvider) {
    return { ok: false, error: 'Sender tab URL does not match claimed AI provider.' };
  }
  return { ok: true };
}

async function configureStorageAccessLevel(): Promise<void> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.setAccessLevel) {
      await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    }
  } catch {
    // Ignore if unsupported in current browser version or test environment
  }
}

async function initializeExtensionState(): Promise<void> {
  try {
    await configureStorageAccessLevel();
    await db.open();
    await seedDefaultProvidersIfEmpty(db);
    await getSettings(db);
  } catch (err) {
    console.error('[Memora AI] Background initialization error:', err);
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime) {
  void configureStorageAccessLevel();

  chrome.runtime.onInstalled?.addListener(() => {
    void initializeExtensionState();
  });

  chrome.runtime.onStartup?.addListener(() => {
    void initializeExtensionState();
  });
}

async function sendTabMessageWithAutoInject<T = unknown>(
  tabId: number,
  message: RuntimeMessage
): Promise<RuntimeResponse<T>> {
  const firstAttempt = await sendTabMessage<T>(tabId, message);
  if (firstAttempt.ok) {
    return firstAttempt;
  }

  const isMissingReceiver =
    firstAttempt.error.includes('Receiving end does not exist') ||
    firstAttempt.error.includes('Could not establish connection');

  if (!isMissingReceiver) {
    return firstAttempt;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const retry = await sendTabMessage<T>(tabId, message);
    if (retry.ok) {
      return retry;
    }
  } catch {
    // Fall through to friendly error
  }

  return {
    ok: false,
    code: 'PROVIDER_UNSUPPORTED',
    error: 'Could not connect to the AI tab. Please refresh the page and try again.',
  };
}

async function resolveActiveTabContext(): Promise<ActiveTabContext> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) {
    return {
      ...createEmptyTabContext(),
      error: 'No active browser tab detected.',
    };
  }

  const url = tab.url ?? '';
  const descriptor = url ? detectProviderFromUrl(url) : null;

  if (!descriptor) {
    return {
      tabId: tab.id,
      url: url || null,
      provider: null,
      providerName: null,
      supported: false,
      adapterReady: false,
      conversationId: null,
      conversationTitle: tab.title ?? null,
      messageCount: 0,
      error: 'Open ChatGPT, Claude, or Gemini to capture or drop memory.',
    };
  }

  const contentRes = await sendTabMessageWithAutoInject<ActiveTabContext>(tab.id, {
    type: 'CONTENT_GET_STATE',
  });
  if (contentRes.ok) {
    return {
      ...contentRes.data,
      tabId: tab.id,
    };
  }

  return {
    tabId: tab.id,
    url,
    provider: descriptor.provider,
    providerName: descriptor.displayName,
    supported: true,
    adapterReady: descriptor.adapterReady,
    conversationId: null,
    conversationTitle: tab.title ?? descriptor.displayName,
    messageCount: 0,
    error: 'Reload the provider tab so Memora AI can connect.',
  };
}

async function handleManualCapture(
  mode: 'quick' | 'deep',
  projectId: string | null
): Promise<RuntimeResponse> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) {
    return { ok: false, code: 'CONVERSATION_NOT_FOUND', error: 'No active tab found.' };
  }

  const extractRes = await sendTabMessageWithAutoInject<ExtractedConversationPayload>(tab.id, {
    type: 'CONTENT_EXTRACT_CONVERSATION',
  });
  if (!extractRes.ok) {
    return extractRes;
  }

  const result = await upsertCapturedConversation(
    {
      ...extractRes.data,
      projectId,
      isAutoBackup: false,
    },
    db
  );

  if (result.skipped || !result.conversation) {
    return {
      ok: false,
      code: result.reason ?? 'CONVERSATION_EMPTY',
      error: 'No messages were captured.',
    };
  }

  const snapshot = await createMemorySnapshotFromConversation(result.conversation, mode, db);

  return {
    ok: true,
    data: {
      conversation: result.conversation,
      snapshot,
      addedMessages: result.addedMessages,
      updatedMessages: result.updatedMessages,
    },
  };
}

async function handleDropMemory(
  snapshotId: string,
  mode: 'quick' | 'deep'
): Promise<RuntimeResponse> {
  const snapshot = await db.memory_snapshots.get(snapshotId);
  if (!snapshot) {
    return { ok: false, code: 'CONVERSATION_NOT_FOUND', error: 'Selected memory snapshot not found.' };
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const targetProvider = tab?.url ? (detectProviderFromUrl(tab.url)?.provider ?? null) : null;
  const formattedText = formatDropMemoryPrompt(snapshot, targetProvider, mode);

  if (!tab || tab.id === undefined || !targetProvider) {
    return {
      ok: false,
      code: 'COMPOSER_NOT_FOUND',
      error: 'Open a supported AI tab to insert, or copy the formatted prompt manually.',
    };
  }

  const insertRes = await sendTabMessageWithAutoInject(tab.id, {
    type: 'CONTENT_INSERT_CONTEXT',
    payload: { text: formattedText },
  });

  if (!insertRes.ok) {
    return insertRes;
  }

  return {
    ok: true,
    data: {
      inserted: true,
      targetProvider,
      formattedText,
    },
  };
}

async function openDashboardTab(route?: string): Promise<void> {
  const baseUrl = chrome.runtime.getURL('dashboard.html');
  const safeRoute = sanitizeDashboardRoute(route);
  const targetUrl = safeRoute ? `${baseUrl}#${safeRoute}` : baseUrl;
  const existing = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (existing.length > 0 && existing[0]?.id !== undefined) {
    await chrome.tabs.update(existing[0].id, { active: true, url: targetUrl });
    if (existing[0].windowId !== undefined) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: targetUrl });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener(
    (
      message: RuntimeMessage,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response: RuntimeResponse) => void
    ) => {
      if (sender.id !== chrome.runtime.id) {
        sendResponse({ ok: false, code: 'PERMISSION_DENIED', error: 'Untrusted sender.' });
        return false;
      }

      if (!message || typeof message.type !== 'string') {
        sendResponse({ ok: false, code: 'UNKNOWN_MESSAGE', error: 'Malformed message.' });
        return false;
      }

      if (PRIVILEGED_MESSAGE_TYPES.has(message.type) && !isExtensionPageSender(sender)) {
        sendResponse({
          ok: false,
          code: 'PERMISSION_DENIED',
          error: 'Privileged action restricted to extension pages.',
        });
        return false;
      }

      if (message.type === 'AUTO_BACKUP_MESSAGES' || message.type === 'PROVIDER_STATUS_REPORT') {
        const payload = (message as { payload?: { provider?: unknown } }).payload;
        if (!payload || typeof payload !== 'object') {
          sendResponse({ ok: false, code: 'UNKNOWN_MESSAGE', error: 'Missing message payload.' });
          return false;
        }
        const check = validateContentProviderSender(sender, payload.provider);
        if (!check.ok) {
          sendResponse({ ok: false, code: 'PERMISSION_DENIED', error: check.error });
          return false;
        }
      }

      void (async () => {
        try {
          switch (message.type) {
            case 'PING': {
              sendResponse({ ok: true, data: { status: 'alive', timestamp: Date.now() } });
              break;
            }
            case 'GET_ACTIVE_TAB_CONTEXT': {
              const ctx = await resolveActiveTabContext();
              sendResponse({ ok: true, data: ctx });
              break;
            }
            case 'GET_SETTINGS': {
              const settings = await getSettings(db);
              sendResponse({ ok: true, data: settings });
              break;
            }
            case 'UPDATE_SETTINGS': {
              if (!message.payload || typeof message.payload !== 'object') {
                sendResponse({ ok: false, code: 'UNKNOWN_MESSAGE', error: 'Invalid settings payload.' });
                break;
              }
              const updated = await updateSettings(message.payload, db);
              sendResponse({ ok: true, data: updated });
              break;
            }
            case 'OPEN_DASHBOARD': {
              await openDashboardTab(message.route);
              sendResponse({ ok: true, data: true });
              break;
            }
            case 'PROVIDER_STATUS_REPORT': {
              await db.provider_connections.update(message.payload.provider, {
                lastSeenAt: Date.now(),
              });
              sendResponse({ ok: true, data: true });
              break;
            }
            case 'AUTO_BACKUP_MESSAGES': {
              const res = await upsertCapturedConversation(
                {
                  ...message.payload,
                  isAutoBackup: true,
                },
                db
              );
              if (!res.skipped && res.conversation && (res.addedMessages > 0 || res.updatedMessages > 0)) {
                const settings = await getSettings(db);
                if (settings.autoSummaryEnabled) {
                  await createMemorySnapshotFromConversation(res.conversation, 'quick', db);
                }
              }
              await db.provider_connections.update(message.payload.provider, {
                lastSeenAt: Date.now(),
                adapterStatus: 'ready',
                lastError: null,
              });
              sendResponse({ ok: true, data: res });
              break;
            }
            case 'CAPTURE_SNAPSHOT_REQUEST': {
              if (!message.payload || typeof message.payload !== 'object') {
                sendResponse({ ok: false, code: 'UNKNOWN_MESSAGE', error: 'Invalid capture payload.' });
                break;
              }
              const res = await handleManualCapture(message.payload.mode, message.payload.projectId);
              sendResponse(res);
              break;
            }
            case 'DROP_MEMORY_REQUEST': {
              if (!message.payload || typeof message.payload !== 'object') {
                sendResponse({ ok: false, code: 'UNKNOWN_MESSAGE', error: 'Invalid drop payload.' });
                break;
              }
              const res = await handleDropMemory(message.payload.snapshotId, message.payload.mode);
              sendResponse(res);
              break;
            }
            default: {
              sendResponse({
                ok: false,
                code: 'UNKNOWN_MESSAGE',
                error: 'Unsupported message type.',
              });
            }
          }
        } catch (err) {
          const friendly = toUserFriendlyError(err);
          sendResponse({ ok: false, code: friendly.code, error: friendly.message });
        }
      })();

      return true;
    }
  );
}
