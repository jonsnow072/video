import { AspectRatioPreset, ColorGrade, createDefaultColorGrade, EffectType, TransitionType } from '../types/project';

export interface BundledAssetItem {
  id: string;
  name: string;
  category: 'stickers' | 'shapes' | 'arrows' | 'frames' | 'overlays' | 'backgrounds';
  svg: string;
  animated?: boolean;
}

export interface BundledLutPreset {
  id: string;
  name: string;
  category: string;
  gradePatch: Partial<ColorGrade>;
  tintRgb: [number, number, number];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  aspectRatio: AspectRatioPreset;
  frameRate: 24 | 30 | 60;
  duration: number;
  previewImage: string;
  lutId: string;
  titleText: string;
  subtitleText: string;
}

export const BUNDLED_FONTS = [
  'Outfit',
  'Plus Jakarta Sans',
  'JetBrains Mono',
  'Georgia',
  'Impact',
  'Courier New',
];

export const TRANSITION_CATALOG: Array<{ type: TransitionType; name: string; category: string }> = [
  { type: 'none', name: 'None', category: 'Basic' },
  { type: 'fade', name: 'Fade Black', category: 'Basic' },
  { type: 'cross_dissolve', name: 'Cross Dissolve', category: 'Basic' },
  { type: 'flash', name: 'White Flash', category: 'Basic' },
  { type: 'zoom', name: 'Zoom In', category: 'Motion' },
  { type: 'push', name: 'Push Left', category: 'Motion' },
  { type: 'slide_left', name: 'Slide Left', category: 'Motion' },
  { type: 'slide_right', name: 'Slide Right', category: 'Motion' },
  { type: 'slide_up', name: 'Slide Up', category: 'Motion' },
  { type: 'wipe', name: 'Linear Wipe', category: 'Motion' },
  { type: 'spin', name: 'Spin Whip', category: 'Dynamic' },
  { type: 'rotate', name: 'Tilt Rotate', category: 'Dynamic' },
  { type: 'blur', name: 'Gaussian Dissolve', category: 'Lens' },
  { type: 'light_leak', name: 'Amber Light Leak', category: 'Lens' },
  { type: 'glitch', name: 'Digital Glitch', category: 'Stylized' },
  { type: 'rgb_split', name: 'RGB Chromatic Split', category: 'Stylized' },
  { type: 'cube_3d', name: '3D Perspective Flip', category: '3D' },
];

export const EFFECT_CATALOG: Array<{ type: EffectType; name: string; category: string; defaultIntensity: number }> = [
  { type: 'gaussian_blur', name: 'Gaussian Blur', category: 'Blur & Lens', defaultIntensity: 35 },
  { type: 'motion_blur', name: 'Directional Motion', category: 'Blur & Lens', defaultIntensity: 45 },
  { type: 'glow', name: 'Halation Glow', category: 'Light', defaultIntensity: 40 },
  { type: 'neon', name: 'Neon Edge', category: 'Light', defaultIntensity: 55 },
  { type: 'lens_flare', name: 'Anamorphic Flare', category: 'Light', defaultIntensity: 50 },
  { type: 'light_leak', name: 'Film Light Leak', category: 'Light', defaultIntensity: 45 },
  { type: 'vignette', name: 'Cinema Vignette', category: 'Film', defaultIntensity: 50 },
  { type: 'film_grain', name: '35mm Film Grain', category: 'Film', defaultIntensity: 35 },
  { type: 'noise', name: 'Sensor Noise', category: 'Film', defaultIntensity: 30 },
  { type: 'vhs', name: 'VHS Tape Scan', category: 'Retro', defaultIntensity: 55 },
  { type: 'glitch', name: 'Block Glitch', category: 'Digital', defaultIntensity: 50 },
  { type: 'rgb_split', name: 'RGB Split', category: 'Digital', defaultIntensity: 40 },
  { type: 'chromatic_aberration', name: 'Chromatic Fringe', category: 'Lens', defaultIntensity: 45 },
  { type: 'distortion', name: 'Wave Ripple', category: 'Distort', defaultIntensity: 35 },
  { type: 'pixelate', name: 'Pixelate', category: 'Stylize', defaultIntensity: 40 },
  { type: 'mosaic', name: 'Grid Mosaic', category: 'Stylize', defaultIntensity: 35 },
  { type: 'particles', name: 'Dust Particles', category: 'Overlay', defaultIntensity: 50 },
  { type: 'sharpen', name: 'Crisp Sharpen', category: 'Detail', defaultIntensity: 45 },
  { type: 'shadow', name: 'Drop Shadow', category: 'Composite', defaultIntensity: 60 },
  { type: 'outline', name: 'Subject Outline', category: 'Composite', defaultIntensity: 50 },
  { type: 'color_shift', name: 'Hue Drift', category: 'Color', defaultIntensity: 50 },
];

