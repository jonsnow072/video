import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { listLuts } from '../db/localDb';
import { MediaElementCache, renderFrameToCanvas } from '../engine/compositor';
import { formatTimecode } from '../engine/projectBuilder';
import { PreviewQuality, Project, TimelineClip } from '../types/project';

interface PreviewPlayerProps {
  project: Project;
  currentTime: number;
  isPlaying: boolean;
  quality: PreviewQuality;
  selectedClip: TimelineClip | null;
  onChangeQuality: (q: PreviewQuality) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onStepFrame: (dir: -1 | 1) => void;
  onUpdateClipTransform: (clipId: string, x: number, y: number) => void;
}

export const PreviewPlayer: React.FC<PreviewPlayerProps> = ({
  project,
  currentTime,
  isPlaying,
  quality,
  selectedClip,
  onChangeQuality,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onUpdateClipTransform,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cacheRef = useRef<MediaElementCache | null>(null);
  const [beforeAfter, setBeforeAfter] = useState(false);
  const dragState = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const cache = new MediaElementCache();
    cacheRef.current = cache;
    void listLuts().then((luts) => cache.registerLuts(luts));
    return () => {
      cache.dispose();
      cacheRef.current = null;
    };
  }, [project.projectId]);

  useEffect(() => {
    if (!isPlaying) {
      cacheRef.current?.pauseAllVideos();
    }
  }, [isPlaying]);

  useEffect(() => {
    let cancelled = false;
    const draw = async () => {
      const canvas = canvasRef.current;
      const cache = cacheRef.current;
      if (!canvas || !cache) return;

      const scaleFactor = quality === 'performance' ? 0.35 : quality === 'balanced' ? 0.6 : 0.9;
      const targetW = Math.max(320, Math.round((project.resolution.width * scaleFactor) / 2) * 2);
      const targetH = Math.max(240, Math.round((project.resolution.height * scaleFactor) / 2) * 2);

      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || cancelled) return;

      await renderFrameToCanvas(ctx, targetW, targetH, project, currentTime, cache, isPlaying, {
        beforeAfterSplit: beforeAfter,
      });
    };
    void draw();
    return () => {
      cancelled = true;
    };
  }, [project, currentTime, isPlaying, quality, beforeAfter]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!selectedClip || selectedClip.type === 'audio' || selectedClip.type === 'adjustment') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragState.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: selectedClip.transform.x,
      origY: selectedClip.transform.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragState.current.dragging || !selectedClip) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dxPct = ((e.clientX - dragState.current.startX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - dragState.current.startY) / Math.max(1, rect.height)) * 100;
    onUpdateClipTransform(
      selectedClip.id,
      Number((dragState.current.origX + dxPct).toFixed(1)),
      Number((dragState.current.origY + dyPct).toFixed(1))
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragState.current.dragging) {
      dragState.current.dragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#080A0D]">
      {/* Canvas Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-5">
        <div
          className="relative flex max-h-full max-w-full items-center justify-center rounded-lg border border-[#252B36] bg-black shadow-2xl overflow-hidden"
          style={{
            aspectRatio: `${project.resolution.width} / ${project.resolution.height}`,
            height: project.resolution.height > project.resolution.width ? '100%' : 'auto',
            width: project.resolution.width >= project.resolution.height ? '100%' : 'auto',
            maxHeight: '100%',
            maxWidth: '100%',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`h-full w-full object-contain ${
              selectedClip && selectedClip.type !== 'audio' ? 'cursor-move' : 'cursor-default'
            }`}
          />

          {selectedClip && selectedClip.type !== 'audio' && selectedClip.type !== 'adjustment' && (
            <div className="pointer-events-none absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[10px] font-mono text-amber-300">
              Drag preview to position &ldquo;{selectedClip.name}&rdquo;
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#252B36] bg-[#101318] px-4 py-2">
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="font-semibold text-amber-400">
            {formatTimecode(currentTime, project.frameRate)}
          </span>
          <span className="text-neutral-600">/</span>
          <span className="text-neutral-400">
            {formatTimecode(project.duration, project.frameRate)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onSeek(0)}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
            title="Jump to start"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onStepFrame(-1)}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
            title="Step back 1 frame"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={onTogglePlay}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 text-black hover:bg-amber-400 transition-colors"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
          </button>
          <button
            onClick={() => onStepFrame(1)}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
            title="Step forward 1 frame"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => onSeek(project.duration)}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white"
            title="Jump to end"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onSeek(0)}
            className="rounded-lg p-2 text-neutral-400 hover:bg-[#1A1E25] hover:text-white hidden sm:inline-flex"
            title="Restart"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setBeforeAfter((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              beforeAfter
                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                : 'border-[#252B36] bg-[#13161B] text-neutral-300 hover:text-white'
            }`}
            title="Before / After color & effects comparison"
          >
            <Columns2 className="h-3 w-3" />
            Before/After
          </button>

          <select
            value={quality}
            onChange={(e) => onChangeQuality(e.target.value as PreviewQuality)}
            className="rounded-lg border border-[#252B36] bg-[#13161B] px-2 py-1 text-[11px] text-neutral-300"
            title="Preview render quality"
          >
            <option value="performance">Perf</option>
            <option value="balanced">Balanced</option>
            <option value="high">High</option>
          </select>
        </div>
      </div>
    </div>
  );
};
