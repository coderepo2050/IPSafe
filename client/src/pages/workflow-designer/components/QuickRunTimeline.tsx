// ============================================================================
// QuickRunTimeline.tsx — Proportional step-duration timeline for a quick run
// Mirrors the prototype's TIMELINE band: each step is a segment whose width is
// proportional to its duration, colour-coded by status, and clickable to open
// the node's Run tab.
// ============================================================================
import { useMemo } from 'react';
import type { QuickRunStepTrace } from '../quickRunTypes';
import { stepType, stepDuration, formatDurationMs } from '../quickRunTypes';

interface QuickRunTimelineProps {
  trace: QuickRunStepTrace[];
  onOpenInRunTab?: (nodeId: string) => void;
}

// Status → segment colour (Tailwind class). Matches the step-row palette.
const SEG_COLOR: Record<string, string> = {
  completed: 'bg-emerald-500',
  success: 'bg-emerald-500',
  running: 'bg-blue-500',
  in_progress: 'bg-blue-500',
  submitted: 'bg-blue-400',
  queued: 'bg-blue-300',
  failed: 'bg-red-500',
  failure: 'bg-red-500',
  error: 'bg-red-500',
  awaiting_approval: 'bg-amber-500',
  skipped: 'bg-gray-300',
  pending: 'bg-gray-200',
};

const MIN_PCT = 4; // floor so zero/short steps stay visible & clickable

export function QuickRunTimeline({ trace, onOpenInRunTab }: QuickRunTimelineProps) {
  const { segments, totalMs } = useMemo(() => {
    const rows = trace.filter((t) => t.node_id);
    const durations = rows.map((t) => Math.max(0, stepDuration(t) ?? 0));
    const sum = durations.reduce((a, b) => a + b, 0);
    // Weight each segment by duration; if everything is 0ms, split evenly.
    const weights = rows.map((_, i) => (sum > 0 ? durations[i] : 1));
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
    const segs = rows.map((t, i) => ({
      trace: t,
      pct: Math.max(MIN_PCT, (weights[i] / weightSum) * 100),
    }));
    return { segments: segs, totalMs: sum };
  }, [trace]);

  if (segments.length === 0) return null;

  const totalLabel = totalMs >= 1000 ? `${(totalMs / 1000).toFixed(1)}s` : `${totalMs}ms`;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Timeline</p>
        <span className="text-[10px] text-muted-foreground">Total: {totalLabel}</span>
      </div>
      <div className="flex w-full h-5 rounded-md overflow-hidden border border-border bg-muted/30">
        {segments.map(({ trace: t, pct }) => {
          const color = SEG_COLOR[t.status] ?? 'bg-gray-300';
          const dur = formatDurationMs(stepDuration(t));
          return (
            <button
              key={t.node_id}
              type="button"
              onClick={() => onOpenInRunTab?.(t.node_id)}
              disabled={!onOpenInRunTab}
              title={`${t.step_name}${stepType(t) ? ` · ${stepType(t)}` : ''} · ${t.status} · ${dur}`}
              style={{ width: `${pct}%` }}
              className={`${color} h-full flex items-center justify-center overflow-hidden text-[9px] font-medium text-white/95 hover:brightness-110 transition-[filter] ${
                t.status === 'running' ? 'animate-pulse' : ''
              } ${onOpenInRunTab ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className="truncate px-1">{t.step_name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default QuickRunTimeline;
