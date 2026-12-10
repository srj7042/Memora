import { buildMemoryPackage, CURRENT_MEMORY_SCHEMA_VERSION } from '../../engine/memoryEngine';
import type { MemoryMode } from '../../shared/types';
import { db, generateId, measureUtf8Bytes, type MemoraDatabase } from '../database';
import type { ConversationRecord, MemorySnapshotRecord } from '../types';
import { getConversationMessages } from './conversationRepo';
import { getSettings } from './settingsRepo';

export async function createMemorySnapshotFromConversation(
  conversation: ConversationRecord,
  mode: MemoryMode,
  database: MemoraDatabase = db
): Promise<MemorySnapshotRecord> {
  const [messages, settings, project] = await Promise.all([
    getConversationMessages(conversation.id, database),
    getSettings(database),
    conversation.projectId ? database.projects.get(conversation.projectId) : Promise.resolve(undefined),
  ]);

  const payload = buildMemoryPackage({
    projectName: project?.name ?? 'Unassigned',
    sourceProvider: conversation.provider,
    conversationTitle: conversation.title,
    conversationId: conversation.externalConversationId ?? conversation.id,
    messages,
    mode,
    redactSecretsOnTransfer: settings.redactSecretsOnTransfer,
  });

  const now = Date.now();
  const snapshot: MemorySnapshotRecord = {
    id: generateId(),
    schemaVersion: CURRENT_MEMORY_SCHEMA_VERSION,
    conversationId: conversation.id,
    projectId: conversation.projectId,
    mode,
    sourceProvider: conversation.provider,
    title: conversation.title,
    pinned: false,
    payload,
    byteSize: 0,
    createdAt: now,
    updatedAt: now,
  };
  snapshot.byteSize = measureUtf8Bytes(snapshot);

  await database.memory_snapshots.add(snapshot);
  return snapshot;
}

export async function toggleSnapshotPin(
  id: string,
  database: MemoraDatabase = db
): Promise<MemorySnapshotRecord | undefined> {
  const existing = await database.memory_snapshots.get(id);
  if (!existing) return undefined;
  const updated: MemorySnapshotRecord = {
    ...existing,
    pinned: !existing.pinned,
    updatedAt: Date.now(),
  };
  await database.memory_snapshots.put(updated);
  return updated;
}

export async function deleteSnapshot(id: string, database: MemoraDatabase = db): Promise<void> {
  await database.memory_snapshots.delete(id);
}
