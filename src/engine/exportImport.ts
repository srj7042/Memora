import JSZip from 'jszip';
import { db, generateId, measureUtf8Bytes, type MemoraDatabase } from '../db/database';
import type {
  ConversationRecord,
  MemorySnapshotRecord,
  MessageRecord,
  ProjectRecord,
} from '../db/types';
import { migrateMemoryPayload } from './memoryEngine';

export const EXPORT_ARCHIVE_VERSION = 1;

export interface MemoraArchive {
  archive_version: number;
  exported_at: string;
  projects: ProjectRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  memory_snapshots: MemorySnapshotRecord[];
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

export interface ImportResult {
  importedProjects: number;
  importedConversations: number;
  importedMessages: number;
  importedSnapshots: number;
  skippedDuplicates: number;
}

function isRecordObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export async function validateAndImportArchive(
  rawJson: string,
  database: MemoraDatabase = db
): Promise<ImportResult> {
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
    !Array.isArray(parsed.projects) ||
    !Array.isArray(parsed.conversations) ||
    !Array.isArray(parsed.messages) ||
    !Array.isArray(parsed.memory_snapshots)
  ) {
    throw new Error('Invalid Memora archive: missing required collections or archive_version.');
  }

  let importedProjects = 0;
  let importedConversations = 0;
  let importedMessages = 0;
  let importedSnapshots = 0;
  let skippedDuplicates = 0;

  await database.transaction(
    'rw',
    [database.projects, database.conversations, database.messages, database.memory_snapshots],
    async () => {
      for (const rawProj of parsed.projects as unknown[]) {
        if (!isRecordObject(rawProj) || typeof rawProj.id !== 'string' || typeof rawProj.name !== 'string') {
          throw new Error('Malformed project record in archive.');
        }
        const exists = await database.projects.get(rawProj.id);
        if (exists) {
          skippedDuplicates += 1;
        } else {
          await database.projects.add(rawProj as unknown as ProjectRecord);
          importedProjects += 1;
        }
      }

      for (const rawConv of parsed.conversations as unknown[]) {
        if (!isRecordObject(rawConv) || typeof rawConv.id !== 'string' || typeof rawConv.provider !== 'string') {
          throw new Error('Malformed conversation record in archive.');
        }
        const exists = await database.conversations.get(rawConv.id);
        if (exists) {
          skippedDuplicates += 1;
        } else {
          await database.conversations.add(rawConv as unknown as ConversationRecord);
          importedConversations += 1;
        }
      }

      for (const rawMsg of parsed.messages as unknown[]) {
        if (
          !isRecordObject(rawMsg) ||
          typeof rawMsg.id !== 'string' ||
          typeof rawMsg.conversationId !== 'string' ||
          typeof rawMsg.content !== 'string'
        ) {
          throw new Error('Malformed message record in archive.');
        }
        const exists = await database.messages.get(rawMsg.id);
        if (exists) {
          skippedDuplicates += 1;
        } else {
          await database.messages.add(rawMsg as unknown as MessageRecord);
          importedMessages += 1;
        }
      }

      for (const rawSnap of parsed.memory_snapshots as unknown[]) {
        if (
          !isRecordObject(rawSnap) ||
          typeof rawSnap.id !== 'string' ||
          !isRecordObject(rawSnap.payload)
        ) {
          throw new Error('Malformed memory snapshot record in archive.');
        }
        const exists = await database.memory_snapshots.get(rawSnap.id);
        if (exists) {
          skippedDuplicates += 1;
        } else {
          const migratedPayload = migrateMemoryPayload(rawSnap.payload);
          const snapRecord: MemorySnapshotRecord = {
            ...(rawSnap as unknown as MemorySnapshotRecord),
            payload: migratedPayload,
          };
          await database.memory_snapshots.add(snapRecord);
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
  };
}
