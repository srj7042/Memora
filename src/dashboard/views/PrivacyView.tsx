import React from 'react';
import { ShieldCheck, Lock, EyeOff, Database } from 'lucide-react';

export default function PrivacyView(): React.JSX.Element {
  const principles = [
    {
      icon: Database,
      title: '100% Local-First Storage',
      body: 'All conversations, messages, projects, and memory snapshots are stored locally in your browser IndexedDB. There is no mandatory cloud, account, or backend.',
    },
    {
      icon: EyeOff,
      title: 'Zero Analytics & Zero Tracking',
      body: 'Memora AI includes no telemetry, no analytics SDKs, and never transmits your conversations to third-party servers.',
    },
    {
      icon: Lock,
      title: 'Automatic Secret Redaction',
      body: 'Before generating transferable memory packages, Memora AI scans for likely API keys, bearer tokens, private keys, and password assignments and redacts them.',
    },
    {
      icon: ShieldCheck,
      title: 'Least-Privilege Host Permissions',
      body: 'Permissions are strictly scoped to supported AI platforms (ChatGPT, Claude, Gemini). Unrelated browsing tabs are never read.',
    },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Privacy &amp; Security</h2>
        <p className="text-sm text-[#9AA4B2] mt-1">
          Memora AI is engineered so your AI conversations remain exclusively under your control.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {principles.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="rounded-xl bg-[#12161C] border border-white/10 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Icon className="w-4 h-4 text-[#42D4F5]" />
                <h3 className="text-sm font-semibold">{item.title}</h3>
              </div>
              <p className="text-xs text-[#9AA4B2] leading-relaxed">{item.body}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
