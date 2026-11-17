// ============================================================================
// NodeRunTab.tsx — Per-node "Run" tab for the ConfigPanel (Properties → Run)
// Mirrors the prototype GraphInspector RunTab: live identity & status plus the
// INPUTS (dispatch / worker callback), OUTPUTS (scalar & per-folder state,
// run-scoped & per-document variable writes, binding resolution) and LOGS
// sections for the selected node within the currently-selected quick run.
// ============================================================================
import { useMemo, useState } from 'react';
import {
  CheckCircle2, AlertCircle, Loader2, Clock, Zap, Copy, Check, FolderOpen,
  ChevronRight, ExternalLink,
} from 'lucide-react';
import { safeHref } from '@/lib/safeHref';
import { useWorkflowStore } from '../workflowStore';
import {
  findStepTrace, stepType, stepAttempts, stepError, stepTaskId,
  stepStarted, stepFinished, stepDuration, formatDurationMs,
  stepWorkerDispatch, stepWorkerCallback, stepLogs, stepLogsUrl, stepRawDetail,
  scalarStateOutputs, perFolderStateOutputs, stepEntityVariables, stepBindingLog,
  runScopedVariableWrites,
  type QuickRunStepTrace, type QuickRunStatusResponse,
} from '../quickRunTypes';

const STATUS_PILL: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground border-border',
  running: 'bg-blue-50 text-blue-700 border-blue-200',
  in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
  submitted: 'bg-blue-50 text-blue-600 border-blue-200',
  queued: 'bg-blue-50 text-blue-500 border-blue-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  failure: 'bg-red-50 text-red-700 border-red-200',
  error: 'bg-red-50 text-red-700 border-red-200',
  skipped: 'bg-gray-100 text-gray-500 border-gray-200',
  awaiting_approval: 'bg-amber-50 text-amber-700 border-amber-200',
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  pending: <Clock className="w-4 h-4 text-muted-foreground" />,
  running: <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />,
  in_progress: <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />,
  completed: <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
  success: <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
  failed: <AlertCircle className="w-4 h-4 text-red-500" />,
  failure: <AlertCircle className="w-4 h-4 text-red-500" />,
  error: <AlertCircle className="w-4 h-4 text-red-500" />,
  skipped: <CheckCircle2 className="w-4 h-4 text-gray-400" />,
  awaiting_approval: <Clock className="w-4 h-4 text-amber-500 animate-pulse" />,
};

function formatTime(ts?: string): string {
  if (!ts) return '—';
  try { return new Date(ts).toLocaleTimeString(); } catch { return ts; }
}

/** True when a payload has something worth rendering. */
function hasContent(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v as object).length > 0;
  return true;
}

/** Pretty-print any payload value for a code block. */
function formatPayload(v: unknown): string {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2); } catch { return String(v); }
}

/** Render a scalar value compactly for a key/value row. */
function formatScalar(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  return formatPayload(v);
}

/** A top-level section heading (INPUTS / OUTPUTS / LOGS / ERROR). */
function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-bold text-foreground uppercase tracking-wider">{children}</p>
  );
}

/** A muted sub-heading for grouped sub-sections. */
function SubHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">{children}</p>
  );
}

/** A muted italic empty-state note (matches the prototype's "No X" lines). */
function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-muted-foreground italic leading-relaxed">{children}</p>;
}

/** A titled dark code block for raw payloads. */
function PayloadBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <section className="space-y-1.5">
      <SubHeading>{label}</SubHeading>
      <pre className="text-[10px] font-mono p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-72">
        {formatPayload(value)}
      </pre>
    </section>
  );
}

/** A collapsible dark code block (▼) — used for dispatch & worker callback payloads. */
function CollapsiblePayload({ label, value, defaultOpen = false }: {
  label: string; value: unknown; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700"
      >
        <ChevronRight className={`w-3 h-3 transition-transform ${open ? 'rotate-90' : ''}`} />
        {label}
      </button>
      {open && (
        <pre className="text-[10px] font-mono p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-72">
          {formatPayload(value)}
        </pre>
      )}
    </section>
  );
}

