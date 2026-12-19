import {
  Circle,
  Pause,
  Play,
  Square,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Monitor,
  PictureInPicture2,
} from 'lucide-react';
import type { RecordingState } from '../types/studio';
import { formatDuration } from '../utils/formatters';

interface TransportBarProps {
  recordingState: RecordingState;
  elapsedMs: number;
  hasScreenStream: boolean;
  cameraEnabled: boolean;
  isFloatingOpen: boolean;
  micEnabled: boolean;
  systemAudioEnabled: boolean;
  hasSystemAudioTrack: boolean;
  onStartRecording: () => void;
  onTogglePause: () => void;
  onStopRecording: () => void;
  onShareScreen: () => void;
  onToggleCamera: () => void;
  onToggleFloatingCamera: () => void;
  onToggleMic: () => void;
  onToggleSystemAudio: () => void;
}

export function TransportBar({
  recordingState,
  elapsedMs,
  hasScreenStream,
  cameraEnabled,
  isFloatingOpen,
  micEnabled,
  systemAudioEnabled,
  hasSystemAudioTrack,
  onStartRecording,
  onTogglePause,
  onStopRecording,
  onShareScreen,
  onToggleCamera,
  onToggleFloatingCamera,
  onToggleMic,
  onToggleSystemAudio,
}: TransportBarProps) {
  const isRecording = recordingState === 'recording';
  const isPaused = recordingState === 'paused';
  const isBusy = isRecording || isPaused || recordingState === 'stopping' || recordingState === 'countdown';

  return (
    <div className="shrink-0 border-t border-white/[0.08] bg-[#111318] px-5 py-3 flex flex-wrap items-center justify-between gap-4">
      {/* Left: Quick source toggles */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onShareScreen}
          title={hasScreenStream ? 'Cambiar fuente de pantalla' : 'Seleccionar pantalla'}
          aria-label={hasScreenStream ? 'Cambiar fuente de pantalla' : 'Seleccionar pantalla'}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            hasScreenStream
              ? 'bg-white/[0.1] text-[#F1F5F9] hover:bg-white/[0.15]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
          }`}
        >
          <Monitor className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Pantalla</span>
        </button>

        <button
          type="button"
          onClick={onToggleCamera}
          title={cameraEnabled ? 'Ocultar cámara' : 'Mostrar cámara'}
          aria-label={cameraEnabled ? 'Ocultar cámara' : 'Mostrar cámara'}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            cameraEnabled
              ? 'bg-white/[0.1] text-[#F1F5F9] hover:bg-white/[0.15]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
          }`}
        >
          {cameraEnabled ? (
            <Video className="w-4 h-4" aria-hidden="true" />
          ) : (
            <VideoOff className="w-4 h-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Cámara</span>
        </button>

        <button
          type="button"
          onClick={onToggleFloatingCamera}
          title={
            isFloatingOpen
              ? 'Cerrar ventana flotante de cámara'
              : 'Mantener cámara visible sobre otras ventanas y pestañas'
          }
          aria-label="Alternar cámara flotante"
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            isFloatingOpen
              ? 'bg-[#E5484D]/20 text-[#FCA5A5] hover:bg-[#E5484D]/30'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
          }`}
        >
          <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
          <span className="hidden md:inline">Flotante</span>
        </button>

        <button
          type="button"
          onClick={onToggleMic}
          title={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
          aria-label={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            micEnabled
              ? 'bg-white/[0.1] text-[#F1F5F9] hover:bg-white/[0.15]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
          }`}
        >
          {micEnabled ? (
            <Mic className="w-4 h-4" aria-hidden="true" />
          ) : (
            <MicOff className="w-4 h-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Mic</span>
        </button>

        <button
          type="button"
          onClick={onToggleSystemAudio}
          title={
            hasSystemAudioTrack
              ? systemAudioEnabled
                ? 'Silenciar audio del equipo'
                : 'Activar audio del equipo'
              : 'Activa "Compartir audio" al elegir la pantalla'
          }
          aria-label="Alternar audio del equipo"
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            systemAudioEnabled && hasSystemAudioTrack
              ? 'bg-white/[0.1] text-[#F1F5F9] hover:bg-white/[0.15]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
          }`}
        >
          {systemAudioEnabled && hasSystemAudioTrack ? (
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          ) : (
            <VolumeX className="w-4 h-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Sistema</span>
        </button>
      </div>

      {/* Center: Primary Transport Controls */}
      <div className="flex items-center gap-2.5">
        {!isBusy ? (
          <button
            type="button"
            onClick={onStartRecording}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E5484D] hover:bg-[#D93D42] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            Grabar
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={recordingState === 'countdown' || recordingState === 'stopping'}
              onClick={onTogglePause}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-40 text-[#F1F5F9] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Reanudar
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Pausar
                </>
              )}
            </button>

            <button
              type="button"
              disabled={recordingState === 'stopping'}
              onClick={onStopRecording}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E5484D] hover:bg-[#D93D42] disabled:opacity-40 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              {recordingState === 'stopping' ? 'Guardando...' : 'Detener'}
            </button>
          </>
        )}
      </div>

      {/* Right: Precision Timer */}
      <div className="min-w-[110px] flex items-center justify-end gap-2 font-mono tabular-nums text-sm text-[#F1F5F9]">
        {(isRecording || isPaused) && (
          <span
            className={`w-2 h-2 rounded-full ${isRecording ? 'bg-[#E5484D]' : 'bg-[#E5A00D]'}`}
            aria-hidden="true"
          />
        )}
        <span>{formatDuration(elapsedMs)}</span>
      </div>
    </div>
  );
}
