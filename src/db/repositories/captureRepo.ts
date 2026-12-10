import type { ExtractedMessage } from '../../adapters/types';
import { hashMessageContent } from '../../adapters/domUtils';
import type { ProviderId } from '../../shared/types';
import { db, generateId, measureUtf8Bytes, type MemoraDatabase } from '../database';
import type { ConversationRecord, MessageRecord } from '../types';
import { getSettings } from './settingsRepo';
import { calculateStorageStats } from './storageRepo';

export interface CaptureConversationInput {
  provider: ProviderId;
  externalConversationId: string | null;
  title: string;
  url: string;
  messages: ExtractedMessage[];
  projectId?: string | null;
  isAutoBackup?: boolean;
}

export interface CaptureConversationResult {
  skipped: boolean;
  reason?: string;
  conversation: ConversationRecord | null;
  addedMessages: number;
  updatedMessages: number;
}

export async function upsertCapturedConversation(
  input: CaptureConversationInput,
  database: MemoraDatabase = db
): Promise<CaptureConversationResult> {
  if (input.messages.length === 0) {
    return {
      skipped: true,
      reason: 'CONVERSATION_EMPTY',
      conversation: null,
      addedMessages: 0,
      updatedMessages: 0,
    };
  }

  if (input.isAutoBackup) {
    const settings = await getSettings(database);
    if (!settings.autoBackupEnabled) {
      return {
        skipped: true,
        reason: 'AUTO_BACKUP_DISABLED',
        conversation: null,
        addedMessages: 0,
        updatedMessages: 0,
      };
    }

    const stats = await calculateStorageStats(database);
    if (stats.totalBytes >= stats.budgetBytes) {
      return {
        skipped: true,
        reason: 'STORAGE_BUDGET_EXCEEDED',
        conversation: null,
        addedMessages: 0,
        updatedMessages: 0,
      };
    }
  }

  const now = Date.now();
  let addedMessages = 0;
  let updatedMessages = 0;
  let savedConversation: ConversationRecord | null = null;

  await database.transaction(
    'rw',
    [database.conversations, database.messages],
    async () => {
      let existingConv: ConversationRecord | undefined;
      if (input.externalConversationId) {
        existingConv = await database.conversations
          .where('[provider+externalConversationId]')
          .equals([input.provider, input.externalConversationId])
          .first();
      }
      if (!existingConv && input.url) {
        existingConv = await database.conversations
          .where('provider')
          .equals(input.provider)
          .filter((c) => c.url === input.url)
          .first();
      }

      const conversationId = existingConv?.id ?? generateId();
      const existingMsgs = existingConv
        ? await database.messages.where('conversationId').equals(conversationId).toArray()
        : [];

      const byExternalId = new Map<string, MessageRecord>();
      const byOrderIndex = new Map<number, MessageRecord>();
      const existingHashes = new Set<string>();

      for (const msg of existingMsgs) {
        if (msg.externalMessageId) {
          byExternalId.set(msg.externalMessageId, msg);
        }
        byOrderIndex.set(msg.orderIndex, msg);
        existingHashes.add(msg.contentHash);
      }

      const toPut: MessageRecord[] = [];
      let totalMsgCount = existingMsgs.length;

      for (const incoming of input.messages) {
        const hash = hashMessageContent(incoming.role, incoming.content);
        const byExt = incoming.externalMessageId
          ? byExternalId.get(incoming.externalMessageId)
          : undefined;
        const byIdx = byOrderIndex.get(incoming.orderIndex);
        const matched = byExt ?? (byIdx && byIdx.role === incoming.role ? byIdx : undefined);

        if (matched) {
          if (matched.contentHash !== hash || matched.orderIndex !== incoming.orderIndex) {
            const updated: MessageRecord = {
              ...matched,
              content: incoming.content,
              contentHash: hash,
              orderIndex: incoming.orderIndex,
              byteSize: measureUtf8Bytes(incoming.content),
              timestamp: incoming.timestamp ?? matched.timestamp,
            };
            toPut.push(updated);
            updatedMessages += 1;
          }
          continue;
        }

        if (existingHashes.has(hash)) {
          continue;
        }

        const created: MessageRecord = {
          id: generateId(),
          conversationId,
          externalMessageId: incoming.externalMessageId,
          contentHash: hash,
          role: incoming.role,
          content: incoming.content,
          orderIndex: incoming.orderIndex,
          byteSize: measureUtf8Bytes(incoming.content),
          timestamp: incoming.timestamp,
          createdAt: now,
        };
        toPut.push(created);
        existingHashes.add(hash);
        addedMessages += 1;
        totalMsgCount += 1;
      }

      if (toPut.length > 0) {
        await database.messages.bulkPut(toPut);
      }

      const convDraft: ConversationRecord = {
        id: conversationId,
        projectId: input.projectId !== undefined ? input.projectId : (existingConv?.projectId ?? null),
        provider: input.provider,
        externalConversationId:
          input.externalConversationId ?? existingConv?.externalConversationId ?? null,
        title: input.title || existingConv?.title || 'Untitled Conversation',
        url: input.url || existingConv?.url || '',
        messageCount: totalMsgCount,
        pinned: existingConv?.pinned ?? false,
        archived: existingConv?.archived ?? false,
        byteSize: 0,
        lastCapturedAt: now,
        createdAt: existingConv?.createdAt ?? now,
        updatedAt: now,
      };
      convDraft.byteSize = measureUtf8Bytes(convDraft);
      await database.conversations.put(convDraft);
      savedConversation = convDraft;
    }
  );

  return {
    skipped: false,
    conversation: savedConversation,
    addedMessages,
    updatedMessages,
  };
}
