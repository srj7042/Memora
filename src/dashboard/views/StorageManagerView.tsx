import React, { useEffect, useRef, useState } from 'react';
import {
  HardDrive,
  AlertTriangle,
  Trash2,
  Download,
  Upload,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  deleteConversationsByProvider,
  deleteConversationsOlderThan,
  executeRetentionCleanup,
  findDuplicateConversations,
  previewRetentionCleanup,
  type RetentionPreview,
} from '../../db/repositories/cleanupRepo';
import { updateSettings } from '../../db/repositories/settingsRepo';
import {
  calculateStorageStats,
  clearAllStoredData,
  formatBytes,
} from '../../db/repositories/storageRepo';
import {
  exportFullArchiveZip,
  exportSummariesMarkdown,
  importArchiveFromZip,
  validateAndImportArchive,
} from '../../engine/exportImport';
import type { ProviderId, StorageStats } from '../../shared/types';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function StorageManagerView(): React.JSX.Element {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [retentionPreview, setRetentionPreview] = useState<RetentionPreview | null>(null);
  const [duplicateGroups, setDuplicateGroups] = useState<number>(0);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('chatgpt');
  const [cutoffDate, setCutoffDate] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function refresh() {
    const [s, preview, dups] = await Promise.all([
      calculateStorageStats(db),
      previewRetentionCleanup(db),
      findDuplicateConversations(db),
    ]);
    setStats(s);
    setRetentionPreview(preview);
    setDuplicateGroups(dups.length);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleBudgetChange(mb: number) {
    await updateSettings({ storageBudgetMb: mb }, db);
    await refresh();
  }

  async function handleRunRetentionCleanup() {
    const res = await executeRetentionCleanup(db);
    setStatus(
      `Retention cleanup removed ${res.deletedConversations} conversations and ${res.deletedSnapshots} snapshots.`
    );
    await refresh();
  }

  async function handleDeleteByProvider() {
    const count = await deleteConversationsByProvider(selectedProvider, db);
    setStatus(`Deleted ${count} conversations from ${selectedProvider}.`);
    await refresh();
  }

  async function handleDeleteOlderThan() {
    if (!cutoffDate) return;
    const ms = new Date(cutoffDate).getTime();
    if (Number.isNaN(ms)) return;
    const count = await deleteConversationsOlderThan(ms, true, db);
    setStatus(`Deleted ${count} unpinned conversations older than ${cutoffDate}.`);
    await refresh();
  }

  async function handleExportZip() {
    const blob = await exportFullArchiveZip(db);
    triggerDownload(blob, `memora-archive-${new Date().toISOString().slice(0, 10)}.zip`);
    setStatus('Exported complete Memora AI archive as ZIP.');
  }

  async function handleExportMarkdown() {
    const md = await exportSummariesMarkdown(db);
    triggerDownload(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      `memora-summaries-${new Date().toISOString().slice(0, 10)}.md`
    );
    setStatus('Exported memory summaries as Markdown.');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = file.name.toLowerCase().endsWith('.zip')
        ? await importArchiveFromZip(await file.arrayBuffer(), db)
        : await validateAndImportArchive(await file.text(), db);
      setStatus(
        `Imported ${res.importedProjects} projects, ${res.importedConversations} conversations, ${res.importedMessages} messages, ${res.importedSnapshots} snapshots (${res.skippedDuplicates} duplicates skipped, ${res.skippedInvalid} invalid skipped).`
      );
      await refresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to import archive.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleClearAll() {
    await clearAllStoredData(db);
    setConfirmClear(false);
    setStatus('All local conversations, projects, messages, and snapshots have been deleted.');
    await refresh();
  }

  const usagePercent = stats ? Math.min(100, Math.round(stats.usageRatio * 100)) : 0;
  const isWarning80 = stats ? stats.usageRatio >= 0.8 && stats.usageRatio < 0.95 : false;
  const isWarning95 = stats ? stats.usageRatio >= 0.95 : false;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Storage Manager</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Real-time IndexedDB storage breakdown, retention cleanup, export/import, and deletion.
        </p>
      </div>

      {isWarning95 && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/40 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="text-xs text-red-100">
            Storage usage has reached 95%+ of your configured budget. Export or delete old
            conversations to resume automatic backup.
          </div>
        </div>
      )}

      {isWarning80 && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-100">
            Storage usage has reached 80% of your configured budget.
          </div>
        </div>
      )}

      {stats && (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-[#42D4F5]" />
              <span className="text-sm font-semibold">
                {formatBytes(stats.totalBytes)} used of {formatBytes(stats.budgetBytes)} budget (
                {usagePercent}%)
              </span>
            </div>
            <select
              value={Math.round(stats.budgetBytes / (1024 * 1024))}
              onChange={(e) => void handleBudgetChange(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs text-[#F4F7FA]"
              aria-label="Storage budget"
            >
              <option value={50}>50 MB Budget</option>
              <option value={100}>100 MB Budget</option>
              <option value={250}>250 MB Budget</option>
              <option value={500}>500 MB Budget</option>
            </select>
          </div>

          <div className="w-full h-2 rounded-full bg-[#0B0D10] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isWarning95 ? 'bg-red-400' : isWarning80 ? 'bg-amber-400' : 'bg-[#42D4F5]'
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-lg bg-[#0B0D10] border border-white/5 p-3">
              <p className="text-[11px] text-[#9AA4B2]">Conversations ({stats.conversationCount})</p>
              <p className="text-sm font-semibold mt-1">{formatBytes(stats.conversationsBytes)}</p>
            </div>
            <div className="rounded-lg bg-[#0B0D10] border border-white/5 p-3">
              <p className="text-[11px] text-[#9AA4B2]">Messages ({stats.messageCount})</p>
              <p className="text-sm font-semibold mt-1">{formatBytes(stats.messagesBytes)}</p>
            </div>
            <div className="rounded-lg bg-[#0B0D10] border border-white/5 p-3">
              <p className="text-[11px] text-[#9AA4B2]">Snapshots ({stats.snapshotCount})</p>
              <p className="text-sm font-semibold mt-1">{formatBytes(stats.snapshotsBytes)}</p>
            </div>
            <div className="rounded-lg bg-[#0B0D10] border border-white/5 p-3">
              <p className="text-[11px] text-[#9AA4B2]">Projects ({stats.projectCount})</p>
              <p className="text-sm font-semibold mt-1">{formatBytes(stats.projectsBytes)}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9AA4B2]">
            <span>
              Last cleanup:{' '}
              {stats.lastCleanupAt ? new Date(stats.lastCleanupAt).toLocaleString() : 'Never'}
            </span>
            <span>Duplicate conversation groups detected: {duplicateGroups}</span>
          </div>
        </div>
      )}

      {status && (
        <div className="rounded-lg bg-[#42D4F5]/10 border border-[#42D4F5]/30 px-3 py-2 text-xs text-[#F4F7FA]">
          {status}
        </div>
      )}

      {/* Export & Import */}
      <div className="rounded-xl bg-[#12161C] border border-white/10 p-5 space-y-3">
        <h3 className="text-sm font-semibold">Export &amp; Import</h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportZip()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#42D4F5] text-[#0B0D10] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Full Archive (ZIP)
          </button>
          <button
            type="button"
            onClick={() => void handleExportMarkdown()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-xs font-medium cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#42D4F5]" />
            Export Summaries (Markdown)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-xs font-medium cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#42D4F5]" />
            Import JSON Archive
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.zip,application/json,application/zip"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
        </div>
      </div>

      {/* Retention & Targeted Deletion */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#42D4F5]" />
            <h3 className="text-sm font-semibold">Retention Cleanup Preview</h3>
          </div>
          {retentionPreview && (
            <div className="text-xs text-[#9AA4B2] space-y-1">
              <p>{retentionPreview.ruleDescription}</p>
              <p>
                Eligible: {retentionPreview.eligibleConversationIds.length} conversations,{' '}
                {retentionPreview.eligibleSnapshotIds.length} snapshots (
                {formatBytes(retentionPreview.estimatedFreedBytes)})
              </p>
            </div>
          )}
          <button
            type="button"
            disabled={
              !retentionPreview ||
              (retentionPreview.eligibleConversationIds.length === 0 &&
                retentionPreview.eligibleSnapshotIds.length === 0)
            }
            onClick={() => void handleRunRetentionCleanup()}
            className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 text-xs font-medium cursor-pointer"
          >
            Run Retention Cleanup
          </button>
        </div>

        <div className="rounded-xl bg-[#12161C] border border-white/10 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#42D4F5]" />
            <h3 className="text-sm font-semibold">Targeted Deletion</h3>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value as ProviderId)}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs"
            >
              <option value="chatgpt">ChatGPT</option>
              <option value="claude">Claude</option>
              <option value="gemini">Gemini</option>
            </select>
            <button
              type="button"
              onClick={() => void handleDeleteByProvider()}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-200 text-xs cursor-pointer"
            >
              Delete Provider
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={cutoffDate}
              onChange={(e) => setCutoffDate(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs"
            />
            <button
              type="button"
              disabled={!cutoffDate}
              onClick={() => void handleDeleteOlderThan()}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 disabled:opacity-40 border border-red-500/30 text-red-200 text-xs cursor-pointer"
            >
              Delete Older
            </button>
          </div>
        </div>
      </div>

      {/* Clear All */}
      <div className="rounded-xl bg-[#12161C] border border-red-500/20 p-5 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-red-200">Clear All Stored Data</h3>
          <p className="text-xs text-[#9AA4B2] mt-0.5">
            Permanently deletes all projects, conversations, messages, and memory snapshots.
          </p>
        </div>
        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Data
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
            >
              Confirm Permanent Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-3 py-2 rounded-lg bg-white/5 text-[#9AA4B2] text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
