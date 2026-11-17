import { useState, useMemo, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, CSSProperties } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  ResizableTableHead,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { DeleteConfirmationDialog } from "@/components/ConfirmationDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Play,
  Pause,
  RefreshCw,
  Eye,
  Trash2,
  Clock,
  CheckCircle,
  X,
  XCircle,
  Activity,
  Upload,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  ListChecks,
  ChevronDown,
  ChevronUp,
  Search,
  RotateCcw,
  Eraser,
  Pencil,
  Zap,
  Layers,
  Package,
  AlertTriangle,
  ZoomIn,
  Info,
} from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { describeRetriggerError, sortByPipelineOrder } from "@/lib/retrigger";
import { ActorAttributionCell, ActorAttributionHeader, type ActorAttributionFields } from "@/components/ActorAttributionColumns";

interface Process {
  process_name: string;
  schedule: string;
  next_run: string;
  status: string; // 'Active', 'Paused', etc.
  dag_id: string;
  is_paused?: boolean;
  created_at?: string;
  updated_datetime?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
  never_deployed?: boolean;
  is_registering?: boolean;   // backend still registering the DAG with Airflow
}

interface Job {
  job_name?: string;
  dag_id?: string;
  dag_run_id?: string;
  process_name?: string;
  execution_date: string;
  start_date?: string;
  end_date?: string;
  state: string;
  task_id?: string;
  duration?: string;
}

interface Document {
  document_name: string;
  folder_id: string;
  job_id: string;
  last_successful_stage: string;
  updated_at: string;
  status?: string;
  overall_status?: string;
  [key: string]: any;
}

interface RetriggerDescriptor {
  kind?: string;            // 'entity' | 'step'
  endpoint?: string;        // backend-suggested endpoint
  entity_key?: string;
  step_name?: string;
  override_plane?: string;
  [key: string]: any;
}

interface Task {
  task: string;
  status: string;
  queue: string;
  worker: string;
  request_json: any;
  response_json: any;
  start?: string;
  end?: string;
  try_number?: number;
  dag_id?: string;
  run_id?: string;
  package_id?: string;
  node_semantic?: string;
  step_config?: any;
  attempt?: number;
  error?: string | null;
  note?: string | null;
  step_type?: string;
  task_id?: string | null;
  task_status?: string | null;
  retriggerable?: boolean;
  retrigger?: RetriggerDescriptor | null;
  label?: string;          // owning package label (for the flat Task Details list)
}

interface PackageStageTimeline {
  stage?: string;
  step?: string;
  step_name?: string;
  status?: string;
  attempt?: number;
  started?: string;
  completed?: string;
  error?: string | null;
  [key: string]: any;
}

interface PackageEvent {
  event_type?: string;
  timestamp?: string;
  user?: string;
  description?: string;
  params?: any;
  _raw?: any;          // original event object, for raw-JSON fallback rendering
  [key: string]: any;
}

interface JobDocument {
  package_id?: string;        // shown as Folder ID
  label: string;              // document file name
  package_type?: string;
  overall_status?: string;
  last_step?: string;         // last stage
  step_count?: number;
  failed_step_count?: number;
  error?: string | null;
  updated_at?: string;
  steps?: PackageStageTimeline[];
}

interface JobDocumentsResponse {
  job_id: string;
  documents: JobDocument[];
}

interface TaskDetailsResponse {
  job_id: string;
  tasks: Task[];
}

interface PipelineStage {
  stage_name?: string;
  name?: string;
  stage_type?: string;
  type?: string;
  params?: Record<string, any>;
  frozen_params?: Record<string, any>;
  profile_drift?: boolean;
  config?: Record<string, any>;
  [key: string]: any;
}

interface ArtifactDescriptor {
  handle?: string;
  kind?: string;
  source?: string;
  summary?: string;
  updated_at?: string | null;
  written_after_job?: boolean | null;
  count?: number;
  [key: string]: any;
}

interface ArtifactReadResult {
  descriptor: ArtifactDescriptor;
  content?: any;
  error?: string;
}

interface StageArtifactsView {
  descriptors: ArtifactDescriptor[];
  reads: ArtifactReadResult[];
  error?: string;
}

// Renders a single parameter/info value in a readable format.
// Objects, arrays, and JSON-encoded strings collapse into a pretty-printed,
// expandable block; primitives render inline as before.
function ParamValue({ value }: { value: any }) {
  const [open, setOpen] = useState(false);

  // Attempt to parse JSON-encoded strings so nested config is readable
  let parsed: any = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try { parsed = JSON.parse(trimmed); } catch { parsed = value; }
    }
  }

  const isComplex = parsed !== null && typeof parsed === 'object';
  if (!isComplex) {
    return <span className="text-slate-700 dark:text-slate-300 break-all">{String(value ?? '—')}</span>;
  }

  const isArray = Array.isArray(parsed);
  const count = isArray ? parsed.length : Object.keys(parsed).length;
  const summary = isArray ? `Array (${count})` : `Object (${count} ${count === 1 ? 'key' : 'keys'})`;

  return (
    <div className="w-full min-w-0">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1 text-[11px] font-mono text-violet-600 dark:text-violet-400 hover:underline"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {summary}
      </button>
      {open && (
        <pre className="mt-1 text-[11px] leading-relaxed bg-slate-100 dark:bg-slate-900 rounded p-2 overflow-auto max-h-64 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-pre-wrap break-all">
          {JSON.stringify(parsed, null, 2)}
        </pre>
      )}
    </div>
  );
}

const PARSED_ARTIFACT_FIELDS = [
  'page_number', 'element_id', 'element_type', 'text', 'role', 'bbox',
  'label', 'level', 'reading_order_index',
];
const CHUNK_ARTIFACT_FIELDS = [
  'chunk_id', 'preview', 'chunk_metadata', 'has_embedding', 'embedding_model',
];

function getArtifactRows(content: any, source?: string): any[] | null {
  if (Array.isArray(content)) return content;
  const sourceRows = source === 'blobs'
    ? [content?.files, content?.data?.files]
    : source === 'kg_entities'
      ? [content?.entities, content?.kg_entities, content?.data?.entities]
      : source === 'kg_edges'
        ? [content?.edges, content?.kg_edges, content?.data?.edges]
        : [];
  const candidates = [
    ...sourceRows,
    content?.rows,
    content?.data?.rows,
    content?.items,
    content?.fields,
    content?.data?.fields,
    content?.data,
  ];
  return candidates.find(Array.isArray) || null;
}

function getArtifactErrorMessage(value: any, fallback: string): string {
  const detail = value?.detail ?? value?.message ?? value?.error;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) return detail.map((item) => item?.msg || JSON.stringify(item)).join('; ');
  return fallback;
}

function ArtifactReadPanel({ read }: { read: ArtifactReadResult }) {
  const { descriptor, content, error } = read;
  const rows = content === undefined ? null : getArtifactRows(content, descriptor.source);
  const isChunkContent = descriptor.source === 'chunk'
    || rows?.some((row) => row && Object.prototype.hasOwnProperty.call(row, 'chunk_id'));
  const isParsedContent = descriptor.source?.startsWith('parser_page')
    || descriptor.source === 'textprocessing'
    || rows?.some((row) => row && ('element_id' in row || 'page_number' in row));
  const rowFields = isChunkContent
    ? CHUNK_ARTIFACT_FIELDS
    : isParsedContent
      ? PARSED_ARTIFACT_FIELDS
      : Array.from(new Set((rows || []).flatMap((row) => row && typeof row === 'object' ? Object.keys(row) : [])));
  const extractedFields = descriptor.source === 'package_extracted_fields' && content && typeof content === 'object' && !Array.isArray(content)
    ? content.fields ?? content.record ?? content.data ?? content
    : null;
  const count = content?.total_count
    ?? content?.row_count
    ?? content?.count
    ?? content?.data?.total_count
    ?? content?.data?.row_count
    ?? content?.data?.count
    ?? descriptor.total_count
    ?? descriptor.row_count
    ?? descriptor.count
    ?? rows?.length;
  const unavailable = descriptor.kind === 'unavailable';
  const noReader = descriptor.kind === 'no_reader';

  return (
    <div className={`rounded-md border p-3 ${unavailable || error ? 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20' : noReader ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {descriptor.label || descriptor.kind || 'Artifact'}
        </span>
        {descriptor.source && <Badge variant="secondary" className="text-[10px]">{descriptor.source}</Badge>}
        {descriptor.handle && <code className="max-w-[360px] truncate text-[10px] text-slate-500">{descriptor.handle}</code>}
        {descriptor.kind && <Badge variant="outline" className="text-[10px]">{descriptor.kind}</Badge>}
        {count != null && <Badge variant="secondary" className="text-[10px]">{count} rows</Badge>}
        {descriptor.updated_at && (
          <span className="text-[10px] text-slate-500">Updated {new Date(descriptor.updated_at).toLocaleString()}</span>
        )}
        {descriptor.written_after_job === true && (
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[10px]">Newer than this job</Badge>
        )}
      </div>

      {unavailable ? (
        <p className="mt-2 text-xs text-red-700 dark:text-red-300">
          Could not be read{descriptor.summary ? `: ${descriptor.summary}` : '.'}
        </p>
      ) : noReader ? (
        <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
          No reader is available{descriptor.summary ? ` for ${descriptor.summary}` : ' for this artifact type'}.
        </p>
      ) : error ? (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">Could not be read: {error}</p>
      ) : extractedFields && typeof extractedFields === 'object' && !Array.isArray(extractedFields) ? (
        <div className="mt-2 divide-y divide-slate-100 rounded border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {Object.entries(extractedFields).map(([field, value]) => (
            <div key={field} className="grid grid-cols-[minmax(120px,1fr)_3fr] gap-3 px-2 py-1.5 text-[11px]">
              <span className="font-medium text-slate-600 dark:text-slate-300">{field}</span>
              <ParamValue value={value} />
            </div>
          ))}
        </div>
      ) : rows ? (
        rows.length === 0 ? (
          <p className="mt-2 text-xs italic text-slate-500">No rows returned.</p>
        ) : (
          <div className="mt-2 max-h-72 overflow-auto rounded border border-slate-200 dark:border-slate-700">
            <table className="w-full min-w-[760px] text-left text-[11px]">
              <thead className="sticky top-0 bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300">
                <tr>{rowFields.map((field) => <th key={field} className="px-2 py-1.5 font-semibold">{field}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row?.element_id ?? row?.chunk_id ?? index} className="border-t border-slate-100 align-top dark:border-slate-800">
                    {rowFields.map((field) => (
                      <td key={field} className="max-w-[320px] px-2 py-1.5 text-slate-700 dark:text-slate-300">
                        <ParamValue value={row?.[field]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : content !== undefined ? (
        <div className="mt-2"><ParamValue value={content} /></div>
      ) : descriptor.summary ? (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{descriptor.summary}</p>
      ) : null}
    </div>
  );
}

// Makes a (shadcn/Radix) dialog draggable by its header and recenters on close.
// Returns a `style` to spread on DialogContent and `handleProps` for the header.
// Dragging from interactive elements (buttons/inputs/tabs) is ignored so controls
// keep working. Pointer capture keeps the drag smooth past the handle bounds.
function useDraggableDialog(open: boolean) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; bx: number; by: number } | null>(null);

  useEffect(() => { if (!open) setPos({ x: 0, y: 0 }); }, [open]);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [role="tab"], [data-no-drag]')) return;
    drag.current = { sx: e.clientX, sy: e.clientY, bx: pos.x, by: pos.y };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    setPos({ x: drag.current.bx + (e.clientX - drag.current.sx), y: drag.current.by + (e.clientY - drag.current.sy) });
  };
  const endDrag = (e: ReactPointerEvent) => {
    drag.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  };

  return {
    contentStyle: { transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` } as CSSProperties,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      style: { cursor: 'move', touchAction: 'none' as const },
    },
  };
}

