import { useCallback, useRef } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { NormalizedPoint } from '../types/studio';
import { buildRoundedPolygonSvgPath, generateRegularPolygonPoints } from '../utils/maskGeometry';

interface PolygonEditorProps {
  points: NormalizedPoint[];
  sides: number;
  rounding: number;
  onChange: (points: NormalizedPoint[]) => void;
}

const SIZE = 180;

export function PolygonEditor({ points, sides, rounding, onChange }: PolygonEditorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const svgPath = buildRoundedPolygonSvgPath(points, SIZE, SIZE, rounding);

  const handleVertexDown = useCallback(
    (e: React.PointerEvent<SVGCircleElement>, index: number) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      const svg = svgRef.current;
      if (!svg) return;
      target.setPointerCapture(e.pointerId);

      const moveAt = (clientX: number, clientY: number) => {
        const rect = svg.getBoundingClientRect();
        const nx = Math.max(0.03, Math.min(0.97, (clientX - rect.left) / rect.width));
        const ny = Math.max(0.03, Math.min(0.97, (clientY - rect.top) / rect.height));
        const next = points.map((p, idx) => (idx === index ? { x: nx, y: ny } : p));
        onChange(next);
      };

      const onMove = (ev: PointerEvent) => moveAt(ev.clientX, ev.clientY);
      const onUp = () => {
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };

      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [onChange, points]
  );

  const handleAddVertex = () => {
    if (points.length >= 12) return;
    // Split the longest edge in half
    let bestIdx = 0;
    let bestLen = -1;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    }
    const a = points[bestIdx];
    const b = points[(bestIdx + 1) % points.length];
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const next = [...points.slice(0, bestIdx + 1), midpoint, ...points.slice(bestIdx + 1)];
    onChange(next);
  };

  const handleRemoveVertex = () => {
    if (points.length <= 3) return;
    onChange(points.slice(0, -1));
  };

  const handleReset = () => {
    onChange(generateRegularPolygonPoints(sides, 0, 0.46));
  };

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center justify-between text-xs text-[#94A3B8]">
        <span>Editor de vértices</span>
        <span className="font-mono tabular-nums">{points.length} puntos</span>
      </div>

      <div className="flex items-center justify-center rounded-md bg-[#0E1014] border border-white/[0.08] py-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="w-[180px] h-[180px] touch-none select-none overflow-visible"
        >
          {/* Subtle cross guide */}
          <line x1={SIZE / 2} y1={0} x2={SIZE / 2} y2={SIZE} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
          <line x1={0} y1={SIZE / 2} x2={SIZE} y2={SIZE / 2} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
          <rect x={1} y={1} width={SIZE - 2} height={SIZE - 2} rx={4} fill="none" stroke="rgba(255,255,255,0.08)" />

          {/* Filled shape preview */}
          <path
            d={svgPath}
            fill="rgba(229, 72, 77, 0.16)"
            stroke="#E5484D"
            strokeWidth={2}
            strokeLinejoin="round"
          />

          {/* Draggable vertices */}
          {points.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x * SIZE}
              cy={pt.y * SIZE}
              r={7}
              fill="#F1F5F9"
              stroke="#0E1014"
              strokeWidth={2}
              className="cursor-grab active:cursor-grabbing hover:fill-white transition-colors"
              onPointerDown={(e) => handleVertexDown(e, idx)}
            />
          ))}
        </svg>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={handleAddVertex}
          disabled={points.length >= 12}
          className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-[11px] font-medium text-[#E2E8F0] transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          Añadir
        </button>
        <button
          type="button"
          onClick={handleRemoveVertex}
          disabled={points.length <= 3}
          className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-[11px] font-medium text-[#E2E8F0] transition-colors cursor-pointer"
        >
          <Trash2 className="w-3 h-3" aria-hidden="true" />
          Quitar
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-[#E2E8F0] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          Regular
        </button>
      </div>
    </div>
  );
}
