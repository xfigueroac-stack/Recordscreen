import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AudioConfig,
  CameraConfig,
  CaptureMode,
  RecordingState,
  SourceConfig,
  StudioRecording,
} from '../types/studio';
import { getCameraBox, traceCameraMaskPath } from '../utils/maskGeometry';
import { getVideoBitrate, pickSupportedMimeType } from '../utils/formatters';

export type MediaStatus = 'idle' | 'requesting' | 'active' | 'error';

export interface StudioNotice {
  type: 'error' | 'warning' | 'info';
  message: string;
  needsNewTab?: boolean;
  needsAudioReshare?: boolean;
}

interface UseScreenRecorderOptions {
  sourceConfig: SourceConfig;
  cameraConfig: CameraConfig;
  audioConfig: AudioConfig;
  getMixedAudioTrack: () => MediaStreamTrack | null;
  resumeAudioContext: () => Promise<void>;
  onRecordingComplete: (recording: StudioRecording) => void;
  onDevicesRefresh: () => Promise<void>;
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isPolicyError(err: unknown): boolean {
  const domErr = err as DOMException | undefined;
  const msg = String(domErr?.message || '').toLowerCase();
  return (
    domErr?.name === 'SecurityError' ||
    msg.includes('permissions policy') ||
    msg.includes('feature policy') ||
    msg.includes('disallowed') ||
    msg.includes('not allowed by the user agent')
  );
}

function describeMediaError(
  err: unknown,
  kind: 'screen' | 'camera' | 'mic'
): { message: string; needsNewTab: boolean; isCancel: boolean } {
  const domErr = err as DOMException | undefined;
  const name = domErr?.name || '';
  const inFrame = isInIframe();
  const policyBlocked = isPolicyError(err);

  const label =
    kind === 'screen'
      ? 'la pantalla'
      : kind === 'camera'
        ? 'la cámara'
        : 'el micrófono';

  if (policyBlocked) {
    return {
      message: inFrame
        ? `Esta vista previa incrustada bloquea el acceso a ${label}. Abre la aplicación en una pestaña nueva para habilitar todos los permisos.`
        : `El navegador bloqueó el acceso a ${label} por política de permisos o conexión no segura (usa HTTPS o localhost).`,
      needsNewTab: inFrame,
      isCancel: false,
    };
  }

  if (name === 'AbortError') {
    return { message: '', needsNewTab: false, isCancel: true };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (kind === 'screen' && !inFrame) {
      // On top-level window, NotAllowedError on getDisplayMedia usually means the user closed the picker
      return {
        message: 'No se seleccionó ninguna pantalla o ventana. Pulsa de nuevo para elegir una fuente.',
        needsNewTab: false,
        isCancel: true,
      };
    }
    if (kind === 'screen' && inFrame) {
      return {
        message:
          'No se pudo compartir la pantalla. Si el navegador no abrió el selector, abre la app en una pestaña nueva para permitir la captura.',
        needsNewTab: true,
        isCancel: false,
      };
    }
    return {
      message: inFrame
        ? `Permiso denegado para ${label}. Permite el acceso en el icono del candado del navegador o abre la app en una pestaña nueva.`
        : `Permiso denegado para ${label}. Habilítalo en la barra de direcciones del navegador y pulsa reintentar.`,
      needsNewTab: inFrame,
      isCancel: false,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      message: `No se detectó ningún dispositivo para ${label}. Verifica que esté conectado.`,
      needsNewTab: false,
      isCancel: false,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      message: `${kind === 'camera' ? 'La cámara' : kind === 'mic' ? 'El micrófono' : 'La pantalla'} está siendo usado por otra aplicación o no respondió.`,
      needsNewTab: false,
      isCancel: false,
    };
  }

  if (name === 'TypeError') {
    return {
      message: `No se pudo iniciar la captura de ${label} en este contexto. Asegúrate de usar HTTPS o abrir la app en una pestaña nueva.`,
      needsNewTab: inFrame,
      isCancel: false,
    };
  }

  return {
    message: `No se pudo acceder a ${label}. Verifica los permisos del navegador.`,
    needsNewTab: inFrame,
    isCancel: false,
  };
}

function computeOutputDimensions(
  srcW: number,
  srcH: number,
  resolution: SourceConfig['resolution']
): { width: number; height: number } {
  let targetW = Math.max(2, srcW);
  let targetH = Math.max(2, srcH);

  const maxLongEdge =
    resolution === '1080p' ? 1920 : resolution === '720p' ? 1280 : Math.max(srcW, srcH);

  if (Math.max(targetW, targetH) > maxLongEdge) {
    const scale = maxLongEdge / Math.max(targetW, targetH);
    targetW *= scale;
    targetH *= scale;
  }

  // Ensure even dimensions for H.264/MP4 compatibility
  return {
    width: Math.max(2, Math.round(targetW / 2) * 2),
    height: Math.max(2, Math.round(targetH / 2) * 2),
  };
}

function drawCoverVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  left: number,
  top: number,
  width: number,
  height: number,
  mirror: boolean
): void {
  const vw = video.videoWidth || 1;
  const vh = video.videoHeight || 1;
  const videoAspect = vw / vh;
  const boxAspect = width / height;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoAspect > boxAspect) {
    sw = vh * boxAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / boxAspect;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  if (mirror) {
    ctx.translate(left + width, top);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, left, top, width, height);
  }
  ctx.restore();
}

