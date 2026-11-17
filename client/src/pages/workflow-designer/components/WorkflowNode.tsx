import { memo, useMemo } from 'react';
import { Handle, Position, type NodeProps } from 'reactflow';
import {
  Download,
  FileText,
  RefreshCw,
  Scissors,
  Brain,
  Upload,
  GitMerge,
  HelpCircle,
  AlertTriangle,
  CheckCircle2,
  MousePointerClick,
  GitFork,
  Zap,
  Database,
  Network,
  Filter,
  Search,
  Bot,
  Globe,
  ShieldCheck,
  Clock,
  Loader2,
} from 'lucide-react';
import { useWorkflowStore } from '../workflowStore';
import type { WorkflowNodeInstance } from '../types';

// ─── Node theme registry ───────────────────────────────────────────────────
type NodeTheme = {
  icon: React.ComponentType<any>;
  gradient: string;
  accent: string;
  bgTint: string;
  handleIn: string;
  handleOut: string;
  category: string;
};

const NODE_THEME: Record<string, NodeTheme> = {
  ingest:         { icon: Download,   gradient: 'from-blue-500 to-blue-600',     accent: '#3B82F6', bgTint: 'rgba(59,130,246,0.06)',   handleIn: '#93C5FD', handleOut: '#3B82F6', category: 'Source'     },
  parser:         { icon: FileText,   gradient: 'from-violet-500 to-purple-600', accent: '#8B5CF6', bgTint: 'rgba(139,92,246,0.06)',   handleIn: '#C4B5FD', handleOut: '#8B5CF6', category: 'Processing' },
  textprocessing: { icon: RefreshCw,  gradient: 'from-cyan-500 to-teal-600',     accent: '#06B6D4', bgTint: 'rgba(6,182,212,0.06)',    handleIn: '#67E8F9', handleOut: '#06B6D4', category: 'Processing' },
  chunking:       { icon: Scissors,   gradient: 'from-amber-500 to-orange-500',  accent: '#F59E0B', bgTint: 'rgba(245,158,11,0.06)',   handleIn: '#FCD34D', handleOut: '#F59E0B', category: 'Processing' },
  vectorize:      { icon: Brain,      gradient: 'from-pink-500 to-rose-600',     accent: '#EC4899', bgTint: 'rgba(236,72,153,0.06)',   handleIn: '#F9A8D4', handleOut: '#EC4899', category: 'Embedding'  },
  export:         { icon: Upload,     gradient: 'from-emerald-500 to-green-600', accent: '#10B981', bgTint: 'rgba(16,185,129,0.06)',   handleIn: '#6EE7B7', handleOut: '#10B981', category: 'Output'     },
  merge_gateway:  { icon: GitMerge,   gradient: 'from-indigo-500 to-blue-600',   accent: '#6366F1', bgTint: 'rgba(99,102,241,0.06)',   handleIn: '#A5B4FC', handleOut: '#6366F1', category: 'Control'    },
  decision:       { icon: GitFork,    gradient: 'from-orange-400 to-amber-500',  accent: '#F97316', bgTint: 'rgba(249,115,22,0.06)',   handleIn: '#FDB07A', handleOut: '#F97316', category: 'Control'    },
  classification: { icon: Filter,     gradient: 'from-teal-500 to-cyan-600',     accent: '#14B8A6', bgTint: 'rgba(20,184,166,0.06)',   handleIn: '#5EEAD4', handleOut: '#14B8A6', category: 'Processing' },
  extraction:     { icon: Search,     gradient: 'from-purple-500 to-violet-600', accent: '#A855F7', bgTint: 'rgba(168,85,247,0.06)',   handleIn: '#D8B4FE', handleOut: '#A855F7', category: 'Processing' },
  retrieval:      { icon: Database,   gradient: 'from-sky-500 to-blue-500',      accent: '#0EA5E9', bgTint: 'rgba(14,165,233,0.06)',   handleIn: '#7DD3FC', handleOut: '#0EA5E9', category: 'Retrieval'  },
  llm:            { icon: Bot,        gradient: 'from-fuchsia-500 to-purple-600',accent: '#D946EF', bgTint: 'rgba(217,70,239,0.06)',   handleIn: '#F0ABFC', handleOut: '#D946EF', category: 'LLM'        },
  api:            { icon: Globe,      gradient: 'from-slate-500 to-gray-600',    accent: '#64748B', bgTint: 'rgba(100,116,139,0.06)',  handleIn: '#CBD5E1', handleOut: '#64748B', category: 'API'        },
  webhook:        { icon: Zap,        gradient: 'from-yellow-500 to-amber-500',  accent: '#EAB308', bgTint: 'rgba(234,179,8,0.06)',    handleIn: '#FDE047', handleOut: '#EAB308', category: 'Source'     },
  network:        { icon: Network,    gradient: 'from-blue-600 to-indigo-600',   accent: '#2563EB', bgTint: 'rgba(37,99,235,0.06)',    handleIn: '#93C5FD', handleOut: '#2563EB', category: 'API'        },
  security:       { icon: ShieldCheck,gradient: 'from-green-600 to-emerald-600', accent: '#16A34A', bgTint: 'rgba(22,163,74,0.06)',    handleIn: '#86EFAC', handleOut: '#16A34A', category: 'Control'    },
};

