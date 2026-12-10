import { cleanTitle, extractCleanText, insertContextIntoElement } from './domUtils';
import type {
  ExtractedMessage,
  ProviderAdapter,
  ProviderCompatibilityResult,
  ProviderConversationInfo,
} from './types';

const CLAUDE_SELECTORS = {
  userMessage: '[data-testid="user-message"], .font-user-message',
  assistantMessage:
    '.font-claude-response, .font-claude-message, [data-testid="assistant-message"], div[data-is-streaming], main .standard-markdown',
  combinedMessages:
    '[data-testid="user-message"], .font-user-message, .font-claude-response, .font-claude-message, [data-testid="assistant-message"], div[data-is-streaming]',
  composer: ['div.ProseMirror[contenteditable="true"]', '[contenteditable="true"]'],
  observationRoots: ['main', '[data-testid="chat-input"]', '.ProseMirror'],
} as const;

export const claudeAdapter: ProviderAdapter = {
  provider: 'claude',
  displayName: 'Claude',
  supportedHostnames: ['claude.ai'],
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
      const match = pathname.match(/\/chat\/([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        conversationId = match[1];
      }
    } catch {
      // ignore invalid URL
    }

    const title = cleanTitle(doc.title, [' - Claude', 'Claude'], 'Claude Conversation');
    return { conversationId, title };
  },

  extractMessages(doc: Document): ExtractedMessage[] {
    const nodes = Array.from(doc.querySelectorAll(CLAUDE_SELECTORS.combinedMessages));
    const targetNodes =
      nodes.length > 0
        ? nodes
        : Array.from(doc.querySelectorAll('main [data-test-render-count], main .standard-markdown, main .prose'));
    const messages: ExtractedMessage[] = [];
    const seenElements = new Set<Element>();

    for (const node of targetNodes) {
      // Skip nested matches inside an already-captured message block
      if (Array.from(seenElements).some((parent) => parent.contains(node))) {
        continue;
      }
      seenElements.add(node);

      const isUser =
        node.matches(CLAUDE_SELECTORS.userMessage) ||
        Boolean(node.querySelector(CLAUDE_SELECTORS.userMessage));
      const content = extractCleanText(node);
      if (!content) continue;

      messages.push({
        externalMessageId: node.getAttribute('data-message-id'),
        role: isUser ? 'user' : 'assistant',
        content,
        orderIndex: messages.length,
        timestamp: null,
      });
    }

    return messages;
  },

  findComposer(doc: Document): HTMLElement | null {
    for (const selector of CLAUDE_SELECTORS.composer) {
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
    const hasRoot = CLAUDE_SELECTORS.observationRoots.some((s) => Boolean(doc.querySelector(s)));
    if (!hasRoot) {
      return { ok: false, reason: 'Claude chat interface not detected on page.' };
    }
    return { ok: true };
  },
};
