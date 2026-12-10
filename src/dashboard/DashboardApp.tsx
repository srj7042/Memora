import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  FolderKanban,
  Brain,
  Globe,
  HardDrive,
  Settings,
  ShieldCheck,
} from 'lucide-react';

const OverviewView = lazy(() => import('./views/OverviewView'));
const ConversationsView = lazy(() => import('./views/ConversationsView'));
const ProjectsView = lazy(() => import('./views/ProjectsView'));
const MemoryLibraryView = lazy(() => import('./views/MemoryLibraryView'));
const ProvidersView = lazy(() => import('./views/ProvidersView'));
const StorageManagerView = lazy(() => import('./views/StorageManagerView'));
const SettingsView = lazy(() => import('./views/SettingsView'));
const PrivacyView = lazy(() => import('./views/PrivacyView'));

type NavKey =
  | 'overview'
  | 'conversations'
  | 'projects'
  | 'memory-library'
  | 'providers'
  | 'storage'
  | 'settings'
  | 'privacy';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'conversations', label: 'Conversations', icon: MessageSquare },
  { key: 'projects', label: 'Projects', icon: FolderKanban },
  { key: 'memory-library', label: 'Memory Library', icon: Brain },
  { key: 'providers', label: 'AI Providers', icon: Globe },
  { key: 'storage', label: 'Storage Manager', icon: HardDrive },
  { key: 'settings', label: 'Settings', icon: Settings },
  { key: 'privacy', label: 'Privacy', icon: ShieldCheck },
];

function parseHashRoute(): NavKey {
  const raw = window.location.hash.replace(/^#\/?/, '') as NavKey;
  if (NAV_ITEMS.some((item) => item.key === raw)) {
    return raw;
  }
  return 'overview';
}

export function DashboardApp(): React.JSX.Element {
  const [active, setActive] = useState<NavKey>(parseHashRoute);

  useEffect(() => {
    const onHashChange = () => setActive(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function navigate(key: NavKey) {
    setActive(key);
    window.location.hash = key;
  }

  function renderView() {
    switch (active) {
      case 'overview':
        return <OverviewView />;
      case 'conversations':
        return <ConversationsView />;
      case 'projects':
        return <ProjectsView />;
      case 'memory-library':
        return <MemoryLibraryView />;
      case 'providers':
        return <ProvidersView />;
      case 'storage':
        return <StorageManagerView />;
      case 'settings':
        return <SettingsView />;
      case 'privacy':
        return <PrivacyView />;
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F4F7FA] flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-[#12161C] border-b md:border-b-0 md:border-r border-white/10 p-4 flex flex-col gap-5 shrink-0">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <div className="w-8 h-8 rounded-lg bg-[#42D4F5]/15 border border-[#42D4F5]/40 flex items-center justify-center">
            <Brain className="w-4 h-4 text-[#42D4F5]" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight leading-none">Memora AI</h1>
            <p className="text-[11px] text-[#9AA4B2] mt-1">Memory Bridge</p>
          </div>
        </div>

        <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0" aria-label="Dashboard">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#42D4F5]/15 text-[#42D4F5] border border-[#42D4F5]/30'
                    : 'text-[#9AA4B2] hover:text-[#F4F7FA] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-8 overflow-y-auto">
        <Suspense
          fallback={
            <div className="rounded-xl bg-[#12161C] border border-white/10 p-8 text-sm text-[#9AA4B2]">
              Loading module...
            </div>
          }
        >
          {renderView()}
        </Suspense>
      </main>
    </div>
  );
}
