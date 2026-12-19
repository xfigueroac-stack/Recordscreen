import { AppWindow, ExternalLink, Mic, MicOff, MonitorUp, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import type { AudioConfig, CaptureMode, DeviceOption } from '../types/studio';
import type { MediaStatus, StudioNotice } from '../hooks/useScreenRecorder';

interface AudioPanelProps {
  config: AudioConfig;
  microphones: DeviceOption[];
  micLevel: number;
  systemLevel: number;
  hasMicAudioTrack: boolean;
  hasSystemAudioTrack: boolean;
  micStatus: MediaStatus;
  micError: StudioNotice | null;
  onChange: (patch: Partial<AudioConfig>) => void;
  onRetryMic: () => void;
  onShareWithAudio: (mode: CaptureMode) => void;
}

function LevelMeter({ level, active }: { level: number; active: boolean }) {
  const pct = Math.max(0, Math.min(100, Math.round(level * 100)));
  const color = pct > 85 ? 'bg-[#E5484D]' : pct > 62 ? 'bg-[#E5A00D]' : 'bg-[#16A34A]';

  return (
    <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden" aria-hidden="true">
      <div
        className={`h-full transition-[width] duration-75 ease-out rounded-full ${active ? color : 'bg-white/20'}`}
        style={{ width: `${active ? pct : 0}%` }}
      />
    </div>
  );
}

export function AudioPanel({
  config,
  microphones,
  micLevel,
  systemLevel,
  hasMicAudioTrack,
  hasSystemAudioTrack,
  micStatus,
  micError,
  onChange,
  onRetryMic,
  onShareWithAudio,
}: AudioPanelProps) {
  return (
    <div className="space-y-6">
      {/* Microphone section */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {config.micEnabled ? (
              <Mic className="w-4 h-4 text-[#E2E8F0]" aria-hidden="true" />
            ) : (
              <MicOff className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
            )}
            <h3 className="text-xs font-semibold text-[#E2E8F0]">Micrófono</h3>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.micEnabled}
            onClick={() => onChange({ micEnabled: !config.micEnabled })}
            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
              config.micEnabled ? 'bg-[#E5484D]' : 'bg-white/[0.15]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                config.micEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="mic-select" className="block text-xs text-[#94A3B8]">
            Fuente de entrada
          </label>
          <select
            id="mic-select"
            value={config.micDeviceId}
            onChange={(e) => onChange({ micDeviceId: e.target.value })}
            disabled={!config.micEnabled}
            className="w-full px-3 py-2 rounded-md bg-[#0E1014] border border-white/[0.12] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5484D] disabled:opacity-45"
          >
            <option value="">Micrófono predeterminado</option>
            {microphones.map((mic) => (
              <option key={mic.deviceId} value={mic.deviceId}>
                {mic.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Nivel en vivo</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {Math.round(config.micVolume * 100)}%
            </span>
          </div>
          <LevelMeter level={micLevel} active={config.micEnabled && hasMicAudioTrack} />
          <input
            type="range"
            min={0}
            max={150}
            value={Math.round(config.micVolume * 100)}
            disabled={!config.micEnabled}
            onChange={(e) => onChange({ micVolume: Number(e.target.value) / 100 })}
            className="w-full studio-slider mt-1"
          />
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={!config.micEnabled}
            onClick={() => onChange({ noiseSuppression: !config.noiseSuppression })}
            className="w-full flex items-center justify-between py-1 text-xs text-[#CBD5E1] cursor-pointer disabled:opacity-45"
          >
            <span>Supresión de ruido</span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {config.noiseSuppression ? 'Activa' : 'Desactivada'}
            </span>
          </button>

          <button
            type="button"
            disabled={!config.micEnabled}
            onClick={() => onChange({ echoCancellation: !config.echoCancellation })}
            className="w-full flex items-center justify-between py-1 text-xs text-[#CBD5E1] cursor-pointer disabled:opacity-45"
          >
            <span>Cancelación de eco</span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {config.echoCancellation ? 'Activa' : 'Desactivada'}
            </span>
          </button>
        </div>

        {config.micEnabled && (micError || micStatus === 'error') && (
          <div className="rounded-md bg-[#E5A00D]/10 border border-[#E5A00D]/30 p-3 space-y-2.5 text-xs text-[#FDE68A]">
            <p className="leading-relaxed">
              {micError?.message || 'No se pudo acceder al micrófono.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetryMic}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Activar micrófono
              </button>
              {micError?.needsNewTab && (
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

      {/* System Audio section */}
      <section className="space-y-3.5 pt-5 border-t border-white/[0.08]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {config.systemEnabled ? (
              <Volume2 className="w-4 h-4 text-[#E2E8F0]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
            )}
            <h3 className="text-xs font-semibold text-[#E2E8F0]">Audio del equipo</h3>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.systemEnabled}
            onClick={() => onChange({ systemEnabled: !config.systemEnabled })}
            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
              config.systemEnabled ? 'bg-[#E5484D]' : 'bg-white/[0.15]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                config.systemEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Nivel de salida capturado</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {Math.round(config.systemVolume * 100)}%
            </span>
          </div>
          <LevelMeter level={systemLevel} active={config.systemEnabled && hasSystemAudioTrack} />
          <input
            type="range"
            min={0}
            max={150}
            value={Math.round(config.systemVolume * 100)}
            disabled={!config.systemEnabled}
            onChange={(e) => onChange({ systemVolume: Number(e.target.value) / 100 })}
            className="w-full studio-slider mt-1"
          />
        </div>

        {hasSystemAudioTrack ? (
          <p className="text-[11px] text-[#86EFAC] leading-relaxed">
            El audio del equipo se está mezclando en vivo junto con tu micrófono.
          </p>
        ) : (
          <div className="space-y-2.5 pt-1">
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              No hay pista de audio del equipo activa. Elige una pantalla completa o pestaña y activa la casilla de audio del navegador:
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => onShareWithAudio('screen')}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#F1F5F9] transition-colors cursor-pointer"
              >
                <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
                Elegir pantalla con audio
              </button>
              <button
                type="button"
                onClick={() => onShareWithAudio('tab')}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-[#E2E8F0] transition-colors cursor-pointer"
              >
                <AppWindow className="w-3.5 h-3.5" aria-hidden="true" />
                Elegir pestaña con audio
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
