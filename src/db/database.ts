import Dexie, { type Table } from 'dexie';
import type {
  ConversationRecord,
  ExportMetadataRecord,
  MemorySnapshotRecord,
  MessageRecord,
  ProjectRecord,
  ProviderConnectionRecord,
  SettingRecord,
} from './types';

export const CURRENT_DB_SCHEMA_VERSION = 1;

export class MemoraDatabase extends Dexie {
  projects!: Table<ProjectRecord, string>;
  conversations!: Table<ConversationRecord, string>;
  messages!: Table<MessageRecord, string>;
  memory_snapshots!: Table<MemorySnapshotRecord, string>;
  provider_connections!: Table<ProviderConnectionRecord, string>;
  settings!: Table<SettingRecord, string>;
  exports_metadata!: Table<ExportMetadataRecord, string>;

  constructor(name = 'MemoraAIDatabase') {
    super(name);

    this.version(1).stores({
      projects: 'id, name, pinned, createdAt, updatedAt',
      conversations:
        'id, projectId, provider, externalConversationId, title, pinned, archived, lastCapturedAt, createdAt, updatedAt, [provider+externalConversationId]',
      messages: 'id, conversationId, contentHash, orderIndex, createdAt, [conversationId+orderIndex]',
      memory_snapshots: 'id, conversationId, projectId, mode, sourceProvider, pinned, createdAt, updatedAt',
      provider_connections: 'provider, adapterStatus, lastSeenAt',
      settings: 'key, updatedAt',
      exports_metadata: 'id, format, scope, targetId, createdAt',
    });
  }
}

export const db = new MemoraDatabase();

export function measureUtf8Bytes(value: unknown): number {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return new TextEncoder().encode(serialized).byteLength;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function seedDefaultProvidersIfEmpty(database: MemoraDatabase = db): Promise<void> {
  const count = await database.provider_connections.count();
  if (count > 0) return;

  const defaults: ProviderConnectionRecord[] = [
    {
      provider: 'chatgpt',
      displayName: 'ChatGPT',
      supportedHostnames: ['chatgpt.com', 'chat.openai.com'],
      adapterStatus: 'ready',
      lastSeenAt: null,
      lastError: null,
    },
    {
      provider: 'claude',
      displayName: 'Claude',
      supportedHostnames: ['claude.ai'],
      adapterStatus: 'ready',
      lastSeenAt: null,
      lastError: null,
    },
    {
      provider: 'gemini',
      displayName: 'Gemini',
      supportedHostnames: ['gemini.google.com'],
      adapterStatus: 'ready',
      lastSeenAt: null,
      lastError: null,
    },
  ];

  await database.provider_connections.bulkPut(defaults);
}
