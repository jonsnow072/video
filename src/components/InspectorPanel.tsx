import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Captions,
  Cpu,
  Diamond,
  Download,
  Film,
  Layers,
  Mic,
  Palette,
  Plus,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  BUNDLED_ASSETS,
  BUNDLED_FONTS,
  BUNDLED_LUTS,
  EFFECT_CATALOG,
  TRANSITION_CATALOG,
} from '../data/bundledAssets';
import {
  listLuts,
  listPresets,
  saveLut,
  saveMediaBlob,
  savePreset,
  StoredLut,
} from '../db/localDb';
import { generateLocalSfxWav, generateSampleVideoClip, probeMediaFile } from '../engine/audioEngine';
import { parseCubeLut } from '../engine/colorEngine';
import {
  detectAudioBeats,
  detectSceneCutsOnClip,
  detectSilencesOnClip,
  generateAutoReframeKeyframes,
} from '../engine/localAiEngine';
import { parseSrt, serializeSrt } from '../engine/srtParser';
import {
  AspectRatioPreset,
  BlendModeType,
  createDefaultClip,
  createDefaultColorGrade,
  createDefaultTextConfig,
  EasingType,
  EffectItem,
  getDimensionsForAspect,
  KeyframeProperty,
  MaskShapeType,
  MediaAssetRef,
  Project,
  SavedPreset,
  SubtitleCue,
  TextAnimationType,
  TimelineClip,
  TimelineMarker,
  TransitionType,
} from '../types/project';

export type InspectorTab =
  | 'media'
  | 'clip'
  | 'keyframes'
  | 'color'
  | 'effects'
  | 'chroma'
  | 'text'
  | 'audio'
  | 'ai';