export const BUNDLED_LUTS: BundledLutPreset[] = [
  {
    id: 'lut_teal_orange',
    name: 'Teal & Orange Blockbuster',
    category: 'Cinema',
    tintRgb: [12, -4, -14],
    gradePatch: {
      ...createDefaultColorGrade(),
      contrast: 18,
      saturation: 14,
      temperature: 12,
      shadows: -10,
      highlights: 8,
      wheelLift: { r: -14, g: 4, b: 16 },
      wheelGain: { r: 16, g: 6, b: -12 },
    },
  },
  {
    id: 'lut_kodak_2383',
    name: 'Kodak 2383 Print Film',
    category: 'Film Emulation',
    tintRgb: [8, 4, -8],
    gradePatch: {
      ...createDefaultColorGrade(),
      contrast: 24,
      saturation: -6,
      temperature: 6,
      blacks: -12,
      whites: 10,
      filmGrain: 22,
      vignette: 28,
    },
  },
  {
    id: 'lut_fuji_eterna',
    name: 'Fuji Eterna Soft Log',
    category: 'Film Emulation',
    tintRgb: [-6, 6, 4],
    gradePatch: {
      ...createDefaultColorGrade(),
      contrast: -8,
      saturation: -15,
      shadows: 14,
      highlights: -10,
      temperature: -6,
    },
  },
  {
    id: 'lut_noir_silver',
    name: 'Silver Halide Noir',
    category: 'Monochrome',
    tintRgb: [0, 0, 0],
    gradePatch: {
      ...createDefaultColorGrade(),
      saturation: -100,
      contrast: 36,
      blacks: -18,
      whites: 14,
      vignette: 35,
      filmGrain: 26,
    },
  },
  {
    id: 'lut_golden_dusk',
    name: 'Golden Hour Warmth',
    category: 'Editorial',
    tintRgb: [20, 8, -16],
    gradePatch: {
      ...createDefaultColorGrade(),
      temperature: 28,
      tint: 6,
      exposure: 6,
      saturation: 16,
      highlights: 12,
    },
  },
  {
    id: 'lut_arctic_slate',
    name: 'Arctic Slate Documentary',
    category: 'Documentary',
    tintRgb: [-16, -2, 18],
    gradePatch: {
      ...createDefaultColorGrade(),
      temperature: -24,
      contrast: 14,
      saturation: -12,
      shadows: -8,
    },
  },
];

