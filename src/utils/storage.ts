import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CAMERA_CONFIG,
  DEFAULT_SOURCE_CONFIG,
  type AudioConfig,
  type CameraConfig,
  type SourceConfig,
} from '../types/studio';

const STORAGE_KEY = 'captura_studio_prefs_v1';

interface StoredPrefs {
  camera: Partial<CameraConfig>;
  audio: Partial<AudioConfig>;
  source: Partial<SourceConfig>;
}

export function loadStudioPreferences(): {
  camera: CameraConfig;
  audio: AudioConfig;
  source: SourceConfig;
} {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        camera: DEFAULT_CAMERA_CONFIG,
        audio: DEFAULT_AUDIO_CONFIG,
        source: DEFAULT_SOURCE_CONFIG,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    return {
      camera: {
        ...DEFAULT_CAMERA_CONFIG,
        ...(parsed.camera || {}),
        customPoints:
          Array.isArray(parsed.camera?.customPoints) && parsed.camera.customPoints.length >= 3
            ? parsed.camera.customPoints
            : DEFAULT_CAMERA_CONFIG.customPoints,
      },
      audio: {
        ...DEFAULT_AUDIO_CONFIG,
        ...(parsed.audio || {}),
      },
      source: {
        ...DEFAULT_SOURCE_CONFIG,
        ...(parsed.source || {}),
      },
    };
  } catch {
    return {
      camera: DEFAULT_CAMERA_CONFIG,
      audio: DEFAULT_AUDIO_CONFIG,
      source: DEFAULT_SOURCE_CONFIG,
    };
  }
}

export function saveStudioPreferences(
  camera: CameraConfig,
  audio: AudioConfig,
  source: SourceConfig
): void {
  try {
    const payload: StoredPrefs = { camera, audio, source };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}
