import { MonitorUp } from 'lucide-react';
import type { ActiveTab, RecordingState } from '../types/studio';
import { formatDuration } from '../utils/formatters';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  recordingsCount: number;
  hasScreenStream: boolean;
  recordingState: RecordingState;
  elapsedMs: number;
  onShareScreen: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  recordingsCount,
  hasScreenStream,
  recordingState,
  elapsedMs,
  onShareScreen,
}: TopBarProps) {
  const isActiveRec = recordingState === 'recording' || recordingState === 'paused';

  return (
    <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#111318] px-5 lg:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line brand wordmark */}
      <span
        className="text-[19px] font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        Captura
      </span>

      {/* Zone 2: Clean single-line text navigation */}
      <nav className="flex items-center gap-6" aria-label="Navegación principal">
        <button
          type="button"
          onClick={() => onTabChange('studio')}
          className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D] rounded-sm ${
            activeTab === 'studio' ? 'text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
          }`}
        >
          Estudio
          {activeTab === 'studio' && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E5484D]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onTabChange('recordings')}
          className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D] rounded-sm ${
            activeTab === 'recordings' ? 'text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
          }`}
        >
          Grabaciones
          {recordingsCount > 0 && (
            <span className="ml-1.5 text-xs font-mono tabular-nums text-[#94A3B8]">
              {recordingsCount}
            </span>
          )}
          {activeTab === 'recordings' && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#E5484D]" />
          )}
        </button>
      </nav>

      {/* Zone 3: Single primary action or active live timer */}
      <div className="flex items-center shrink-0">
        {isActiveRec ? (
          <div className="flex items-center gap-2.5 text-sm font-mono tabular-nums text-[#F1F5F9] whitespace-nowrap shrink-0">
            <span
              className={`h-2 w-2 rounded-full ${
                recordingState === 'recording' ? 'bg-[#E5484D]' : 'bg-[#E5A00D]'
              }`}
              aria-hidden="true"
            />
            <span>{recordingState === 'recording' ? 'Grabando' : 'En pausa'}</span>
            <span className="text-[#94A3B8]">·</span>
            <span>{formatDuration(elapsedMs)}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onShareScreen}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#F1F5F9] text-[#0E1014] hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D]"
          >
            <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
            {hasScreenStream ? 'Cambiar fuente' : 'Compartir pantalla'}
          </button>
        )}
      </div>
    </header>
  );
}