export const BUNDLED_ASSETS: BundledAssetItem[] = [
  {
    id: 'sticker_rec_badge',
    name: 'REC Indicator',
    category: 'stickers',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 64"><rect x="4" y="4" width="172" height="56" rx="10" fill="rgba(11,13,16,0.75)" stroke="#EF4444" stroke-width="3"/><circle cx="38" cy="32" r="11" fill="#EF4444"/><text x="64" y="41" fill="#FFFFFF" font-family="monospace" font-size="26" font-weight="bold">REC</text></svg>`,
  },
  {
    id: 'sticker_star_burst',
    name: 'Amber Spark',
    category: 'stickers',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 8L78 50L120 64L78 78L64 120L50 78L8 64L50 50Z" fill="#F59E0B"/></svg>`,
  },
  {
    id: 'sticker_clapboard',
    name: 'Cinema Slate',
    category: 'stickers',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect x="14" y="38" width="100" height="72" rx="8" fill="#1A1E25" stroke="#F4F5F7" stroke-width="5"/><path d="M14 38L114 20L118 40L18 58Z" fill="#F59E0B"/><line x1="34" y1="68" x2="94" y2="68" stroke="#949BA8" stroke-width="4"/><line x1="34" y1="88" x2="76" y2="88" stroke="#949BA8" stroke-width="4"/></svg>`,
  },
  {
    id: 'sticker_emoji_fire',
    name: 'Flame Emblem',
    category: 'stickers',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M68 12C68 38 96 48 96 76C96 98 81 114 64 114C45 114 32 98 32 76C32 58 44 46 50 36C52 48 60 52 60 52C56 36 62 22 68 12Z" fill="#F97316"/><path d="M64 62C72 72 78 80 78 90C78 100 72 106 64 106C56 106 50 100 50 90C50 78 58 70 64 62Z" fill="#FDE047"/></svg>`,
  },
  {
    id: 'shape_lower_third',
    name: 'Lower Third Bar',
    category: 'shapes',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96"><rect x="4" y="8" width="10" height="80" fill="#F59E0B"/><rect x="20" y="8" width="396" height="80" rx="6" fill="rgba(19,22,27,0.88)" stroke="rgba(255,255,255,0.16)" stroke-width="2"/></svg>`,
  },
  {
    id: 'shape_ring_reticle',
    name: 'Focus Reticle',
    category: 'shapes',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><circle cx="80" cy="80" r="62" fill="none" stroke="#F59E0B" stroke-width="4" stroke-dasharray="18 10"/><circle cx="80" cy="80" r="8" fill="#F59E0B"/></svg>`,
  },
  {
    id: 'arrow_callout',
    name: 'Callout Arrow',
    category: 'arrows',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 96"><path d="M16 48H146M116 18L154 48L116 78" fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'arrow_curved',
    name: 'Curved Pointer',
    category: 'arrows',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 140"><path d="M24 114C34 52 80 30 132 34M106 14L138 35L108 60" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'frame_viewfinder',
    name: 'Viewfinder Frame',
    category: 'frames',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225"><path d="M20 60V20H60M340 20H380V60M380 165V205H340M60 205H20V165" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="square"/><line x1="185" y1="112.5" x2="215" y2="112.5" stroke="#FFFFFF" stroke-width="2"/><line x1="200" y1="97.5" x2="200" y2="127.5" stroke="#FFFFFF" stroke-width="2"/></svg>`,
  },
  {
    id: 'frame_letterbox',
    name: '2.39:1 Letterbox',
    category: 'frames',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225"><rect x="0" y="0" width="400" height="28" fill="#000000"/><rect x="0" y="197" width="400" height="28" fill="#000000"/></svg>`,
  },
  {
    id: 'overlay_amber_flare',
    name: 'Warm Leak Overlay',
    category: 'overlays',
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225"><defs><radialGradient id="g" cx="15%" cy="20%" r="65%"><stop offset="0%" stop-color="#F59E0B" stop-opacity="0.72"/><stop offset="50%" stop-color="#EA580C" stop-opacity="0.24"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient></defs><rect width="400" height="225" fill="url(#g)"/></svg>`,
  },
  {
    id: 'overlay_particles_gold',
    name: 'Floating Embers',
    category: 'overlays',
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225"><circle cx="48" cy="60" r="3" fill="#FDE68A" opacity="0.8"/><circle cx="120" cy="140" r="4.5" fill="#F59E0B" opacity="0.7"/><circle cx="230" cy="48" r="2.5" fill="#FFFFFF" opacity="0.85"/><circle cx="310" cy="160" r="5" fill="#FBBF24" opacity="0.6"/><circle cx="356" cy="82" r="3" fill="#FDE68A" opacity="0.75"/></svg>`,
  },
];

