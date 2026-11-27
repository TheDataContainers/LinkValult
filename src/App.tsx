import { useEffect, useState } from 'react';
import { Check, Download, Menu } from 'lucide-react';
import { ExtensionStudio } from './components/ExtensionStudio';
import { InstallGuide } from './components/InstallGuide';
import { LandingPage } from './components/LandingPage';
import { PostsWorkbench } from './components/PostsWorkbench';
import { Sidebar, WorkspaceTab } from './components/Sidebar';
import { SourceInspector } from './components/SourceInspector';
import { SyncSchemaView } from './components/SyncSchemaView';
import {
  enrichPostIntelligence,
  SAMPLE_SAVED_POSTS,
  upsertPosts,
} from './extension/exporters';
import { downloadExtensionZip } from './extension/generator';
import { DEFAULT_EXTENSION_CONFIG, ExtensionConfig, SavedPost } from './extension/types';

const CONFIG_STORAGE_KEY = 'linkvault_extension_config_v1';
const WORKBENCH_STORAGE_KEY = 'linkvault_workbench_posts_v1';

const TAB_TITLES: Record<WorkspaceTab, { section: string; subtitle: string }> = {
  workbench: {
    section: 'Saved Vault',
    subtitle:
      'Inspect canonical Post URLs, media classification, topic clusters, reading status, and 7 local export formats.',
  },
  studio: {
    section: 'Extension Studio',
    subtitle:
      'Configure scroll pacing, incremental delta exit, and metadata columns baked into your Manifest V3 package.',
  },
  sync: {
    section: 'Sync & AI Schema',
    subtitle:
      'PostgreSQL primary-key schema, Obsidian/Notion workflows, AI Context Pack / RAG JSONL specs, and Pandas sync.',
  },
  source: {
    section: 'Source Files',
    subtitle:
      'Inspect the generated pure-JS Manifest V3 extension codebase with bundled local fonts and zero outbound requests.',
  },
  guide: {
    section: 'Install & Trust',
    subtitle:
      'Load the unpacked extension in Chrome Developer Mode and audit permission scopes and unlimitedStorage behavior.',
  },
};

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'studio'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'studio' || params.get('view') === 'vault') return 'studio';
    }
    return 'landing';
  });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workbench');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [justDownloaded, setJustDownloaded] = useState(false);

  const [config, setConfig] = useState<ExtensionConfig>(() => {
    try {
      const saved = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_EXTENSION_CONFIG, ...JSON.parse(saved) };
      }
    } catch {
      // Ignore storage read error
    }
    return DEFAULT_EXTENSION_CONFIG;
  });

  const [workbenchPosts, setWorkbenchPosts] = useState<SavedPost[]>(() => {
    try {
      const saved = localStorage.getItem(WORKBENCH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return upsertPosts([], parsed.map(enrichPostIntelligence), {
            earlyExitOnKnown: false,
          }).merged;
        }
      }
    } catch {
      // Ignore storage read error
    }
    return SAMPLE_SAVED_POSTS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage write error
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKBENCH_STORAGE_KEY, JSON.stringify(workbenchPosts));
    } catch {
      // Ignore storage write error
    }
  }, [workbenchPosts]);

  useEffect(() => {
    if (viewMode === 'landing' && window.location.hash === '#privacy') {
      window.setTimeout(() => {
        document.getElementById('privacy')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  }, [viewMode]);

  const handleDownloadZip = async () => {
    if (isDownloadingZip) return;
    setIsDownloadingZip(true);
    try {
      await downloadExtensionZip(config);
      setJustDownloaded(true);
      window.setTimeout(() => setJustDownloaded(false), 2200);
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleOpenWorkbenchWithPosts = (posts: SavedPost[]) => {
    const { merged } = upsertPosts(workbenchPosts, posts, { earlyExitOnKnown: false });
    setWorkbenchPosts(merged);
    setActiveTab('workbench');
    setViewMode('studio');
    window.scrollTo({ top: 0 });
  };

  const handleOpenStudio = (tab: WorkspaceTab = 'workbench') => {
    setActiveTab(tab);
    setViewMode('studio');
    window.scrollTo({ top: 0 });
  };

  if (viewMode === 'landing') {
    return (
      <LandingPage
        config={config}
        onDownloadZip={handleDownloadZip}
        isDownloadingZip={isDownloadingZip}
        justDownloaded={justDownloaded}
        onOpenStudio={handleOpenStudio}
        onImportExtractedToVault={handleOpenWorkbenchWithPosts}
      />
    );
  }

  const currentMeta = TAB_TITLES[activeTab];

  return (
    <div className="min-h-screen flex bg-[#09090B] text-zinc-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenHome={() => {
          setViewMode('landing');
          window.scrollTo({ top: 0 });
        }}
        config={config}
        extractedCount={workbenchPosts.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 h-16 bg-[#09090B]/90 backdrop-blur-md border-b border-white/[0.08] px-4 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-400 whitespace-nowrap shrink-0">LinkVault</span>
              <span className="text-zinc-600" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-white truncate">
                {currentMeta.section}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isDownloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justDownloaded ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Extension .zip Saved</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>{isDownloadingZip ? 'Packaging...' : 'Download Extension (.zip)'}</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-8 max-w-7xl w-full mx-auto space-y-6">
          <div className="max-w-3xl">
            <p className="text-sm text-zinc-400 leading-relaxed">{currentMeta.subtitle}</p>
          </div>

          {activeTab === 'workbench' && (
            <PostsWorkbench
              posts={workbenchPosts}
              onChangePosts={setWorkbenchPosts}
              config={config}
            />
          )}

          {activeTab === 'studio' && (
            <ExtensionStudio
              config={config}
              onChangeConfig={setConfig}
              onDownloadZip={handleDownloadZip}
              isDownloadingZip={isDownloadingZip}
              onOpenWorkbenchWithPosts={handleOpenWorkbenchWithPosts}
            />
          )}

          {activeTab === 'sync' && <SyncSchemaView />}

          {activeTab === 'source' && (
            <SourceInspector
              config={config}
              onDownloadZip={handleDownloadZip}
              isDownloadingZip={isDownloadingZip}
            />
          )}

          {activeTab === 'guide' && (
            <InstallGuide
              onDownloadZip={handleDownloadZip}
              isDownloadingZip={isDownloadingZip}
            />
          )}
        </main>
      </div>
    </div>
  );
}
