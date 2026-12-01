import {
  AppSettings,
  createDefaultAppSettings,
  LocalModelSlot,
  Project,
  PROJECT_SCHEMA_VERSION,
  SavedPreset,
} from '../types/project';

const DB_NAME = 'cinemotion_studio_offline_v1';
const DB_VERSION = 1;

export interface StoredMediaBlob {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio' | 'font' | 'lut';
  mimeType: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  blob: Blob;
  thumbnailDataUrl?: string;
  waveform?: number[];
  createdAt: number;
}

export interface StoredLut {
  id: string;
  name: string;
  size: number;
  table: Float32Array;
  createdAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains('mediaBlobs')) {
        db.createObjectStore('mediaBlobs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('presets')) {
        db.createObjectStore('presets', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('luts')) {
        db.createObjectStore('luts', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('recovery')) {
        db.createObjectStore('recovery', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('models')) {
        db.createObjectStore('models', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listProjects(): Promise<Project[]> {
  const rows = await withStore<Project[]>('projects', 'readonly', (s) => s.getAll());
  return (rows || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(projectId: string): Promise<Project | undefined> {
  return withStore<Project | undefined>('projects', 'readonly', (s) => s.get(projectId));
}

export async function saveProject(project: Project): Promise<void> {
  const normalized: Project = {
    ...project,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    updatedAt: Date.now(),
  };
  await withStore('projects', 'readwrite', (s) => s.put(normalized));
}

export async function deleteProject(projectId: string): Promise<void> {
  await withStore('projects', 'readwrite', (s) => s.delete(projectId));
}

export async function duplicateProject(projectId: string): Promise<Project | null> {
  const existing = await getProject(projectId);
  if (!existing) return null;
  const copy: Project = {
    ...structuredClone(existing),
    projectId: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: `${existing.name} (Copy)`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveProject(copy);
  return copy;
}

export async function saveMediaBlob(media: StoredMediaBlob): Promise<void> {
  await withStore('mediaBlobs', 'readwrite', (s) => s.put(media));
}

export async function getMediaBlob(id: string): Promise<StoredMediaBlob | undefined> {
  return withStore<StoredMediaBlob | undefined>('mediaBlobs', 'readonly', (s) => s.get(id));
}

export async function listMediaBlobs(): Promise<StoredMediaBlob[]> {
  const rows = await withStore<StoredMediaBlob[]>('mediaBlobs', 'readonly', (s) => s.getAll());
  return (rows || []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteMediaBlob(id: string): Promise<void> {
  await withStore('mediaBlobs', 'readwrite', (s) => s.delete(id));
}

export async function savePreset(preset: SavedPreset): Promise<void> {
  await withStore('presets', 'readwrite', (s) => s.put(preset));
}

export async function listPresets(): Promise<SavedPreset[]> {
  const rows = await withStore<SavedPreset[]>('presets', 'readonly', (s) => s.getAll());
  return (rows || []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deletePreset(id: string): Promise<void> {
  await withStore('presets', 'readwrite', (s) => s.delete(id));
}

export async function saveLut(lut: StoredLut): Promise<void> {
  await withStore('luts', 'readwrite', (s) => s.put(lut));
}

export async function listLuts(): Promise<StoredLut[]> {
  const rows = await withStore<StoredLut[]>('luts', 'readonly', (s) => s.getAll());
  return rows || [];
}

export async function getAppSettings(): Promise<AppSettings> {
  const row = await withStore<{ key: string; value: AppSettings } | undefined>(
    'settings',
    'readonly',
    (s) => s.get('app_settings')
  );
  return row ? { ...createDefaultAppSettings(), ...row.value } : createDefaultAppSettings();
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await withStore('settings', 'readwrite', (s) => s.put({ key: 'app_settings', value: settings }));
}

export async function saveRecoverySnapshot(project: Project): Promise<void> {
  await withStore('recovery', 'readwrite', (s) =>
    s.put({ key: 'latest_snapshot', project, savedAt: Date.now() })
  );
}

export async function getRecoverySnapshot(): Promise<{ project: Project; savedAt: number } | undefined> {
  return withStore('recovery', 'readonly', (s) => s.get('latest_snapshot'));
}

export async function clearRecoverySnapshot(): Promise<void> {
  await withStore('recovery', 'readwrite', (s) => s.delete('latest_snapshot'));
}

export async function listModelSlots(): Promise<LocalModelSlot[]> {
  const saved = await withStore<LocalModelSlot[]>('models', 'readonly', (s) => s.getAll());
  const defaults: LocalModelSlot[] = [
    {
      id: 'dsp_silence',
      name: 'Silence & Transient Detector',
      task: 'Silence removal & audio beat detection',
      runtime: 'Built-in DSP',
      installed: true,
      builtin: true,
      minRamGb: 1,
      description: 'Analyzes local PCM audio energy to detect silences and rhythmic transients with zero external calls.',
    },
    {
      id: 'dsp_scene_reframe',
      name: 'Histogram Scene & Reframe Analyzer',
      task: 'Scene cut detection & smart auto-reframe',
      runtime: 'Built-in DSP',
      installed: true,
      builtin: true,
      minRamGb: 1,
      description: 'Computes local frame luminance histograms and edge centroids for scene markers and 9:16 reframing.',
    },
    {
      id: 'onnx_whisper_tiny',
      name: 'Offline Speech-to-Text (Whisper Tiny)',
      task: 'Automatic offline subtitle transcription',
      runtime: 'ONNX Runtime Web',
      installed: false,
      builtin: false,
      minRamGb: 3,
      description: 'Requires user-imported local Whisper Tiny ONNX weights (.onnx). Never downloads silently.',
    },
    {
      id: 'onnx_modnet_matte',
      name: 'Portrait Background Matting (MODNet)',
      task: 'AI subject segmentation without green screen',
      runtime: 'ONNX Runtime Web',
      installed: false,
      builtin: false,
      minRamGb: 4,
      description: 'Requires user-imported local MODNet ONNX model file (.onnx). Chroma key works built-in without it.',
    },
  ];

  if (!saved || saved.length === 0) return defaults;
  return defaults.map((def) => {
    const match = saved.find((s) => s.id === def.id);
    return match ? { ...def, ...match } : def;
  });
}

export async function saveModelSlot(slot: LocalModelSlot): Promise<void> {
  await withStore('models', 'readwrite', (s) => s.put(slot));
}

export interface StorageBreakdown {
  usedBytes: number;
  quotaBytes: number;
  projectsCount: number;
  mediaCount: number;
  mediaBytes: number;
  fontsCount: number;
  lutsCount: number;
}

export async function getStorageBreakdown(): Promise<StorageBreakdown> {
  const [projects, media, luts] = await Promise.all([
    listProjects(),
    listMediaBlobs(),
    listLuts(),
  ]);

  const mediaBytes = media.reduce((acc, m) => acc + (m.size || m.blob?.size || 0), 0);
  const fontsCount = media.filter((m) => m.kind === 'font').length;

  let usedBytes = mediaBytes;
  let quotaBytes = 512 * 1024 * 1024;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.usage) usedBytes = est.usage;
      if (est.quota) quotaBytes = est.quota;
    } catch {
      // Fallback to computed byte sum
    }
  }

  return {
    usedBytes,
    quotaBytes,
    projectsCount: projects.length,
    mediaCount: media.length,
    mediaBytes,
    fontsCount,
    lutsCount: luts.length,
  };
}

export async function clearUnusedMediaBlobs(): Promise<number> {
  const [projects, media] = await Promise.all([listProjects(), listMediaBlobs()]);
  const referencedIds = new Set<string>();
  for (const p of projects) {
    for (const a of p.assets) referencedIds.add(a.id);
    for (const c of p.clips) {
      if (c.mediaId) referencedIds.add(c.mediaId);
    }
    if (p.background.imageMediaId) referencedIds.add(p.background.imageMediaId);
  }
  let removed = 0;
  for (const m of media) {
    if (!referencedIds.has(m.id) && m.kind !== 'font') {
      await deleteMediaBlob(m.id);
      removed++;
    }
  }
  return removed;
}
