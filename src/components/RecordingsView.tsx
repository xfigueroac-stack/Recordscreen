import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Film,
  Loader2,
  Trash2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowLeft,
} from 'lucide-react';
import {
  EXPORT_FORMAT_META,
  type ExportFormat,
  type ExportQuality,
  type ServerCapabilities,
  type StudioRecording,
} from '../types/studio';
import {
  formatBytes,
  formatDuration,
  formatRelativeTime,
  sanitizeFilename,
  triggerBlobDownload,
} from '../utils/formatters';
import {
  isBrowserTranscoderLoaded,
  transcodeInBrowser,
  type TranscodeProgress,
} from '../utils/browserTranscode';

interface RecordingsViewProps {
  recordings: StudioRecording[];
  selectedId: string | null;
  capabilities: ServerCapabilities;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onGoToStudio: () => void;
}

const FORMAT_ORDER: ExportFormat[] = ['webm', 'mp4', 'mov', 'mkv', 'avi', 'gif'];

function formatShortTime(totalSec: number): string {
  const s = Math.max(1, Math.round(totalSec));
  if (s < 60) return `${s} seg`;
  const min = Math.floor(s / 60);
  const rem = s % 60;
  if (rem === 0) return `${min} min`;
  return `${min} min ${rem} seg`;
}

function estimateConversionRange(
  recording: StudioRecording,
  format: ExportFormat,
  quality: ExportQuality,
  serverTranscode: boolean
): { label: string; includesEngineDownload: boolean } {
  const seconds = Math.max(1, recording.durationMs / 1000);
  const pixels = recording.width * recording.height;
  const pixelFactor =
    pixels > 1920 * 1080 ? 1.6 : pixels >= 1920 * 1080 ? 1.0 : pixels >= 1280 * 720 ? 0.55 : 0.35;

  const formatFactor =
    format === 'gif' ? 1.6 : format === 'webm' ? 1.4 : format === 'avi' ? 0.9 : 1.1;

  const qualityFactor = quality === 'high' ? 1.2 : quality === 'medium' ? 1.0 : 0.85;
  const engineFactor = serverTranscode ? 0.35 : 1.85;

  const base = seconds * pixelFactor * formatFactor * qualityFactor * engineFactor;
  let minSec = Math.max(3, Math.round(base * 0.7));
  let maxSec = Math.max(minSec + 5, Math.round(base * 1.45));

  const includesEngineDownload = !serverTranscode && !isBrowserTranscoderLoaded();
  if (includesEngineDownload) {
    minSec += 10;
    maxSec += 25;
  }

  return {
    label: `~${formatShortTime(minSec)} a ${formatShortTime(maxSec)}`,
    includesEngineDownload,
  };
}

