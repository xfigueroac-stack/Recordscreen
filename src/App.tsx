import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Info, X } from 'lucide-react';
import type {
  ActiveTab,
  AudioConfig,
  CameraConfig,
  CropRegion,
  InspectorTab,
  ServerCapabilities,
  SourceConfig,
  StudioRecording,
} from './types/studio';
import { loadStudioPreferences, saveStudioPreferences } from './utils/storage';
import { useMediaDevices } from './hooks/useMediaDevices';
import { useAudioMixer } from './hooks/useAudioMixer';
import { useScreenRecorder } from './hooks/useScreenRecorder';
import { useFloatingCamera } from './hooks/useFloatingCamera';
import { TopBar } from './components/TopBar';
import { StagePreview } from './components/StagePreview';
import { TransportBar } from './components/TransportBar';
import { SourcePanel } from './components/SourcePanel';
import { CameraPanel } from './components/CameraPanel';
import { AudioPanel } from './components/AudioPanel';
import { RecordingsView } from './components/RecordingsView';

const DEFAULT_CAPABILITIES: ServerCapabilities = {
  serverTranscode: true,
  formats: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif'],
  maxUploadBytes: 400 * 1024 * 1024,
};

export default function App() {
  const [initialPrefs] = useState(() => loadStudioPreferences());

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('camera');

  const [sourceConfig, setSourceConfig] = useState<SourceConfig>(initialPrefs.source);
  const [cameraConfig, setCameraConfig] = useState<CameraConfig>(initialPrefs.camera);
  const [audioConfig, setAudioConfig] = useState<AudioConfig>(initialPrefs.audio);

  const [recordings, setRecordings] = useState<StudioRecording[]>([]);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<ServerCapabilities>(DEFAULT_CAPABILITIES);

  // Refs bridging audio mixer callbacks into the recorder without circular hook order
  const getMixedTrackRef = useRef<() => MediaStreamTrack | null>(() => null);
  const resumeAudioRef = useRef<() => Promise<void>>(async () => {});

  const { cameras, microphones, refreshDevices } = useMediaDevices();

  // Save user preferences whenever configs change
  useEffect(() => {
    saveStudioPreferences(cameraConfig, audioConfig, sourceConfig);
  }, [cameraConfig, audioConfig, sourceConfig]);

  // Fetch server transcode capabilities on boot (all formats work in-browser on static hosts like GitHub Pages)
  useEffect(() => {
    let active = true;
    fetch('./api/capabilities')
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return (await res.json()) as ServerCapabilities;
      })
      .then((data: ServerCapabilities | null) => {
        if (!active) return;
        if (data && Array.isArray(data.formats)) {
          setCapabilities(data);
        } else {
          setCapabilities({
            serverTranscode: false,
            formats: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif'],
            maxUploadBytes: 0,
          });
        }
      })
      .catch(() => {
        if (active) {
          setCapabilities({
            serverTranscode: false,
            formats: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif'],
            maxUploadBytes: 0,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRecordingComplete = useCallback((recording: StudioRecording) => {
    setRecordings((prev) => [recording, ...prev]);
    setSelectedRecordingId(recording.id);
    setActiveTab('recordings');
  }, []);

  const getMixedAudioTrack = useCallback(() => getMixedTrackRef.current(), []);
  const resumeAudioContext = useCallback(() => resumeAudioRef.current(), []);

  const recorder = useScreenRecorder({
    sourceConfig,
    cameraConfig,
    audioConfig,
    getMixedAudioTrack,
    resumeAudioContext,
    onRecordingComplete: handleRecordingComplete,
    onDevicesRefresh: refreshDevices,
  });

  const mixer = useAudioMixer(recorder.micStream, recorder.screenStream, audioConfig);

  getMixedTrackRef.current = mixer.getMixedAudioTrack;
  resumeAudioRef.current = mixer.resumeContext;

  const floatingCamera = useFloatingCamera({
    cameraStream: recorder.cameraStream,
    cameraConfig,
    recordingState: recorder.recordingState,
    elapsedMs: recorder.elapsedMs,
    onTogglePause: recorder.togglePause,
    onStopRecording: recorder.stopRecording,
  });

  const autoOpenedFloatingRef = useRef(false);
  const wasRecordingActiveRef = useRef(false);

  // Close auto-opened floating window cleanly ONLY after an active recording finishes
  useEffect(() => {
    if (recorder.recordingState !== 'idle') {
      wasRecordingActiveRef.current = true;
      return;
    }
    if (wasRecordingActiveRef.current) {
      wasRecordingActiveRef.current = false;
      if (autoOpenedFloatingRef.current) {
        autoOpenedFloatingRef.current = false;
        void floatingCamera.closeFloatingCamera();
      }
    }
  }, [floatingCamera.closeFloatingCamera, recorder.recordingState]);

  // Warn before accidentally closing the tab mid-recording
  useEffect(() => {
    if (recorder.recordingState !== 'recording' && recorder.recordingState !== 'paused') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [recorder.recordingState]);

  const handleStartRecording = useCallback(async () => {
    // Open floating PiP synchronously inside the click gesture when screen is already shared
    if (
      cameraConfig.enabled &&
      cameraConfig.floatingOnRecord &&
      recorder.cameraStream &&
      !floatingCamera.isFloatingOpen &&
      recorder.screenStream
    ) {
      const opened = await floatingCamera.openFloatingCamera();
      if (opened) autoOpenedFloatingRef.current = true;
    }

    await recorder.startRecording();

    // If screen wasn't shared yet, attempt opening floating camera after screen selection
    if (
      cameraConfig.enabled &&
      cameraConfig.floatingOnRecord &&
      recorder.cameraStream &&
      !floatingCamera.isFloatingOpen &&
      !autoOpenedFloatingRef.current
    ) {
      const opened = await floatingCamera.openFloatingCamera();
      if (opened) autoOpenedFloatingRef.current = true;
    }
  }, [cameraConfig.enabled, cameraConfig.floatingOnRecord, floatingCamera, recorder]);

  const updateSource = useCallback((patch: Partial<SourceConfig>) => {
    setSourceConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateCamera = useCallback((patch: Partial<CameraConfig>) => {
    setCameraConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateAudio = useCallback((patch: Partial<AudioConfig>) => {
    setAudioConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRegionChange = useCallback((region: CropRegion) => {
    setSourceConfig((prev) => ({ ...prev, region }));
  }, []);

  const handleShareScreen = useCallback(
    async (mode?: SourceConfig['mode']) => {
      if (mode) {
        setSourceConfig((prev) => ({ ...prev, mode }));
      }
      await recorder.requestScreenShare(mode);
    },
    [recorder]
  );

  const handleRenameRecording = useCallback((id: string, name: string) => {
    setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, name } : r)));
  }, []);

  const handleDeleteRecording = useCallback((id: string) => {
    setRecordings((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      const next = prev.filter((r) => r.id !== id);
      setSelectedRecordingId((currentId) => (currentId === id ? next[0]?.id || null : currentId));
      return next;
    });
  }, []);

  // Revoke object URLs on unmount
  const recordingsRef = useRef(recordings);
  recordingsRef.current = recordings;
  useEffect(() => {
    return () => {
      recordingsRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    };
  }, []);

  // Keyboard shortcuts: Ctrl/Cmd+Shift+R (Start/Stop), Ctrl/Cmd+Shift+P (Pause/Resume)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'r') {
        e.preventDefault();
        if (recorder.recordingState === 'idle') {
          void recorder.startRecording();
        } else {
          recorder.stopRecording();
        }
      } else if (key === 'p') {
        if (recorder.recordingState === 'recording' || recorder.recordingState === 'paused') {
          e.preventDefault();
          recorder.togglePause();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [recorder]);

  const isRecordingLocked =
    recorder.recordingState === 'recording' ||
    recorder.recordingState === 'paused' ||
    recorder.recordingState === 'countdown' ||
    recorder.recordingState === 'stopping';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0E1014] text-[#F1F5F9]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        recordingsCount={recordings.length}
        hasScreenStream={Boolean(recorder.screenStream)}
        recordingState={recorder.recordingState}
        elapsedMs={recorder.elapsedMs}
        onShareScreen={() => void handleShareScreen()}
      />

      {/* Contextual notice banner */}
      {recorder.notice && (
        <div
          role="status"
          className={`shrink-0 px-5 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-3 ${
            recorder.notice.type === 'error'
              ? 'bg-[#E5484D]/12 border-[#E5484D]/30 text-[#FCA5A5]'
              : recorder.notice.type === 'warning'
                ? 'bg-[#E5A00D]/12 border-[#E5A00D]/30 text-[#FDE68A]'
                : 'bg-[#171B24] border-white/[0.08] text-[#CBD5E1]'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0 flex-1">
            {recorder.notice.type === 'info' ? (
              <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{recorder.notice.message}</span>
          </span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {recorder.notice.needsAudioReshare && (
              <>
                <button
                  type="button"
                  onClick={() => void handleShareScreen('screen')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F1F5F9] text-[#0E1014] hover:bg-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Reelegir pantalla
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareScreen('tab')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/15 text-[#F1F5F9] hover:bg-white/25 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Compartir pestaña
                </button>
              </>
            )}
            {recorder.notice.needsNewTab && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F1F5F9] text-[#0E1014] hover:bg-white text-[11px] font-semibold transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                Abrir en pestaña nueva
              </a>
            )}
            <button
              type="button"
              onClick={() => recorder.setNotice(null)}
              aria-label="Cerrar aviso"
              className="p-0.5 rounded hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {activeTab === 'studio' ? (
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Dominant Capture Stage + Transport */}
          <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
            <StagePreview
              screenStream={recorder.screenStream}
              cameraStream={recorder.cameraStream}
              screenSize={recorder.screenSize}
              sourceConfig={sourceConfig}
              cameraConfig={cameraConfig}
              recordingState={recorder.recordingState}
              countdownLeft={recorder.countdownLeft}
              onCameraChange={updateCamera}
              onRegionChange={handleRegionChange}
              onShareScreen={(mode) => void handleShareScreen(mode)}
              onCancelCountdown={recorder.stopRecording}
            />

            <TransportBar
              recordingState={recorder.recordingState}
              elapsedMs={recorder.elapsedMs}
              hasScreenStream={Boolean(recorder.screenStream)}
              cameraEnabled={cameraConfig.enabled}
              isFloatingOpen={floatingCamera.isFloatingOpen}
              micEnabled={audioConfig.micEnabled}
              systemAudioEnabled={audioConfig.systemEnabled}
              hasSystemAudioTrack={mixer.hasSystemAudioTrack}
              onStartRecording={() => void handleStartRecording()}
              onTogglePause={recorder.togglePause}
              onStopRecording={recorder.stopRecording}
              onShareScreen={() => void handleShareScreen()}
              onToggleCamera={() => updateCamera({ enabled: !cameraConfig.enabled })}
              onToggleFloatingCamera={() => void floatingCamera.toggleFloatingCamera()}
              onToggleMic={() => updateAudio({ micEnabled: !audioConfig.micEnabled })}
              onToggleSystemAudio={() => updateAudio({ systemEnabled: !audioConfig.systemEnabled })}
            />
          </div>

          {/* Right Inspector Panel */}
          <aside className="lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#13161D] flex flex-col max-h-[42vh] lg:max-h-none">
            <div
              className="shrink-0 grid grid-cols-3 border-b border-white/[0.08] px-2 pt-2 gap-1"
              role="tablist"
              aria-label="Configuración del estudio"
            >
              {(
                [
                  { id: 'source', label: 'Fuente' },
                  { id: 'camera', label: 'Cámara' },
                  { id: 'audio', label: 'Audio' },
                ] as Array<{ id: InspectorTab; label: string }>
              ).map((tab) => {
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setInspectorTab(tab.id)}
                    className={`relative pb-2.5 pt-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[#E5484D]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto studio-scroll p-5">
              {inspectorTab === 'source' && (
                <SourcePanel
                  config={sourceConfig}
                  hasScreenStream={Boolean(recorder.screenStream)}
                  screenSize={recorder.screenSize}
                  screenError={recorder.screenError}
                  isRecordingLocked={isRecordingLocked}
                  onChange={updateSource}
                  onShareScreen={(mode) => void handleShareScreen(mode)}
                />
              )}

              {inspectorTab === 'camera' && (
                <CameraPanel
                  config={cameraConfig}
                  cameras={cameras}
                  cameraStatus={recorder.cameraStatus}
                  cameraError={recorder.cameraError}
                  isFloatingOpen={floatingCamera.isFloatingOpen}
                  floatingError={floatingCamera.floatingError}
                  onChange={updateCamera}
                  onRetryCamera={() => void recorder.retryCamera()}
                  onToggleFloatingCamera={() => void floatingCamera.toggleFloatingCamera()}
                />
              )}

              {inspectorTab === 'audio' && (
                <AudioPanel
                  config={audioConfig}
                  microphones={microphones}
                  micLevel={mixer.micLevel}
                  systemLevel={mixer.systemLevel}
                  hasMicAudioTrack={mixer.hasMicAudioTrack}
                  hasSystemAudioTrack={mixer.hasSystemAudioTrack}
                  micStatus={recorder.micStatus}
                  micError={recorder.micError}
                  onChange={updateAudio}
                  onRetryMic={() => void recorder.retryMic()}
                  onShareWithAudio={(mode) => void handleShareScreen(mode)}
                />
              )}
            </div>
          </aside>
        </main>
      ) : (
        <RecordingsView
          recordings={recordings}
          selectedId={selectedRecordingId}
          capabilities={capabilities}
          onSelect={setSelectedRecordingId}
          onRename={handleRenameRecording}
          onDelete={handleDeleteRecording}
          onGoToStudio={() => setActiveTab('studio')}
        />
      )}
    </div>
  );
}
