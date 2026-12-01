import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Film, Image as ImageIcon, Music, Plus, Trash2, Upload, Wand2, X } from 'lucide-react';
import { generateSampleVideoClip, probeMediaFile } from '../engine/audioEngine';
import { createNewProject, formatBytes, formatDurationShort } from '../engine/projectBuilder';
import { AppSettings, AspectRatioPreset, MediaAssetRef, Project } from '../types/project';

interface NewProjectModalProps {
  settings: AppSettings;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

const ASPECT_OPTIONS: Array<{ value: AspectRatioPreset; label: string; dims: string }> = [
  { value: '16:9', label: '16:9 Widescreen', dims: '1920×1080' },
  { value: '9:16', label: '9:16 Vertical Reel', dims: '1080×1920' },
  { value: '1:1', label: '1:1 Square', dims: '1080×1080' },
  { value: '4:5', label: '4:5 Portrait Feed', dims: '1080×1350' },
  { value: '3:4', label: '3:4 Classic Portrait', dims: '1080×1440' },
  { value: '21:9', label: '21:9 CinemaScope', dims: '2560×1080' },
  { value: 'custom', label: 'Custom', dims: 'User defined' },
];

const FPS_OPTIONS: Array<24 | 25 | 30 | 50 | 60> = [24, 25, 30, 50, 60];

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  settings,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('Untitled Cut');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>(settings.defaultAspectRatio);
  const [frameRate, setFrameRate] = useState<24 | 25 | 30 | 50 | 60>(settings.defaultFrameRate);
  const [customW, setCustomW] = useState(1920);
  const [customH, setCustomH] = useState(1080);
  const [selectedMedia, setSelectedMedia] = useState<MediaAssetRef[]>([]);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setBusyMessage(`Importing ${files.length} local file(s)...`);
    try {
      const added: MediaAssetRef[] = [];
      for (const f of Array.from(files)) {
        const { ref } = await probeMediaFile(f);
        added.push(ref);
      }
      setSelectedMedia((prev) => [...prev, ...added]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import media file');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleGenerateDemoClip = async () => {
    setErrorMsg(null);
    setBusyMessage('Synthesizing local motion clip...');
    try {
      const { ref } = await generateSampleVideoClip(`Motion_Clip_${selectedMedia.length + 1}.webm`, 4);
      setSelectedMedia((prev) => [...prev, ref]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate local video clip');
    } finally {
      setBusyMessage(null);
    }
  };

  const moveClip = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= selectedMedia.length) return;
    setSelectedMedia((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const removeClip = (idx: number) => {
    setSelectedMedia((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreate = async () => {
    setBusyMessage('Initializing offline timeline...');
    try {
      const project = await createNewProject({
        name,
        aspectRatio,
        frameRate,
        customW,
        customH,
        initialMedia: selectedMedia,
      });
      onCreated(project);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project');
      setBusyMessage(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#252B36] bg-[#13161B]">
        <div className="flex items-center justify-between border-b border-[#252B36] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">New Studio Project</h2>
            <p className="text-xs text-neutral-400">
              Configure canvas aspect, frame rate, and initial timeline sequence
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                Project Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter project title"
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                Frame Rate
              </label>
              <div className="grid grid-cols-5 gap-1.5 rounded-lg border border-[#252B36] bg-[#0B0D10] p-1">
                {FPS_OPTIONS.map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => setFrameRate(fps)}
                    className={`rounded-md py-1.5 text-xs font-mono font-medium transition-colors ${
                      frameRate === fps
                        ? 'bg-amber-500 text-black'
                        : 'text-neutral-300 hover:bg-[#1A1E25]'
                    }`}
                  >
                    {fps}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-2">
              Aspect Ratio &amp; Canvas Dimensions
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAspectRatio(opt.value)}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    aspectRatio === opt.value
                      ? 'border-amber-500 bg-amber-500/10 text-white'
                      : 'border-[#252B36] bg-[#0B0D10] text-neutral-300 hover:border-neutral-600'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="mt-0.5 text-[11px] font-mono text-neutral-400">{opt.dims}</div>
                </button>
              ))}
            </div>

            {aspectRatio === 'custom' && (
              <div className="mt-3 flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-400">W</span>
                  <input
                    type="number"
                    min={320}
                    max={3840}
                    value={customW}
                    onChange={(e) => setCustomW(Number(e.target.value))}
                    className="w-24 rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <span className="text-neutral-500">×</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-400">H</span>
                  <input
                    type="number"
                    min={240}
                    max={3840}
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value))}
                    className="w-24 rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-medium text-neutral-300">
                Local Media Sequence ({selectedMedia.length} clips)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateDemoClip}
                  disabled={Boolean(busyMessage)}
                  className="flex items-center gap-1.5 rounded-lg border border-[#252B36] bg-[#1A1E25] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-[#232832] disabled:opacity-50"
                >
                  <Wand2 className="h-3.5 w-3.5 text-amber-400" />
                  Generate Sample Video
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={Boolean(busyMessage)}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Pick Local Media
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,image/*,audio/*"
                className="hidden"
                onChange={(e) => void handleImportFiles(e.target.files)}
              />
            </div>

            {selectedMedia.length === 0 ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#2F3746] bg-[#0B0D10] py-8 text-center hover:border-amber-500/50 transition-colors"
              >
                <Plus className="h-6 w-6 text-neutral-400" />
                <p className="mt-2 text-xs font-medium text-neutral-300">
                  Select videos, photos, or audio from your device — or start with an empty timeline
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Files stay 100% on-device in local IndexedDB storage
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {selectedMedia.map((m, idx) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#252B36] bg-[#0B0D10] p-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-[#1A1E25]">
                        {m.thumbnailDataUrl ? (
                          <img
                            src={m.thumbnailDataUrl}
                            alt={m.name}
                            className="h-full w-full object-cover"
                          />
                        ) : m.kind === 'audio' ? (
                          <Music className="h-4 w-4 text-emerald-400" />
                        ) : m.kind === 'image' ? (
                          <ImageIcon className="h-4 w-4 text-sky-400" />
                        ) : (
                          <Film className="h-4 w-4 text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-white">{m.name}</div>
                        <div className="text-[11px] font-mono text-neutral-400">
                          {m.kind.toUpperCase()} · {formatDurationShort(m.duration)} · {formatBytes(m.size)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveClip(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1.5 text-neutral-400 hover:bg-[#1A1E25] hover:text-white disabled:opacity-30"
                        title="Move earlier"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClip(idx, 1)}
                        disabled={idx === selectedMedia.length - 1}
                        className="rounded p-1.5 text-neutral-400 hover:bg-[#1A1E25] hover:text-white disabled:opacity-30"
                        title="Move later"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeClip(idx)}
                        className="rounded p-1.5 text-neutral-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {busyMessage && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              {busyMessage}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#252B36] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#252B36] px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-[#1A1E25]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={Boolean(busyMessage)}
            className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            Create Timeline
          </button>
        </div>
      </div>
    </div>
  );
};
