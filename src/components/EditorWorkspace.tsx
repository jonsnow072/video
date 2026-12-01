import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Redo2,
  Save,
  Settings,
  Undo2,
} from 'lucide-react';
import { saveProject, saveRecoverySnapshot } from '../db/localDb';
import { TimelineAudioMixer } from '../engine/audioEngine';
import { recomputeProjectDuration } from '../engine/projectBuilder';
import {
  AppSettings,
  EffectItem,
  PreviewQuality,
  Project,
  TimelineClip,
  TrackType,
} from '../types/project';
import { InspectorPanel, InspectorTab } from './InspectorPanel';
import { MultiTrackTimeline } from './MultiTrackTimeline';
import { PreviewPlayer } from './PreviewPlayer';

interface EditorWorkspaceProps {
  initialProject: Project;
  settings: AppSettings;
  onBackToDashboard: () => void;
  onOpenExport: (project: Project) => void;
  onOpenSettings: () => void;
  onProjectSaved: (project: Project) => void;
}

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  initialProject,
  settings,
  onBackToDashboard,
  onOpenExport,
  onOpenSettings,
  onProjectSaved,
}) => {
  const [project, setProject] = useState<Project>(initialProject);
  const [undoStack, setUndoStack] = useState<Project[]>([]);
  const [redoStack, setRedoStack] = useState<Project[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    initialProject.clips[0]?.id ?? null
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewQuality, setPreviewQuality] = useState<PreviewQuality>(settings.previewQuality);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('media');
  const [snapEnabled, setSnapEnabled] = useState(settings.snapEnabled);
  const [magneticEnabled, setMagneticEnabled] = useState(settings.magneticTimeline);
  const [clipboardClip, setClipboardClip] = useState<TimelineClip | null>(null);
  const [copiedEffects, setCopiedEffects] = useState<EffectItem[]>([]);
  const [saveLabel, setSaveLabel] = useState<'Saved' | 'Unsaved' | 'Saving...'>('Saved');

  const mixerRef = useRef<TimelineAudioMixer | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartTimelineRef = useRef<number>(0);

  useEffect(() => {
    mixerRef.current = new TimelineAudioMixer();
    return () => {
      mixerRef.current?.dispose();
      mixerRef.current = null;
    };
  }, []);

  const updateProject = useCallback((updater: (prev: Project) => Project, recordHistory = true) => {
    setProject((prev) => {
      const next = recomputeProjectDuration(updater(prev));
      if (recordHistory) {
        setUndoStack((st) => [...st.slice(-39), prev]);
        setRedoStack([]);
      }
      setSaveLabel('Unsaved');
      return next;
    });
  }, []);

  const updateClip = useCallback(
    (clipId: string, updater: (clip: TimelineClip) => TimelineClip, recordHistory = true) => {
      updateProject(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === clipId ? updater(c) : c)),
        }),
        recordHistory
      );
    },
    [updateProject]
  );

  const handleManualSave = useCallback(async () => {
    setSaveLabel('Saving...');
    await saveProject(project);
    await saveRecoverySnapshot(project);
    onProjectSaved(project);
    setSaveLabel('Saved');
  }, [project, onProjectSaved]);

  // Autosave & crash recovery snapshot interval
  useEffect(() => {
    const intervalMs = Math.max(5, settings.autosaveIntervalSec) * 1000;
    const timer = setInterval(() => {
      void saveProject(project).then(() => saveRecoverySnapshot(project)).then(() => {
        setSaveLabel('Saved');
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [project, settings.autosaveIntervalSec]);

  const handleUndo = useCallback(() => {
    setUndoStack((st) => {
      if (st.length === 0) return st;
      const previous = st[st.length - 1];
      setRedoStack((r) => [...r, project]);
      setProject(previous);
      setSaveLabel('Unsaved');
      return st.slice(0, -1);
    });
  }, [project]);

  const handleRedo = useCallback(() => {
    setRedoStack((st) => {
      if (st.length === 0) return st;
      const next = st[st.length - 1];
      setUndoStack((u) => [...u, project]);
      setProject(next);
      setSaveLabel('Unsaved');
      return st.slice(0, -1);
    });
  }, [project]);

  // Playback Loop + Web Audio Sync
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      mixerRef.current?.stopAll();
      return;
    }

    playStartWallRef.current = performance.now();
    playStartTimelineRef.current = currentTime >= project.duration ? 0 : currentTime;
    if (currentTime >= project.duration) setCurrentTime(0);

    void mixerRef.current?.startPlayback(
      project.clips,
      project.tracks,
      playStartTimelineRef.current,
      false
    );

    const tick = () => {
      const elapsed = (performance.now() - playStartWallRef.current) / 1000;
      const nextT = playStartTimelineRef.current + elapsed;
      if (nextT >= project.duration) {
        setCurrentTime(project.duration);
        setIsPlaying(false);
        return;
      }
      setCurrentTime(nextT);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      mixerRef.current?.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(project.duration, time));
      setCurrentTime(clamped);
      if (isPlaying) {
        playStartWallRef.current = performance.now();
        playStartTimelineRef.current = clamped;
        void mixerRef.current?.startPlayback(project.clips, project.tracks, clamped, false);
      }
    },
    [project.duration, project.clips, project.tracks, isPlaying]
  );

  const handleStepFrame = useCallback(
    (dir: -1 | 1) => {
      setIsPlaying(false);
      const step = 1 / project.frameRate;
      handleSeek(Number((currentTime + dir * step).toFixed(3)));
    },
    [project.frameRate, currentTime, handleSeek]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    if (!selectedClipId) return;
    const clip = project.clips.find((c) => c.id === selectedClipId);
    if (!clip) return;
    if (currentTime <= clip.startTime + 0.1 || currentTime >= clip.startTime + clip.duration - 0.1) {
      return;
    }

    const leftDur = Number((currentTime - clip.startTime).toFixed(2));
    const rightDur = Number((clip.duration - leftDur).toFixed(2));

    const leftClip: TimelineClip = { ...clip, duration: leftDur };
    const rightClip: TimelineClip = {
      ...structuredClone(clip),
      id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      startTime: currentTime,
      duration: rightDur,
      sourceStart: clip.sourceStart + leftDur * clip.speed,
    };

    updateProject((prev) => ({
      ...prev,
      clips: prev.clips.flatMap((c) => (c.id === clip.id ? [leftClip, rightClip] : [c])),
    }));
    setSelectedClipId(rightClip.id);
  }, [selectedClipId, project.clips, currentTime, updateProject]);

  const handleDeleteSelected = useCallback(
    (ripple: boolean) => {
      if (!selectedClipId) return;
      const target = project.clips.find((c) => c.id === selectedClipId);
      if (!target) return;

      updateProject((prev) => {
        let nextClips = prev.clips.filter((c) => c.id !== selectedClipId);
        if (ripple) {
          nextClips = nextClips.map((c) =>
            c.trackId === target.trackId && c.startTime > target.startTime
              ? { ...c, startTime: Math.max(0, Number((c.startTime - target.duration).toFixed(2))) }
              : c
          );
        }
        return { ...prev, clips: nextClips };
      });
      setSelectedClipId(null);
    },
    [selectedClipId, project.clips, updateProject]
  );

  // Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(1);
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected(magneticEnabled);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleStepFrame,
    handleSplitAtPlayhead,
    handleDeleteSelected,
    magneticEnabled,
    handleUndo,
    handleRedo,
    handleManualSave,
  ]);

  const selectedClip = project.clips.find((c) => c.id === selectedClipId) || null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0B0D10] text-[#F4F5F7]">
      {/* Studio Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-[#252B36] bg-[#101318] px-3 sm:px-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={async () => {
              await handleManualSave();
              onBackToDashboard();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#252B36] bg-[#161B22] px-2.5 py-1.5 text-xs font-medium text-neutral-200 hover:bg-[#1E242E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Projects</span>
          </button>

          <input
            type="text"
            value={project.name}
            onChange={(e) => updateProject((p) => ({ ...p, name: e.target.value }), false)}
            className="w-36 sm:w-52 truncate rounded bg-transparent px-1.5 py-1 text-sm font-semibold text-white hover:bg-[#1A1E25] focus:bg-[#1A1E25] focus:outline-none"
          />

          <span className="hidden md:inline text-[11px] font-mono text-neutral-400">
            {project.resolution.width}×{project.resolution.height} · {project.frameRate} fps · {saveLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="rounded-lg p-2 text-neutral-300 hover:bg-[#1A1E25] disabled:opacity-30"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="rounded-lg p-2 text-neutral-300 hover:bg-[#1A1E25] disabled:opacity-30"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => void handleManualSave()}
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-[#252B36] bg-[#161B22] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-[#1E242E]"
            title="Save project locally"
          >
            <Save className="h-3.5 w-3.5 text-amber-400" />
            Save
          </button>
          <button
            onClick={onOpenSettings}
            className="rounded-lg p-2 text-neutral-300 hover:bg-[#1A1E25]"
            title="Studio Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            onClick={async () => {
              await handleManualSave();
              setIsPlaying(false);
              onOpenExport(project);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </header>

      {/* Main Split: Preview + Inspector */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        <div className="flex-1 min-h-[220px] min-w-0">
          <PreviewPlayer
            project={project}
            currentTime={currentTime}
            isPlaying={isPlaying}
            quality={previewQuality}
            selectedClip={selectedClip}
            onChangeQuality={setPreviewQuality}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeek={handleSeek}
            onStepFrame={handleStepFrame}
            onUpdateClipTransform={(clipId, x, y) =>
              updateClip(
                clipId,
                (c) => ({ ...c, transform: { ...c.transform, x, y } }),
                false
              )
            }
          />
        </div>

        <div className="h-72 lg:h-auto lg:w-80 xl:w-96 shrink-0 overflow-hidden">
          <InspectorPanel
            project={project}
            selectedClip={selectedClip}
            currentTime={currentTime}
            activeTab={inspectorTab}
            copiedEffects={copiedEffects}
            onChangeTab={setInspectorTab}
            onUpdateProject={updateProject}
            onUpdateClip={updateClip}
            onSelectClip={(id) => {
              setSelectedClipId(id);
              if (id) {
                const c = project.clips.find((x) => x.id === id);
                if (c?.type === 'text' || c?.type === 'subtitle') setInspectorTab('text');
                else if (c?.type === 'audio') setInspectorTab('audio');
              }
            }}
            onCopyEffects={setCopiedEffects}
          />
        </div>
      </div>

      {/* Bottom Multi-Track Timeline */}
      <div className="h-64 sm:h-72 shrink-0">
        <MultiTrackTimeline
          tracks={project.tracks}
          clips={project.clips}
          markers={project.markers}
          assets={project.assets}
          duration={project.duration}
          currentTime={currentTime}
          selectedClipId={selectedClipId}
          snapEnabled={snapEnabled}
          magneticEnabled={magneticEnabled}
          hasClipboard={Boolean(clipboardClip)}
          onSelectClip={(id) => {
            setSelectedClipId(id);
            if (id) {
              const found = project.clips.find((c) => c.id === id);
              if (found && inspectorTab === 'media') {
                setInspectorTab(
                  found.type === 'text' || found.type === 'subtitle'
                    ? 'text'
                    : found.type === 'audio'
                    ? 'audio'
                    : 'clip'
                );
              }
            }
          }}
          onSeek={handleSeek}
          onSplitAtPlayhead={handleSplitAtPlayhead}
          onDuplicateSelected={() => {
            if (!selectedClip) return;
            const dup: TimelineClip = {
              ...structuredClone(selectedClip),
              id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              startTime: Number((selectedClip.startTime + selectedClip.duration).toFixed(2)),
            };
            updateProject((prev) => ({ ...prev, clips: [...prev.clips, dup] }));
            setSelectedClipId(dup.id);
          }}
          onCopySelected={() => {
            if (selectedClip) setClipboardClip(structuredClone(selectedClip));
          }}
          onPasteClipboard={() => {
            if (!clipboardClip) return;
            const pasted: TimelineClip = {
              ...structuredClone(clipboardClip),
              id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              startTime: Number(currentTime.toFixed(2)),
            };
            updateProject((prev) => ({ ...prev, clips: [...prev.clips, pasted] }));
            setSelectedClipId(pasted.id);
          }}
          onDeleteSelected={handleDeleteSelected}
          onFreezeSelected={() => {
            if (!selectedClip) return;
            updateClip(selectedClip.id, (c) => ({
              ...c,
              freezeFrame: !c.freezeFrame,
              freezeSourceTime: c.sourceStart + Math.max(0, currentTime - c.startTime) * c.speed,
            }));
          }}
          onGroupToggle={() => {
            if (!selectedClip) return;
            updateClip(selectedClip.id, (c) => ({
              ...c,
              groupId: c.groupId ? undefined : `grp_main`,
            }));
          }}
          onAddMarker={() => {
            updateProject((prev) => ({
              ...prev,
              markers: [
                ...prev.markers,
                {
                  id: `mk_${Date.now()}`,
                  time: Number(currentTime.toFixed(2)),
                  label: `Marker ${prev.markers.length + 1}`,
                  kind: 'manual',
                },
              ],
            }));
          }}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          onToggleMagnetic={() => setMagneticEnabled((m) => !m)}
          onToggleTrackProp={(trackId, prop) => {
            updateProject((prev) => ({
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id === trackId ? { ...t, [prop]: !t[prop] } : t
              ),
            }));
          }}
          onAddTrack={(type: TrackType) => {
            updateProject((prev) => ({
              ...prev,
              tracks: [
                ...prev.tracks,
                {
                  id: `trk_${Date.now()}`,
                  type,
                  name: `${type.charAt(0).toUpperCase() + type.slice(1)} ${prev.tracks.length + 1}`,
                  order: prev.tracks.length + 1,
                  locked: false,
                  visible: true,
                  muted: false,
                  solo: false,
                },
              ],
            }));
          }}
          onMoveClip={(clipId, newStartTime) => {
            updateClip(clipId, (c) => ({ ...c, startTime: newStartTime }), false);
          }}
          onTrimClip={(clipId, edge, deltaSec) => {
            updateClip(
              clipId,
              (c) => {
                if (edge === 'left') {
                  const maxShift = c.duration - 0.25;
                  const shift = Math.max(-c.startTime, Math.min(maxShift, deltaSec));
                  return {
                    ...c,
                    startTime: Number((c.startTime + shift).toFixed(2)),
                    duration: Number((c.duration - shift).toFixed(2)),
                    sourceStart: Math.max(0, Number((c.sourceStart + shift * c.speed).toFixed(2))),
                  };
                }
                const nextDur = Math.max(0.25, Number((c.duration + deltaSec).toFixed(2)));
                return { ...c, duration: nextDur };
              },
              false
            );
          }}
        />
      </div>
    </div>
  );
};