const DEFAULT_THEME: NodeTheme = {
  icon: HelpCircle,
  gradient: 'from-gray-400 to-gray-500',
  accent: '#6B7280',
  bgTint: 'rgba(107,114,128,0.05)',
  handleIn: '#D1D5DB',
  handleOut: '#6B7280',
  category: 'Other',
};

const CATEGORY_COLORS: Record<string, string> = {
  Source:     'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  Processing: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
  Embedding:  'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300',
  Output:     'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  Control:    'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  Retrieval:  'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  LLM:        'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-300',
  API:        'bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300',
  Other:      'bg-gray-100 text-gray-600 dark:bg-gray-900/40 dark:text-gray-400',
};

interface WorkflowNodeData {
  nodeInstance: WorkflowNodeInstance;
  quickRunStatus?: string;
}

// ─── Port layout helper ────────────────────────────────────────────────────
function portTopPercent(idx: number, total: number): string {
  if (total === 1) return '50%';
  // Distribute evenly between 25% and 75%
  const step = 50 / (total - 1);
  return `${25 + idx * step}%`;
}

// ─── Handle subcomponents ─────────────────────────────────────────────────
// INPUT handle: LEFT side, circle with inner dot — indicates "receives data"
function InputHandle({
  portName,
  portLabel,
  portTypes,
  idx,
  total,
  accentIn,
}: Readonly<{
  portName: string;
  portLabel: string;
  portTypes: string[];
  idx: number;
  total: number;
  accentIn: string;
}>) {
  const top = portTopPercent(idx, total);
  const typeStr = portTypes.length > 0 ? ` · ${portTypes.join(', ')}` : '';
  return (
    <Handle
      type="target"
      position={Position.Left}
      id={portName}
      title={`IN: ${portLabel}${typeStr}`}
      style={{
        top,
        left: -7,
        width: 14,
        height: 14,
        borderRadius: '50%',
        background: '#FFFFFF',
        border: `2.5px solid ${accentIn}`,
        boxShadow: `0 0 0 2px ${accentIn}22, inset 0 0 0 3px ${accentIn}`,
        cursor: 'crosshair',
        zIndex: 10,
      }}
    />
  );
}