export default function ProcessJobsPage() {
  const [activeTab, setActiveTab] = useState("processes");
  const [pipelineListType, setPipelineListType] = useState<'active' | 'inactive' | 'archived'>('active');
  const [selectedProcessForJobs, setSelectedProcessForJobs] = useState<string | null>(null);
  const [jobsSource, setJobsSource] = useState<'active' | 'archived'>('active');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [processToDelete, setProcessToDelete] = useState<string | null>(null);
  const [deleteBlockedError, setDeleteBlockedError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  
  // Search and sort states for Process table
  const [processSearchTerm, setProcessSearchTerm] = useState("");
  const [processSortColumn, setProcessSortColumn] = useState<string | null>(null);
  const [processSortDirection, setProcessSortDirection] = useState<'asc' | 'desc'>('asc');

  const [columnWidths, setColumnWidths] = useState({
    processName: 220,
    schedule: 180,
    nextRun: 200,
    processActions: 420,
    jobName: 240,
    executionDate: 190,
    jobState: 120,
    jobActions: 280,
    processDocumentName: 220,
    folderId: 200,
    processJobId: 200,
    documentStatus: 130,
    lastStage: 160,
    updatedAt: 180,
    createdBy: 150,
    updatedBy: 150,
    packageExpand: 40,
    packageName: 220,
    packageId: 180,
    packageType: 120,
    packageStatus: 140,
    failures: 90,
    packageActions: 120,
    task: 220,
    taskStatus: 120,
    queue: 140,
    worker: 160,
    startTime: 180,
    endTime: 180,
    duration: 120,
    taskActions: 260,
  });

  const handleColumnResize = (column: keyof typeof columnWidths, width: number) => {
    setColumnWidths((previous) => ({ ...previous, [column]: width }));
  };
  
  // Search and sort states for Jobs table
  const [jobSearchTerm, setJobSearchTerm] = useState("");
  const [jobSortColumn, setJobSortColumn] = useState<string | null>('execution_date');
  const [jobSortDirection, setJobSortDirection] = useState<'asc' | 'desc'>('desc');
  
  // Document modal state
  const [showDocumentsModal, setShowDocumentsModal] = useState(false);
  const [selectedProcessForDocs, setSelectedProcessForDocs] = useState<string | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [processDocsSearchTerm, setProcessDocsSearchTerm] = useState("");
  const [processDocsSortColumn, setProcessDocsSortColumn] = useState<string | null>(null);
  const [processDocsSortDirection, setProcessDocsSortDirection] = useState<'asc' | 'desc'>('asc');
  
  // Job documents modal state
  const [showJobDocumentsModal, setShowJobDocumentsModal] = useState(false);
  const [selectedJobForDocs, setSelectedJobForDocs] = useState<string | null>(null);
  const [jobDocuments, setJobDocuments] = useState<JobDocumentsResponse | null>(null);
  const [jobDocumentsLoading, setJobDocumentsLoading] = useState(false);
  const [jobDocsCurrentPage, setJobDocsCurrentPage] = useState(1);
  const [jobDocsRowsPerPage] = useState(10);
  const [jobDocsSearchTerm, setJobDocsSearchTerm] = useState("");
  const [jobDocsSortColumn, setJobDocsSortColumn] = useState<string | null>(null);
  const [jobDocsSortDirection, setJobDocsSortDirection] = useState<'asc' | 'desc'>('asc');
  
  // Task details modal state
  const [showTaskDetailsModal, setShowTaskDetailsModal] = useState(false);
  const [selectedJobForTasks, setSelectedJobForTasks] = useState<string | null>(null);
  const [taskDetails, setTaskDetails] = useState<TaskDetailsResponse | null>(null);
  const [taskDetailsLoading, setTaskDetailsLoading] = useState(false);
  const [taskCurrentPage, setTaskCurrentPage] = useState(1);
  const [taskRowsPerPage] = useState(10);
  const [expandedTasks, setExpandedTasks] = useState<Set<number>>(new Set());
  const [taskSearchTerm, setTaskSearchTerm] = useState("");
  const [taskSortColumn, setTaskSortColumn] = useState<string | null>(null);
  const [taskSortDirection, setTaskSortDirection] = useState<'asc' | 'desc'>('asc');
  const [clearingTask, setClearingTask] = useState<string | null>(null);
  const [retriggeringTask, setRetriggeringTask] = useState<string | null>(null);
  const [retriggerConfirmTask, setRetriggerConfirmTask] = useState<Task | null>(null);
  const [showEditParamsModal, setShowEditParamsModal] = useState(false);
  const [editParamsTask, setEditParamsTask] = useState<Task | null>(null);
  const [editParamsJson, setEditParamsJson] = useState('');
  const [editParamsError, setEditParamsError] = useState('');
  // Stages modal state
  const [showStagesModal, setShowStagesModal] = useState(false);
  const [selectedProcessForStages, setSelectedProcessForStages] = useState<string | null>(null);
  const [stagesData, setStagesData] = useState<PipelineStage[] | null>(null);
  const [stagesAttribution, setStagesAttribution] = useState<ActorAttributionFields | null>(null);
  const [stagesLoading, setStagesLoading] = useState(false);
  // Delete job state
  const [jobToDelete, setJobToDelete] = useState<Job | null>(null);
  const [deletingJobRun, setDeletingJobRun] = useState(false);
  // Pipeline document summary/filter state
  const [documentsSummary, setDocumentsSummary] = useState<any>(null);
  // Level 2 — expandable package rows
  const [expandedPackages, setExpandedPackages] = useState<Set<number>>(new Set());
  // Pipeline Stages modal — collapsible stage cards
  const [expandedStages, setExpandedStages] = useState<Set<number>>(new Set());
  const toggleStageExpansion = (index: number) => {
    setExpandedStages(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };
  // Level 3 — Inspect modal state
  const [showInspectModal, setShowInspectModal] = useState(false);
  const [inspectPackage, setInspectPackage] = useState<JobDocument | null>(null);
  const [packageStages, setPackageStages] = useState<Task[]>([]);
  const [packageStagesLoading, setPackageStagesLoading] = useState(false);
  // Level 3 — edit params per-stage
  const [editingStageIdx, setEditingStageIdx] = useState<number | null>(null);
  const [editingStageConfig, setEditingStageConfig] = useState('');
  const [editingStageConfigError, setEditingStageConfigError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [retriggerLoadingStage, setRetriggerLoadingStage] = useState<string | null>(null);
  // Level 3 — per-stage output artifacts ([View output])
  const [stageArtifacts, setStageArtifacts] = useState<Record<number, any>>({});
  const [artifactsLoadingStage, setArtifactsLoadingStage] = useState<number | null>(null);
  const [pausedProcesses, setPausedProcesses] = useState<Set<string>>(new Set());
  // Track locally-deleted processes so they are filtered out immediately, before Airflow cleans up
  const [deletedProcessNames, setDeletedProcessNames] = useState<Set<string>>(new Set());
  // Per-process loading states for deploy/run actions (Bug 8 fix)
  const [deployingProcesses, setDeployingProcesses] = useState<Set<string>>(new Set());
  const [runningProcesses, setRunningProcesses] = useState<Set<string>>(new Set());
  // Track processes with in-progress pipeline execution for polling status (Bug 8 fix)
  const [executingProcesses, setExecutingProcesses] = useState<Map<string, string>>(new Map()); // processName -> status message
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Draggable + consistently-sized modals (drag by header, recenter on close)
  const dragPipelineDocs = useDraggableDialog(showDocumentsModal);
  const dragJobDocs = useDraggableDialog(showJobDocumentsModal);
  const dragStages = useDraggableDialog(showStagesModal);
  const dragInspect = useDraggableDialog(showInspectModal);

  // Bug 8 fix: Auto-clear executing process status indicators after 30 seconds
  // The 5-second backend refetchInterval keeps actual data fresh; this just cleans the UI badge
  useEffect(() => {
    if (executingProcesses.size === 0) return;
    const timer = setTimeout(() => {
      setExecutingProcesses(new Map());
    }, 30000);
    return () => clearTimeout(timer);
  }, [executingProcesses]);

  // Map list type to endpoint
  const pipelineListEndpoint = {
    active: API_CONFIG.ENDPOINTS.PIPELINE.ACTIVE_LIST,
    inactive: API_CONFIG.ENDPOINTS.PIPELINE.INACTIVE_LIST,
    archived: API_CONFIG.ENDPOINTS.PIPELINE.ARCHIVED_LIST,
  }[pipelineListType];

  // Fetch processes list following the parser page pattern
  const { data: processes = [], isLoading: processesLoading, error: processesError } = useQuery<Process[]>({
    queryKey: ["processes", pipelineListType],
    queryFn: async () => {
      try {
        const url = buildApiUrl(pipelineListEndpoint);
        console.group(`%c[Pipeline List] API Request`, 'color: #6366f1; font-weight: bold; font-size: 12px');
        console.log('%cEndpoint:', 'font-weight: bold', url);
        console.log('%cMethod:', 'font-weight: bold', 'GET');
        console.log('%cList Type:', 'font-weight: bold', pipelineListType);
        console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
        console.groupEnd();
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });
        
        console.log(`%c[Pipeline List] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error(' Response error text:', errorText);
          throw new Error(`Failed to fetch pipelines: ${response.status} ${response.statusText}`);
        }
        
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
          const responseText = await response.text();
          console.error(' Expected JSON but got:', contentType, 'Response:', responseText.substring(0, 200));
          throw new Error(`Expected JSON response but got ${contentType}`);
        }
        
        const data = await response.json();
        console.log(' Pipeline API Response:', data);
        
        // Handle the API response structure: {total_entries: X, pipelines: [...]}
        let processArray = [];
        
        if (Array.isArray(data)) {
          // If data is directly an array
          processArray = data;
        } else if (data && data.processes && Array.isArray(data.processes)) {
          // If data has processes property (expected format)
          processArray = data.processes;
        } else if (data && data.pipelines && Array.isArray(data.pipelines)) {
          // If data has pipelines property (renamed backend format)
          processArray = data.pipelines;
        } else if (data && typeof data === 'object') {
          // If data is an object but no processes property, try to extract
          console.warn('Unexpected API response format:', data);
          processArray = [];
        } else {
          console.warn('Could not extract process array:', data);
          processArray = [];
        }
        
        console.log(' Extracted pipelines array:', processArray);
        
        // Transform the data to match our interface
        const transformedProcesses = processArray.map((process: any) => ({
          ...process,
          process_name: process.process_name || process.pipeline_name || process.name || '',
          schedule: process.schedule || 'Unknown',
          next_run: process.next_run || '',
          status: process.status || 'Unknown',
          dag_id: process.dag_id || process.process_name || process.pipeline_name || process.name || '',
          is_paused: process.is_paused === true || process.status === 'paused',
          created_at: process.created_at || process.updated_datetime || process.created_datetime || process.creation_date || process.created || '',
          updated_datetime: process.updated_datetime || '',
          never_deployed: !process.dag_id ||
            process.never_deployed === true ||
            process.status === 'draft' ||
            process.status === 'new' ||
            process.status === 'not_deployed',
          // While the just-built DAG is still being registered with Airflow the
          // backend reports status "registering" — Deploy must stay disabled until then.
          is_registering: String(process.status || '').toLowerCase() === 'registering',
        }));
        
        console.log(' Transformed processes:', transformedProcesses);
        
        // Bug 8B fix: If we're fetching the active list, merge back any locally-paused processes
        // that the backend may have already moved to inactive. This prevents paused pipelines
        // from disappearing before the user explicitly stops or redeploys them.
        if (pipelineListType === 'active' && pausedProcesses.size > 0) {
          const existingNames = new Set(transformedProcesses.map((p: Process) => p.process_name));
          const previousData = queryClient.getQueryData<Process[]>(["processes", "active"]);
          if (previousData) {
            for (const prev of previousData) {
              if (pausedProcesses.has(prev.process_name) && !existingNames.has(prev.process_name)) {
                // Re-inject the paused process so it stays visible
                transformedProcesses.push({ ...prev, status: 'Paused', is_paused: true });
                console.log(' Bug 8B: Re-injected paused process into active list:', prev.process_name);
              }
            }
          }
        }
        
        return transformedProcesses;
      } catch (error) {
        console.error(" Process fetch error:", error);
        throw error;
      }
    },
    refetchInterval: 5000, // Refetch every 5 seconds
  });

  // Deploy process mutation
  const deployProcessMutation = useMutation({
    mutationFn: async (processName: string) => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.DEPLOY);
        const requestBody = { dag_id: processName };
        console.group(`%c[Deploy] API Request`, 'color: #0891b2; font-weight: bold; font-size: 12px');
        console.log('%cEndpoint:', 'font-weight: bold', url);
        console.log('%cMethod:', 'font-weight: bold', 'POST');
        console.log('%cProcess:', 'font-weight: bold', processName);
        console.log('%cPayload:', 'font-weight: bold', requestBody);
        console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
        console.groupEnd();
        
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });
        
        console.log(`%c[Deploy] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('[Deploy] Error response:', errorText);
          throw new Error(`Failed to deploy process: ${response.status} ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('%c[Deploy] Success', 'color: #16a34a; font-weight: bold', data);
        return data;
      } catch (error) {
        console.error('[Deploy] Error:', error);
        throw error;
      }
    },
    onMutate: (processName) => {
      // Immediately show loading state and toast (Bug 8 fix)
      setDeployingProcesses(prev => new Set(prev).add(processName));
      toast({
        title: "Pipeline deployment started",
        description: `Deploying pipeline "${processName}"... Please wait.`,
        duration: 4000,
      });
    },
    onSuccess: (_data, processName) => {
      setDeployingProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      setPausedProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      setPipelineListType('active'); // Move to active section after deployment
      // Track as executing for status polling (Bug 8 fix)
      setExecutingProcesses(prev => {
        const m = new Map(prev);
        m.set(processName, 'deploying');
        return m;
      });
      toast({
        title: "Pipeline Deployed",
        description: "The pipeline has been deployed successfully",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["processes"] });
    },
    onError: (error, processName) => {
      setDeployingProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      toast({
        title: "Error",
        description: `Failed to deploy pipeline: ${error.message}`,
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  // Run process mutation (using manual-run endpoint)
  const runProcessMutation = useMutation({
    mutationFn: async (processName: string) => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.MANUAL_RUN);
        const requestBody = { dag_id: processName };
        console.group(`%c[Run] API Request`, 'color: #16a34a; font-weight: bold; font-size: 12px');
        console.log('%cEndpoint:', 'font-weight: bold', url);
        console.log('%cMethod:', 'font-weight: bold', 'POST');
        console.log('%cProcess:', 'font-weight: bold', processName);
        console.log('%cPayload:', 'font-weight: bold', requestBody);
        console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
        console.groupEnd();
        
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });
        
        console.log(`%c[Run] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('[Run] Error response:', errorText);
          throw new Error(`Failed to run pipeline: ${response.status} ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('%c[Run] Success', 'color: #16a34a; font-weight: bold', data);
        return data;
      } catch (error) {
        console.error('[Run] Error:', error);
        throw error;
      }
    },
    onMutate: (processName) => {
      // Immediately show loading state and toast (Bug 8 fix)
      setRunningProcesses(prev => new Set(prev).add(processName));
      toast({
        title: "Pipeline running",
        description: `Pipeline "${processName}" execution started. Polling for status...`,
        duration: 4000,
      });
    },
    onSuccess: (_data, processName) => {
      setRunningProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      // Track as executing for status polling (Bug 8 fix)
      setExecutingProcesses(prev => {
        const m = new Map(prev);
        m.set(processName, 'running');
        return m;
      });
      toast({
        title: "Pipeline Started",
        description: "The pipeline has been started successfully. Monitoring execution...",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["processes"] });
    },
    onError: (error, processName) => {
      setRunningProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      toast({
        title: "Error",
        description: `Failed to run pipeline: ${error.message}`,
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  // Pause process mutation
  const pauseProcessMutation = useMutation({
    mutationFn: async (processName: string) => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.PAUSE);
        const requestBody = { pipeline_name: processName };
        console.group(`%c[Pause] API Request`, 'color: #d97706; font-weight: bold; font-size: 12px');
        console.log('%cEndpoint:', 'font-weight: bold', url);
        console.log('%cMethod:', 'font-weight: bold', 'POST');
        console.log('%cProcess:', 'font-weight: bold', processName);
        console.log('%cPayload:', 'font-weight: bold', requestBody);
        console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
        console.groupEnd();
        
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });
        
        console.log(`%c[Pause] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('[Pause] Error response:', errorText);
          throw new Error(`Failed to pause pipeline: ${response.status} ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('%c[Pause] Success', 'color: #16a34a; font-weight: bold', data);
        return data;
      } catch (error) {
        console.error('[Pause] Error:', error);
        throw error;
      }
    },
    onSuccess: (_data, processName) => {
      setPausedProcesses(prev => new Set(prev).add(processName));
      // Optimistically update the process status in ALL list caches so it stays visible (Bug 8B fix)
      // Keep in active list with paused status
      queryClient.setQueryData<Process[]>(["processes", "active"], (old) =>
        old?.map(p => p.process_name === processName ? { ...p, status: 'Paused', is_paused: true } : p)
      );
      // Remove executing status if it was running
      setExecutingProcesses(prev => {
        const m = new Map(prev);
        m.delete(processName);
        return m;
      });
      toast({
        title: "Pipeline Paused",
        description: "The pipeline has been paused successfully. Click Deploy to reactivate.",
        duration: 3000,
      });
      // Do NOT invalidate queries here to prevent refetch from removing the paused pipeline
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to pause pipeline: ${error.message}`,
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  // Delete process mutation
  const deleteProcessMutation = useMutation({
    mutationFn: async (processName: string) => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.DELETE);
        const requestBody = { dag_id: processName };
        console.group(`%c[Delete] API Request`, 'color: #dc2626; font-weight: bold; font-size: 12px');
        console.log('%cEndpoint:', 'font-weight: bold', url);
        console.log('%cMethod:', 'font-weight: bold', 'POST');
        console.log('%cProcess:', 'font-weight: bold', processName);
        console.log('%cPayload:', 'font-weight: bold', requestBody);
        console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
        console.groupEnd();
        
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });
        
        console.log(`%c[Delete] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('[Delete] Error response:', errorText);
          
          // If DAG file not found (404), treat as already removed — not a fatal error
          if (response.status === 404) {
            console.log('ℹ️ DAG file not found — pipeline already removed from Airflow');
            return { status: 'success', message: 'Pipeline already removed from Airflow' };
          }

          // If 409, extract user-friendly message from Airflow response
          if (response.status === 409) {
            let userMessage = "There are active jobs for this pipeline. Please wait for jobs to complete or delete them before removing the pipeline.";
            try {
              const errorData = JSON.parse(errorText);
              if (errorData.details) {
                const details = typeof errorData.details === 'string' ? JSON.parse(errorData.details) : errorData.details;
                if (details.detail) userMessage = details.detail;
              }
            } catch { /* keep default message */ }
            throw new Error(`ACTIVE_JOBS:${userMessage}`);
          }
          
          throw new Error(`Failed to delete pipeline: ${response.status} ${response.statusText}`);
        }
        
        // Handle response - some backends may return non-JSON
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await response.json();
          console.log('%c[Delete] Success', 'color: #16a34a; font-weight: bold', data);
          return data;
        } else {
          // Non-JSON response (e.g., HTML) - if status is OK, treat as success
          const text = await response.text().catch(() => '');
          console.log('%c[Delete] Success (non-JSON response):', 'color: #16a34a; font-weight: bold', text.substring(0, 100));
          return { status: 'success', message: 'Pipeline deleted' };
        }
      } catch (error) {
        console.error('[Delete] Error:', error);
        throw error;
      }
    },
    onSuccess: (_data, processName) => {
      // Clean up all tracked states for the deleted pipeline
      setPausedProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      setExecutingProcesses(prev => { const m = new Map(prev); m.delete(processName); return m; });
      setDeployingProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });
      setRunningProcesses(prev => { const s = new Set(prev); s.delete(processName); return s; });

      // Immediately hide the deleted pipeline from the UI — Airflow may take 30-60s to clean up,
      // so without this the pipeline reappears on the next 5-second refetch.
      setDeletedProcessNames(prev => new Set(prev).add(processName));

      // Remove from all query caches immediately so it's gone right away
      (['active', 'inactive', 'archived'] as const).forEach(listType => {
        queryClient.setQueryData<Process[]>(["processes", listType], (old) =>
          old?.filter(p => p.process_name !== processName && p.dag_id !== processName)
        );
      });

      setPipelineListType('archived'); // Move to archived section after deletion
      toast({
        title: "Pipeline Deleted",
        description: "The pipeline has been deleted successfully",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["processes"] });
      setProcessToDelete(null);
    },
    onError: (error) => {
      if (error.message.startsWith('ACTIVE_JOBS:')) {
        setDeleteBlockedError(error.message.replace('ACTIVE_JOBS:', ''));
      } else {
        toast({
          title: "Error",
          description: `Failed to delete pipeline: ${error.message}`,
          variant: "destructive",
          duration: 3000,
        });
      }
    },
  });

  // Fetch jobs for a specific process
  const fetchJobsForProcess = async (processName: string) => {
    setJobsSource('active');
    setJobsLoading(true);
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.JOBS.GET}?dag_id=${encodeURIComponent(processName)}`);
      console.group(`%c[Show Jobs] API Request`, 'color: #2563eb; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cMethod:', 'font-weight: bold', 'GET');
      console.log('%cProcess:', 'font-weight: bold', processName);
      console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
      console.groupEnd();
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      console.log(`%c[Show Jobs] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(' Jobs error response:', errorText);
        throw new Error(`Failed to fetch jobs: ${response.status} ${response.statusText}`);
      }
      
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        const responseText = await response.text();
        console.error(' Expected JSON but got:', contentType, 'Response:', responseText.substring(0, 200));
        throw new Error(`Expected JSON response but got ${contentType}`);
      }
      
      const jobsData = await response.json();
      console.group(`%c[Show Jobs] Response Data`, 'color: #2563eb; font-weight: bold');
      console.log('%cRaw response:', 'font-weight: bold', jobsData);
      
      // Handle response format: extract dag_runs specifically
      let jobsArray = [];
      
      if (Array.isArray(jobsData)) {
        // If response is directly an array
        jobsArray = jobsData;
        console.log('%cFormat:', 'font-weight: bold', 'Direct array');
      } else if (jobsData && jobsData.dag_runs && Array.isArray(jobsData.dag_runs)) {
        // If response has dag_runs property (expected format from the API)
        jobsArray = jobsData.dag_runs;
        console.log('%cFormat:', 'font-weight: bold', 'Wrapped in dag_runs');
      } else if (jobsData && jobsData.jobs && Array.isArray(jobsData.jobs)) {
        // Fallback: if response has jobs property
        jobsArray = jobsData.jobs;
        console.log('%cFormat:', 'font-weight: bold', 'Wrapped in jobs');
      } else {
        // Unknown format, log for debugging
        console.warn('%cFormat:', 'font-weight: bold; color: #f59e0b', 'Unexpected format', jobsData);
        jobsArray = [];
      }
      console.log('%cJobs count:', 'font-weight: bold', jobsArray.length);
      console.groupEnd();
      
      setJobs(jobsArray);
      setSelectedProcessForJobs(processName);
      setActiveTab("jobs");
      return true;
    } catch (error) {
      console.error(`%c[Show Jobs] Error`, 'color: #dc2626; font-weight: bold', error);
      toast({
        title: "Error",
        description: `Failed to fetch jobs: ${error instanceof Error ? error.message : "Unknown error"}`,
        variant: "destructive",
        duration: 3000,
      });
      return false;
    } finally {
      setJobsLoading(false);
    }
  };

  // Fetch archived jobs for a specific process
  const fetchArchivedJobsForProcess = async (processName: string) => {
    setJobsSource('archived');
    setJobsLoading(true);
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.JOBS.GET_ARCHIVED}?dag_id=${encodeURIComponent(processName)}`);
      console.group(`%c[Show Archived Jobs] API Request`, 'color: #7c3aed; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cMethod:', 'font-weight: bold', 'GET');
      console.log('%cProcess:', 'font-weight: bold', processName);
      console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
      console.groupEnd();
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      console.log(`%c[Show Archived Jobs] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(' Archived jobs error response:', errorText);
        throw new Error(`Failed to fetch archived jobs: ${response.status} ${response.statusText}`);
      }
      
      const jobsData = await response.json();
      console.group(`%c[Show Archived Jobs] Response Data`, 'color: #7c3aed; font-weight: bold');
      console.log('%cRaw response:', 'font-weight: bold', jobsData);
      
      let jobsArray = [];
      
      if (Array.isArray(jobsData)) {
        jobsArray = jobsData;
        console.log('%cFormat:', 'font-weight: bold', 'Direct array');
      } else if (jobsData && jobsData.dag_runs && Array.isArray(jobsData.dag_runs)) {
        jobsArray = jobsData.dag_runs;
        console.log('%cFormat:', 'font-weight: bold', 'Wrapped in dag_runs');
      } else if (jobsData && jobsData.jobs && Array.isArray(jobsData.jobs)) {
        jobsArray = jobsData.jobs;
        console.log('%cFormat:', 'font-weight: bold', 'Wrapped in jobs');
      } else {
        console.warn('%cFormat:', 'font-weight: bold; color: #f59e0b', 'Unexpected format', jobsData);
        jobsArray = [];
      }
      console.log('%cJobs count:', 'font-weight: bold', jobsArray.length);
      console.groupEnd();
      
      setJobs(jobsArray);
      setSelectedProcessForJobs(processName);
      setActiveTab("jobs");
      return true;
    } catch (error) {
      console.error(`%c[Show Archived Jobs] Error`, 'color: #dc2626; font-weight: bold', error);
      toast({
        title: "Error",
        description: `Failed to fetch archived jobs: ${error instanceof Error ? error.message : "Unknown error"}`,
        variant: "destructive",
        duration: 3000,
      });
      return false;
    } finally {
      setJobsLoading(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (activeTab === 'jobs') {
        if (!selectedProcessForJobs) return;
        const refreshed = jobsSource === 'archived'
          ? await fetchArchivedJobsForProcess(selectedProcessForJobs)
          : await fetchJobsForProcess(selectedProcessForJobs);
        if (!refreshed) return;
      } else {
        await queryClient.invalidateQueries(
          { queryKey: ["processes", pipelineListType] },
          { throwOnError: true },
        );
      }

      toast({
        title: 'Data refreshed',
        description: activeTab === 'jobs' ? 'The job list is up to date.' : 'The pipeline list is up to date.',
      });
    } catch (error) {
      toast({
        title: 'Refresh failed',
        description: error instanceof Error ? error.message : 'Could not refresh data. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  // Fetch documents for a specific process
  const fetchDocumentsForProcess = async (processName: string) => {
    setDocumentsLoading(true);
    setSelectedProcessForDocs(processName);
    setShowDocumentsModal(true);
    setCurrentPage(1);
    
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.DOCUMENT_DETAILS);
      console.group(`%c[View Documents] API Request`, 'color: #059669; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cMethod:', 'font-weight: bold', 'POST');
      console.log('%cProcess:', 'font-weight: bold', processName);
      console.log('%cPayload:', 'font-weight: bold', { process_name: processName });
      console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
      console.groupEnd();
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          process_name: processName
        }),
      });
      
      console.log(`%c[View Documents] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('[View Documents] Error response:', errorText);
        throw new Error(`Failed to fetch documents: ${response.status} ${response.statusText}`);
      }
      
      const documentsData = await response.json();
      console.group(`%c[View Documents] Response Data`, 'color: #059669; font-weight: bold');
      console.log('%cRaw response:', 'font-weight: bold', documentsData);
      
      let documentsArray = [];
      
      if (documentsData && documentsData.status === 'success' && Array.isArray(documentsData.documents)) {
        documentsArray = documentsData.documents;
        console.log('%cFormat:', 'font-weight: bold', 'Wrapped in documents (status: success)');
      } else if (Array.isArray(documentsData)) {
        documentsArray = documentsData;
        console.log('%cFormat:', 'font-weight: bold', 'Direct array');
      } else {
        console.warn('%cFormat:', 'font-weight: bold; color: #f59e0b', 'Unexpected format', documentsData);
        documentsArray = [];
      }
      console.log('%cDocuments count:', 'font-weight: bold', documentsArray.length);
      console.groupEnd();
      
      setDocuments(documentsArray);
      setDocumentsSummary(documentsData?.summary || null);
    } catch (error) {
      console.error(`%c[View Documents] Error`, 'color: #dc2626; font-weight: bold', error);
      toast({
        title: "Error",
        description: `Failed to fetch documents: ${error instanceof Error ? error.message : "Unknown error"}`,
        variant: "destructive",
        duration: 3000,
      });
      setDocuments([]);
      setDocumentsSummary(null);
    } finally {
      setDocumentsLoading(false);
    }
  };

  // Fetch documents for a specific job
  const fetchJobDocuments = async (jobId: string) => {
    setJobDocumentsLoading(true);
    setSelectedJobForDocs(jobId);
    setShowJobDocumentsModal(true);
    setJobDocsCurrentPage(1);
    
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.DOCUMENT_DETAILS);
      console.group(`%c[Job Documents] API Request`, 'color: #d97706; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cMethod:', 'font-weight: bold', 'POST');
      console.log('%cJob ID:', 'font-weight: bold', jobId);
      console.log('%cPayload:', 'font-weight: bold', { job_id: jobId });
      console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
      console.groupEnd();
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dag_id: selectedProcessForJobs || '',
          job_id: jobId,
        }),
      });
      
      console.log(`%c[Job Documents] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(' Job documents error response:', errorText);
        throw new Error(`Failed to fetch job documents: ${response.status} ${response.statusText}`);
      }
      
      const data = await response.json();
      console.group(`%c[Job Documents] Response Data`, 'color: #d97706; font-weight: bold');
      console.log('%cRaw response:', 'font-weight: bold', data);
      
      // API returns { job_id, packages: [...] }
      let docsArray: JobDocument[] = [];
      if (data && Array.isArray(data.packages)) {
        docsArray = data.packages;
        console.log('%cFormat:', 'font-weight: bold', 'packages[]', docsArray.length);
      } else if (Array.isArray(data)) {
        docsArray = data;
        console.log('%cFormat:', 'font-weight: bold', 'Direct array', data.length);
      } else if (data && Array.isArray(data.documents)) {
        docsArray = data.documents;
        console.log('%cFormat:', 'font-weight: bold', 'documents[]', docsArray.length);
      } else {
        console.warn('%cFormat:', 'font-weight: bold; color: #f59e0b', 'Unexpected format', data);
      }
      console.log('%cDocuments count:', 'font-weight: bold', docsArray.length);
      console.groupEnd();
      setJobDocuments({ job_id: data?.job_id || jobId, documents: docsArray });
    } catch (error) {
      console.error(`%c[Job Documents] Error`, 'color: #dc2626; font-weight: bold', error);
      toast({
        title: "Error",
        description: `Failed to fetch job documents: ${error instanceof Error ? error.message : "Unknown error"}`,
        variant: "destructive",
        duration: 3000,
      });
      setJobDocuments(null);
    } finally {
      setJobDocumentsLoading(false);
    }
  };

  // Fetch stages for a specific pipeline
  const fetchStagesForProcess = async (dagId: string) => {
    setStagesLoading(true);
    setSelectedProcessForStages(dagId);
    setShowStagesModal(true);
    setStagesData(null);
    setStagesAttribution(null);
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PIPELINE.STAGES}/${encodeURIComponent(dagId)}/stages`);
      console.group(`%c[Stages] API Request`, 'color: #7c3aed; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cDAG ID:', 'font-weight: bold', dagId);
      console.groupEnd();

      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[Stages] Error response:', errorText);
        throw new Error(`Failed to fetch stages: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log('[Stages] Response:', data);

      const attribution = Array.isArray(data)
        ? data.find((stage: any) => stage?.created_by !== undefined || stage?.updated_by !== undefined || stage?.created_by_name !== undefined || stage?.updated_by_name !== undefined)
        : data?.pipeline || data?.deployment || data?.metadata || data;
      setStagesAttribution(attribution ? {
        created_by: attribution.created_by ?? null,
        updated_by: attribution.updated_by ?? null,
        created_by_name: attribution.created_by_name ?? null,
        updated_by_name: attribution.updated_by_name ?? null,
      } : null);

      let stagesArray: PipelineStage[] = [];
      if (Array.isArray(data)) {
        stagesArray = data;
      } else if (data && Array.isArray(data.stages)) {
        stagesArray = data.stages;
      } else if (data && Array.isArray(data.steps)) {
        stagesArray = data.steps;
      } else {
        console.warn('[Stages] Unexpected format:', data);
      }
      setStagesData(stagesArray);
      // Expand the first stage by default; the rest start collapsed
      setExpandedStages(new Set(stagesArray.length > 0 ? [0] : []));
    } catch (error) {
      console.error('[Stages] Error:', error);
      toast({
        title: 'Error',
        description: `Failed to fetch pipeline stages: ${error instanceof Error ? error.message : 'Unknown error'}`,
        variant: 'destructive',
        duration: 3000,
      });
      setStagesData([]);
    } finally {
      setStagesLoading(false);
    }
  };

  // Delete a job run
  const deleteJobRun = async () => {
    if (!jobToDelete || !selectedProcessForJobs) return;
    setDeletingJobRun(true);
    const dagRunId = jobToDelete.dag_run_id || jobToDelete.job_name || '';
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.DELETE_JOB);
      console.group(`%c[Delete Job] API Request`, 'color: #dc2626; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cPayload:', 'font-weight: bold', { dag_id: selectedProcessForJobs, dag_run_id: dagRunId });
      console.groupEnd();

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dag_id: selectedProcessForJobs, dag_run_id: dagRunId }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Error ${response.status}`);

      toast({ title: 'Job Deleted', description: `Job run "${dagRunId}" has been deleted successfully.`, duration: 4000 });
      setJobs(prev => prev.filter(j => (j.dag_run_id || j.job_name) !== dagRunId));
    } catch (err: any) {
      toast({ title: 'Delete Failed', description: err.message || 'Failed to delete job run.', variant: 'destructive' });
    } finally {
      setDeletingJobRun(false);
      setJobToDelete(null);
    }
  };

  // Level 2 — toggle package row expansion
  const togglePackageExpansion = (index: number) => {
    setExpandedPackages(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  // Normalize a raw stage object from ANY source (document-trace, task-details,
  // or the Level 2 timeline) into the Task shape the Inspect modal renders.
  // Backend field names vary across endpoints, so probe all known aliases.
  const firstDefined = (obj: any, keys: string[]): any => {
    for (const k of keys) {
      if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return undefined;
  };
  // Normalize one step. task-details nests the worker payloads under `step.task`,
  // the resolved step config under `step.params`, and the step identity under
  // `step.step_name` (note: `node_semantic` is the executor kind, e.g. "worker",
  // NOT the step id). Timeline/trace shapes are covered via the alias lists.
  const normalizeStage = (raw: any, packageId: string): Task => {
    const t = (raw && raw.task) || {};
    return {
      // step_name is the real identifier used for retrigger; fall back to other aliases.
      task: firstDefined(raw, ['step_name', 'step', 'stage', 'task', 'task_type', 'name']) || '',
      node_semantic: firstDefined(raw, ['node_semantic']),
      step_type: firstDefined(raw, ['step_type', 'type']),
      status: firstDefined(raw, ['status', 'state']) || '',
      attempt: firstDefined(raw, ['attempt', 'try_number', 'attempts']),
      try_number: firstDefined(raw, ['try_number']),
      start: firstDefined(raw, ['started_at', 'started', 'start', 'start_date', 'start_time']),
      end: firstDefined(raw, ['completed_at', 'completed', 'end', 'end_date', 'end_time', 'finished_at']),
      // A step can read `failed` with a `note` (in its result summary) when it never
      // ran because the scheduler could not schedule it (e.g. pipeline paused).
      note: firstDefined(raw, ['note']) ?? firstDefined(raw.result_summary, ['note'])
        ?? firstDefined(t.response_json, ['note']) ?? null,
      error: firstDefined(raw, ['error', 'error_message', 'exception'])
        ?? firstDefined(t, ['error'])
        ?? firstDefined(t.response_json, ['error_message'])
        ?? null,
      // Worker request/response live under step.task; fall back to top-level aliases.
      request_json: firstDefined(t, ['request_json', 'request', 'payload'])
        ?? firstDefined(raw, ['request_json', 'request', 'payload', 'input', 'input_payload']) ?? null,
      response_json: firstDefined(t, ['response_json', 'response', 'result', 'output'])
        ?? firstDefined(raw, ['response_json', 'response', 'result', 'output', 'output_payload', 'reserved']) ?? null,
      // Editable step config: resolved params, else the request's step_config.
      step_config: firstDefined(raw, ['params', 'step_config', 'config'])
        ?? firstDefined(t.request_json, ['step_config']) ?? null,
      queue: firstDefined(t, ['queue', 'queue_name']) ?? firstDefined(raw, ['queue', 'queue_name']) ?? '',
      worker: firstDefined(t, ['worker', 'worker_name']) ?? firstDefined(raw, ['worker', 'worker_name']) ?? '',
      task_id: firstDefined(t, ['task_id']),
      task_status: firstDefined(t, ['task_status']),
      retriggerable: firstDefined(raw, ['retriggerable']),
      retrigger: firstDefined(raw, ['retrigger']) ?? null,
      package_id: packageId,
    };
  };

  // Find the matching package object in a task-details payload.
  const findPackage = (data: any, packageId: string): any => {
    if (!data || !Array.isArray(data.packages)) return null;
    if (packageId) {
      const match = data.packages.find((p: any) => p.package_id === packageId || p.folder_id === packageId);
      if (match) return match;
    }
    return data.packages[0] || null;
  };

  // Pull a stage array out of an arbitrary trace/task-details payload shape.
  const extractStages = (data: any, packageId: string): any[] => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    // Per-package payload: { packages: [ { package_id, steps } ] } — the deployed shape.
    const pkg = findPackage(data, packageId);
    if (pkg) return pkg.steps || pkg.trace || pkg.tasks || pkg.stages || [];
    if (Array.isArray(data.steps)) return data.steps;
    if (Array.isArray(data.trace)) return data.trace;
    if (Array.isArray(data.tasks)) return data.tasks;
    if (Array.isArray(data.stages)) return data.stages;
    const single = data.document || data.package;
    if (single) return single.steps || single.trace || single.tasks || single.stages || [];
    return [];
  };

  // Level 3 — fetch/refresh stages for the given package doc (shared by open + refresh button).
  const fetchInspectStages = async (doc: JobDocument) => {
    const dagId = selectedProcessForJobs || '';
    const jobId = selectedJobForDocs || '';
    const packageId = doc.package_id || '';

    const timelineStages: Task[] = Array.isArray(doc.steps)
      ? doc.steps.map(s => normalizeStage(s, packageId))
      : [];

    if (!dagId || !jobId || !packageId) {
      setPackageStages(timelineStages);
      return;
    }

    setPackageStagesLoading(true);
    try {
      let stagesArr: any[] = [];

      // 1) Primary — task-details
      try {
        const tdUrl = buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.TASK_DETAILS);
        const tdRes = await fetch(tdUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dag_id: dagId, job_id: jobId, package_id: packageId }),
        });
        if (tdRes.ok) stagesArr = extractStages(await tdRes.json(), packageId);
      } catch { /* fall through */ }

      // 2) Fallback — document-trace
      if (stagesArr.length === 0) {
        try {
          const traceUrl = buildApiUrl(
            `${API_CONFIG.ENDPOINTS.JOBS.DOCUMENT_TRACE}/${encodeURIComponent(dagId)}/${encodeURIComponent(jobId)}/${encodeURIComponent(packageId)}`
          );
          const traceRes = await fetch(traceUrl, { method: 'GET', headers: { 'Content-Type': 'application/json' } });
          if (traceRes.ok) stagesArr = extractStages(await traceRes.json(), packageId);
        } catch { /* fall through */ }
      }

      const normalized = stagesArr.map(s => normalizeStage(s, packageId));
      setPackageStages(normalized.length > 0 ? normalized : timelineStages);
    } catch (err: any) {
      setPackageStages(timelineStages);
      if (timelineStages.length === 0) {
        toast({ title: 'Error', description: `Failed to load stages: ${err.message}`, variant: 'destructive' });
      }
    } finally {
      setPackageStagesLoading(false);
    }
  };

  const openInspectModal = (doc: JobDocument) => {
    setInspectPackage(doc);
    setShowInspectModal(true);
    setPackageStages([]);
    setEditingStageIdx(null);
    setPreviewResult(null);
    setStageArtifacts({});
    fetchInspectStages(doc);
  };

  // Level 3 — [View output]: resolve + display artifacts for one package step
  const fetchStageArtifacts = async (stage: Task, si: number) => {
    // Toggle off if already loaded
    if (stageArtifacts[si] !== undefined) {
      setStageArtifacts(prev => { const n = { ...prev }; delete n[si]; return n; });
      return;
    }
    const jobId = selectedJobForDocs || '';
    const packageId = inspectPackage?.package_id || '';
    const stepName = stage.task || stage.node_semantic || '';
    if (!jobId || !packageId || !stepName) {
      toast({ title: 'Cannot load output', description: 'Missing job, package, or step identifier for this stage.', variant: 'destructive' });
      return;
    }
    setArtifactsLoadingStage(si);
    try {
      const artifactsUrl = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.JOBS.ARTIFACTS_BASE}/${encodeURIComponent(jobId)}/package/${encodeURIComponent(packageId)}/step/${encodeURIComponent(stepName)}/artifacts`
      );
      const response = await fetch(artifactsUrl, { method: 'GET', headers: { Accept: 'application/json' } });
      const responseText = await response.text();
      let data: any;
      try { data = responseText ? JSON.parse(responseText) : {}; } catch { data = { message: responseText }; }
      if (!response.ok) {
        throw new Error(getArtifactErrorMessage(data, `Artifact list request failed (${response.status})`));
      }

      const descriptors: ArtifactDescriptor[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.artifacts)
          ? data.artifacts
          : Array.isArray(data?.descriptors)
            ? data.descriptors
            : [];

      const reads: ArtifactReadResult[] = await Promise.all(descriptors.map(async (descriptor) => {
        if (descriptor.kind === 'unavailable' || descriptor.kind === 'no_reader') return { descriptor };
        if (typeof descriptor.handle !== 'string' || descriptor.handle.length === 0) {
          return { descriptor, error: 'Artifact descriptor did not include a handle.' };
        }

        try {
          const contentUrl = new URL(
            buildApiUrl(`${API_CONFIG.ENDPOINTS.JOBS.ARTIFACTS_BASE}/${encodeURIComponent(jobId)}/package/${encodeURIComponent(packageId)}/step/${encodeURIComponent(stepName)}/artifact`),
            window.location.origin,
          );
          contentUrl.searchParams.set('handle', descriptor.handle);
          const contentResponse = await fetch(contentUrl.toString(), {
            method: 'GET',
            headers: { Accept: 'application/json' },
          });
          const contentText = await contentResponse.text();
          let content: any;
          try { content = contentText ? JSON.parse(contentText) : {}; } catch { content = contentText; }

          if (!contentResponse.ok) {
            throw new Error(getArtifactErrorMessage(content, `Artifact request failed (${contentResponse.status})`));
          }
          if (content && typeof content === 'object' && content.error) {
            throw new Error(getArtifactErrorMessage(content, 'Artifact could not be read.'));
          }
          return { descriptor, content };
        } catch (error: any) {
          return { descriptor, error: error?.message || 'Artifact could not be read.' };
        }
      }));

      setStageArtifacts(prev => ({ ...prev, [si]: { descriptors, reads } as StageArtifactsView }));
    } catch (err: any) {
      setStageArtifacts(prev => ({
        ...prev,
        [si]: { descriptors: [], reads: [], error: err.message || 'Could not resolve artifacts.' } as StageArtifactsView,
      }));
      toast({ title: 'Failed to load output', description: err.message || 'Could not resolve artifacts.', variant: 'destructive' });
    } finally {
      setArtifactsLoadingStage(null);
    }
  };

  // Level 3 — the request behind both Preview and Retrigger. Honors the per-step
  // `retrigger` descriptor from task-details (entity-step vs step); falls back to
  // resume-package when no descriptor is present. Preview sends the SAME request
  // with `dry_run: true`, so it previews exactly what Retrigger will do.
  // All three routes re-run the step AND every step downstream of it.
  const buildRetriggerRequest = (
    stage: Task, fromStep: string, configOverrides: any, dryRun: boolean,
  ): { url: string; payload: Record<string, any> } | null => {
    if (!inspectPackage?.package_id || !selectedProcessForJobs || !selectedJobForDocs) return null;
    const dagId = selectedProcessForJobs;
    const jobId = selectedJobForDocs;
    const packageId = inspectPackage.package_id;
    const r = stage.retrigger;
    if (r && r.kind === 'entity') {
      return {
        url: buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.RETRIGGER_ENTITY_STEP),
        payload: {
          dag_id: dagId,
          run_id: jobId,
          job_id: jobId,
          step_name: r.step_name || fromStep,
          entity_key: r.entity_key || packageId,
          override_plane: r.override_plane,
          config_overrides: configOverrides || {},
          params: configOverrides || {},
          dry_run: dryRun,
        },
      };
    }
    if (r) {
      return {
        url: buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.RETRIGGER_STEP),
        payload: {
          dag_id: dagId,
          run_id: jobId,
          job_id: jobId,
          step_name: r.step_name || fromStep,
          params: configOverrides || {},
          config_overrides: configOverrides || {},
          dry_run: dryRun,
        },
      };
    }
    return {
      url: buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.RESUME_PACKAGE),
      payload: {
        dag_id: dagId,
        // The backend requires run_id (422 without it); job_id is kept for the
        // BFF route, which checks for it.
        run_id: jobId,
        job_id: jobId,
        package_id: packageId,
        from_step: fromStep,
        config_overrides: configOverrides || {},
        dry_run: dryRun,
      },
    };
  };

  // Level 3 — Preview (dry-run): show which steps would re-run if retriggered from here.
  // Shows a local list (this step + everything below it) at once, then replaces it
  // with the backend's dry-run answer, including a refusal when the backend would
  // refuse the real retrigger (e.g. nothing_to_recover, step_running).
  const previewRetrigger = async (stage: Task, fromStep: string, configOverrides: any, index: number) => {
    const req = buildRetriggerRequest(stage, fromStep, configOverrides, true);
    if (!req) {
      toast({ title: 'Preview unavailable', description: 'Missing pipeline, job, or package context.', variant: 'destructive' });
      return;
    }
    const localAffected = packageStages
      .slice(index)
      .map(s => s.task || s.node_semantic || '')
      .filter(Boolean);
    setPreviewLoading(true);
    setPreviewResult({ affected_steps: localAffected, note: 'This step and the steps below it will re-run.' });
    try {
      const response = await fetch(req.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.payload),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(data?.affected_steps)) {
        setPreviewResult({
          ...data,
          affected_steps: sortByPipelineOrder(data.affected_steps, packageStages.map(s => s.task || s.node_semantic || '')),
          note: data.message,
        });
      } else if (response.status === 409 || response.status === 502) {
        const { reason, message } = describeRetriggerError(data, response.status);
        setPreviewResult({ refused: true, reason, note: message });
      }
      // Any other answer keeps the local preview — the user still gets a
      // meaningful "what will re-run" answer in the modal.
    } catch {
      /* keep the local preview */
    } finally {
      setPreviewLoading(false);
    }
  };

  // Level 3 — actual retrigger: the same request as the preview, without dry_run.
  const retriggerStage = async (stage: Task, fromStep: string, configOverrides: any) => {
    const req = buildRetriggerRequest(stage, fromStep, configOverrides, false);
    if (!req) {
      toast({ title: 'Retrigger unavailable', description: 'Missing pipeline, job, or package context.', variant: 'destructive' });
      return;
    }
    setRetriggerLoadingStage(fromStep);
    try {
      const response = await fetch(req.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(describeRetriggerError(data, response.status).message);
      const queued = Array.isArray(data.queued_behind) && data.queued_behind.length > 0
        ? ` It will wait for ${data.queued_behind.length} other active run(s) of this pipeline.`
        : '';
      // Status is now "scheduled": tasks are created when the scheduler re-runs
      // the step a moment later, so task_id(s) are empty here.
      toast({
        title: 'Retrigger scheduled',
        description: `${data.message || `Step "${fromStep}" and the steps after it will re-run.`}${queued} Refresh in a moment to see the new tasks.`,
        duration: 6000,
      });
      setEditingStageIdx(null);
      setPreviewResult(null);
      // Refresh the package stages and audit history so the new attempt shows.
      if (inspectPackage) openInspectModal(inspectPackage);
    } catch (err: any) {
      toast({ title: 'Retrigger Failed', description: err.message || 'Retrigger request failed.', variant: 'destructive' });
    } finally {
      setRetriggerLoadingStage(null);
    }
  };

  // Fetch task details for a specific job
  const fetchTaskDetails = async (jobId: string) => {
    setTaskDetailsLoading(true);
    setSelectedJobForTasks(jobId);
    setShowTaskDetailsModal(true);
    setTaskCurrentPage(1);
    setExpandedTasks(new Set()); // Reset expanded state
    
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.TASK_DETAILS);
      console.group(`%c[Task Details] API Request`, 'color: #be185d; font-weight: bold; font-size: 12px');
      console.log('%cEndpoint:', 'font-weight: bold', url);
      console.log('%cMethod:', 'font-weight: bold', 'POST');
      console.log('%cJob ID:', 'font-weight: bold', jobId);
      console.log('%cPayload:', 'font-weight: bold', { dag_id: selectedProcessForJobs || '', job_id: jobId });
      console.log('%cTriggered at:', 'font-weight: bold', new Date().toISOString());
      console.groupEnd();

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dag_id: selectedProcessForJobs || '',
          job_id: jobId,
        }),
      });
      
      console.log(`%c[Task Details] Response: ${response.status} ${response.statusText}`, response.ok ? 'color: #16a34a; font-weight: bold' : 'color: #dc2626; font-weight: bold');
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(' Task details error response:', errorText);
        throw new Error(`Failed to fetch task details: ${response.status} ${response.statusText}`);
      }
      
      const data = await response.json();
      console.group(`%c[Task Details] Response Data`, 'color: #be185d; font-weight: bold');
      console.log('%cRaw response:', 'font-weight: bold', data);

      // Deployed shape: { job_id, packages: [ { package_id, label, steps: [...] } ] }.
      // Flatten every package's steps into a single task list, tagging each with its
      // owning package so the table can show which document the step belongs to.
      let tasks: Task[] = [];
      if (data && Array.isArray(data.packages)) {
        tasks = data.packages.flatMap((pkg: any) =>
          (Array.isArray(pkg.steps) ? pkg.steps : []).map((step: any) => ({
            ...normalizeStage(step, pkg.package_id),
            label: pkg.label,
          }))
        );
        console.log('%cFormat:', 'font-weight: bold', 'packages[].steps[]', tasks.length);
      } else if (data && Array.isArray(data.tasks)) {
        // Backward-compat with the older flat {job_id, tasks} shape.
        tasks = data.tasks;
        console.log('%cFormat:', 'font-weight: bold', 'Legacy {job_id, tasks}', tasks.length);
      } else {
        console.warn('%cFormat:', 'font-weight: bold; color: #f59e0b', 'Unexpected format', data);
      }
      console.groupEnd();
      setTaskDetails({ job_id: data?.job_id || jobId, tasks });
    } catch (error) {
      console.error(`%c[Task Details] Error`, 'color: #dc2626; font-weight: bold', error);
      toast({
        title: "Error",
        description: `Failed to fetch task details: ${error instanceof Error ? error.message : "Unknown error"}`,
        variant: "destructive",
      });
      setTaskDetails(null);
    } finally {
      setTaskDetailsLoading(false);
    }
  };

  const clearTaskInstance = async (task: Task) => {
    const dagId = selectedProcessForJobs || '';
    const runId = selectedJobForTasks || '';
    if (!dagId || !runId) return;
    setClearingTask(task.task);
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.PIPELINE.CLEAR_JOB);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dag_id: dagId, run_id: runId, task_ids: [task.task] }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Error ${response.status}`);
      toast({ title: 'Task Cleared', description: `Task "${task.task}" cleared successfully. You can now retrigger it.`, duration: 4000 });
      fetchTaskDetails(runId);
    } catch (err: any) {
      toast({ title: 'Clear Failed', description: err.message || 'Failed to clear task instance.', variant: 'destructive' });
    } finally {
      setClearingTask(null);
    }
  };

  const retriggerTaskInstance = async (task: Task, params?: Record<string, any>) => {
    const dagId = selectedProcessForJobs || '';
    const runId = selectedJobForTasks || '';
    if (!dagId || !runId) return;
    setRetriggeringTask(task.task);
    setRetriggerConfirmTask(null);
    try {
      // `/pipeline/retrigger-step` is gone (404); the live route is
      // `/jobs/retrigger-step`, keyed on step_name, re-running the step and
      // every step after it.
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.JOBS.RETRIGGER_STEP);
      const body: Record<string, any> = { dag_id: dagId, run_id: runId, job_id: runId, step_name: task.task };
      // Only explicit overrides: the worker's request_json is not a step config.
      if (params) body.config_overrides = params;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(describeRetriggerError(data, response.status).message);
      toast({
        title: 'Retrigger scheduled',
        description: `${data.message || `Step "${task.task}" and the steps after it will re-run.`} Refresh in a moment to see the new tasks.`,
        duration: 6000,
      });
      fetchTaskDetails(runId);
    } catch (err: any) {
      toast({ title: 'Retrigger Failed', description: err.message || 'Failed to retrigger task.', variant: 'destructive' });
    } finally {
      setRetriggeringTask(null);
    }
  };

  const openEditParamsModal = (task: Task) => {
    setEditParamsTask(task);
    setEditParamsJson(JSON.stringify(task.request_json || {}, null, 2));
    setEditParamsError('');
    setShowEditParamsModal(true);
  };

  const getProcessStatusBadge = (status: string) => {
    return status === 'Active' ? (
      <Badge variant="default" className="bg-green-100 text-green-800">
        <CheckCircle className="w-3 h-3 mr-1" />
        Active
      </Badge>
    ) : (
      <Badge variant="secondary" className="bg-gray-100 text-gray-800">
        <XCircle className="w-3 h-3 mr-1" />
        {status || 'Inactive'}
      </Badge>
    );
  };

  const getJobStatusBadge = (state: string) => {
    switch (state?.toLowerCase()) {
      case "success":
        return <Badge variant="default" className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />Success</Badge>;
      case "running":
        return <Badge variant="default" className="bg-blue-100 text-blue-800"><RefreshCw className="w-3 h-3 mr-1" />Running</Badge>;
      case "failed":
        return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />Failed</Badge>;
      case "queued":
        return <Badge variant="secondary"><Clock className="w-3 h-3 mr-1" />Queued</Badge>;
      case "cancelled":
        return <Badge variant="outline"><XCircle className="w-3 h-3 mr-1" />Cancelled</Badge>;
      default:
        return <Badge variant="outline">{state || "Unknown"}</Badge>;
    }
  };

  const formatSchedule = (schedule: string): string => {
    if (!schedule || schedule === 'Unknown') return 'Unknown';

    const trimmed = schedule.trim();

    // If it doesn't look like a cron expression, return as-is (e.g. "Manual", "@daily", etc.)
    if (!trimmed.includes(' ') && !trimmed.startsWith('@')) return trimmed;

    // Handle Airflow preset shortcuts
    const presets: Record<string, string> = {
      '@yearly': 'Yearly (Jan 1, 12:00 AM)',
      '@annually': 'Yearly (Jan 1, 12:00 AM)',
      '@monthly': 'Monthly (1st, 12:00 AM)',
      '@weekly': 'Weekly (Sunday, 12:00 AM)',
      '@daily': 'Daily at 12:00 AM',
      '@hourly': 'Every hour',
      '@once': 'Run once',
      'None': 'Manual',
      'none': 'Manual',
    };
    if (presets[trimmed]) return presets[trimmed];

    // Parse standard 5-part cron: minute hour day-of-month month day-of-week
    const parts = trimmed.split(/\s+/);
    if (parts.length < 5) return trimmed; // not a standard cron, show raw

    const [minute, hour, dom, month, dow] = parts;

    const pad = (v: string) => v.padStart(2, '0');

    const formatTime = (h: string, m: string): string => {
      if (h === '*' || m === '*') return '';
      const hr = parseInt(h, 10);
      const mn = parseInt(m, 10);
      if (isNaN(hr) || isNaN(mn)) return '';
      const period = hr >= 12 ? 'PM' : 'AM';
      const displayHr = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr;
      return `${displayHr}:${pad(String(mn))} ${period}`;
    };

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const time = formatTime(hour, minute);

    // Every minute
    if (minute === '*' && hour === '*' && dom === '*' && month === '*' && dow === '*') {
      return 'Every minute';
    }

    // Every N minutes  (*/N * * * *)
    if (minute.startsWith('*/') && hour === '*' && dom === '*' && month === '*' && dow === '*') {
      const interval = minute.slice(2);
      return `Every ${interval} minute${interval === '1' ? '' : 's'}`;
    }

    // Every N hours  (0 */N * * *)
    if (hour.startsWith('*/') && dom === '*' && month === '*' && dow === '*') {
      const interval = hour.slice(2);
      return `Every ${interval} hour${interval === '1' ? '' : 's'}`;
    }

    // Specific minute each hour  (M * * * *)
    if (minute !== '*' && hour === '*' && dom === '*' && month === '*' && dow === '*') {
      return `Every hour at minute ${minute}`;
    }

    // Daily  (M H * * *)
    if (minute !== '*' && hour !== '*' && dom === '*' && month === '*' && dow === '*') {
      return time ? `Daily at ${time}` : `Daily at ${hour}:${pad(minute)}`;
    }

    // Weekly  (M H * * D)
    if (minute !== '*' && hour !== '*' && dom === '*' && month === '*' && dow !== '*') {
      const dayNum = parseInt(dow, 10);
      const dayName = !isNaN(dayNum) && dayNum >= 0 && dayNum <= 6 ? dayNames[dayNum] : dow;
      return time ? `Weekly on ${dayName} at ${time}` : `Weekly on ${dayName}`;
    }

    // Monthly  (M H D * *)
    if (minute !== '*' && hour !== '*' && dom !== '*' && month === '*' && dow === '*') {
      const suffix = dom === '1' ? 'st' : dom === '2' ? 'nd' : dom === '3' ? 'rd' : 'th';
      return time ? `Monthly on the ${dom}${suffix} at ${time}` : `Monthly on the ${dom}${suffix}`;
    }

    // Yearly  (M H D Mo *)
    if (minute !== '*' && hour !== '*' && dom !== '*' && month !== '*' && dow === '*') {
      const monthNum = parseInt(month, 10);
      const monthName = !isNaN(monthNum) && monthNum >= 1 && monthNum <= 12 ? monthNames[monthNum] : month;
      return time ? `Yearly on ${monthName} ${dom} at ${time}` : `Yearly on ${monthName} ${dom}`;
    }

    // Fallback: return the raw cron but wrapped for readability
    return `Cron: ${trimmed}`;
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "N/A";
    try {
      return new Date(dateString).toLocaleString();
    } catch {
      return "Invalid Date";
    }
  };

  const formatDuration = (startDate: string, endDate: string) => {
    if (!startDate || !endDate) return "N/A";
    try {
      const start = new Date(startDate);
      const end = new Date(endDate);
      const duration = Math.floor((end.getTime() - start.getTime()) / 1000);
      
      if (duration < 60) return `${duration}s`;
      if (duration < 3600) return `${Math.floor(duration / 60)}m ${duration % 60}s`;
      return `${Math.floor(duration / 3600)}h ${Math.floor((duration % 3600) / 60)}m`;
    } catch {
      return "N/A";
    }
  };

  const toggleTaskExpansion = (taskIndex: number) => {
    const newExpanded = new Set(expandedTasks);
    if (newExpanded.has(taskIndex)) {
      newExpanded.delete(taskIndex);
    } else {
      newExpanded.add(taskIndex);
    }
    setExpandedTasks(newExpanded);
  };

  const renderJsonData = (data: any, title: string) => {
    if (!data || Object.keys(data).length === 0) return null;
    
    return (
      <div className="mt-2">
        <h4 className="text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">{title}:</h4>
        <pre className="text-xs bg-slate-100 dark:bg-slate-800 p-2 rounded border overflow-auto max-h-32">
          {JSON.stringify(data, null, 2)}
        </pre>
      </div>
    );
  };

  // Filter and sort processes
  const filteredAndSortedProcesses = useMemo(() => {
    // Filter out processes that have been deleted locally but may still appear
    // in API responses until Airflow finishes cleanup (can take 30-60 seconds)
    let filtered = processes.filter(process =>
      !deletedProcessNames.has(process.process_name) &&
      !deletedProcessNames.has(process.dag_id) &&
      (process.process_name.toLowerCase().includes(processSearchTerm.toLowerCase()) ||
       process.schedule.toLowerCase().includes(processSearchTerm.toLowerCase()))
    );
    
    if (processSortColumn) {
      filtered.sort((a, b) => {
        let aVal = a[processSortColumn as keyof Process] || '';
        let bVal = b[processSortColumn as keyof Process] || '';
        
        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();
        
        if (aVal < bVal) return processSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return processSortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }
    
    return filtered;
  }, [processes, processSearchTerm, processSortColumn, processSortDirection, deletedProcessNames]);
  
  // Filter and sort jobs
  const filteredAndSortedJobs = useMemo(() => {
    let filtered = jobs
      .filter(job => {
        const hasId = !!(job.job_name || job.dag_run_id);
        const hasDate = !!job.execution_date;
        const hasState = !!job.state;
        return hasId && (hasDate || hasState);
      })
      .filter(job =>
        (job.job_name || job.dag_run_id || '').toLowerCase().includes(jobSearchTerm.toLowerCase()) ||
        (job.state || '').toLowerCase().includes(jobSearchTerm.toLowerCase())
      );
    
    if (jobSortColumn) {
      filtered.sort((a, b) => {
        let aVal = a[jobSortColumn as keyof Job] || '';
        let bVal = b[jobSortColumn as keyof Job] || '';
        
        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();
        
        if (aVal < bVal) return jobSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return jobSortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }
    
    return filtered;
  }, [jobs, jobSearchTerm, jobSortColumn, jobSortDirection]);
  
  const handleProcessSort = (column: string) => {
    if (processSortColumn === column) {
      setProcessSortDirection(processSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setProcessSortColumn(column);
      setProcessSortDirection('asc');
    }
  };
  
  const handleJobSort = (column: string) => {
    if (jobSortColumn === column) {
      setJobSortDirection(jobSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setJobSortColumn(column);
      setJobSortDirection('asc');
    }
  };

  const handleProcessDocsSort = (column: string) => {
    if (processDocsSortColumn === column) {
      setProcessDocsSortDirection(processDocsSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setProcessDocsSortColumn(column);
      setProcessDocsSortDirection('asc');
    }
  };
  
  // Filter and sort process documents
  const filteredAndSortedProcessDocs = useMemo(() => {
    let filtered = documents.filter(doc =>
      doc.document_name.toLowerCase().includes(processDocsSearchTerm.toLowerCase()) ||
      doc.folder_id.toLowerCase().includes(processDocsSearchTerm.toLowerCase()) ||
      doc.job_id?.toLowerCase().includes(processDocsSearchTerm.toLowerCase()) ||
      doc.last_successful_stage.toLowerCase().includes(processDocsSearchTerm.toLowerCase())
    );

    if (processDocsSortColumn) {
      filtered.sort((a, b) => {
        let aVal = a[processDocsSortColumn as keyof Document] || '';
        let bVal = b[processDocsSortColumn as keyof Document] || '';

        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();

        if (aVal < bVal) return processDocsSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return processDocsSortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return filtered;
  }, [documents, processDocsSearchTerm, processDocsSortColumn, processDocsSortDirection]);
  
  // Filter and sort job documents
  const filteredAndSortedJobDocs = useMemo(() => {
    if (!jobDocuments?.documents) return [];
    
    let filtered = jobDocuments.documents.filter(doc =>
      (doc.label || '').toLowerCase().includes(jobDocsSearchTerm.toLowerCase()) ||
      (doc.package_id || '').toLowerCase().includes(jobDocsSearchTerm.toLowerCase()) ||
      (doc.last_step || '').toLowerCase().includes(jobDocsSearchTerm.toLowerCase()) ||
      (doc.overall_status || '').toLowerCase().includes(jobDocsSearchTerm.toLowerCase()) ||
      (doc.package_type || '').toLowerCase().includes(jobDocsSearchTerm.toLowerCase())
    );
    
    if (jobDocsSortColumn) {
      filtered.sort((a, b) => {
        let aVal = a[jobDocsSortColumn as keyof JobDocument] || '';
        let bVal = b[jobDocsSortColumn as keyof JobDocument] || '';
        
        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();
        
        if (aVal < bVal) return jobDocsSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return jobDocsSortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }
    
    return filtered;
  }, [jobDocuments, jobDocsSearchTerm, jobDocsSortColumn, jobDocsSortDirection]);
  
  // Filter and sort task details
  const filteredAndSortedTasks = useMemo(() => {
    if (!taskDetails?.tasks) return [];
    
    let filtered = taskDetails.tasks.filter(task => 
      task.task.toLowerCase().includes(taskSearchTerm.toLowerCase()) ||
      task.status.toLowerCase().includes(taskSearchTerm.toLowerCase()) ||
      task.queue.toLowerCase().includes(taskSearchTerm.toLowerCase()) ||
      task.worker.toLowerCase().includes(taskSearchTerm.toLowerCase())
    );
    
    if (taskSortColumn) {
      filtered.sort((a, b) => {
        let aVal = a[taskSortColumn as keyof Task] || '';
        let bVal = b[taskSortColumn as keyof Task] || '';
        
        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();
        
        if (aVal < bVal) return taskSortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return taskSortDirection === 'asc' ? 1 : -1;
        return 0;
      });
    }
    
    return filtered;
  }, [taskDetails, taskSearchTerm, taskSortColumn, taskSortDirection]);
  
  const handleJobDocsSort = (column: string) => {
    if (jobDocsSortColumn === column) {
      setJobDocsSortDirection(jobDocsSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setJobDocsSortColumn(column);
      setJobDocsSortDirection('asc');
    }
  };
  
  const handleTaskSort = (column: string) => {
    if (taskSortColumn === column) {
      setTaskSortDirection(taskSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setTaskSortColumn(column);
      setTaskSortDirection('asc');
    }
  };

  return (
    <div className="p-4 space-y-3">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <Activity className="h-8 w-8" />
            {activeTab === "processes" ? "Pipelines List" : `Jobs for Pipeline: ${selectedProcessForJobs}`}
          </h1>
          <p className="text-muted-foreground mt-1">
            {activeTab === "processes" 
              ? "Manage pipeline - Deploy, Run, Delete, and view associated jobs"
              : "View job execution history and status for the selected pipeline"
            }
          </p>
        </div>
        <Button variant="outline" onClick={handleRefresh} disabled={isRefreshing || jobsLoading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-2">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList className="flex items-center gap-2">
              <TabsTrigger value="processes">Pipelines</TabsTrigger>
              {selectedProcessForJobs && (
                <TabsTrigger value="jobs" className="group !pr-2">
                  <span className="flex items-center gap-2">
                    <span>Jobs ({selectedProcessForJobs})</span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label="Close jobs tab"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-sm text-[11px] font-semibold leading-none text-red-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setActiveTab("processes");
                        setSelectedProcessForJobs(null);
                        setJobs([]);
                        setJobSearchTerm("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveTab("processes");
                          setSelectedProcessForJobs(null);
                          setJobs([]);
                          setJobSearchTerm("");
                        }
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </span>
                  </span>
                </TabsTrigger>
              )}
            </TabsList>

            {activeTab === "processes" ? (
              <div className="flex items-center gap-2">
                <Tabs
                  value={pipelineListType}
                  onValueChange={(value) => {
                    const nextValue = value as 'active' | 'inactive' | 'archived';
                    setPipelineListType(nextValue);
                    if (nextValue === 'inactive') {
                      setProcessSortColumn('created_at');
                      setProcessSortDirection('desc');
                    } else {
                      setProcessSortColumn(null);
                    }
                  }}
                >
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="active">Active</TabsTrigger>
                    <TabsTrigger value="inactive">Inactive</TabsTrigger>
                    <TabsTrigger value="archived">Archived</TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search pipelines..."
                    value={processSearchTerm}
                    onChange={(e) => setProcessSearchTerm(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
            ) : (
              <div className="flex w-full sm:w-auto items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search jobs..."
                    value={jobSearchTerm}
                    onChange={(e) => setJobSearchTerm(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <TabsContent value="processes" className="mt-0">
          <Card>
            <CardContent className="pt-4">
              {processesLoading ? (
                <div className="space-y-4">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex items-center space-x-4">
                      <div className="h-4 w-4 rounded bg-muted animate-pulse" />
                      <div className="h-4 flex-1 rounded bg-muted animate-pulse" />
                      <div className="h-4 w-20 rounded bg-muted animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : processesError ? (
                <div className="text-center py-12">
                  <XCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
                  <p className="text-lg font-medium mb-2">Error Loading Pipelines</p>
                  <p className="text-muted-foreground mb-4">
                    Failed to fetch pipelines from the server
                  </p>
                  <Button onClick={() => queryClient.invalidateQueries({ queryKey: ["processes"] })}>
                    Try Again
                  </Button>
                </div>
              ) : processes.length === 0 ? (
                <div className="text-center py-12">
                  <Activity className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-lg font-medium mb-2">No pipelines found</p>
                  <p className="text-muted-foreground">
                    No workflow pipelines are currently available
                  </p>
                </div>
              ) : (
                filteredAndSortedProcesses.length === 0 ? (
                              <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                                <Activity className="w-12 h-12 mb-4 opacity-50" />
                                <p className="text-lg font-medium mb-2">
                                  No pipelines match your filters.
                                </p>
                              </div>
                            ) : (
                <Table className="table-fixed">
                  <TableHeader className="bg-slate-50 dark:bg-slate-800">
                    <TableRow>
                      <ResizableTableHead width={columnWidths.processName} onResize={(width) => handleColumnResize('processName', width)} minWidth={180} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleProcessSort('process_name')}>
                        <div className="flex items-center gap-1">
                          Name
                          {processSortColumn === 'process_name' && (
                            processSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </ResizableTableHead>
                      {pipelineListType === 'active' && (
                        <>
                          <ResizableTableHead width={columnWidths.schedule} onResize={(width) => handleColumnResize('schedule', width)} minWidth={150} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleProcessSort('schedule')}>
                            <div className="flex items-center gap-1">
                              Schedule
                              {processSortColumn === 'schedule' && (
                                processSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.nextRun} onResize={(width) => handleColumnResize('nextRun', width)} minWidth={170} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleProcessSort('next_run')}>
                            <div className="flex items-center gap-1">
                              Next Run
                              {processSortColumn === 'next_run' && (
                                processSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                        </>
                      )}
                      {pipelineListType === 'inactive' && (
                        <ResizableTableHead width={columnWidths.updatedAt} onResize={(width) => handleColumnResize('updatedAt', width)} minWidth={160} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleProcessSort('created_at')}>
                          <div className="flex items-center gap-1">
                            Modified date
                            {processSortColumn === 'created_at' && (
                              processSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                            )}
                          </div>
                        </ResizableTableHead>
                      )}
                      <ActorAttributionHeader
                        column="created_by_name"
                        sortKey={processSortColumn}
                        sortDir={processSortDirection}
                        onSort={(key, direction) => {
                          setProcessSortColumn(key);
                          setProcessSortDirection(direction);
                        }}
                      />
                      <ActorAttributionHeader
                        column="updated_by_name"
                        sortKey={processSortColumn}
                        sortDir={processSortDirection}
                        onSort={(key, direction) => {
                          setProcessSortColumn(key);
                          setProcessSortDirection(direction);
                        }}
                      />
                      <ResizableTableHead width={columnWidths.processActions} onResize={(width) => handleColumnResize('processActions', width)} minWidth={260}>Actions</ResizableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAndSortedProcesses.map((process) => (
                      <TableRow key={process.process_name || process.dag_id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="font-medium">{process.process_name}</div>
                            {/* Bug 8 fix: Show real-time execution status indicator */}
                            {deployingProcesses.has(process.process_name) && (
                              <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 animate-pulse">
                                <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                                Deploying...
                              </Badge>
                            )}
                            {runningProcesses.has(process.process_name) && (
                              <Badge variant="secondary" className="bg-blue-100 text-blue-800 animate-pulse">
                                <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                                Starting...
                              </Badge>
                            )}
                            {executingProcesses.has(process.process_name) && !deployingProcesses.has(process.process_name) && !runningProcesses.has(process.process_name) && (
                              <Badge variant="secondary" className="bg-green-100 text-green-800">
                                <Activity className="w-3 h-3 mr-1" />
                                {executingProcesses.get(process.process_name) === 'running' ? 'Running' : 'Deployed'}
                              </Badge>
                            )}
                            {/* Bug 8B fix: Show paused status badge */}
                            {(process.is_paused || pausedProcesses.has(process.process_name)) && !deployingProcesses.has(process.process_name) && !executingProcesses.has(process.process_name) && (
                              <Badge variant="secondary" className="bg-orange-100 text-orange-800">
                                <Pause className="w-3 h-3 mr-1" />
                                Paused
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        {pipelineListType === 'active' && (
                          <>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-muted-foreground" />
                                <span className="text-sm">{formatSchedule(process.schedule) || "Manual"}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 text-muted-foreground" />
                                <span className="text-sm">{formatDate(process.next_run)}</span>
                              </div>
                            </TableCell>
                          </>
                        )}
                        {pipelineListType === 'inactive' && (
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Calendar className="w-4 h-4 text-muted-foreground" />
                              <span className="text-sm">{process.created_at ? formatDate(process.created_at) : <span className="text-muted-foreground">—</span>}</span>
                            </div>
                          </TableCell>
                        )}
                        <ActorAttributionCell column="created_by_name" actorId={process.created_by} actorName={process.created_by_name} />
                        <ActorAttributionCell column="updated_by_name" actorId={process.updated_by} actorName={process.updated_by_name} />
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {/* Deploy/Activate Button - show for inactive pipelines or paused active pipelines */}
                            {(pipelineListType === 'inactive' || (pipelineListType === 'active' && (process.is_paused || pausedProcesses.has(process.process_name)))) && (
                              process.is_registering ? (
                                // Still registering the DAG with Airflow — block the click until it lands.
                                <TooltipProvider delayDuration={150}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="inline-flex">
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          disabled
                                          className="text-amber-700 border-amber-300 cursor-not-allowed gap-1"
                                        >
                                          <RefreshCw className="w-4 h-4 animate-spin" />
                                          Registering
                                          <Info className="w-3.5 h-3.5 text-amber-500" />
                                        </Button>
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent className="max-w-xs">
                                      This pipeline is still being registered with Airflow. Deploy becomes available once registration completes.
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => deployProcessMutation.mutate(process.process_name)}
                                  disabled={deployingProcesses.has(process.process_name) || runningProcesses.has(process.process_name)}
                                >
                                  {deployingProcesses.has(process.process_name) ? (
                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Upload className="w-4 h-4" />
                                  )}
                                  {deployingProcesses.has(process.process_name)
                                    ? 'Deploying...'
                                    : (pipelineListType === 'inactive' && !process.never_deployed)
                                      ? 'Activate'
                                      : 'Deploy'}
                                </Button>
                              )
                            )}
                            
                            {/* Jobs Button - show for archived pipelines */}
                            {pipelineListType === 'archived' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchArchivedJobsForProcess(process.process_name)}
                                disabled={jobsLoading}
                              >
                                <Eye className="w-4 h-4" />
                                Jobs
                              </Button>
                            )}

                            {/* Jobs Button - show for inactive pipelines */}
                            {pipelineListType === 'inactive' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchJobsForProcess(process.process_name)}
                                disabled={jobsLoading}
                              >
                                <Eye className="w-4 h-4" />
                                Jobs
                              </Button>

                            )}
                            
                            {/* Run Button - show for active pipelines that are not paused */}
                            {pipelineListType === 'active' && !process.is_paused && !pausedProcesses.has(process.process_name) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => runProcessMutation.mutate(process.process_name)}
                                disabled={runningProcesses.has(process.process_name) || deployingProcesses.has(process.process_name)}
                              >
                                {runningProcesses.has(process.process_name) ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Play className="w-4 h-4" />
                                )}
                                {runningProcesses.has(process.process_name) ? 'Running...' : 'Run'}
                              </Button>
                            )}
                            
                            {/* Pause Button - show for active pipelines that are NOT already paused (Bug 8B fix) */}
                            {pipelineListType === 'active' && !process.is_paused && !pausedProcesses.has(process.process_name) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => pauseProcessMutation.mutate(process.process_name)}
                                disabled={pauseProcessMutation.isPending || deployingProcesses.has(process.process_name) || runningProcesses.has(process.process_name)}
                              >
                                <Pause className="w-4 h-4" />
                                Pause
                              </Button>
                            )}
                            
                            {/* Jobs Button - show for active pipelines */}
                            {pipelineListType === 'active' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchJobsForProcess(process.process_name)}
                                disabled={jobsLoading}
                              >
                                <Eye className="w-4 h-4" />
                                Jobs
                              </Button>
                            )}
                            
                            {/* Packages Button - show for active pipelines */}
                            {pipelineListType === 'active' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchDocumentsForProcess(process.process_name)}
                              >
                                <Package className="w-4 h-4" />
                                Packages
                              </Button>
                            )}

                            {/* Stages Button - show for active pipelines */}
                            {pipelineListType === 'active' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchStagesForProcess(process.dag_id || process.process_name)}
                              >
                                <Layers className="w-4 h-4" />
                                Stages
                              </Button>
                            )}
                            
                            {/* Delete Button - show for active and inactive pipelines */}
                            {pipelineListType !== 'archived' && (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setProcessToDelete(process.process_name)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="jobs" className="mt-0">
          <Card>
            <CardContent className="pt-4">
              {jobsLoading ? (
                <div className="space-y-4">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex items-center space-x-4">
                      <div className="h-4 w-4 rounded bg-muted animate-pulse" />
                      <div className="h-4 flex-1 rounded bg-muted animate-pulse" />
                      <div className="h-4 w-20 rounded bg-muted animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : jobs.length === 0 ? (
                <div className="text-center py-12">
                  <Activity className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-lg font-medium mb-2">No jobs found</p>
                  <p className="text-muted-foreground">
                    No jobs have been executed for this pipeline yet
                  </p>
                </div>
              ) : (
                <Table className="table-fixed">
                  <TableHeader className="bg-slate-50 dark:bg-slate-800">
                    <TableRow>
                      <ResizableTableHead width={columnWidths.jobName} onResize={(width) => handleColumnResize('jobName', width)} minWidth={200} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobSort('job_name')}>
                        <div className="flex items-center gap-1">
                          Job Name / ID
                          {jobSortColumn === 'job_name' && (
                            jobSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </ResizableTableHead>
                      <ResizableTableHead width={columnWidths.executionDate} onResize={(width) => handleColumnResize('executionDate', width)} minWidth={170} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobSort('execution_date')}>
                        <div className="flex items-center gap-1">
                          Execution Date
                          {jobSortColumn === 'execution_date' && (
                            jobSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </ResizableTableHead>
                      <ResizableTableHead width={columnWidths.jobState} onResize={(width) => handleColumnResize('jobState', width)} minWidth={110} className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobSort('state')}>
                        <div className="flex items-center gap-1">
                          State
                          {jobSortColumn === 'state' && (
                            jobSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </ResizableTableHead>
                      <ResizableTableHead width={columnWidths.jobActions} onResize={(width) => handleColumnResize('jobActions', width)} minWidth={240}>Actions</ResizableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAndSortedJobs.map((job, index) => (
                      <TableRow key={`${job.job_name || job.dag_run_id || index}`}>
                        <TableCell className="max-w-full">
                          <div className="max-w-full font-medium truncate" title={job.job_name || job.dag_run_id || "N/A"}>{job.job_name || job.dag_run_id || "N/A"}</div>
                          {(job.task_id || job.process_name) && (
                            <div className="max-w-full text-sm text-muted-foreground truncate" title={job.process_name ? `Pipeline: ${job.process_name}` : `Task: ${job.task_id}`}>
                              {job.process_name ? `Pipeline: ${job.process_name}` : `Task: ${job.task_id}`}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="text-sm whitespace-nowrap">{formatDate(job.execution_date)}</span>
                        </TableCell>
                        <TableCell>{getJobStatusBadge(job.state)}</TableCell>
                        <TableCell>
                          <div className="flex items-center space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => fetchJobDocuments(job.job_name || job.dag_run_id || "")}
                              disabled={!job.job_name && !job.dag_run_id}
                            >
                              <Package className="w-4 h-4 mr-1" />
                              View Packages
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setJobToDelete(job)}
                              disabled={!job.job_name && !job.dag_run_id}
                              className="text-red-600 border-red-300 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4 mr-1" />
                              Delete Job
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Delete Process Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={processToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setProcessToDelete(null);
        }}
        onConfirm={() => processToDelete && deleteProcessMutation.mutate(processToDelete)}
        title="Delete Process"
        description="Are you sure you want to delete this process? This action cannot be undone."
        itemName={processToDelete ?? undefined}
        itemLabel="Process to be deleted:"
        buttonLabel="Delete Process"
        isDeleting={deleteProcessMutation.isPending}
      />

      {/* Active Jobs Blocking Delete Error Modal */}
      <Dialog open={deleteBlockedError !== null} onOpenChange={() => setDeleteBlockedError(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <XCircle className="w-5 h-5" />
              Cannot Delete Pipeline
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm text-slate-700 dark:text-slate-300">
              {deleteBlockedError}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setDeleteBlockedError(null)}>OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Documents Modal */}
      <Dialog open={showDocumentsModal} onOpenChange={setShowDocumentsModal}>
        <DialogContent style={dragPipelineDocs.contentStyle} className="max-w-7xl w-[95vw] h-[95vh] flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-blue-900 [&>button]:hidden">
          <DialogHeader {...dragPipelineDocs.handleProps} className="pb-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg mr-3">
                  <Eye className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-semibold text-slate-800 dark:text-slate-200 flex items-center">
                    Pipeline Packages
                    <Badge variant="secondary" className="ml-3 text-sm px-3 py-1 bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-900 dark:text-blue-200 dark:hover:bg-blue-900">
                      {selectedProcessForDocs}
                    </Badge>
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400 mt-1">
                    Packages processed by this pipeline
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => selectedProcessForDocs && fetchDocumentsForProcess(selectedProcessForDocs)}
                  disabled={documentsLoading}
                  title="Refresh packages"
                  className="text-slate-400 hover:text-blue-600 dark:text-slate-500 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <RefreshCw className={`w-4 h-4 ${documentsLoading ? 'animate-spin' : ''}`} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowDocumentsModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <XCircle className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </DialogHeader>
          
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {/* Summary bar if backend returned summary data */}
            {documentsSummary && (
              <div className="flex flex-wrap gap-3 px-4 py-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex-shrink-0">
                {Object.entries(documentsSummary).map(([key, val]) => (
                  <div key={key} className="flex items-center gap-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full px-3 py-1">
                    <span className="font-medium text-slate-500 dark:text-slate-400 capitalize">{key.replace(/_/g, ' ')}:</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{String(val)}</span>
                  </div>
                ))}
              </div>
            )}
            {/* Enhanced Documents Table with Controls */}
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex-1 min-h-0 flex flex-col">
              {/* Controls Row */}
              <div className="flex items-center justify-between p-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
                <div className="flex flex-wrap items-center gap-3">
                  <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Total: {filteredAndSortedProcessDocs.length} / {documents.length} documents
                  </Badge>
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search documents..."
                      value={processDocsSearchTerm}
                      onChange={(e) => {
                        setProcessDocsSearchTerm(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="pl-9 h-8"
                    />
                  </div>
                </div>
                
                <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {filteredAndSortedProcessDocs.length > 0 && (
                    <div className="bg-blue-50 dark:bg-blue-950 px-3 py-1 rounded-full border border-blue-200 dark:border-blue-800">
                      Showing {Math.min((currentPage - 1) * rowsPerPage + 1, filteredAndSortedProcessDocs.length)} to{' '}
                      {Math.min(currentPage * rowsPerPage, filteredAndSortedProcessDocs.length)} of {filteredAndSortedProcessDocs.length}
                    </div>
                  )}
                </div>
              </div>

              {/* Table Content */}
              {documentsLoading ? (
                <div className="flex items-center justify-center p-12 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 flex-1">
                  <div className="text-center">
                    <LoadingSpinner className="mx-auto mb-4 text-blue-600" />
                    <p className="text-slate-600 dark:text-slate-400 font-medium">Loading documents...</p>
                    <p className="text-sm text-slate-500 dark:text-slate-500 mt-1">Please wait while we fetch the data</p>
                  </div>
                </div>
              ) : filteredAndSortedProcessDocs.length === 0 ? (
                <div className="text-center p-12 bg-gradient-to-r from-slate-50 to-gray-50 dark:from-slate-900 dark:to-gray-900 flex-1">
                  <div className="mx-auto w-16 h-16 bg-slate-200 dark:bg-slate-700 rounded-full flex items-center justify-center mb-4">
                    <Eye className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 font-medium">
                    {processDocsSearchTerm ? "No documents match your search" : "No documents found"}
                  </p>
                  {!processDocsSearchTerm && (
                    <p className="text-sm text-slate-500 dark:text-slate-500 mt-1">This pipeline hasn't generated any documents yet</p>
                  )}
                </div>
              ) : (
                <>
                  <div className="overflow-auto flex-1 min-h-0">
                    <Table className="relative table-fixed">
                      <TableHeader className="sticky top-0 z-10">
                        <TableRow className="bg-white dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-600 shadow-sm">
                          <ResizableTableHead
                            width={columnWidths.processDocumentName}
                            onResize={(width) => handleColumnResize('processDocumentName', width)}
                            minWidth={200}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('document_name')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                              <span>Document Name</span>
                              {processDocsSortColumn === 'document_name' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead
                            width={columnWidths.folderId}
                            onResize={(width) => handleColumnResize('folderId', width)}
                            minWidth={180}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('folder_id')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                              <span>Folder ID</span>
                              {processDocsSortColumn === 'folder_id' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead
                            width={columnWidths.processJobId}
                            onResize={(width) => handleColumnResize('processJobId', width)}
                            minWidth={200}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('job_id')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                              <span>Job ID</span>
                              {processDocsSortColumn === 'job_id' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead
                            width={columnWidths.documentStatus}
                            onResize={(width) => handleColumnResize('documentStatus', width)}
                            minWidth={120}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('status')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-indigo-500 rounded-full"></div>
                              <span>Status</span>
                              {processDocsSortColumn === 'status' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead
                            width={columnWidths.lastStage}
                            onResize={(width) => handleColumnResize('lastStage', width)}
                            minWidth={120}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('last_successful_stage')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
                              <span>Last Stage</span>
                              {processDocsSortColumn === 'last_successful_stage' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead
                            width={columnWidths.updatedAt}
                            onResize={(width) => handleColumnResize('updatedAt', width)}
                            minWidth={150}
                            className="font-semibold text-slate-700 dark:text-slate-300 py-3 bg-white dark:bg-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                            onClick={() => handleProcessDocsSort('updated_at')}
                          >
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-rose-500 rounded-full"></div>
                              <span>Updated At</span>
                              {processDocsSortColumn === 'updated_at' && (
                                processDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredAndSortedProcessDocs
                          .slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage)
                          .map((doc, index) => (
                            <TableRow 
                              key={`${doc.document_name}-${doc.folder_id}-${index}`}
                              className="border-b border-slate-100 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors duration-200"
                            >
                              <TableCell className="py-3 min-w-[200px] border-r border-slate-100 dark:border-slate-700">
                                <div className="font-medium text-slate-800 dark:text-slate-200 truncate" title={doc.document_name}>
                                  {doc.document_name}
                                </div>
                              </TableCell>
                              <TableCell className="py-3 min-w-[180px] border-r border-slate-100 dark:border-slate-700">
                                <code className="px-2 py-1 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded text-sm font-mono border border-emerald-200 dark:border-emerald-800 break-all">
                                  {doc.folder_id}
                                </code>
                              </TableCell>
                              <TableCell className="py-3 min-w-[200px] border-r border-slate-100 dark:border-slate-700">
                                <code className="px-2 py-1 bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded text-sm font-mono border border-purple-200 dark:border-purple-800 break-all">
                                  {doc.job_id}
                                </code>
                              </TableCell>
                              <TableCell className="py-3 min-w-[120px] border-r border-slate-100 dark:border-slate-700">
                                {(() => {
                                  const st = String(doc.status ?? doc.overall_status ?? '').toLowerCase();
                                  if (!st) return <span className="text-muted-foreground text-sm">—</span>;
                                  const cls = st === 'completed' || st === 'success'
                                    ? 'bg-green-100 text-green-800 border-green-300 dark:bg-green-900 dark:text-green-200'
                                    : st === 'failed' || st === 'error'
                                      ? 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900 dark:text-red-200'
                                      : st === 'in_progress' || st === 'running'
                                        ? 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900 dark:text-blue-200'
                                        : st === 'quarantined'
                                          ? 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900 dark:text-purple-200'
                                          : 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900 dark:text-orange-200';
                                  return <Badge variant="outline" className={`border ${cls}`}><span className="truncate capitalize">{doc.status ?? doc.overall_status}</span></Badge>;
                                })()}
                              </TableCell>
                              <TableCell className="py-3 min-w-[120px] border-r border-slate-100 dark:border-slate-700">
                                <Badge
                                  variant="secondary"
                                  className="bg-gradient-to-r from-amber-100 to-yellow-100 dark:from-amber-900 dark:to-yellow-900 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700"
                                >
                                  <CheckCircle className="w-3 h-3 mr-1 flex-shrink-0" />
                                  <span className="truncate">{doc.last_successful_stage}</span>
                                </Badge>
                              </TableCell>
                              <TableCell className="py-3 min-w-[150px]">
                                <div className="flex items-center space-x-2">
                                  <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0" />
                                  <span className="text-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                    {formatDate(doc.updated_at)}
                                  </span>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination Controls */}
                  {filteredAndSortedProcessDocs.length > 0 && (
                    <div className="flex items-center justify-between p-2 border-t border-slate-200 dark:border-slate-700 flex-shrink-0 bg-white dark:bg-slate-800">
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage(1)}
                          disabled={currentPage === 1}
                          className="hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-blue-950"
                        >
                          <ChevronsLeft className="w-4 h-4" />
                          <span className="ml-1 hidden sm:inline">First</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                          disabled={currentPage === 1}
                          className="hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-blue-950"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          <span className="ml-1 hidden sm:inline">Previous</span>
                        </Button>
                      </div>
                      
                      <div className="flex items-center space-x-4">
                        <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-1">
                          Page {currentPage} of {Math.max(1, Math.ceil(filteredAndSortedProcessDocs.length / rowsPerPage))}
                        </Badge>
                      </div>
                      
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage(prev => Math.min(Math.ceil(filteredAndSortedProcessDocs.length / rowsPerPage), prev + 1))}
                          disabled={currentPage >= Math.ceil(filteredAndSortedProcessDocs.length / rowsPerPage)}
                          className="hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-blue-950"
                        >
                          <span className="mr-1 hidden sm:inline">Next</span>
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage(Math.ceil(filteredAndSortedProcessDocs.length / rowsPerPage))}
                          disabled={currentPage >= Math.ceil(filteredAndSortedProcessDocs.length / rowsPerPage)}
                          className="hover:bg-blue-50 hover:border-blue-300 dark:hover:bg-blue-950"
                        >
                          <span className="mr-1 hidden sm:inline">Last</span>
                          <ChevronsRight className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Job Documents Modal */}
      <Dialog open={showJobDocumentsModal} onOpenChange={setShowJobDocumentsModal}>
        <DialogContent style={dragJobDocs.contentStyle} className="max-w-7xl w-[95vw] h-[95vh] flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-blue-900 [&>button]:hidden">
          <DialogHeader {...dragJobDocs.handleProps} className="pb-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg mr-3">
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold text-slate-800 dark:text-slate-100">
                    Packages
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400 mt-1">
                    Packages processed in job: {selectedJobForDocs}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => selectedJobForDocs && fetchJobDocuments(selectedJobForDocs)}
                  disabled={jobDocumentsLoading}
                  title="Refresh packages"
                  className="text-slate-400 hover:text-blue-600 dark:text-slate-500 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <RefreshCw className={`w-4 h-4 ${jobDocumentsLoading ? 'animate-spin' : ''}`} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowJobDocumentsModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <XCircle className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </DialogHeader>
          
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between p-3 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
                <div className="flex items-center space-x-4">
                  <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Total: {filteredAndSortedJobDocs.length} / {jobDocuments?.documents?.length || 0} documents
                  </Badge>
                  <div className="relative w-64">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search documents..."
                      value={jobDocsSearchTerm}
                      onChange={(e) => setJobDocsSearchTerm(e.target.value)}
                      className="pl-9 h-8"
                    />
                  </div>
                </div>
                
                <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {filteredAndSortedJobDocs.length > 0 && (
                    <div className="bg-blue-50 dark:bg-blue-950 px-3 py-1 rounded-full border border-blue-200 dark:border-blue-800">
                      Showing {Math.min((jobDocsCurrentPage - 1) * jobDocsRowsPerPage + 1, filteredAndSortedJobDocs.length)} to{' '}
                      {Math.min(jobDocsCurrentPage * jobDocsRowsPerPage, filteredAndSortedJobDocs.length)} of {filteredAndSortedJobDocs.length}
                    </div>
                  )}
                </div>
              </div>

              {jobDocumentsLoading ? (
                <div className="flex items-center justify-center p-12 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 flex-1">
                  <div className="text-center">
                    <LoadingSpinner className="mx-auto mb-4 text-blue-600" />
                    <p className="text-slate-600 dark:text-slate-400 font-medium">Loading documents...</p>
                  </div>
                </div>
              ) : filteredAndSortedJobDocs.length === 0 ? (
                <div className="text-center p-12 bg-gradient-to-r from-slate-50 to-gray-50 dark:from-slate-900 dark:to-gray-900 flex-1">
                  <FileText className="w-12 h-12 text-slate-400 mx-auto mb-4" />
                  <p className="text-slate-600 dark:text-slate-400 font-medium">
                    {jobDocsSearchTerm ? "No documents match your search" : "No documents found"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-auto flex-1 min-h-0">
                    <Table className="table-fixed">
                      <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800">
                        <TableRow className="border-b-2 border-slate-300 dark:border-slate-600">
                          <ResizableTableHead width={columnWidths.packageExpand} onResize={(width) => handleColumnResize('packageExpand', width)} minWidth={32} className="w-8"> </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.packageName} onResize={(width) => handleColumnResize('packageName', width)} minWidth={180} className="font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobDocsSort('label')}>
                            <div className="flex items-center gap-1 text-blue-600">
                              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block"></span>
                              Document Name
                              {jobDocsSortColumn === 'label' && (
                                jobDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.packageId} onResize={(width) => handleColumnResize('packageId', width)} minWidth={160} className="font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobDocsSort('package_id')}>
                            <div className="flex items-center gap-1 text-green-600">
                              <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
                              Package ID
                              {jobDocsSortColumn === 'package_id' && (
                                jobDocsSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.packageType} onResize={(width) => handleColumnResize('packageType', width)} minWidth={100} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobDocsSort('package_type')}>
                            <div className="flex items-center gap-1 text-purple-600"><span className="w-2 h-2 rounded-full bg-purple-500 inline-block"></span>Type</div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.packageStatus} onResize={(width) => handleColumnResize('packageStatus', width)} minWidth={120} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleJobDocsSort('overall_status')}>
                            <div className="flex items-center gap-1 text-indigo-600"><span className="w-2 h-2 rounded-full bg-indigo-500 inline-block"></span>Status</div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.lastStage} onResize={(width) => handleColumnResize('lastStage', width)} minWidth={120} className="font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1 text-amber-600"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>Last Stage</div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.failures} onResize={(width) => handleColumnResize('failures', width)} minWidth={80} className="font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1 text-rose-500"><span className="w-2 h-2 rounded-full bg-rose-400 inline-block"></span>Failures</div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.updatedAt} onResize={(width) => handleColumnResize('updatedAt', width)} minWidth={150} className="font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1 text-red-500"><span className="w-2 h-2 rounded-full bg-red-400 inline-block"></span>Updated At</div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.packageActions} onResize={(width) => handleColumnResize('packageActions', width)} minWidth={110} className="font-semibold whitespace-nowrap text-slate-500">Actions</ResizableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredAndSortedJobDocs
                          .slice((jobDocsCurrentPage - 1) * jobDocsRowsPerPage, jobDocsCurrentPage * jobDocsRowsPerPage)
                          .map((doc, index) => {
                            const pageOffset = (jobDocsCurrentPage - 1) * jobDocsRowsPerPage;
                            const globalIdx = pageOffset + index;
                            const isExpanded = expandedPackages.has(globalIdx);
                            const hasTimeline = Array.isArray(doc.steps) && doc.steps.length > 0;
                            return (
                            <>
                            <TableRow key={`${doc.package_id || doc.label}-${index}`} className="border-b border-slate-100 dark:border-slate-700">
                              <TableCell className="w-8 px-2">
                                <Button variant="ghost" size="sm" className="p-1 h-6 w-6" onClick={() => togglePackageExpansion(globalIdx)} disabled={!hasTimeline}>
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                                </Button>
                              </TableCell>
                              <TableCell className="font-medium max-w-full truncate" title={doc.label}>{doc.label}</TableCell>
                              <TableCell>
                                <code className="inline-block max-w-full truncate align-middle text-xs bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded" title={doc.package_id || ''}>
                                  {doc.package_id || '—'}
                                </code>
                              </TableCell>
                              <TableCell>
                                {doc.package_type
                                  ? <Badge variant="outline" className="text-xs bg-purple-50 dark:bg-purple-950/30 text-purple-700 border-purple-300">{doc.package_type}</Badge>
                                  : <span className="text-muted-foreground text-xs">—</span>}
                              </TableCell>
                              <TableCell>
                                {doc.overall_status ? (
                                  <Badge variant={doc.overall_status === 'success' ? 'default' : doc.overall_status === 'failed' ? 'destructive' : 'secondary'}
                                    className={doc.overall_status === 'success' ? 'bg-green-100 text-green-800' : doc.overall_status === 'failed' ? '' : 'bg-orange-100 text-orange-800'}>
                                    {doc.overall_status}
                                  </Badge>
                                ) : <span className="text-muted-foreground text-xs">—</span>}
                              </TableCell>
                              <TableCell>
                                {doc.last_step
                                  ? <Badge variant="outline" className="text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-700 border-amber-300">{doc.last_step}</Badge>
                                  : <span className="text-muted-foreground">—</span>}
                              </TableCell>
                              <TableCell className="text-center">
                                {doc.failed_step_count != null && doc.failed_step_count > 0
                                  ? <Badge variant="destructive" className="text-xs">{doc.failed_step_count}</Badge>
                                  : <span className="text-muted-foreground text-xs">{doc.failed_step_count ?? '—'}</span>}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm">
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                                  {doc.updated_at ? formatDate(doc.updated_at) : '—'}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Button variant="outline" size="sm" className="text-xs h-7 gap-1 text-violet-700 border-violet-300 hover:bg-violet-50" onClick={() => openInspectModal(doc)}>
                                  <ZoomIn className="w-3.5 h-3.5" />
                                  Inspect
                                </Button>
                              </TableCell>
                            </TableRow>
                            {isExpanded && hasTimeline && (
                              <TableRow key={`${doc.package_id || doc.label}-expanded-${index}`} className="bg-slate-50/70 dark:bg-slate-800/40">
                                <TableCell colSpan={9} className="py-0">
                                  <div className="pl-8 pr-4 py-3">
                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Stage Timeline</p>
                                    <div className="flex flex-col gap-1.5">
                                      {doc.steps!.map((s, si) => {
                                        const sName = s.stage || s.step || s.step_name || `Step ${si + 1}`;
                                        const sStatus = s.status || '';
                                        const statusColor = sStatus === 'success' ? 'bg-green-100 text-green-800 border-green-300'
                                          : sStatus === 'failed' || sStatus === 'error' ? 'bg-red-100 text-red-800 border-red-300'
                                          : sStatus === 'running' ? 'bg-blue-100 text-blue-800 border-blue-300'
                                          : 'bg-slate-100 text-slate-700 border-slate-300';
                                        return (
                                          <div key={si} className="flex flex-wrap items-center gap-3 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-3 py-1.5">
                                            <span className="font-semibold text-slate-700 dark:text-slate-200 min-w-[120px]">{sName}</span>
                                            <Badge variant="outline" className={`text-xs ${statusColor}`}>{sStatus || '—'}</Badge>
                                            {s.attempt != null && <span className="text-slate-400">Attempt {s.attempt}</span>}
                                            {s.started && <span className="text-slate-400">Started: {formatDate(s.started)}</span>}
                                            {s.completed && <span className="text-slate-400">Completed: {formatDate(s.completed)}</span>}
                                            {s.error && <span className="text-red-500 truncate max-w-[200px]" title={s.error}>{s.error}</span>}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </TableCell>
                              </TableRow>
                            )}
                            </>
                            );
                          })}
                      </TableBody>
                    </Table>
                  </div>

                  {filteredAndSortedJobDocs.length > jobDocsRowsPerPage && (
                    <div className="flex items-center justify-between p-2 border-t border-slate-200 dark:border-slate-700 flex-shrink-0 bg-white dark:bg-slate-800">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setJobDocsCurrentPage(prev => Math.max(1, prev - 1))}
                        disabled={jobDocsCurrentPage === 1}
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" />
                        Previous
                      </Button>
                      
                      <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 px-3 py-1">
                        Page {jobDocsCurrentPage} of {Math.ceil((jobDocuments?.documents?.length ?? 0) / jobDocsRowsPerPage)}
                      </Badge>
                      
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setJobDocsCurrentPage(prev => Math.min(Math.ceil((jobDocuments?.documents?.length ?? 0) / jobDocsRowsPerPage), prev + 1))}
                        disabled={jobDocsCurrentPage >= Math.ceil((jobDocuments?.documents?.length ?? 0) / jobDocsRowsPerPage)}
                      >
                        Next
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Task Details Modal */}
      <Dialog open={showTaskDetailsModal} onOpenChange={setShowTaskDetailsModal}>
        <DialogContent className="max-w-7xl h-[95vh] flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-purple-50 dark:from-slate-900 dark:to-purple-900 [&>button]:hidden">
          <DialogHeader className="pb-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="p-2 bg-purple-100 dark:bg-purple-900 rounded-lg mr-3">
                  <ListChecks className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold text-slate-800 dark:text-slate-100">
                    Task Details
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400 mt-1">
                    Task execution details for job: {selectedJobForTasks}
                  </DialogDescription>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowTaskDetailsModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
              >
                <XCircle className="w-5 h-5" />
              </Button>
            </div>
          </DialogHeader>
          
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between p-3 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
                <div className="flex items-center space-x-4">
                  <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Total: {filteredAndSortedTasks.length} / {taskDetails?.tasks?.length || 0} tasks
                  </Badge>
                  <div className="relative w-64">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search tasks..."
                      value={taskSearchTerm}
                      onChange={(e) => setTaskSearchTerm(e.target.value)}
                      className="pl-9 h-8"
                    />
                  </div>
                </div>
                
                <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {filteredAndSortedTasks.length > 0 && (
                    <div className="bg-purple-50 dark:bg-purple-950 px-3 py-1 rounded-full border border-purple-200 dark:border-purple-800">
                      Showing {Math.min((taskCurrentPage - 1) * taskRowsPerPage + 1, filteredAndSortedTasks.length)} to{' '}
                      {Math.min(taskCurrentPage * taskRowsPerPage, filteredAndSortedTasks.length)} of {filteredAndSortedTasks.length}
                    </div>
                  )}
                </div>
              </div>

              {taskDetailsLoading ? (
                <div className="flex items-center justify-center p-12 bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-950 dark:to-indigo-950 flex-1">
                  <div className="text-center">
                    <LoadingSpinner className="mx-auto mb-4 text-purple-600" />
                    <p className="text-slate-600 dark:text-slate-400 font-medium">Loading tasks...</p>
                  </div>
                </div>
              ) : filteredAndSortedTasks.length === 0 ? (
                <div className="text-center p-12 bg-gradient-to-r from-slate-50 to-gray-50 dark:from-slate-900 dark:to-gray-900 flex-1">
                  <ListChecks className="w-12 h-12 text-slate-400 mx-auto mb-4" />
                  <p className="text-slate-600 dark:text-slate-400 font-medium">
                    {taskSearchTerm ? "No tasks match your search" : "No tasks found"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto flex-1 min-h-0">
                    <Table className="min-w-max table-fixed">
                      <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800">
                        <TableRow className="border-b-2 border-slate-300 dark:border-slate-600">
                          <ResizableTableHead width={columnWidths.packageExpand} onResize={(width) => handleColumnResize('packageExpand', width)} minWidth={32} className="font-semibold w-8"> </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.task} onResize={(width) => handleColumnResize('task', width)} minWidth={180} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleTaskSort('task')}>
                            <div className="flex items-center gap-1">
                              Task
                              {taskSortColumn === 'task' && (
                                taskSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.taskStatus} onResize={(width) => handleColumnResize('taskStatus', width)} minWidth={110} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleTaskSort('status')}>
                            <div className="flex items-center gap-1">
                              Status
                              {taskSortColumn === 'status' && (
                                taskSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.queue} onResize={(width) => handleColumnResize('queue', width)} minWidth={120} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleTaskSort('queue')}>
                            <div className="flex items-center gap-1">
                              Queue
                              {taskSortColumn === 'queue' && (
                                taskSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.worker} onResize={(width) => handleColumnResize('worker', width)} minWidth={140} className="font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700" onClick={() => handleTaskSort('worker')}>
                            <div className="flex items-center gap-1">
                              Worker
                              {taskSortColumn === 'worker' && (
                                taskSortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </ResizableTableHead>
                          <ResizableTableHead width={columnWidths.startTime} onResize={(width) => handleColumnResize('startTime', width)} minWidth={160} className="font-semibold whitespace-nowrap">Start Time</ResizableTableHead>
                          <ResizableTableHead width={columnWidths.endTime} onResize={(width) => handleColumnResize('endTime', width)} minWidth={160} className="font-semibold whitespace-nowrap">End Time</ResizableTableHead>
                          <ResizableTableHead width={columnWidths.duration} onResize={(width) => handleColumnResize('duration', width)} minWidth={110} className="font-semibold whitespace-nowrap">Duration</ResizableTableHead>
                          <ResizableTableHead width={columnWidths.taskActions} onResize={(width) => handleColumnResize('taskActions', width)} minWidth={220} className="font-semibold whitespace-nowrap">Actions</ResizableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredAndSortedTasks
                          .slice((taskCurrentPage - 1) * taskRowsPerPage, taskCurrentPage * taskRowsPerPage)
                          .map((task, globalIndex) => {
                            const actualIndex = (taskCurrentPage - 1) * taskRowsPerPage + globalIndex;
                            const isExpanded = expandedTasks.has(actualIndex);
                            
                            return (
                              <>
                                <TableRow key={`${task.task}-${actualIndex}`} className="border-b border-slate-100 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750">
                                  <TableCell className="w-8">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => toggleTaskExpansion(actualIndex)}
                                      className="h-6 w-6 p-0"
                                    >
                                      {isExpanded ? 
                                        <ChevronUp className="w-4 h-4" /> : 
                                        <ChevronDown className="w-4 h-4" />
                                      }
                                    </Button>
                                  </TableCell>
                                  <TableCell className="font-medium whitespace-nowrap">{task.task}</TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    <Badge variant={task.status === 'success' ? 'default' : task.status === 'failed' ? 'destructive' : 'secondary'}>
                                      {task.status}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">{task.queue}</TableCell>
                                  <TableCell className="whitespace-nowrap max-w-full truncate" title={task.worker}>{task.worker}</TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    <span className="text-sm">
                                      {task.start ? formatDate(task.start) : "N/A"}
                                    </span>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    <span className="text-sm">
                                      {task.end ? formatDate(task.end) : "N/A"}
                                    </span>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    <span className="text-sm">
                                      {task.start && task.end ? formatDuration(task.start, task.end) : "N/A"}
                                    </span>
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        title="Clear failed task instance"
                                        disabled={clearingTask === task.task || retriggeringTask === task.task}
                                        onClick={() => clearTaskInstance(task)}
                                        className="h-7 px-2 text-xs"
                                      >
                                        {clearingTask === task.task
                                          ? <RefreshCw className="w-3 h-3 animate-spin" />
                                          : <Eraser className="w-3 h-3" />}
                                        <span className="ml-1 hidden sm:inline">Clear</span>
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        title="Edit task parameters"
                                        disabled={clearingTask === task.task || retriggeringTask === task.task}
                                        onClick={() => openEditParamsModal(task)}
                                        className="h-7 px-2 text-xs"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span className="ml-1 hidden sm:inline">Params</span>
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        title="Retrigger this task"
                                        disabled={clearingTask === task.task || retriggeringTask === task.task}
                                        onClick={() => setRetriggerConfirmTask(task)}
                                        className="h-7 px-2 text-xs text-blue-600 border-blue-300 hover:bg-blue-50"
                                      >
                                        {retriggeringTask === task.task
                                          ? <RefreshCw className="w-3 h-3 animate-spin" />
                                          : <RotateCcw className="w-3 h-3" />}
                                        <span className="ml-1 hidden sm:inline">Retrigger</span>
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                                
                                {isExpanded && (
                                  <TableRow key={`${task.task}-${actualIndex}-expanded`}>
                                    <TableCell colSpan={9} className="bg-slate-50 dark:bg-slate-800/50 p-4">
                                      <div className="space-y-4">
                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                          {task.request_json && Object.keys(task.request_json).length > 0 && (
                                            <div>
                                              {renderJsonData(task.request_json, "Request JSON")}
                                            </div>
                                          )}
                                          
                                          {task.response_json && Object.keys(task.response_json).length > 0 && (
                                            <div>
                                              {renderJsonData(task.response_json, "Response JSON")}
                                            </div>
                                          )}
                                        </div>
                                        
                                        {task.start && task.end && (
                                          <div className="mt-3 p-3 bg-white dark:bg-slate-700 rounded border">
                                            <h4 className="text-sm font-medium text-slate-600 dark:text-slate-400 mb-2">Execution Timeline:</h4>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                                              <div>
                                                <span className="font-medium text-slate-500 dark:text-slate-400">Started:</span>
                                                <div className="text-slate-700 dark:text-slate-300">{formatDate(task.start)}</div>
                                              </div>
                                              <div>
                                                <span className="font-medium text-slate-500 dark:text-slate-400">Completed:</span>
                                                <div className="text-slate-700 dark:text-slate-300">{formatDate(task.end)}</div>
                                              </div>
                                              <div>
                                                <span className="font-medium text-slate-500 dark:text-slate-400">Total Duration:</span>
                                                <div className="text-slate-700 dark:text-slate-300 font-medium">{formatDuration(task.start, task.end)}</div>
                                              </div>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </>
                            );
                          })}
                      </TableBody>
                    </Table>
                  </div>

                  {(taskDetails?.tasks?.length ?? 0) > taskRowsPerPage && (
                    <div className="flex items-center justify-between p-2 border-t border-slate-200 dark:border-slate-700 flex-shrink-0 bg-white dark:bg-slate-800">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTaskCurrentPage(prev => Math.max(1, prev - 1))}
                        disabled={taskCurrentPage === 1}
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" />
                        Previous
                      </Button>
                      
                      <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 px-3 py-1">
                        Page {taskCurrentPage} of {Math.ceil((taskDetails?.tasks?.length ?? 0) / taskRowsPerPage)}
                      </Badge>
                      
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTaskCurrentPage(prev => Math.min(Math.ceil((taskDetails?.tasks?.length ?? 0) / taskRowsPerPage), prev + 1))}
                        disabled={taskCurrentPage >= Math.ceil((taskDetails?.tasks?.length ?? 0) / taskRowsPerPage)}
                      >
                        Next
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Retrigger Confirmation Dialog */}
      <Dialog open={!!retriggerConfirmTask} onOpenChange={(open) => { if (!open) setRetriggerConfirmTask(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-blue-500" />
              Retrigger Task
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm">
              Are you sure you want to retrigger task <strong>{retriggerConfirmTask?.task}</strong>?
              <br />
              <span className="text-muted-foreground text-xs mt-1 block">Current status: {retriggerConfirmTask?.status}</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRetriggerConfirmTask(null)}>Cancel</Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => retriggerConfirmTask && retriggerTaskInstance(retriggerConfirmTask)}
              disabled={!!retriggeringTask}
            >
              {retriggeringTask ? <RefreshCw className="w-4 h-4 animate-spin mr-1" /> : <RotateCcw className="w-4 h-4 mr-1" />}
              Retrigger
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Task Params Modal */}
      <Dialog open={showEditParamsModal} onOpenChange={(open) => { if (!open) { setShowEditParamsModal(false); setEditParamsTask(null); setEditParamsError(''); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-5 h-5 text-amber-500" />
              Edit Task Parameters
            </DialogTitle>
            <DialogDescription className="text-sm">
              Edit parameters for task <strong>{editParamsTask?.task}</strong> before retriggering.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <textarea
              value={editParamsJson}
              onChange={(e) => {
                setEditParamsJson(e.target.value);
                setEditParamsError('');
              }}
              className="w-full min-h-[200px] px-3 py-2 font-mono text-xs bg-background border border-input rounded-md resize-y focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="{}"
            />
            {editParamsError && (
              <p className="text-xs text-destructive mt-1">{editParamsError}</p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setShowEditParamsModal(false); setEditParamsTask(null); }}>Cancel</Button>
            <Button
              className="gap-2"
              onClick={() => {
                try {
                  const parsed = JSON.parse(editParamsJson);
                  setShowEditParamsModal(false);
                  if (editParamsTask) {
                    setRetriggerConfirmTask({ ...editParamsTask, request_json: parsed });
                  }
                  setEditParamsTask(null);
                } catch {
                  setEditParamsError('Invalid JSON — please fix before continuing.');
                }
              }}
            >
              <Zap className="w-4 h-4" />
              Use & Retrigger
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pipeline Stages Modal */}
      <Dialog open={showStagesModal} onOpenChange={(open) => { if (!open) { setShowStagesModal(false); setStagesData(null); setStagesAttribution(null); } }}>
        <DialogContent style={dragStages.contentStyle} className="max-w-4xl w-[95vw] h-[85vh] flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-violet-50 dark:from-slate-900 dark:to-violet-900 [&>button]:hidden">
          <DialogHeader {...dragStages.handleProps} className="pb-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="p-2 bg-violet-100 dark:bg-violet-900 rounded-lg mr-3">
                  <Layers className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    Pipeline Stages
                    <Badge variant="secondary" className="bg-violet-100 text-violet-800 dark:bg-violet-900 dark:text-violet-200">
                      {selectedProcessForStages}
                    </Badge>
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400 mt-1">
                    Stage definitions, frozen parameters, and profile drift for this pipeline
                  </DialogDescription>
                  {stagesAttribution && (
                    <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                      <span title={stagesAttribution.created_by ? `ID: ${stagesAttribution.created_by}` : undefined}>
                        Created by: {stagesAttribution.created_by_name || '—'}
                      </span>
                      <span title={stagesAttribution.updated_by ? `ID: ${stagesAttribution.updated_by}` : undefined}>
                        Modified by: {stagesAttribution.updated_by_name || '—'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => selectedProcessForStages && fetchStagesForProcess(selectedProcessForStages)}
                  disabled={stagesLoading}
                  title="Refresh stages"
                  className="text-slate-400 hover:text-violet-600 dark:text-slate-500 dark:hover:text-violet-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <RefreshCw className={`w-4 h-4 ${stagesLoading ? 'animate-spin' : ''}`} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { setShowStagesModal(false); setStagesData(null); }}
                  className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <XCircle className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {stagesLoading ? (
              <div className="flex items-center justify-center py-16">
                <div className="text-center">
                  <LoadingSpinner className="mx-auto mb-4 text-violet-600" />
                  <p className="text-slate-600 dark:text-slate-400 font-medium">Loading stages...</p>
                </div>
              </div>
            ) : !stagesData || stagesData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <Layers className="w-12 h-12 text-slate-300 dark:text-slate-600 mb-4" />
                <p className="text-slate-500 dark:text-slate-400 font-medium">No stages found for this pipeline</p>
                <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">The pipeline may not be deployed or has no stages configured</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 mb-2">
                  <Badge variant="outline" className="bg-violet-50 dark:bg-violet-950/30 text-violet-700 border-violet-300">
                    {stagesData.length} stage{stagesData.length !== 1 ? 's' : ''}
                  </Badge>
                </div>
                {stagesData.map((stage, idx) => {
                  const stageName = stage.stage_name || stage.name || `Stage ${idx + 1}`;
                  const stepName = stage.step_name || stage.node_name || '';
                  const stageType = stage.stage_type || stage.type;
                  const params = stage.frozen_params || stage.params || stage.config;
                  const hasDrift = stage.profile_drift === true;
                  const extraKeys = Object.keys(stage).filter(k => !['stage_name','name','step_name','node_name','stage_type','type','params','frozen_params','config','profile_drift'].includes(k));
                  const isExpanded = expandedStages.has(idx);
                  return (
                    <div key={idx} className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                      <button
                        type="button"
                        onClick={() => toggleStageExpansion(idx)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors text-left"
                        aria-expanded={isExpanded}
                      >
                        <div className="flex items-center gap-3">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                          )}
                          <div className="flex items-center justify-center w-7 h-7 rounded-full bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300 text-xs font-bold">
                            {idx + 1}
                          </div>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">{stageName}</span>
                          {stepName && stepName !== stageName && (
                            <Badge variant="outline" className="text-xs font-mono bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-violet-300">{stepName}</Badge>
                          )}
                          {stageType && (
                            <Badge variant="outline" className="text-xs bg-blue-50 dark:bg-blue-950/30 text-blue-700 border-blue-300">{stageType}</Badge>
                          )}
                        </div>
                        {hasDrift && (
                          <Badge variant="outline" className="text-xs bg-orange-50 dark:bg-orange-950/30 text-orange-700 border-orange-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Profile Drift
                          </Badge>
                        )}
                      </button>
                      {isExpanded && (
                      <div className="px-4 py-3 space-y-2">
                        {params && Object.keys(params).length > 0 ? (
                          <div>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Parameters</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {Object.entries(params).map(([key, val]) => (
                                <div key={key} className="flex items-start gap-2 text-xs bg-slate-50 dark:bg-slate-700/50 rounded px-2 py-1.5 min-w-0">
                                  <span className="font-medium text-slate-500 dark:text-slate-400 min-w-[80px] shrink-0">{key}:</span>
                                  <ParamValue value={val} />
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic">No parameters</p>
                        )}
                        {extraKeys.length > 0 && (
                          <div className="pt-1">
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Additional Info</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {extraKeys.map(key => (
                                <div key={key} className="flex items-start gap-2 text-xs bg-slate-50 dark:bg-slate-700/50 rounded px-2 py-1.5 min-w-0">
                                  <span className="font-medium text-slate-500 dark:text-slate-400 min-w-[80px] shrink-0">{key}:</span>
                                  <ParamValue value={stage[key]} />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Level 3 — Package Inspect Modal */}
      <Dialog open={showInspectModal} onOpenChange={(open) => { if (!open) { setShowInspectModal(false); setInspectPackage(null); setEditingStageIdx(null); setPreviewResult(null); } }}>
        <DialogContent style={dragInspect.contentStyle} className="max-w-7xl w-[95vw] h-[95vh] flex flex-col overflow-hidden bg-gradient-to-br from-slate-50 to-indigo-50 dark:from-slate-900 dark:to-indigo-900 [&>button]:hidden">
          <DialogHeader {...dragInspect.handleProps} className="pb-2 border-b border-slate-200 dark:border-slate-700 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900 rounded-lg">
                  <ZoomIn className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    Package Inspect
                    {inspectPackage?.label && (
                      <Badge variant="secondary" className="bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200 max-w-[200px] truncate">{inspectPackage.label}</Badge>
                    )}
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400 mt-0.5 text-xs">
                    {inspectPackage?.package_id && <code className="bg-slate-100 dark:bg-slate-800 px-1 rounded">{inspectPackage.package_id}</code>}
                    {inspectPackage?.overall_status && (
                      <Badge variant="outline" className={`ml-2 text-xs ${inspectPackage.overall_status === 'success' ? 'bg-green-50 text-green-700 border-green-300' : inspectPackage.overall_status === 'failed' ? 'bg-red-50 text-red-700 border-red-300' : 'bg-orange-50 text-orange-700 border-orange-300'}`}>{inspectPackage.overall_status}</Badge>
                    )}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => inspectPackage && fetchInspectStages(inspectPackage)}
                  disabled={packageStagesLoading}
                  title="Refresh stage details"
                  className="text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full p-2"
                >
                  <RefreshCw className={`w-4 h-4 ${packageStagesLoading ? 'animate-spin' : ''}`} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setShowInspectModal(false); setInspectPackage(null); }} className="rounded-full p-2 text-slate-400 hover:text-slate-600">
                  <XCircle className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {packageStagesLoading ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="text-center">
                      <LoadingSpinner className="mx-auto mb-4 text-indigo-600" />
                      <p className="text-slate-600 dark:text-slate-400">Loading stage details...</p>
                    </div>
                  </div>
            ) : packageStages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Layers className="w-12 h-12 text-slate-300 dark:text-slate-600 mb-4" />
                    <p className="text-slate-500 dark:text-slate-400 font-medium">No stage details available</p>
                    <p className="text-sm text-slate-400 mt-1">Stage data may not be available for this package</p>
                  </div>
            ) : (
                  <div className="space-y-4">
                    {packageStages.map((stage, si) => {
                      // step_name is the real id; node_semantic is the executor kind ("worker").
                      const stageName = stage.task || stage.node_semantic || `Stage ${si + 1}`;
                      const stStatus = stage.status || '';
                      const isFailed = stStatus === 'failed' || stStatus === 'error' || stStatus === 'quarantined';
                      // Prefer the backend's explicit retriggerable flag; fall back to status.
                      const canRetrigger = stage.retriggerable !== undefined ? stage.retriggerable : isFailed;
                      const isEditing = editingStageIdx === si;
                      const fromStep = stage.task || stage.node_semantic || String(si);
                      const statusBadgeClass = stStatus === 'success' || stStatus === 'completed' ? 'bg-green-100 text-green-800 border-green-300'
                        : isFailed ? 'bg-red-100 text-red-800 border-red-300'
                        : stStatus === 'running' ? 'bg-blue-100 text-blue-800 border-blue-300'
                        : 'bg-slate-100 text-slate-700 border-slate-300';
                      return (
                        <div key={si} className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                          {/* Stage header */}
                          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                            <div className="flex items-center gap-3 flex-wrap">
                              <div className="flex items-center justify-center w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 text-xs font-bold">{si + 1}</div>
                              <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{stageName}</span>
                              {stage.step_type && <Badge variant="outline" className="text-xs bg-slate-50 text-slate-600 border-slate-300">{stage.step_type}</Badge>}
                              <Badge variant="outline" className={`text-xs ${statusBadgeClass}`}>{stStatus || '—'}</Badge>
                              {stage.attempt != null && <span className="text-xs text-slate-400">Attempt {stage.attempt}</span>}
                              {stage.queue && <span className="text-xs text-slate-400">Queue: {stage.queue}</span>}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button size="sm" variant="outline" className="text-xs h-7 gap-1 text-violet-700 border-violet-300 hover:bg-violet-50" disabled={artifactsLoadingStage === si} onClick={() => fetchStageArtifacts(stage, si)}>
                                {artifactsLoadingStage === si ? <RefreshCw className="w-3 h-3 animate-spin" /> : <FileText className="w-3 h-3" />}
                                {stageArtifacts[si] !== undefined ? 'Hide Output' : 'View Output'}
                              </Button>
                              {canRetrigger && (
                                <Button size="sm" variant="outline" className="text-xs h-7 gap-1 text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => {
                                  if (isEditing) { setEditingStageIdx(null); } else {
                                    setEditingStageIdx(si);
                                    setEditingStageConfig(JSON.stringify(stage.step_config || stage.request_json || {}, null, 2));
                                    setEditingStageConfigError('');
                                    setPreviewResult(null);
                                  }
                                }}>
                                  <Pencil className="w-3 h-3" />{isEditing ? 'Cancel Edit' : 'Edit Params'}
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Timing */}
                          {(stage.start || stage.end) && (
                            <div className="px-4 py-1.5 flex gap-4 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800">
                              {stage.start && <span>Started: {formatDate(stage.start)}</span>}
                              {stage.end && <span>Completed: {formatDate(stage.end)}</span>}
                            </div>
                          )}

                          {/* Error */}
                          {stage.error && (
                            <div className="px-4 py-2 bg-red-50 dark:bg-red-950/20 border-b border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-400">
                              <span className="font-semibold">Error: </span>{stage.error}
                            </div>
                          )}

                          {/* Text processing: cosmetic filters that raised; the text passed on unchanged. */}
                          {Array.isArray(stage.response_json?.filters_skipped) && stage.response_json.filters_skipped.length > 0 && (
                            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
                              <span className="font-semibold">Filters skipped (text passed on unchanged): </span>
                              {stage.response_json.filters_skipped.join('; ')}
                            </div>
                          )}

                          {stage.note && (
                            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
                              <span className="font-semibold">Note: </span>{stage.note}
                            </div>
                          )}

                          {/* Inline edit params */}
                          {isEditing && (
                            <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-800 space-y-2">
                              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 uppercase tracking-wide">Edit Step Config (JSON)</p>
                              <textarea
                                value={editingStageConfig}
                                onChange={e => { setEditingStageConfig(e.target.value); setEditingStageConfigError(''); }}
                                className="w-full min-h-[160px] px-3 py-2 font-mono text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-md resize-y focus:outline-none focus:ring-2 focus:ring-amber-400"
                              />
                              {editingStageConfigError && <p className="text-xs text-red-600">{editingStageConfigError}</p>}
                              {/* Preview result */}
                              {previewResult && (
                                <div className={`mt-2 p-3 bg-white dark:bg-slate-900 rounded border ${previewResult.refused ? 'border-red-300 dark:border-red-700' : 'border-green-300 dark:border-green-700'}`}>
                                  <div className="flex items-center justify-between mb-1">
                                    <p className={`text-xs font-semibold ${previewResult.refused ? 'text-red-700' : 'text-green-700'}`}>
                                      {previewResult.refused ? 'Preview — retrigger would be refused' : `Preview — ${Array.isArray(previewResult.affected_steps) ? previewResult.affected_steps.length : 0} step(s) will re-run:`}
                                    </p>
                                    <Button variant="ghost" size="sm" className="h-5 w-5 p-0 text-slate-400 hover:text-slate-700" onClick={() => setPreviewResult(null)} title="Close preview">
                                      <XCircle className="w-4 h-4" />
                                    </Button>
                                  </div>
                                  {!previewResult.refused && Array.isArray(previewResult.affected_steps) && previewResult.affected_steps.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {previewResult.affected_steps.map((s: string, i: number) => (
                                        <Badge key={i} variant="outline" className="text-xs bg-green-50 text-green-700 border-green-300">{s}</Badge>
                                      ))}
                                    </div>
                                  )}
                                  {/* Whole-job steps run once over all of the job's documents — re-running them costs LLM calls and graph writes. */}
                                  {Array.isArray(previewResult.whole_job_steps) && previewResult.whole_job_steps.length > 0 && (
                                    <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1.5 flex items-start gap-1">
                                      <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                                      <span>Also re-runs whole-job step(s) over all of this job's documents: <span className="font-medium">{previewResult.whole_job_steps.join(', ')}</span>. This repeats their LLM calls and graph writes.</span>
                                    </p>
                                  )}
                                  {Array.isArray(previewResult.queued_behind) && previewResult.queued_behind.length > 0 && (
                                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 flex items-start gap-1">
                                      <Clock className="w-3 h-3 mt-0.5 shrink-0" />
                                      <span>Will wait for {previewResult.queued_behind.length} other active run(s) of this pipeline: {previewResult.queued_behind.join(', ')}</span>
                                    </p>
                                  )}
                                  {previewResult.note && <p className={`text-[11px] mt-1.5 ${previewResult.refused ? 'text-red-700 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{previewResult.note}</p>}
                                </div>
                              )}
                              <div className="flex gap-2 pt-1">
                                <Button size="sm" variant="outline" className="text-xs h-7 gap-1 text-blue-700 border-blue-300 hover:bg-blue-50" disabled={previewLoading}
                                  onClick={() => {
                                    const trimmed = (editingStageConfig || '').trim();
                                    let cfg: any;
                                    try { cfg = trimmed === '' ? {} : JSON.parse(trimmed); }
                                    catch { setEditingStageConfigError('Invalid JSON — fix the config before previewing.'); return; }
                                    setEditingStageConfigError('');
                                    previewRetrigger(stage, fromStep, cfg, si);
                                  }}>
                                  {previewLoading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Eye className="w-3 h-3" />}
                                  Preview
                                </Button>
                                <Button size="sm" variant="default" className="text-xs h-7 gap-1 bg-indigo-600 hover:bg-indigo-700" disabled={!!retriggerLoadingStage}
                                  onClick={() => {
                                    const trimmed = (editingStageConfig || '').trim();
                                    let cfg: any;
                                    try { cfg = trimmed === '' ? {} : JSON.parse(trimmed); }
                                    catch { setEditingStageConfigError('Invalid JSON — fix the config before retriggering.'); return; }
                                    setEditingStageConfigError('');
                                    retriggerStage(stage, fromStep, cfg);
                                  }}>
                                  {retriggerLoadingStage === fromStep ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                                  Retrigger from here
                                </Button>
                              </div>
                            </div>
                          )}

                          {/* Request / Response JSON (worker payloads from step.task) */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-0 divide-x divide-slate-200 dark:divide-slate-700">
                            <div className="px-4 py-3 min-w-0">
                              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Request</p>
                              {stage.request_json != null ? (
                                <ParamValue value={stage.request_json} />
                              ) : <p className="text-xs text-slate-400 italic">No request data</p>}
                            </div>
                            <div className="px-4 py-3 min-w-0">
                              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Response</p>
                              {stage.response_json != null ? (
                                <ParamValue value={stage.response_json} />
                              ) : <p className="text-xs text-slate-400 italic">No response data</p>}
                            </div>
                          </div>

                          {/* Output artifacts ([View output]) */}
                          {stageArtifacts[si] !== undefined && (
                            <div className="px-4 py-3 bg-violet-50/60 dark:bg-violet-950/20 border-t border-violet-200 dark:border-violet-900">
                              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5" /> Output Artifacts
                              </p>
                              {(() => {
                                const art = stageArtifacts[si] as StageArtifactsView;
                                if (art.error) {
                                  return <p role="alert" className="text-xs text-red-700 dark:text-red-300">{art.error}</p>;
                                }
                                if (art.descriptors.length === 0) {
                                  return <p className="text-xs text-slate-400 italic">No artifacts produced by this step.</p>;
                                }
                                return (
                                  <div className="space-y-2">
                                    {art.reads.map((read, index) => (
                                      <ArtifactReadPanel key={`${read.descriptor.handle || read.descriptor.kind || 'artifact'}-${index}`} read={read} />
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Job Confirmation Dialog */}
      <Dialog open={!!jobToDelete} onOpenChange={(open) => { if (!open) setJobToDelete(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Delete Job Run
            </DialogTitle>
            <DialogDescription className="pt-2 text-sm text-slate-700 dark:text-slate-300">
              Are you sure you want to delete job run{' '}
              <strong>{jobToDelete?.dag_run_id || jobToDelete?.job_name}</strong>?
              <br />
              <span className="text-xs text-muted-foreground mt-1 block">This action cannot be undone.</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setJobToDelete(null)} disabled={deletingJobRun}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={deleteJobRun}
              disabled={deletingJobRun}
            >
              {deletingJobRun ? <RefreshCw className="w-4 h-4 animate-spin mr-1" /> : <Trash2 className="w-4 h-4 mr-1" />}
              {deletingJobRun ? 'Deleting...' : 'Delete Job'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}