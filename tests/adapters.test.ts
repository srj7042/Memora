import { describe, it, expect } from 'vitest';
import { chatgptAdapter } from '../src/adapters/chatgpt';
import { claudeAdapter } from '../src/adapters/claude';
import { geminiAdapter } from '../src/adapters/gemini';

function parseHtml(html: string, title = ''): Document {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (title) doc.title = title;
  return doc;
}

describe('Provider DOM Adapters', () => {
  it('extracts ChatGPT conversation ID, title, messages, and code blocks', () => {
    const doc = parseHtml(
      `
      <main>
        <div data-message-author-role="user" data-message-id="u1">
          <p>How do I init Dexie?</p>
        </div>
        <div data-message-author-role="assistant" data-message-id="a1">
          <p>Use this setup:</p>
          <pre><button>Copy code</button><code class="language-ts">const db = new Dexie('Memora');</code></pre>
        </div>
        <div id="prompt-textarea" contenteditable="true"></div>
      </main>
      `,
      'Dexie Setup | ChatGPT'
    );

    const info = chatgptAdapter.detectConversation('https://chatgpt.com/c/abc-123', doc);
    expect(info).toEqual({ conversationId: 'abc-123', title: 'Dexie Setup' });
    expect(chatgptAdapter.checkCompatibility(doc).ok).toBe(true);
    expect(chatgptAdapter.findComposer(doc)?.id).toBe('prompt-textarea');

    const msgs = chatgptAdapter.extractMessages(doc);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ role: 'user', externalMessageId: 'u1', orderIndex: 0 });
    expect(msgs[1]?.content).toContain('```ts');
    expect(msgs[1]?.content).toContain("new Dexie('Memora')");
    expect(msgs[1]?.content).not.toContain('Copy code');
  });

  it('extracts Claude conversation ID, title, messages, and ProseMirror composer', () => {
    const doc = parseHtml(
      `
      <main>
        <div data-testid="user-message"><p>Review my MV3 manifest</p></div>
        <div class="font-claude-response"><p>Your host_permissions look minimal.</p></div>
        <div class="ProseMirror" contenteditable="true"></div>
      </main>
      `,
      'MV3 Review - Claude'
    );

    const info = claudeAdapter.detectConversation('https://claude.ai/chat/claude-99', doc);
    expect(info).toEqual({ conversationId: 'claude-99', title: 'MV3 Review' });
    expect(claudeAdapter.checkCompatibility(doc).ok).toBe(true);
    expect(claudeAdapter.findComposer(doc)).not.toBeNull();

    const msgs = claudeAdapter.extractMessages(doc);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]?.role).toBe('user');
    expect(msgs[1]?.role).toBe('assistant');
  });

  it('extracts Gemini conversation ID, title, messages, and rich-textarea composer', () => {
    const doc = parseHtml(
      `
      <main>
        <user-query><p>Summarize architecture</p></user-query>
        <model-response><p>Here is the summary.</p></model-response>
        <rich-textarea><div contenteditable="true" role="textbox"></div></rich-textarea>
      </main>
      `,
      'Architecture Summary - Google Gemini'
    );

    const info = geminiAdapter.detectConversation('https://gemini.google.com/app/gem-42', doc);
    expect(info).toEqual({ conversationId: 'gem-42', title: 'Architecture Summary' });
    expect(geminiAdapter.checkCompatibility(doc).ok).toBe(true);
    expect(geminiAdapter.findComposer(doc)).not.toBeNull();

    const msgs = geminiAdapter.extractMessages(doc);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]?.role).toBe('user');
    expect(msgs[1]?.role).toBe('assistant');
  });
});
