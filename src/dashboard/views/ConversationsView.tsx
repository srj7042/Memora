import React, { useEffect, useState } from 'react';
import { MessageSquare, Search, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { db } from '../../db/database';
import {
  deleteConversation,
  getConversationMessages,
  listConversations,
} from '../../db/repositories/conversationRepo';
import { formatBytes } from '../../db/repositories/storageRepo';
import type { ConversationRecord, MessageRecord } from '../../db/types';
import type { ProviderId } from '../../shared/types';

export default function ConversationsView(): React.JSX.Element {
  const [items, setItems] = useState<ConversationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState<ProviderId | ''>('');
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageRecord[]>>({});

  async function load() {
    setLoading(true);
    try {
      const res = await listConversations(
        {
          search,
          provider: provider || undefined,
          limit: 50,
        },
        db
      );
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 150);
    return () => clearTimeout(timer);
  }, [search, provider]);

  async function handleToggleExpand(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (!messagesByConv[id]) {
      const msgs = await getConversationMessages(id, db);
      setMessagesByConv((prev) => ({ ...prev, [id]: msgs }));
    }
  }

  async function handleDelete(id: string) {
    await deleteConversation(id, db);
    if (expandedId === id) setExpandedId(null);
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Conversations</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Captured conversations stored locally in IndexedDB.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9AA4B2] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations by title..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12161C] border border-white/10 text-sm text-[#F4F7FA] placeholder:text-[#9AA4B2]/60 focus:outline-none focus:border-[#42D4F5]"
          />
        </div>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as ProviderId | '')}
          className="px-3 py-2 rounded-lg bg-[#12161C] border border-white/10 text-sm text-[#F4F7FA] focus:outline-none focus:border-[#42D4F5]"
        >
          <option value="">All Providers</option>
          <option value="chatgpt">ChatGPT</option>
          <option value="claude">Claude</option>
          <option value="gemini">Gemini</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-8 text-center text-sm text-[#9AA4B2]">
          Loading conversations...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-10 text-center space-y-2">
          <MessageSquare className="w-7 h-7 text-[#9AA4B2]/60 mx-auto" />
          <p className="text-sm font-medium">No conversations saved yet</p>
          <p className="text-xs text-[#9AA4B2]">
            Open ChatGPT, Claude, or Gemini to automatically back up or manually memorize a
            conversation.
          </p>
        </div>
      ) : (
        <div className="rounded-xl bg-[#12161C] border border-white/10 divide-y divide-white/10">
          {items.map((conv) => {
            const isExpanded = expandedId === conv.id;
            const msgs = messagesByConv[conv.id] ?? [];
            return (
              <div key={conv.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => void handleToggleExpand(conv.id)}
                    className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#42D4F5] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#9AA4B2] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{conv.title}</p>
                      <p className="text-xs text-[#9AA4B2] mt-0.5">
                        {conv.provider} · {conv.messageCount} messages · {formatBytes(conv.byteSize)}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(conv.id)}
                    className="p-2 rounded-lg text-[#9AA4B2] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                    title="Delete conversation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="pl-6 space-y-2 max-h-96 overflow-y-auto">
                    {msgs.length === 0 ? (
                      <p className="text-xs text-[#9AA4B2]">No messages stored.</p>
                    ) : (
                      msgs.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg bg-[#0B0D10] border border-white/5 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={`uppercase font-semibold ${
                                m.role === 'user' ? 'text-[#42D4F5]' : 'text-emerald-300'
                              }`}
                            >
                              {m.role}
                            </span>
                            <span className="text-[#9AA4B2]">{formatBytes(m.byteSize)}</span>
                          </div>
                          <p className="text-xs text-[#F4F7FA] whitespace-pre-wrap leading-relaxed">
                            {m.content}
                          </p>
                        </div>
                      ))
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
