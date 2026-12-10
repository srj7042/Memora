import type { ProviderId } from '../shared/types';
import { chatgptAdapter } from './chatgpt';
import { claudeAdapter } from './claude';
import { geminiAdapter } from './gemini';
import type { ProviderAdapter } from './types';

export interface ProviderDescriptor {
  provider: ProviderId;
  displayName: string;
  hostnames: readonly string[];
  adapterReady: boolean;
}

export const ADAPTERS: readonly ProviderAdapter[] = [chatgptAdapter, claudeAdapter, geminiAdapter];

export const PROVIDER_DESCRIPTORS: readonly ProviderDescriptor[] = [
  {
    provider: 'chatgpt',
    displayName: 'ChatGPT',
    hostnames: ['chatgpt.com', 'chat.openai.com'],
    adapterReady: true,
  },
  {
    provider: 'claude',
    displayName: 'Claude',
    hostnames: ['claude.ai'],
    adapterReady: true,
  },
  {
    provider: 'gemini',
    displayName: 'Gemini',
    hostnames: ['gemini.google.com'],
    adapterReady: true,
  },
  {
    provider: 'perplexity',
    displayName: 'Perplexity',
    hostnames: ['www.perplexity.ai', 'perplexity.ai'],
    adapterReady: false,
  },
  {
    provider: 'grok',
    displayName: 'Grok',
    hostnames: ['grok.com', 'x.com'],
    adapterReady: false,
  },
  {
    provider: 'copilot',
    displayName: 'Microsoft Copilot',
    hostnames: ['copilot.microsoft.com'],
    adapterReady: false,
  },
];

export function detectProviderFromUrl(rawUrl: string): ProviderDescriptor | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    for (const descriptor of PROVIDER_DESCRIPTORS) {
      if (descriptor.hostnames.some((h) => hostname === h || hostname.endsWith(`.${h}`))) {
        return descriptor;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getAdapterForUrl(rawUrl: string): ProviderAdapter | null {
  return ADAPTERS.find((adapter) => adapter.matchesUrl(rawUrl)) ?? null;
}
