import React, { useEffect, useState } from 'react';
import {
  Brain,
  ArrowDownToLine,
  LayoutDashboard,
  HardDrive,
  Sparkles,
  AlertCircle,
  Globe,
  Clock,
  Copy,
  Check,
} from 'lucide-react';
import { db } from '../db/database';
import { listRecentSnapshots } from '../db/repositories/conversationRepo';
import { listProjects } from '../db/repositories/projectRepo';
import { getSettings, updateSettings } from '../db/repositories/settingsRepo';
import { calculateStorageStats, formatBytes } from '../db/repositories/storageRepo';
import type { MemorySnapshotRecord, ProjectRecord } from '../db/types';
import { formatDropMemoryPrompt } from '../engine/promptFormatter';
import { createEmptyTabContext, sendRuntimeMessage } from '../shared/messaging';
import type { ActiveTabContext, MemoryMode, StorageStats } from '../shared/types';

export function PopupApp(): React.JSX.Element {
  const [tabContext, setTabContext] = useState<ActiveTabContext>(createEmptyTabContext());
  const [memoryMode, setMemoryMode] = useState<MemoryMode>('quick');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [recentSnapshots, setRecentSnapshots] = useState<MemorySnapshotRecord[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dropPickerOpen, setDropPickerOpen] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [copiedFallback, setCopiedFallback] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refreshData() {
    const [snapshots, stats, projectList] = await Promise.all([
      listRecentSnapshots(10, db),
      calculateStorageStats(db),
      listProjects(db),
    ]);
    setRecentSnapshots(snapshots);
    setStorageStats(stats);
    setProjects(projectList);
    if (snapshots.length > 0 && !selectedSnapshotId) {
      setSelectedSnapshotId(snapshots[0]!.id);
    }
  }

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [tabRes, settings, snapshots, stats, projectList] = await Promise.all([
          sendRuntimeMessage<ActiveTabContext>({ type: 'GET_ACTIVE_TAB_CONTEXT' }),
          getSettings(db),
          listRecentSnapshots(10, db),
          calculateStorageStats(db),
          listProjects(db),
        ]);

        if (!mounted) return;
        if (tabRes.ok) {
          setTabContext(tabRes.data);
        }
        setMemoryMode(settings.defaultMemoryMode);
        setRecentSnapshots(snapshots);
        setStorageStats(stats);
        setProjects(projectList);
        if (snapshots.length > 0) {
          setSelectedSnapshotId(snapshots[0]!.id);
        }
      } catch (err) {
        if (mounted) {
          setStatusMessage(err instanceof Error ? err.message : 'Failed to load extension state.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  async function handleModeChange(mode: MemoryMode) {
    setMemoryMode(mode);
    await updateSettings({ defaultMemoryMode: mode }, db);
  }

  async function handleMemorizeClick() {
    if (!tabContext.supported) {
      setStatusMessage('Open ChatGPT, Claude, or Gemini to memorize a conversation.');
      return;
    }
    const res = await sendRuntimeMessage<{
      conversation: { title: string; messageCount: number };
      addedMessages: number;
      updatedMessages: number;
    }>({
      type: 'CAPTURE_SNAPSHOT_REQUEST',
      payload: { mode: memoryMode, projectId: selectedProjectId || null },
    });
    if (!res.ok) {
      setStatusMessage(res.error);
      return;
    }
    const { conversation, addedMessages, updatedMessages } = res.data;
    setStatusMessage(
      `Memorized "${conversation.title}" (${conversation.messageCount} msgs; +${addedMessages} new, ${updatedMessages} updated).`
    );
    await refreshData();
  }

  async function handleInsertIntoComposer() {
    if (!selectedSnapshotId) {
      setStatusMessage('Select a memory snapshot first.');
      return;
    }
    const res = await sendRuntimeMessage({
      type: 'DROP_MEMORY_REQUEST',
      payload: { snapshotId: selectedSnapshotId, mode: memoryMode },
    });
    if (!res.ok) {
      setStatusMessage(`${res.error} Use "Copy Prompt" below as manual fallback.`);
      return;
    }
    setStatusMessage(
      'Inserted memory context into the destination composer. Review it before sending.'
    );
    setDropPickerOpen(false);
  }

  async function handleCopyFallback() {
    const snap = recentSnapshots.find((s) => s.id === selectedSnapshotId);
    if (!snap) return;
    const text = formatDropMemoryPrompt(snap, tabContext.provider, memoryMode);
    await navigator.clipboard.writeText(text);
    setCopiedFallback(true);
    setStatusMessage('Copied formatted memory prompt to clipboard.');
    setTimeout(() => setCopiedFallback(false), 1800);
  }

  async function handleOpenDashboard(route?: string) {
    await sendRuntimeMessage({ type: 'OPEN_DASHBOARD', route });
  }

  const usagePercent = storageStats ? Math.min(100, Math.round(storageStats.usageRatio * 100)) : 0;

  return (
    <div className="flex flex-col bg-[#0B0D10] text-[#F4F7FA] min-h-[520px] p-4 gap-3 select-text">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#42D4F5]/15 border border-[#42D4F5]/40 flex items-center justify-center">
            <Brain className="w-4 h-4 text-[#42D4F5]" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight leading-none">Memora AI</h1>
            <p className="text-[11px] text-[#9AA4B2] mt-1">Never lose a conversation</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleOpenDashboard()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[#F4F7FA] transition-colors cursor-pointer"
        >
          <LayoutDashboard className="w-3.5 h-3.5 text-[#42D4F5]" />
          Dashboard
        </button>
      </header>

      {/* Active Tab / Provider Card */}
      <section className="rounded-xl bg-[#12161C] border border-white/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-[#9AA4B2] font-medium">
            Active Context
          </span>
          {tabContext.supported ? (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#42D4F5]/15 text-[#42D4F5] border border-[#42D4F5]/30">
              <Globe className="w-3 h-3" />
              {tabContext.providerName}
            </span>
          ) : (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-[#9AA4B2] border border-white/10">
              Unsupported Tab
            </span>
          )}
        </div>

        <p className="text-xs text-[#F4F7FA] truncate font-medium">
          {loading
            ? 'Checking active tab...'
            : tabContext.conversationTitle || 'No active AI conversation'}
        </p>

        {tabContext.error && !loading && (
          <p className="text-[11px] text-[#9AA4B2] flex items-start gap-1.5 leading-snug">
            <AlertCircle className="w-3.5 h-3.5 text-[#42D4F5] shrink-0 mt-0.5" />
            <span>{tabContext.error}</span>
          </p>
        )}
      </section>

      {/* Project & Mode Selector */}
      <section className="grid grid-cols-2 gap-2">
        <select
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="px-2.5 py-2 rounded-xl bg-[#12161C] border border-white/10 text-xs text-[#F4F7FA] focus:outline-none focus:border-[#42D4F5]"
          aria-label="Assign Project"
        >
          <option value="">No Project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <div className="flex items-center justify-between rounded-xl bg-[#12161C] border border-white/10 p-1">
          {(['quick', 'deep'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => void handleModeChange(mode)}
              className={`flex-1 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                memoryMode === mode
                  ? 'bg-[#42D4F5] text-[#0B0D10]'
                  : 'text-[#9AA4B2] hover:text-[#F4F7FA]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </section>

      {/* Primary Actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void handleMemorizeClick()}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#42D4F5] hover:bg-[#5ce0fc] text-[#0B0D10] font-semibold text-xs transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          MEMORIZE
        </button>
        <button
          type="button"
          onClick={() => setDropPickerOpen((prev) => !prev)}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#181E27] hover:bg-white/10 text-[#F4F7FA] border border-white/10 font-semibold text-xs transition-colors cursor-pointer"
        >
          <ArrowDownToLine className="w-4 h-4 text-[#42D4F5]" />
          DROP MEMORY
        </button>
      </div>

      {/* Drop Memory Picker */}
      {dropPickerOpen && (
        <section className="rounded-xl bg-[#12161C] border border-[#42D4F5]/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#42D4F5]">Select Memory to Drop</span>
            <span className="text-[10px] uppercase text-[#9AA4B2]">{memoryMode} mode</span>
          </div>
          {recentSnapshots.length === 0 ? (
            <p className="text-xs text-[#9AA4B2]">No memory snapshots available yet.</p>
          ) : (
            <>
              <select
                value={selectedSnapshotId}
                onChange={(e) => setSelectedSnapshotId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/10 text-xs text-[#F4F7FA]"
              >
                {recentSnapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.sourceProvider} · {s.mode})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleInsertIntoComposer()}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#42D4F5] text-[#0B0D10] text-xs font-semibold cursor-pointer"
                >
                  Insert in Composer
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyFallback()}
                  className="inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg bg-white/5 border border-white/10 text-xs text-[#F4F7FA] cursor-pointer"
                >
                  {copiedFallback ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {statusMessage && (
        <div className="rounded-lg bg-[#42D4F5]/10 border border-[#42D4F5]/30 px-3 py-2 text-[11px] text-[#F4F7FA] flex items-start justify-between gap-2">
          <span className="select-text break-words">{statusMessage}</span>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(statusMessage)}
            className="text-[#42D4F5] hover:text-white shrink-0 cursor-pointer"
            title="Copy message"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Recent Memories */}
      <section className="flex-1 rounded-xl bg-[#12161C] border border-white/10 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-[#9AA4B2] font-medium">
            Recent Memories
          </span>
          <button
            type="button"
            onClick={() => void handleOpenDashboard('memory-library')}
            className="text-[11px] text-[#42D4F5] hover:underline cursor-pointer"
          >
            View all
          </button>
        </div>

        {recentSnapshots.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-4 text-center">
            <Clock className="w-5 h-5 text-[#9AA4B2]/60 mb-1.5" />
            <p className="text-xs text-[#9AA4B2]">No saved memory snapshots yet.</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {recentSnapshots.slice(0, 4).map((snap) => (
              <li
                key={snap.id}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#0B0D10] border border-white/5 text-xs"
              >
                <span className="truncate font-medium">{snap.title}</span>
                <span className="text-[10px] uppercase text-[#42D4F5] ml-2 shrink-0">
                  {snap.mode}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Storage Indicator */}
      <footer className="rounded-xl bg-[#12161C] border border-white/10 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11px] mb-1.5">
          <span className="flex items-center gap-1.5 text-[#9AA4B2]">
            <HardDrive className="w-3.5 h-3.5 text-[#42D4F5]" />
            Local Storage
          </span>
          <span className="text-[#F4F7FA] font-medium">
            {storageStats
              ? `${formatBytes(storageStats.totalBytes)} / ${formatBytes(storageStats.budgetBytes)}`
              : 'Calculating...'}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-[#0B0D10] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#42D4F5] transition-all"
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      </footer>
    </div>
  );
}
