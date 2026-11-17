// ============================================================================
// QuickRunConsole.tsx — Pipeline Quick Run multi-instance console
// Per spec: left list of instances + right detail panel with task response cards
// ============================================================================
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Play, ChevronUp, ChevronDown, ChevronRight, Loader2,
  CheckCircle2, AlertCircle, Clock, RefreshCw,
  Terminal, Upload, Trash2, RotateCcw, Zap, RefreshCcw, ArrowUpRight,
  Pin, PinOff, FileText, X, Users, Maximize2, Minimize2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { useWorkflowStore } from '../workflowStore';
import type { WorkflowNodeInstance, WorkflowEdge } from '../types';
import { workflowApi } from '../workflowApi';
import { QuickRunTimeline } from './QuickRunTimeline';
import {
  type QuickRunStepTrace,
  type QuickRunStatusResponse,
  stepType,
  stepDuration,
  stepError,
  stepAttempts,
  stepTaskId,
  stepStarted,
  stepFinished,
  formatDurationMs,
  getRunSteps,
} from '../quickRunTypes';

// =============================================================================
// Types matching prototype Pipeline Quick Run specification
// =============================================================================

interface QuickRunStartNodeInfo {
  node_id: string;
  step_name: string;
  type_key: string;
  has_profile: boolean;
  config_source: 'profile' | 'inline' | 'control' | 'none';
  profile_name?: string;
  import_source?: string;
  folder_path?: string;
  config_summary: string;
  config_keys: string[];
  input_hint: string;
  needs_input: boolean;
}

// =============================================================================
// Constants
// =============================================================================

// Terminal statuses — polling stops when the run reaches any of these.
// Includes Airflow-native 'success'/'failure' and CDC-specific no-op outcomes
// where no new files were found (the run finishes without error but does nothing).
const TERMINAL_STATUSES = new Set([
  'completed',
  'failed',
  'validation_failed',
  'success',          // Airflow DAG/task level success
  'failure',          // Airflow DAG/task level failure
  'error',            // generic error terminal
  'no_files',         // CDC: no new files to ingest — pipeline exits cleanly
  'no_new_files',     // alternate CDC status key
  'skipped_cdc',      // CDC explicit skip
  'completed_no_data', // CDC: run completed but processed 0 documents
  'nothing_to_process', // CDC: queue empty
  'aborted',
  'cancelled',
  'timed_out',
]);
const LIVE_NODE_STATUSES = new Set(['running', 'in_progress', 'submitted', 'queued', 'awaiting_approval']);

const STATUS_ICON: Record<string, React.ReactNode> = {
  pending: <Clock className="w-3.5 h-3.5 text-muted-foreground" />,
  running: <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />,
  submitted: <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />,
  queued: <Clock className="w-3.5 h-3.5 text-blue-400" />,
  in_progress: <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />,
  completed: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />,
  failed: <AlertCircle className="w-3.5 h-3.5 text-red-500" />,
  skipped: <CheckCircle2 className="w-3.5 h-3.5 text-gray-400" />,
  awaiting_approval: <Clock className="w-3.5 h-3.5 text-amber-500 animate-pulse" />,
  success: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />,
  failure: <AlertCircle className="w-3.5 h-3.5 text-red-500" />,
  error: <AlertCircle className="w-3.5 h-3.5 text-red-500" />,
  no_files: <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />,
  no_new_files: <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />,
  skipped_cdc: <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />,
  completed_no_data: <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />,
  nothing_to_process: <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />,
  aborted: <AlertCircle className="w-3.5 h-3.5 text-orange-500" />,
  cancelled: <AlertCircle className="w-3.5 h-3.5 text-orange-400" />,
  timed_out: <AlertCircle className="w-3.5 h-3.5 text-orange-500" />,
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  running: 'Running',
  submitted: 'Submitted',
  queued: 'Queued',
  in_progress: 'In Progress',
  completed: 'Completed',
  failed: 'Failed',
  skipped: 'Skipped',
  awaiting_approval: 'Awaiting Approval',
  success: 'Success',
  failure: 'Failed',
  error: 'Error',
  no_files: 'No New Files',
  no_new_files: 'No New Files',
  skipped_cdc: 'Skipped (CDC)',
  completed_no_data: 'No Data',
  nothing_to_process: 'Nothing to Process',
  aborted: 'Aborted',
  cancelled: 'Cancelled',
  timed_out: 'Timed Out',
};

const STATUS_PILL: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground',
  running: 'bg-blue-50 text-blue-700 border-blue-200',
  submitted: 'bg-blue-50 text-blue-600 border-blue-200',
  queued: 'bg-blue-50 text-blue-500 border-blue-200',
  in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  skipped: 'bg-gray-100 text-gray-500 border-gray-200',
  awaiting_approval: 'bg-amber-50 text-amber-700 border-amber-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failure: 'bg-red-50 text-red-700 border-red-200',
  error: 'bg-red-50 text-red-700 border-red-200',
  no_files: 'bg-amber-50 text-amber-600 border-amber-200',
  no_new_files: 'bg-amber-50 text-amber-600 border-amber-200',
  skipped_cdc: 'bg-amber-50 text-amber-600 border-amber-200',
  completed_no_data: 'bg-amber-50 text-amber-600 border-amber-200',
  nothing_to_process: 'bg-amber-50 text-amber-600 border-amber-200',
  aborted: 'bg-orange-50 text-orange-700 border-orange-200',
  cancelled: 'bg-orange-50 text-orange-600 border-orange-200',
  timed_out: 'bg-orange-50 text-orange-700 border-orange-200',
};

// =============================================================================
// Helper Functions (from prototype)
// =============================================================================

/** Find the root node (no incoming edges) and determine its configuration source */
function deriveStartNodeInfo(nodes: WorkflowNodeInstance[], edges: WorkflowEdge[], profileNameById?: Map<number, string>): QuickRunStartNodeInfo | null {
  if (nodes.length === 0) return null;

  // Find nodes with no incoming edges (roots)
  const nodeIdsWithIncoming = new Set(edges.map((e) => e.target));
  const rootNodes = nodes.filter((n) => !nodeIdsWithIncoming.has(n.id));

  // If no clear root, use first node
  const startNode = rootNodes[0] || nodes[0];
  if (!startNode) return null;

  const config: Record<string, any> = { ...(startNode.config ?? {}), ...(startNode.inline_config ?? {}) };
  const type_key = startNode.type_key || 'unknown';

  // Determine config source
  let config_source: QuickRunStartNodeInfo['config_source'] = 'none';
  let has_profile = false;
  let profile_name: string | undefined;
  let import_source: string | undefined;
  let folder_path: string | undefined;

  if (startNode.profile_id || startNode.profile_name) {
    has_profile = true;
    config_source = 'profile';
    profile_name = startNode.profile_name
      ?? (startNode.profile_id != null ? profileNameById?.get(startNode.profile_id) : undefined);
  } else if (Object.keys(config).length > 0) {
    config_source = 'inline';
  }

  // For ingest nodes, extract import source and folder path
  if (type_key === 'ingest' || type_key === 'folder_import') {
    import_source = config.import_source || config.source_type || 'folder';
    folder_path = config.folder_path || config.path || config.source_path;
  }

  // Build config summary
  const config_keys = Object.keys(config).filter((k) => !k.startsWith('_') && k !== 'x' && k !== 'y' && k !== 'label');
  const config_summary = config_keys.slice(0, 3).join(', ') + (config_keys.length > 3 ? '…' : '');

  // Determine if input is needed
  const needs_input = type_key === 'ingest' || type_key === 'folder_import';

  return {
    node_id: startNode.id,
    step_name: startNode.step_name || startNode.id,
    type_key,
    has_profile,
    config_source,
    profile_name,
    import_source,
    folder_path,
    config_summary,
    config_keys,
    input_hint: needs_input ? 'Input required for start node' : 'No input required',
    needs_input,
  };
}

