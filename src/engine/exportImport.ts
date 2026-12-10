import JSZip from 'jszip';
import { db, generateId, measureUtf8Bytes, type MemoraDatabase } from '../db/database';
import type {
  ConversationRecord,
  MemorySnapshotRecord,
  MessageRecord,
  ProjectRecord,
} from '../db/types';
import type { MemoryMode, MessageRole, ProviderId } from '../shared/types';
import { migrateMemoryPayload } from './memoryEngine';

export const EXPORT_ARCHIVE_VERSION = 1;
export const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_ZIP_ENTRIES = 5_000;
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_PROJECTS_PER_ARCHIVE = 10_000;
export const MAX_CONVERSATIONS_PER_ARCHIVE = 25_000;
export const MAX_MESSAGES_PER_ARCHIVE = 250_000;
export const MAX_SNAPSHOTS_PER_ARCHIVE = 50_000;

const KNOWN_PROVIDERS = new Set<ProviderId>([
  'chatgpt',
  'claude',
  'gemini',
  'perplexity',
  'grok',
  'copilot',
  'other',
]);
const KNOWN_ROLES = new Set<MessageRole>(['user', 'assistant', 'system']);
const KNOWN_MODES = new Set<MemoryMode>(['quick', 'deep']);

export interface MemoraArchive {
  archive_version: number;
  exported_at: string;
  projects: ProjectRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  memory_snapshots: MemorySnapshotRecord[];
}

export interface ImportOptions {
  replaceExisting?: boolean;
}

export interface ImportResult {
  importedProjects: number;
  importedConversations: number;
  importedMessages: number;
  importedSnapshots: number;
  skippedDuplicates: number;
  skippedInvalid: number;
}

async function recordExportMetadata(
  format: 'json' | 'markdown' | 'zip',
  scope: 'conversation' | 'project' | 'full_archive',
  targetId: string | null,
  byteSize: number,
  database: MemoraDatabase
): Promise<void> {
  await database.exports_metadata.add({
    id: generateId(),
    format,
    scope,
    targetId,
    byteSize,
    createdAt: Date.now(),
  });
}

export async function exportConversationJson(
  conversationId: string,
  database: MemoraDatabase = db
): Promise<string> {
  const conversation = await database.conversations.get(conversationId);
  if (!conversation) {
    throw new Error('Conversation not found.');
  }
  const [messages, snapshots, project] = await Promise.all([
    database.messages.where('conversationId').equals(conversationId).toArray(),
    database.memory_snapshots.where('conversationId').equals(conversationId).toArray(),
    conversation.projectId ? database.projects.get(conversation.projectId) : Promise.resolve(undefined),
  ]);

  const archive: MemoraArchive = {
    archive_version: EXPORT_ARCHIVE_VERSION,
    exported_at: new Date().toISOString(),
    projects: project ? [project] : [],
    conversations: [conversation],
    messages,
    memory_snapshots: snapshots,
  };

  const json = JSON.stringify(archive, null, 2);
  await recordExportMetadata('json', 'conversation', conversationId, measureUtf8Bytes(json), database);
  return json;
}

export async function exportProjectJson(
  projectId: string,
  database: MemoraDatabase = db
): Promise<string> {
  const project = await database.projects.get(projectId);
  if (!project) {
    throw new Error('Project not found.');
  }
  const conversations = await database.conversations.where('projectId').equals(projectId).toArray();
  const convIds = conversations.map((c) => c.id);
  const [messages, snapshots] = await Promise.all([
    convIds.length > 0
      ? database.messages.where('conversationId').anyOf(convIds).toArray()
      : Promise.resolve([]),
    database.memory_snapshots.where('projectId').equals(projectId).toArray(),
  ]);

  const archive: MemoraArchive = {
    archive_version: EXPORT_ARCHIVE_VERSION,
    exported_at: new Date().toISOString(),
    projects: [project],
    conversations,
    messages,
    memory_snapshots: snapshots,
  };

  const json = JSON.stringify(archive, null, 2);
  await recordExportMetadata('json', 'project', projectId, measureUtf8Bytes(json), database);
  return json;
}

export async function exportSummariesMarkdown(database: MemoraDatabase = db): Promise<string> {
  const snapshots = await database.memory_snapshots.orderBy('createdAt').reverse().toArray();
  const lines: string[] = [
    '# Memora AI — Memory Summaries',
    '',
    `Exported at: ${new Date().toISOString()}`,
    `Total snapshots: ${snapshots.length}`,
    '',
  ];

  for (const snap of snapshots) {
    const p = snap.payload;
    lines.push(`## ${snap.title} (${snap.mode.toUpperCase()})`);
    lines.push(`- **Project**: ${p.project}`);
    lines.push(`- **Provider**: ${snap.sourceProvider}`);
    lines.push(`- **Created**: ${new Date(snap.createdAt).toISOString()}`);
    lines.push(`- **Summary**: ${p.conversation_summary}`);
    if (p.next_action) {
      lines.push(`- **Next Action**: ${p.next_action}`);
    }
    lines.push('');
  }

  const md = lines.join('\n');
  await recordExportMetadata('markdown', 'full_archive', null, measureUtf8Bytes(md), database);
  return md;
}

