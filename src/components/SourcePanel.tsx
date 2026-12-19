import { AppWindow, Crop, ExternalLink, Maximize2, Monitor, MonitorUp, RotateCcw } from 'lucide-react';
import type {
  CaptureMode,
  CountdownOption,
  FpsOption,
  ResolutionPreset,
  SourceConfig,
  VideoQualityPreset,
} from '../types/studio';
import type { StudioNotice } from '../hooks/useScreenRecorder';

interface SourcePanelProps {
  config: SourceConfig;
  hasScreenStream: boolean;
  screenSize: { width: number; height: number };
  screenError: StudioNotice | null;
  isRecordingLocked: boolean;
  onChange: (patch: Partial<SourceConfig>) => void;
  onShareScreen: (mode?: CaptureMode) => void;
}

const MODES: Array<{ id: CaptureMode; label: string; desc: string; icon: typeof Monitor }> = [
  { id: 'screen', label: 'Pantalla', desc: 'Todo el monitor', icon: Monitor },
  { id: 'window', label: 'Ventana', desc: 'Una app específica', icon: Maximize2 },
  { id: 'tab', label: 'Pestaña', desc: 'Audio directo', icon: AppWindow },
  { id: 'region', label: 'Área', desc: 'Recorte libre', icon: Crop },
];

const REGION_ASPECTS: Array<{ id: SourceConfig['regionAspect']; label: string }> = [
  { id: 'free', label: 'Libre' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '4:3', label: '4:3' },
  { id: '1:1', label: '1:1' },
];

export function SourcePanel({
  config,
  hasScreenStream,
  screenSize,
  screenError,
  isRecordingLocked,
  onChange,
  onShareScreen,
}: SourcePanelProps) {
  const applyRegionAspect = (aspect: SourceConfig['regionAspect']) => {
    if (aspect === 'free') {
      onChange({ regionAspect: 'free' });
      return;
    }
    const ratios: Record<Exclude<SourceConfig['regionAspect'], 'free'>, number> = {
      '16:9': 16 / 9,
      '9:16': 9 / 16,
      '4:3': 4 / 3,
      '1:1': 1,
    };
    const stageAspect = screenSize.height > 0 ? screenSize.width / screenSize.height : 16 / 9;
    const normAspect = ratios[aspect] / stageAspect;

    let w = 0.72;
    let h = w / normAspect;
    if (h > 0.85) {
      h = 0.85;
      w = h * normAspect;
    }
    if (w > 0.92) {
      w = 0.92;
      h = w / normAspect;
    }
    onChange({
      regionAspect: aspect,
      region: {
        x: (1 - w) / 2,
        y: (1 - h) / 2,
        width: w,
        height: h,
      },
    });
  };

  const regionPxW = Math.max(
    2,
    Math.round(((hasScreenStream ? screenSize.width : 1920) * config.region.width) / 2) * 2
  );
  const regionPxH = Math.max(
    2,
    Math.round(((hasScreenStream ? screenSize.height : 1080) * config.region.height) / 2) * 2
  );

  return (
    <div className="space-y-6">
      {/* Capture mode */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#E2E8F0]">Modo de captura</h3>
          {isRecordingLocked && (
            <span className="text-[11px] text-[#94A3B8]">Fijo al grabar</span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = config.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={isRecordingLocked}
                onClick={() => onChange({ mode: m.id })}
                className={`flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-md border text-center transition-colors cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'bg-white/[0.1] border-[#E5484D]/80 text-[#F1F5F9]'
                    : 'bg-white/[0.02] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="text-xs font-medium whitespace-nowrap">{m.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isRecordingLocked}
          onClick={() => onShareScreen(config.mode)}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-45 border border-white/[0.1] text-xs font-medium text-[#F1F5F9] transition-colors cursor-pointer"
        >
          <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
          {hasScreenStream ? 'Cambiar pantalla o ventana' : 'Elegir pantalla o ventana'}
        </button>

        {hasScreenStream && (
          <p className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
            Fuente detectada: {screenSize.width} × {screenSize.height} px
          </p>
        )}

        {screenError && (
          <div className="rounded-md bg-[#E5484D]/12 border border-[#E5484D]/30 p-3 space-y-2 text-xs text-[#FCA5A5]">
            <p className="leading-relaxed">{screenError.message}</p>
            {screenError.needsNewTab && (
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
        )}
      </section>

      {/* Region settings */}
      {config.mode === 'region' && (
        <section className="space-y-3 pt-4 border-t border-white/[0.08]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#E2E8F0]">Área personalizada</h3>
            <button
              type="button"
              disabled={isRecordingLocked}
              onClick={() =>
                onChange({
                  regionAspect: 'free',
                  region: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
                })
              }
              className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Restablecer
            </button>
          </div>

          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Arrastra el recuadro rojo o sus bordes sobre la vista previa para definir qué parte grabar.
          </p>

          <div className="grid grid-cols-5 gap-1">
            {REGION_ASPECTS.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={isRecordingLocked}
                onClick={() => applyRegionAspect(a.id)}
                className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                  config.regionAspect === a.id
                    ? 'bg-[#F1F5F9] text-[#0E1014]'
                    : 'bg-white/[0.05] text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Tamaño del recorte</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {regionPxW} × {regionPxH} px
            </span>
          </div>
        </section>
      )}

      {/* Output video settings */}
      <section className="space-y-4 pt-4 border-t border-white/[0.08]">
        <h3 className="text-xs font-semibold text-[#E2E8F0]">Salida de video</h3>

        <div className="space-y-1.5">
          <span className="text-xs text-[#94A3B8]">Resolución máxima</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-white/[0.04]">
            {(
              [
                { id: '720p', label: '720p' },
                { id: '1080p', label: '1080p' },
                { id: 'native', label: 'Nativa' },
              ] as Array<{ id: ResolutionPreset; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isRecordingLocked}
                onClick={() => onChange({ resolution: opt.id })}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                  config.resolution === opt.id
                    ? 'bg-[#1F2430] text-[#F1F5F9] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-[#94A3B8]">Cuadros por segundo</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-white/[0.04]">
            {([24, 30, 60] as FpsOption[]).map((fps) => (
              <button
                key={fps}
                type="button"
                disabled={isRecordingLocked}
                onClick={() => onChange({ fps })}
                className={`py-1.5 rounded text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                  config.fps === fps
                    ? 'bg-[#1F2430] text-[#F1F5F9] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {fps} fps
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-[#94A3B8]">Calidad de grabación</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-white/[0.04]">
            {(
              [
                { id: 'light', label: 'Ligera' },
                { id: 'standard', label: 'Estándar' },
                { id: 'high', label: 'Alta' },
              ] as Array<{ id: VideoQualityPreset; label: string }>
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                disabled={isRecordingLocked}
                onClick={() => onChange({ quality: q.id })}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                  config.quality === q.id
                    ? 'bg-[#1F2430] text-[#F1F5F9] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-[#94A3B8]">Cuenta regresiva</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-white/[0.04]">
            {([0, 3, 5] as CountdownOption[]).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChange({ countdown: sec })}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  config.countdown === sec
                    ? 'bg-[#1F2430] text-[#F1F5F9] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {sec === 0 ? 'Sin espera' : `${sec} seg`}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