export const BUNDLED_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'tpl_alpine_doc',
    name: 'Alpine Expedition Opener',
    description: '16:9 widescreen travel opener with Kodak print grade, lower-third title, and ambient riser.',
    aspectRatio: '16:9',
    frameRate: 24,
    duration: 8,
    previewImage: '/src/assets/images/template_cinematic_travel_1794773267906.jpg',
    lutId: 'lut_kodak_2383',
    titleText: 'NORTHERN PASS',
    subtitleText: '46.54° N · 11.82° E',
  },
  {
    id: 'tpl_urban_reel',
    name: 'Midnight Street Reel',
    description: '9:16 vertical short-form edit with amber dusk grade, kinetic title animation, and beat markers.',
    aspectRatio: '9:16',
    frameRate: 30,
    duration: 8,
    previewImage: '/src/assets/images/template_urban_reel_1794773268803.jpg',
    lutId: 'lut_golden_dusk',
    titleText: 'AFTER RAIN',
    subtitleText: 'NIGHT WALK · 02:14 AM',
  },
  {
    id: 'tpl_product_showcase',
    name: 'Studio Hardware Reveal',
    description: '1:1 square commercial frame with clean vignette, subtle push zoom keyframes, and crisp title.',
    aspectRatio: '1:1',
    frameRate: 30,
    duration: 6,
    previewImage: '/src/assets/images/template_product_studio_1794773269207.jpg',
    lutId: 'lut_teal_orange',
    titleText: '35MM PRIME',
    subtitleText: 'T1.4 ANAMORPHIC SERIES',
  },
];

export const BUNDLED_BACKGROUNDS = [
  {
    id: 'bg_film_texture',
    name: 'Warm Grain Leak',
    src: '/src/assets/images/bg_film_texture_1794773268737.jpg',
  },
  {
    id: 'bg_alpine',
    name: 'Alpine Dusk',
    src: '/src/assets/images/template_cinematic_travel_1794773267906.jpg',
  },
  {
    id: 'bg_lens',
    name: 'Dark Slate Studio',
    src: '/src/assets/images/template_product_studio_1794773269207.jpg',
  },
];

export const TUTORIAL_GUIDES = [
  {
    id: 'tut_1',
    title: 'Multi-Track Timeline & Ripple Editing',
    duration: '2 min',
    steps: [
      'Click "+ Media" or drag files into the Media Bin to import local videos, photos, or audio directly into offline IndexedDB storage.',
      'Drag the playhead ruler to any frame, then press Split (or S) to cut a clip cleanly. Toggle Magnetic mode to auto-close gaps on Ripple Delete.',
      'Use Track Lock, Eye (Visibility), Mute, and Solo toggles on the left track header to isolate layers during complex edits.',
    ],
  },
  {
    id: 'tut_2',
    title: 'Keyframe Animation & Bezier Graph Editor',
    duration: '3 min',
    steps: [
      'Select any video, image, sticker, or text clip and open the Keyframes tab in the right inspector.',
      'Move the playhead to your start time, tap the diamond icon next to Position X/Y, Scale, Rotation, Opacity, or Blur.',
      'Scrub forward, adjust the property, and choose Linear, Ease In, Ease Out, Ease In-Out, or edit custom Cubic Bezier handles in the curve graph.',
    ],
  },
  {
    id: 'tut_3',
    title: 'Color Grading, .cube LUTs & Chroma Key',
    duration: '3 min',
    steps: [
      'Open the Color tab to dial in Exposure, Contrast, Temperature, Highlights/Shadows, Color Wheels, and RGB Curves.',
      'Apply bundled film LUTs or import your own local .cube 3D LUT file directly from disk.',
      'For green/blue screen footage, switch to the Chroma & Mask tab, pick your key color, and adjust Tolerance + Spill Reduction.',
    ],
  },
  {
    id: 'tut_4',
    title: 'Offline Rendering & Export Recovery',
    duration: '2 min',
    steps: [
      'Click Export in the top studio bar to configure Resolution (480p to 4K), FPS (24–60), Bitrate, and Container.',
      'Cinemotion renders every frame locally on your GPU/Canvas mixed with Web Audio DSP (EQ, Reverb, Fades) with zero server uploads.',
      'Use Project Manager backups (.cinemotion.json) and automatic crash snapshots to protect long timelines.',
    ],
  },
];
