import { ExternalLink, FlipHorizontal2, PictureInPicture2, RefreshCw } from 'lucide-react';
import {
  BORDER_COLOR_SWATCHES,
  type CameraAspectRatio,
  type CameraConfig,
  type CameraMaskShape,
  type DeviceOption,
} from '../types/studio';
import type { MediaStatus, StudioNotice } from '../hooks/useScreenRecorder';
import {
  buildRoundedPolygonSvgPath,
  generateRegularPolygonPoints,
  generateStarPoints,
} from '../utils/maskGeometry';
import { PolygonEditor } from './PolygonEditor';

interface CameraPanelProps {
  config: CameraConfig;
  cameras: DeviceOption[];
  cameraStatus: MediaStatus;
  cameraError: StudioNotice | null;
  isFloatingOpen: boolean;
  floatingError: string | null;
  onChange: (patch: Partial<CameraConfig>) => void;
  onRetryCamera: () => void;
  onToggleFloatingCamera: () => void;
}

const SHAPE_OPTIONS: Array<{ id: CameraMaskShape; label: string }> = [
  { id: 'circle', label: 'Circular' },
  { id: 'rounded', label: 'Cuadrada' },
  { id: 'triangle', label: 'Triángulo' },
  { id: 'diamond', label: 'Diamante' },
  { id: 'pentagon', label: 'Pentágono' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'octagon', label: 'Octágono' },
  { id: 'star', label: 'Estrella' },
  { id: 'custom', label: 'Libre' },
];

const ASPECT_OPTIONS: CameraAspectRatio[] = ['1:1', '4:3', '16:9', '3:4'];

const POSITION_PRESETS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Sup. izq.', x: 0.14, y: 0.2 },
  { label: 'Sup. der.', x: 0.86, y: 0.2 },
  { label: 'Centro', x: 0.5, y: 0.5 },
  { label: 'Inf. izq.', x: 0.14, y: 0.78 },
  { label: 'Inf. der.', x: 0.86, y: 0.78 },
];