/** Calculate progress percentage — prefer backend counts, fall back to
 *  counting settled node statuses (some backends omit completed_count). */
function getProgress(run: QuickRunStatusResponse): number {
  const steps = getRunSteps(run);
  const total = run.node_count || steps.length;
  if (total === 0) return 0;
  const SETTLED = new Set(['completed', 'success', 'skipped', 'failed', 'failure', 'error', 'no_files', 'skipped_cdc']);
  const fromCounts = (run.completed_count || 0) + (run.skipped_count || 0) + (run.failed_count || 0);
  const fromSteps = steps.filter((s) => SETTLED.has(s.status)).length;
  return Math.min(100, Math.round((Math.max(fromCounts, fromSteps) / total) * 100));
}

/** Check if status is terminal */
function isTerminal(status: string): boolean {
  return TERMINAL_STATUSES.has(status);
}

/**
 * CDC stall detection: returns true when the run should be treated as done
 * even if the top-level status is still live. This happens when CDC is enabled
 * and all files were already processed — the pipeline exits early with all nodes
 * completed/skipped but the run-level status never flips to 'completed'.
 */
function isEffectivelyDone(data: QuickRunStatusResponse): boolean {
  if (isTerminal(data.status)) return true;
  const nodes = data.nodes ?? [];
  if (nodes.length === 0) return false;
  // CDC stall: every node has settled but the run-level status is still live.
  // The backend pipeline never flipped the overall status — treat it as done.
  const NODE_TERMINAL = new Set(['completed', 'failed', 'skipped', 'success', 'failure', 'no_files', 'skipped_cdc']);
  return nodes.every((n) => NODE_TERMINAL.has(n.status));
}

/** Check if status is live (actively running) */
function isLive(status: string): boolean {
  return LIVE_NODE_STATUSES.has(status);
}

/**
 * Extract worker response from a step trace.
 * Priority: output_snapshot → detail.worker_response → detail.response → detail itself
 */
function getWorkerResponse(trace?: QuickRunStepTrace): unknown {
  const detail = (trace?.detail ?? {}) as Record<string, unknown>;
  const explicit = trace?.output_snapshot ?? detail.worker_response ?? detail.response;
  if (explicit != null) return explicit;
  return Object.keys(detail).length > 0 ? detail : {};
}

/** Format any value for display in task response cards */
function formatVariableValue(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return JSON.stringify(val, null, 2);
}

/** Check if a response has visible (non-empty) content */
function hasVisibleResponse(response: unknown): boolean {
  if (response === null || response === undefined) return false;
  if (typeof response === 'object') {
    if (Array.isArray(response)) return response.length > 0;
    return Object.keys(response as object).length > 0;
  }
  return String(response).length > 0;
}

/** Format timestamp to locale time string */
function formatTime(ts?: string): string {
  if (!ts) return '—';
  try { return new Date(ts).toLocaleTimeString(); } catch { return ts; }
}

/** Get canonical run ID from a status response */
function getRunId(run: QuickRunStatusResponse): string {
  return run.quick_run_id || run.id || '';
}

// =============================================================================
// Component Props
// =============================================================================

interface QuickRunConsoleProps {
  open: boolean;
  onToggle: () => void;
  /** When true, toggle bar is omitted (parent provides toggle, e.g. ValidationBar). */
  hideToggleBar?: boolean;
  /** Called when node statuses change - for highlighting nodes on canvas */
  onNodeStatusChange?: (nodeStatuses: Map<string, string>) => void;
  /** Called to focus a specific node on the canvas */
  onFocusNode?: (nodeId: string) => void;
  /** Called to select a node and open its Run tab in the properties panel. */
  onOpenInRunTab?: (nodeId: string) => void;
  /** Profile lookup for start node info */
  profileNameById?: Map<number, string>;
}

