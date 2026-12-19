import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { ExportFormat, ExportQuality } from '../types/studio';

export interface TranscodeProgress {
  phase: 'loading' | 'converting' | 'done';
  percent: number; // 0..100
  message: string;
}

const CORE_BASES = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
];

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  gif: 'image/gif',
};

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadingPromise: Promise<FFmpeg> | null = null;

export function isBrowserTranscoderLoaded(): boolean {
  return Boolean(ffmpegInstance && ffmpegInstance.loaded);
}

async function getFFmpeg(onProgress?: (p: TranscodeProgress) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }

  if (ffmpegLoadingPromise) {
    return ffmpegLoadingPromise;
  }

  ffmpegLoadingPromise = (async () => {
    const ffmpeg = new FFmpeg();
    let lastError: unknown = null;

    for (const baseURL of CORE_BASES) {
      try {
        onProgress?.({
          phase: 'loading',
          percent: 10,
          message: 'Cargando motor de conversión en el navegador...',
        });

        const [coreURL, wasmURL] = await Promise.all([
          toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        ]);

        onProgress?.({
          phase: 'loading',
          percent: 25,
          message: 'Inicializando códecs de video...',
        });

        await ffmpeg.load({ coreURL, wasmURL });
        ffmpegInstance = ffmpeg;
        return ffmpeg;
      } catch (err) {
        lastError = err;
      }
    }

    ffmpegLoadingPromise = null;
    throw new Error(
      lastError instanceof Error
        ? `No se pudo cargar el conversor en el navegador: ${lastError.message}`
        : 'No se pudo cargar el conversor en el navegador. Verifica tu conexión a internet.'
    );
  })();

  return ffmpegLoadingPromise;
}

