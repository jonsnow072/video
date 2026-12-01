import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Heart,
  Layers,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { BUNDLED_ASSETS, BUNDLED_TEMPLATES } from '../data/bundledAssets';
import {
  clearRecoverySnapshot,
  deleteProject,
  duplicateProject,
  getRecoverySnapshot,
  getStorageBreakdown,
  listMediaBlobs,
  saveMediaBlob,
  saveProject,
  StorageBreakdown,
  StoredMediaBlob,
} from '../db/localDb';
import { generateLocalSfxWav, probeMediaFile } from '../engine/audioEngine';
import { createProjectFromTemplate, formatBytes, formatDurationShort } from '../engine/projectBuilder';
import { AppSettings, Project } from '../types/project';
import { PWAInstallButton } from './PWAControls';

type DashboardTab = 'projects' | 'templates' | 'assets';

interface HomeDashboardProps {
  projects: Project[];
  settings: AppSettings;
  onRefreshProjects: () => Promise<void>;
  onOpenProject: (project: Project) => void;
  onExportProject: (project: Project) => void;
  onNewProjectClick: () => void;
  onOpenSettings: () => void;
  onOpenStorage: () => void;
  onOpenTutorials: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  projects,
  onRefreshProjects,
  onOpenProject,
  onExportProject,
  onNewProjectClick,
  onOpenSettings,
  onOpenStorage,
  onOpenTutorials,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('projects');
  const [searchQuery, setSearchQuery] = useState('');
  const [assetCategory, setAssetCategory] = useState<string>('all');
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('cm_fav_assets');
      return raw ? new Set(JSON.parse(raw)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });
  const [localMedia, setLocalMedia] = useState<StoredMediaBlob[]>([]);
  const [storageInfo, setStorageInfo] = useState<StorageBreakdown | null>(null);
  const [recovery, setRecovery] = useState<{ project: Project; savedAt: number } | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const assetInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  useEffect(() => {
    void getStorageBreakdown().then(setStorageInfo);
    void listMediaBlobs().then(setLocalMedia);
    void getRecoverySnapshot().then((snap) => {
      if (snap && snap.project) setRecovery(snap);
    });
  }, [projects]);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem('cm_fav_assets', JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const handleRenameSubmit = async (proj: Project) => {
    if (renameValue.trim()) {
      await saveProject({ ...proj, name: renameValue.trim() });
      await onRefreshProjects();
    }
    setRenamingId(null);
  };

  const handleDuplicate = async (projectId: string) => {
    setOpenMenuId(null);
    await duplicateProject(projectId);
    await onRefreshProjects();
    showToast('Project duplicated locally');
  };

  const handleDelete = async (projectId: string) => {
    setOpenMenuId(null);
    await deleteProject(projectId);
    await onRefreshProjects();
    showToast('Project deleted');
  };

  const handleBackupProject = (proj: Project) => {
    setOpenMenuId(null);
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.cinemotion.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Project backup downloaded (.cinemotion.json)');
  };

  const handleShareProject = async (proj: Project) => {
    setOpenMenuId(null);
    const summary = `${proj.name} (${proj.resolution.width}×${proj.resolution.height} @ ${proj.frameRate}fps, ${formatDurationShort(proj.duration)})`;
    if (navigator.share) {
      try {
        await navigator.share({ title: proj.name, text: `Cinemotion Studio Project: ${summary}` });
        return;
      } catch {
        // user cancelled or unsupported
      }
    }
    handleBackupProject(proj);
  };

  const handleRestoreBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (!parsed.projectId || !Array.isArray(parsed.tracks)) {
        throw new Error('Invalid Cinemotion project backup file');
      }
      const restored: Project = {
        ...parsed,
        projectId: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${parsed.name} (Restored)`,
        updatedAt: Date.now(),
      };
      await saveProject(restored);
      await onRefreshProjects();
      showToast(`Restored "${restored.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const handleUseTemplate = async (templateId: string) => {
    setCreatingTemplateId(templateId);
    try {
      const proj = await createProjectFromTemplate(templateId);
      await onRefreshProjects();
      onOpenProject(proj);
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const handleImportAssetFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const f of Array.from(files)) {
      if (/\.(ttf|otf|woff2?)$/i.test(f.name)) {
        const fontName = f.name.replace(/\.(ttf|otf|woff2?)$/i, '');
        const buf = await f.arrayBuffer();
        const face = new FontFace(fontName, buf);
        await face.load();
        document.fonts.add(face);
        await saveMediaBlob({
          id: `font_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: fontName,
          kind: 'font',
          mimeType: f.type || 'font/ttf',
          size: f.size,
          duration: 0,
          width: 0,
          height: 0,
          blob: f,
          createdAt: Date.now(),
        });
      } else {
        await probeMediaFile(f);
      }
    }
    setLocalMedia(await listMediaBlobs());
    setStorageInfo(await getStorageBreakdown());
    showToast('Local assets imported into offline library');
  };

  const handleGenerateSfx = async (preset: 'whoosh' | 'pop' | 'boom' | 'shutter' | 'chime' | 'riser') => {
    await generateLocalSfxWav(preset);
    setLocalMedia(await listMediaBlobs());
    showToast(`Generated offline ${preset.toUpperCase()} SFX WAV`);
  };

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredBundledAssets = BUNDLED_ASSETS.filter((a) => {
    const matchesCat =
      assetCategory === 'all' ||
      (assetCategory === 'favorites' ? favorites.has(a.id) : a.category === assetCategory);
    const matchesQuery = a.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F4F5F7] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-[#252B36] bg-[#0B0D10]/95 backdrop-blur-md px-6 py-3.5">
        <button
          onClick={() => setActiveTab('projects')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Cinemotion Studio
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-400">
          <button
            onClick={() => setActiveTab('projects')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'projects' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
            }`}
          >
            Projects
          </button>
          <button
            onClick={() => setActiveTab('templates')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'templates' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
            }`}
          >
            Templates
          </button>
          <button
            onClick={() => setActiveTab('assets')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'assets' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
            }`}
          >
            Local Assets
          </button>
          <button
            onClick={onOpenStorage}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Storage
          </button>
          <button
            onClick={onOpenTutorials}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Tutorials
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onNewProjectClick}
            className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </button>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Desktop Studio Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between border-r border-[#252B36] bg-[#0E1116] p-4">
          <div className="space-y-6">
            <div className="space-y-1">
              <button
                onClick={() => setActiveTab('projects')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                  activeTab === 'projects'
                    ? 'bg-[#1A1E25] text-white'
                    : 'text-neutral-400 hover:bg-[#13161B] hover:text-white'
                }`}
              >
                <FolderOpen className="h-4 w-4 text-amber-400" />
                All Projects
              </button>
              <button
                onClick={() => setActiveTab('templates')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                  activeTab === 'templates'
                    ? 'bg-[#1A1E25] text-white'
                    : 'text-neutral-400 hover:bg-[#13161B] hover:text-white'
                }`}
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                Templates
              </button>
              <button
                onClick={() => setActiveTab('assets')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                  activeTab === 'assets'
                    ? 'bg-[#1A1E25] text-white'
                    : 'text-neutral-400 hover:bg-[#13161B] hover:text-white'
                }`}
              >
                <Layers className="h-4 w-4 text-amber-400" />
                Local Assets
              </button>
              <button
                onClick={onOpenTutorials}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium text-neutral-400 hover:bg-[#13161B] hover:text-white transition-colors"
              >
                <BookOpen className="h-4 w-4" />
                Help &amp; Tutorials
              </button>
              <button
                onClick={onOpenSettings}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium text-neutral-400 hover:bg-[#13161B] hover:text-white transition-colors"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
            </div>

            <div className="border-t border-[#252B36] pt-4 space-y-2">
              <button
                onClick={() => restoreInputRef.current?.click()}
                className="flex w-full items-center gap-2.5 rounded-lg border border-[#252B36] bg-[#13161B] px-3 py-2 text-xs font-medium text-neutral-300 hover:bg-[#1A1E25]"
              >
                <Upload className="h-3.5 w-3.5 text-amber-400" />
                Restore Backup
              </button>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,.cinemotion.json"
                className="hidden"
                onChange={(e) => void handleRestoreBackup(e.target.files?.[0])}
              />
              <PWAInstallButton />
            </div>
          </div>

          {/* Storage Info Widget */}
          <button
            onClick={onOpenStorage}
            className="w-full rounded-xl border border-[#252B36] bg-[#13161B] p-3.5 text-left hover:border-neutral-600 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-white">
              <span className="flex items-center gap-2">
                <HardDrive className="h-3.5 w-3.5 text-amber-400" />
                Device Vault
              </span>
              <span className="font-mono text-[11px] text-neutral-400">
                {storageInfo ? formatBytes(storageInfo.usedBytes) : '—'}
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#252B36]">
              <div
                className="h-full bg-amber-500"
                style={{
                  width: `${
                    storageInfo && storageInfo.quotaBytes > 0
                      ? Math.max(4, Math.min(100, (storageInfo.usedBytes / storageInfo.quotaBytes) * 100))
                      : 6
                  }%`,
                }}
              />
            </div>
            <div className="mt-2 text-[11px] text-neutral-400">
              {projects.length} project{projects.length === 1 ? '' : 's'} · Offline IndexedDB
            </div>
          </button>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 p-5 md:p-8 pb-24 lg:pb-8 max-w-7xl mx-auto w-full">
          {/* Crash Recovery Banner */}
          {recovery && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
              <div className="text-xs text-amber-200">
                <strong>Crash Recovery Snapshot Available:</strong> &ldquo;{recovery.project.name}&rdquo; autosaved{' '}
                {new Date(recovery.savedAt).toLocaleTimeString()}.
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await saveProject(recovery.project);
                    await clearRecoverySnapshot();
                    setRecovery(null);
                    await onRefreshProjects();
                    onOpenProject(recovery.project);
                  }}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400"
                >
                  Recover &amp; Open
                </button>
                <button
                  onClick={async () => {
                    await clearRecoverySnapshot();
                    setRecovery(null);
                  }}
                  className="rounded-lg border border-amber-500/30 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/20"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Search & Mobile Quick Controls */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">
                {activeTab === 'projects'
                  ? 'Studio Projects'
                  : activeTab === 'templates'
                  ? 'Offline Project Templates'
                  : 'Local Asset & SFX Vault'}
              </h1>
              <p className="mt-1 text-xs text-neutral-400">
                {activeTab === 'projects'
                  ? '100% local multi-track timelines stored on your device'
                  : activeTab === 'templates'
                  ? 'Start immediately with pre-graded local timelines and motion titles'
                  : 'Bundled stickers, frames, overlays, custom fonts, and synthesized SFX'}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search..."
                  className="w-48 sm:w-64 rounded-lg border border-[#252B36] bg-[#13161B] pl-8 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                onClick={onOpenSettings}
                className="lg:hidden rounded-lg border border-[#252B36] bg-[#13161B] p-2 text-neutral-300"
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* TAB 1: PROJECTS */}
          {activeTab === 'projects' && (
            <>
              {filteredProjects.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[#252B36] bg-[#13161B] py-16 px-6 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#252B36] bg-[#0B0D10]">
                    <Film className="h-6 w-6 text-amber-400" />
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-white">
                    {searchQuery ? 'No matching projects' : 'Create your first offline edit'}
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs text-neutral-400 leading-relaxed">
                    Import videos, photos, and audio straight from your device, or launch a ready-to-edit template. Everything stays offline.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      onClick={onNewProjectClick}
                      className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-semibold text-black hover:bg-amber-400"
                    >
                      <Plus className="h-4 w-4" />
                      New Project
                    </button>
                    <button
                      onClick={() => setActiveTab('templates')}
                      className="rounded-lg border border-[#252B36] bg-[#1A1E25] px-4 py-2.5 text-xs font-medium text-neutral-200 hover:bg-[#232832]"
                    >
                      Browse Templates
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredProjects.map((proj) => (
                    <div
                      key={proj.projectId}
                      className="group relative flex flex-col overflow-hidden rounded-xl border border-[#252B36] bg-[#13161B] hover:border-neutral-600 transition-colors"
                    >
                      <div
                        onClick={() => onOpenProject(proj)}
                        className="relative aspect-video w-full cursor-pointer overflow-hidden bg-[#0B0D10]"
                      >
                        {proj.thumbnailDataUrl ? (
                          <img
                            src={proj.thumbnailDataUrl}
                            alt={proj.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#13161B] to-[#0B0D10]">
                            <Film className="h-8 w-8 text-neutral-600" />
                            <span className="mt-2 text-[11px] font-mono text-neutral-500">
                              {proj.aspectRatio} · {proj.clips.length} clips
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-md bg-black/75 px-2 py-1 text-[11px] font-mono text-white">
                          <Play className="h-3 w-3 text-amber-400 fill-amber-400" />
                          {formatDurationShort(proj.duration)}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-2 p-4">
                        <div className="min-w-0 flex-1">
                          {renamingId === proj.projectId ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleRenameSubmit(proj);
                              }}
                            >
                              <input
                                autoFocus
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={() => void handleRenameSubmit(proj)}
                                className="w-full rounded border border-amber-500 bg-[#0B0D10] px-2 py-1 text-sm font-semibold text-white focus:outline-none"
                              />
                            </form>
                          ) : (
                            <h3
                              onClick={() => onOpenProject(proj)}
                              className="cursor-pointer truncate text-sm font-semibold text-white hover:text-amber-400"
                            >
                              {proj.name}
                            </h3>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-neutral-400">
                            <span>{proj.resolution.width}×{proj.resolution.height}</span>
                            <span aria-hidden="true">·</span>
                            <span>{proj.frameRate} fps</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(proj.updatedAt).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="relative">
                          <button
                            onClick={() => setOpenMenuId(openMenuId === proj.projectId ? null : proj.projectId)}
                            className="rounded-lg p-1.5 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
                            aria-label="Project actions"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {openMenuId === proj.projectId && (
                            <div className="absolute right-0 bottom-8 z-20 w-44 rounded-xl border border-[#252B36] bg-[#1A1E25] p-1.5 shadow-xl">
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onOpenProject(proj);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-white hover:bg-[#252B36]"
                              >
                                <Play className="h-3.5 w-3.5 text-amber-400" />
                                Open Editor
                              </button>
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setRenamingId(proj.projectId);
                                  setRenameValue(proj.name);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-neutral-200 hover:bg-[#252B36]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Rename
                              </button>
                              <button
                                onClick={() => void handleDuplicate(proj.projectId)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-neutral-200 hover:bg-[#252B36]"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                Duplicate
                              </button>
                              <button
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onExportProject(proj);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-neutral-200 hover:bg-[#252B36]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Export Video
                              </button>
                              <button
                                onClick={() => void handleShareProject(proj)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-neutral-200 hover:bg-[#252B36]"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                                Share / Backup
                              </button>
                              <button
                                onClick={() => void handleDelete(proj.projectId)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-red-400 hover:bg-red-500/15"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* TAB 2: TEMPLATES */}
          {activeTab === 'templates' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {BUNDLED_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#252B36] bg-[#13161B]"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#0B0D10]">
                    <img
                      src={tpl.previewImage}
                      alt={tpl.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3">
                      <div className="text-[11px] font-mono text-amber-300">
                        {tpl.aspectRatio} · {tpl.frameRate} fps · {tpl.duration}s
                      </div>
                      <h3 className="mt-0.5 text-sm font-bold text-white">{tpl.name}</h3>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <p className="text-xs text-neutral-400 leading-relaxed">{tpl.description}</p>
                    <button
                      onClick={() => void handleUseTemplate(tpl.id)}
                      disabled={creatingTemplateId === tpl.id}
                      className="mt-4 w-full rounded-lg bg-amber-500 py-2 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
                    >
                      {creatingTemplateId === tpl.id ? 'Preparing Timeline...' : 'Use Template'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: LOCAL ASSETS */}
          {activeTab === 'assets' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#252B36] bg-[#13161B] p-1">
                  {['all', 'favorites', 'stickers', 'shapes', 'arrows', 'frames', 'overlays'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setAssetCategory(cat)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                        assetCategory === cat ? 'bg-amber-500 text-black' : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div>
                  <button
                    onClick={() => assetInputRef.current?.click()}
                    className="flex items-center gap-2 rounded-lg border border-[#252B36] bg-[#1A1E25] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#252B36]"
                  >
                    <Upload className="h-3.5 w-3.5 text-amber-400" />
                    Import Media / Font (.ttf, .otf)
                  </button>
                  <input
                    ref={assetInputRef}
                    type="file"
                    multiple
                    accept="image/*,audio/*,video/*,.ttf,.otf,.woff,.woff2"
                    className="hidden"
                    onChange={(e) => void handleImportAssetFiles(e.target.files)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {filteredBundledAssets.map((item) => (
                  <div
                    key={item.id}
                    className="relative flex flex-col items-center rounded-xl border border-[#252B36] bg-[#13161B] p-3"
                  >
                    <button
                      onClick={() => toggleFavorite(item.id)}
                      className="absolute right-2 top-2 p-1 text-neutral-500 hover:text-amber-400"
                      aria-label="Favorite"
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${
                          favorites.has(item.id) ? 'fill-amber-400 text-amber-400' : ''
                        }`}
                      />
                    </button>
                    <div
                      className="my-2 flex h-16 w-16 items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: item.svg }}
                    />
                    <div className="w-full truncate text-center text-[11px] font-medium text-neutral-200">
                      {item.name}
                    </div>
                  </div>
                ))}
              </div>

              {/* Offline SFX Synthesizer */}
              <div className="rounded-xl border border-[#252B36] bg-[#13161B] p-4">
                <h3 className="text-xs font-semibold text-white mb-2">
                  Built-in Offline Sound Effects Generator
                </h3>
                <p className="text-[11px] text-neutral-400 mb-3">
                  Synthesize clean WAV sound effects directly on-device and save them into your local media vault.
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['whoosh', 'pop', 'boom', 'shutter', 'chime', 'riser'] as const).map((sfx) => (
                    <button
                      key={sfx}
                      onClick={() => void handleGenerateSfx(sfx)}
                      className="rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-1.5 text-xs font-medium capitalize text-neutral-200 hover:border-amber-500/50 hover:text-amber-300"
                    >
                      + Generate {sfx}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cached User Media */}
              <div className="rounded-xl border border-[#252B36] bg-[#13161B] p-4">
                <h3 className="text-xs font-semibold text-white mb-3">
                  Imported Device Media &amp; Fonts ({localMedia.length})
                </h3>
                {localMedia.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No local media cached yet. Import files above or create a project.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {localMedia.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-white">{m.name}</div>
                          <div className="text-[11px] font-mono text-neutral-400">
                            {m.kind.toUpperCase()} · {formatBytes(m.size)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#252B36] bg-[#0B0D10]/95 backdrop-blur-md lg:hidden">
        <button
          onClick={() => setActiveTab('projects')}
          className={`flex flex-col items-center py-2.5 text-[10px] font-medium ${
            activeTab === 'projects' ? 'text-amber-400' : 'text-neutral-400'
          }`}
        >
          <FolderOpen className="h-4 w-4 mb-1" />
          Projects
        </button>
        <button
          onClick={() => setActiveTab('templates')}
          className={`flex flex-col items-center py-2.5 text-[10px] font-medium ${
            activeTab === 'templates' ? 'text-amber-400' : 'text-neutral-400'
          }`}
        >
          <Sparkles className="h-4 w-4 mb-1" />
          Templates
        </button>
        <button
          onClick={() => setActiveTab('assets')}
          className={`flex flex-col items-center py-2.5 text-[10px] font-medium ${
            activeTab === 'assets' ? 'text-amber-400' : 'text-neutral-400'
          }`}
        >
          <Layers className="h-4 w-4 mb-1" />
          Assets
        </button>
        <button
          onClick={onOpenTutorials}
          className="flex flex-col items-center py-2.5 text-[10px] font-medium text-neutral-400"
        >
          <BookOpen className="h-4 w-4 mb-1" />
          Guides
        </button>
      </nav>

      {toastMsg && (
        <div className="fixed bottom-16 right-4 z-50 rounded-lg border border-amber-500/40 bg-[#13161B] px-4 py-2.5 text-xs font-medium text-amber-200 shadow-xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
};
