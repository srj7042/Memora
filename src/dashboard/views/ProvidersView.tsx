import React, { useEffect, useState } from 'react';
import { Globe, CheckCircle2, Clock } from 'lucide-react';
import { db, seedDefaultProvidersIfEmpty } from '../../db/database';
import { PROVIDER_DESCRIPTORS } from '../../adapters/registry';
import type { ProviderConnectionRecord } from '../../db/types';

export default function ProvidersView(): React.JSX.Element {
  const [providers, setProviders] = useState<ProviderConnectionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function load() {
      await seedDefaultProvidersIfEmpty(db);
      for (const desc of PROVIDER_DESCRIPTORS) {
        if (desc.adapterReady) {
          await db.provider_connections.update(desc.provider, { adapterStatus: 'ready' });
        }
      }
      const list = await db.provider_connections.toArray();
      if (mounted) {
        setProviders(list);
        setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">AI Providers</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Independent DOM adapters for supported AI platforms. Host permissions are scoped
          strictly to listed domains.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl bg-[#12161C] border border-white/10 p-8 text-center text-sm text-[#9AA4B2]">
          Loading provider adapters...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {providers.map((p) => (
            <div key={p.provider} className="rounded-xl bg-[#12161C] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#42D4F5]" />
                  <h3 className="text-sm font-semibold">{p.displayName}</h3>
                </div>
                {p.adapterStatus === 'ready' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-[#9AA4B2] border border-white/10">
                    <Clock className="w-3 h-3" />
                    Pending Phase 2
                  </span>
                )}
              </div>
              <div className="text-xs text-[#9AA4B2] space-y-1">
                <p>Hostnames: {p.supportedHostnames.join(', ')}</p>
                <p>
                  Last seen:{' '}
                  {p.lastSeenAt ? new Date(p.lastSeenAt).toLocaleString() : 'Not visited yet'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
