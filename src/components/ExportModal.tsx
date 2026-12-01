import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Film, ListPlus, Share2, Square, X } from 'lucide-react';
import {
  estimateOutputSizeMb,
  ExportProgressState,
  getExportDimensions,
  runOfflineExport,
  selectSupportedCodec,
} from '../engine/exportEngine';
import { formatDurationShort } from '../engine/projectBuilder';
import { ExportResolution, ExportSettings, Project } from '../types/project';

interface ExportModalProps {
  project: Project;
  onUpdateExportSettings: (settings: ExportSettings) => void;
  onClose: () => void;
}

interface QueuedExport {
  id: string;
  label: string;
  settings: ExportSettings;
  status: 'queued' | 'done' | 'failed';
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  onUpdateExportSettings,
  onClose,
}) => {
  const [settings, setSettings] = useState<ExportSettings>(project.exportSettings);
  const [progress, setProgress] = useState<ExportProgressState>({
    status: 'idle',
    progress: 0,
    currentTime: 0,
    totalDuration: project.duration,
    renderedFrames: 0,
    totalFrames: Math.ceil(project.duration * project.exportSettings.frameRate),
    elapsedSec: 0,
    etaSec: 0,
  });
  const [queue, setQueue] = useState<QueuedExport[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const dims = useMemo(
    () => getExportDimensions(settings.resolution, project.resolution),
    [settings.resolution, project.resolution]
  );

  const estimatedMb = useMemo(
    () => estimateOutputSizeMb(project.duration, settings),
    [project.duration, settings]
  );

  const codecSupport = useMemo(() => selectSupportedCodec(settings), [settings]);

  const applyQualityPreset = (quality: ExportSettings['quality']) => {
    const bitrate = quality === 'draft' ? 4 : quality === 'balanced' ? 8 : quality === 'high' ? 14 : 24;
    const next = { ...settings, quality, videoBitrateMbps: bitrate };
    setSettings(next);
    onUpdateExportSettings(next);
  };

  const handleStartExport = async (overrideSettings?: ExportSettings) => {
    const activeSettings = overrideSettings || settings;
    onUpdateExportSettings(activeSettings);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await runOfflineExport(project, activeSettings, controller.signal, setProgress);
    } catch (err) {
      if (controller.signal.aborted) {
        setProgress((prev) => ({ ...prev, status: 'cancelled' }));
      } else {
        setProgress((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Export failed',
        }));
      }
    }
  };

  const handleAddToQueue = () => {
    setQueue((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}`,
        label: `${settings.resolution} · ${settings.frameRate}fps · ${settings.videoBitrateMbps} Mbps`,
        settings: { ...settings },
        status: 'queued',
      },
    ]);
  };

  const handleRunQueue = async () => {
    for (const item of queue) {
      if (item.status === 'done') continue;
      await handleStartExport(item.settings);
      setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, status: 'done' } : q)));
    }
  };

  const handleDownloadOutput = () => {
    if (!progress.outputBlob || !progress.outputFileName) return;
    const url = URL.createObjectURL(progress.outputBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = progress.outputFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareOutput = async () => {
    if (!progress.outputBlob || !progress.outputFileName) return;
    const file = new File([progress.outputBlob], progress.outputFileName, {
      type: progress.mimeType || 'video/webm',
    });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: project.name, files: [file] });
        return;
      } catch {
        // fallback to download
      }
    }
    handleDownloadOutput();
  };

  const isRendering =
    progress.status === 'preparing' ||
    progress.status === 'rendering' ||
    progress.status === 'finalizing';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#252B36] bg-[#13161B]">
        <div className="flex items-center justify-between border-b border-[#252B36] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Local Render &amp; Export</h2>
            <p className="text-xs text-neutral-400">
              {project.name} · {dims.width}×{dims.height} · {formatDurationShort(project.duration)}
            </p>
          </div>
          <button
            onClick={() => {
              if (isRendering) abortRef.current?.abort();
              onClose();
            }}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {!isRendering && progress.status !== 'completed' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-2">Resolution</label>
                <div className="grid grid-cols-5 gap-2">
                  {(['480p', '720p', '1080p', '1440p', '4k'] as ExportResolution[]).map((res) => (
                    <button
                      key={res}
                      onClick={() => setSettings({ ...settings, resolution: res })}
                      className={`rounded-lg border py-2 text-xs font-mono font-semibold uppercase ${
                        settings.resolution === res
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-[#252B36] bg-[#0B0D10] text-neutral-300 hover:border-neutral-600'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
                {(settings.resolution === '4k' || settings.resolution === '1440p') && (
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    High-resolution rendering demands significant device RAM and hardware encoder throughput.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1.5">Frame Rate</label>
                  <div className="grid grid-cols-5 gap-1 rounded-lg border border-[#252B36] bg-[#0B0D10] p-1">
                    {([24, 25, 30, 50, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        onClick={() => setSettings({ ...settings, frameRate: fps })}
                        className={`rounded py-1.5 text-xs font-mono ${
                          settings.frameRate === fps ? 'bg-amber-500 text-black font-semibold' : 'text-neutral-300'
                        }`}
                      >
                        {fps}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1.5">Quality Preset</label>
                  <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#252B36] bg-[#0B0D10] p-1">
                    {(['draft', 'balanced', 'high', 'master'] as const).map((q) => (
                      <button
                        key={q}
                        onClick={() => applyQualityPreset(q)}
                        className={`rounded py-1.5 text-[11px] capitalize ${
                          settings.quality === q ? 'bg-amber-500 text-black font-semibold' : 'text-neutral-300'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1.5">Container Format</label>
                  <select
                    value={settings.format}
                    onChange={(e) => setSettings({ ...settings, format: e.target.value as 'mp4' | 'webm' })}
                    className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
                  >
                    <option value="mp4">MP4 (if hardware-supported, else WebM)</option>
                    <option value="webm">WebM (VP9 / Opus)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1.5">Audio Bitrate &amp; Rate</label>
                  <div className="flex gap-2">
                    <select
                      value={settings.audioBitrateKbps}
                      onChange={(e) =>
                        setSettings({ ...settings, audioBitrateKbps: Number(e.target.value) as ExportSettings['audioBitrateKbps'] })
                      }
                      className="flex-1 rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-2 text-xs font-mono text-white"
                    >
                      <option value={128}>128 kbps</option>
                      <option value={192}>192 kbps</option>
                      <option value={256}>256 kbps</option>
                      <option value={320}>320 kbps</option>
                    </select>
                    <select
                      value={settings.audioSampleRate}
                      onChange={(e) =>
                        setSettings({ ...settings, audioSampleRate: Number(e.target.value) as 44100 | 48000 })
                      }
                      className="flex-1 rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-2 text-xs font-mono text-white"
                    >
                      <option value={44100}>44.1 kHz</option>
                      <option value={48000}>48 kHz</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-neutral-300">Video Bitrate</span>
                  <span className="font-mono text-amber-400">{settings.videoBitrateMbps} Mbps</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={40}
                  step={1}
                  value={settings.videoBitrateMbps}
                  onChange={(e) => setSettings({ ...settings, videoBitrateMbps: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-3.5 text-xs">
                <div>
                  <div className="text-neutral-400">Output Dimensions</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {dims.width}×{dims.height}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-400">Selected Codec</div>
                  <div className="mt-0.5 truncate font-mono font-semibold text-white">
                    {codecSupport.mimeType}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-400">Estimated Size</div>
                  <div className="mt-0.5 font-mono font-semibold text-amber-400">~{estimatedMb} MB</div>
                </div>
              </div>

              {queue.length > 0 && (
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Export Queue ({queue.length})</span>
                    <button
                      onClick={() => void handleRunQueue()}
                      className="text-xs font-medium text-amber-400 hover:underline"
                    >
                      Run Queue
                    </button>
                  </div>
                  {queue.map((q) => (
                    <div key={q.id} className="flex items-center justify-between text-xs text-neutral-300">
                      <span className="font-mono">{q.label}</span>
                      <span className="capitalize text-neutral-400">{q.status}</span>
                    </div>
                  ))}
                </div>
              )}

              {progress.status === 'error' && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {progress.errorMessage}
                </div>
              )}
            </>
          ) : isRendering ? (
            <div className="py-8 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Film className="h-5 w-5 text-amber-400 animate-pulse" />
                  <div>
                    <div className="text-sm font-semibold text-white capitalize">
                      {progress.status} Timeline Locally...
                    </div>
                    <div className="text-xs font-mono text-neutral-400">
                      Frame {progress.renderedFrames} / {progress.totalFrames} · {progress.currentTime.toFixed(1)}s /{' '}
                      {progress.totalDuration.toFixed(1)}s
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xl font-bold text-amber-400">
                  {Math.round(progress.progress * 100)}%
                </span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-[#0B0D10] border border-[#252B36]">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${Math.round(progress.progress * 100)}%` }}
                />
              </div>

              <div className="flex justify-between text-xs font-mono text-neutral-400">
                <span>Elapsed: {progress.elapsedSec.toFixed(1)}s</span>
                <span>Estimated remaining: {progress.etaSec.toFixed(1)}s</span>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
              <div>
                <h3 className="font-display text-lg font-bold text-white">Render Complete</h3>
                <p className="mt-1 text-xs font-mono text-neutral-400">
                  {progress.outputFileName} ·{' '}
                  {progress.outputBlob ? `${(progress.outputBlob.size / (1024 * 1024)).toFixed(2)} MB` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  onClick={handleDownloadOutput}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-semibold text-black hover:bg-amber-400"
                >
                  <Download className="h-4 w-4" />
                  Save to Device
                </button>
                <button
                  onClick={() => void handleShareOutput()}
                  className="flex items-center gap-2 rounded-lg border border-[#252B36] bg-[#1A1E25] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#252B36]"
                >
                  <Share2 className="h-4 w-4" />
                  Share
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[#252B36] px-6 py-4">
          {isRendering ? (
            <button
              onClick={() => abortRef.current?.abort()}
              className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Cancel Export
            </button>
          ) : progress.status === 'completed' ? (
            <button
              onClick={() => setProgress({ ...progress, status: 'idle', progress: 0 })}
              className="rounded-lg border border-[#252B36] px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-[#1A1E25]"
            >
              Export Another Format
            </button>
          ) : (
            <button
              onClick={handleAddToQueue}
              className="flex items-center gap-2 rounded-lg border border-[#252B36] bg-[#1A1E25] px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-[#252B36]"
            >
              <ListPlus className="h-3.5 w-3.5" />
              Queue Profile
            </button>
          )}

          {!isRendering && progress.status !== 'completed' && (
            <button
              onClick={() => void handleStartExport()}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-black hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              Render Video Offline
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