interface InspectorPanelProps {
  project: Project;
  selectedClip: TimelineClip | null;
  currentTime: number;
  activeTab: InspectorTab;
  copiedEffects: EffectItem[];
  onChangeTab: (tab: InspectorTab) => void;
  onUpdateProject: (updater: (prev: Project) => Project, recordHistory?: boolean) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip, recordHistory?: boolean) => void;
  onSelectClip: (clipId: string | null) => void;
  onCopyEffects: (effects: EffectItem[]) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selectedClip,
  currentTime,
  activeTab,
  copiedEffects,
  onChangeTab,
  onUpdateProject,
  onUpdateClip,
  onSelectClip,
  onCopyEffects,
}) => {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [customLuts, setCustomLuts] = useState<StoredLut[]>([]);
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [selectedKfProp, setSelectedKfProp] = useState<KeyframeProperty>('scale');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<BlobPart[]>([]);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const srtInputRef = useRef<HTMLInputElement>(null);
  const relinkInputRef = useRef<HTMLInputElement>(null);
  const [relinkTargetId, setRelinkTargetId] = useState<string | null>(null);

  useEffect(() => {
    void listLuts().then(setCustomLuts);
    void listPresets().then(setSavedPresets);
  }, []);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const ensureTrackId = (proj: Project, preferredType: TimelineClip['type']): string => {
    const map: Record<TimelineClip['type'], string> = {
      video: 'video',
      image: 'overlay',
      audio: 'audio',
      text: 'text',
      subtitle: 'subtitle',
      sticker: 'sticker',
      adjustment: 'adjustment',
    };
    const match = proj.tracks.find((t) => t.type === map[preferredType]) || proj.tracks[0];
    return match.id;
  };

  const addMediaAssetToTimeline = (asset: MediaAssetRef) => {
    onUpdateProject((prev) => {
      const clipType: TimelineClip['type'] =
        asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : 'video';
      const trackId = ensureTrackId(prev, clipType);
      const trackClips = prev.clips.filter((c) => c.trackId === trackId);
      const endPos = trackClips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
      const dur = asset.kind === 'image' ? 5 : Math.max(0.5, asset.duration);

      const newClip = createDefaultClip({
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        trackId,
        type: clipType,
        name: asset.name,
        mediaId: asset.id,
        startTime: endPos,
        duration: dur,
        sourceStart: 0,
        sourceDuration: dur,
      });

      const hasAsset = prev.assets.some((a) => a.id === asset.id);
      setTimeout(() => onSelectClip(newClip.id), 0);
      return {
        ...prev,
        assets: hasAsset ? prev.assets : [...prev.assets, asset],
        thumbnailDataUrl: prev.thumbnailDataUrl || asset.thumbnailDataUrl,
        clips: [...prev.clips, newClip],
      };
    });
    notify(`Added "${asset.name}" to timeline`);
  };

  const handleImportMediaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const { ref } = await probeMediaFile(f);
        addMediaAssetToTimeline(ref);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Media import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRelinkMedia = async (file: File | undefined) => {
    if (!file || !relinkTargetId) return;
    const { stored, ref } = await probeMediaFile(file);
    await saveMediaBlob({ ...stored, id: relinkTargetId });
    onUpdateProject((prev) => ({
      ...prev,
      assets: prev.assets.map((a) =>
        a.id === relinkTargetId ? { ...ref, id: relinkTargetId, missing: false } : a
      ),
    }));
    setRelinkTargetId(null);
    notify(`Relinked "${file.name}"`);
  };

  const handleAddTextClip = () => {
    onUpdateProject((prev) => {
      const trackId = ensureTrackId(prev, 'text');
      const clip = createDefaultClip({
        id: `clip_txt_${Date.now()}`,
        trackId,
        type: 'text',
        name: 'Title Text',
        startTime: currentTime,
        duration: 4,
        text: createDefaultTextConfig('CINEMOTION'),
      });
      setTimeout(() => onSelectClip(clip.id), 0);
      return { ...prev, clips: [...prev.clips, clip] };
    });
    onChangeTab('text');
  };

  const handleAddSubtitleClip = () => {
    onUpdateProject((prev) => {
      const trackId = ensureTrackId(prev, 'subtitle');
      const clip = createDefaultClip({
        id: `clip_sub_${Date.now()}`,
        trackId,
        type: 'subtitle',
        name: 'Subtitles',
        startTime: 0,
        duration: Math.max(6, prev.duration),
        karaokeHighlight: true,
        subtitleCues: [
          { id: `cue_${Date.now()}_1`, start: 0.4, end: 2.6, text: 'Shot offline with Cinemotion Studio' },
          { id: `cue_${Date.now()}_2`, start: 2.8, end: 5.2, text: 'Tap to customize timing or import .SRT' },
        ],
      });
      setTimeout(() => onSelectClip(clip.id), 0);
      return { ...prev, clips: [...prev.clips, clip] };
    });
    onChangeTab('text');
  };

  const handleAddAdjustmentLayer = () => {
    onUpdateProject((prev) => {
      const trackId = ensureTrackId(prev, 'adjustment');
      const clip = createDefaultClip({
        id: `clip_adj_${Date.now()}`,
        trackId,
        type: 'adjustment',
        name: 'Adjustment Layer',
        startTime: currentTime,
        duration: 4,
      });
      setTimeout(() => onSelectClip(clip.id), 0);
      return { ...prev, clips: [...prev.clips, clip] };
    });
    onChangeTab('effects');
  };

  const handleAddBundledSticker = (assetId: string, name: string) => {
    onUpdateProject((prev) => {
      const trackId = ensureTrackId(prev, 'sticker');
      const clip = createDefaultClip({
        id: `clip_stk_${Date.now()}`,
        trackId,
        type: 'sticker',
        name,
        bundledAssetId: assetId,
        startTime: currentTime,
        duration: 4,
        transform: {
          x: 0,
          y: 0,
          scale: 0.45,
          rotation: 0,
          opacity: 100,
          flipH: false,
          flipV: false,
          blendMode: 'source-over',
        },
      });
      setTimeout(() => onSelectClip(clip.id), 0);
      return { ...prev, clips: [...prev.clips, clip] };
    });
  };

  const handleImportCubeLut = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const lut = parseCubeLut(file.name, text);
      await saveLut(lut);
      setCustomLuts(await listLuts());
      if (selectedClip) {
        onUpdateClip(selectedClip.id, (c) => ({
          ...c,
          colorGrade: { ...c.colorGrade, lutId: lut.id, lutIntensity: 100 },
        }));
      }
      notify(`Imported LUT "${lut.name}"`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid .cube LUT');
    }
  };

  const handleImportFont = async (file: File | undefined) => {
    if (!file) return;
    try {
      const fontName = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
      const buf = await file.arrayBuffer();
      const face = new FontFace(fontName, buf);
      await face.load();
      document.fonts.add(face);
      await saveMediaBlob({
        id: `font_${Date.now()}`,
        name: fontName,
        kind: 'font',
        mimeType: file.type || 'font/ttf',
        size: file.size,
        duration: 0,
        width: 0,
        height: 0,
        blob: file,
        createdAt: Date.now(),
      });
      if (selectedClip?.text) {
        onUpdateClip(selectedClip.id, (c) => ({
          ...c,
          text: c.text ? { ...c.text, fontFamily: fontName } : c.text,
        }));
      }
      notify(`Loaded local font "${fontName}"`);
    } catch {
      notify('Could not parse font file');
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (isRecordingVoice && voiceRecorderRef.current) {
      voiceRecorderRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) voiceChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(voiceChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `Voiceover_${new Date().toLocaleTimeString()}.webm`, {
          type: 'audio/webm',
        });
        const { ref } = await probeMediaFile(file);
        addMediaAssetToTimeline(ref);
      };
      voiceRecorderRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
      notify('Recording offline voiceover...');
    } catch {
      notify('Microphone permission required for voice recording');
    }
  };

  const handleRunSilenceDetector = async () => {
    if (!selectedClip) return notify('Select a video or audio clip first');
    setBusy(true);
    try {
      const silences = await detectSilencesOnClip(selectedClip);
      if (silences.length === 0) {
        notify('No silent pauses detected above threshold');
      } else {
        const markers: TimelineMarker[] = silences.map((s, idx) => ({
          id: `sil_${Date.now()}_${idx}`,
          time: Number(s.start.toFixed(2)),
          label: `Silence (${s.duration.toFixed(1)}s)`,
          kind: 'manual',
        }));
        onUpdateProject((prev) => ({ ...prev, markers: [...prev.markers, ...markers] }));
        notify(`Detected ${silences.length} silent segment(s) and marked timeline`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunBeatDetector = async () => {
    if (!selectedClip) return notify('Select an audio or video clip first');
    setBusy(true);
    try {
      const beats = await detectAudioBeats(selectedClip);
      onUpdateProject((prev) => ({ ...prev, markers: [...prev.markers, ...beats] }));
      notify(`Placed ${beats.length} beat markers on timeline`);
    } finally {
      setBusy(false);
    }
  };

  const handleRunSceneDetector = async () => {
    if (!selectedClip || selectedClip.type !== 'video') return notify('Select a video clip first');
    setBusy(true);
    try {
      const scenes = await detectSceneCutsOnClip(selectedClip);
      onUpdateProject((prev) => ({ ...prev, markers: [...prev.markers, ...scenes] }));
      notify(`Detected ${scenes.length} scene cut(s)`);
    } finally {
      setBusy(false);
    }
  };

  const handleRunAutoReframe = async () => {
    if (!selectedClip) return notify('Select a video or image clip first');
    setBusy(true);
    try {
      const kfs = await generateAutoReframeKeyframes(selectedClip);
      onUpdateClip(selectedClip.id, (c) => ({
        ...c,
        keyframes: [...c.keyframes.filter((k) => k.property !== 'x'), ...kfs],
      }));
      notify(`Generated ${kfs.length} Auto-Reframe motion keyframes`);
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'media', label: 'Media', icon: Film },
    { id: 'clip', label: 'Clip', icon: Sliders },
    { id: 'keyframes', label: 'Keys', icon: Diamond },
    { id: 'color', label: 'Color', icon: Palette },
    { id: 'effects', label: 'FX/Tr', icon: Sparkles },
    { id: 'chroma', label: 'Mask', icon: Layers },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'audio', label: 'Audio', icon: AudioWaveform },
    { id: 'ai', label: 'AI/Lib', icon: Cpu },
  ];

  const localClipTime = selectedClip ? Math.max(0, Number((currentTime - selectedClip.startTime).toFixed(2))) : 0;

  return (
    <div className="flex h-full flex-col border-l border-[#252B36] bg-[#101318]">
      {/* Tab Strip */}
      <div className="flex overflow-x-auto border-b border-[#252B36] bg-[#0D1015] px-1.5 py-1.5 gap-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onChangeTab(t.id)}
              className={`flex shrink-0 flex-col items-center justify-center rounded-lg px-2.5 py-1.5 text-[10px] font-medium transition-colors ${
                active ? 'bg-amber-500 text-black' : 'text-neutral-400 hover:bg-[#1A1E25] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 mb-0.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {statusMsg && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            {statusMsg}
          </div>
        )}

        {/* TAB: MEDIA */}
        {activeTab === 'media' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => mediaInputRef.current?.click()}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Media
              </button>
              <button
                onClick={async () => {
                  setBusy(true);
                  try {
                    const { ref } = await generateSampleVideoClip(`Demo_Motion_${project.assets.length + 1}.webm`, 4);
                    addMediaAssetToTimeline(ref);
                  } finally {
                    setBusy(false);
                  }
                }}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#252B36] bg-[#1A1E25] py-2 text-xs font-medium text-white hover:bg-[#252B36] disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5 text-amber-400" />
                Sample Video
              </button>
              <input
                ref={mediaInputRef}
                type="file"
                multiple
                accept="video/*,image/*,audio/*"
                className="hidden"
                onChange={(e) => void handleImportMediaFiles(e.target.files)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={handleAddTextClip}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#252B36] bg-[#13161B] py-2 text-[11px] text-neutral-200 hover:border-amber-500/50"
              >
                <Type className="h-3.5 w-3.5 text-amber-400" />
                + Text
              </button>
              <button
                onClick={handleAddSubtitleClip}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#252B36] bg-[#13161B] py-2 text-[11px] text-neutral-200 hover:border-amber-500/50"
              >
                <Captions className="h-3.5 w-3.5 text-orange-400" />
                + Subtitles
              </button>
              <button
                onClick={handleAddAdjustmentLayer}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#252B36] bg-[#13161B] py-2 text-[11px] text-neutral-200 hover:border-amber-500/50"
              >
                <Layers className="h-3.5 w-3.5 text-violet-400" />
                + Adjust
              </button>
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-semibold text-neutral-300">
                Project Media Bin ({project.assets.length})
              </h4>
              {project.assets.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#252B36] p-4 text-center text-[11px] text-neutral-500">
                  Import videos, images, or audio files above.
                </p>
              ) : (
                <div className="space-y-2">
                  {project.assets.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#252B36] bg-[#0B0D10] p-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-white">{a.name}</div>
                        <div className="text-[10px] font-mono text-neutral-400">
                          {a.kind.toUpperCase()} · {a.duration.toFixed(1)}s
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            setRelinkTargetId(a.id);
                            relinkInputRef.current?.click();
                          }}
                          className="rounded border border-[#252B36] px-2 py-1 text-[10px] text-neutral-300 hover:bg-[#1A1E25]"
                          title="Relink missing or replacement media file"
                        >
                          Relink
                        </button>
                        <button
                          onClick={() => addMediaAssetToTimeline(a)}
                          className="rounded bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <input
                ref={relinkInputRef}
                type="file"
                accept="video/*,image/*,audio/*"
                className="hidden"
                onChange={(e) => void handleRelinkMedia(e.target.files?.[0])}
              />
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-semibold text-neutral-300">Canvas Aspect &amp; Background</h4>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {(['16:9', '9:16', '1:1', '4:5', '3:4', '21:9'] as AspectRatioPreset[]).map((ar) => (
                  <button
                    key={ar}
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        aspectRatio: ar,
                        resolution: getDimensionsForAspect(ar),
                      }))
                    }
                    className={`rounded border py-1 text-[11px] font-mono ${
                      project.aspectRatio === ar
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-[#252B36] bg-[#0B0D10] text-neutral-300'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={project.background.mode}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      background: { ...prev.background, mode: e.target.value as Project['background']['mode'] },
                    }))
                  }
                  className="flex-1 rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="black">Black Letterbox</option>
                  <option value="blur">Blurred Fill Background</option>
                  <option value="solid">Solid Color Background</option>
                </select>
                {project.background.mode === 'solid' && (
                  <input
                    type="color"
                    value={project.background.color}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        background: { ...prev.background, color: e.target.value },
                      }))
                    }
                    className="h-8 w-10 rounded border border-[#252B36] bg-transparent"
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: CLIP PROPERTIES */}
        {activeTab === 'clip' && (
          <>
            {!selectedClip ? (
              <p className="py-8 text-center text-neutral-500">Select a clip on the timeline to edit its properties.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white truncate">{selectedClip.name}</span>
                  <span className="font-mono text-[10px] text-neutral-400 uppercase">{selectedClip.type}</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-neutral-400">Pos X</span>
                      <span className="font-mono text-white">{selectedClip.transform.x}%</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={0.5}
                      value={selectedClip.transform.x}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, x: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-neutral-400">Pos Y</span>
                      <span className="font-mono text-white">{selectedClip.transform.y}%</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={0.5}
                      value={selectedClip.transform.y}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, y: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-neutral-400">Scale</span>
                      <span className="font-mono text-white">{selectedClip.transform.scale.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={3.5}
                      step={0.05}
                      value={selectedClip.transform.scale}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, scale: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-neutral-400">Rotation</span>
                      <span className="font-mono text-white">{selectedClip.transform.rotation}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={selectedClip.transform.rotation}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, rotation: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-neutral-400">Opacity</span>
                    <span className="font-mono text-white">{selectedClip.transform.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={selectedClip.transform.opacity}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, opacity: Number(e.target.value) },
                      }))
                    }
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, flipH: !c.transform.flipH },
                      }))
                    }
                    className={`rounded-lg border py-1.5 text-xs ${
                      selectedClip.transform.flipH
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-[#252B36] bg-[#0B0D10] text-neutral-300'
                    }`}
                  >
                    Flip Horizontal
                  </button>
                  <button
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, flipV: !c.transform.flipV },
                      }))
                    }
                    className={`rounded-lg border py-1.5 text-xs ${
                      selectedClip.transform.flipV
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-[#252B36] bg-[#0B0D10] text-neutral-300'
                    }`}
                  >
                    Flip Vertical
                  </button>
                </div>

                <div>
                  <label className="block text-neutral-400 mb-1">Blend Mode</label>
                  <select
                    value={selectedClip.transform.blendMode}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, blendMode: e.target.value as BlendModeType },
                      }))
                    }
                    className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="source-over">Normal</option>
                    <option value="screen">Screen (Light Leaks)</option>
                    <option value="multiply">Multiply</option>
                    <option value="overlay">Overlay</option>
                    <option value="lighten">Lighten</option>
                    <option value="darken">Darken</option>
                  </select>
                </div>

                <div className="border-t border-[#252B36] pt-3 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-neutral-300 font-medium">Speed Control</span>
                    <span className="font-mono text-amber-400">{selectedClip.speed.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={selectedClip.speed}
                    onChange={(e) => {
                      const nextSpeed = Number(e.target.value);
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        speed: nextSpeed,
                        duration: Number(Math.max(0.3, (c.sourceDuration - c.sourceStart) / nextSpeed).toFixed(2)),
                      }));
                    }}
                    className="w-full"
                  />
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({ ...c, reverse: !c.reverse }))
                      }
                      className={`rounded-lg border py-1.5 text-xs ${
                        selectedClip.reverse
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-[#252B36] bg-[#0B0D10] text-neutral-300'
                      }`}
                    >
                      Reverse Playback
                    </button>
                    <button
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          freezeFrame: !c.freezeFrame,
                          freezeSourceTime: c.sourceStart + Math.max(0, currentTime - c.startTime) * c.speed,
                        }))
                      }
                      className={`rounded-lg border py-1.5 text-xs ${
                        selectedClip.freezeFrame
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                          : 'border-[#252B36] bg-[#0B0D10] text-neutral-300'
                      }`}
                    >
                      Freeze Frame
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#252B36] pt-3 space-y-2">
                  <span className="block text-neutral-300 font-medium">Crop Edges</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
                      <div key={edge}>
                        <div className="flex justify-between text-[11px] text-neutral-400 capitalize">
                          <span>{edge}</span>
                          <span className="font-mono">{Math.round(selectedClip.crop[edge] * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.45}
                          step={0.01}
                          value={selectedClip.crop[edge]}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              crop: { ...c.crop, [edge]: Number(e.target.value) },
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB: KEYFRAMES & GRAPH EDITOR */}
        {activeTab === 'keyframes' && (
          <>
            {!selectedClip ? (
              <p className="py-8 text-center text-neutral-500">Select any clip to animate keyframes.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Keyframe Studio</span>
                  <span className="font-mono text-[11px] text-amber-400">t = {localClipTime}s</span>
                </div>

                <div>
                  <label className="block text-neutral-400 mb-1">Animated Property</label>
                  <select
                    value={selectedKfProp}
                    onChange={(e) => setSelectedKfProp(e.target.value as KeyframeProperty)}
                    className="w-full rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="x">Position X (%)</option>
                    <option value="y">Position Y (%)</option>
                    <option value="scale">Scale (×)</option>
                    <option value="rotation">Rotation (°)</option>
                    <option value="opacity">Opacity (%)</option>
                    <option value="blur">Gaussian Blur (px)</option>
                    <option value="volume">Audio Volume (%)</option>
                    <option value="effectIntensity">Effect Intensity (%)</option>
                    <option value="maskScale">Mask Scale</option>
                  </select>
                </div>

                <button
                  onClick={() => {
                    const baseVal =
                      selectedKfProp === 'x'
                        ? selectedClip.transform.x
                        : selectedKfProp === 'y'
                        ? selectedClip.transform.y
                        : selectedKfProp === 'scale'
                        ? selectedClip.transform.scale
                        : selectedKfProp === 'rotation'
                        ? selectedClip.transform.rotation
                        : selectedKfProp === 'opacity'
                        ? selectedClip.transform.opacity
                        : selectedKfProp === 'volume'
                        ? selectedClip.audio.volume
                        : selectedKfProp === 'maskScale'
                        ? selectedClip.mask.scaleX
                        : 100;

                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      keyframes: [
                        ...c.keyframes.filter(
                          (k) => !(k.property === selectedKfProp && Math.abs(k.time - localClipTime) < 0.08)
                        ),
                        {
                          id: `kf_${Date.now()}`,
                          property: selectedKfProp,
                          time: localClipTime,
                          value: baseVal,
                          easing: 'ease-in-out',
                          bezier: { p1x: 0.42, p1y: 0, p2x: 0.58, p2y: 1 },
                        },
                      ],
                    }));
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-black hover:bg-amber-400"
                >
                  <Diamond className="h-3.5 w-3.5 fill-current" />
                  Add Keyframe at {localClipTime}s
                </button>

                {/* Visual Bezier Curve Preview */}
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3">
                  <div className="mb-2 text-[11px] font-medium text-neutral-300">Easing Graph</div>
                  <svg viewBox="0 0 120 80" className="h-24 w-full rounded bg-[#07090C] border border-[#1E242E]">
                    <line x1="10" y1="70" x2="110" y2="10" stroke="#252B36" strokeDasharray="3 3" />
                    <path
                      d="M 10 70 C 52 70, 68 10, 110 10"
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2.5"
                    />
                    <circle cx="10" cy="70" r="3.5" fill="#FBBF24" />
                    <circle cx="110" cy="10" r="3.5" fill="#FBBF24" />
                  </svg>
                </div>

                {/* Keyframe List */}
                <div className="space-y-2">
                  {selectedClip.keyframes
                    .filter((k) => k.property === selectedKfProp)
                    .sort((a, b) => a.time - b.time)
                    .map((kf) => (
                      <div
                        key={kf.id}
                        className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] text-amber-300">
                            {kf.time.toFixed(2)}s
                          </span>
                          <button
                            onClick={() =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                keyframes: c.keyframes.filter((x) => x.id !== kf.id),
                              }))
                            }
                            className="text-neutral-500 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            step={0.1}
                            value={kf.value}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                keyframes: c.keyframes.map((x) =>
                                  x.id === kf.id ? { ...x, value: Number(e.target.value) } : x
                                ),
                              }))
                            }
                            className="rounded border border-[#252B36] bg-[#13161B] px-2 py-1 font-mono text-xs text-white"
                          />
                          <select
                            value={kf.easing}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                keyframes: c.keyframes.map((x) =>
                                  x.id === kf.id ? { ...x, easing: e.target.value as EasingType } : x
                                ),
                              }))
                            }
                            className="rounded border border-[#252B36] bg-[#13161B] px-2 py-1 text-xs text-white"
                          >
                            <option value="linear">Linear</option>
                            <option value="ease-in">Ease In</option>
                            <option value="ease-out">Ease Out</option>
                            <option value="ease-in-out">Ease In-Out</option>
                            <option value="bezier">Custom Bezier</option>
                          </select>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB: COLOR GRADING STUDIO */}
        {activeTab === 'color' && (
          <>
            {!selectedClip ? (
              <p className="py-8 text-center text-neutral-500">Select a visual clip to grade colors.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Color Grading &amp; LUTs</span>
                  <button
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        colorGrade: createDefaultColorGrade(),
                      }))
                    }
                    className="text-[11px] text-amber-400 hover:underline"
                  >
                    Reset Grade
                  </button>
                </div>

                {/* LUT Selector + .cube Import */}
                <div className="space-y-2 rounded-xl border border-[#252B36] bg-[#0B0D10] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-neutral-300">LUT Profile</span>
                    <button
                      onClick={() => lutInputRef.current?.click()}
                      className="flex items-center gap-1 text-[11px] text-amber-400 hover:underline"
                    >
                      <Upload className="h-3 w-3" />
                      Import .cube
                    </button>
                    <input
                      ref={lutInputRef}
                      type="file"
                      accept=".cube"
                      className="hidden"
                      onChange={(e) => void handleImportCubeLut(e.target.files?.[0])}
                    />
                  </div>
                  <select
                    value={selectedClip.colorGrade.lutId || ''}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        colorGrade: { ...c.colorGrade, lutId: e.target.value || null },
                      }))
                    }
                    className="w-full rounded-lg border border-[#252B36] bg-[#13161B] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">No LUT Applied</option>
                    {BUNDLED_LUTS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.category})
                      </option>
                    ))}
                    {customLuts.map((l) => (
                      <option key={l.id} value={l.id}>
                        [Custom .cube] {l.name}
                      </option>
                    ))}
                  </select>
                  {selectedClip.colorGrade.lutId && (
                    <div>
                      <div className="flex justify-between text-[11px] text-neutral-400">
                        <span>LUT Intensity</span>
                        <span className="font-mono">{selectedClip.colorGrade.lutIntensity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedClip.colorGrade.lutIntensity}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            colorGrade: { ...c.colorGrade, lutIntensity: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  )}
                </div>

                {/* Primary Sliders */}
                <div className="space-y-2.5">
                  {(
                    [
                      ['exposure', 'Exposure', -100, 100],
                      ['brightness', 'Brightness', -100, 100],
                      ['contrast', 'Contrast', -100, 100],
                      ['saturation', 'Saturation', -100, 100],
                      ['temperature', 'Temperature', -100, 100],
                      ['tint', 'Tint', -100, 100],
                      ['highlights', 'Highlights', -100, 100],
                      ['shadows', 'Shadows', -100, 100],
                      ['vignette', 'Vignette', 0, 100],
                      ['hslHue', 'HSL Hue', -180, 180],
                    ] as const
                  ).map(([key, label, min, max]) => (
                    <div key={key}>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-neutral-300">{label}</span>
                        <span className="font-mono text-white">{selectedClip.colorGrade[key]}</span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        value={selectedClip.colorGrade[key]}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            colorGrade: { ...c.colorGrade, [key]: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>

                {/* Color Wheels Lift / Gain */}
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-2">
                  <div className="text-[11px] font-medium text-neutral-300">Lift (Shadows) &amp; Gain (Highlights)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['r', 'g', 'b'] as const).map((ch) => (
                      <div key={ch}>
                        <div className="text-[10px] font-mono uppercase text-neutral-400">
                          Lift {ch}: {selectedClip.colorGrade.wheelLift[ch]}
                        </div>
                        <input
                          type="range"
                          min={-60}
                          max={60}
                          value={selectedClip.colorGrade.wheelLift[ch]}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              colorGrade: {
                                ...c.colorGrade,
                                wheelLift: { ...c.colorGrade.wheelLift, [ch]: Number(e.target.value) },
                              },
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Save Custom Preset */}
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Save grade preset name..."
                      className="flex-1 rounded border border-[#252B36] bg-[#13161B] px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      onClick={async () => {
                        if (!presetName.trim()) return;
                        await savePreset({
                          id: `pre_${Date.now()}`,
                          name: presetName.trim(),
                          kind: 'color',
                          colorGrade: selectedClip.colorGrade,
                          createdAt: Date.now(),
                        });
                        setPresetName('');
                        setSavedPresets(await listPresets());
                        notify('Saved color preset locally');
                      }}
                      className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black"
                    >
                      Save
                    </button>
                  </div>
                  {savedPresets.filter((p) => p.kind === 'color').length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {savedPresets
                        .filter((p) => p.kind === 'color')
                        .map((p) => (
                          <button
                            key={p.id}
                            onClick={() => {
                              if (p.colorGrade) {
                                onUpdateClip(selectedClip.id, (c) => ({
                                  ...c,
                                  colorGrade: { ...p.colorGrade! },
                                }));
                              }
                            }}
                            className="rounded border border-[#252B36] bg-[#13161B] px-2 py-1 text-[11px] text-neutral-200 hover:border-amber-500"
                          >
                            {p.name}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB: TRANSITIONS & EFFECTS */}
        {activeTab === 'effects' && (
          <>
            {!selectedClip ? (
              <p className="py-8 text-center text-neutral-500">Select a clip to apply transitions and effects.</p>
            ) : (
              <div className="space-y-5">
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-2.5">
                  <div className="font-semibold text-white">Transition In</div>
                  <select
                    value={selectedClip.transitionIn.type}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transitionIn: { ...c.transitionIn, type: e.target.value as TransitionType },
                      }))
                    }
                    className="w-full rounded-lg border border-[#252B36] bg-[#13161B] px-2.5 py-2 text-xs text-white"
                  >
                    {TRANSITION_CATALOG.map((tr) => (
                      <option key={tr.type} value={tr.type}>
                        {tr.name} ({tr.category})
                      </option>
                    ))}
                  </select>
                  {selectedClip.transitionIn.type !== 'none' && (
                    <div>
                      <div className="flex justify-between text-[11px] text-neutral-400">
                        <span>Transition Duration</span>
                        <span className="font-mono">{selectedClip.transitionIn.duration.toFixed(2)}s</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={2.5}
                        step={0.05}
                        value={selectedClip.transitionIn.duration}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            transitionIn: { ...c.transitionIn, duration: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Effects Stack ({selectedClip.effects.length})</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onCopyEffects(selectedClip.effects)}
                        className="text-[11px] text-neutral-300 hover:text-amber-400"
                      >
                        Copy FX
                      </button>
                      {copiedEffects.length > 0 && (
                        <button
                          onClick={() =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              effects: [
                                ...c.effects,
                                ...copiedEffects.map((e) => ({
                                  ...e,
                                  id: `eff_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                                })),
                              ],
                            }))
                          }
                          className="text-[11px] text-amber-400 hover:underline"
                        >
                          Paste FX
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedClip.effects.map((eff) => (
                    <div
                      key={eff.id}
                      className="rounded-lg border border-[#252B36] bg-[#0B0D10] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={eff.enabled}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                effects: c.effects.map((x) =>
                                  x.id === eff.id ? { ...x, enabled: e.target.checked } : x
                                ),
                              }))
                            }
                          />
                          {eff.name}
                        </label>
                        <button
                          onClick={() =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              effects: c.effects.filter((x) => x.id !== eff.id),
                            }))
                          }
                          className="text-neutral-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={eff.intensity}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            effects: c.effects.map((x) =>
                              x.id === eff.id ? { ...x, intensity: Number(e.target.value) } : x
                            ),
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  ))}

                  <div className="pt-2">
                    <div className="mb-2 text-[11px] font-medium text-neutral-400">Add Offline Effect</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {EFFECT_CATALOG.map((item) => (
                        <button
                          key={item.type}
                          onClick={() =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              effects: [
                                ...c.effects,
                                {
                                  id: `eff_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                                  type: item.type,
                                  name: item.name,
                                  intensity: item.defaultIntensity,
                                  enabled: true,
                                },
                              ],
                            }))
                          }
                          className="rounded-lg border border-[#252B36] bg-[#0B0D10] px-2.5 py-1.5 text-left text-[11px] text-neutral-200 hover:border-amber-500/60"
                        >
                          + {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB: CHROMA KEY & MASKING */}
        {activeTab === 'chroma' && (
          <>
            {!selectedClip ? (
              <p className="py-8 text-center text-neutral-500">Select a video or image clip for Chroma Key &amp; Masks.</p>
            ) : (
              <div className="space-y-5">
                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Chroma Key (Green / Blue Screen)</span>
                    <input
                      type="checkbox"
                      checked={selectedClip.chromaKey.enabled}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, enabled: e.target.checked },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedClip.chromaKey.color}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, color: e.target.value, enabled: true },
                        }))
                      }
                      className="h-8 w-10 rounded border border-[#252B36] bg-transparent"
                    />
                    <button
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, color: '#00FF00', enabled: true },
                        }))
                      }
                      className="rounded border border-[#252B36] bg-[#13161B] px-2.5 py-1 text-[11px] text-emerald-300"
                    >
                      Green
                    </button>
                    <button
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, color: '#0044FF', enabled: true },
                        }))
                      }
                      className="rounded border border-[#252B36] bg-[#13161B] px-2.5 py-1 text-[11px] text-sky-300"
                    >
                      Blue
                    </button>
                  </div>

                  {(
                    [
                      ['tolerance', 'Color Tolerance'],
                      ['edgeSoftness', 'Edge Refinement'],
                      ['spillReduction', 'Spill Reduction'],
                    ] as const
                  ).map(([k, label]) => (
                    <div key={k}>
                      <div className="flex justify-between text-[11px] text-neutral-400">
                        <span>{label}</span>
                        <span className="font-mono text-white">{selectedClip.chromaKey[k]}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedClip.chromaKey[k]}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            chromaKey: { ...c.chromaKey, [k]: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Shape &amp; Freehand Mask</span>
                    <label className="flex items-center gap-1.5 text-[11px] text-neutral-300">
                      <input
                        type="checkbox"
                        checked={selectedClip.mask.invert}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            mask: { ...c.mask, invert: e.target.checked },
                          }))
                        }
                      />
                      Invert
                    </label>
                  </div>

                  <div className="grid grid-cols-5 gap-1">
                    {(['none', 'rect', 'circle', 'linear', 'freehand'] as MaskShapeType[]).map((mt) => (
                      <button
                        key={mt}
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            mask: {
                              ...c.mask,
                              type: mt,
                              freehandPoints:
                                mt === 'freehand' && c.mask.freehandPoints.length < 3
                                  ? [
                                      { x: 0.5, y: 0.12 },
                                      { x: 0.85, y: 0.45 },
                                      { x: 0.72, y: 0.88 },
                                      { x: 0.28, y: 0.88 },
                                      { x: 0.15, y: 0.45 },
                                    ]
                                  : c.mask.freehandPoints,
                            },
                          }))
                        }
                        className={`rounded py-1.5 text-[10px] capitalize border ${
                          selectedClip.mask.type === mt
                            ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                            : 'border-[#252B36] bg-[#13161B] text-neutral-300'
                        }`}
                      >
                        {mt}
                      </button>
                    ))}
                  </div>

                  {selectedClip.mask.type !== 'none' && (
                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] text-neutral-400">
                          <span>Mask Scale</span>
                          <span className="font-mono">{selectedClip.mask.scaleX.toFixed(2)}×</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2}
                          step={0.05}
                          value={selectedClip.mask.scaleX}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              mask: { ...c.mask, scaleX: v, scaleY: v },
                            }));
                          }}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] text-neutral-400">
                          <span>Mask Rotation</span>
                          <span className="font-mono">{selectedClip.mask.rotation}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          value={selectedClip.mask.rotation}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              mask: { ...c.mask, rotation: Number(e.target.value) },
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB: TEXT & SUBTITLES */}
        {activeTab === 'text' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleAddTextClip}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-black hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Text Layer
              </button>
              <button
                onClick={handleAddSubtitleClip}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#252B36] bg-[#1A1E25] py-2 text-xs font-medium text-white hover:bg-[#252B36]"
              >
                <Captions className="h-3.5 w-3.5 text-amber-400" />
                Add Subtitle Track
              </button>
            </div>

            {selectedClip?.type === 'text' && selectedClip.text && (
              <div className="space-y-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-3">
                <textarea
                  rows={2}
                  value={selectedClip.text.content}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      text: c.text ? { ...c.text, content: e.target.value } : c.text,
                    }))
                  }
                  className="w-full rounded-lg border border-[#252B36] bg-[#13161B] p-2 text-xs text-white"
                />

                <div className="flex items-center gap-2">
                  <select
                    value={selectedClip.text.fontFamily}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, fontFamily: e.target.value } : c.text,
                      }))
                    }
                    className="flex-1 rounded-lg border border-[#252B36] bg-[#13161B] px-2 py-1.5 text-xs text-white"
                  >
                    {BUNDLED_FONTS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => fontInputRef.current?.click()}
                    className="rounded-lg border border-[#252B36] bg-[#1A1E25] px-2.5 py-1.5 text-[11px] text-amber-300"
                    title="Import local TTF or OTF font"
                  >
                    + Font
                  </button>
                  <input
                    ref={fontInputRef}
                    type="file"
                    accept=".ttf,.otf,.woff,.woff2"
                    className="hidden"
                    onChange={(e) => void handleImportFont(e.target.files?.[0])}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[11px] text-neutral-400">
                      <span>Size</span>
                      <span className="font-mono">{selectedClip.text.fontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={160}
                      value={selectedClip.text.fontSize}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, fontSize: Number(e.target.value) } : c.text,
                        }))
                      }
                      className="w-full"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">Animation</label>
                    <select
                      value={selectedClip.text.animation}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text
                            ? { ...c.text, animation: e.target.value as TextAnimationType }
                            : c.text,
                        }))
                      }
                      className="w-full rounded border border-[#252B36] bg-[#13161B] px-2 py-1 text-xs text-white"
                    >
                      <option value="none">None</option>
                      <option value="fade">Fade</option>
                      <option value="pop">Pop Scale</option>
                      <option value="typewriter">Typewriter</option>
                      <option value="slide_up">Slide Up</option>
                      <option value="word_by_word">Word by Word</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-300">
                    Fill
                    <input
                      type="color"
                      value={selectedClip.text.color}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, color: e.target.value } : c.text,
                        }))
                      }
                      className="h-6 w-8 rounded bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-300">
                    <input
                      type="checkbox"
                      checked={selectedClip.text.gradientEnabled}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, gradientEnabled: e.target.checked } : c.text,
                        }))
                      }
                    />
                    Gradient
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-300">
                    <input
                      type="checkbox"
                      checked={selectedClip.text.bgEnabled}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, bgEnabled: e.target.checked } : c.text,
                        }))
                      }
                    />
                    Box
                  </label>
                </div>
              </div>
            )}

            {selectedClip?.type === 'subtitle' && (
              <div className="space-y-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.karaokeHighlight)}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          karaokeHighlight: e.target.checked,
                        }))
                      }
                    />
                    Karaoke Word Highlight
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => srtInputRef.current?.click()}
                      className="rounded border border-[#252B36] bg-[#13161B] px-2 py-1 text-[11px] text-neutral-200"
                    >
                      Import .SRT
                    </button>
                    <button
                      onClick={() => {
                        const srt = serializeSrt(selectedClip.subtitleCues || []);
                        const blob = new Blob([srt], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${project.name}_subtitles.srt`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="flex items-center gap-1 rounded border border-[#252B36] bg-[#13161B] px-2 py-1 text-[11px] text-amber-300"
                    >
                      <Download className="h-3 w-3" />
                      .SRT
                    </button>
                  </div>
                  <input
                    ref={srtInputRef}
                    type="file"
                    accept=".srt"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const cues = parseSrt(await f.text());
                      onUpdateClip(selectedClip.id, (c) => ({ ...c, subtitleCues: cues }));
                      notify(`Imported ${cues.length} subtitle cues`);
                    }}
                  />
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {(selectedClip.subtitleCues || []).map((cue: SubtitleCue) => (
                    <div key={cue.id} className="rounded border border-[#252B36] bg-[#13161B] p-2 space-y-1.5">
                      <div className="flex items-center gap-2 text-[10px] font-mono">
                        <input
                          type="number"
                          step={0.1}
                          value={cue.start}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              subtitleCues: (c.subtitleCues || []).map((x) =>
                                x.id === cue.id ? { ...x, start: Number(e.target.value) } : x
                              ),
                            }))
                          }
                          className="w-16 rounded border border-[#252B36] bg-[#0B0D10] px-1.5 py-0.5 text-white"
                        />
                        <span className="text-neutral-500">→</span>
                        <input
                          type="number"
                          step={0.1}
                          value={cue.end}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              subtitleCues: (c.subtitleCues || []).map((x) =>
                                x.id === cue.id ? { ...x, end: Number(e.target.value) } : x
                              ),
                            }))
                          }
                          className="w-16 rounded border border-[#252B36] bg-[#0B0D10] px-1.5 py-0.5 text-white"
                        />
                        <button
                          onClick={() =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              subtitleCues: (c.subtitleCues || []).filter((x) => x.id !== cue.id),
                            }))
                          }
                          className="ml-auto text-neutral-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cue.text}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            subtitleCues: (c.subtitleCues || []).map((x) =>
                              x.id === cue.id ? { ...x, text: e.target.value } : x
                            ),
                          }))
                        }
                        className="w-full rounded border border-[#252B36] bg-[#0B0D10] px-2 py-1 text-xs text-white"
                      />
                    </div>
                  ))}
                </div>

                <button
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      subtitleCues: [
                        ...(c.subtitleCues || []),
                        {
                          id: `cue_${Date.now()}`,
                          start: localClipTime,
                          end: localClipTime + 2,
                          text: 'New subtitle line',
                        },
                      ],
                    }))
                  }
                  className="w-full rounded-lg border border-[#252B36] bg-[#13161B] py-1.5 text-xs text-neutral-200 hover:border-amber-500"
                >
                  + Add Cue at Playhead
                </button>

                <div className="rounded-lg border border-[#252B36] bg-[#13161B] p-2.5 text-[11px] text-neutral-400">
                  Auto-Captions require an offline Whisper ONNX model installed under Settings → On-Device AI Model Registry.
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: AUDIO STUDIO */}
        {activeTab === 'audio' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => void handleToggleVoiceRecord()}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
                  isRecordingVoice
                    ? 'bg-red-500 text-white'
                    : 'bg-amber-500 text-black hover:bg-amber-400'
                }`}
              >
                {isRecordingVoice ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
                {isRecordingVoice ? 'Stop Recording' : 'Record Voice'}
              </button>
              <button
                onClick={async () => {
                  const { ref } = await generateLocalSfxWav('whoosh');
                  addMediaAssetToTimeline(ref);
                }}
                className="rounded-lg border border-[#252B36] bg-[#1A1E25] py-2 text-xs font-medium text-white hover:bg-[#252B36]"
              >
                + Whoosh SFX
              </button>
            </div>

            {!selectedClip ? (
              <p className="py-6 text-center text-neutral-500">Select an audio or video clip to tune DSP effects.</p>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#252B36] bg-[#0B0D10] p-3">
                {(
                  [
                    ['volume', 'Volume (%)', 0, 200, 1],
                    ['fadeIn', 'Fade In (s)', 0, 5, 0.1],
                    ['fadeOut', 'Fade Out (s)', 0, 5, 0.1],
                    ['pan', 'L / R Balance', -1, 1, 0.05],
                    ['eqBass', 'EQ Bass (dB)', -12, 12, 0.5],
                    ['eqMid', 'EQ Mid (dB)', -12, 12, 0.5],
                    ['eqTreble', 'EQ Treble (dB)', -12, 12, 0.5],
                    ['reverb', 'Reverb (%)', 0, 100, 1],
                    ['echo', 'Echo Delay (%)', 0, 100, 1],
                    ['pitch', 'Pitch Rate', 0.5, 2, 0.05],
                    ['noiseReduction', 'Noise Reduction (%)', 0, 100, 1],
                  ] as const
                ).map(([key, label, min, max, step]) => (
                  <div key={key}>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-neutral-300">{label}</span>
                      <span className="font-mono text-white">{selectedClip.audio[key]}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={selectedClip.audio[key]}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          audio: { ...c.audio, [key]: Number(e.target.value) },
                        }))
                      }
                      className="w-full"
                    />
                  </div>
                ))}

                <label className="flex items-center justify-between pt-2 border-t border-[#1E242E] text-xs text-white cursor-pointer">
                  <span>Voice Enhancement Clarity Filter</span>
                  <input
                    type="checkbox"
                    checked={selectedClip.audio.voiceEnhance}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        audio: { ...c.audio, voiceEnhance: e.target.checked },
                      }))
                    }
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* TAB: ON-DEVICE AI & BUNDLED LIBRARY */}
        {activeTab === 'ai' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-3 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Cpu className="h-4 w-4 text-amber-400" />
                On-Device Signal &amp; AI Tools
              </div>
              <p className="text-[11px] text-neutral-400">
                Runs 100% locally in your browser using Canvas luminance histograms &amp; Web Audio PCM analysis.
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={() => void handleRunSilenceDetector()}
                  disabled={busy}
                  className="flex items-center justify-between rounded-lg border border-[#252B36] bg-[#13161B] px-3 py-2 text-left text-xs text-white hover:border-amber-500/50 disabled:opacity-50"
                >
                  <span>Detect Silences on Selected Clip</span>
                  <Scissors className="h-3.5 w-3.5 text-amber-400" />
                </button>
                <button
                  onClick={() => void handleRunBeatDetector()}
                  disabled={busy}
                  className="flex items-center justify-between rounded-lg border border-[#252B36] bg-[#13161B] px-3 py-2 text-left text-xs text-white hover:border-amber-500/50 disabled:opacity-50"
                >
                  <span>Detect Audio Beat Markers</span>
                  <AudioWaveform className="h-3.5 w-3.5 text-emerald-400" />
                </button>
                <button
                  onClick={() => void handleRunSceneDetector()}
                  disabled={busy}
                  className="flex items-center justify-between rounded-lg border border-[#252B36] bg-[#13161B] px-3 py-2 text-left text-xs text-white hover:border-amber-500/50 disabled:opacity-50"
                >
                  <span>Detect Scene Cuts</span>
                  <Film className="h-3.5 w-3.5 text-sky-400" />
                </button>
                <button
                  onClick={() => void handleRunAutoReframe()}
                  disabled={busy}
                  className="flex items-center justify-between rounded-lg border border-[#252B36] bg-[#13161B] px-3 py-2 text-left text-xs text-white hover:border-amber-500/50 disabled:opacity-50"
                >
                  <span>Auto-Reframe Motion Keyframes</span>
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                </button>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-semibold text-neutral-300">
                Bundled Stickers, Frames &amp; Overlays
              </h4>
              <div className="grid grid-cols-3 gap-2">
                {BUNDLED_ASSETS.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleAddBundledSticker(item.id, item.name)}
                    className="flex flex-col items-center rounded-lg border border-[#252B36] bg-[#0B0D10] p-2 hover:border-amber-500/60"
                  >
                    <div
                      className="h-10 w-10 flex items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: item.svg }}
                    />
                    <span className="mt-1 w-full truncate text-center text-[10px] text-neutral-300">
                      {item.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
