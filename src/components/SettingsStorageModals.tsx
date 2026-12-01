import React, { useEffect, useState } from 'react';
import { BookOpen, Cpu, HardDrive, Shield, Trash2, Upload, X } from 'lucide-react';
import { TUTORIAL_GUIDES } from '../data/bundledAssets';
import {
  clearUnusedMediaBlobs,
  getStorageBreakdown,
  listModelSlots,
  saveAppSettings,
  saveModelSlot,
  StorageBreakdown,
} from '../db/localDb';
import { formatBytes } from '../engine/projectBuilder';
import { AppSettings, AspectRatioPreset, ExportResolution, LocalModelSlot, PreviewQuality } from '../types/project';

export const SettingsModal: React.FC<{
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  onClose: () => void;
}> = ({ settings, onUpdate, onClose }) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [models, setModels] = useState<LocalModelSlot[]>([]);

  useEffect(() => {
    void listModelSlots().then(setModels);
  }, []);

  const handleSave = async () => {
    await saveAppSettings(draft);
    onUpdate(draft);
    onClose();
  };

  const handleImportModel = async (slotId: string, file: File | undefined) => {
    if (!file) return;
    const slot = models.find((m) => m.id === slotId);
    if (!slot) return;
    const updated: LocalModelSlot = {
      ...slot,
      installed: true,
      fileName: file.name,
      sizeBytes: file.size,
    };
    await saveModelSlot(updated);
    setModels((prev) => prev.map((m) => (m.id === slotId ? updated : m)));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#252B36] bg-[#13161B]">
        <div className="flex items-center justify-between border-b border-[#252B36] px-6 py-4">
          <h2 className="font-display text-lg font-bold text-white">Studio Settings</h2>
          <button onClick={onClose} className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Preview Quality</label>
              <select
                value={draft.previewQuality}
                onChange={(e) => setDraft({ ...draft, previewQuality: e.target.value as PreviewQuality })}
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
              >
                <option value="performance">Performance (Low-end devices)</option>
                <option value="balanced">Balanced (Recommended)</option>
                <option value="high">High (Full canvas resolution)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Default Export Resolution</label>
              <select
                value={draft.defaultResolution}
                onChange={(e) => setDraft({ ...draft, defaultResolution: e.target.value as ExportResolution })}
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
              >
                <option value="480p">480p SD</option>
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="1440p">1440p QHD</option>
                <option value="4k">4K UHD (Hardware permitting)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Default Frame Rate</label>
              <select
                value={draft.defaultFrameRate}
                onChange={(e) => setDraft({ ...draft, defaultFrameRate: Number(e.target.value) as AppSettings['defaultFrameRate'] })}
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
              >
                <option value={24}>24 FPS (Cinema)</option>
                <option value={25}>25 FPS (PAL)</option>
                <option value={30}>30 FPS (Standard)</option>
                <option value={50}>50 FPS</option>
                <option value={60}>60 FPS (Smooth)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Default Aspect Ratio</label>
              <select
                value={draft.defaultAspectRatio}
                onChange={(e) => setDraft({ ...draft, defaultAspectRatio: e.target.value as AspectRatioPreset })}
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:5">4:5 Portrait</option>
                <option value="21:9">21:9 CinemaScope</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5">Autosave Interval</label>
              <select
                value={draft.autosaveIntervalSec}
                onChange={(e) => setDraft({ ...draft, autosaveIntervalSec: Number(e.target.value) })}
                className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-3 py-2 text-xs text-white"
              >
                <option value={5}>Every 5 seconds</option>
                <option value={15}>Every 15 seconds</option>
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 60 seconds</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-4">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <div className="text-xs font-medium text-white">Hardware Acceleration &amp; GPU Compositing</div>
                <div className="text-[11px] text-neutral-400">Uses device hardware codecs for MediaRecorder &amp; Canvas</div>
              </div>
              <input
                type="checkbox"
                checked={draft.hardwareAcceleration}
                onChange={(e) => setDraft({ ...draft, hardwareAcceleration: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer border-t border-[#1D222C] pt-3">
              <div>
                <div className="text-xs font-medium text-white">Proxy Preview Mode</div>
                <div className="text-[11px] text-neutral-400">Scales preview buffer to 540p for smooth playback on 4K clips</div>
              </div>
              <input
                type="checkbox"
                checked={draft.proxyMode}
                onChange={(e) => setDraft({ ...draft, proxyMode: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <Cpu className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-semibold text-white">On-Device AI Model Registry</h3>
            </div>
            <div className="space-y-2">
              {models.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#252B36] bg-[#0B0D10] p-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">
                      {m.name} · <span className="text-neutral-400">{m.runtime}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-400">{m.description}</div>
                    <div className="mt-1 text-[11px] font-mono text-neutral-500">
                      {m.installed
                        ? m.builtin
                          ? 'Built-in offline engine active'
                          : `Local model linked: ${m.fileName} (${formatBytes(m.sizeBytes || 0)})`
                        : `Not installed · Min ${m.minRamGb} GB RAM`}
                    </div>
                  </div>
                  {!m.builtin && (
                    <label className="cursor-pointer shrink-0 rounded-lg border border-[#252B36] bg-[#1A1E25] px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:bg-[#232832]">
                      <span className="flex items-center gap-1.5">
                        <Upload className="h-3 w-3" />
                        {m.installed ? 'Replace' : 'Import .onnx'}
                      </span>
                      <input
                        type="file"
                        accept=".onnx,.bin,.tflite"
                        className="hidden"
                        onChange={(e) => void handleImportModel(m.id, e.target.files?.[0])}
                      />
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-4">
            <Shield className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-neutral-300 leading-relaxed">
              <strong className="text-white">Offline Privacy Guarantee:</strong> Cinemotion Studio makes zero network requests during editing, media analysis, or video export. All files remain inside your local browser/device sandbox.
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#252B36] px-6 py-4">
          <button onClick={onClose} className="rounded-lg border border-[#252B36] px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-[#1A1E25]">
            Cancel
          </button>
          <button onClick={() => void handleSave()} className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-black hover:bg-amber-400">
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};

export const StorageManagerModal: React.FC<{ onClose: () => void; onChanged: () => void }> = ({
  onClose,
  onChanged,
}) => {
  const [info, setInfo] = useState<StorageBreakdown | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    setInfo(await getStorageBreakdown());
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePurgeUnused = async () => {
    const removed = await clearUnusedMediaBlobs();
    setStatusMsg(`Removed ${removed} unreferenced media cache file(s).`);
    await load();
    onChanged();
  };

  const pct = info && info.quotaBytes > 0 ? Math.min(100, (info.usedBytes / info.quotaBytes) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#252B36] bg-[#13161B] p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white">Local Storage Manager</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-neutral-400 hover:bg-[#1A1E25] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {info ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300">IndexedDB Sandbox Usage</span>
                <span className="font-mono text-white">
                  {formatBytes(info.usedBytes)} / {formatBytes(info.quotaBytes)}
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#1A1E25]">
                <div className="h-full bg-amber-500 transition-all" style={{ width: `${Math.max(2, pct)}%` }} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-3">
                <div className="text-neutral-400">Saved Projects</div>
                <div className="mt-1 font-mono text-base font-semibold text-white">{info.projectsCount}</div>
              </div>
              <div className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-3">
                <div className="text-neutral-400">Cached Media Blobs</div>
                <div className="mt-1 font-mono text-base font-semibold text-white">
                  {info.mediaCount} · {formatBytes(info.mediaBytes)}
                </div>
              </div>
              <div className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-3">
                <div className="text-neutral-400">Custom .cube LUTs</div>
                <div className="mt-1 font-mono text-base font-semibold text-white">{info.lutsCount}</div>
              </div>
              <div className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-3">
                <div className="text-neutral-400">Imported Fonts</div>
                <div className="mt-1 font-mono text-base font-semibold text-white">{info.fontsCount}</div>
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {statusMsg}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => void handlePurgeUnused()}
                className="flex items-center gap-2 rounded-lg border border-[#252B36] bg-[#1A1E25] px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-[#252B36]"
              >
                <Trash2 className="h-3.5 w-3.5 text-amber-400" />
                Clean Unused Media Cache
              </button>
              <button onClick={onClose} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-400">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-neutral-400">Scanning local storage...</div>
        )}
      </div>
    </div>
  );
};

export const TutorialsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#252B36] bg-[#13161B]">
        <div className="flex items-center justify-between border-b border-[#252B36] px-6 py-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white">Offline Studio Guides &amp; Shortcuts</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-4">
            <h3 className="text-xs font-semibold text-amber-400 mb-2">Keyboard Shortcuts</h3>
            <div className="grid grid-cols-2 gap-2 text-xs text-neutral-300">
              <div><span className="font-mono text-white">Space</span> — Play / Pause</div>
              <div><span className="font-mono text-white">S</span> — Split clip at playhead</div>
              <div><span className="font-mono text-white">← / →</span> — Step 1 frame</div>
              <div><span className="font-mono text-white">Delete</span> — Delete selected clip</div>
              <div><span className="font-mono text-white">Ctrl/Cmd + Z</span> — Undo</div>
              <div><span className="font-mono text-white">Ctrl/Cmd + Shift + Z</span> — Redo</div>
            </div>
          </div>

          {TUTORIAL_GUIDES.map((guide, i) => (
            <div key={guide.id} className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  0{i + 1}. {guide.title}
                </h3>
                <span className="text-xs font-mono text-neutral-400">{guide.duration}</span>
              </div>
              <ol className="mt-2.5 space-y-1.5 text-xs text-neutral-300 list-decimal list-inside">
                {guide.steps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