function buildBrowserFfmpegArgs(
  inputName: string,
  outputName: string,
  format: ExportFormat,
  quality: ExportQuality,
  hasAudio: boolean,
  gifFps: number,
  gifWidth: number,
  useSafeFallback = false
): string[] {
  const crfH264 = quality === 'high' ? '22' : quality === 'medium' ? '26' : '31';
  const audioBitrate = quality === 'high' ? '160k' : quality === 'medium' ? '128k' : '96k';
  const scaleEven = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  const audioArgs = (codec: 'aac' | 'libmp3lame' | 'libopus') =>
    hasAudio ? ['-c:a', codec, '-b:a', audioBitrate, '-ar', '48000'] : ['-an'];

  switch (format) {
    case 'mp4':
      if (useSafeFallback) {
        return [
          '-y',
          '-i', inputName,
          '-vf', scaleEven,
          '-c:v', 'mpeg4',
          '-q:v', quality === 'high' ? '3' : quality === 'medium' ? '6' : '9',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          ...(hasAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : ['-an']),
          '-f', 'mp4',
          outputName,
        ];
      }
      return [
        '-y',
        '-i', inputName,
        '-vf', scaleEven,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        ...audioArgs('aac'),
        '-f', 'mp4',
        outputName,
      ];

    case 'mov':
      if (useSafeFallback) {
        return [
          '-y',
          '-i', inputName,
          '-vf', scaleEven,
          '-c:v', 'mpeg4',
          '-q:v', quality === 'high' ? '3' : quality === 'medium' ? '6' : '9',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          ...(hasAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : ['-an']),
          '-f', 'mov',
          outputName,
        ];
      }
      return [
        '-y',
        '-i', inputName,
        '-vf', scaleEven,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        ...audioArgs('aac'),
        '-f', 'mov',
        outputName,
      ];

    case 'avi': {
      const qscale = quality === 'high' ? '3' : quality === 'medium' ? '6' : '10';
      return [
        '-y',
        '-i', inputName,
        '-vf', scaleEven,
        '-c:v', 'mpeg4',
        '-qscale:v', qscale,
        '-vtag', 'XVID',
        ...(hasAudio
          ? useSafeFallback
            ? ['-c:a', 'aac', '-b:a', audioBitrate]
            : ['-c:a', 'libmp3lame', '-b:a', audioBitrate]
          : ['-an']),
        '-f', 'avi',
        outputName,
      ];
    }

    case 'mkv':
      if (useSafeFallback) {
        return [
          '-y',
          '-i', inputName,
          '-vf', scaleEven,
          '-c:v', 'mpeg4',
          '-q:v', quality === 'high' ? '3' : quality === 'medium' ? '6' : '9',
          '-pix_fmt', 'yuv420p',
          ...(hasAudio ? ['-c:a', 'aac', '-b:a', audioBitrate] : ['-an']),
          '-f', 'matroska',
          outputName,
        ];
      }
      return [
        '-y',
        '-i', inputName,
        '-vf', scaleEven,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        ...audioArgs('aac'),
        '-f', 'matroska',
        outputName,
      ];

    case 'webm': {
      const vp8Crf = quality === 'high' ? '10' : quality === 'medium' ? '18' : '26';
      return [
        '-y',
        '-i', inputName,
        '-c:v', 'libvpx',
        '-crf', vp8Crf,
        '-b:v', quality === 'high' ? '3M' : quality === 'medium' ? '1.8M' : '1M',
        '-deadline', 'realtime',
        '-cpu-used', '8',
        ...audioArgs('libopus'),
        '-f', 'webm',
        outputName,
      ];
    }

    case 'gif': {
      const safeFps = Math.min(20, Math.max(6, Math.round(gifFps)));
      const safeWidth = Math.min(1080, Math.max(320, Math.round(gifWidth)));
      const colors = quality === 'high' ? 256 : quality === 'medium' ? 128 : 64;
      const filter = `fps=${safeFps},scale=${safeWidth}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${colors}[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
      return ['-y', '-i', inputName, '-vf', filter, '-loop', '0', '-f', 'gif', outputName];
    }
  }
}

export async function transcodeInBrowser(options: {
  blob: Blob;
  inputExt: 'webm' | 'mp4';
  format: ExportFormat;
  quality: ExportQuality;
  hasAudio: boolean;
  gifFps: number;
  gifWidth: number;
  onProgress?: (p: TranscodeProgress) => void;
}): Promise<Blob> {
  const { blob, inputExt, format, quality, hasAudio, gifFps, gifWidth, onProgress } = options;

  const ffmpeg = await getFFmpeg(onProgress);
  const jobId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const inputName = `in-${jobId}.${inputExt}`;
  const outputName = `out-${jobId}.${format}`;

  const progressHandler = ({ progress }: { progress: number }) => {
    if (!Number.isFinite(progress)) return;
    const clamped = Math.max(1, Math.min(99, Math.round(progress * 100)));
    onProgress?.({
      phase: 'converting',
      percent: clamped,
      message: `Convirtiendo a ${format.toUpperCase()}... ${clamped}%`,
    });
  };

  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.({
      phase: 'converting',
      percent: 1,
      message: `Preparando video para ${format.toUpperCase()}...`,
    });

    const inputData = await fetchFile(blob);
    await ffmpeg.writeFile(inputName, inputData);

    const primaryArgs = buildBrowserFfmpegArgs(
      inputName,
      outputName,
      format,
      quality,
      hasAudio,
      gifFps,
      gifWidth,
      false
    );

    let code = await ffmpeg.exec(primaryArgs);

    // Retry with safe fallback codec (e.g. mpeg4 / aac) if primary codec failed
    if (code !== 0) {
      const fallbackArgs = buildBrowserFfmpegArgs(
        inputName,
        outputName,
        format,
        quality,
        hasAudio,
        gifFps,
        gifWidth,
        true
      );
      code = await ffmpeg.exec(fallbackArgs);
    }

    // Last-resort retry without audio if an incompatible audio track caused the failure
    if (code !== 0 && hasAudio && format !== 'gif') {
      const noAudioArgs = buildBrowserFfmpegArgs(
        inputName,
        outputName,
        format,
        quality,
        false,
        gifFps,
        gifWidth,
        true
      );
      code = await ffmpeg.exec(noAudioArgs);
    }

    if (code !== 0) {
      throw new Error(`No se pudo convertir el video a ${format.toUpperCase()}.`);
    }

    const outData = await ffmpeg.readFile(outputName);
    if (typeof outData === 'string') {
      throw new Error('Formato de salida inesperado del conversor.');
    }

    // Copy into a fresh ArrayBuffer so BlobPart typing is always strict and valid
    const copied = new Uint8Array(outData.byteLength);
    copied.set(outData);

    onProgress?.({
      phase: 'done',
      percent: 100,
      message: 'Conversión completada.',
    });

    return new Blob([copied.buffer], { type: MIME_BY_FORMAT[format] });
  } finally {
    ffmpeg.off('progress', progressHandler);
    try { await ffmpeg.deleteFile(inputName); } catch { /* noop */ }
    try { await ffmpeg.deleteFile(outputName); } catch { /* noop */ }
  }
}
