import type { MessageRole, ProviderId } from '../shared/types';

export interface ExtractedMessage {
  externalMessageId: string | null;
  role: MessageRole;
  content: string;
  orderIndex: number;
  timestamp: number | null;
}

export interface ProviderConversationInfo {
  conversationId: string | null;
  title: string | null;
}

export interface ProviderCompatibilityResult {
  ok: boolean;
  reason?: string;
}

export interface ProviderAdapter {
  readonly provider: ProviderId;
  readonly displayName: string;
  readonly supportedHostnames: readonly string[];
  readonly ready: boolean;

  matchesUrl(url: string): boolean;
  detectConversation(url: string, doc: Document): ProviderConversationInfo | null;
  extractMessages(doc: Document): ExtractedMessage[];
  findComposer(doc: Document): HTMLElement | null;
  insertContext(doc: Document, text: string): boolean;
  checkCompatibility(doc: Document): ProviderCompatibilityResult;
}
