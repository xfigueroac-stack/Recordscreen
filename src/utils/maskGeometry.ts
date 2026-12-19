import type { CameraAspectRatio, CameraConfig, CameraMaskShape, NormalizedPoint } from '../types/studio';

export function getAspectNumeric(shape: CameraMaskShape, aspectRatio: CameraAspectRatio): number {
  if (shape === 'circle') return 1;
  switch (aspectRatio) {
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '16:9':
      return 16 / 9;
    case '3:4':
      return 3 / 4;
  }
}

export function generateRegularPolygonPoints(
  sides: number,
  rotationDeg = 0,
  radius = 0.47
): NormalizedPoint[] {
  const safeSides = Math.max(3, Math.min(12, Math.round(sides)));
  const radOffset = ((rotationDeg - 90) * Math.PI) / 180;
  const pts: NormalizedPoint[] = [];
  for (let i = 0; i < safeSides; i++) {
    const angle = radOffset + (i * Math.PI * 2) / safeSides;
    pts.push({
      x: 0.5 + radius * Math.cos(angle),
      y: 0.5 + radius * Math.sin(angle),
    });
  }
  return pts;
}

export function generateStarPoints(
  points = 5,
  rotationDeg = 0,
  outerRadius = 0.48,
  innerRadius = 0.22
): NormalizedPoint[] {
  const total = Math.max(3, Math.min(10, Math.round(points))) * 2;
  const radOffset = ((rotationDeg - 90) * Math.PI) / 180;
  const pts: NormalizedPoint[] = [];
  for (let i = 0; i < total; i++) {
    const angle = radOffset + (i * Math.PI * 2) / total;
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    pts.push({
      x: 0.5 + r * Math.cos(angle),
      y: 0.5 + r * Math.sin(angle),
    });
  }
  return pts;
}

export function getShapePoints(config: CameraConfig): NormalizedPoint[] {
  const rot = config.polygonRotation || 0;
  switch (config.shape) {
    case 'triangle':
      return generateRegularPolygonPoints(3, rot, 0.48);
    case 'diamond':
      return generateRegularPolygonPoints(4, rot, 0.48);
    case 'pentagon':
      return generateRegularPolygonPoints(5, rot, 0.47);
    case 'hexagon':
      return generateRegularPolygonPoints(6, rot, 0.47);
    case 'octagon':
      return generateRegularPolygonPoints(8, rot, 0.47);
    case 'star':
      return generateStarPoints(5, rot, 0.48, 0.23);
    case 'custom': {
      if (config.customPoints.length >= 3) {
        if (rot === 0) return config.customPoints;
        const rad = (rot * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return config.customPoints.map((p) => {
          const dx = p.x - 0.5;
          const dy = p.y - 0.5;
          return {
            x: 0.5 + dx * cos - dy * sin,
            y: 0.5 + dx * sin + dy * cos,
          };
        });
      }
      return generateRegularPolygonPoints(config.polygonSides, rot, 0.47);
    }
    default:
      return [];
  }
}

/**
 * Generates an SVG path string with optional rounded corners for a polygon.
 * Works inside any viewBox [0..width, 0..height].
 */
export function buildRoundedPolygonSvgPath(
  points: NormalizedPoint[],
  width: number,
  height: number,
  roundingPct: number
): string {
  if (points.length < 3) return '';
  const abs = points.map((p) => ({ x: p.x * width, y: p.y * height }));
  const factor = Math.max(0, Math.min(0.45, roundingPct / 100));

  if (factor <= 0.005) {
    return (
      abs
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
        .join(' ') + ' Z'
    );
  }

  const n = abs.length;
  const commands: string[] = [];

  for (let i = 0; i < n; i++) {
    const prev = abs[(i - 1 + n) % n];
    const curr = abs[i];
    const next = abs[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;

    const d = Math.min(len1, len2) * factor;
    const p1x = curr.x + (v1x / len1) * d;
    const p1y = curr.y + (v1y / len1) * d;
    const p2x = curr.x + (v2x / len2) * d;
    const p2y = curr.y + (v2y / len2) * d;

    if (i === 0) {
      commands.push(`M ${p1x.toFixed(2)} ${p1y.toFixed(2)}`);
    } else {
      commands.push(`L ${p1x.toFixed(2)} ${p1y.toFixed(2)}`);
    }
    commands.push(`Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${p2x.toFixed(2)} ${p2y.toFixed(2)}`);
  }

  commands.push('Z');
  return commands.join(' ');
}

/**
 * Traces the camera mask path directly onto a Canvas 2D context so the recorded
 * video matches the preview mask pixel-for-pixel.
 */
export function traceCameraMaskPath(
  ctx: CanvasRenderingContext2D,
  config: CameraConfig,
  left: number,
  top: number,
  width: number,
  height: number
): void {
  ctx.beginPath();

  if (config.shape === 'circle') {
    ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (config.shape === 'rounded') {
    const r = (Math.min(width, height) * Math.max(0, Math.min(50, config.cornerRadius))) / 100;
    traceRoundedRect(ctx, left, top, width, height, r);
    return;
  }

  const pts = getShapePoints(config);
  if (pts.length < 3) {
    ctx.rect(left, top, width, height);
    return;
  }

  const abs = pts.map((p) => ({ x: left + p.x * width, y: top + p.y * height }));
  const factor = Math.max(0, Math.min(0.45, config.polygonRounding / 100));

  if (factor <= 0.005) {
    abs.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    return;
  }

  const n = abs.length;
  for (let i = 0; i < n; i++) {
    const prev = abs[(i - 1 + n) % n];
    const curr = abs[i];
    const next = abs[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;

    const d = Math.min(len1, len2) * factor;
    const p1x = curr.x + (v1x / len1) * d;
    const p1y = curr.y + (v1y / len1) * d;
    const p2x = curr.x + (v2x / len2) * d;
    const p2y = curr.y + (v2y / len2) * d;

    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function getCameraBox(
  config: CameraConfig,
  stageWidth: number,
  stageHeight: number
): { left: number; top: number; width: number; height: number } {
  const aspect = getAspectNumeric(config.shape, config.aspectRatio);
  const width = Math.max(40, Math.min(stageWidth * 0.8, stageWidth * config.size));
  const height = width / aspect;

  const clampedHeight = Math.min(height, stageHeight * 0.85);
  const finalWidth = clampedHeight < height ? clampedHeight * aspect : width;

  const cx = Math.max(finalWidth / 2, Math.min(stageWidth - finalWidth / 2, config.x * stageWidth));
  const cy = Math.max(clampedHeight / 2, Math.min(stageHeight - clampedHeight / 2, config.y * stageHeight));

  return {
    left: cx - finalWidth / 2,
    top: cy - clampedHeight / 2,
    width: finalWidth,
    height: clampedHeight,
  };
}
