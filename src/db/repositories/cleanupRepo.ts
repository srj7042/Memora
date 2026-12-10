import type { ProviderId, RetentionPolicy } from '../../shared/types';
import { db, measureUtf8Bytes, type MemoraDatabase } from '../database';
import type { ConversationRecord } from '../types';
import { deleteConversationsBulk } from './conversationRepo';
import { getSettings, updateSettings } from './settingsRepo';

export function getRetentionCutoffMs(policy: RetentionPolicy, customDays: number): number | null {
  const dayMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  switch (policy) {
    case 'keep_all':
      return null;
    case '30_days':
      return now - 30 * dayMs;
    case '60_days':
      return now - 60 * dayMs;
    case '90_days':
      return now - 90 * dayMs;
    case '180_days':
      return now - 180 * dayMs;
    case 'custom':
      return now - Math.max(1, customDays) * dayMs;
  }
}

export async function deleteMessage(
  messageId: string,
  database: MemoraDatabase = db
): Promise<void> {
  await database.transaction('rw', [database.messages, database.conversations], async () => {
    const msg = await database.messages.get(messageId);
    if (!msg) return;
    await database.messages.delete(messageId);
    const conv = await database.conversations.get(msg.conversationId);
    if (conv) {
      const remainingCount = await database.messages
        .where('conversationId')
        .equals(conv.id)
        .count();
      const updated: ConversationRecord = {
        ...conv,
        messageCount: remainingCount,
        updatedAt: Date.now(),
      };
      updated.byteSize = measureUtf8Bytes(updated);
      await database.conversations.put(updated);
    }
  });
}

export async function deleteConversationsByProvider(
  provider: ProviderId,
  database: MemoraDatabase = db
): Promise<number> {
  const convs = await database.conversations.where('provider').equals(provider).toArray();
  const ids = convs.map((c) => c.id);
  await deleteConversationsBulk(ids, database);
  return ids.length;
}

export async function deleteConversationsOlderThan(
  cutoffMs: number,
  preservePinned: boolean,
  database: MemoraDatabase = db
): Promise<number> {
  const convs = await database.conversations
    .where('updatedAt')
    .below(cutoffMs)
    .filter((c) => (preservePinned ? !c.pinned : true))
    .toArray();
  const ids = convs.map((c) => c.id);
  await deleteConversationsBulk(ids, database);
  return ids.length;
}

export interface RetentionPreview {
  eligibleConversationIds: string[];
  eligibleSnapshotIds: string[];
  estimatedFreedBytes: number;
  ruleDescription: string;
}

export async function previewRetentionCleanup(
  database: MemoraDatabase = db
): Promise<RetentionPreview> {
  const settings = await getSettings(database);
  const cutoff = getRetentionCutoffMs(settings.retentionPolicy, settings.customRetentionDays);

  if (cutoff === null) {
    return {
      eligibleConversationIds: [],
      eligibleSnapshotIds: [],
      estimatedFreedBytes: 0,
      ruleDescription: 'Retention policy is set to Keep Everything.',
    };
  }

  const [convs, snaps] = await Promise.all([
    database.conversations
      .where('updatedAt')
      .below(cutoff)
      .filter((c) => (settings.preservePinnedOnCleanup ? !c.pinned : true))
      .toArray(),
    database.memory_snapshots
      .where('updatedAt')
      .below(cutoff)
      .filter((s) => (settings.preservePinnedOnCleanup ? !s.pinned : true))
      .toArray(),
  ]);

  const convIds = convs.map((c) => c.id);
  const msgs =
    convIds.length > 0
      ? await database.messages.where('conversationId').anyOf(convIds).toArray()
      : [];

  let bytes = 0;
  for (const c of convs) bytes += c.byteSize;
  for (const m of msgs) bytes += m.byteSize;
  for (const s of snaps) bytes += s.byteSize;

  const daysLabel =
    settings.retentionPolicy === 'custom'
      ? `${settings.customRetentionDays} days`
      : settings.retentionPolicy.replace('_', ' ');

  return {
    eligibleConversationIds: convIds,
    eligibleSnapshotIds: snaps.map((s) => s.id),
    estimatedFreedBytes: bytes,
    ruleDescription: `Items older than ${daysLabel}${settings.preservePinnedOnCleanup ? ' (excluding pinned)' : ''}.`,
  };
}

export async function executeRetentionCleanup(
  database: MemoraDatabase = db
): Promise<{ deletedConversations: number; deletedSnapshots: number }> {
  const preview = await previewRetentionCleanup(database);
  if (
    preview.eligibleConversationIds.length === 0 &&
    preview.eligibleSnapshotIds.length === 0
  ) {
    return { deletedConversations: 0, deletedSnapshots: 0 };
  }

  await database.transaction(
    'rw',
    [database.conversations, database.messages, database.memory_snapshots],
    async () => {
      if (preview.eligibleConversationIds.length > 0) {
        await database.messages
          .where('conversationId')
          .anyOf(preview.eligibleConversationIds)
          .delete();
        await database.memory_snapshots
          .where('conversationId')
          .anyOf(preview.eligibleConversationIds)
          .delete();
        await database.conversations.bulkDelete(preview.eligibleConversationIds);
      }
      if (preview.eligibleSnapshotIds.length > 0) {
        await database.memory_snapshots.bulkDelete(preview.eligibleSnapshotIds);
      }
    }
  );

  await updateSettings({ lastCleanupAt: Date.now() }, database);
  return {
    deletedConversations: preview.eligibleConversationIds.length,
    deletedSnapshots: preview.eligibleSnapshotIds.length,
  };
}

export async function findDuplicateConversations(
  database: MemoraDatabase = db
): Promise<Array<{ key: string; conversations: ConversationRecord[] }>> {
  const all = await database.conversations.toArray();
  const groups = new Map<string, ConversationRecord[]>();

  for (const conv of all) {
    const key = conv.externalConversationId
      ? `${conv.provider}:${conv.externalConversationId}`
      : `${conv.provider}:title:${conv.title.trim().toLowerCase()}`;
    const list = groups.get(key) ?? [];
    list.push(conv);
    groups.set(key, list);
  }

  return Array.from(groups.entries())
    .filter(([, list]) => list.length > 1)
    .map(([key, conversations]) => ({
      key,
      conversations: conversations.sort((a, b) => b.updatedAt - a.updatedAt),
    }));
}

/**
 * Deletes original messages for specified conversations while keeping structured memory snapshots.
 */
export async function stripOriginalMessagesKeepSummaries(
  conversationIds: string[],
  database: MemoraDatabase = db
): Promise<number> {
  if (conversationIds.length === 0) return 0;
  let deletedCount = 0;
  await database.transaction('rw', [database.messages, database.conversations], async () => {
    deletedCount = await database.messages.where('conversationId').anyOf(conversationIds).delete();
    await database.conversations.where('id').anyOf(conversationIds).modify({
      messageCount: 0,
      updatedAt: Date.now(),
    });
  });
  return deletedCount;
}
