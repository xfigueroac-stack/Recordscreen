import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AppWindow, Monitor, Maximize2, Crop, MoveDiagonal2, X } from 'lucide-react';
import type {
  CameraConfig,
  CropRegion,
  RecordingState,
  SourceConfig,
} from '../types/studio';
import {
  buildRoundedPolygonSvgPath,
  getCameraBox,
  getShapePoints,
} from '../utils/maskGeometry';

interface StagePreviewProps {
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  screenSize: { width: number; height: number };
  sourceConfig: SourceConfig;
  cameraConfig: CameraConfig;
  recordingState: RecordingState;
  countdownLeft: number;
  onCameraChange: (patch: Partial<CameraConfig>) => void;
  onRegionChange: (region: CropRegion) => void;
  onShareScreen: (mode?: SourceConfig['mode']) => void;
  onCancelCountdown: () => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

const REGION_ASPECT_VALUES: Record<Exclude<SourceConfig['regionAspect'], 'free'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  '1:1': 1,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function StagePreview({
  screenStream,
  cameraStream,
  screenSize,
  sourceConfig,
  cameraConfig,
  recordingState,
  countdownLeft,
  onCameraChange,
  onRegionChange,
  onShareScreen,
  onCancelCountdown,
}: StagePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);

  const [stageDims, setStageDims] = useState({ width: 960, height: 540 });
  const [containerDims, setContainerDims] = useState({ width: 960, height: 540 });
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [isDraggingCamera, setIsDraggingCamera] = useState(false);

  const clipId = `cam-mask-${useId().replace(/:/g, '')}`;

  // Attach live streams to preview <video> elements
  useEffect(() => {
    const v = screenVideoRef.current;
    if (!v) return;
    if (screenStream) {
      v.srcObject = screenStream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [screenStream]);

  useEffect(() => {
    const v = cameraVideoRef.current;
    if (!v) return;
    if (cameraStream) {
      v.srcObject = cameraStream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [cameraStream]);

  // Measure outer container to fit stage at true aspect ratio without clipping
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setContainerDims({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stageAspect = useMemo(() => {
    if (!screenStream || screenSize.height <= 0) return 16 / 9;
    return screenSize.width / screenSize.height;
  }, [screenStream, screenSize]);

  useEffect(() => {
    const padX = 24;
    const padY = 24;
    const availW = Math.max(240, containerDims.width - padX);
    const availH = Math.max(160, containerDims.height - padY);
    let w = availW;
    let h = w / stageAspect;
    if (h > availH) {
      h = availH;
      w = h * stageAspect;
    }
    setStageDims({ width: Math.round(w), height: Math.round(h) });
  }, [containerDims, stageAspect]);

  // Camera box in stage coordinates
  const camBox = useMemo(
    () => getCameraBox(cameraConfig, stageDims.width, stageDims.height),
    [cameraConfig, stageDims.width, stageDims.height]
  );

  // Mask geometry for SVG clip/stroke parity with canvas compositor
  const maskSvgData = useMemo(() => {
    const { width, height } = camBox;
    const scaleFactor = stageDims.width / 1280;
    const strokeWidth = Math.max(0, cameraConfig.borderWidth * scaleFactor);

    if (cameraConfig.shape === 'circle') {
      return { type: 'ellipse' as const, strokeWidth, path: '' };
    }
    if (cameraConfig.shape === 'rounded') {
      const r = (Math.min(width, height) * Math.max(0, Math.min(50, cameraConfig.cornerRadius))) / 100;
      return { type: 'rect' as const, rx: r, strokeWidth, path: '' };
    }
    const pts = getShapePoints(cameraConfig);
    const path = buildRoundedPolygonSvgPath(pts, width, height, cameraConfig.polygonRounding);
    return { type: 'path' as const, strokeWidth, path };
  }, [camBox, cameraConfig, stageDims.width]);

  // Dragging camera overlay across stage
  const handleCameraPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      setIsDraggingCamera(true);

      const startX = e.clientX;
      const startY = e.clientY;
      const startCx = cameraConfig.x;
      const startCy = cameraConfig.y;
      const halfW = camBox.width / (2 * Math.max(1, stageDims.width));
      const halfH = camBox.height / (2 * Math.max(1, stageDims.height));

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / Math.max(1, stageDims.width);
        const dy = (ev.clientY - startY) / Math.max(1, stageDims.height);
        let nx = clamp(startCx + dx, halfW, 1 - halfW);
        let ny = clamp(startCy + dy, halfH, 1 - halfH);

        // Subtle magnetic snap to stage center
        const snapThreshold = 0.018;
        const snapX = Math.abs(nx - 0.5) < snapThreshold;
        const snapY = Math.abs(ny - 0.5) < snapThreshold;
        if (snapX) nx = 0.5;
        if (snapY) ny = 0.5;
        setSnapGuides({ x: snapX, y: snapY });

        onCameraChange({ x: nx, y: ny });
      };

      const onUp = () => {
        setIsDraggingCamera(false);
        setSnapGuides({ x: false, y: false });
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };

      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [camBox.height, camBox.width, cameraConfig.x, cameraConfig.y, onCameraChange, stageDims.height, stageDims.width]
  );

  // Resizing camera overlay directly from corner handle
  const handleCameraResizeDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);

      const startX = e.clientX;
      const startY = e.clientY;
      const startSize = cameraConfig.size;

      const onMove = (ev: PointerEvent) => {
        const delta = Math.max(ev.clientX - startX, ev.clientY - startY);
        const nextSize = clamp(startSize + delta / Math.max(1, stageDims.width), 0.12, 0.6);
        onCameraChange({ size: Number(nextSize.toFixed(3)) });
      };

      const onUp = () => {
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };

      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [cameraConfig.size, onCameraChange, stageDims.width]
  );

  // Custom region drag / resize
  const handleRegionPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, handle: ResizeHandle) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);