export function useScreenRecorder({
  sourceConfig,
  cameraConfig,
  audioConfig,
  getMixedAudioTrack,
  resumeAudioContext,
  onRecordingComplete,
  onDevicesRefresh,
}: UseScreenRecorderOptions) {
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);

  const [cameraStatus, setCameraStatus] = useState<MediaStatus>('idle');
  const [micStatus, setMicStatus] = useState<MediaStatus>('idle');
  const [cameraError, setCameraError] = useState<StudioNotice | null>(null);
  const [micError, setMicError] = useState<StudioNotice | null>(null);
  const [screenError, setScreenError] = useState<StudioNotice | null>(null);

  const [cameraRetryTick, setCameraRetryTick] = useState(0);
  const [micRetryTick, setMicRetryTick] = useState(0);

  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdownLeft, setCountdownLeft] = useState(0);
  const [notice, setNotice] = useState<StudioNotice | null>(null);
  const [screenSize, setScreenSize] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });

  // Always-fresh refs for live compositor updates without restarting MediaRecorder
  const sourceRef = useRef(sourceConfig);
  const cameraRef = useRef(cameraConfig);
  sourceRef.current = sourceConfig;
  cameraRef.current = cameraConfig;

  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const stopBgWorkerRef = useRef<(() => void) | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const timerStartRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const recordingMetaRef = useRef<{
    width: number;
    height: number;
    fps: number;
    mimeType: string;
    nativeExt: 'webm' | 'mp4';
    hasAudio: boolean;
  } | null>(null);
  const recordingCountRef = useRef(1);

  const stopRecordingRef = useRef<() => void>(() => {});

  // Keep hidden video elements synced with streams
  useEffect(() => {
    if (!screenVideoRef.current) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      screenVideoRef.current = v;
    }
    const v = screenVideoRef.current;
    if (screenStream) {
      v.srcObject = screenStream;
      void v.play().catch(() => {});
      const updateDims = () => {
        if (v.videoWidth && v.videoHeight) {
          setScreenSize({ width: v.videoWidth, height: v.videoHeight });
        }
      };
      v.onloadedmetadata = updateDims;
      v.onresize = updateDims;
      const track = screenStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            stopRecordingRef.current();
          }
          setScreenStream(null);
        };
      }
    } else {
      v.srcObject = null;
    }
  }, [screenStream]);

  useEffect(() => {
    if (!cameraVideoRef.current) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      cameraVideoRef.current = v;
    }
    const v = cameraVideoRef.current;
    if (cameraStream) {
      v.srcObject = cameraStream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [cameraStream]);

  // Stop & release helpers
  const stopScreenShare = useCallback(() => {
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
    }
  }, [screenStream]);

  // Progressive fallback getDisplayMedia call with explicit systemAudio hint for Chrome/Edge
  const requestScreenShare = useCallback(
    async (modeOverride?: CaptureMode): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
        const info: StudioNotice = {
          type: 'error',
          message:
            'Tu navegador o este contexto no soporta captura de pantalla (getDisplayMedia). Abre la app en una pestaña nueva con Chrome, Edge o Firefox.',
          needsNewTab: isInIframe(),
        };
        setScreenError(info);
        setNotice(info);
        return null;
      }

      const mode = modeOverride ?? sourceRef.current.mode;
      const displaySurface =
        mode === 'window'
          ? 'window'
          : mode === 'tab'
            ? 'browser'
            : mode === 'screen'
              ? 'monitor'
              : undefined;

      const videoConstraint: MediaTrackConstraints = displaySurface
        ? ({
            displaySurface,
            frameRate: { ideal: sourceRef.current.fps },
          } as MediaTrackConstraints)
        : { frameRate: { ideal: sourceRef.current.fps } };

      const attempts: DisplayMediaStreamOptions[] = [
        // 1. Modern Chrome/Edge: explicitly request system audio toggle & keep local playback audible
        {
          video: videoConstraint,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            suppressLocalAudioPlayback: false,
          } as MediaTrackConstraints,
          systemAudio: 'include',
          surfaceSwitching: 'include',
          selfBrowserSurface: 'exclude',
          monitorTypeSurfaces: 'include',
        } as DisplayMediaStreamOptions,
        // 2. Standard cross-browser audio + surface hint
        {
          video: videoConstraint,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        },
        // 3. Minimal universal with audio
        { video: true, audio: true },
        // 4. Last-resort video only
        { video: true, audio: false },
      ];

      let lastErr: unknown = null;
      let stream: MediaStream | null = null;

      for (const opts of attempts) {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia(opts);
          break;
        } catch (err) {
          lastErr = err;
          const domErr = err as DOMException | undefined;
          if (
            isPolicyError(err) ||
            domErr?.name === 'NotAllowedError' ||
            domErr?.name === 'PermissionDeniedError' ||
            domErr?.name === 'AbortError'
          ) {
            break;
          }
        }
      }

      if (!stream) {
        const desc = describeMediaError(lastErr, 'screen');
        if (desc.message) {
          const info: StudioNotice = {
            type: desc.isCancel ? 'info' : 'error',
            message: desc.message,
            needsNewTab: desc.needsNewTab,
          };
          setScreenError(desc.isCancel ? null : info);
          setNotice(info);
        }
        return null;
      }

      // Immediately resume AudioContext inside user gesture so system VU meter reacts live
      void resumeAudioContext();

      setScreenError(null);
      setScreenStream((prev) => {
        if (prev) prev.getTracks().forEach((t) => t.stop());
        return stream;
      });

      const videoTrack = stream.getVideoTracks()[0];
      const trackSettings = videoTrack?.getSettings() as
        | (MediaTrackSettings & { displaySurface?: string })
        | undefined;
      if (trackSettings?.width && trackSettings?.height) {
        setScreenSize({ width: trackSettings.width, height: trackSettings.height });
      }

      const hasAudio = stream.getAudioTracks().length > 0;
      if (!hasAudio) {
        const pickedWindow = trackSettings?.displaySurface === 'window' || mode === 'window';
        setNotice({
          type: 'warning',
          needsAudioReshare: true,
          message: pickedWindow
            ? 'Compartiste una ventana sin audio del equipo (los navegadores no capturan audio de ventanas individuales). Usa "Pantalla completa" o "Pestaña" para grabar el audio.'
            : 'No se incluyó audio del equipo. Vuelve a elegir la fuente y activa la casilla "Compartir audio del sistema" (en Chrome/Edge/macOS funciona de forma más fiable en "Pestaña" o "Pantalla completa").',
        });
      } else {
        setNotice(null);
      }

      void onDevicesRefresh();
      return stream;
    },
    [onDevicesRefresh, resumeAudioContext]
  );

  // Camera stream helper with stale-deviceId fallback
  const openCamera = useCallback(
    async (deviceId: string): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const info: StudioNotice = {
          type: 'error',
          message: 'Tu navegador no soporta acceso a la cámara.',
          needsNewTab: isInIframe(),
        };
        setCameraStatus('error');
        setCameraError(info);
        setNotice(info);
        return null;
      }

      setCameraStatus('requesting');
      setCameraError(null);

      const attempts: MediaStreamConstraints[] = deviceId
        ? [
            {
              video: {
                deviceId: { exact: deviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            {
              video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
              audio: false,
            },
            { video: true, audio: false },
          ]
        : [
            {
              video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
              audio: false,
            },
            { video: true, audio: false },
          ];

      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          setCameraStatus('active');
          setCameraError(null);
          void onDevicesRefresh();
          return stream;
        } catch (err) {
          lastErr = err;
          const domErr = err as DOMException | undefined;
          if (
            isPolicyError(err) ||
            domErr?.name === 'NotAllowedError' ||
            domErr?.name === 'PermissionDeniedError' ||
            domErr?.name === 'NotReadableError'
          ) {
            break;
          }
        }
      }

      const desc = describeMediaError(lastErr, 'camera');
      const info: StudioNotice = {
        type: 'warning',
        message: desc.message,
        needsNewTab: desc.needsNewTab,
      };
      setCameraStatus('error');
      setCameraError(info);
      setNotice(info);
      return null;
    },
    [onDevicesRefresh]
  );

  // Microphone stream helper with stale-deviceId fallback
  const openMic = useCallback(
    async (
      deviceId: string,
      echoCancellation: boolean,
      noiseSuppression: boolean
    ): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const info: StudioNotice = {
          type: 'error',
          message: 'Tu navegador no soporta acceso al micrófono.',
          needsNewTab: isInIframe(),
        };
        setMicStatus('error');
        setMicError(info);
        setNotice(info);
        return null;
      }

      setMicStatus('requesting');
      setMicError(null);

      const attempts: MediaStreamConstraints[] = deviceId
        ? [
            {
              audio: {
                deviceId: { exact: deviceId },
                echoCancellation,
                noiseSuppression,
                autoGainControl: true,
              },
              video: false,
            },
            {
              audio: { echoCancellation, noiseSuppression, autoGainControl: true },
              video: false,
            },
            { audio: true, video: false },
          ]
        : [
            {
              audio: { echoCancellation, noiseSuppression, autoGainControl: true },
              video: false,
            },
            { audio: true, video: false },
          ];

      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          setMicStatus('active');
          setMicError(null);
          void onDevicesRefresh();
          return stream;
        } catch (err) {
          lastErr = err;
          const domErr = err as DOMException | undefined;
          if (
            isPolicyError(err) ||
            domErr?.name === 'NotAllowedError' ||
            domErr?.name === 'PermissionDeniedError' ||
            domErr?.name === 'NotReadableError'
          ) {
            break;
          }
        }
      }

      const desc = describeMediaError(lastErr, 'mic');
      const info: StudioNotice = {
        type: 'warning',
        message: desc.message,
        needsNewTab: desc.needsNewTab,
      };
      setMicStatus('error');
      setMicError(info);
      setNotice(info);
      return null;
    },
    [onDevicesRefresh]
  );

  // Camera stream lifecycle
  const cameraDeviceId = cameraConfig.deviceId;
  const cameraEnabled = cameraConfig.enabled;

  useEffect(() => {
    let cancelled = false;
    if (!cameraEnabled) {
      setCameraStream((prev) => {
        if (prev) prev.getTracks().forEach((t) => t.stop());
        return null;
      });
      setCameraStatus('idle');
      setCameraError(null);
      return;
    }

    const startCamera = async () => {
      const stream = await openCamera(cameraDeviceId);
      if (cancelled) {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (stream) {
        setCameraStream((prev) => {
          if (prev) prev.getTracks().forEach((t) => t.stop());
          return stream;
        });
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
    };
  }, [cameraEnabled, cameraDeviceId, cameraRetryTick, openCamera]);

  // Microphone stream lifecycle
  const micEnabled = audioConfig.micEnabled;
  const micDeviceId = audioConfig.micDeviceId;
  const echoCancellation = audioConfig.echoCancellation;
  const noiseSuppression = audioConfig.noiseSuppression;

  useEffect(() => {
    let cancelled = false;
    if (!micEnabled) {
      setMicStream((prev) => {
        if (prev) prev.getTracks().forEach((t) => t.stop());
        return null;
      });
      setMicStatus('idle');
      setMicError(null);
      return;
    }

    const startMic = async () => {
      const stream = await openMic(micDeviceId, echoCancellation, noiseSuppression);
      if (cancelled) {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (stream) {
        setMicStream((prev) => {
          if (prev) prev.getTracks().forEach((t) => t.stop());
          return stream;
        });
      }
    };

    void startMic();
    return () => {
      cancelled = true;
    };
  }, [micEnabled, micDeviceId, echoCancellation, noiseSuppression, micRetryTick, openMic]);

  // Explicit user-gesture retry helpers (reliable inside Chrome/Edge/Firefox)
  const retryCamera = useCallback(async () => {
    setNotice(null);
    const stream = await openCamera(cameraRef.current.deviceId);
    if (stream) {
      setCameraStream((prev) => {
        if (prev) prev.getTracks().forEach((t) => t.stop());
        return stream;
      });
    }
  }, [openCamera]);

  const retryMic = useCallback(async () => {
    setNotice(null);
    const stream = await openMic(
      audioConfig.micDeviceId,
      audioConfig.echoCancellation,
      audioConfig.noiseSuppression
    );
    if (stream) {
      setMicStream((prev) => {
        if (prev) prev.getTracks().forEach((t) => t.stop());
        return stream;
      });
    }
  }, [audioConfig.echoCancellation, audioConfig.micDeviceId, audioConfig.noiseSuppression, openMic]);

  // Draw single composited frame to offscreen recording canvas
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const screenVideo = screenVideoRef.current;
    const camVideo = cameraVideoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const outW = canvas.width;
    const outH = canvas.height;
    const srcCfg = sourceRef.current;
    const camCfg = cameraRef.current;

    ctx.fillStyle = '#0E1014';
    ctx.fillRect(0, 0, outW, outH);

    // 1. Draw screen (full or cropped region)
    if (screenVideo && screenVideo.readyState >= 2 && screenVideo.videoWidth > 0) {
      const vw = screenVideo.videoWidth;
      const vh = screenVideo.videoHeight;
      if (srcCfg.mode === 'region') {
        const sx = Math.max(0, Math.min(vw - 2, srcCfg.region.x * vw));
        const sy = Math.max(0, Math.min(vh - 2, srcCfg.region.y * vh));
        const sw = Math.max(2, Math.min(vw - sx, srcCfg.region.width * vw));
        const sh = Math.max(2, Math.min(vh - sy, srcCfg.region.height * vh));
        ctx.drawImage(screenVideo, sx, sy, sw, sh, 0, 0, outW, outH);
      } else {
        ctx.drawImage(screenVideo, 0, 0, vw, vh, 0, 0, outW, outH);
      }
    }

    // 2. Draw masked camera overlay
    if (camCfg.enabled && camVideo && camVideo.readyState >= 2 && camVideo.videoWidth > 0) {
      const box = getCameraBox(camCfg, outW, outH);
      const scaleFactor = outW / 1280;
      const borderW = Math.max(0, camCfg.borderWidth * scaleFactor);

      ctx.save();
      ctx.globalAlpha = Math.max(0.1, Math.min(1, camCfg.opacity));

      // Subtle shadow behind the mask
      if (camCfg.shadow) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 24 * scaleFactor;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 8 * scaleFactor;
        traceCameraMaskPath(ctx, camCfg, box.left, box.top, box.width, box.height);
        ctx.fillStyle = '#0E1014';
        ctx.fill();
        ctx.restore();
      }

      // Clipped webcam frame
      ctx.save();
      traceCameraMaskPath(ctx, camCfg, box.left, box.top, box.width, box.height);
      ctx.clip();
      drawCoverVideo(ctx, camVideo, box.left, box.top, box.width, box.height, camCfg.mirror);
      ctx.restore();

      // Stroke mask border
      if (borderW > 0.25) {
        ctx.save();
        traceCameraMaskPath(ctx, camCfg, box.left, box.top, box.width, box.height);
        ctx.lineWidth = borderW;
        ctx.strokeStyle = camCfg.borderColor || '#FFFFFF';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }, []);

  const stopRenderLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (stopBgWorkerRef.current) {
      stopBgWorkerRef.current();
      stopBgWorkerRef.current = null;
    }
  }, []);

  const startRenderLoop = useCallback(
    (fps: number) => {
      stopRenderLoop();
      const loop = () => {
        drawFrame();
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);

      // Dedicated Web Worker timer avoids Chrome/Edge throttling setInterval to 1fps in background tabs
      const intervalMs = Math.max(16, Math.round(1000 / fps));
      const workerCode = `
        let id = null;
        self.onmessage = function(e) {
          if (e.data && e.data.cmd === 'start') {
            if (id) clearInterval(id);
            id = setInterval(function() { self.postMessage('tick'); }, e.data.interval);
          } else if (e.data && e.data.cmd === 'stop') {
            if (id) { clearInterval(id); id = null; }
          }
        };
      `;

      try {
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        worker.onmessage = () => {
          if (document.hidden) {
            // Re-ensure hidden media elements never pause during tab switches
            if (screenVideoRef.current && screenVideoRef.current.paused && screenVideoRef.current.srcObject) {
              void screenVideoRef.current.play().catch(() => {});
            }
            if (cameraVideoRef.current && cameraVideoRef.current.paused && cameraVideoRef.current.srcObject) {
              void cameraVideoRef.current.play().catch(() => {});
            }
            drawFrame();
          }
        };
        worker.postMessage({ cmd: 'start', interval: intervalMs });
        stopBgWorkerRef.current = () => {
          try { worker.postMessage({ cmd: 'stop' }); } catch { /* noop */ }
          worker.terminate();
          URL.revokeObjectURL(url);
        };
      } catch {
        const id = window.setInterval(() => {
          if (document.hidden) drawFrame();
        }, intervalMs);
        stopBgWorkerRef.current = () => window.clearInterval(id);
      }
    },
    [drawFrame, stopRenderLoop]
  );

  // Immediately kick media playback & redraw when switching back/away from tabs
  useEffect(() => {
    const onVisibility = () => {
      if (screenVideoRef.current?.srcObject) {
        void screenVideoRef.current.play().catch(() => {});
      }
      if (cameraVideoRef.current?.srcObject) {
        void cameraVideoRef.current.play().catch(() => {});
      }
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        drawFrame();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [drawFrame]);

  // Elapsed timer loop while recording
  useEffect(() => {
    if (recordingState !== 'recording') return;
    const id = window.setInterval(() => {
      setElapsedMs(accumulatedMsRef.current + (performance.now() - timerStartRef.current));
    }, 100);
    return () => window.clearInterval(id);
  }, [recordingState]);

  const stopRecording = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdownLeft(0);
      setRecordingState('idle');
      return;
    }

    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      stopRenderLoop();
      setRecordingState('idle');
      return;
    }

    if (recorder.state === 'recording') {
      accumulatedMsRef.current += performance.now() - timerStartRef.current;
    }

    setRecordingState('stopping');
    try {
      recorder.stop();
    } catch {
      stopRenderLoop();
      setRecordingState('idle');
    }
  }, [stopRenderLoop]);

  stopRecordingRef.current = stopRecording;

  const beginMediaRecorder = useCallback(
    async (activeScreen: MediaStream) => {
      await resumeAudioContext();

      const srcCfg = sourceRef.current;
      const screenVideo = screenVideoRef.current;

      const trackSettings = activeScreen.getVideoTracks()[0]?.getSettings();
      const rawW = screenVideo?.videoWidth || trackSettings?.width || 1920;
      const rawH = screenVideo?.videoHeight || trackSettings?.height || 1080;

      const cropW = srcCfg.mode === 'region' ? rawW * srcCfg.region.width : rawW;
      const cropH = srcCfg.mode === 'region' ? rawH * srcCfg.region.height : rawH;
      const outDims = computeOutputDimensions(cropW, cropH, srcCfg.resolution);

      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      canvasRef.current.width = outDims.width;
      canvasRef.current.height = outDims.height;

      drawFrame();
      startRenderLoop(srcCfg.fps);

      const canvasStream = canvasRef.current.captureStream(srcCfg.fps);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      const mixedAudioTrack = getMixedAudioTrack();
      let hasAudio = false;
      if (mixedAudioTrack) {
        tracks.push(mixedAudioTrack);
        hasAudio = true;
      }

      const finalStream = new MediaStream(tracks);
      const { mimeType, ext } = pickSupportedMimeType();
      const bitrate = getVideoBitrate(srcCfg.quality, outDims.width);

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(finalStream, {
          mimeType,
          videoBitsPerSecond: bitrate,
          audioBitsPerSecond: hasAudio ? 128_000 : undefined,
        });
      } catch {
        recorder = new MediaRecorder(finalStream);
      }

      chunksRef.current = [];
      recordingMetaRef.current = {
        width: outDims.width,
        height: outDims.height,
        fps: srcCfg.fps,
        mimeType: recorder.mimeType || mimeType,
        nativeExt: ext,
        hasAudio,
      };

      let thumbnailUrl = '';
      try {
        const thumbCanvas = document.createElement('canvas');
        const thumbW = 320;
        const thumbH = Math.max(120, Math.round((outDims.height / outDims.width) * thumbW));
        thumbCanvas.width = thumbW;
        thumbCanvas.height = thumbH;
        const tctx = thumbCanvas.getContext('2d');
        if (tctx && canvasRef.current) {
          tctx.drawImage(canvasRef.current, 0, 0, thumbW, thumbH);
          thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
        }
      } catch {
        thumbnailUrl = '';
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopRenderLoop();
        const meta = recordingMetaRef.current;
        const blobType = meta?.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];
        recorderRef.current = null;

        const durationMs = Math.max(500, accumulatedMsRef.current);
        accumulatedMsRef.current = 0;
        setElapsedMs(0);
        setRecordingState('idle');

        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const idx = recordingCountRef.current++;
          onRecordingComplete({
            id: `${Date.now()}-${idx}`,
            name: `Grabación ${idx}`,
            blob,
            url,
            thumbnailUrl,
            createdAt: Date.now(),
            durationMs,
            width: meta?.width || outDims.width,
            height: meta?.height || outDims.height,
            fps: meta?.fps || srcCfg.fps,
            mimeType: blobType,
            nativeExt: meta?.nativeExt || 'webm',
            sizeBytes: blob.size,
            hasAudio: Boolean(meta?.hasAudio),
          });
        }
      };

      recorderRef.current = recorder;
      accumulatedMsRef.current = 0;
      timerStartRef.current = performance.now();
      setElapsedMs(0);
      setNotice(null);
      recorder.start(250);
      setRecordingState('recording');
    },
    [drawFrame, getMixedAudioTrack, onRecordingComplete, resumeAudioContext, startRenderLoop, stopRenderLoop]
  );

  const startRecording = useCallback(async () => {
    if (recordingState !== 'idle') return;
    setNotice(null);

    let activeScreen = screenStream;
    if (!activeScreen || activeScreen.getVideoTracks().every((t) => t.readyState === 'ended')) {
      activeScreen = await requestScreenShare();
      if (!activeScreen) return;
      await new Promise((r) => setTimeout(r, 250));
    }

    const countdownSeconds = sourceRef.current.countdown;
    if (countdownSeconds > 0) {
      setCountdownLeft(countdownSeconds);
      setRecordingState('countdown');
      let remaining = countdownSeconds;
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdownLeft(0);
          void beginMediaRecorder(activeScreen!);
        } else {
          setCountdownLeft(remaining);
        }
      }, 1000);
    } else {
      await beginMediaRecorder(activeScreen);
    }
  }, [beginMediaRecorder, recordingState, requestScreenShare, screenStream]);

  const togglePause = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;

    if (recordingState === 'recording' && recorder.state === 'recording') {
      recorder.pause();
      accumulatedMsRef.current += performance.now() - timerStartRef.current;
      setElapsedMs(accumulatedMsRef.current);
      setRecordingState('paused');
    } else if (recordingState === 'paused' && recorder.state === 'paused') {
      recorder.resume();
      timerStartRef.current = performance.now();
      setRecordingState('recording');
    }
  }, [recordingState]);

  useEffect(() => {
    return () => {
      stopRenderLoop();
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* noop */ }
      }
    };
  }, [stopRenderLoop]);

  return {
    screenStream,
    cameraStream,
    micStream,
    cameraStatus,
    micStatus,
    cameraError,
    micError,
    screenError,
    screenSize,
    recordingState,
    elapsedMs,
    countdownLeft,
    notice,
    setNotice,
    requestScreenShare,
    stopScreenShare,
    retryCamera,
    retryMic,
    startRecording,
    togglePause,
    stopRecording,
  };
}