export function RecordingsView({
  recordings,
  selectedId,
  capabilities,
  onSelect,
  onRename,
  onDelete,
  onGoToStudio,
}: RecordingsViewProps) {
  const activeRecording =
    recordings.find((r) => r.id === selectedId) || recordings[0] || null;

  const [exportFormat, setExportFormat] = useState<ExportFormat>(
    () => activeRecording?.nativeExt || 'webm'
  );
  const [exportQuality, setExportQuality] = useState<ExportQuality>('high');
  const [gifFps, setGifFps] = useState(12);
  const [gifWidth, setGifWidth] = useState(720);

  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState<TranscodeProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Always default to the exact recorded native format when switching recordings
  useEffect(() => {
    if (activeRecording) {
      setExportFormat(activeRecording.nativeExt);
      setExportQuality('high');
    }
  }, [activeRecording?.id, activeRecording?.nativeExt]);

  useEffect(() => {
    setExportError(null);
    setExportSuccess(null);
    setProgress(null);
  }, [activeRecording?.id, exportFormat]);

  const orderedFormats = useMemo(() => {
    if (!activeRecording) return FORMAT_ORDER;
    return [
      activeRecording.nativeExt,
      ...FORMAT_ORDER.filter((f) => f !== activeRecording.nativeExt),
    ];
  }, [activeRecording]);

  const isInstantDownload = Boolean(
    activeRecording && exportFormat === activeRecording.nativeExt && exportQuality === 'high'
  );

  const etaInfo = useMemo(() => {
    if (!activeRecording || isInstantDownload) return null;
    return estimateConversionRange(
      activeRecording,
      exportFormat,
      exportQuality,
      capabilities.serverTranscode
    );
  }, [activeRecording, capabilities.serverTranscode, exportFormat, exportQuality, isInstantDownload]);

  if (recordings.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="max-w-sm space-y-4">
          <div className="mx-auto w-12 h-12 rounded-md bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-[#94A3B8]">
            <Film className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Aún no hay grabaciones</h2>
            <p className="text-sm text-[#94A3B8]">
              Cuando detengas una captura en el estudio, aparecerá aquí lista para reproducir y exportar a MP4, WebM, MOV, MKV, AVI o GIF.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToStudio}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#F1F5F9] text-[#0E1014] text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Ir al estudio
          </button>
        </div>
      </div>
    );
  }

  const handleDownloadOriginal = () => {
    if (!activeRecording) return;
    const filename = `${sanitizeFilename(activeRecording.name)}.${activeRecording.nativeExt}`;
    triggerBlobDownload(activeRecording.blob, filename);
  };

  const handleExport = async () => {
    if (!activeRecording) return;
    setExportError(null);
    setExportSuccess(null);
    setProgress(null);

    // If requested format already matches native recording container at high quality,
    // download immediately with zero re-encoding wait.
    if (exportFormat === activeRecording.nativeExt && exportQuality === 'high') {
      handleDownloadOriginal();
      setExportSuccess(`Descargado como ${exportFormat.toUpperCase()} original.`);
      return;
    }

    setIsConverting(true);
    try {
      let convertedBlob: Blob | null = null;

      // 1. Prefer server FFmpeg when available (faster native encoding)
      if (capabilities.serverTranscode) {
        try {
          setProgress({
            phase: 'converting',
            percent: 15,
            message: `Convirtiendo a ${exportFormat.toUpperCase()} en el servidor...`,
          });

          const params = new URLSearchParams({
            format: exportFormat,
            quality: exportQuality,
            inputExt: activeRecording.nativeExt,
            gifFps: String(gifFps),
            gifWidth: String(gifWidth),
          });

          const response = await fetch(`./api/convert?${params.toString()}`, {
            method: 'POST',
            headers: {
              'Content-Type': activeRecording.mimeType || 'application/octet-stream',
            },
            body: activeRecording.blob,
          });

          if (response.ok) {
            const ct = response.headers.get('content-type') || '';
            if (!ct.includes('text/html')) {
              convertedBlob = await response.blob();
            }
          }
        } catch {
          // Fall through cleanly to client-side FFmpeg WASM
          convertedBlob = null;
        }
      }

      // 2. Client-side FFmpeg WebAssembly (works on GitHub Pages & static hosting without a server)
      if (!convertedBlob) {
        convertedBlob = await transcodeInBrowser({
          blob: activeRecording.blob,
          inputExt: activeRecording.nativeExt,
          format: exportFormat,
          quality: exportQuality,
          hasAudio: activeRecording.hasAudio,
          gifFps,
          gifWidth,
          onProgress: (p) => setProgress(p),
        });
      }

      const filename = `${sanitizeFilename(activeRecording.name)}.${exportFormat}`;
      triggerBlobDownload(convertedBlob, filename);
      setExportSuccess(
        `Exportado correctamente a ${exportFormat.toUpperCase()} (${formatBytes(convertedBlob.size)}).`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Error al exportar el archivo.');
    } finally {
      setIsConverting(false);
      setProgress(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
      {/* Left clip list */}
      <aside className="lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#111318] flex flex-col max-h-[220px] lg:max-h-none">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#E2E8F0]">Sesión actual</h2>
          <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
            {recordings.length} {recordings.length === 1 ? 'clip' : 'clips'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-white/[0.06]">
          {recordings.map((rec) => {
            const active = rec.id === activeRecording?.id;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelect(rec.id)}
                className={`w-full p-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <div className="w-20 aspect-video rounded bg-[#0E1014] overflow-hidden shrink-0 border border-white/[0.08]">
                  {rec.thumbnailUrl ? (
                    <img
                      src={rec.thumbnailUrl}
                      alt={rec.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#64748B]">
                      <Film className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-medium text-[#F1F5F9] truncate">{rec.name}</p>
                  <p className="text-[11px] font-mono tabular-nums text-[#94A3B8] truncate">
                    {formatDuration(rec.durationMs)} · {formatBytes(rec.sizeBytes)}
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {rec.width}×{rec.height} · {formatRelativeTime(rec.createdAt)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main preview + export */}
      {activeRecording && (
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-6">
          <div className="max-w-5xl mx-auto grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-8 items-start">
            {/* Player + metadata */}
            <div className="space-y-4">
              <div className="rounded-md overflow-hidden bg-black border border-white/[0.1] aspect-video">
                <video
                  key={activeRecording.id}
                  src={activeRecording.url}
                  controls
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex-1 min-w-[200px] space-y-1">
                  <input
                    type="text"
                    value={activeRecording.name}
                    onChange={(e) => onRename(activeRecording.id, e.target.value)}
                    aria-label="Nombre de la grabación"
                    className="w-full bg-transparent text-lg font-semibold text-[#F1F5F9] border-b border-transparent focus:border-[#E5484D] focus:outline-none pb-0.5"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[#94A3B8]">
                    <span>{activeRecording.width}×{activeRecording.height}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeRecording.fps} fps</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(activeRecording.durationMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(activeRecording.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeRecording.hasAudio ? 'Con audio' : 'Sin audio'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadOriginal}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#F1F5F9] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Original ({activeRecording.nativeExt.toUpperCase()})
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(activeRecording.id)}
                    aria-label="Eliminar grabación"
                    title="Eliminar grabación"
                    className="p-2 rounded-md text-[#94A3B8] hover:text-[#E5484D] hover:bg-[#E5484D]/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Export Panel */}
            <div className="space-y-5 lg:border-l lg:border-white/[0.08] lg:pl-7">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#F1F5F9]">Descargar o convertir</h3>
                <p className="text-xs text-[#94A3B8]">
                  Por defecto se descarga al instante en{' '}
                  <span className="text-[#F1F5F9] font-medium">
                    {activeRecording.nativeExt.toUpperCase()}
                  </span>{' '}
                  (el formato en que se grabó). Elegir otro formato requiere conversión.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs text-[#94A3B8]">Formato de salida</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {orderedFormats.map((fmt) => {
                    const meta = EXPORT_FORMAT_META[fmt];
                    const isNative = fmt === activeRecording.nativeExt;
                    const active = exportFormat === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        disabled={isConverting}
                        onClick={() => setExportFormat(fmt)}
                        className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer disabled:opacity-35 ${
                          active
                            ? 'bg-white/[0.1] border-[#E5484D]/80 text-[#F1F5F9]'
                            : 'bg-white/[0.02] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-semibold text-[#F1F5F9]">{meta.label}</span>
                          {isNative && (
                            <span className="text-[10px] text-[#86EFAC] whitespace-nowrap">
                              Instantáneo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate">
                          {isNative ? 'Formato grabado · sin espera' : meta.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8]">Calidad de salida</span>
                  {exportFormat === activeRecording.nativeExt && exportQuality === 'high' && (
                    <span className="text-[11px] text-[#64748B]">Sin recompresión</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-white/[0.04]">
                  {(
                    [
                      { id: 'compact', label: 'Compacta' },
                      { id: 'medium', label: 'Media' },
                      { id: 'high', label: 'Original' },
                    ] as Array<{ id: ExportQuality; label: string }>
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      disabled={isConverting}
                      onClick={() => setExportQuality(q.id)}
                      className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                        exportQuality === q.id
                          ? 'bg-[#1F2430] text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {exportFormat === 'gif' && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">Cuadros por segundo (GIF)</span>
                      <span className="font-mono tabular-nums text-[#E2E8F0]">{gifFps} fps</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={20}
                      value={gifFps}
                      onChange={(e) => setGifFps(Number(e.target.value))}
                      className="w-full studio-slider"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">Ancho máximo (GIF)</span>
                      <span className="font-mono tabular-nums text-[#E2E8F0]">{gifWidth} px</span>
                    </div>
                    <input
                      type="range"
                      min={320}
                      max={1080}
                      step={40}
                      value={gifWidth}
                      onChange={(e) => setGifWidth(Number(e.target.value))}
                      className="w-full studio-slider"
                    />
                  </div>
                </div>
              )}

              {/* Clear warning + estimated time whenever converting */}
              {!isInstantDownload && etaInfo && (
                <div className="rounded-md bg-[#E5A00D]/10 border border-[#E5A00D]/30 p-3 space-y-1.5 text-xs text-[#FDE68A]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Este formato requiere conversión</span>
                  </div>
                  <p className="text-[#FDE68A]/90 leading-relaxed flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Tiempo estimado:{' '}
                      <strong className="font-mono tabular-nums text-white">{etaInfo.label}</strong>
                      {etaInfo.includesEngineDownload
                        ? ' (incluye la descarga única del motor FFmpeg en el navegador).'
                        : '.'}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#FDE68A]/75 leading-relaxed">
                    Si lo prefieres al instante, selecciona{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setExportFormat(activeRecording.nativeExt);
                        setExportQuality('high');
                      }}
                      className="underline text-white cursor-pointer"
                    >
                      {activeRecording.nativeExt.toUpperCase()} original
                    </button>
                    .
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={isConverting}
                onClick={handleExport}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#E5484D] hover:bg-[#D93D42] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isConverting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    {progress?.phase === 'loading'
                      ? 'Cargando conversor...'
                      : `Convirtiendo a ${exportFormat.toUpperCase()}...`}
                  </>
                ) : isInstantDownload ? (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Descargar {activeRecording.nativeExt.toUpperCase()} (instantáneo)
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Convertir y descargar {exportFormat.toUpperCase()}
                  </>
                )}
              </button>

              {isConverting && progress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span className="truncate">{progress.message}</span>
                    <span className="font-mono tabular-nums shrink-0 ml-2">{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#E5484D] transition-[width] duration-150 rounded-full"
                      style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                    />
                  </div>
                </div>
              )}

              {exportError && (
                <div className="flex items-start gap-2 text-xs text-[#FCA5A5] bg-[#E5484D]/10 border border-[#E5484D]/25 rounded-md p-3">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportSuccess && (
                <div className="flex items-start gap-2 text-xs text-[#86EFAC] bg-[#16A34A]/10 border border-[#16A34A]/25 rounded-md p-3">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{exportSuccess}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
