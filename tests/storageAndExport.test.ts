import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoraDatabase } from '../src/db/database';
import { upsertCapturedConversation } from '../src/db/repositories/captureRepo';
import {
  deleteConversationsByProvider,
  deleteMessage,
  executeRetentionCleanup,
  previewRetentionCleanup,
  stripOriginalMessagesKeepSummaries,
} from '../src/db/repositories/cleanupRepo';
import { updateSettings } from '../src/db/repositories/settingsRepo';
import { createMemorySnapshotFromConversation } from '../src/db/repositories/snapshotRepo';
import {
  exportConversationJson,
  exportFullArchiveZip,
  exportSummariesMarkdown,
  validateAndImportArchive,
} from '../src/engine/exportImport';
import { toUserFriendlyError } from '../src/shared/errors';

describe('Storage Management, Retention, Export & Import', () => {
  let testDb: MemoraDatabase;

  beforeEach(async () => {
    testDb = new MemoraDatabase(`MemoraStorage_${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('previews and executes retention cleanup while preserving pinned conversations', async () => {
    const oldMs = Date.now() - 45 * 24 * 60 * 60 * 1000;
    const res1 = await upsertCapturedConversation(
      {
        provider: 'chatgpt',
        externalConversationId: 'old-unpinned',
        title: 'Old Unpinned',
        url: 'https://chatgpt.com/c/old-1',
        messages: [{ externalMessageId: null, role: 'user', content: 'Old msg', orderIndex: 0, timestamp: null }],
      },
      testDb
    );
    const res2 = await upsertCapturedConversation(
      {
        provider: 'claude',
        externalConversationId: 'old-pinned',
        title: 'Old Pinned',
        url: 'https://claude.ai/chat/old-2',
        messages: [{ externalMessageId: null, role: 'user', content: 'Pinned msg', orderIndex: 0, timestamp: null }],
      },
      testDb
    );

    await testDb.conversations.update(res1.conversation!.id, { updatedAt: oldMs });
    await testDb.conversations.update(res2.conversation!.id, { updatedAt: oldMs, pinned: true });
    await updateSettings({ retentionPolicy: '30_days', preservePinnedOnCleanup: true }, testDb);

    const preview = await previewRetentionCleanup(testDb);
    expect(preview.eligibleConversationIds).toEqual([res1.conversation!.id]);

    const execRes = await executeRetentionCleanup(testDb);
    expect(execRes.deletedConversations).toBe(1);
    expect(await testDb.conversations.get(res2.conversation!.id)).toBeDefined();
  });

  it('deletes single message, deletes by provider, and strips messages while keeping summaries', async () => {
    const res = await upsertCapturedConversation(
      {
        provider: 'gemini',
        externalConversationId: 'gem-1',
        title: 'Gem Chat',
        url: 'https://gemini.google.com/app/gem-1',
        messages: [
          { externalMessageId: null, role: 'user', content: 'First', orderIndex: 0, timestamp: null },
          { externalMessageId: null, role: 'assistant', content: 'Second', orderIndex: 1, timestamp: null },
        ],
      },
      testDb
    );
    const conv = res.conversation!;
    await createMemorySnapshotFromConversation(conv, 'quick', testDb);

    const msgs = await testDb.messages.where('conversationId').equals(conv.id).toArray();
    await deleteMessage(msgs[0]!.id, testDb);
    expect((await testDb.conversations.get(conv.id))?.messageCount).toBe(1);

    const stripped = await stripOriginalMessagesKeepSummaries([conv.id], testDb);
    expect(stripped).toBe(1);
    expect(await testDb.memory_snapshots.count()).toBe(1);

    const deletedCount = await deleteConversationsByProvider('gemini', testDb);
    expect(deletedCount).toBe(1);
    expect(await testDb.conversations.count()).toBe(0);
  });

  it('exports JSON, Markdown, ZIP and validates/deduplicates imports', async () => {
    const res = await upsertCapturedConversation(
      {
        provider: 'chatgpt',
        externalConversationId: 'exp-1',
        title: 'Exportable Chat',
        url: 'https://chatgpt.com/c/exp-1',
        messages: [{ externalMessageId: null, role: 'user', content: 'Export me', orderIndex: 0, timestamp: null }],
      },
      testDb
    );
    await createMemorySnapshotFromConversation(res.conversation!, 'quick', testDb);

    const json = await exportConversationJson(res.conversation!.id, testDb);
    const md = await exportSummariesMarkdown(testDb);
    const zipBlob = await exportFullArchiveZip(testDb);

    expect(md).toContain('Exportable Chat');
    expect(zipBlob.size).toBeGreaterThan(0);

    // Duplicate import skips existing records
    const dupImport = await validateAndImportArchive(json, testDb);
    expect(dupImport.skippedDuplicates).toBeGreaterThan(0);
    expect(dupImport.importedConversations).toBe(0);

    // Clear and re-import cleanly
    await testDb.conversations.clear();
    await testDb.messages.clear();
    await testDb.memory_snapshots.clear();
    const freshImport = await validateAndImportArchive(json, testDb);
    expect(freshImport.importedConversations).toBe(1);
    expect(freshImport.importedMessages).toBe(1);
    expect(freshImport.importedSnapshots).toBe(1);

    // Reject malformed archive
    await expect(validateAndImportArchive('{"invalid":true}', testDb)).rejects.toThrow();
  });

  it('maps QuotaExceededError to a friendly recoverable error', () => {
    const err = new DOMException('Quota exceeded', 'QuotaExceededError');
    const friendly = toUserFriendlyError(err);
    expect(friendly.code).toBe('QUOTA_EXCEEDED');
    expect(friendly.message).toContain('Storage Manager');
  });
});