export async function exportFullArchiveZip(database: MemoraDatabase = db): Promise<Blob> {
  const [projects, conversations, messages, snapshots] = await Promise.all([
    database.projects.toArray(),
    database.conversations.toArray(),
    database.messages.toArray(),
    database.memory_snapshots.toArray(),
  ]);

  const archive: MemoraArchive = {
    archive_version: EXPORT_ARCHIVE_VERSION,
    exported_at: new Date().toISOString(),
    projects,
    conversations,
    messages,
    memory_snapshots: snapshots,
  };

  const zip = new JSZip();
  zip.file('memora-archive.json', JSON.stringify(archive, null, 2));
  zip.file('summaries.md', await exportSummariesMarkdown(database));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  await recordExportMetadata('zip', 'full_archive', null, blob.size, database);
  return blob;
}

function isRecordObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asBoundedString(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function asSaneTimestamp(val: unknown, fallback: number): number | null {
  if (val === undefined) return fallback;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const maxFuture = Date.now() + 365 * 24 * 60 * 60 * 1000;
  if (val < 0 || val > maxFuture) return null;
  return val;
}

function asNonNegativeInt(val: unknown, fallback: number): number | null {
  if (val === undefined) return fallback;
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return null;
  return Math.floor(val);
}

export function sanitizeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  if (rawUrl.length > 2048) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function sanitizeProjectRecord(raw: unknown): ProjectRecord | null {
  if (!isRecordObject(raw)) return null;
  const id = asBoundedString(raw.id, 128)?.trim();
  const name = asBoundedString(raw.name, 300)?.trim();
  if (!id || !name) return null;

  const now = Date.now();
  const createdAt = asSaneTimestamp(raw.createdAt, now);
  const updatedAt = asSaneTimestamp(raw.updatedAt, createdAt ?? now);
  if (createdAt === null || updatedAt === null) return null;

  return {
    id,
    name,
    description: asBoundedString(raw.description, 2000) ?? '',
    pinned: typeof raw.pinned === 'boolean' ? raw.pinned : false,
    createdAt,
    updatedAt,
  };
}

function sanitizeConversationRecord(raw: unknown): ConversationRecord | null {
  if (!isRecordObject(raw)) return null;
  const id = asBoundedString(raw.id, 128)?.trim();
  const provider = raw.provider;
  if (!id || typeof provider !== 'string' || !KNOWN_PROVIDERS.has(provider as ProviderId)) {
    return null;
  }

  const now = Date.now();
  const createdAt = asSaneTimestamp(raw.createdAt, now);
  const updatedAt = asSaneTimestamp(raw.updatedAt, createdAt ?? now);
  const lastCapturedAt = asSaneTimestamp(raw.lastCapturedAt, updatedAt ?? now);
  const messageCount = asNonNegativeInt(raw.messageCount, 0);
  const byteSize = asNonNegativeInt(raw.byteSize, 0);
  if (
    createdAt === null ||
    updatedAt === null ||
    lastCapturedAt === null ||
    messageCount === null ||
    byteSize === null
  ) {
    return null;
  }

  const projectId =
    raw.projectId === null || raw.projectId === undefined
      ? null
      : (asBoundedString(raw.projectId, 128)?.trim() ?? null);

  const externalConversationId =
    raw.externalConversationId === null || raw.externalConversationId === undefined
      ? null
      : (asBoundedString(raw.externalConversationId, 256)?.trim() ?? null);

  const record: ConversationRecord = {
    id,
    projectId,
    provider: provider as ProviderId,
    externalConversationId,
    title: asBoundedString(raw.title, 500)?.trim() || 'Untitled Conversation',
    url: sanitizeHttpUrl(raw.url) ?? '',
    messageCount,
    pinned: typeof raw.pinned === 'boolean' ? raw.pinned : false,
    archived: typeof raw.archived === 'boolean' ? raw.archived : false,
    byteSize,
    lastCapturedAt,
    createdAt,
    updatedAt,
  };
  if (record.byteSize === 0) {
    record.byteSize = measureUtf8Bytes(record);
  }
  return record;
}

function sanitizeMessageRecord(raw: unknown): MessageRecord | null {
  if (!isRecordObject(raw)) return null;
  const id = asBoundedString(raw.id, 128)?.trim();
  const conversationId = asBoundedString(raw.conversationId, 128)?.trim();
  const content = asBoundedString(raw.content, 1_000_000);
  const role = raw.role;
  if (
    !id ||
    !conversationId ||
    content === null ||
    typeof role !== 'string' ||
    !KNOWN_ROLES.has(role as MessageRole)
  ) {
    return null;
  }

  const now = Date.now();
  const createdAt = asSaneTimestamp(raw.createdAt, now);
  const parsedTimestamp =
    raw.timestamp === null || raw.timestamp === undefined
      ? null
      : asSaneTimestamp(raw.timestamp, now);
  const hasInvalidTimestamp =
    raw.timestamp !== null && raw.timestamp !== undefined && parsedTimestamp === null;
  const orderIndex = asNonNegativeInt(raw.orderIndex, 0);
  const byteSize = asNonNegativeInt(raw.byteSize, measureUtf8Bytes(content));
  if (createdAt === null || hasInvalidTimestamp || orderIndex === null || byteSize === null) {
    return null;
  }

  const externalMessageId =
    raw.externalMessageId === null || raw.externalMessageId === undefined
      ? null
      : (asBoundedString(raw.externalMessageId, 256)?.trim() ?? null);

  return {
    id,
    conversationId,
    externalMessageId,
    contentHash: asBoundedString(raw.contentHash, 128) ?? '',
    role: role as MessageRole,
    content,
    orderIndex,
    byteSize,
    timestamp: parsedTimestamp,
    createdAt,
  };
}

function sanitizeSnapshotRecord(raw: unknown): MemorySnapshotRecord | null {
  if (!isRecordObject(raw) || !isRecordObject(raw.payload)) return null;
  const id = asBoundedString(raw.id, 128)?.trim();
  const sourceProvider = raw.sourceProvider;
  const mode = raw.mode;
  if (
    !id ||
    typeof sourceProvider !== 'string' ||
    !KNOWN_PROVIDERS.has(sourceProvider as ProviderId) ||
    typeof mode !== 'string' ||
    !KNOWN_MODES.has(mode as MemoryMode)
  ) {
    return null;
  }

  const now = Date.now();
  const createdAt = asSaneTimestamp(raw.createdAt, now);
  const updatedAt = asSaneTimestamp(raw.updatedAt, createdAt ?? now);
  const schemaVersion = asNonNegativeInt(raw.schemaVersion, 1);
  if (createdAt === null || updatedAt === null || schemaVersion === null) {
    return null;
  }

  const migratedPayload = migrateMemoryPayload({
    ...raw.payload,
    schema_version: 0, // force explicit whitelist normalization
  });

  const conversationId =
    raw.conversationId === null || raw.conversationId === undefined
      ? null
      : (asBoundedString(raw.conversationId, 128)?.trim() ?? null);

  const projectId =
    raw.projectId === null || raw.projectId === undefined
      ? null
      : (asBoundedString(raw.projectId, 128)?.trim() ?? null);

  const record: MemorySnapshotRecord = {
    id,
    schemaVersion: migratedPayload.schema_version,
    conversationId,
    projectId,
    mode: mode as MemoryMode,
    sourceProvider: sourceProvider as ProviderId,
    title: asBoundedString(raw.title, 500)?.trim() || migratedPayload.conversation_title,
    pinned: typeof raw.pinned === 'boolean' ? raw.pinned : false,
    payload: migratedPayload,
    byteSize: 0,
    createdAt,
    updatedAt,
  };
  record.byteSize = asNonNegativeInt(raw.byteSize, measureUtf8Bytes(record)) ?? measureUtf8Bytes(record);
  return record;
}

export async function validateAndImportArchive(
  rawJson: string,
  database: MemoraDatabase = db,
  options: ImportOptions = {}
): Promise<ImportResult> {
  if (measureUtf8Bytes(rawJson) > MAX_ARCHIVE_BYTES) {
    throw new Error('Archive exceeds maximum allowed size of 100 MB.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Could not parse archive.');
  }

  if (!isRecordObject(parsed)) {
    throw new Error('Invalid Memora archive format: expected a JSON object.');
  }

  if (
    typeof parsed.archive_version !== 'number' ||
    !Number.isFinite(parsed.archive_version) ||
    !Array.isArray(parsed.projects) ||
    !Array.isArray(parsed.conversations) ||
    !Array.isArray(parsed.messages) ||
    !Array.isArray(parsed.memory_snapshots)
  ) {
    throw new Error('Invalid Memora archive: missing required collections or archive_version.');
  }

  if (
    parsed.projects.length > MAX_PROJECTS_PER_ARCHIVE ||
    parsed.conversations.length > MAX_CONVERSATIONS_PER_ARCHIVE ||
    parsed.messages.length > MAX_MESSAGES_PER_ARCHIVE ||
    parsed.memory_snapshots.length > MAX_SNAPSHOTS_PER_ARCHIVE
  ) {
    throw new Error('Archive exceeds maximum allowed entry count limits.');
  }

  const replaceExisting = options.replaceExisting === true;
  let importedProjects = 0;
  let importedConversations = 0;
  let importedMessages = 0;
  let importedSnapshots = 0;
  let skippedDuplicates = 0;
  let skippedInvalid = 0;

  await database.transaction(
    'rw',
    [database.projects, database.conversations, database.messages, database.memory_snapshots],
    async () => {
      for (const rawProj of parsed.projects as unknown[]) {
        const clean = sanitizeProjectRecord(rawProj);
        if (!clean) {
          skippedInvalid += 1;
          continue;
        }
        const exists = await database.projects.get(clean.id);
        if (exists && !replaceExisting) {
          skippedDuplicates += 1;
        } else {
          await database.projects.put(clean);
          importedProjects += 1;
        }
      }

      for (const rawConv of parsed.conversations as unknown[]) {
        const clean = sanitizeConversationRecord(rawConv);
        if (!clean) {
          skippedInvalid += 1;
          continue;
        }
        const exists = await database.conversations.get(clean.id);
        if (exists && !replaceExisting) {
          skippedDuplicates += 1;
        } else {
          await database.conversations.put(clean);
          importedConversations += 1;
        }
      }

      for (const rawMsg of parsed.messages as unknown[]) {
        const clean = sanitizeMessageRecord(rawMsg);
        if (!clean) {
          skippedInvalid += 1;
          continue;
        }
        const exists = await database.messages.get(clean.id);
        if (exists && !replaceExisting) {
          skippedDuplicates += 1;
        } else {
          await database.messages.put(clean);
          importedMessages += 1;
        }
      }

      for (const rawSnap of parsed.memory_snapshots as unknown[]) {
        const clean = sanitizeSnapshotRecord(rawSnap);
        if (!clean) {
          skippedInvalid += 1;
          continue;
        }
        const exists = await database.memory_snapshots.get(clean.id);
        if (exists && !replaceExisting) {
          skippedDuplicates += 1;
        } else {
          await database.memory_snapshots.put(clean);
          importedSnapshots += 1;
        }
      }
    }
  );

  return {
    importedProjects,
    importedConversations,
    importedMessages,
    importedSnapshots,
    skippedDuplicates,
    skippedInvalid,
  };
}

const EXPECTED_ZIP_ARCHIVE_FILE = 'memora-archive.json';

interface ZipEntryInternalData {
  _data?: {
    uncompressedSize?: number;
  };
}

export async function importArchiveFromZip(
  zipInput: ArrayBuffer | Blob | Uint8Array,
  database: MemoraDatabase = db,
  options: ImportOptions = {}
): Promise<ImportResult> {
  const zip = await JSZip.loadAsync(zipInput);
  const entryNames = Object.keys(zip.files);

  if (entryNames.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive contains too many entries (max ${MAX_ZIP_ENTRIES}).`);
  }

  let totalUncompressedBytes = 0;
  let archiveEntry: JSZip.JSZipObject | null = null;

  for (const name of entryNames) {
    if (name.includes('..') || name.startsWith('/') || name.includes('\\')) {
      continue; // Ignore unsafe paths
    }
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;

    const internal = entry as unknown as ZipEntryInternalData;
    const declaredSize = internal._data?.uncompressedSize;
    if (typeof declaredSize === 'number' && Number.isFinite(declaredSize)) {
      if (declaredSize > MAX_ARCHIVE_BYTES) {
        throw new Error('ZIP entry exceeds maximum allowed uncompressed size (100 MB).');
      }
      totalUncompressedBytes += declaredSize;
      if (totalUncompressedBytes > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('ZIP archive exceeds maximum total uncompressed size (200 MB).');
      }
    }

    if (name === EXPECTED_ZIP_ARCHIVE_FILE) {
      archiveEntry = entry;
    }
  }

  if (!archiveEntry) {
    throw new Error(`ZIP archive does not contain "${EXPECTED_ZIP_ARCHIVE_FILE}".`);
  }

  const bytes = await archiveEntry.async('uint8array');
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
    throw new Error('Extracted archive exceeds maximum allowed size of 100 MB.');
  }

  const rawJson = new TextDecoder().decode(bytes);
  return validateAndImportArchive(rawJson, database, options);
}