// OUTPUT handle: RIGHT side, rotated diamond — indicates "sends data"
function OutputHandle({
  portName,
  portLabel,
  portTypes,
  idx,
  total,
  accentOut,
}: Readonly<{
  portName: string;
  portLabel: string;
  portTypes: string[];
  idx: number;
  total: number;
  accentOut: string;
}>) {
  const top = portTopPercent(idx, total);
  const typeStr = portTypes.length > 0 ? ` · ${portTypes.join(', ')}` : '';  let handleColor = accentOut;
  const pl = portName.toLowerCase();
  if (pl.includes('true') || pl.includes('success')) handleColor = '#10B981';
  else if (pl.includes('false') || pl.includes('fail') || pl.includes('error')) handleColor = '#EF4444';

  return (
    <Handle
      type="source"
      position={Position.Right}
      id={portName}
      title={`OUT: ${portLabel}${typeStr}`}
      style={{
        top,
        right: -8,
        width: 14,
        height: 14,
        borderRadius: 2,
        transform: 'translateY(-50%) rotate(45deg)',
        background: handleColor,
        border: `2px solid white`,
        boxShadow: `0 1px 4px ${handleColor}66`,
        cursor: 'crosshair',
        zIndex: 10,
      }}
    />
  );
}

// ─── Status badge section (extracted to reduce cognitive complexity) ──────
function NodeStatusSection({ nodeInstance, nodeType, nodeErrors, hasError, hasWarning, theme }: Readonly<{
  nodeInstance: WorkflowNodeInstance;
  nodeType: import('../types').NodeTypeInfo | undefined;
  nodeErrors: import('../types').ValidationIssue[];
  hasError: boolean;
  hasWarning: boolean;
  theme: NodeTheme;
}>) {
  const warningCount = nodeErrors.filter(e => e.severity === 'warning').length;
  return (
    <div className="px-3 py-2 space-y-1.5">
      {nodeType?.profile_type && (
        nodeInstance.profile_name ? (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg" style={{ background: theme.bgTint }}>
            <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
            <span className="text-[10px] text-foreground/70 truncate">{nodeInstance.profile_name}</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40">
            <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
            <span className="text-[10px] text-amber-600 dark:text-amber-400 italic">No profile selected</span>
          </div>
        )
      )}
      {nodeInstance.inline_config?.merge_mode && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100/50 dark:border-indigo-800/30">
          <GitMerge className="w-2.5 h-2.5 text-indigo-500" />
          <span className="text-[9px] text-indigo-600 dark:text-indigo-400 font-semibold uppercase tracking-wide">
            {nodeInstance.inline_config.merge_mode.replaceAll('_', ' ')}
          </span>
        </div>
      )}
      {hasError && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200/50 dark:border-red-800/30">
          <AlertTriangle className="w-3 h-3 text-red-500 shrink-0" />
          <span className="text-[10px] text-red-600 dark:text-red-400 font-medium">
            {nodeErrors.length} issue{nodeErrors.length === 1 ? '' : 's'}
          </span>
        </div>
      )}
      {!hasError && hasWarning && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200/50 dark:border-yellow-800/30">
          <AlertTriangle className="w-3 h-3 text-yellow-500 shrink-0" />
          <span className="text-[10px] text-yellow-600 dark:text-yellow-400 font-medium">
            {warningCount} warning{warningCount === 1 ? '' : 's'}
          </span>
        </div>
      )}
      {!nodeType?.profile_type && !nodeInstance.inline_config?.merge_mode && !hasError && !hasWarning && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg" style={{ background: theme.bgTint }}>
          <CheckCircle2 className="w-3 h-3 text-emerald-500/80 shrink-0" />
          <span className="text-[10px] text-muted-foreground/70">Configured</span>
        </div>
      )}
    </div>
  );
}

