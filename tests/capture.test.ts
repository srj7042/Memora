import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoraDatabase } from '../src/db/database';
import { upsertCapturedConversation } from '../src/db/repositories/captureRepo';
import { getConversationMessages } from '../src/db/repositories/conversationRepo';
import { updateSettings } from '../src/db/repositories/settingsRepo';

describe('Incremental Conversation Capture & Deduplication', () => {
  let testDb: MemoraDatabase;

  beforeEach(async () => {
    testDb = new MemoraDatabase(`MemoraCapture_${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('persists new conversations and prevents duplicate messages on re-capture', async () => {
    const first = await upsertCapturedConversation(
      {
        provider: 'chatgpt',
        externalConversationId: 'conv-1',
        title: 'Build Plan',
        url: 'https://chatgpt.com/c/conv-1',
        messages: [
          { externalMessageId: 'm1', role: 'user', content: 'Hello', orderIndex: 0, timestamp: null },
          { externalMessageId: 'm2', role: 'assistant', content: 'Hi!', orderIndex: 1, timestamp: null },
        ],
      },
      testDb
    );

    expect(first.skipped).toBe(false);
    expect(first.addedMessages).toBe(2);
    expect(first.conversation?.messageCount).toBe(2);

    // Re-capture exact same messages
    const second = await upsertCapturedConversation(
      {
        provider: 'chatgpt',
        externalConversationId: 'conv-1',
        title: 'Build Plan',
        url: 'https://chatgpt.com/c/conv-1',
        messages: [
          { externalMessageId: 'm1', role: 'user', content: 'Hello', orderIndex: 0, timestamp: null },
          { externalMessageId: 'm2', role: 'assistant', content: 'Hi!', orderIndex: 1, timestamp: null },
        ],
      },
      testDb
    );

    expect(second.addedMessages).toBe(0);
    expect(second.updatedMessages).toBe(0);

    // Streaming update to m2 + new m3
    const third = await upsertCapturedConversation(
      {
        provider: 'chatgpt',
        externalConversationId: 'conv-1',
        title: 'Build Plan',
        url: 'https://chatgpt.com/c/conv-1',
        messages: [
          { externalMessageId: 'm1', role: 'user', content: 'Hello', orderIndex: 0, timestamp: null },
          {
            externalMessageId: 'm2',
            role: 'assistant',
            content: 'Hi! How can I help?',
            orderIndex: 1,
            timestamp: null,
          },
          { externalMessageId: 'm3', role: 'user', content: 'Next step', orderIndex: 2, timestamp: null },
        ],
      },
      testDb
    );

    expect(third.addedMessages).toBe(1);
    expect(third.updatedMessages).toBe(1);
    const msgs = await getConversationMessages(third.conversation!.id, testDb);
    expect(msgs).toHaveLength(3);
    expect(msgs[1]?.content).toBe('Hi! How can I help?');
  });

  it('respects autoBackupEnabled=false', async () => {
    await updateSettings({ autoBackupEnabled: false }, testDb);
    const res = await upsertCapturedConversation(
      {
        provider: 'claude',
        externalConversationId: 'c1',
        title: 'Test',
        url: 'https://claude.ai/chat/c1',
        messages: [{ externalMessageId: null, role: 'user', content: 'Hi', orderIndex: 0, timestamp: null }],
        isAutoBackup: true,
      },
      testDb
    );

    expect(res.skipped).toBe(true);
    expect(res.reason).toBe('AUTO_BACKUP_DISABLED');
  });
});
