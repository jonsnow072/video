import React, { useRef, useState } from 'react';
import {
  Bookmark,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Headphones,
  Link2,
  Lock,
  Magnet,
  Plus,
  Scissors,
  Snowflake,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MediaAssetRef, TimelineClip, TimelineMarker, TimelineTrack, TrackType } from '../types/project';

interface MultiTrackTimelineProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  assets: MediaAssetRef[];
  duration: number;
  currentTime: number;
  selectedClipId: string | null;
  snapEnabled: boolean;
  magneticEnabled: boolean;
  hasClipboard: boolean;
  onSelectClip: (clipId: string | null) => void;
  onSeek: (time: number) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateSelected: () => void;
  onCopySelected: () => void;
  onPasteClipboard: () => void;
  onDeleteSelected: (ripple: boolean) => void;
  onFreezeSelected: () => void;
  onGroupToggle: () => void;
  onAddMarker: () => void;
  onToggleSnap: () => void;
  onToggleMagnetic: () => void;
  onToggleTrackProp: (trackId: string, prop: 'locked' | 'visible' | 'muted' | 'solo') => void;
  onAddTrack: (type: TrackType) => void;
  onMoveClip: (clipId: string, newStartTime: number, newTrackId?: string) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
}

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  tracks,
  clips,
  markers,
  assets,
  duration,
  currentTime,
  selectedClipId,
  snapEnabled,
  magneticEnabled,
  hasClipboard,
  onSelectClip,
  onSeek,
  onSplitAtPlayhead,
  onDuplicateSelected,
  onCopySelected,
  onPasteClipboard,
  onDeleteSelected,
  onFreezeSelected,
  onGroupToggle,
  onAddMarker,
  onToggleSnap,
  onToggleMagnetic,
  onToggleTrackProp,
  onAddTrack,
  onMoveClip,
  onTrimClip,
}) => {
  const [pxPerSec, setPxPerSec] = useState(48);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const sortedTracks = [...tracks].sort((a, b) => a.order - b.order);
  const timelineTotalSec = Math.max(duration + 6, 18);
  const timelineWidthPx = Math.max(800, timelineTotalSec * pxPerSec);

  const assetMap = new Map(assets.map((a) => [a.id, a]));

  const handleRulerPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const update = (clientX: number) => {
      const x = Math.max(0, clientX - rect.left);
      onSeek(Number((x / pxPerSec).toFixed(2)));
    };
    update(e.clientX);

    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startDragClip = (e: React.PointerEvent, clip: TimelineClip) => {
    e.stopPropagation();
    onSelectClip(clip.id);
    const track = tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    const startX = e.clientX;
    const origStart = clip.startTime;

    const onMove = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      let nextStart = Math.max(0, origStart + dt);
      if (snapEnabled) {
        if (Math.abs(nextStart - currentTime) < 0.18) nextStart = currentTime;
        for (const other of clips) {
          if (other.id === clip.id) continue;
          const end = other.startTime + other.duration;
          if (Math.abs(nextStart - end) < 0.18) nextStart = end;
        }
      }
      onMoveClip(clip.id, Number(nextStart.toFixed(2)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startTrim = (e: React.PointerEvent, clip: TimelineClip, edge: 'left' | 'right') => {
    e.stopPropagation();
    onSelectClip(clip.id);
    const track = tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    let lastX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - lastX;
      lastX = ev.clientX;
      const delta = dx / pxPerSec;
      if (Math.abs(delta) > 0.005) {
        onTrimClip(clip.id, edge, delta);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setPxPerSec((prev) => Math.max(16, Math.min(180, prev - e.deltaY * 0.12)));
    }
  };

  const getClipAccent = (type: TimelineClip['type']) => {
    switch (type) {
      case 'video':
        return 'border-sky-500/60 bg-sky-950/70';
      case 'image':
        return 'border-indigo-500/60 bg-indigo-950/70';
      case 'audio':
        return 'border-emerald-500/60 bg-emerald-950/70';
      case 'text':
        return 'border-amber-500/60 bg-amber-950/70';
      case 'subtitle':
        return 'border-orange-500/60 bg-orange-950/70';
      case 'sticker':
        return 'border-pink-500/60 bg-pink-950/70';
      case 'adjustment':
        return 'border-violet-500/60 bg-violet-950/70';
    }
  };

  const rulerStep = pxPerSec < 28 ? 5 : pxPerSec < 60 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = 0; t <= timelineTotalSec; t += rulerStep) ticks.push(t);

  return (
    <div className="flex h-full flex-col border-t border-[#252B36] bg-[#0D1015] select-none">
      {/* Timeline Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252B36] bg-[#12161C] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={onSplitAtPlayhead}
            disabled={!selectedClipId}
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:bg-[#1E242E] disabled:opacity-35"
            title="Split clip at playhead (S)"
          >
            <Scissors className="h-3.5 w-3.5 text-amber-400" />
            Split
          </button>
          <button
            onClick={onDuplicateSelected}
            disabled={!selectedClipId}
            className="flex items-center gap-1.5 rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E] disabled:opacity-35"
            title="Duplicate clip"
          >
            <Copy className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Duplicate</span>
          </button>
          <button
            onClick={onCopySelected}
            disabled={!selectedClipId}
            className="rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E] disabled:opacity-35"
            title="Copy clip"
          >
            Copy
          </button>
          <button
            onClick={onPasteClipboard}
            disabled={!hasClipboard}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E] disabled:opacity-35"
            title="Paste clip at playhead"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Paste</span>
          </button>
          <button
            onClick={onFreezeSelected}
            disabled={!selectedClipId}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E] disabled:opacity-35"
            title="Toggle freeze frame"
          >
            <Snowflake className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden md:inline">Freeze</span>
          </button>
          <button
            onClick={onGroupToggle}
            disabled={!selectedClipId}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E] disabled:opacity-35"
            title="Group / Ungroup clip"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Group</span>
          </button>
          <button
            onClick={() => onDeleteSelected(magneticEnabled)}
            disabled={!selectedClipId}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-red-400 hover:bg-red-500/15 disabled:opacity-35"
            title={magneticEnabled ? 'Ripple Delete' : 'Delete clip'}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{magneticEnabled ? 'Ripple Del' : 'Delete'}</span>
          </button>
          <button
            onClick={onAddMarker}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-[#1E242E]"
            title="Add timeline marker at playhead"
          >
            <Flag className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden md:inline">Marker</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onToggleSnap}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              snapEnabled ? 'bg-amber-500/15 text-amber-300' : 'text-neutral-400 hover:bg-[#1E242E]'
            }`}
            title="Snap to playhead & clip edges"
          >
            <Bookmark className="h-3 w-3" />
            Snap
          </button>
          <button
            onClick={onToggleMagnetic}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              magneticEnabled ? 'bg-amber-500/15 text-amber-300' : 'text-neutral-400 hover:bg-[#1E242E]'
            }`}
            title="Magnetic ripple mode"
          >
            <Magnet className="h-3 w-3" />
            Magnetic
          </button>

          <div className="flex items-center gap-1 pl-2 border-l border-[#252B36]">
            <button
              onClick={() => setPxPerSec((p) => Math.max(16, p - 10))}
              className="rounded p-1 text-neutral-400 hover:bg-[#1E242E] hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={16}
              max={180}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              className="w-16 sm:w-24"
              aria-label="Timeline zoom"
            />
            <button
              onClick={() => setPxPerSec((p) => Math.min(180, p + 10))}
              className="rounded p-1 text-neutral-400 hover:bg-[#1E242E] hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative">
            <button
              onClick={() => setAddTrackOpen((o) => !o)}
              className="flex items-center gap-1 rounded border border-[#252B36] bg-[#1A1E25] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#252B36]"
            >
              <Plus className="h-3 w-3 text-amber-400" />
              Track
            </button>
            {addTrackOpen && (
              <div className="absolute right-0 bottom-8 z-30 w-40 rounded-xl border border-[#252B36] bg-[#1A1E25] p-1 shadow-xl">
                {(['overlay', 'image', 'text', 'subtitle', 'sticker', 'adjustment', 'audio'] as TrackType[]).map(
                  (t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setAddTrackOpen(false);
                        onAddTrack(t);
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs capitalize text-neutral-200 hover:bg-[#252B36]"
                    >
                      + {t} Track
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Scrollable Track Grid */}
      <div className="flex flex-1 overflow-hidden">
        {/* Track Headers Column */}
        <div className="w-36 sm:w-44 shrink-0 border-r border-[#252B36] bg-[#101318] overflow-y-auto">
          <div className="h-7 border-b border-[#252B36] px-3 flex items-center text-[10px] font-mono text-neutral-500">
            TRACKS ({sortedTracks.length})
          </div>
          {sortedTracks.map((trk) => (
            <div
              key={trk.id}
              className="flex h-14 flex-col justify-center border-b border-[#1C212A] px-2.5"
            >
              <div className="truncate text-[11px] font-semibold text-neutral-200">{trk.name}</div>
              <div className="mt-1 flex items-center gap-1">
                <button
                  onClick={() => onToggleTrackProp(trk.id, 'locked')}
                  className={`rounded p-1 ${trk.locked ? 'text-amber-400 bg-amber-500/10' : 'text-neutral-500 hover:text-white'}`}
                  title="Lock track"
                >
                  {trk.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                </button>
                {trk.type !== 'audio' && (
                  <button
                    onClick={() => onToggleTrackProp(trk.id, 'visible')}
                    className={`rounded p-1 ${!trk.visible ? 'text-red-400 bg-red-500/10' : 'text-neutral-500 hover:text-white'}`}
                    title="Toggle visibility"
                  >
                    {trk.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                )}
                {(trk.type === 'audio' || trk.type === 'video' || trk.type === 'overlay') && (
                  <>
                    <button
                      onClick={() => onToggleTrackProp(trk.id, 'muted')}
                      className={`rounded p-1 ${trk.muted ? 'text-red-400 bg-red-500/10' : 'text-neutral-500 hover:text-white'}`}
                      title="Mute track"
                    >
                      {trk.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                    </button>
                    <button
                      onClick={() => onToggleTrackProp(trk.id, 'solo')}
                      className={`rounded p-1 ${trk.solo ? 'text-emerald-400 bg-emerald-500/10' : 'text-neutral-500 hover:text-white'}`}
                      title="Solo track"
                    >
                      <Headphones className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Ruler + Lanes */}
        <div
          ref={scrollContainerRef}
          onWheel={handleWheelZoom}
          onClick={() => onSelectClip(null)}
          className="relative flex-1 overflow-auto bg-[#0A0C10]"
        >
          <div style={{ width: timelineWidthPx }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointer}
              className="sticky top-0 z-20 h-7 border-b border-[#252B36] bg-[#12161C] cursor-ew-resize"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: sec * pxPerSec }}
                  className="absolute top-0 bottom-0 border-l border-[#2D3442] pl-1 text-[10px] font-mono text-neutral-400 leading-7"
                >
                  {sec}s
                </div>
              ))}

              {/* Timeline Markers */}
              {markers.map((m) => (
                <div
                  key={m.id}
                  style={{ left: m.time * pxPerSec }}
                  title={`${m.label} (${m.time}s)`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(m.time);
                  }}
                  className="absolute top-0 z-30 -translate-x-1/2 cursor-pointer"
                >
                  <div
                    className={`h-3 w-2.5 rounded-b-sm ${
                      m.kind === 'beat'
                        ? 'bg-emerald-400'
                        : m.kind === 'scene'
                        ? 'bg-sky-400'
                        : 'bg-amber-400'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {sortedTracks.map((trk) => {
              const laneClips = clips.filter((c) => c.trackId === trk.id);
              return (
                <div
                  key={trk.id}
                  className={`relative h-14 border-b border-[#191E26] ${
                    trk.locked ? 'bg-[#0F1218]/80' : ''
                  }`}
                >
                  {laneClips.map((clip) => {
                    const left = clip.startTime * pxPerSec;
                    const width = Math.max(22, clip.duration * pxPerSec);
                    const isSelected = clip.id === selectedClipId;
                    const asset = clip.mediaId ? assetMap.get(clip.mediaId) : undefined;

                    return (
                      <div
                        key={clip.id}
                        onPointerDown={(e) => startDragClip(e, clip)}
                        style={{ left, width }}
                        className={`group absolute top-1.5 bottom-1.5 overflow-hidden rounded-md border transition-shadow cursor-grab active:cursor-grabbing ${getClipAccent(
                          clip.type
                        )} ${isSelected ? 'ring-2 ring-amber-400 border-amber-400 z-10' : ''}`}
                      >
                        {/* Thumbnail strip or Audio Waveform */}
                        {asset?.thumbnailDataUrl && (clip.type === 'video' || clip.type === 'image') && (
                          <div
                            className="absolute inset-0 opacity-35 bg-repeat-x bg-contain pointer-events-none"
                            style={{ backgroundImage: `url(${asset.thumbnailDataUrl})` }}
                          />
                        )}

                        {asset?.waveform && (clip.type === 'audio' || clip.type === 'video') && (
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-6 items-end gap-px px-1 opacity-55">
                            {asset.waveform.slice(0, 48).map((peak, idx) => (
                              <div
                                key={idx}
                                className="flex-1 bg-emerald-300/80 rounded-t-xs"
                                style={{ height: `${Math.max(12, peak * 100)}%` }}
                              />
                            ))}
                          </div>
                        )}

                        {/* Clip Label */}
                        <div className="relative z-10 flex items-center justify-between gap-1 px-2 pt-1 text-[11px] font-medium text-white">
                          <span className="truncate">
                            {clip.type === 'text' && clip.text ? clip.text.content : clip.name}
                          </span>
                          {clip.transitionIn.type !== 'none' && (
                            <span className="shrink-0 rounded bg-black/60 px-1 text-[9px] font-mono text-amber-300">
                              TR
                            </span>
                          )}
                        </div>

                        {/* Keyframe Diamonds */}
                        {clip.keyframes.map((kf) => (
                          <div
                            key={kf.id}
                            style={{ left: Math.max(4, Math.min(width - 8, kf.time * pxPerSec)) }}
                            className="pointer-events-none absolute bottom-1 h-2 w-2 rotate-45 bg-amber-400"
                          />
                        ))}

                        {/* Left Trim Handle */}
                        <div
                          onPointerDown={(e) => startTrim(e, clip, 'left')}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-white/0 hover:bg-amber-400/70"
                          title="Trim in"
                        />
                        {/* Right Trim Handle */}
                        <div
                          onPointerDown={(e) => startTrim(e, clip, 'right')}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-white/0 hover:bg-amber-400/70"
                          title="Trim out"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Needle */}
            <div
              style={{ left: currentTime * pxPerSec }}
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-amber-400"
            >
              <div className="h-3 w-3 -translate-x-[5px] rotate-45 bg-amber-400" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
