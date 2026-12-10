export type ProviderId =
  | 'chatgpt'
  | 'claude'
  | 'gemini'
  | 'perplexity'
  | 'grok'
  | 'copilot'
  | 'other';

export type MemoryMode = 'quick' | 'deep';

export type MessageRole = 'user' | 'assistant' | 'system';

export type RetentionPolicy =
  | 'keep_all'
  | '30_days'
  | '60_days'
  | '90_days'
  | '180_days'
  | 'custom';

export interface AppSettings {
  autoBackupEnabled: boolean;
  autoSummaryEnabled: boolean;
  defaultMemoryMode: MemoryMode;
  storageBudgetMb: number; // default 100 MB
  retentionPolicy: RetentionPolicy;
  customRetentionDays: number;
  autoCleanupEnabled: boolean;
  preservePinnedOnCleanup: boolean;
  redactSecretsOnTransfer: boolean;
  lastCleanupAt: number | null;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  autoBackupEnabled: true,
  autoSummaryEnabled: false,
  defaultMemoryMode: 'quick',
  storageBudgetMb: 100,
  retentionPolicy: 'keep_all',
  customRetentionDays: 90,
  autoCleanupEnabled: false,
  preservePinnedOnCleanup: true,
  redactSecretsOnTransfer: true,
  lastCleanupAt: null,
};

export interface MemoryPackagePayload {
  schema_version: number;
  project: string;
  source_provider: ProviderId;
  conversation_title: string;
  conversation_id: string | null;
  conversation_summary: string;
  project_context: string[];
  technical_decisions: Array<{ decision: string; reason?: string; confirmed: boolean }>;
  technical_stack: string[];
  completed_tasks: string[];
  pending_tasks: string[];
  known_bugs: Array<{ description: string; status: 'open' | 'resolved' | 'investigating' }>;
  constraints: string[];
  user_instructions: string[];
  code_references: string[];
  assumptions: string[];
  unresolved_questions: string[];
  last_discussed_topic: string;
  next_action: string;
  created_at: string;
  updated_at: string;
}

export interface StorageStats {
  totalBytes: number;
  conversationsBytes: number;
  messagesBytes: number;
  snapshotsBytes: number;
  projectsBytes: number;
  projectCount: number;
  conversationCount: number;
  messageCount: number;
  snapshotCount: number;
  budgetBytes: number;
  usageRatio: number;
  browserQuotaBytes: number | null;
  browserUsageBytes: number | null;
  lastCleanupAt: number | null;
}

export interface ActiveTabContext {
  tabId: number | null;
  url: string | null;
  provider: ProviderId | null;
  providerName: string | null;
  supported: boolean;
  adapterReady: boolean;
  conversationId: string | null;
  conversationTitle: string | null;
  messageCount: number;
  error: string | null;
}
