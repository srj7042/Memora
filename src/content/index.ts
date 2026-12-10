import { detectProviderFromUrl, getAdapterForUrl } from '../adapters/registry';
import type {
  ExtractedConversationPayload,
  RuntimeMessage,
  RuntimeResponse,
} from '../shared/messaging';
import type { ActiveTabContext } from '../shared/types';

declare global {
  interface Window {
    __MEMORA_CONTENT_INITIALIZED__?: boolean;
    __MEMORA_LISTENER_REGISTERED__?: boolean;
  }
}

function safeSendRuntimeMessage(message: RuntimeMessage): void {
  try {
    void chrome.runtime.sendMessage(message).catch(() => {
      // Ignore if extension context was invalidated on reload
    });
  } catch {
    // Ignore if extension context was invalidated on reload
  }
}

function extractCurrentPayload(): ExtractedConversationPayload | null {
  const url = window.location.href;
  const adapter = getAdapterForUrl(url);
  if (!adapter) return null;

  const info = adapter.detectConversation(url, document);
  const messages = adapter.extractMessages(document);
  return {
    provider: adapter.provider,
    externalConversationId: info?.conversationId ?? null,
    title: info?.title ?? (document.title || adapter.displayName),
    url,
    messages,
  };
}

function getCurrentPageState(): ActiveTabContext {
  const url = window.location.href;
  const descriptor = detectProviderFromUrl(url);

  if (!descriptor) {
    return {
      tabId: null,
      url,
      provider: null,
      providerName: null,
      supported: false,
      adapterReady: false,
      conversationId: null,
      conversationTitle: null,
      messageCount: 0,
      error: 'Current website is not a supported AI provider.',
    };
  }

  const adapter = getAdapterForUrl(url);
  if (!adapter) {
    return {
      tabId: null,
      url,
      provider: descriptor.provider,
      providerName: descriptor.displayName,
      supported: true,
      adapterReady: false,
      conversationId: null,
      conversationTitle: document.title || descriptor.displayName,
      messageCount: 0,
      error: `${descriptor.displayName} adapter is not yet implemented.`,
    };
  }

  const compat = adapter.checkCompatibility(document);
  const info = adapter.detectConversation(url, document);
  const messages = adapter.extractMessages(document);

  return {
    tabId: null,
    url,
    provider: adapter.provider,
    providerName: adapter.displayName,
    supported: true,
    adapterReady: true,
    conversationId: info?.conversationId ?? null,
    conversationTitle: info?.title ?? (document.title || adapter.displayName),
    messageCount: messages.length,
    error: compat.ok ? null : (compat.reason ?? 'Provider DOM compatibility check failed.'),
  };
}

if (!window.__MEMORA_LISTENER_REGISTERED__) {
  window.__MEMORA_LISTENER_REGISTERED__ = true;
  chrome.runtime.onMessage.addListener(
  (
    message: RuntimeMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse) => void
  ) => {
    if (message.type === 'CONTENT_GET_STATE') {
      sendResponse({ ok: true, data: getCurrentPageState() });
      return false;
    }

    if (message.type === 'CONTENT_EXTRACT_CONVERSATION') {
      const payload = extractCurrentPayload();
      if (!payload) {
        sendResponse({
          ok: false,
          code: 'PROVIDER_UNSUPPORTED',
          error: 'Current website does not have an active capture adapter.',
        });
        return false;
      }
      if (payload.messages.length === 0) {
        const diag = `main:${Boolean(document.querySelector('main'))}, roles:${document.querySelectorAll('[data-message-author-role]').length}, articles:${document.querySelectorAll('article').length}, md:${document.querySelectorAll('.markdown, .whitespace-pre-wrap').length}`;
        sendResponse({
          ok: false,
          code: 'CONVERSATION_EMPTY',
          error: `No accessible messages found on ${payload.provider} (${window.location.pathname}) [${diag}].`,
        });
        return false;
      }
      sendResponse({ ok: true, data: payload });
      return false;
    }

    if (message.type === 'CONTENT_INSERT_CONTEXT') {
      const adapter = getAdapterForUrl(window.location.href);
      if (!adapter) {
        sendResponse({
          ok: false,
          code: 'PROVIDER_UNSUPPORTED',
          error: 'Current website does not support automated Drop Memory insertion.',
        });
        return false;
      }
      const inserted = adapter.insertContext(document, message.payload.text);
      if (!inserted) {
        sendResponse({
          ok: false,
          code: 'COMPOSER_NOT_FOUND',
          error: 'Could not locate the destination composer. Use Copy to Clipboard instead.',
        });
        return false;
      }
      sendResponse({ ok: true, data: { inserted: true } });
      return false;
    }

    return false;
  }
  );
}

// Incremental local backup via debounced MutationObserver
let debounceTimer: number | null = null;
let lastDigest = '';

function computeQuickDigest(payload: ExtractedConversationPayload): string {
  const last = payload.messages[payload.messages.length - 1];
  return `${payload.url}|${payload.messages.length}|${last?.content.length ?? 0}|${last?.content.slice(-40) ?? ''}`;
}

function scheduleAutoBackup(): void {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    const payload = extractCurrentPayload();
    if (!payload || payload.messages.length === 0) return;

    const digest = computeQuickDigest(payload);
    if (digest === lastDigest) return;
    lastDigest = digest;

    void safeSendRuntimeMessage({
      type: 'AUTO_BACKUP_MESSAGES',
      payload,
    });
  }, 1500);
}

function startObserver(): void {
  if (window.__MEMORA_CONTENT_INITIALIZED__) return;
  window.__MEMORA_CONTENT_INITIALIZED__ = true;

  const adapter = getAdapterForUrl(window.location.href);
  if (!adapter) return;

  const target = document.querySelector('main') ?? document.body;
  if (!target) return;

  const observer = new MutationObserver(() => {
    scheduleAutoBackup();
  });

  observer.observe(target, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  // Initial backup pass after idle
  scheduleAutoBackup();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startObserver, { once: true });
} else {
  startObserver();
}

// Track SPA navigation changes
let lastHref = window.location.href;
const notifyIfUrlChanged = () => {
  if (window.location.href !== lastHref) {
    lastHref = window.location.href;
    lastDigest = '';
    const descriptor = detectProviderFromUrl(lastHref);
    if (descriptor) {
      safeSendRuntimeMessage({
        type: 'PROVIDER_STATUS_REPORT',
        payload: {
          provider: descriptor.provider,
          url: lastHref,
          conversationId: null,
          title: document.title || null,
        },
      });
      scheduleAutoBackup();
    }
  }
};

window.addEventListener('popstate', notifyIfUrlChanged);
const originalPushState = history.pushState.bind(history);
history.pushState = (...args) => {
  originalPushState(...args);
  notifyIfUrlChanged();
};
const originalReplaceState = history.replaceState.bind(history);
history.replaceState = (...args) => {
  originalReplaceState(...args);
  notifyIfUrlChanged();
};
