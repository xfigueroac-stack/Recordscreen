import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraConfig, RecordingState } from '../types/studio';
import { getAspectNumeric, traceCameraMaskPath } from '../utils/maskGeometry';
import { formatDuration } from '../utils/formatters';

interface DocumentPiP {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window: Window | null;
}

function getDocumentPiP(): DocumentPiP | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
}

interface UseFloatingCameraOptions {
  cameraStream: MediaStream | null;
  cameraConfig: CameraConfig;
  recordingState: RecordingState;
  elapsedMs: number;
  onTogglePause: () => void;
  onStopRecording: () => void;
}

function createWorkerTimer(intervalMs: number, onTick: () => void): () => void {
  const code = `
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
    const blob = new Blob([code], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    worker.onmessage = () => onTick();
    worker.postMessage({ cmd: 'start', interval: intervalMs });
    return () => {
      try { worker.postMessage({ cmd: 'stop' }); } catch { /* noop */ }
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = window.setInterval(onTick, intervalMs);
    return () => window.clearInterval(id);
  }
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

export function useFloatingCamera({
  cameraStream,
  cameraConfig,
  recordingState,
  elapsedMs,
  onTogglePause,
  onStopRecording,
}: UseFloatingCameraOptions) {
  const [isFloatingOpen, setIsFloatingOpen] = useState(false);
  const [floatingError, setFloatingError] = useState<string | null>(null);

  const cameraConfigRef = useRef(cameraConfig);
  const recordingStateRef = useRef(recordingState);
  const elapsedMsRef = useRef(elapsedMs);
  const onTogglePauseRef = useRef(onTogglePause);
  const onStopRecordingRef = useRef(onStopRecording);

  cameraConfigRef.current = cameraConfig;
  recordingStateRef.current = recordingState;
  elapsedMsRef.current = elapsedMs;
  onTogglePauseRef.current = onTogglePause;
  onStopRecordingRef.current = onStopRecording;

  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const docPipWindowRef = useRef<Window | null>(null);
  const stopWorkerRef = useRef<(() => void) | null>(null);

  const isSupported =
    typeof window !== 'undefined' &&
    (Boolean(getDocumentPiP()) ||
      (typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled)));

  // Keep source camera <video> updated
  useEffect(() => {
    if (!sourceVideoRef.current) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      sourceVideoRef.current = v;
    }
    const v = sourceVideoRef.current;
    if (cameraStream) {
      v.srcObject = cameraStream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [cameraStream]);

  const drawMaskedCamera = useCallback((targetCanvas: HTMLCanvasElement) => {
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    const cfg = cameraConfigRef.current;
    const w = targetCanvas.width;
    const h = targetCanvas.height;

    ctx.fillStyle = '#0E1014';
    ctx.fillRect(0, 0, w, h);

    const pad = 12;
    const availW = w - pad * 2;
    const availH = h - pad * 2;
    const aspect = getAspectNumeric(cfg.shape, cfg.aspectRatio);

    let boxW = availW;
    let boxH = boxW / aspect;
    if (boxH > availH) {
      boxH = availH;
      boxW = boxH * aspect;
    }
    const left = (w - boxW) / 2;
    const top = (h - boxH) / 2;

    const video = sourceVideoRef.current;
    if (video && video.readyState >= 2 && video.videoWidth > 0 && cfg.enabled) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, Math.min(1, cfg.opacity));

      if (cfg.shadow) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 4;
        traceCameraMaskPath(ctx, cfg, left, top, boxW, boxH);
        ctx.fillStyle = '#0E1014';
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      traceCameraMaskPath(ctx, cfg, left, top, boxW, boxH);
      ctx.clip();
      drawCoverVideo(ctx, video, left, top, boxW, boxH, cfg.mirror);
      ctx.restore();

      const borderW = Math.max(0, cfg.borderWidth * (w / 320));
      if (borderW > 0.25) {
        ctx.save();
        traceCameraMaskPath(ctx, cfg, left, top, boxW, boxH);
        ctx.lineWidth = borderW;
        ctx.strokeStyle = cfg.borderColor || '#FFFFFF';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    } else {
      ctx.fillStyle = '#64748B';
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.enabled ? 'Cámara sin señal' : 'Cámara desactivada', w / 2, h / 2);
    }
  }, []);

  const stopPipLoop = useCallback(() => {
    if (stopWorkerRef.current) {
      stopWorkerRef.current();
      stopWorkerRef.current = null;
    }
  }, []);

  const closeFloatingCamera = useCallback(async () => {
    stopPipLoop();
    if (docPipWindowRef.current && !docPipWindowRef.current.closed) {
      try { docPipWindowRef.current.close(); } catch { /* noop */ }
      docPipWindowRef.current = null;
    }
    if (document.pictureInPictureElement) {
      try { await document.exitPictureInPicture(); } catch { /* noop */ }
    }
    if (pipVideoRef.current) {
      pipVideoRef.current.srcObject = null;
    }
    setIsFloatingOpen(false);
  }, [stopPipLoop]);

  // Keep controls inside Document PiP window updated in real time
  useEffect(() => {
    const win = docPipWindowRef.current;
    if (!win || win.closed) return;
    const doc = win.document;
    const timerEl = doc.getElementById('pip-timer');
    const dotEl = doc.getElementById('pip-dot');
    const controlsEl = doc.getElementById('pip-controls');
    const pauseBtn = doc.getElementById('pip-pause-btn') as HTMLButtonElement | null;

    if (timerEl) {
      timerEl.textContent = formatDuration(elapsedMs);
    }
    const isRec = recordingState === 'recording';
    const isPaused = recordingState === 'paused';
    const isActive = isRec || isPaused;

    if (dotEl) {
      dotEl.style.background = isRec ? '#E5484D' : isPaused ? '#E5A00D' : '#475569';
    }
    if (controlsEl) {
      controlsEl.style.display = isActive ? 'flex' : 'none';
    }
    if (pauseBtn) {
      pauseBtn.textContent = isPaused ? 'Reanudar' : 'Pausar';
    }
  }, [elapsedMs, recordingState, isFloatingOpen]);

  const openFloatingCamera = useCallback(async (): Promise<boolean> => {
    setFloatingError(null);

    if (!cameraStream || cameraStream.getVideoTracks().length === 0) {
      setFloatingError('Activa la cámara primero para abrir la ventana flotante.');
      return false;
    }

    if (!drawCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 360;
      c.height = 360;
      drawCanvasRef.current = c;
    }
    const canvas = drawCanvasRef.current;
    drawMaskedCamera(canvas);

    // Path 1: Document Picture-in-Picture (Chrome / Edge 116+) with live camera + controls
    const docPip = getDocumentPiP();
    if (docPip) {
      try {
        if (docPipWindowRef.current && !docPipWindowRef.current.closed) {
          docPipWindowRef.current.focus();
          return true;
        }

        const pipWin = await docPip.requestWindow({
          width: 280,
          height: 332,
        });
        docPipWindowRef.current = pipWin;

        const doc = pipWin.document;
        doc.title = 'Cámara — Captura';
        doc.body.style.cssText =
          'margin:0;padding:10px;background:#0E1014;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;height:100vh;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;overflow:hidden;';

        const camWrap = doc.createElement('div');
        camWrap.style.cssText =
          'flex:1;min-height:0;display:flex;align-items:center;justify-content:center;background:#0B0D11;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);';

        const viewCanvas = doc.createElement('canvas');
        viewCanvas.width = 360;
        viewCanvas.height = 360;
        viewCanvas.style.cssText = 'width:100%;height:100%;object-fit:contain;';
        camWrap.appendChild(viewCanvas);
        doc.body.appendChild(camWrap);

        // Status row
        const statusRow = doc.createElement('div');
        statusRow.style.cssText =
          'display:flex;align-items:center;justify-content:space-between;font-size:12px;font-variant-numeric:tabular-nums;padding:0 2px;';

        const leftInfo = doc.createElement('div');
        leftInfo.style.cssText = 'display:flex;align-items:center;gap:6px;';
        const dot = doc.createElement('span');
        dot.id = 'pip-dot';
        dot.style.cssText = 'width:8px;height:8px;border-radius:999px;background:#475569;display:inline-block;';
        const timer = doc.createElement('span');
        timer.id = 'pip-timer';
        timer.textContent = formatDuration(elapsedMsRef.current);
        leftInfo.appendChild(dot);
        leftInfo.appendChild(timer);

        const hint = doc.createElement('span');
        hint.textContent = 'Captura';
        hint.style.cssText = 'color:#94A3B8;font-size:11px;';
        statusRow.appendChild(leftInfo);
        statusRow.appendChild(hint);
        doc.body.appendChild(statusRow);

        // Controls row
        const controls = doc.createElement('div');
        controls.id = 'pip-controls';
        const isActive =
          recordingStateRef.current === 'recording' || recordingStateRef.current === 'paused';
        controls.style.cssText = `display:${isActive ? 'flex' : 'none'};gap:6px;`;

        const pauseBtn = doc.createElement('button');
        pauseBtn.id = 'pip-pause-btn';
        pauseBtn.type = 'button';
        pauseBtn.textContent = recordingStateRef.current === 'paused' ? 'Reanudar' : 'Pausar';
        pauseBtn.style.cssText =
          'flex:1;padding:7px 10px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:#1C2029;color:#F1F5F9;font-size:12px;font-weight:600;cursor:pointer;';
        pauseBtn.onclick = () => onTogglePauseRef.current();

        const stopBtn = doc.createElement('button');
        stopBtn.type = 'button';
        stopBtn.textContent = 'Detener';
        stopBtn.style.cssText =
          'flex:1;padding:7px 10px;border-radius:6px;border:none;background:#E5484D;color:#FFFFFF;font-size:12px;font-weight:600;cursor:pointer;';
        stopBtn.onclick = () => onStopRecordingRef.current();

        controls.appendChild(pauseBtn);
        controls.appendChild(stopBtn);
        doc.body.appendChild(controls);

        stopPipLoop();
        drawMaskedCamera(viewCanvas);
        stopWorkerRef.current = createWorkerTimer(33, () => {
          if (pipWin.closed) {
            stopPipLoop();
            setIsFloatingOpen(false);
            return;
          }
          drawMaskedCamera(viewCanvas);
        });

        pipWin.addEventListener('pagehide', () => {
          stopPipLoop();
          docPipWindowRef.current = null;
          setIsFloatingOpen(false);
        });

        setIsFloatingOpen(true);
        return true;
      } catch {
        // Fall through to standard video Picture-in-Picture
      }
    }

    // Path 2: Standard Video Picture-in-Picture fallback (Firefox, Safari, older Chromium)
    if (document.pictureInPictureEnabled) {
      try {
        if (!pipVideoRef.current) {
          const pv = document.createElement('video');
          pv.muted = true;
          pv.playsInline = true;
          pv.autoplay = true;
          pv.style.cssText =
            'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;right:0;';
          document.body.appendChild(pv);
          pipVideoRef.current = pv;
        }
        const pipVideo = pipVideoRef.current;

        stopPipLoop();
        drawMaskedCamera(canvas);
        const stream = canvas.captureStream(30);
        pipVideo.srcObject = stream;
        await pipVideo.play();

        stopWorkerRef.current = createWorkerTimer(33, () => {
          drawMaskedCamera(canvas);
        });

        pipVideo.onleavepictureinpicture = () => {
          stopPipLoop();
          setIsFloatingOpen(false);
        };

        await pipVideo.requestPictureInPicture();
        setIsFloatingOpen(true);
        return true;
      } catch {
        stopPipLoop();
        setFloatingError(
          'Tu navegador no permitió abrir la ventana flotante. Abre la app en una pestaña nueva con Chrome, Edge o Safari.'
        );
        return false;
      }
    }

    setFloatingError(
      'Este navegador no soporta ventana flotante (Picture-in-Picture). Prueba con Chrome, Edge o Safari.'
    );
    return false;
  }, [cameraStream, drawMaskedCamera, stopPipLoop]);

  const toggleFloatingCamera = useCallback(async () => {
    if (isFloatingOpen) {
      await closeFloatingCamera();
    } else {
      await openFloatingCamera();
    }
  }, [closeFloatingCamera, isFloatingOpen, openFloatingCamera]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPipLoop();
      if (docPipWindowRef.current && !docPipWindowRef.current.closed) {
        try { docPipWindowRef.current.close(); } catch { /* noop */ }
      }
      if (pipVideoRef.current && pipVideoRef.current.parentNode) {
        pipVideoRef.current.parentNode.removeChild(pipVideoRef.current);
      }
    };
  }, [stopPipLoop]);

  return {
    isFloatingOpen,
    isFloatingSupported: isSupported,
    floatingError,
    openFloatingCamera,
    closeFloatingCamera,
    toggleFloatingCamera,
  };
}