// ─── Main node component ───────────────────────────────────────────────────
function WorkflowNodeComponent({ data, selected }: NodeProps<WorkflowNodeData>) {
  const { nodeInstance, quickRunStatus } = data;
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);

  const nodeType = useMemo(
    () => nodeTypeRegistry.find((nt) => nt.type_key === nodeInstance.type_key),
    [nodeTypeRegistry, nodeInstance.type_key]
  );

  const nodeErrors = useMemo(
    () => validationIssues.filter((i) => i.node_id === nodeInstance.id),
    [validationIssues, nodeInstance.id]
  );

  const hasError  = nodeErrors.some((e) => e.severity === 'error');
  const hasWarning = nodeErrors.some((e) => e.severity === 'warning');
  const isUnconfigured = !!(nodeType?.profile_type && !nodeInstance.profile_name);

  const theme = NODE_THEME[nodeInstance.type_key] || DEFAULT_THEME;
  const IconComponent = theme.icon;

  const inputPorts  = nodeType?.input_ports  || [];
  const outputPorts = nodeType?.output_ports || [];

  // Fallback single port when registry gives empty arrays
  const hasRegistryInputs  = !!(nodeType && nodeType.input_ports.length > 0);
  const hasRegistryOutputs = !!(nodeType && nodeType.output_ports.length > 0);
  const showFallbackIn  = !hasRegistryInputs  && !!nodeType;
  const showFallbackOut = !hasRegistryOutputs && !!nodeType;

  const effectiveInputs  = showFallbackIn  ? [{ name: 'in',  label: 'Input',  ref_types: [], required: false }] : inputPorts;
  const effectiveOutputs = showFallbackOut ? [{ name: 'out', label: 'Output', ref_types: [], required: false }] : outputPorts;

  const categoryLabel = nodeType?.category || theme.category;
  const catClass = CATEGORY_COLORS[categoryLabel] || CATEGORY_COLORS.Other;

  // Ring / shadow based on state
  let ringClass = 'shadow-md hover:shadow-xl hover:shadow-black/8 dark:hover:shadow-black/30';
  if (hasWarning) ringClass = 'ring-1 ring-yellow-300/60 shadow-sm';
  if (isUnconfigured) ringClass = 'ring-1 ring-amber-300/60 shadow-sm';
  if (hasError) ringClass = 'ring-1 ring-red-400/70 shadow-md shadow-red-100/60 dark:shadow-red-900/20';
  if (selected) ringClass = 'ring-2 ring-primary/80 ring-offset-1 ring-offset-background shadow-xl shadow-primary/10';

  // Quick run status ring overrides
  if (quickRunStatus === 'running' || quickRunStatus === 'in_progress') {
    ringClass = 'ring-2 ring-blue-500 animate-pulse shadow-lg shadow-blue-200 dark:shadow-blue-900/30';
  } else if (quickRunStatus === 'completed') {
    ringClass = 'ring-2 ring-emerald-500 shadow-md shadow-emerald-100 dark:shadow-emerald-900/20';
  } else if (quickRunStatus === 'failed') {
    ringClass = 'ring-2 ring-red-500 shadow-md shadow-red-100 dark:shadow-red-900/20';
  } else if (quickRunStatus === 'awaiting_approval') {
    ringClass = 'ring-2 ring-amber-500 animate-pulse shadow-lg shadow-amber-200 dark:shadow-amber-900/30';
  }

  return (
    <div
      className={`group relative rounded-xl transition-all duration-200 min-w-[200px] max-w-[240px] border border-border/60 ${ringClass}`}
      style={{
        background: 'hsl(var(--card))',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* ── Accent top bar ─────────────────────────────────────────── */}
      <div
        className="absolute top-0 left-4 right-4 h-[2.5px] rounded-b-full"
        style={{ background: `linear-gradient(90deg, ${theme.accent}cc, ${theme.accent}44)` }}
      />

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 px-3 pt-3 pb-2">
        {/* Icon bubble */}
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br ${theme.gradient} shadow-md`}
          style={{ boxShadow: `0 4px 12px ${theme.accent}44` }}
        >
          <IconComponent className="w-4.5 h-4.5 text-white" strokeWidth={2} />
        </div>

        {/* Title + step_name */}
        <div className="flex-1 min-w-0">
          <div className="text-xs font-bold text-foreground truncate leading-tight tracking-tight">
            {nodeType?.display_name || nodeInstance.type_key}
          </div>
          <div className="text-xs text-muted-foreground/80 truncate font-mono leading-tight mt-0.5">
            {nodeInstance.step_name}
          </div>
          {quickRunStatus && (
            <div className="flex items-center gap-1 mt-1">
              {quickRunStatus === 'running' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-blue-100 text-blue-700">
                  <Loader2 className="w-2.5 h-2.5 animate-spin" /> Running
                </span>
              )}
              {quickRunStatus === 'completed' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="w-2.5 h-2.5" /> Done
                </span>
              )}
              {quickRunStatus === 'failed' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-red-100 text-red-700">
                  <AlertTriangle className="w-2.5 h-2.5" /> Failed
                </span>
              )}
              {quickRunStatus === 'awaiting_approval' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-amber-100 text-amber-700 animate-pulse">
                  <Clock className="w-2.5 h-2.5" /> Approve
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Category badge ──────────────────────────────────────────── */}
      <div className="px-3 pb-1.5 flex items-center gap-1.5">
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${catClass}`}>
          {categoryLabel}
        </span>
        {(nodeType?.deprecated || nodeType?.status === 'deprecated') && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
            deprecated
          </span>
        )}
        {nodeType?.status === 'retired' && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400">
            retired
          </span>
        )}
      </div>

      {/* ── Divider ────────────────────────────────────────────────── */}
      <div className="mx-3 h-px bg-border/40" />

      {/* ── Body: status badges ─────────────────────────────────────── */}
      <NodeStatusSection
        nodeInstance={nodeInstance}
        nodeType={nodeType}
        nodeErrors={nodeErrors}
        hasError={hasError}
        hasWarning={hasWarning}
        theme={theme}
      />

      {/* ── Port count footer ────────────────────────────────────────── */}
      {(effectiveInputs.length > 0 || effectiveOutputs.length > 0) && (
        <div className="mx-3 mb-2.5 mt-0.5 flex items-center justify-between">
          {effectiveInputs.length > 0 ? (
            <span className="text-[8.5px] text-muted-foreground/60 flex items-center gap-0.5">
              <span
                className="inline-block w-2 h-2 rounded-full border border-current mr-0.5"
                style={{ background: theme.handleIn }}
              />
              {effectiveInputs.length} in
            </span>
          ) : <span />}
          {effectiveOutputs.length > 0 && (
            <span className="text-[8.5px] text-muted-foreground/60 flex items-center gap-0.5">
              {effectiveOutputs.length} out
              <span
                className="inline-block w-2 h-2 ml-0.5"
                style={{
                  background: theme.handleOut,
                  transform: 'rotate(45deg)',
                  borderRadius: 1,
                }}
              />
            </span>
          )}
        </div>
      )}

      {/* ── Hover tooltip: click to configure ───────────────────────── */}
      <div className="absolute inset-x-0 -bottom-6 flex justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20">
        <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-foreground/85 text-background text-[8px] font-medium shadow-lg whitespace-nowrap">
          <MousePointerClick className="w-2.5 h-2.5" />
          Click to configure
        </div>
      </div>

      {/* ── Input Handles (LEFT, circle) ─────────────────────────────── */}
      {effectiveInputs.map((port, idx) => (
        <InputHandle
          key={`in-${port.name}`}
          portName={port.name}
          portLabel={port.label || port.name}
          portTypes={port.ref_types || []}
          idx={idx}
          total={effectiveInputs.length}
          accentIn={theme.handleIn}
        />
      ))}

      {/* ── Output Handles (RIGHT, diamond) ──────────────────────────── */}
      {effectiveOutputs.map((port, idx) => (
        <OutputHandle
          key={`out-${port.name}`}
          portName={port.name}
          portLabel={port.label || port.name}
          portTypes={port.ref_types || []}
          idx={idx}
          total={effectiveOutputs.length}
          accentOut={theme.handleOut}
        />
      ))}
    </div>
  );
}

export default memo(WorkflowNodeComponent);