function ShapeGlyph({ shape }: { shape: CameraMaskShape }) {
  if (shape === 'circle') {
    return (
      <svg viewBox="0 0 28 28" className="w-5 h-5" aria-hidden="true">
        <circle cx="14" cy="14" r="10.5" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  if (shape === 'rounded') {
    return (
      <svg viewBox="0 0 28 28" className="w-5 h-5" aria-hidden="true">
        <rect x="3.5" y="3.5" width="21" height="21" rx="5" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  const pts =
    shape === 'triangle'
      ? generateRegularPolygonPoints(3, 0, 0.44)
      : shape === 'diamond'
        ? generateRegularPolygonPoints(4, 0, 0.44)
        : shape === 'pentagon'
          ? generateRegularPolygonPoints(5, 0, 0.44)
          : shape === 'hexagon'
            ? generateRegularPolygonPoints(6, 0, 0.44)
            : shape === 'octagon'
              ? generateRegularPolygonPoints(8, 0, 0.44)
              : shape === 'star'
                ? generateStarPoints(5, 0, 0.45, 0.21)
                : [
                    { x: 0.5, y: 0.08 },
                    { x: 0.9, y: 0.3 },
                    { x: 0.82, y: 0.86 },
                    { x: 0.2, y: 0.92 },
                    { x: 0.1, y: 0.38 },
                  ];
  const d = buildRoundedPolygonSvgPath(pts, 28, 28, 6);
  return (
    <svg viewBox="0 0 28 28" className="w-5 h-5" aria-hidden="true">
      <path d={d} fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function CameraPanel({
  config,
  cameras,
  cameraStatus,
  cameraError,
  isFloatingOpen,
  floatingError,
  onChange,
  onRetryCamera,
  onToggleFloatingCamera,
}: CameraPanelProps) {
  const isPolygon = config.shape !== 'circle' && config.shape !== 'rounded';

  const handleSelectShape = (shape: CameraMaskShape) => {
    if (shape === 'custom' && config.customPoints.length < 3) {
      onChange({
        shape,
        customPoints: generateRegularPolygonPoints(config.polygonSides, 0, 0.46),
      });
      return;
    }
    onChange({ shape });
  };

  return (
    <div className="space-y-6">
      {/* Camera Toggle & Source */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#E2E8F0]">Cámara web</h3>
          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            onClick={() => onChange({ enabled: !config.enabled })}
            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
              config.enabled ? 'bg-[#E5484D]' : 'bg-white/[0.15]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                config.enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="camera-select" className="block text-xs text-[#94A3B8]">
            Dispositivo de video
          </label>
          <select
            id="camera-select"
            value={config.deviceId}
            onChange={(e) => onChange({ deviceId: e.target.value })}
            disabled={!config.enabled}
            className="w-full px-3 py-2 rounded-md bg-[#0E1014] border border-white/[0.12] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5484D] disabled:opacity-45"
          >
            <option value="">Cámara predeterminada</option>
            {cameras.map((cam) => (
              <option key={cam.deviceId} value={cam.deviceId}>
                {cam.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={!config.enabled}
          onClick={() => onChange({ mirror: !config.mirror })}
          className={`w-full inline-flex items-center justify-between px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer disabled:opacity-45 ${
            config.mirror
              ? 'bg-white/[0.08] border-white/[0.18] text-[#F1F5F9]'
              : 'bg-transparent border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden="true" />
            Voltear horizontalmente (espejo)
          </span>
          <span className="font-mono text-[11px]">{config.mirror ? 'Sí' : 'No'}</span>
        </button>

        {/* Always-on-top Floating Camera controls */}
        <div className="space-y-2 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            disabled={!config.enabled}
            onClick={() => onChange({ floatingOnRecord: !config.floatingOnRecord })}
            className="w-full flex items-center justify-between py-1 text-xs text-[#CBD5E1] cursor-pointer disabled:opacity-45"
          >
            <span>Flotante automática al grabar</span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {config.floatingOnRecord ? 'Sí' : 'No'}
            </span>
          </button>

          <button
            type="button"
            disabled={!config.enabled}
            onClick={onToggleFloatingCamera}
            className={`w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
              isFloatingOpen
                ? 'bg-[#E5484D]/15 border-[#E5484D]/45 text-[#FCA5A5] hover:bg-[#E5484D]/25'
                : 'bg-white/[0.06] border-white/[0.1] text-[#F1F5F9] hover:bg-white/[0.12]'
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isFloatingOpen ? 'Cerrar ventana flotante' : 'Abrir ventana flotante'}
          </button>

          <p className="text-[11px] text-[#94A3B8] leading-relaxed">
            Mantiene tu cámara visible sobre otras pestañas y ventanas mientras grabas.
          </p>

          {floatingError && (
            <p className="text-[11px] text-[#FDE68A] leading-relaxed">{floatingError}</p>
          )}
        </div>

        {config.enabled && (cameraError || cameraStatus === 'error') && (
          <div className="rounded-md bg-[#E5A00D]/10 border border-[#E5A00D]/30 p-3 space-y-2.5 text-xs text-[#FDE68A]">
            <p className="leading-relaxed">
              {cameraError?.message || 'No se pudo acceder a la cámara.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetryCamera}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Activar cámara
              </button>
              {cameraError?.needsNewTab && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#F1F5F9] text-[#0E1014] hover:bg-white text-[11px] font-semibold transition-colors"
                >
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  Abrir en pestaña nueva
                </a>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Mask shape selector */}
      <section className="space-y-3 pt-4 border-t border-white/[0.08]">
        <h3 className="text-xs font-semibold text-[#E2E8F0]">Máscara y geometría</h3>

        <div className="grid grid-cols-3 gap-1.5">
          {SHAPE_OPTIONS.map((opt) => {
            const active = config.shape === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!config.enabled}
                onClick={() => handleSelectShape(opt.id)}
                className={`flex flex-col items-center gap-1 py-2 px-1 rounded-md border transition-colors cursor-pointer disabled:opacity-40 ${
                  active
                    ? 'bg-white/[0.1] border-[#E5484D]/80 text-[#F1F5F9]'
                    : 'bg-white/[0.02] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.05]'
                }`}
              >
                <ShapeGlyph shape={opt.id} />
                <span className="text-[11px] font-medium whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Aspect ratio for non-circle masks */}
        {config.shape !== 'circle' && (
          <div className="space-y-1.5 pt-1">
            <span className="text-xs text-[#94A3B8]">Proporción</span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-white/[0.04]">
              {ASPECT_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  disabled={!config.enabled}
                  onClick={() => onChange({ aspectRatio: ratio })}
                  className={`py-1 rounded text-[11px] font-mono tabular-nums font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                    config.aspectRatio === ratio
                      ? 'bg-[#1F2430] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Corner radius for rounded square/rect */}
        {config.shape === 'rounded' && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Redondez de esquinas</span>
              <span className="font-mono tabular-nums text-[#E2E8F0]">{config.cornerRadius}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              value={config.cornerRadius}
              onChange={(e) => onChange({ cornerRadius: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </div>
        )}

        {/* Polygon controls */}
        {isPolygon && (
          <div className="space-y-3.5 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">Rotación</span>
                <span className="font-mono tabular-nums text-[#E2E8F0]">{config.polygonRotation}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={config.polygonRotation}
                onChange={(e) => onChange({ polygonRotation: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">Suavizado de vértices</span>
                <span className="font-mono tabular-nums text-[#E2E8F0]">{config.polygonRounding}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={config.polygonRounding}
                onChange={(e) => onChange({ polygonRounding: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            {config.shape === 'custom' && (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">Lados base</span>
                    <span className="font-mono tabular-nums text-[#E2E8F0]">{config.polygonSides}</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={12}
                    value={config.polygonSides}
                    onChange={(e) => {
                      const sides = Number(e.target.value);
                      onChange({
                        polygonSides: sides,
                        customPoints: generateRegularPolygonPoints(sides, 0, 0.46),
                      });
                    }}
                    className="w-full studio-slider"
                  />
                </div>

                <PolygonEditor
                  points={config.customPoints}
                  sides={config.polygonSides}
                  rounding={config.polygonRounding}
                  onChange={(pts) => onChange({ customPoints: pts })}
                />
              </>
            )}
          </div>
        )}
      </section>

      {/* Size, Opacity, Position */}
      <section className="space-y-4 pt-4 border-t border-white/[0.08]">
        <h3 className="text-xs font-semibold text-[#E2E8F0]">Tamaño, opacidad y posición</h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Tamaño</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {Math.round(config.size * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={12}
            max={60}
            value={Math.round(config.size * 100)}
            onChange={(e) => onChange({ size: Number(e.target.value) / 100 })}
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Opacidad</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {Math.round(config.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={100}
            value={Math.round(config.opacity * 100)}
            onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })}
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-[#94A3B8]">Posición rápida</span>
          <div className="grid grid-cols-5 gap-1">
            {POSITION_PRESETS.map((pos) => (
              <button
                key={pos.label}
                type="button"
                disabled={!config.enabled}
                onClick={() => onChange({ x: pos.x, y: pos.y })}
                className="py-1.5 px-1 rounded bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-40 text-[10px] font-medium text-[#CBD5E1] transition-colors cursor-pointer whitespace-nowrap truncate"
                title={pos.label}
              >
                {pos.label.replace(' ', '\u00A0').replace('Sup.', 'S').replace('Inf.', 'I').replace('izq.', 'Izq').replace('der.', 'Der')}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#94A3B8]">
            También puedes arrastrarla y redimensionarla directamente sobre la pantalla.
          </p>
        </div>
      </section>

      {/* Border and Shadow */}
      <section className="space-y-3.5 pt-4 border-t border-white/[0.08]">
        <h3 className="text-xs font-semibold text-[#E2E8F0]">Borde y sombra</h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Grosor del borde</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">{config.borderWidth} px</span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            value={config.borderWidth}
            onChange={(e) => onChange({ borderWidth: Number(e.target.value) })}
            className="w-full studio-slider"
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-[#94A3B8]">Color</span>
          <div className="flex items-center gap-1.5">
            {BORDER_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.value}
                type="button"
                aria-label={`Borde ${swatch.label}`}
                title={swatch.label}
                onClick={() => onChange({ borderColor: swatch.value })}
                className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                  config.borderColor === swatch.value
                    ? 'scale-110 border-white ring-2 ring-[#E5484D]'
                    : 'border-white/20 hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.value }}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChange({ shadow: !config.shadow })}
          className="w-full flex items-center justify-between py-1.5 text-xs text-[#CBD5E1] cursor-pointer"
        >
          <span>Sombra proyectada</span>
          <span className="font-mono text-[11px] text-[#94A3B8]">
            {config.shadow ? 'Activa' : 'Desactivada'}
          </span>
        </button>
      </section>
    </div>
  );
}
