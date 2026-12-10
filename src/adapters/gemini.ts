import { cleanTitle, extractCleanText, insertContextIntoElement } from './domUtils';
import type {
  ExtractedMessage,
  ProviderAdapter,
  ProviderCompatibilityResult,
  ProviderConversationInfo,
} from './types';

const GEMINI_SELECTORS = {
  userQuery: 'user-query, [data-test-id="user-query"], .user-query-container, .query-text',
  modelResponse:
    'model-response, [data-test-id="model-response"], .model-response-container, message-content',
  combinedMessages:
    'user-query, model-response, [data-test-id="user-query"], [data-test-id="model-response"], .user-query-container, .model-response-container, message-content',
  composer: [
    'rich-textarea div[contenteditable="true"]',
    'div.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
  ],
  observationRoots: ['main', 'chat-window', 'rich-textarea'],
} as const;

export const geminiAdapter: ProviderAdapter = {
  provider: 'gemini',
  displayName: 'Gemini',
  supportedHostnames: ['gemini.google.com'],
  ready: true,

  matchesUrl(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return this.supportedHostnames.some((h) => host === h || host.endsWith(`.${h}`));
    } catch {
      return false;
    }
  },

  detectConversation(url: string, doc: Document): ProviderConversationInfo | null {
    let conversationId: string | null = null;
    try {
      const pathname = new URL(url).pathname;
      const appMatch = pathname.match(/\/app\/([a-zA-Z0-9_-]+)/);
      const gemMatch = pathname.match(/\/gem\/[^/]+\/([a-zA-Z0-9_-]+)/);
      conversationId = appMatch?.[1] ?? gemMatch?.[1] ?? null;
    } catch {
      // ignore invalid URL
    }

    const title = cleanTitle(doc.title, [' - Google Gemini', 'Google Gemini', 'Gemini'], 'Gemini Conversation');
    return { conversationId, title };
  },

  extractMessages(doc: Document): ExtractedMessage[] {
    const nodes = Array.from(doc.querySelectorAll(GEMINI_SELECTORS.combinedMessages));
    const targetNodes =
      nodes.length > 0
        ? nodes
        : Array.from(doc.querySelectorAll('main .query-text, main .response-content, main .markdown'));
    const messages: ExtractedMessage[] = [];
    const seenElements = new Set<Element>();

    for (const node of targetNodes) {
      if (Array.from(seenElements).some((parent) => parent.contains(node))) {
        continue;
      }
      seenElements.add(node);

      const isUser =
        node.matches(GEMINI_SELECTORS.userQuery) ||
        Boolean(node.closest('user-query, .user-query-container'));
      const content = extractCleanText(node);
      if (!content) continue;

      messages.push({
        externalMessageId: node.getAttribute('data-message-id') ?? node.getAttribute('id'),
        role: isUser ? 'user' : 'assistant',
        content,
        orderIndex: messages.length,
        timestamp: null,
      });
    }

    return messages;
  },

  findComposer(doc: Document): HTMLElement | null {
    for (const selector of GEMINI_SELECTORS.composer) {
      const el = doc.querySelector<HTMLElement>(selector);
      if (el) return el;
    }
    return null;
  },

  insertContext(doc: Document, text: string): boolean {
    const composer = this.findComposer(doc);
    if (!composer) return false;
    return insertContextIntoElement(composer, text);
  },

  checkCompatibility(doc: Document): ProviderCompatibilityResult {
    const hasRoot = GEMINI_SELECTORS.observationRoots.some((s) => Boolean(doc.querySelector(s)));
    if (!hasRoot) {
      return { ok: false, reason: 'Gemini chat interface not detected on page.' };
    }
    return { ok: true };
  },
};
