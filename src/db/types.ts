import type {
  AppSettings,
  MemoryMode,
  MemoryPackagePayload,
  MessageRole,
  ProviderId,
} from '../shared/types';

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationRecord {
  id: string;
  projectId: string | null;
  provider: ProviderId;
  externalConversationId: string | null;
  title: string;
  url: string;
  messageCount: number;
  pinned: boolean;
  archived: boolean;
  byteSize: number;
  lastCapturedAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  externalMessageId: string | null;
  contentHash: string;
  role: MessageRole;
  content: string;
  orderIndex: number;
  byteSize: number;
  timestamp: number | null;
  createdAt: number;
}

export interface MemorySnapshotRecord {
  id: string;
  schemaVersion: number;
  conversationId: string | null;
  projectId: string | null;
  mode: MemoryMode;
  sourceProvider: ProviderId;
  title: string;
  pinned: boolean;
  payload: MemoryPackagePayload;
  byteSize: number;
  createdAt: number;
  updatedAt: number;
}

export type AdapterStatus = 'ready' | 'pending_phase_2' | 'error';

export interface ProviderConnectionRecord {
  provider: ProviderId;
  displayName: string;
  supportedHostnames: string[];
  adapterStatus: AdapterStatus;
  lastSeenAt: number | null;
  lastError: string | null;
}

export interface SettingRecord {
  key: string;
  value: AppSettings;
  updatedAt: number;
}

export interface ExportMetadataRecord {
  id: string;
  format: 'json' | 'markdown' | 'zip';
  scope: 'conversation' | 'project' | 'full_archive';
  targetId: string | null;
  byteSize: number;
  createdAt: number;
}
