export type CaptureMode = 'screen' | 'window' | 'tab' | 'region';

export type RecordingState = 'idle' | 'countdown' | 'recording' | 'paused' | 'stopping';

export type ActiveTab = 'studio' | 'recordings';

export type InspectorTab = 'source' | 'camera' | 'audio';

export type ResolutionPreset = 'native' | '1080p' | '720p';

export type VideoQualityPreset = 'high' | 'standard' | 'light';

export type FpsOption = 24 | 30 | 60;

export type CountdownOption = 0 | 3 | 5;

export type CameraMaskShape =
  | 'circle'
  | 'rounded'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'custom';

export type CameraAspectRatio = '1:1' | '4:3' | '16:9' | '3:4';

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';

export type ExportQuality = 'high' | 'medium' | 'compact';

export interface NormalizedPoint {
  x: number; // 0..1 within mask bounding box
  y: number; // 0..1 within mask bounding box
}

export interface CropRegion {
  x: number; // 0..1 relative to source video
  y: number; // 0..1 relative to source video
  width: number; // 0.05..1
  height: number; // 0.05..1
}

export interface CameraConfig {
  enabled: boolean;
  deviceId: string;
  mirror: boolean;
  shape: CameraMaskShape;
  aspectRatio: CameraAspectRatio;
  cornerRadius: number; // 0..50 (% of min side, used by rounded)
  polygonSides: number; // 3..12 (used by regular/custom regeneration)
  polygonRotation: number; // 0..360 degrees
  polygonRounding: number; // 0..45 (% rounding for polygon corners)
  customPoints: NormalizedPoint[];
  size: number; // 0.12..0.60 (% of output stage width)
  x: number; // 0..1 center X on stage
  y: number; // 0..1 center Y on stage
  opacity: number; // 0.15..1
  borderWidth: number; // 0..12 px at 1080p scale
  borderColor: string;
  shadow: boolean;
  floatingOnRecord: boolean;
}

export interface AudioConfig {
  micEnabled: boolean;
  micDeviceId: string;
  micVolume: number; // 0..1.5
  echoCancellation: boolean;
  noiseSuppression: boolean;
  systemEnabled: boolean;
  systemVolume: number; // 0..1.5
}

export interface SourceConfig {
  mode: CaptureMode;
  resolution: ResolutionPreset;
  fps: FpsOption;
  quality: VideoQualityPreset;
  countdown: CountdownOption;
  regionAspect: 'free' | '16:9' | '9:16' | '4:3' | '1:1';
  region: CropRegion;
}

export interface StudioRecording {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  thumbnailUrl: string;
  createdAt: number;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  mimeType: string;
  nativeExt: 'webm' | 'mp4';
  sizeBytes: number;
  hasAudio: boolean;
}

export interface ServerCapabilities {
  serverTranscode: boolean;
  formats: ExportFormat[];
  maxUploadBytes: number;
}

export interface DeviceOption {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
}

export const DEFAULT_CUSTOM_POLYGON: NormalizedPoint[] = [
  { x: 0.5, y: 0.04 },
  { x: 0.94, y: 0.28 },
  { x: 0.94, y: 0.72 },
  { x: 0.5, y: 0.96 },
  { x: 0.06, y: 0.72 },
  { x: 0.06, y: 0.28 },
];

export const DEFAULT_CAMERA_CONFIG: CameraConfig = {
  enabled: true,
  deviceId: '',
  mirror: true,
  shape: 'circle',
  aspectRatio: '1:1',
  cornerRadius: 20,
  polygonSides: 6,
  polygonRotation: 0,
  polygonRounding: 10,
  customPoints: DEFAULT_CUSTOM_POLYGON,
  size: 0.22,
  x: 0.85,
  y: 0.76,
  opacity: 1,
  borderWidth: 3,
  borderColor: '#FFFFFF',
  shadow: true,
  floatingOnRecord: true,
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  micEnabled: true,
  micDeviceId: '',
  micVolume: 1,
  echoCancellation: true,
  noiseSuppression: true,
  systemEnabled: true,
  systemVolume: 1,
};

export const DEFAULT_SOURCE_CONFIG: SourceConfig = {
  mode: 'screen',
  resolution: '1080p',
  fps: 30,
  quality: 'high',
  countdown: 3,
  regionAspect: 'free',
  region: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
};

export const BORDER_COLOR_SWATCHES = [
  { label: 'Blanco', value: '#FFFFFF' },
  { label: 'Pizarra', value: '#334155' },
  { label: 'Grafito', value: '#0E1014' },
  { label: 'Coral', value: '#E5484D' },
  { label: 'Ámbar', value: '#E5A00D' },
  { label: 'Esmeralda', value: '#16A34A' },
];

export const EXPORT_FORMAT_META: Record<
  ExportFormat,
  { label: string; subtitle: string; extension: string }
> = {
  mp4: { label: 'MP4', subtitle: 'H.264 + AAC · Universal', extension: 'mp4' },
  webm: { label: 'WebM', subtitle: 'VP9 + Opus · Web y ligero', extension: 'webm' },
  mov: { label: 'MOV', subtitle: 'QuickTime · Edición Apple', extension: 'mov' },
  mkv: { label: 'MKV', subtitle: 'Matroska · Archivo flexible', extension: 'mkv' },
  avi: { label: 'AVI', subtitle: 'MPEG-4 · Compatibilidad clásica', extension: 'avi' },
  gif: { label: 'GIF', subtitle: 'Imagen animada · Sin audio', extension: 'gif' },
};