export default function QuickRunConsole({
  open,
  onToggle,
  hideToggleBar,
  onNodeStatusChange,
  onFocusNode,
  onOpenInRunTab,
  profileNameById,
}: QuickRunConsoleProps) {
  const { toast } = useToast();
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const workflowDescription = useWorkflowStore((s) => s.workflowDescription);
  const workflowId = useWorkflowStore((s) => s.workflowId);
  const saveStatus = useWorkflowStore((s) => s.saveStatus);
  const isDirty = useWorkflowStore((s) => s.isDirty);
  const isSaving = useWorkflowStore((s) => s.isSaving);
  const getGraphJson = useWorkflowStore((s) => s.getGraphJson);
  const saveWorkflow = useWorkflowStore((s) => s.saveWorkflow);
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const setQuickRunDetail = useWorkflowStore((s) => s.setQuickRunDetail);
  const remoteValidationPassed = useWorkflowStore((s) => s.remoteValidationPassed);

  // Quick Run is runnable once the template is persisted (has a backend id) and
  // has no unsaved edits. `saveStatus` is 'idle' right after a load and 'saved'
  // right after a manual save — both are runnable. Only 'saving'/'error' aren't.
  // (Previously this required saveStatus === 'saved', which left every freshly
  // LOADED template stuck on a disabled "Save to Run" until re-saved.)
  const isSaved = !!workflowId && !isDirty && saveStatus !== 'saving' && saveStatus !== 'error';

  // Input state
  const [inputPayload, setInputPayload] = useState('{}');
  const [payloadError, setPayloadError] = useState<string | null>(null);
  // Uploaded input file → passed to Start as `input_file_path` (per contract).
  const [uploadedFile, setUploadedFile] = useState<{ path: string; name: string } | null>(null);

  // ── Manual advancement (doc §4): no tight background loop. Auto-refresh is a
  //    user-initiated interval, OFF by default — refresh both reads AND advances. ─
  const [autoRefresh, setAutoRefresh] = useState(false);
  // Admin-only: include runs from every owner in history (backend enforces).
  const [allOwners, setAllOwners] = useState(false);
  // Runs with an in-flight pin/unpin request (for spinner state).
  const [pinningIds, setPinningIds] = useState<Set<string>>(new Set());

  // ── Multi-instance state (prototype: QuickRunInstancesPanel) ──────────────
  const [instances, setInstances] = useState<QuickRunStatusResponse[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [statusById, setStatusById] = useState<Map<string, QuickRunStatusResponse>>(new Map());

  // ── Single-run state (for starting + per-row refresh tracking) ─────────────
  const [isStarting, setIsStarting] = useState(false);
  const [refreshingIds, setRefreshingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // UI state
  const [panelHeight, setPanelHeight] = useState(380);
  // Maximize the console into a full-screen modal (opt-in; not the default).
  const [maximized, setMaximized] = useState(false);
  // Task Responses repeats the per-step worker payloads already shown in the
  // expandable step rows — collapsed by default to avoid the duplication.
  const [showTaskResponses, setShowTaskResponses] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const toggleStep = useCallback((key: string) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }, []);
  const pollIntervals = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Derive selected run from state
  const currentRun = useMemo(
    () => selectedRunId ? (statusById.get(selectedRunId) ?? instances.find((i) => getRunId(i) === selectedRunId) ?? null) : null,
    [selectedRunId, statusById, instances],
  );

  // Derived start node info
  const startNodeInfo = useMemo(() => deriveStartNodeInfo(nodes, edges, profileNameById), [nodes, edges, profileNameById]);

  // Calculate progress for selected run
  const progress = useMemo(() => (currentRun ? getProgress(currentRun) : 0), [currentRun]);

  // Build node status map for canvas highlighting (from selected run)
  const nodeStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    if (currentRun?.nodes) {
      for (const node of currentRun.nodes) map.set(node.node_id, node.status);
    }
    return map;
  }, [currentRun?.nodes]);

  // Notify parent of node status changes
  useEffect(() => {
    if (onNodeStatusChange) onNodeStatusChange(currentRun ? nodeStatusMap : new Map());
  }, [nodeStatusMap, currentRun, onNodeStatusChange]);

  // Publish the selected run to the store so the per-node Run tab (ConfigPanel)
  // can render live identity & status for whichever node the user selects.
  useEffect(() => {
    setQuickRunDetail(currentRun);
  }, [currentRun, setQuickRunDetail]);

  // Cleanup all polls on unmount
  useEffect(() => {
    return () => {
      pollIntervals.current.forEach((id) => clearInterval(id));
      pollIntervals.current.clear();
    };
  }, []);

  // Esc restores the console from the maximized full-screen modal.
  useEffect(() => {
    if (!maximized) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMaximized(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [maximized]);

  // Validate JSON payload
  const validatePayload = (value: string): boolean => {
    try { JSON.parse(value); setPayloadError(null); return true; }
    catch (e: any) { setPayloadError(`Invalid JSON: ${e.message}`); return false; }
  };

  // Update a single instance in state (by ID)
  const upsertInstance = useCallback((data: QuickRunStatusResponse) => {
    const id = getRunId(data);
    setStatusById((prev) => new Map(prev).set(id, data));
    setInstances((prev) => {
      const idx = prev.findIndex((r) => getRunId(r) === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = data;
        return next;
      }
      return [data, ...prev]; // newest first
    });
  }, []);

  // Stop polling for a specific run
  const stopPollForRun = useCallback((id: string) => {
    const iv = pollIntervals.current.get(id);
    if (iv) { clearInterval(iv); pollIntervals.current.delete(id); }
  }, []);

  // Start polling for a run
  const startPollForRun = useCallback((runId: string) => {
    stopPollForRun(runId);
    const iv = setInterval(async () => {
      try {
        const data: QuickRunStatusResponse = await workflowApi.refreshQuickRun(runId);

        // CDC stall fix: if all nodes are done but the run-level status is still
        // live (backend didn't flip it), normalise to 'completed' so the UI settles.
        const effectivelyDone = isEffectivelyDone(data);
        const normalisedData = effectivelyDone && !isTerminal(data.status)
          ? { ...data, status: 'completed', _cdc_normalised: true }
          : data;

        upsertInstance(normalisedData);

        if (effectivelyDone) {
          stopPollForRun(runId);
          const isSuccess = ['completed', 'success', 'no_files', 'no_new_files',
            'skipped_cdc', 'completed_no_data', 'nothing_to_process'].includes(data.status)
            || (normalisedData as any)._cdc_normalised;
          const noFilesRun = ['no_files', 'no_new_files', 'skipped_cdc',
            'completed_no_data', 'nothing_to_process'].includes(data.status)
            || ((normalisedData as any)._cdc_normalised &&
              (data.nodes ?? []).every((n) => n.status === 'skipped' || n.status === 'completed')
              && (data.nodes ?? []).some((n) => n.status === 'skipped'));
          toast({
            title: noFilesRun
              ? 'Quick run — no new files (CDC)'
              : isSuccess ? 'Quick run completed' : 'Quick run failed',
            description: noFilesRun
              ? 'CDC is enabled and all files were already processed. No new documents ingested.'
              : isSuccess
              ? 'Pipeline ran successfully.'
              : (data.error || data.message || 'Run ended with errors'),
            variant: isSuccess || noFilesRun ? 'default' : 'destructive',
          });
        }
      } catch (err: any) {
        console.error('[QuickRun] Poll error for', runId, err);
      }
    }, 3000);
    pollIntervals.current.set(runId, iv);
  }, [stopPollForRun, upsertInstance, toast]);

  // Auto-refresh is a user-initiated interval (doc §4): when ON, poll every
  // still-live run; when OFF, tear every interval down so nothing advances the
  // pipeline in the background. Re-runs as instances change so freshly started
  // runs join the rotation while it's enabled.
  useEffect(() => {
    if (!autoRefresh) {
      pollIntervals.current.forEach((id) => clearInterval(id));
      pollIntervals.current.clear();
      return;
    }
    instances.forEach((r) => {
      const id = getRunId(r);
      const live = statusById.get(id) ?? r;
      if (!isEffectivelyDone(live) && !pollIntervals.current.has(id)) {
        startPollForRun(id);
      }
    });
  }, [autoRefresh, instances, statusById, startPollForRun]);

  // Per-row manual refresh. Also reconciles polling: a still-live run starts
  // (or keeps) its poll so steps update in real time — this covers runs loaded
  // from history after a page reload, which were never polled before.
  const refreshRun = useCallback(async (runId: string) => {
    setRefreshingIds((prev) => new Set(prev).add(runId));
    const prevStatus = statusById.get(runId);
    const wasDone = prevStatus ? isEffectivelyDone(prevStatus) : false;
    try {
      const data: QuickRunStatusResponse = await workflowApi.refreshQuickRun(runId);
      const done = isEffectivelyDone(data);
      upsertInstance(done && !isTerminal(data.status) ? { ...data, status: 'completed' } : data);
      if (done) {
        stopPollForRun(runId);
        // Surface a completion toast on the transition into a terminal state.
        // (Auto-poll did this before; manual refresh now owns it too.)
        if (!wasDone) {
          const isSuccess = !['failed', 'failure', 'error', 'aborted', 'cancelled', 'timed_out'].includes(data.status);
          toast({
            title: isSuccess ? 'Quick run finished' : 'Quick run failed',
            description: isSuccess
              ? 'Pipeline reached a terminal state.'
              : (data.error || data.message || 'Run ended with errors'),
            variant: isSuccess ? 'default' : 'destructive',
          });
        }
      } else if (autoRefresh && !pollIntervals.current.has(runId)) {
        startPollForRun(runId);
      }
      if (selectedRunId === runId) setError(null);
    } catch (err: any) {
      console.error('[QuickRun] Refresh error', err);
    } finally {
      setRefreshingIds((prev) => { const n = new Set(prev); n.delete(runId); return n; });
    }
  }, [upsertInstance, selectedRunId, startPollForRun, stopPollForRun, statusById, autoRefresh, toast]);

  // Load run history — shared by mount effect, empty-state link and reload
  // button. Resumes polling for any run that is still in flight.
  const loadHistory = useCallback(async () => {
    if (!workflowName) return;
    setIsLoadingHistory(true);
    try {
      const result = await workflowApi.listQuickRuns(workflowName, 50, allOwners);
      const runs: QuickRunStatusResponse[] = Array.isArray(result?.runs)
        ? result.runs
        : Array.isArray(result)
        ? result
        : [];
      // Merge rather than replace: the backend list is the source of truth for
      // history, but we keep any locally-known run (e.g. one just started) that
      // the backend hasn't surfaced yet — otherwise a fresh run would vanish.
      setInstances((prev) => {
        const byId = new Map<string, QuickRunStatusResponse>();
        runs.forEach((r) => byId.set(getRunId(r), r));
        prev.forEach((r) => { const id = getRunId(r); if (!byId.has(id)) byId.set(id, r); });
        // Newest first by start time (falls back to existing order when absent).
        return Array.from(byId.values()).sort((a, b) => {
          const ta = a.started_at ? Date.parse(a.started_at) : 0;
          const tb = b.started_at ? Date.parse(b.started_at) : 0;
          return tb - ta;
        });
      });
      setStatusById((prev) => {
        const next = new Map(prev);
        runs.forEach((r) => next.set(getRunId(r), r));
        return next;
      });
      // Only resume background polling when the user opted into auto-refresh.
      if (autoRefresh) {
        runs.forEach((r) => {
          if (!isEffectivelyDone(r)) startPollForRun(getRunId(r));
        });
      }
    } catch {
      // Silently ignore — history is best-effort
    } finally {
      setIsLoadingHistory(false);
    }
  }, [workflowName, startPollForRun, allOwners, autoRefresh]);

  // Load run history when workflowName becomes available
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Re-fetch history each time the console is opened, so runs from earlier
  // sessions (the backend retains them) always reappear instead of looking lost.
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) loadHistory();
    prevOpenRef.current = open;
  }, [open, loadHistory]);

  // Select and immediately refresh
  const selectAndLoad = useCallback((runId: string) => {
    setSelectedRunId(runId);
    refreshRun(runId);
  }, [refreshRun]);

  // Start quick run
  const handleStart = useCallback(async () => {
    if (!workflowName) {
      toast({ title: 'No workflow name', description: 'Enter a workflow name before running.', variant: 'destructive' });
      return;
    }
    if (!isSaved) {
      toast({ title: 'Template not saved', description: 'Save the workflow before starting a quick run.', variant: 'destructive' });
      return;
    }
    if (nodes.length === 0) {
      toast({ title: 'Empty graph', description: 'Add nodes to the canvas before running.', variant: 'destructive' });
      return;
    }
    if (!validatePayload(inputPayload)) return;

    setIsStarting(true);
    setError(null);
    try {
      const graph = getGraphJson();
      // Per contract the input arrives as an uploaded file (`input_file_path`).
      // An optional inline JSON payload is still forwarded for power users when
      // it carries something beyond the empty `{}`.
      const trimmed = inputPayload.trim();
      const hasPayload = trimmed.length > 0 && trimmed !== '{}';
      const result = await workflowApi.startQuickRun({
        template_name: workflowName,
        description: workflowDescription || undefined,
        graph,
        input_file_path: uploadedFile?.path,
        input_payload: hasPayload ? JSON.parse(inputPayload) : undefined,
      });
      console.log('[QuickRun] Started:', result);
      upsertInstance(result);
      const runId = getRunId(result);
      setSelectedRunId(runId);
      if (autoRefresh && !isTerminal(result.status)) startPollForRun(runId);
      // Re-fetch durable history so the new run + any FIFO eviction are reflected.
      loadHistory();
    } catch (err: any) {
      console.error('[QuickRun] Start failed:', err);
      setError(err.message || 'Failed to start quick run');
      toast({ title: 'Quick run failed to start', description: err.message || 'Backend error', variant: 'destructive' });
    } finally {
      setIsStarting(false);
    }
  }, [workflowName, workflowDescription, isSaved, nodes.length, inputPayload, uploadedFile, getGraphJson, upsertInstance, startPollForRun, autoRefresh, loadHistory, toast]);

  // Save-to-Run: when the template is unsaved/dirty, persist it (create or
  // update). On success `isSaved` flips true and the button becomes Start.
  const handleSaveToRun = useCallback(async () => {
    const result = await saveWorkflow();
    if (result && !result.success) {
      toast({ title: 'Save failed', description: result.message || 'Could not save the workflow.', variant: 'destructive' });
    } else if (result?.success) {
      toast({ title: 'Workflow saved', description: 'You can now start a quick run.' });
    }
  }, [saveWorkflow, toast]);

  // Retry failed run
  const handleRetry = useCallback(async (runId: string, fromNode?: string) => {
    try {
      setIsStarting(true);
      const result = await workflowApi.retryQuickRun(runId, fromNode);
      upsertInstance(result);
      if (autoRefresh && !isTerminal(result.status)) startPollForRun(getRunId(result));
    } catch (err: any) {
      toast({ title: 'Retry failed', description: err.message, variant: 'destructive' });
    } finally {
      setIsStarting(false);
    }
  }, [upsertInstance, startPollForRun, autoRefresh, toast]);

  // Pin / unpin a run — protects it from the unpinned FIFO cap. Re-fetch the
  // list afterwards so any FIFO eviction (pinned bucket is bounded too) shows.
  const handleTogglePin = useCallback(async (run: QuickRunStatusResponse) => {
    const runId = getRunId(run);
    const next = !run.pinned;
    setPinningIds((p) => new Set(p).add(runId));
    upsertInstance({ ...run, pinned: next }); // optimistic
    try {
      await workflowApi.pinQuickRun(runId, next);
      toast({
        title: next ? 'Run pinned' : 'Run unpinned',
        description: next ? 'Protected from automatic cleanup.' : 'No longer protected from cleanup.',
      });
      await loadHistory();
    } catch (err: any) {
      upsertInstance({ ...run, pinned: run.pinned }); // revert on failure
      toast({ title: 'Pin failed', description: err.message, variant: 'destructive' });
    } finally {
      setPinningIds((p) => { const n = new Set(p); n.delete(runId); return n; });
    }
  }, [upsertInstance, loadHistory, toast]);

  // Approve step
  const handleApprove = useCallback(async (runId: string, stepName?: string) => {
    try {
      await workflowApi.approveQuickRunStep(runId);
      toast({ title: `Approved${stepName ? ` ${stepName}` : ''}`, description: 'Pipeline will resume.' });
      await refreshRun(runId);
    } catch (err: any) {
      toast({ title: 'Approve failed', description: err.message, variant: 'destructive' });
    }
  }, [refreshRun, toast]);

  // Delete a run from backend + state
  const handleDeleteRun = useCallback(async (runId: string) => {
    stopPollForRun(runId);
    try { await workflowApi.deleteQuickRun(runId); } catch {}
    setInstances((prev) => prev.filter((r) => getRunId(r) !== runId));
    setStatusById((prev) => { const n = new Map(prev); n.delete(runId); return n; });
    if (selectedRunId === runId) setSelectedRunId(null);
    if (onNodeStatusChange) onNodeStatusChange(new Map());
  }, [stopPollForRun, selectedRunId, onNodeStatusChange]);

  // Clear all instances (does NOT cancel running jobs)
  const handleClearAll = useCallback(() => {
    setInstances([]);
    setStatusById(new Map());
    setSelectedRunId(null);
    setError(null);
    if (onNodeStatusChange) onNodeStatusChange(new Map());
  }, [onNodeStatusChange]);

  // File upload → capture the returned `file_path` and pass it to Start as
  // `input_file_path` (the contract input mechanism). Falls back to treating an
  // unexpected JSON response as an inline payload (legacy backends).
  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await workflowApi.uploadQuickRunFile(file);
      const filePath = result?.file_path ?? result?.path ?? result?.filePath;
      if (filePath) {
        setUploadedFile({ path: String(filePath), name: file.name });
        toast({ title: 'File uploaded', description: `${file.name} ready as run input.` });
      } else {
        setInputPayload(JSON.stringify(result, null, 2));
        toast({ title: 'File uploaded', description: `${file.name} uploaded and payload set.` });
      }
      setPayloadError(null);
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    }
    e.target.value = '';
  }, [toast]);

  // Compute running state for selected run
  const isRunning = useMemo(() => currentRun ? isLive(currentRun.status) : false, [currentRun]);

  // Active run count
  const activeRuns = useMemo(
    () => instances.filter((r) => !isTerminal(getRunId(r) ? (statusById.get(getRunId(r))?.status ?? r.status) : r.status)).length,
    [instances, statusById],
  );

  // Display steps for selected run — merge lightweight nodes[] with rich trace[]
  const displaySteps = useMemo(() => getRunSteps(currentRun), [currentRun]);

  // Task response cards (from prototype: filtered by task_id or visible response)
  const taskResponses = useMemo(() => {
    return displaySteps
      .map((step) => ({
        stepName: step.step_name,
        taskId: step.task_id || 'No task id',
        state: step.status,
        response: getWorkerResponse(step),
      }))
      .filter((entry) => entry.taskId !== 'No task id' || hasVisibleResponse(entry.response));
  }, [displaySteps]);

  // Run ID for display
  const selectedRunIdDisplay = currentRun ? getRunId(currentRun) : null;

  // NOTE: never early-return null when collapsed — the component must stay
  // mounted so a running quick run keeps polling and its state is retained.
  // The parent hides it (display:none) when collapsed.

  const consoleInner = (
    <>
      {/* Resize handle — disabled in the maximized modal (fixed size). */}
      {open && !maximized && (
        <div
          className="h-1 shrink-0 cursor-row-resize hover:bg-primary/30 transition-colors"
          onMouseDown={(e) => {
            e.preventDefault();
            const startY = e.clientY;
            const startH = panelHeight;
            const maxH = Math.min(720, Math.round(window.innerHeight * 0.55));
            const onMove = (me: MouseEvent) =>
              setPanelHeight(Math.max(240, Math.min(maxH, startH - (me.clientY - startY))));
            const onUp = () => {
              document.removeEventListener('mousemove', onMove);
              document.removeEventListener('mouseup', onUp);
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
          }}
        />
      )}

      {/* Toggle bar */}
      {!hideToggleBar && (
        <div
          className="flex items-center justify-between px-3 h-8 cursor-pointer hover:bg-muted/50 transition-colors select-none shrink-0"
          onClick={onToggle}
        >
          <div className="flex items-center gap-2 text-xs font-medium">
            <Terminal className="w-3.5 h-3.5 text-primary" />
            <span>Quick Run Console</span>
            {activeRuns > 0 && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-medium border border-blue-200">
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                {activeRuns} active
              </span>
            )}
            {instances.length > 0 && (
              <span className="text-[10px] text-muted-foreground">{instances.length} total</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {instances.length > 0 && (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => { e.stopPropagation(); handleClearAll(); }}
                title="Clear all instances"
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={(e) => { e.stopPropagation(); setMaximized((v) => !v); }}
              title={maximized ? 'Restore console' : 'Maximize console to full screen'}
            >
              {maximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </Button>
            {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />}
          </div>
        </div>
      )}

      {/* Slim action bar with the maximize affordance — shown when the parent
          supplies the open/close toggle elsewhere (hideToggleBar). */}
      {open && hideToggleBar && (
        <div className="flex items-center justify-between px-2.5 h-7 border-b border-border/60 shrink-0 select-none">
          <div className="flex items-center gap-2 text-[11px] font-medium">
            <Terminal className="w-3.5 h-3.5 text-primary" />
            <span>Quick Run Console</span>
            {activeRuns > 0 && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-medium border border-blue-200">
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                {activeRuns} active
              </span>
            )}
            {instances.length > 0 && (
              <span className="text-[10px] text-muted-foreground">{instances.length} total</span>
            )}
          </div>
          <button
            onClick={() => setMaximized((v) => !v)}
            title={maximized ? 'Restore console (Esc)' : 'Maximize console to full screen'}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {/* ── Console body ─────────────────────────────────────────────────── */}
      {open && (
        <div className="flex flex-1 overflow-hidden min-h-0">

          {/* ── LEFT PANEL: Input launcher + instance list ───────────────── */}
          <div className="w-64 border-r border-border flex flex-col shrink-0 overflow-hidden">

            {/* Input / launcher */}
            <div className="p-2 border-b border-border space-y-1.5 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {startNodeInfo?.step_name ?? 'No start node'}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5"
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload file"
                >
                  <Upload className="w-3 h-3" />
                </Button>
                <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileUpload} />
              </div>
              <Textarea
                value={inputPayload}
                onChange={(e) => { setInputPayload(e.target.value); validatePayload(e.target.value); }}
                placeholder="{}"
                className="h-16 font-mono text-[10px] resize-none"
              />
              {payloadError && (
                <p className="text-[10px] text-red-500 truncate" title={payloadError}>{payloadError}</p>
              )}
              {uploadedFile && (
                <div className="flex items-center gap-1.5 px-1.5 py-1 rounded border border-border bg-muted/40 text-[10px]">
                  <FileText className="w-3 h-3 text-primary shrink-0" />
                  <span className="truncate flex-1 font-mono" title={uploadedFile.path}>{uploadedFile.name}</span>
                  <button
                    onClick={() => setUploadedFile(null)}
                    title="Remove input file"
                    className="text-muted-foreground hover:text-foreground shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <Button
                size="sm"
                onClick={isSaved ? handleStart : handleSaveToRun}
                disabled={isStarting || isSaving || !!payloadError || nodes.length === 0 || !remoteValidationPassed}
                title={
                  !remoteValidationPassed
                    ? 'Click Validate in the toolbar first — Quick Run requires a successful validation'
                    : isSaved
                      ? 'Start a quick run'
                      : 'Save the workflow to enable Quick Run'
                }
                className="w-full h-7 gap-1.5 text-xs"
              >
                {isStarting || isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                {isStarting ? 'Starting…' : isSaving ? 'Saving…' : isSaved ? 'Start Quick Run' : 'Save to Run'}
              </Button>
            </div>

            {/* History header */}
            <div className="flex items-center justify-between px-2 py-1 border-b border-border shrink-0">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                History {instances.length > 0 && <span className="font-normal">({instances.length})</span>}
              </span>
              <div className="flex items-center gap-1.5">
                {/* Auto-refresh: user-initiated interval (OFF by default per contract) */}
                <button
                  onClick={() => setAutoRefresh((v) => !v)}
                  title={autoRefresh ? 'Auto-refresh ON — click to stop' : 'Auto-refresh OFF — runs advance only on manual Refresh'}
                  className={`flex items-center gap-0.5 px-1 py-0.5 rounded border text-[9px] font-medium transition-colors ${
                    autoRefresh
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-muted/40 text-muted-foreground border-border hover:bg-muted'
                  }`}
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${autoRefresh ? 'animate-spin' : ''}`} />
                  Auto
                </button>
                {/* All-owners (admin): backend enforces; non-admins just see their own */}
                <button
                  onClick={() => setAllOwners((v) => !v)}
                  title={allOwners ? 'Showing all owners (admin) — click for mine only' : 'Showing my runs — click to include all owners (admin)'}
                  className={`flex items-center gap-0.5 px-1 py-0.5 rounded border text-[9px] font-medium transition-colors ${
                    allOwners
                      ? 'bg-violet-50 text-violet-700 border-violet-200'
                      : 'bg-muted/40 text-muted-foreground border-border hover:bg-muted'
                  }`}
                >
                  <Users className="w-2.5 h-2.5" />
                  All
                </button>
                <button
                  onClick={loadHistory}
                  title="Reload history"
                  className="opacity-50 hover:opacity-100 transition-opacity"
                >
                  <RefreshCcw className={`w-3 h-3 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Instance list */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {instances.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 h-24 text-[10px] text-muted-foreground/60 text-center px-3 pt-4">
                  {isLoadingHistory ? (
                    <><Loader2 className="w-3 h-3 animate-spin text-primary/50" /><span>Loading history…</span></>
                  ) : (
                    <>
                      <span>{isSaved ? 'No runs yet — click Start Quick Run' : 'Validate and save to enable Quick Run'}</span>
                      {isSaved && workflowName && (
                        <button
                          onClick={loadHistory}
                          className="text-[10px] text-primary hover:underline flex items-center gap-1"
                        >
                          <RefreshCcw className="w-2.5 h-2.5" /> Reload history
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {instances.map((run) => {
                    const rId = getRunId(run);
                    const liveRun = statusById.get(rId) ?? run;
                    const isSelected = selectedRunId === rId;
                    const isRefreshing = refreshingIds.has(rId);
                    const prog = getProgress(liveRun);
                    const displayName = liveRun.template_name || liveRun.pipeline_name || workflowName || rId;
                    return (
                      <div
                        key={rId}
                        onClick={() => selectAndLoad(rId)}
                        className={`px-2 py-1.5 cursor-pointer transition-colors hover:bg-muted/40 ${isSelected ? 'bg-primary/5 border-l-2 border-primary' : ''}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            liveRun.status === 'running' ? 'bg-blue-500 animate-pulse' :
                            liveRun.status === 'completed' ? 'bg-emerald-500' :
                            liveRun.status === 'failed' ? 'bg-red-500' :
                            liveRun.status === 'awaiting_approval' ? 'bg-amber-500' :
                            'bg-gray-300'
                          }`} />
                          <span className="text-[10px] font-medium truncate flex-1">{displayName.slice(0, 20)}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-4 w-4 shrink-0"
                            onClick={(e) => { e.stopPropagation(); handleTogglePin(liveRun); }}
                            title={liveRun.pinned ? 'Unpin run' : 'Pin run (protect from FIFO cleanup)'}
                          >
                            {pinningIds.has(rId)
                              ? <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              : <Pin className={`w-2.5 h-2.5 ${liveRun.pinned ? 'text-amber-500 fill-amber-500' : 'text-muted-foreground/50'}`} />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-4 w-4 shrink-0"
                            onClick={(e) => { e.stopPropagation(); refreshRun(rId); }}
                            title="Refresh"
                          >
                            <RefreshCcw className={`w-2.5 h-2.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                          </Button>
                        </div>
                        <div className="text-[9px] text-muted-foreground truncate mt-0.5">{rId}</div>
                        <div className="text-[9px] text-muted-foreground truncate" title={liveRun.created_by_user_id ? `${liveRun.created_by || 'Unknown user'} (ID: ${liveRun.created_by_user_id})` : liveRun.created_by || 'Owner unavailable'}>
                          By {liveRun.created_by || '—'}
                        </div>
                        {liveRun.started_at && (
                          <div className="text-[9px] text-muted-foreground">Started {formatTime(liveRun.started_at)}</div>
                        )}
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className={`text-[9px] px-1 py-0 rounded border font-medium ${STATUS_PILL[liveRun.status] || 'bg-muted text-muted-foreground'}`}>
                            {STATUS_LABEL[liveRun.status] || liveRun.status}
                          </span>
                        </div>
                        {!isTerminal(liveRun.status) && (
                          <div className="mt-0.5 h-0.5 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-500 transition-all duration-500"
                              style={{ width: `${prog}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ── RIGHT PANEL: Run detail ──────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {!currentRun ? (
              <div className="flex flex-col items-center justify-center h-full text-center p-6">
                <Terminal className="w-8 h-8 text-muted-foreground/20 mb-2" />
                <p className="text-xs text-muted-foreground">Select a run from the list</p>
                {startNodeInfo && (
                  <div className="mt-3 text-[10px] text-muted-foreground/70 max-w-xs space-y-0.5">
                    <p className="font-medium text-foreground">Start: {startNodeInfo.step_name}</p>
                    <p>Type: {startNodeInfo.type_key}</p>
                    {startNodeInfo.config_source === 'profile' && startNodeInfo.profile_name && (
                      <p>Profile: {startNodeInfo.profile_name}</p>
                    )}
                    {startNodeInfo.folder_path && <p>Path: {startNodeInfo.folder_path}</p>}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 space-y-3">

                {/* ── Detail header ────── */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{currentRun.template_name || currentRun.pipeline_name || workflowName}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">{selectedRunIdDisplay}</p>
                  </div>
                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium shrink-0 ${STATUS_PILL[currentRun.status] || 'bg-muted text-muted-foreground'}`}>
                    {STATUS_ICON[currentRun.status]}
                    {STATUS_LABEL[currentRun.status] || currentRun.status}
                  </span>
                </div>

                {/* ── Action buttons ─────── */}
                <div className="flex flex-wrap gap-1.5">
                  {currentRun.status === 'awaiting_approval' && currentRun.current_step_name && (
                    <Button
                      size="sm"
                      onClick={() => handleApprove(getRunId(currentRun), currentRun.current_step_name)}
                      className="h-6 gap-1 text-[10px] bg-amber-500 hover:bg-amber-600 text-white"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Approve {currentRun.current_step_name}
                    </Button>
                  )}
                  {currentRun.status === 'failed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRetry(getRunId(currentRun))}
                      disabled={isStarting}
                      className="h-6 gap-1 text-[10px]"
                    >
                      <RotateCcw className="w-3 h-3" /> Retry Failed Node
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refreshRun(getRunId(currentRun))}
                    disabled={refreshingIds.has(getRunId(currentRun))}
                    className="h-6 gap-1 text-[10px]"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshingIds.has(getRunId(currentRun)) ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTogglePin(currentRun)}
                    disabled={pinningIds.has(getRunId(currentRun))}
                    title={currentRun.pinned ? 'Unpin this run' : 'Pin this run to protect it from FIFO cleanup'}
                    className={`h-6 gap-1 text-[10px] ${currentRun.pinned ? 'border-amber-300 text-amber-700 hover:bg-amber-50' : ''}`}
                  >
                    {pinningIds.has(getRunId(currentRun))
                      ? <Loader2 className="w-3 h-3 animate-spin" />
                      : currentRun.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                    {currentRun.pinned ? 'Unpin' : 'Pin'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleStart}
                    disabled={isStarting || !isSaved}
                    title={!isSaved ? 'Save workflow first' : 'Start a fresh run of this template'}
                    className="h-6 gap-1 text-[10px]"
                  >
                    {isStarting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                    Restart
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDeleteRun(getRunId(currentRun))}
                    className="h-6 gap-1 text-[10px] border-red-200 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-3 h-3" /> Delete Run
                  </Button>
                </div>

                {/* ── Meta grid ──────────── */}
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: 'Run ID', value: currentRun.run_id || selectedRunIdDisplay || '—' },
                    { label: 'Pipeline', value: currentRun.pipeline_name || currentRun.template_name || workflowName || '—' },
                    { label: 'Started', value: formatTime(currentRun.started_at) },
                    { label: 'Updated', value: formatTime(currentRun.updated_at) },
                  ].map(({ label, value }) => (
                    <div key={label} className="p-1.5 bg-muted/30 rounded border border-border/50">
                      <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{label}</p>
                      <p className="text-[10px] font-mono truncate text-foreground">{String(value)}</p>
                    </div>
                  ))}
                </div>

                {/* ── Quick run folder ─── */}
                {currentRun.quickrun_folder && (
                  <div className="p-1.5 bg-muted/20 rounded border border-border/50 text-[10px] text-muted-foreground truncate font-mono" title={currentRun.quickrun_folder}>
                    {currentRun.quickrun_folder}
                  </div>
                )}

                {/* ── Current node link ── */}
                {currentRun.current_step_name && (
                  <button
                    onClick={() => currentRun.current_node_id && onFocusNode?.(currentRun.current_node_id)}
                    className="flex items-center gap-1.5 text-[10px] text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    <Zap className="w-3 h-3" />
                    Current node: {currentRun.current_step_name}
                  </button>
                )}

                {/* ── Progress ──────────── */}
                {!isTerminal(currentRun.status) && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-muted-foreground">
                      <span>Progress</span>
                      <span>{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-1.5" />
                  </div>
                )}

                {/* ── Timeline (proportional per-step duration band) ── */}
                <QuickRunTimeline trace={displaySteps} onOpenInRunTab={onOpenInRunTab} />

                {/* ── Step trace (expandable, detail-rich) ─────────── */}
                <div className="space-y-1.5">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Steps {displaySteps.length > 0 && <span className="font-normal">({displaySteps.length})</span>}
                  </p>
                  {displaySteps.length === 0 ? (
                    <p className="text-[10px] text-muted-foreground italic">No steps have started yet. Refresh after the run kicks off.</p>
                  ) : (
                    displaySteps.map((step) => {
                      const key = step.node_id || step.step_name;
                      const expanded = expandedSteps.has(key);
                      const dur = stepDuration(step);
                      const err = stepError(step);
                      const attempts = stepAttempts(step);
                      const response = getWorkerResponse(step);
                      const tone =
                        step.status === 'running' ? 'border-blue-200 bg-blue-50/60 dark:bg-blue-950/20' :
                        step.status === 'completed' ? 'border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/10' :
                        step.status === 'failed' ? 'border-red-200 bg-red-50/60 dark:bg-red-950/10' :
                        step.status === 'awaiting_approval' ? 'border-amber-200 bg-amber-50/60 dark:bg-amber-950/10' :
                        step.status === 'skipped' ? 'border-border bg-gray-50/60 dark:bg-gray-950/10' :
                        'border-border bg-muted/30';
                      return (
                        <div key={key} className={`rounded-lg border ${tone} transition-colors`}>
                          {/* Row header */}
                          <div className="flex items-center gap-2 px-2 py-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => toggleStep(key)}
                              className="shrink-0 text-muted-foreground hover:text-foreground"
                              title={expanded ? 'Collapse details' : 'Expand details'}
                            >
                              {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                            {STATUS_ICON[step.status] || STATUS_ICON.pending}
                            <button
                              type="button"
                              onClick={() => step.node_id && onFocusNode?.(step.node_id)}
                              className="font-mono font-medium truncate text-left hover:underline"
                              title="Focus this node on the canvas"
                            >
                              {step.step_name}
                            </button>
                            {stepType(step) && (
                              <span className="text-[9px] uppercase tracking-wide px-1 py-0 rounded bg-background/70 text-muted-foreground border border-border/50 shrink-0">
                                {stepType(step)}
                              </span>
                            )}
                            {dur != null && (
                              <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">{formatDurationMs(dur)}</span>
                            )}
                            <span className={`text-[9px] px-1.5 py-0 rounded border font-medium shrink-0 ml-auto ${STATUS_PILL[step.status] || 'bg-muted text-muted-foreground'}`}>
                              {STATUS_LABEL[step.status] || step.status}
                            </span>
                            {/* Resume the run from this specific step. Backed by
                                retry { from_node } — only meaningful once the run
                                has failed (there is no per-step pause/stop API). */}
                            {currentRun.status === 'failed' && step.node_id && (
                              <button
                                type="button"
                                onClick={() => handleRetry(getRunId(currentRun), step.node_id)}
                                disabled={isStarting}
                                className="flex items-center gap-0.5 text-[10px] text-amber-600 hover:text-amber-800 hover:underline shrink-0 disabled:opacity-50"
                                title="Resume the run from this step (retry from this node)"
                              >
                                <RotateCcw className="w-2.5 h-2.5" /> Retry from here
                              </button>
                            )}
                            {step.node_id && onOpenInRunTab && (
                              <button
                                type="button"
                                onClick={() => onOpenInRunTab(step.node_id)}
                                className="flex items-center gap-0.5 text-[10px] text-blue-600 hover:text-blue-800 hover:underline shrink-0"
                                title="Inspect this step's run identity & output"
                              >
                                Run tab <ArrowUpRight className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>

                          {/* Expanded detail */}
                          {expanded && (
                            <div className="px-3 pb-2.5 pt-0.5 space-y-2 border-t border-border/50">
                              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] pt-2">
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Task ID</span>
                                  <span className="font-mono truncate" title={stepTaskId(step)}>{stepTaskId(step) || '—'}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Attempts</span>
                                  <span className="font-mono">{attempts != null ? attempts : '—'}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Started</span>
                                  <span className="font-mono">{formatTime(stepStarted(step))}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Finished</span>
                                  <span className="font-mono">{formatTime(stepFinished(step))}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Duration</span>
                                  <span className="font-mono">{formatDurationMs(dur)}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">Node</span>
                                  <span className="font-mono truncate" title={step.node_id}>{step.node_id || '—'}</span>
                                </div>
                              </div>
                              {err && (
                                <div className="p-1.5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded text-[10px] text-red-700 break-words">
                                  {err}
                                </div>
                              )}
                              {hasVisibleResponse(response) && (
                                <pre className="text-[10px] font-mono p-2 bg-slate-900 text-slate-100 rounded overflow-x-auto whitespace-pre-wrap break-words max-h-40">
                                  {formatVariableValue(response)}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* ── Task Response Cards ─ (live JSON payload per step) ──
                     Collapsed by default: these are the same worker payloads
                     already available inside each expandable step row above. */}
                {taskResponses.length > 0 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowTaskResponses((v) => !v)}
                      className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground"
                      title="Same per-step payloads shown inside the step rows above"
                    >
                      {showTaskResponses ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                      Task Responses ({taskResponses.length})
                      <span className="font-normal normal-case text-muted-foreground/60">— same payloads as the steps above</span>
                    </button>
                    {showTaskResponses && taskResponses.map((entry) => (
                      <div
                        key={`${entry.stepName}-${entry.taskId}`}
                        className="rounded-lg border border-border overflow-hidden"
                      >
                        <div className="flex items-center justify-between px-2.5 py-1.5 bg-muted/30 border-b border-border">
                          <div>
                            <div className="text-[11px] font-semibold text-foreground">{entry.stepName}</div>
                            {entry.taskId !== 'No task id' && (
                              <div className="text-[9px] font-mono text-muted-foreground">{entry.taskId}</div>
                            )}
                          </div>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded border font-medium ${STATUS_PILL[entry.state] || 'bg-muted text-muted-foreground'}`}>
                            {STATUS_LABEL[entry.state] || entry.state}
                          </span>
                        </div>
                        <pre className="text-[10px] font-mono p-2.5 bg-slate-900 text-slate-100 overflow-x-auto whitespace-pre-wrap break-words max-h-48">
                          {formatVariableValue(entry.response)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}

                {/* ── Pipeline Variables Block ─── */}
                {currentRun.variables && Object.keys(currentRun.variables).length > 0 && (
                  <div className="rounded-lg border border-amber-300 overflow-hidden">
                    <div className="px-2.5 py-1.5 bg-amber-50 border-b border-amber-200">
                      <p className="text-[10px] font-semibold text-amber-800">Pipeline Variables</p>
                    </div>
                    <div className="p-2 bg-amber-50/50 space-y-1">
                      {Object.entries(currentRun.variables).map(([name, v]) => (
                        <div key={name}>
                          {v.entity_values ? (
                            <div>
                              <p className="text-[10px] font-medium text-amber-700">{name} (entity-scoped)</p>
                              {Object.entries(v.entity_values).map(([k, val]) => (
                                <div key={k} className="pl-3 flex gap-1.5 text-[10px]">
                                  <span className="font-mono text-amber-600">{k}:</span>
                                  <span className="font-mono text-amber-900">{formatVariableValue(val)}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex gap-1.5 text-[10px]">
                              <span className="font-mono font-medium text-amber-700">{name}</span>
                              {v.type && <span className="text-amber-500">({v.type})</span>}
                              <span className="text-amber-600">=</span>
                              <span className="font-mono text-amber-900 truncate">{formatVariableValue(v.value)}</span>
                              {v.source_step && <span className="text-amber-400 ml-auto shrink-0">← {v.source_step}</span>}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── Error block ──────── */}
                {(currentRun.status === 'failed' || currentRun.status === 'validation_failed') && (currentRun.error || error) && (
                  <div className="p-2 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-md text-[10px] text-red-700">
                    <p className="font-semibold mb-0.5">Error</p>
                    <p>{currentRun.error || error}</p>
                  </div>
                )}

                {/* ── Success block ─────── */}
                {currentRun.status === 'completed' && (
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-md text-[10px]">
                    <p className="font-semibold text-emerald-700 mb-0.5">Run completed successfully</p>
                    {currentRun.quickrun_folder && (
                      <p className="text-emerald-600 font-mono truncate">{currentRun.quickrun_folder}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );

  // Maximized: render the same console as a full-screen modal via a portal so it
  // is anchored to the viewport regardless of any transformed ancestor. The
  // component stays mounted either way, so polling/state are unaffected.
  if (maximized && open) {
    return createPortal(
      <div className="fixed inset-0 z-[100] flex">
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-[1px]"
          onClick={() => setMaximized(false)}
        />
        <div className="relative m-4 flex-1 rounded-xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden">
          {consoleInner}
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div
      className="rounded-xl border border-border bg-card shadow-sm flex flex-col overflow-hidden max-h-full"
      style={{ height: hideToggleBar ? (open ? panelHeight : 0) : (open ? panelHeight : 32), transition: 'height 0.2s ease' }}
    >
      {consoleInner}
    </div>
  );
}