/** A simple name → value list (scalar state outputs / per-folder fields). */
function KeyValueList({ entries }: { entries: [string, unknown][] }) {
  return (
    <ul className="space-y-1 pl-1">
      {entries.map(([k, v]) => (
        <li key={k} className="flex items-baseline gap-2 text-[12px]">
          <span className="font-semibold text-foreground">{k}</span>
          <span className="font-mono text-[11px] text-muted-foreground break-all">{formatScalar(v)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Worker log output — renders an array of lines or a raw log string. */
function LogsBlock({ logs }: { logs: unknown }) {
  const lines = Array.isArray(logs)
    ? logs.map((l) => (typeof l === 'string' ? l : formatPayload(l)))
    : String(logs ?? '').split('\n');
  return (
    <pre className="text-[10px] font-mono p-3 bg-slate-950 text-slate-200 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-72 leading-relaxed">
      {lines.map((l, i) => (
        <div key={i} className="flex gap-2">
          <span className="text-slate-600 select-none shrink-0 w-6 text-right">{i + 1}</span>
          <span className="break-all">{l}</span>
        </div>
      ))}
    </pre>
  );
}

/** Collapsible raw-detail fallback so no backend field stays hidden. */
function RawDetailBlock({ detail }: { detail: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground"
      >
        <ChevronRight className={`w-3 h-3 transition-transform ${open ? 'rotate-90' : ''}`} />
        Raw Step Detail
      </button>
      {open && (
        <pre className="text-[10px] font-mono p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-72">
          {formatPayload(detail)}
        </pre>
      )}
    </section>
  );
}

/** A single label/value row. */
function DetailRow({ label, value, mono = true, title, copyable }: {
  label: string; value: string; mono?: boolean; title?: string; copyable?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const canCopy = copyable && value && value !== '—';
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-border/60 last:border-0">
      <span className="text-[11px] text-muted-foreground shrink-0">{label}</span>
      <div className="flex items-center gap-1.5 min-w-0">
        <span className={`text-[11px] truncate ${mono ? 'font-mono' : ''}`} title={title ?? value}>{value}</span>
        {canCopy && (
          <button
            type="button"
            onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200); }}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            title="Copy"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          </button>
        )}
      </div>
    </div>
  );
}

// ── OUTPUTS section ─────────────────────────────────────────────────────────
function OutputsSection({ trace, run, stepName }: {
  trace: QuickRunStepTrace | null;
  run: QuickRunStatusResponse;
  stepName?: string;
}) {
  const scalar = scalarStateOutputs(trace);
  const perFolder = perFolderStateOutputs(trace);
  const entityVars = stepEntityVariables(trace);
  const runVars = runScopedVariableWrites(run, trace?.step_name ?? stepName);
  const bindingLog = stepBindingLog(trace);

  const scalarEntries = Object.entries(scalar);
  const perFolderEntries = Object.entries(perFolder);
  const entityEntries = Object.entries(entityVars);

  return (
    <section className="space-y-3">
      <SectionHeading>Outputs</SectionHeading>

      {/* Scalar state outputs */}
      <div className="space-y-1.5">
        <SubHeading>Scalar state outputs</SubHeading>
        {scalarEntries.length > 0
          ? <KeyValueList entries={scalarEntries} />
          : <EmptyNote>No scalar state emitted by this node.</EmptyNote>}
      </div>

      {/* Per-folder state outputs */}
      <div className="space-y-1.5">
        <SubHeading>Per-folder state outputs</SubHeading>
        {perFolderEntries.length > 0
          ? (
            <div className="space-y-2">
              {perFolderEntries.map(([folder, val]) => (
                <div key={folder} className="rounded-md border border-border/60 bg-muted/20 p-2 space-y-1">
                  <p className="text-[11px] font-mono font-medium text-foreground break-all">{folder}</p>
                  {val && typeof val === 'object'
                    ? <KeyValueList entries={Object.entries(val as Record<string, unknown>)} />
                    : <span className="font-mono text-[11px] text-muted-foreground">{formatScalar(val)}</span>}
                </div>
              ))}
            </div>
          )
          : <EmptyNote>No per-folder state emitted by this node.</EmptyNote>}
      </div>

      {/* Run-scoped variable writes */}
      <div className="space-y-1.5">
        <SubHeading>Run-scoped variable writes</SubHeading>
        {runVars.length > 0
          ? (
            <ul className="space-y-1 pl-1">
              {runVars.map((v) => (
                <li key={v.name} className="flex items-baseline gap-2 text-[12px]">
                  <span className="font-semibold text-foreground">{v.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground break-all">{formatScalar(v.value)}</span>
                </li>
              ))}
            </ul>
          )
          : <EmptyNote>No run-scoped variables written by this node.</EmptyNote>}
      </div>

      {/* Per-document variable writes */}
      <div className="space-y-1.5">
        <SubHeading>Per-document variable writes</SubHeading>
        {entityEntries.length > 0
          ? (
            <div className="space-y-2">
              {entityEntries.map(([entityKey, vars]) => (
                <div key={entityKey} className="rounded-md border border-border/60 bg-muted/20 p-2 space-y-1">
                  <p className="text-[11px] font-mono font-medium text-foreground break-all">{entityKey}</p>
                  {vars && typeof vars === 'object'
                    ? <KeyValueList entries={Object.entries(vars)} />
                    : <span className="font-mono text-[11px] text-muted-foreground">{formatScalar(vars)}</span>}
                </div>
              ))}
            </div>
          )
          : <EmptyNote>No entity-scoped variables written by this node.</EmptyNote>}
      </div>

      {/* Output binding resolution log */}
      <div className="space-y-1.5">
        <SubHeading>Output binding resolution log</SubHeading>
        {hasContent(bindingLog)
          ? (
            <pre className="text-[10px] font-mono p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-60">
              {formatPayload(bindingLog)}
            </pre>
          )
          : <EmptyNote>No output bindings resolved for this node.</EmptyNote>}
      </div>
    </section>
  );
}

interface NodeRunTabProps {
  /** The selected canvas node id. */
  nodeId: string;
  /** Node type_key from the graph (fallback when trace omits it). */
  nodeTypeKey?: string;
  /** Node step name from the graph. */
  stepName?: string;
}

export default function NodeRunTab({ nodeId, nodeTypeKey, stepName }: NodeRunTabProps) {
  const run = useWorkflowStore((s) => s.quickRunDetail);
  const trace = useMemo(() => findStepTrace(run, nodeId), [run, nodeId]);

  if (!run) {
    return (
      <div className="px-4 py-12 text-center text-muted-foreground">
        <Zap className="w-9 h-9 mx-auto mb-3 opacity-30" />
        <p className="text-sm font-medium">No active run</p>
        <p className="text-xs mt-1 max-w-[240px] mx-auto leading-relaxed">
          Start a Quick Run and select a run to see live execution for this node.
        </p>
      </div>
    );
  }

  const status = trace?.status ?? 'pending';
  const type = stepType(trace) ?? nodeTypeKey ?? '—';
  const attempts = stepAttempts(trace);
  const err = stepError(trace);
  const taskId = stepTaskId(trace);
  const dispatch = stepWorkerDispatch(trace);
  const callback = stepWorkerCallback(trace);
  const logs = stepLogs(trace);
  const runLevel = run as unknown as Record<string, unknown>;
  const logsUrl =
    stepLogsUrl(trace) ??
    (typeof runLevel.logs_url === 'string' ? runLevel.logs_url
      : typeof runLevel.observability_url === 'string' ? runLevel.observability_url
      : undefined);
  const rawDetail = stepRawDetail(trace);
  const runId = run.quick_run_id || run.id || '';

  return (
    <div className="px-4 py-4 space-y-4">
      {/* ── Run header ─────────────────────────────────────────── */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold truncate">{trace?.step_name || stepName || nodeId}</div>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium shrink-0 ${STATUS_PILL[status] || STATUS_PILL.pending}`}>
            {STATUS_ICON[status] || STATUS_ICON.pending}
            {status}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>run</span>
          <span className="font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground truncate max-w-[180px]" title={runId}>{runId}</span>
          {(run.pipeline_name || run.template_name) && (
            <span className="truncate">· {run.pipeline_name || run.template_name}</span>
          )}
          <span className="uppercase tracking-wide text-[10px] font-semibold ml-auto">{run.status}</span>
        </div>
      </div>

      {/* ── Identity & Status ──────────────────────────────────── */}
      <section className="border border-border rounded-xl overflow-hidden bg-card">
        <div className="px-3 py-2 bg-muted/40 border-b border-border">
          <SubHeading>Identity &amp; Status</SubHeading>
        </div>
        <div>
          <DetailRow label="Type" value={type} />
          <DetailRow label="Attempts" value={attempts != null ? String(attempts) : '—'} />
          <DetailRow label="Task ID" value={taskId || '—'} title={taskId} copyable />
          <DetailRow label="Node ID" value={nodeId} title={nodeId} copyable />
        </div>
      </section>

      {/* ── Timing ─────────────────────────────────────────────── */}
      <section className="border border-border rounded-xl overflow-hidden bg-card">
        <div className="px-3 py-2 bg-muted/40 border-b border-border">
          <SubHeading>Timing</SubHeading>
        </div>
        <div>
          <DetailRow label="Started" value={formatTime(stepStarted(trace))} />
          <DetailRow label="Finished" value={formatTime(stepFinished(trace))} />
          <DetailRow label="Duration" value={formatDurationMs(stepDuration(trace))} />
        </div>
      </section>

      {/* ── Quick run folder ───────────────────────────────────── */}
      {run.quickrun_folder && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg border border-border/60 bg-muted/20 text-[10px] text-muted-foreground">
          <FolderOpen className="w-3.5 h-3.5 mt-px shrink-0" />
          <span className="font-mono break-all">{run.quickrun_folder}</span>
        </div>
      )}

      {/* ── INPUTS ─────────────────────────────────────────────── */}
      <section className="space-y-2">
        <SectionHeading>Inputs</SectionHeading>
        {hasContent(dispatch)
          ? <CollapsiblePayload label="Dispatch payload" value={dispatch} defaultOpen />
          : <EmptyNote>No dispatch payload recorded for this step.</EmptyNote>}
        {hasContent(callback) && (
          <CollapsiblePayload label="Worker callback payload (raw)" value={callback} />
        )}
      </section>

      {/* ── OUTPUTS ────────────────────────────────────────────── */}
      <OutputsSection trace={trace} run={run} stepName={stepName} />

      {/* ── LOGS ───────────────────────────────────────────────── */}
      <section className="space-y-2">
        <SectionHeading>Logs</SectionHeading>
        {hasContent(logs) && <LogsBlock logs={logs} />}
        {logsUrl ? (
          <a
            href={safeHref(logsUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/20 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open worker logs in observability backend
          </a>
        ) : (
          !hasContent(logs) && (
            <div
              className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg border border-border/60 bg-muted/30 text-[11px] text-muted-foreground/70"
              title="Observability backend not configured for this deployment"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open worker logs in observability backend
            </div>
          )
        )}
      </section>

      {/* ── ERROR (always shown so the section is never missing) ─ */}
      <section className="space-y-1.5">
        <SectionHeading>Error</SectionHeading>
        {err ? (
          <div className="p-2.5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-lg text-[11px] text-red-700">
            <p className="break-words leading-relaxed">{err}</p>
          </div>
        ) : (
          <div className="p-2.5 bg-muted/30 border border-border/60 rounded-lg text-[11px] text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            No errors reported for this step.
          </div>
        )}
      </section>

      {/* ── Raw detail fallback (collapsed; nothing stays hidden) ─ */}
      {rawDetail && <RawDetailBlock detail={rawDetail} />}

      {!trace && (
        <p className="text-[11px] text-muted-foreground italic leading-relaxed">
          This node has not produced a step trace in the selected run yet. Refresh the run from the Quick Run Console.
        </p>
      )}
    </div>
  );
}
