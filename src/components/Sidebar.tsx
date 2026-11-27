import React from 'react';
import {
  Bookmark,
  BookOpen,
  Database,
  FileCode2,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { ExtensionConfig } from '../extension/types';

export type WorkspaceTab = 'workbench' | 'studio' | 'sync' | 'source' | 'guide';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenHome?: () => void;
  config: ExtensionConfig;
  extractedCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'workbench', label: 'Saved Vault', icon: Table2 },
  { id: 'studio', label: 'Extension Studio', icon: SlidersHorizontal },
  { id: 'sync', label: 'Sync & AI Schema', icon: Database },
  { id: 'source', label: 'Source Files', icon: FileCode2 },
  { id: 'guide', label: 'Install & Trust', icon: BookOpen },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenHome,
  config,
  extractedCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#111216] border-r border-white/[0.08] w-64 shrink-0">
      <div>
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              if (onOpenHome) onOpenHome();
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#2563EB] text-white shrink-0">
              <Bookmark className="w-4 h-4" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              LinkVault
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06]"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="p-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                  isActive
                    ? 'bg-[#181A20] text-white border border-white/[0.08]'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#60A5FA]' : 'text-zinc-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'workbench' && extractedCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-zinc-400">
                    {extractedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-white/[0.08] text-xs text-zinc-400 space-y-1.5">
        {onOpenHome && (
          <button
            type="button"
            onClick={() => {
              onOpenHome();
              onCloseMobile();
            }}
            className="w-full text-left font-medium text-[#60A5FA] hover:underline pb-2 mb-1 border-b border-white/[0.06] cursor-pointer"
          >
            ← Product &amp; Live Demo
          </button>
        )}
        <div className="font-medium text-zinc-200">Bundle Configuration</div>
        <div className="flex items-center gap-1.5 tabular-nums font-mono text-[11px] text-zinc-400">
          <span>MV3</span>
          <span aria-hidden="true">·</span>
          <span>{config.defaultFormat.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span>{config.scrollDelayMs}ms</span>
        </div>
        <div>
          Limit:{' '}
          <span className="tabular-nums text-zinc-200">
            {config.maxPosts === 0 ? 'All posts' : `${config.maxPosts} posts`}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-screen sticky top-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