      const startX = e.clientX;
      const startY = e.clientY;
      const startRegion = { ...sourceConfig.region };
      const minW = 0.08;
      const minH = 0.08;
      const lockedAspect =
        sourceConfig.regionAspect === 'free'
          ? null
          : REGION_ASPECT_VALUES[sourceConfig.regionAspect];

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / Math.max(1, stageDims.width);
        const dy = (ev.clientY - startY) / Math.max(1, stageDims.height);

        let { x, y, width, height } = startRegion;

        if (handle === 'move') {
          x = clamp(startRegion.x + dx, 0, 1 - startRegion.width);
          y = clamp(startRegion.y + dy, 0, 1 - startRegion.height);
        } else {
          if (handle.includes('e')) {
            width = clamp(startRegion.width + dx, minW, 1 - startRegion.x);
          }
          if (handle.includes('s')) {
            height = clamp(startRegion.height + dy, minH, 1 - startRegion.y);
          }
          if (handle.includes('w')) {
            const newX = clamp(startRegion.x + dx, 0, startRegion.x + startRegion.width - minW);
            width = startRegion.x + startRegion.width - newX;
            x = newX;
          }
          if (handle.includes('n')) {
            const newY = clamp(startRegion.y + dy, 0, startRegion.y + startRegion.height - minH);
            height = startRegion.y + startRegion.height - newY;
            y = newY;
          }

          if (lockedAspect && stageAspect > 0) {
            // Convert target aspect ratio into normalized stage space
            const normAspect = lockedAspect / stageAspect;
            const desiredH = width / normAspect;
            if (y + desiredH <= 1 && desiredH >= minH) {
              height = desiredH;
            } else {
              height = clamp(height, minH, 1 - y);
              width = clamp(height * normAspect, minW, 1 - x);
            }
          }
        }

