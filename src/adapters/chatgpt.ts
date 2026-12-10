import { cleanTitle, extractCleanText, insertContextIntoElement } from './domUtils';
import type {
  ExtractedMessage,
  ProviderAdapter,
  ProviderCompatibilityResult,
  ProviderConversationInfo,
} from './types';

const CHATGPT_SELECTORS = {
  messageRoleNodes: '[data-message-author-role], [data-turn="user"], [data-turn="assistant"]',
  turnContainers: '[data-testid^="conversation-turn-"], article[data-turn-id], main article',
  composer: ['#prompt-textarea', 'div[contenteditable="true"][id="prompt-textarea"]', 'div[contenteditable="true"]', 'textarea'],
  observationRoots: ['main', '[role="main"]'],
} as const;

export const chatgptAdapter: ProviderAdapter = {
  provider: 'chatgpt',
  displayName: 'ChatGPT',
  supportedHostnames: ['chatgpt.com', 'chat.openai.com'],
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
      const match = pathname.match(/\/c\/([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        conversationId = match[1];
      }
    } catch {
      // ignore invalid URL
    }

    const title = cleanTitle(doc.title, [' | ChatGPT', ' - ChatGPT', 'ChatGPT'], 'ChatGPT Conversation');
    return { conversationId, title };
  },

  extractMessages(doc: Document): ExtractedMessage[] {
    const roleNodes = Array.from(doc.querySelectorAll(CHATGPT_SELECTORS.messageRoleNodes));
    const messages: ExtractedMessage[] = [];
    const seenIds = new Set<string>();

    roleNodes.forEach((node) => {
      const rawRole =
        node.getAttribute('data-message-author-role') ?? node.getAttribute('data-turn');
      if (rawRole !== 'user' && rawRole !== 'assistant' && rawRole !== 'system') return;

      const externalId = node.getAttribute('data-message-id');
      if (externalId) {
        if (seenIds.has(externalId)) return;
        seenIds.add(externalId);
      }

      const content = extractCleanText(node);
      if (!content) return;

      messages.push({
        externalMessageId: externalId,
        role: rawRole,
        content,
        orderIndex: messages.length,
        timestamp: null,
      });
    });

    if (messages.length > 0) return messages;

    // Fallback to conversation turn containers if data-message-author-role is absent
    const turns = Array.from(doc.querySelectorAll(CHATGPT_SELECTORS.turnContainers));
    turns.forEach((turn, idx) => {
      let content = extractCleanText(turn);
      if (!content) return;
      const isUser =
        Boolean(turn.querySelector('[data-message-author-role="user"], [data-turn="user"]')) ||
        /^You said:/i.test(content) ||
        (!/^ChatGPT said:/i.test(content) && idx % 2 === 0);
      content = content.replace(/^(You said:|ChatGPT said:)\s*/i, '').trim();
      if (!content) return;
      messages.push({
        externalMessageId: turn.getAttribute('data-testid') ?? turn.getAttribute('data-turn-id'),
        role: isUser ? 'user' : 'assistant',
        content,
        orderIndex: messages.length,
        timestamp: null,
      });
    });

    // Fallback 2: .markdown / .whitespace-pre-wrap blocks outside the composer
    const contentBlocks = Array.from(
      doc.querySelectorAll('.markdown, .prose, .whitespace-pre-wrap')
    ).filter((el) => !el.closest('#prompt-textarea, [contenteditable="true"], nav, aside'));

    const seenBlocks = new Set<Element>();
    contentBlocks.forEach((block) => {
      if (Array.from(seenBlocks).some((p) => p.contains(block))) return;
      seenBlocks.add(block);
      const content = extractCleanText(block);
      if (!content) return;
      const isUser = block.matches('.whitespace-pre-wrap') && !block.matches('.markdown, .prose');
      messages.push({
        externalMessageId: block.closest('[data-message-id]')?.getAttribute('data-message-id') ?? null,
        role: isUser ? 'user' : 'assistant',
        content,
        orderIndex: messages.length,
        timestamp: null,
      });
    });

    return messages;
  },

  findComposer(doc: Document): HTMLElement | null {
    for (const selector of CHATGPT_SELECTORS.composer) {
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
    const hasRoot = CHATGPT_SELECTORS.observationRoots.some((s) => Boolean(doc.querySelector(s)));
    const hasComposer = Boolean(this.findComposer(doc));
    if (!hasRoot && !hasComposer) {
      return { ok: false, reason: 'ChatGPT workspace container not detected on page.' };
    }
    return { ok: true };
  },
};
