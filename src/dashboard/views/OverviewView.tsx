import React, { useEffect, useState } from 'react';
import { FolderKanban, MessageSquare, Brain, HardDrive } from 'lucide-react';
import { db } from '../../db/database';
import { calculateStorageStats, formatBytes } from '../../db/repositories/storageRepo';
import type { StorageStats } from '../../shared/types';

export default function OverviewView(): React.JSX.Element {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    calculateStorageStats(db)
      .then((res) => {
        if (mounted) setStats(res);
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to load overview.');
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (error) {
    return (
      <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-200">
        {error}
      </div>
    );
  }

  const cards = [
    {
      label: 'Projects',
      value: stats ? String(stats.projectCount) : '—',
      icon: FolderKanban,
    },
    {
      label: 'Conversations',
      value: stats ? String(stats.conversationCount) : '—',
      icon: MessageSquare,
    },
    {
      label: 'Memory Snapshots',
      value: stats ? String(stats.snapshotCount) : '—',
      icon: Brain,
    },
    {
      label: 'Local Storage Used',
      value: stats ? formatBytes(stats.totalBytes) : '—',
      icon: HardDrive,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Overview</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Local-first cross-AI memory bridge. All measurements reflect live IndexedDB records.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl bg-[#12161C] border border-white/10 p-4 flex items-center justify-between"
            >
              <div>
                <p className="text-xs text-[#9AA4B2]">{card.label}</p>
                <p className="text-2xl font-semibold mt-1">{card.value}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[#42D4F5]/10 border border-[#42D4F5]/25 flex items-center justify-center">
                <Icon className="w-5 h-5 text-[#42D4F5]" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl bg-[#12161C] border border-white/10 p-5 space-y-2">
        <h3 className="text-sm font-semibold text-[#F4F7FA]">Phase 1 Foundation Active</h3>
        <p className="text-xs text-[#9AA4B2] leading-relaxed">
          IndexedDB storage, project management, settings persistence, secret redaction, and the
          storage budget tracker are active. Provider DOM capture (Phase 2), deterministic memory
          extraction (Phase 3), and Drop Memory composer insertion (Phase 4) are next in the
          roadmap.
        </p>
      </div>
    </div>
  );
}
