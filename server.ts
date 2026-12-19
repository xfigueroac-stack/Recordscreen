import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_UPLOAD_BYTES = 400 * 1024 * 1024; // 400 MB

type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';
type ExportQuality = 'high' | 'medium' | 'compact';
type InputExt = 'webm' | 'mp4' | 'mov' | 'mkv';

const ALLOWED_FORMATS = new Set<ExportFormat>(['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif']);
const ALLOWED_QUALITIES = new Set<ExportQuality>(['high', 'medium', 'compact']);
const ALLOWED_INPUT_EXTS = new Set<InputExt>(['webm', 'mp4', 'mov', 'mkv']);

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  gif: 'image/gif',
};

let ffmpegAvailable: boolean | null = null;
let ffmpegVersion = '';

async function checkFfmpeg(): Promise<{ available: boolean; version: string }> {
  if (ffmpegAvailable !== null) {
    return { available: ffmpegAvailable, version: ffmpegVersion };
  }
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    ffmpegAvailable = true;
    ffmpegVersion = (stdout.split('\n')[0] || 'ffmpeg').trim();
  } catch {
    ffmpegAvailable = false;
    ffmpegVersion = '';
  }
  return { available: ffmpegAvailable, version: ffmpegVersion };
}

function safeRemove(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

function buildFfmpegArgs(
  inputPath: string,
  outputPath: string,
  format: ExportFormat,
  quality: ExportQuality,
  gifFps: number,
  gifWidth: number
): string[] {
  const crfH264 = quality === 'high' ? '19' : quality === 'medium' ? '24' : '29';
  const presetH264 = quality === 'compact' ? 'faster' : 'veryfast';
  const audioBitrate = quality === 'high' ? '192k' : quality === 'medium' ? '128k' : '96k';

  switch (format) {
    case 'mp4':
      return [
        '-y',
        '-i', inputPath,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264',
        '-preset', presetH264,
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-ar', '48000',
        outputPath,
      ];

    case 'mov':
      return [
        '-y',
        '-i', inputPath,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264',
        '-preset', presetH264,
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-ar', '48000',
        '-f', 'mov',
        outputPath,
      ];

    case 'mkv':
      return [
        '-y',
        '-i', inputPath,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264',
        '-preset', presetH264,
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-ar', '48000',
        '-f', 'matroska',
        outputPath,
      ];

    case 'webm': {
      const vp9Crf = quality === 'high' ? '28' : quality === 'medium' ? '34' : '40';
      return [
        '-y',
        '-i', inputPath,
        '-c:v', 'libvpx-vp9',
        '-crf', vp9Crf,
        '-b:v', '0',
        '-deadline', 'realtime',
        '-cpu-used', '4',
        '-row-mt', '1',
        '-c:a', 'libopus',
        '-b:a', audioBitrate,
        '-f', 'webm',
        outputPath,
      ];
    }

    case 'avi': {
      const qscale = quality === 'high' ? '3' : quality === 'medium' ? '6' : '10';
      return [
        '-y',
        '-i', inputPath,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'mpeg4',
        '-qscale:v', qscale,
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-ar', '48000',
        '-f', 'avi',
        outputPath,
      ];
    }

    case 'gif': {
      const safeFps = Math.min(20, Math.max(6, Math.round(gifFps)));
      const safeWidth = Math.min(1280, Math.max(320, Math.round(gifWidth)));
      const colors = quality === 'high' ? 256 : quality === 'medium' ? 128 : 64;
      const filter = `fps=${safeFps},scale=${safeWidth}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${colors}[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
      return [
        '-y',
        '-i', inputPath,
        '-vf', filter,
        '-loop', '0',
        '-f', 'gif',
        outputPath,
      ];
    }
  }
}

async function createServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self)'
    );
    next();
  });

  app.get('/api/capabilities', async (_req, res) => {
    const info = await checkFfmpeg();
    res.json({
      serverTranscode: info.available,
      formats: info.available ? ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif'] : ['webm'],
      maxUploadBytes: MAX_UPLOAD_BYTES,
    });
  });

  app.post('/api/convert', async (req, res) => {
    const info = await checkFfmpeg();
    if (!info.available) {
      res.status(503).json({ error: 'El conversor de video no está disponible en el servidor.' });
      return;
    }

    const rawFormat = String(req.query.format || 'mp4').toLowerCase() as ExportFormat;
    const rawQuality = String(req.query.quality || 'high').toLowerCase() as ExportQuality;
    const rawInputExt = String(req.query.inputExt || 'webm').toLowerCase() as InputExt;
    const gifFps = Number(req.query.gifFps || 12);
    const gifWidth = Number(req.query.gifWidth || 720);

    if (!ALLOWED_FORMATS.has(rawFormat)) {
      res.status(400).json({ error: 'Formato de exportación no válido.' });
      return;
    }
    if (!ALLOWED_QUALITIES.has(rawQuality)) {
      res.status(400).json({ error: 'Calidad de exportación no válida.' });
      return;
    }
    const inputExt: InputExt = ALLOWED_INPUT_EXTS.has(rawInputExt) ? rawInputExt : 'webm';

    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'El archivo excede el límite máximo de 400 MB.' });
      return;
    }

    const jobId = crypto.randomUUID();
    const tmpDir = os.tmpdir();
    const inputPath = path.join(tmpDir, `captura-in-${jobId}.${inputExt}`);
    const outputPath = path.join(tmpDir, `captura-out-${jobId}.${rawFormat}`);

    let aborted = false;
    let totalBytes = 0;

    const writeStream = fs.createWriteStream(inputPath);

    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_UPLOAD_BYTES) {
          aborted = true;
          writeStream.destroy();
          req.destroy();
          reject(new Error('LIMIT_EXCEEDED'));
        }
      });

      req.on('aborted', () => {
        aborted = true;
        writeStream.destroy();
        reject(new Error('ABORTED'));
      });

      writeStream.on('error', (err) => reject(err));
      writeStream.on('finish', () => resolve());

      req.pipe(writeStream);
    }).catch((err: Error) => {
      safeRemove(inputPath);
      if (!res.headersSent) {
        if (err.message === 'LIMIT_EXCEEDED') {
          res.status(413).json({ error: 'El archivo excede el límite máximo de 400 MB.' });
        } else {
          res.status(400).json({ error: 'No se pudo recibir el video completo.' });
        }
      }
      aborted = true;
    });

    if (aborted || totalBytes === 0) {
      safeRemove(inputPath);
      if (!res.headersSent) {
        res.status(400).json({ error: 'El archivo de video está vacío.' });
      }
      return;
    }

    const args = buildFfmpegArgs(inputPath, outputPath, rawFormat, rawQuality, gifFps, gifWidth);
    const ffmpegProc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });

    let stderrLog = '';
    ffmpegProc.stderr.on('data', (chunk: Buffer) => {
      if (stderrLog.length < 4000) {
        stderrLog += chunk.toString('utf8');
      }
    });

    const killTimer = setTimeout(() => {
      ffmpegProc.kill('SIGKILL');
    }, 5 * 60 * 1000); // 5 min safety timeout

    req.on('close', () => {
      if (ffmpegProc.exitCode === null && !res.writableEnded) {
        ffmpegProc.kill('SIGTERM');
      }
    });

    const exitCode = await new Promise<number | null>((resolve) => {
      ffmpegProc.on('error', () => resolve(-1));
      ffmpegProc.on('close', (code) => resolve(code));
    });

    clearTimeout(killTimer);

    if (exitCode !== 0 || !fs.existsSync(outputPath)) {
      console.error('FFmpeg conversion failed:', stderrLog);
      safeRemove(inputPath);
      safeRemove(outputPath);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Ocurrió un error al convertir el video al formato solicitado.' });
      }
      return;
    }

    const stat = fs.statSync(outputPath);
    res.setHeader('Content-Type', MIME_BY_FORMAT[rawFormat]);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="captura.${rawFormat}"`);
    res.setHeader('Cache-Control', 'no-store');

    const readStream = fs.createReadStream(outputPath);
    readStream.on('close', () => {
      safeRemove(inputPath);
      safeRemove(outputPath);
    });
    readStream.on('error', () => {
      safeRemove(inputPath);
      safeRemove(outputPath);
      if (!res.headersSent) {
        res.status(500).end();
      }
    });
    readStream.pipe(res);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Captura listo en http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
