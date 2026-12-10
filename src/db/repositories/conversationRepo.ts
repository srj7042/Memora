import { db, type MemoraDatabase } from '../database';
import type { ConversationRecord, MemorySnapshotRecord, MessageRecord } from '../types';
import type { ProviderId } from '../../shared/types';

export interface ConversationQueryOptions {
  projectId?: string | null;
  provider?: ProviderId;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listConversations(
  options: ConversationQueryOptions = {},
  database: MemoraDatabase = db
): Promise<{ items: ConversationRecord[]; total: number }> {
  const { projectId, provider, search, limit = 50, offset = 0 } = options;

  let collection = database.conversations.orderBy('updatedAt').reverse();
  let items = await collection.toArray();

  if (projectId !== undefined) {
    items = items.filter((c) => c.projectId === projectId);
  }
  if (provider) {
    items = items.filter((c) => c.provider === provider);
  }
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    items = items.filter((c) => c.title.toLowerCase().includes(q));
  }

  const total = items.length;
  const paged = items.slice(offset, offset + limit);
  return { items: paged, total };
}

export async function getConversationMessages(
  conversationId: string,
  database: MemoraDatabase = db
): Promise<MessageRecord[]> {
  return database.messages
    .where('[conversationId+orderIndex]')
    .between([conversationId, -Infinity], [conversationId, Infinity])
    .toArray();
}

export async function listRecentSnapshots(
  limit = 10,
  database: MemoraDatabase = db
): Promise<MemorySnapshotRecord[]> {
  return database.memory_snapshots.orderBy('createdAt').reverse().limit(limit).toArray();
}

export async function deleteConversation(
  conversationId: string,
  database: MemoraDatabase = db
): Promise<void> {
  await database.transaction(
    'rw',
    [database.conversations, database.messages, database.memory_snapshots],
    async () => {
      await database.messages.where('conversationId').equals(conversationId).delete();
      await database.memory_snapshots.where('conversationId').equals(conversationId).delete();
      await database.conversations.delete(conversationId);
    }
  );
}

export async function deleteConversationsBulk(
  conversationIds: string[],
  database: MemoraDatabase = db
): Promise<void> {
  if (conversationIds.length === 0) return;
  await database.transaction(
    'rw',
    [database.conversations, database.messages, database.memory_snapshots],
    async () => {
      await database.messages.where('conversationId').anyOf(conversationIds).delete();
      await database.memory_snapshots.where('conversationId').anyOf(conversationIds).delete();
      await database.conversations.bulkDelete(conversationIds);
    }
  );
}

export async function assignConversationToProject(
  conversationId: string,
  projectId: string | null,
  database: MemoraDatabase = db
): Promise<void> {
  await database.transaction('rw', [database.conversations, database.memory_snapshots], async () => {
    await database.conversations.update(conversationId, { projectId, updatedAt: Date.now() });
    await database.memory_snapshots.where('conversationId').equals(conversationId).modify({ projectId });
  });
}
