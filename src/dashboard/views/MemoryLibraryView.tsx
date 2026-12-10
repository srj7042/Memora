import React, { useEffect, useState } from 'react';
import { Brain, Pin, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { db } from '../../db/database';
import { listRecentSnapshots } from '../../db/repositories/conversationRepo';
import { deleteSnapshot, toggleSnapshotPin } from '../../db/repositories/snapshotRepo';
import { formatBytes } from '../../db/repositories/storageRepo';
import type { MemorySnapshotRecord } from '../../db/types';

export default function MemoryLibraryView(): React.JSX.Element {
  const [snapshots, setSnapshots] = useState<MemorySnapshotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await listRecentSnapshots(100, db);
      setSnapshots(res.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handlePin(id: string) {
    await toggleSnapshotPin(id, db);
    await load();
  }

  async function handleDelete(id: string) {
    await deleteSnapshot(id, db);
    if (expandedId === id) setExpandedId(null);
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Memory Library</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Structured Quick and Deep memory packages ready for cross-AI transfer.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-8 text-center text-sm text-[#9AA4B2]">
          Loading memory snapshots...
        </div>
      ) : snapshots.length === 0 ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-10 text-center space-y-2">
          <Brain className="w-7 h-7 text-[#9AA4B2]/60 mx-auto" />
          <p className="text-sm font-medium">No memory snapshots saved yet</p>
          <p className="text-xs text-[#9AA4B2]">
            Click MEMORIZE on a ChatGPT, Claude, or Gemini conversation to generate a structured
            memory snapshot.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {snapshots.map((snap) => {
            const isExpanded = expandedId === snap.id;
            const p = snap.payload;
            return (
              <div key={snap.id} className="rounded-xl bg-[#12161C] border border-white/10 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : snap.id)}
                    className="min-w-0 flex-1 text-left flex items-start gap-2 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#42D4F5] shrink-0 mt-0.5" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#9AA4B2] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold truncate">{snap.title}</h3>
                        <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-[#42D4F5]/15 text-[#42D4F5]">
                          {snap.mode}
                        </span>
                      </div>
                      <p className="text-xs text-[#9AA4B2] mt-1 line-clamp-2">
                        {p.conversation_summary}
                      </p>
                      <p className="text-[11px] text-[#9AA4B2]/70 mt-1">
                        Project: {p.project} · {snap.sourceProvider} · {formatBytes(snap.byteSize)} ·{' '}
                        {new Date(snap.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handlePin(snap.id)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        snap.pinned
                          ? 'text-[#42D4F5] bg-[#42D4F5]/15'
                          : 'text-[#9AA4B2] hover:bg-white/5'
                      }`}
                      title={snap.pinned ? 'Unpin snapshot' : 'Pin snapshot'}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(snap.id)}
                      className="p-1.5 rounded-lg text-[#9AA4B2] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      title="Delete snapshot"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pl-6 pt-2 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {p.technical_stack.length > 0 && (
                      <div>
                        <p className="text-[#9AA4B2] font-medium mb-1">Technical Stack</p>
                        <p className="text-[#F4F7FA]">{p.technical_stack.join(', ')}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-[#9AA4B2] font-medium mb-1">Next Action</p>
                      <p className="text-[#42D4F5]">{p.next_action}</p>
                    </div>
                    {p.completed_tasks.length > 0 && (
                      <div>
                        <p className="text-[#9AA4B2] font-medium mb-1">Completed Tasks</p>
                        <ul className="list-disc list-inside space-y-0.5 text-[#F4F7FA]">
                          {p.completed_tasks.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {p.pending_tasks.length > 0 && (
                      <div>
                        <p className="text-[#9AA4B2] font-medium mb-1">Pending Tasks</p>
                        <ul className="list-disc list-inside space-y-0.5 text-[#F4F7FA]">
                          {p.pending_tasks.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
