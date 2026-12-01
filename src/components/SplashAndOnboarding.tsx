import React from 'react';
import { Film, HardDrive, Layers, ShieldCheck, Sliders, Sparkles } from 'lucide-react';

export const SplashScreen: React.FC<{ onSkip: () => void }> = ({ onSkip }) => {
  return (
    <div
      onClick={onSkip}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0D10] cursor-pointer select-none"
    >
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/40 bg-[#13161B]">
          <Film className="h-6 w-6 text-amber-400" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Cinemotion Studio
          </h1>
          <p className="text-xs text-neutral-400">
            Local Multi-Track Editing &amp; Rendering Engine
          </p>
        </div>
      </div>
      <div className="mt-8 h-1 w-44 overflow-hidden rounded-full bg-[#1A1E25]">
        <div className="h-full w-full origin-left animate-[pulse_0.9s_ease-in-out_infinite] bg-amber-500" />
      </div>
    </div>
  );
};

export const OnboardingModal: React.FC<{ onComplete: () => void }> = ({ onComplete }) => {
  const pillars = [
    {
      icon: ShieldCheck,
      title: '100% Offline Architecture',
      desc: 'All video decoding, compositing, audio DSP, and rendering run locally on your device. No accounts, no uploads, works in airplane mode.',
    },
    {
      icon: Layers,
      title: 'Multi-Track & Keyframes',
      desc: 'Layer video, overlays, stickers, text, subtitles, adjustment layers, and mixed audio with Bezier keyframe curves.',
    },
    {
      icon: Sliders,
      title: 'Color, Chroma & Local AI',
      desc: 'Grade with .cube LUTs, color wheels, chroma key, shape masks, and on-device silence, beat, and scene-cut detection.',
    },
    {
      icon: HardDrive,
      title: 'Persistent IndexedDB Vault',
      desc: 'Projects, imported media, custom fonts, and presets are stored locally with automatic crash recovery and .json backups.',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-[#252B36] bg-[#13161B] p-6 md:p-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-amber-400">Offline Studio Ready</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Welcome to Cinemotion Studio
            </h2>
          </div>
          <Sparkles className="h-6 w-6 text-amber-400 shrink-0" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-[#252B36] bg-[#0B0D10] p-4"
              >
                <Icon className="h-5 w-5 text-amber-400" />
                <h3 className="mt-3 text-sm font-semibold text-white">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">{item.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#252B36] pt-5">
          <span className="text-xs text-neutral-400">
            Zero cloud dependency · Hardware-accelerated local export
          </span>
          <button
            onClick={onComplete}
            className="rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-semibold text-black hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            Enter Studio
          </button>
        </div>
      </div>
    </div>
  );
};