        onRegionChange({ x, y, width, height });
      };

      const onUp = () => {
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };

      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [onRegionChange, sourceConfig.region, sourceConfig.regionAspect, stageAspect, stageDims.height, stageDims.width]
  );

  const regionPixelDims = useMemo(() => {
    const w = Math.round((screenStream ? screenSize.width : 1920) * sourceConfig.region.width);
    const h = Math.round((screenStream ? screenSize.height : 1080) * sourceConfig.region.height);
    return { w: Math.max(2, Math.round(w / 2) * 2), h: Math.max(2, Math.round(h / 2) * 2) };
  }, [screenSize.height, screenSize.width, screenStream, sourceConfig.region.height, sourceConfig.region.width]);

  const showRegionOverlay =
    Boolean(screenStream) && sourceConfig.mode === 'region' && recordingState === 'idle';
  const r = sourceConfig.region;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-h-0 flex items-center justify-center bg-[#0B0D11] overflow-hidden select-none"
    >
      {/* Scaled Preview Stage */}
      <div
        ref={stageRef}
        className={`relative overflow-hidden rounded-md border transition-colors ${
          recordingState === 'recording'
            ? 'border-[#E5484D]/70 shadow-[0_0_0_1px_rgba(229,72,77,0.35),0_20px_50px_rgba(0,0,0,0.6)]'
            : 'border-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.55)]'
        } ${screenStream ? 'bg-black' : 'bg-[#14171E] transparency-grid'}`}
        style={{ width: `${stageDims.width}px`, height: `${stageDims.height}px` }}
      >
        {/* Live Screen Video */}
        <video
          ref={screenVideoRef}
          muted
          playsInline
          autoPlay
          className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
            screenStream ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Empty Stage Prompt when no screen is shared yet */}
        {!screenStream && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
            <div className="max-w-md space-y-5">
              <div className="space-y-1.5">
                <h2
                  className="text-xl font-semibold text-[#F1F5F9] tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Elige qué deseas grabar
                </h2>
                <p className="text-sm text-[#94A3B8]">
                  Selecciona pantalla completa, una ventana, una pestaña con audio o un área personalizada.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onShareScreen('screen')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#F1F5F9] text-[#0E1014] text-xs font-semibold hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Monitor className="w-4 h-4" aria-hidden="true" />
                  Pantalla completa
                </button>
                <button
                  type="button"
                  onClick={() => onShareScreen('tab')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[#F1F5F9] text-xs font-medium hover:bg-white/[0.14] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <AppWindow className="w-4 h-4" aria-hidden="true" />
                  Pestaña (con audio)
                </button>
                <button
                  type="button"
                  onClick={() => onShareScreen('window')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[#F1F5F9] text-xs font-medium hover:bg-white/[0.14] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  Ventana
                </button>
                <button
                  type="button"
                  onClick={() => onShareScreen('region')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[#F1F5F9] text-xs font-medium hover:bg-white/[0.14] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crop className="w-4 h-4" aria-hidden="true" />
                  Área personalizada
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Snap center guide lines while dragging camera */}
        {isDraggingCamera && snapGuides.x && (
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-[#E5484D]/80 pointer-events-none z-20" />
        )}
        {isDraggingCamera && snapGuides.y && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[#E5484D]/80 pointer-events-none z-20" />
        )}

        {/* Custom Region Selection Overlay */}
        {showRegionOverlay && (
          <div className="absolute inset-0 z-10 pointer-events-none">
            {/* Dimmed outer areas */}
            <div
              className="absolute bg-black/60"
              style={{ top: 0, left: 0, right: 0, height: `${r.y * 100}%` }}
            />
            <div
              className="absolute bg-black/60"
              style={{
                top: `${(r.y + r.height) * 100}%`,
                left: 0,
                right: 0,
                bottom: 0,
              }}
            />
            <div
              className="absolute bg-black/60"
              style={{
                top: `${r.y * 100}%`,
                left: 0,
                width: `${r.x * 100}%`,
                height: `${r.height * 100}%`,
              }}
            />
            <div
              className="absolute bg-black/60"
              style={{
                top: `${r.y * 100}%`,
                left: `${(r.x + r.width) * 100}%`,
                right: 0,
                height: `${r.height * 100}%`,
              }}
            />

            {/* Active interactive crop rectangle */}
            <div
              className="absolute border-2 border-[#E5484D] pointer-events-auto cursor-move"
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.width * 100}%`,
                height: `${r.height * 100}%`,
              }}
              onPointerDown={(e) => handleRegionPointerDown(e, 'move')}
            >
              {/* Rule-of-thirds subtle grid */}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-r border-b border-white/15" />
                <div className="border-b border-white/15" />
                <div className="border-r border-white/15" />
                <div className="border-r border-white/15" />
                <div />
              </div>

              {/* Exact pixel readout */}
              <div className="absolute left-2 top-2 px-2 py-0.5 rounded bg-[#0E1014]/85 text-[11px] font-mono tabular-nums text-[#F1F5F9] pointer-events-none">
                {regionPixelDims.w} × {regionPixelDims.h} px
              </div>

              {/* 8 Resize Handles */}
              {(
                [
                  { h: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                  { h: 'n', cls: 'left-1/2 -translate-x-1/2 -top-1.5 cursor-ns-resize' },
                  { h: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                  { h: 'e', cls: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                  { h: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
                  { h: 's', cls: 'left-1/2 -translate-x-1/2 -bottom-1.5 cursor-ns-resize' },
                  { h: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
                  { h: 'w', cls: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
                ] as const
              ).map((item) => (
                <button
                  key={item.h}
                  type="button"
                  aria-label={`Redimensionar área ${item.h}`}
                  onPointerDown={(e) => handleRegionPointerDown(e, item.h)}
                  className={`absolute w-3.5 h-3.5 rounded-xs bg-white border border-[#E5484D] shadow-sm ${item.cls}`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Draggable, Resizable, Masked Camera Overlay */}
        {cameraConfig.enabled && (
          <div
            role="region"
            aria-label="Cámara superpuesta arrastrable"
            onPointerDown={handleCameraPointerDown}
            className="absolute z-30 group cursor-grab active:cursor-grabbing touch-none"
            style={{
              left: `${camBox.left}px`,
              top: `${camBox.top}px`,
              width: `${camBox.width}px`,
              height: `${camBox.height}px`,
              opacity: cameraConfig.opacity,
              filter: cameraConfig.shadow ? 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55))' : undefined,
            }}
          >
            {/* SVG Clip Path matching Canvas2D geometry */}
            <svg
              width={0}
              height={0}
              className="absolute pointer-events-none"
              aria-hidden="true"
            >
              <defs>
                <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                  {maskSvgData.type === 'ellipse' && (
                    <ellipse
                      cx={camBox.width / 2}
                      cy={camBox.height / 2}
                      rx={camBox.width / 2}
                      ry={camBox.height / 2}
                    />
                  )}
                  {maskSvgData.type === 'rect' && (
                    <rect
                      x={0}
                      y={0}
                      width={camBox.width}
                      height={camBox.height}
                      rx={maskSvgData.rx}
                      ry={maskSvgData.rx}
                    />
                  )}
                  {maskSvgData.type === 'path' && <path d={maskSvgData.path} />}
                </clipPath>
              </defs>
            </svg>

            {/* Clipped Camera Surface */}
            <div
              className="absolute inset-0 bg-[#1D212B] overflow-hidden"
              style={{ clipPath: `url(#${clipId})` }}
            >
              <video
                ref={cameraVideoRef}
                muted
                playsInline
                autoPlay
                className={`w-full h-full object-cover pointer-events-none ${
                  cameraStream ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  transform: cameraConfig.mirror ? 'scaleX(-1)' : undefined,
                }}
              />
              {!cameraStream && (
                <div className="absolute inset-0 flex items-center justify-center text-[11px] font-medium text-[#94A3B8] px-2 text-center">
                  Cámara
                </div>
              )}
            </div>

            {/* Mask-Conforming Border Stroke */}
            {maskSvgData.strokeWidth > 0.25 && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                viewBox={`0 0 ${camBox.width} ${camBox.height}`}
                aria-hidden="true"
              >
                {maskSvgData.type === 'ellipse' && (
                  <ellipse
                    cx={camBox.width / 2}
                    cy={camBox.height / 2}
                    rx={Math.max(1, camBox.width / 2 - maskSvgData.strokeWidth / 2)}
                    ry={Math.max(1, camBox.height / 2 - maskSvgData.strokeWidth / 2)}
                    fill="none"
                    stroke={cameraConfig.borderColor}
                    strokeWidth={maskSvgData.strokeWidth}
                  />
                )}
                {maskSvgData.type === 'rect' && (
                  <rect
                    x={maskSvgData.strokeWidth / 2}
                    y={maskSvgData.strokeWidth / 2}
                    width={Math.max(1, camBox.width - maskSvgData.strokeWidth)}
                    height={Math.max(1, camBox.height - maskSvgData.strokeWidth)}
                    rx={Math.max(0, (maskSvgData.rx || 0) - maskSvgData.strokeWidth / 2)}
                    ry={Math.max(0, (maskSvgData.rx || 0) - maskSvgData.strokeWidth / 2)}
                    fill="none"
                    stroke={cameraConfig.borderColor}
                    strokeWidth={maskSvgData.strokeWidth}
                  />
                )}
                {maskSvgData.type === 'path' && (
                  <path
                    d={maskSvgData.path}
                    fill="none"
                    stroke={cameraConfig.borderColor}
                    strokeWidth={maskSvgData.strokeWidth}
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            )}

            {/* Subtle bounding outline + resize handle on hover/drag */}
            <div className="absolute -inset-1 rounded-sm border border-dashed border-white/0 group-hover:border-white/40 transition-colors pointer-events-none" />
            <button
              type="button"
              onPointerDown={handleCameraResizeDown}
              title="Arrastra para redimensionar la cámara"
              aria-label="Redimensionar cámara"
              className="absolute -right-2 -bottom-2 w-6 h-6 rounded-full bg-[#111318] border border-white/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-nwse-resize shadow-md"
            >
              <MoveDiagonal2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Countdown Overlay */}
        {recordingState === 'countdown' && countdownLeft > 0 && (
          <div className="absolute inset-0 z-40 bg-black/65 backdrop-blur-[2px] flex flex-col items-center justify-center gap-5">
            <span
              className="text-8xl font-bold font-mono tabular-nums text-white"
              aria-live="assertive"
            >
              {countdownLeft}
            </span>
            <button
              type="button"
              onClick={onCancelCountdown}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Cancelar inicio
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
