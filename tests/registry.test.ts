import { describe, it, expect } from 'vitest';
import { detectProviderFromUrl } from '../src/adapters/registry';

describe('Provider URL Registry', () => {
  it('detects ChatGPT URLs', () => {
    expect(detectProviderFromUrl('https://chatgpt.com/c/12345')?.provider).toBe('chatgpt');
    expect(detectProviderFromUrl('https://chat.openai.com/')?.provider).toBe('chatgpt');
  });

  it('detects Claude and Gemini URLs', () => {
    expect(detectProviderFromUrl('https://claude.ai/chat/abc')?.provider).toBe('claude');
    expect(detectProviderFromUrl('https://gemini.google.com/app/xyz')?.provider).toBe('gemini');
  });

  it('returns null for unsupported or non-http URLs', () => {
    expect(detectProviderFromUrl('https://example.com')).toBeNull();
    expect(detectProviderFromUrl('chrome://extensions')).toBeNull();
    expect(detectProviderFromUrl('not-a-url')).toBeNull();
  });
});
