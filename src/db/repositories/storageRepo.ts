import { db, measureUtf8Bytes, type MemoraDatabase } from '../database';
import type { StorageStats } from '../../shared/types';
import { getSettings } from './settingsRepo';

export async function calculateStorageStats(database: MemoraDatabase = db): Promise<StorageStats> {
  const [projects, conversations, messages, snapshots, settings] = await Promise.all([
    database.projects.toArray(),
    database.conversations.toArray(),
    database.messages.toArray(),
    database.memory_snapshots.toArray(),
    getSettings(database),
  ]);

  let projectsBytes = 0;
  for (const p of projects) {
    projectsBytes += measureUtf8Bytes(p);
  }

  let conversationsBytes = 0;
  for (const c of conversations) {
    conversationsBytes += c.byteSize || measureUtf8Bytes(c);
  }

  let messagesBytes = 0;
  for (const m of messages) {
    messagesBytes += m.byteSize || measureUtf8Bytes(m);
  }

  let snapshotsBytes = 0;
  for (const s of snapshots) {
    snapshotsBytes += s.byteSize || measureUtf8Bytes(s);
  }

  const totalBytes = projectsBytes + conversationsBytes + messagesBytes + snapshotsBytes;
  const budgetBytes = Math.max(1, settings.storageBudgetMb) * 1024 * 1024;
  const usageRatio = totalBytes / budgetBytes;

  let browserQuotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      browserQuotaBytes = estimate.quota ?? null;
      browserUsageBytes = estimate.usage ?? null;
    } catch {
      // Ignore if unsupported in environment
    }
  }

  return {
    totalBytes,
    conversationsBytes,
    messagesBytes,
    snapshotsBytes,
    projectsBytes,
    projectCount: projects.length,
    conversationCount: conversations.length,
    messageCount: messages.length,
    snapshotCount: snapshots.length,
    budgetBytes,
    usageRatio,
    browserQuotaBytes,
    browserUsageBytes,
    lastCleanupAt: settings.lastCleanupAt,
  };
}

export async function clearAllStoredData(database: MemoraDatabase = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.projects,
      database.conversations,
      database.messages,
      database.memory_snapshots,
      database.exports_metadata,
    ],
    async () => {
      await database.projects.clear();
      await database.conversations.clear();
      await database.messages.clear();
      await database.memory_snapshots.clear();
      await database.exports_metadata.clear();
    }
  );
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / 1024 ** idx;
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}
