import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  X, ChevronDown, ChevronRight, Settings2, Trash2,
  ArrowLeftCircle, ArrowRightCircle, AlertCircle, Loader2,
  Sliders, Database, ArrowLeft, AlertTriangle, Plus
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useWorkflowStore } from '../workflowStore';
import { workflowApi } from '../workflowApi';
import type { NodeTypeInfo, CapabilitySchemaField, WorkflowNodeInstance, WorkflowEdge, ConfigFieldSpec, WhenClause, VariableBinding, NodeCondition } from '../types';
import type { PipelineVariable } from '../workflowStore';
import { DecisionRuleBuilder, BranchMapping, DecisionSimulate } from './DecisionConfig';
import { SwitchCasesEditor, SwitchOnPicker, MergeKeysPicker, type ConfigFieldContext } from './ConfigFieldWidgets';
import NodeRunTab from './NodeRunTab';

// ─── evaluateWhen: conditional field visibility ─────────────────
function evaluateWhen(when: WhenClause | undefined, config: Record<string, any> | undefined): boolean {
  if (!when) return true;
  const val = config?.[when.field];
  switch (when.op) {
    case 'exists': return val !== undefined && val !== null && val !== '';
    case 'absent': return val === undefined || val === null || val === '';
    case 'eq': return String(val) === String(when.value);
    case 'neq': return String(val) !== String(when.value);
    case 'in': return Array.isArray(when.value) ? when.value.map(String).includes(String(val)) : false;
    default: return true;
  }
}

// ─── Utility: human-readable label from snake_case ─────────────
function humanize(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ─── Profile type → display label ──────────────────────────────
const PROFILE_LABEL: Record<string, string> = {
  parsing: 'Parser Profile',
  import: 'Import Profile',
  chunking: 'Chunking Profile',
  text_processing: 'Text Processing Profile',
  embedding: 'Embedding Profile',
  export: 'Export Profile',
  classification: 'Classification Profile',
  extraction: 'Extraction Profile',
  // Without this the generic fallback renders "Kg Export Profile".
  // (`entity_extraction` needs no entry — the fallback already humanises it
  // correctly to "Entity Extraction Profile".)
  kg_export: 'Graph Export Profile',
};

// ─── Node semantic helpers (match prototype) ───────────────────
const CONTROL_SEMANTICS = new Set(['noop', 'passthrough', 'split', 'merge', 'decision', 'switch', 'approval']);
const PURE_CONTROL_SEMANTICS = new Set(['noop', 'passthrough', 'split', 'merge', 'decision', 'switch']);
const TYPE_KEY_SEMANTIC_FALLBACK: Record<string, string> = {
  noop: 'noop', passthrough: 'passthrough', split: 'split', merge: 'merge',
  decision: 'decision', switch: 'switch', approval: 'approval'
};

function getNodeSemantic(nodeType: NodeTypeInfo | undefined): string {
  if (!nodeType) return 'worker';
  if (nodeType.node_semantic) return nodeType.node_semantic;
  return TYPE_KEY_SEMANTIC_FALLBACK[nodeType.type_key] ?? 'worker';
}

function isControlNode(nodeType: NodeTypeInfo | undefined): boolean {
  return CONTROL_SEMANTICS.has(getNodeSemantic(nodeType));
}

function isPureControlNode(nodeType: NodeTypeInfo | undefined): boolean {
  return PURE_CONTROL_SEMANTICS.has(getNodeSemantic(nodeType));
}

function isApprovalNode(nodeType: NodeTypeInfo | undefined): boolean {
  return getNodeSemantic(nodeType) === 'approval';
}

function isDecisionNode(nodeType: NodeTypeInfo | undefined): boolean {
  return getNodeSemantic(nodeType) === 'decision' || nodeType?.type_key === 'parser_router';
}

export type ConfigPanelSection = 'general' | 'profile' | 'configuration' | 'ports' | 'advanced';
export type ConfigTab = 'general' | 'config' | 'input' | 'output' | 'run';

// ─── Helper: format state path for display ───────────────────
function toDisplayStatePath(path: string): string {
  if (!path.startsWith('state.')) return path;
  const parts = path.split('.');
  if (parts.length < 3) return path;
  const stepName = parts[1];
  const fieldName = parts.slice(2).join('.');
  return `state_${stepName}.${fieldName}`;
}

// ─── Helper: get artifact display name ─────────────────────────
function getArtifactDisplayName(artifactType?: string): string {
  switch ((artifactType ?? '').trim()) {
    case 'ingest_folder': return 'folder';
    case 'parser_page': return 'document';
    case 'chunk': return 'chunk';
    case 'embedding': return 'embedding';
    default: return artifactType ?? '';
  }
}

// ─── Outputs Tab (matches prototype OutputsTab.tsx) ───────────
export function OutputsTab({
  node,
  nodeType,
  variables,
  onBindingsChange,
}: {
  node: WorkflowNodeInstance;
  nodeType: NodeTypeInfo | undefined;
  variables: PipelineVariable[];
  onBindingsChange: (bindings: VariableBinding[]) => void;
}) {
  const schema = getMergedCapabilitySchema(nodeType);
  const outputFields = schema
    ? Object.entries(schema.output_fields).filter(([, f]) => !f.implicit)
    : [];
  const stepName = node.step_name ?? '<step>';

  const artifactOutputs = schema?.artifact_outputs
    ? Object.entries(schema.artifact_outputs)
    : [];

  // Profile-based nodes without a profile selected should not show worker-specific outputs
  const isProfileBased = !!nodeType?.profile_type;
  const hasProfileSelected = !!node.profile_id;
  const showWorkerOutputs = !isProfileBased || hasProfileSelected;

  return (
    <div className="space-y-4">
      {/* Profile warning - only show outputs when profile is selected (matches prototype) */}
      {isProfileBased && !hasProfileSelected && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800">
          <p className="text-[11px] text-amber-700 dark:text-amber-400">
            Select a profile in the General tab to see worker-specific outputs for this node.
          </p>
        </div>
      )}

      {/* Scalar outputs - only show when worker outputs are available */}
      {showWorkerOutputs && (
        <div className="border-t border-border pt-3">
          <CollapsibleSection
            title="Scalar Output"
            subtitle="Accessible to downstream nodes via these state paths."
            count={outputFields.length}
            defaultOpen={outputFields.length > 0}
          >
          {outputFields.length === 0 ? (
            <p className="text-[11px] text-muted-foreground italic">
              No scalar output fields declared for this worker.
            </p>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-[11px]">
                <colgroup>
                  <col className="w-auto" />
                  <col style={{ width: '54px' }} />
                  <col style={{ width: '60px' }} />
                  <col className="w-auto" />
                </colgroup>
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700">State path</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Type</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Present</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {outputFields.map(([name, field]) => (
                    <tr key={name} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="p-2 font-mono text-[10px] break-all">
                        <span className="text-blue-600 dark:text-blue-400">
                          {toDisplayStatePath(`state.${stepName}.${name}`)}
                        </span>
                      </td>
                      <td className="p-2 text-muted-foreground text-[10px] whitespace-nowrap">{field.type}</td>
                      <td className="p-2 text-[10px] whitespace-nowrap">
                        {field.always_present ? (
                          <span className="text-green-600 dark:text-green-400">✓ always</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">~ cond.</span>
                        )}
                      </td>
                      <td className="p-2 text-muted-foreground text-[10px]">
                        {field.description ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CollapsibleSection>
      </div>
      )}

      {/* Per-folder state — state_per_folder_fields (only show when worker outputs are available) */}
      {showWorkerOutputs && (
      <div className="border-t border-border pt-3">
        <CollapsibleSection
          title="Per-folder state (after fan-out)"
          subtitle="Bindable as state.{step_name}.{field} from downstream nodes that execute per folder_id (parser, chunker, Switch/IfElse on file type). Not available to fan-in consumers downstream of a Merge."
          count={Object.keys(schema?.state_per_folder_fields ?? {}).length}
          defaultOpen={Object.keys(schema?.state_per_folder_fields ?? {}).length > 0}
        >
          {(() => {
            const perFolderFields = schema?.state_per_folder_fields
              ? Object.entries(schema.state_per_folder_fields).filter(([, f]) => !f.implicit)
              : [];
            return perFolderFields.length === 0 ? (
              <p className="text-[11px] text-muted-foreground italic">
                No per-folder state fields declared for this worker.
              </p>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-[11px]">
                  <colgroup>
                    <col className="w-auto" />
                    <col style={{ width: '54px' }} />
                    <col style={{ width: '60px' }} />
                    <col className="w-auto" />
                  </colgroup>
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-2 text-[10px] font-medium text-blue-700">State path</th>
                      <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Type</th>
                      <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Pre</th>
                      <th className="text-left p-2 text-[10px] font-medium text-blue-700">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perFolderFields.map(([name, field]) => (
                      <tr key={name} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                        <td className="p-2 font-mono text-[10px] break-all">
                          <span className="text-blue-600 dark:text-blue-400">
                            {toDisplayStatePath(`state.${stepName}.${name}`)}
                          </span>
                        </td>
                        <td className="p-2 text-muted-foreground text-[10px] whitespace-nowrap">{field.type}</td>
                        <td className="p-2 text-[10px] whitespace-nowrap">
                          {field.always_present ? (
                            <span className="text-green-600 dark:text-green-400">✓ al</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">~ con</span>
                          )}
                        </td>
                        <td className="p-2 text-muted-foreground text-[10px]">
                          {field.description ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </CollapsibleSection>
      </div>
      )}

      {/* Record outputs — artifact_outputs (only show when worker outputs are available) */}
      {showWorkerOutputs && (
      <div className="border-t border-border pt-3">
        <CollapsibleSection
          title="Record Output"
          subtitle="Core DB artifact types written by this worker. Downstream nodes consume these via artifact input bindings."
          count={artifactOutputs.length}
          defaultOpen={artifactOutputs.length > 0}
        >
          {artifactOutputs.length === 0 ? (
            <p className="text-[11px] text-muted-foreground italic">
              No record outputs declared for this worker.
            </p>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-[11px]">
                <colgroup>
                  <col style={{ width: '72px' }} />
                  <col style={{ width: '90px' }} />
                  <col style={{ width: '72px' }} />
                  <col style={{ width: '60px' }} />
                  <col className="w-auto" />
                </colgroup>
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Handle</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Artifact type</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">State</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700 whitespace-nowrap">Present</th>
                    <th className="text-left p-2 text-[10px] font-medium text-blue-700">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {artifactOutputs.map(([handleName, spec]) => (
                    <tr key={handleName} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="p-2 font-mono text-[10px] text-blue-600 dark:text-blue-400 break-all">
                        {handleName}
                      </td>
                      <td className="p-2">
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 bg-muted whitespace-nowrap">
                          {getArtifactDisplayName(spec.artifact_type)}
                        </Badge>
                      </td>
                      <td className="p-2 text-muted-foreground text-[10px] break-all">
                        {spec.state ?? '—'}
                      </td>
                      <td className="p-2 text-[10px] whitespace-nowrap">
                        {spec.always_present ? (
                          <span className="text-green-600 dark:text-green-400">✓ always</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">~ cond.</span>
                        )}
                      </td>
                      <td className="p-2 text-muted-foreground text-[10px]">
                        {spec.description ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CollapsibleSection>
      </div>
      )}

      {/* Legacy fallback when no capability schema (only show when worker outputs are available) */}
      {showWorkerOutputs && outputFields.length === 0 && artifactOutputs.length === 0 && nodeType?.output_ports && nodeType.output_ports.length > 0 && (
        <SettingsSection title="Output Ports" icon={<ArrowRightCircle className="w-3.5 h-3.5" />} defaultOpen>
          <div className="space-y-1.5">
            {nodeType.output_ports.map((p) => (
              <div key={`out-${p.name}`} className="flex items-center gap-2 py-1 px-2 bg-orange-50/50 dark:bg-orange-950/20 rounded-md">
                <ArrowRightCircle className="w-3 h-3 text-orange-500 shrink-0" />
                <span className="text-[11px] font-medium text-foreground">{p.label || p.name}</span>
                <span className="text-[10px] text-muted-foreground/60 ml-auto">{(p.ref_types || []).join(', ')}</span>
              </div>
            ))}
          </div>
        </SettingsSection>
      )}

      {/* ── Output Bindings (matches prototype GraphInspector Output Bindings) ── */}
      <div className="border-t border-border pt-3">
        <div className="flex items-center justify-between mb-1.5">
          <div>
            <span className="text-[11px] font-semibold text-foreground">Output Bindings</span>
          </div>
          <button
            type="button"
            onClick={() => {
              const current = (node.bindings || []);
              onBindingsChange([
                ...current,
                { variable: variables[0]?.name ?? '', slot: '', direction: 'out' },
              ]);
            }}
            disabled={variables.length === 0}
            title={variables.length === 0 ? 'Define pipeline variables first (Graph Settings → Variables)' : 'Add an output binding'}
            className="flex items-center gap-1 text-[10px] text-primary hover:text-primary/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground mb-2 leading-relaxed">
          Capture a worker output field into a pipeline variable. Variables can then drive Decision node conditions or downstream parameters.
        </p>

        {/* datalist for slot autocomplete */}
        <datalist id={`binding-slot-datalist-${node.id}`}>
          {Object.keys(schema?.output_fields ?? {}).map((slot) => (
            <option key={slot} value={slot} />
          ))}
          {Object.keys(schema?.state_per_folder_fields ?? {}).map((field) => (
            <option key={`pf-${field}`} value={`state.${node.step_name}.${field}`} />
          ))}
        </datalist>

        {variables.length === 0 ? (
          <p className="text-[11px] text-muted-foreground/70 italic">
            No pipeline variables yet — create some in Graph Settings → Variables tab.
          </p>
        ) : (node.bindings || []).filter((b) => b.direction === 'out').length === 0 ? (
          <p className="text-[11px] text-muted-foreground/70 italic">No output bindings.</p>
        ) : (
          <div className="space-y-2">
            {(node.bindings || []).map((b, i) => {
              if (b.direction !== 'out') return null;
              const isPerFolderSlot = typeof b.slot === 'string' && b.slot.startsWith('state.');
              const boundVar = variables.find((v) => v.name === b.variable);
              const scopeMismatch = isPerFolderSlot && (boundVar?.scope ?? 'run') === 'run' && Boolean(b.variable);
              const entityVars = variables.filter((v) => v.scope === 'entity');
              const runVars = variables.filter((v) => (v.scope ?? 'run') === 'run');
              const updateBinding = (patch: Partial<VariableBinding>) => {
                const next = [...(node.bindings || [])];
                next[i] = { ...next[i], ...patch };
                onBindingsChange(next);
              };
              const removeBinding = () => {
                onBindingsChange((node.bindings || []).filter((_, idx) => idx !== i));
              };
              return (
                <div key={`${b.variable}-${b.slot}-${i}`} className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      className="flex-1 min-w-0 h-7 px-2 text-[11px] rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring font-mono"
                      value={b.slot}
                      onChange={(e) => updateBinding({ slot: e.target.value })}
                      placeholder="worker output field"
                      list={`binding-slot-datalist-${node.id}`}
                      title="Worker output field name or state.<step>.<field> path"
                    />
                    <span className="text-[10px] text-muted-foreground shrink-0">→</span>
                    <select
                      className="flex-1 min-w-0 h-7 px-2 text-[11px] rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                      value={b.variable}
                      onChange={(e) => updateBinding({ variable: e.target.value })}
                      title="Pipeline variable to write the output into"
                    >
                      {entityVars.length > 0 && (
                        <optgroup label="Per-doc variables">
                          {entityVars.map((v) => (
                            <option key={`ent-${v.name}`} value={v.name}>{v.name} · per-doc</option>
                          ))}
                        </optgroup>
                      )}
                      {runVars.length > 0 && (
                        <optgroup label="Job variables">
                          {runVars.map((v) => (
                            <option key={`run-${v.name}`} value={v.name}>{v.name} · job</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={removeBinding}
                      className="h-7 w-7 shrink-0 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-md border border-transparent hover:border-destructive/30 transition-colors"
                      title="Remove binding"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  {scopeMismatch && (
                    <div className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded px-2 py-1">
                      ⚠ <code className="font-mono">{b.slot}</code> resolves per document, but <code className="font-mono">{b.variable}</code> is job-scoped — only the last document's value will persist.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Summary of active output bindings */}
        {(node.bindings || []).some((b) => b.direction === 'out') && (
          <div className="mt-2 flex flex-wrap gap-1">
            {(node.bindings || []).filter((b) => b.direction === 'out').map((b) => (
              <span key={`sum-${b.slot}-${b.variable}`} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-mono">
                {b.slot} → {b.variable}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ConfigPanelProps {
  activeSection?: ConfigPanelSection | null;
}

export default function ConfigPanel({ activeSection }: ConfigPanelProps = {}) {
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);
  const updateNodeConfig = useWorkflowStore((s) => s.updateNodeConfig);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const setSelectedNode = useWorkflowStore((s) => s.setSelectedNode);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);
  const pipelineVariables = useWorkflowStore((s) => s.pipelineVariables);
  const quickRunDetail = useWorkflowStore((s) => s.quickRunDetail);
  const requestedConfigTab = useWorkflowStore((s) => s.requestedConfigTab);
  const setRequestedConfigTab = useWorkflowStore((s) => s.setRequestedConfigTab);

  const [profiles, setProfiles] = useState<any[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [connProfiles, setConnProfiles] = useState<any[]>([]);
  const [connProfilesLoading, setConnProfilesLoading] = useState(false);
  const [profileSchema, setProfileSchema] = useState<Record<string, ConfigFieldSpec | any> | null>(null);
  const [profileSchemaLoading, setProfileSchemaLoading] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ConfigTab>('general');

  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!activeSection) return;
    const el = sectionRefs.current[activeSection];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeSection]);


  const node = useMemo(() => nodes.find((n) => n.id === selectedNodeId), [nodes, selectedNodeId]);
  const nodeType = useMemo<NodeTypeInfo | undefined>(
    () => (node ? nodeTypeRegistry.find((nt) => nt.type_key === node.type_key) : undefined),
    [node, nodeTypeRegistry]
  );

  const incomingEdgeCount = useMemo(
    () => (node ? edges.filter((e) => e.target === node.id).length : 0),
    [edges, node]
  );

  const nodeErrors = useMemo(
    () => (node ? validationIssues.filter((i) => i.node_id === node.id) : []),
    [validationIssues, node]
  );

  // Load existing profiles (parser, import, chunking, etc.) when profile_type changes
  useEffect(() => {
    if (!nodeType?.profile_type) { setProfiles([]); return; }
    let cancelled = false;
    setProfilesLoading(true);
    workflowApi.listProfiles(nodeType.profile_type).then((data: any) => {
      if (!cancelled) {
        const list = Array.isArray(data) ? data : data?.profiles || [];
        setProfiles(list);
      }
    }).catch(() => { if (!cancelled) setProfiles([]); })
      .finally(() => { if (!cancelled) setProfilesLoading(false); });
    return () => { cancelled = true; };
  }, [nodeType?.profile_type]);

  // Load connection profiles when node requires one (filtered by connection_profile_type if set)
  useEffect(() => {
    if (!nodeType?.requires_connection_profile) { setConnProfiles([]); return; }
    let cancelled = false;
    setConnProfilesLoading(true);
    const category = nodeType.connection_profile_type || undefined;
    workflowApi.listConnectionProfiles(category).then((data: any) => {
      if (!cancelled) {
        const list = Array.isArray(data) ? data : data?.connection_profiles || [];
        setConnProfiles(list);
      }
    }).catch(() => { if (!cancelled) setConnProfiles([]); })
      .finally(() => { if (!cancelled) setConnProfilesLoading(false); });
    return () => { cancelled = true; };
  }, [nodeType?.requires_connection_profile, nodeType?.connection_profile_type]);

  // Load profile-specific schema override when connection profile changes
  useEffect(() => {
    const profName = node?.connection_profile_name;
    if (!profName || !nodeType?.type_key) { setProfileSchema(null); return; }
    let cancelled = false;
    setProfileSchemaLoading(true);
    workflowApi.getProfileConfig(profName, nodeType.type_key).then((data: any) => {
      if (!cancelled) {
        setProfileSchema(data?.config ?? data?.config_schema ?? null);
      }
    }).catch(() => { if (!cancelled) setProfileSchema(null); })
      .finally(() => { if (!cancelled) setProfileSchemaLoading(false); });
    return () => { cancelled = true; };
  }, [node?.connection_profile_name, nodeType?.type_key]);

  // ─── Derive config schema fields (must be before early return) ─
  // Profile-specific schema overrides node type schema when available
  const configFields = useMemo(() => {
    const schema = profileSchema || nodeType?.config_schema;
    if (!schema) return [];
    const currentConfig = node?.inline_config || {};
    return Object.entries(schema)
      .filter(([key]) => key !== 'required')
      .map(([key, fieldSchema]) => ({ key, ...(fieldSchema as ConfigFieldSpec) }))
      .filter((field) => !field.hidden)
      .filter((field) => evaluateWhen(field.when, currentConfig));
  }, [profileSchema, nodeType?.config_schema, node?.inline_config]);

  const profileLabel = useMemo(() => {
    if (!nodeType?.profile_type) return '';
    return PROFILE_LABEL[nodeType.profile_type] || humanize(nodeType.profile_type) + ' Profile';
  }, [nodeType?.profile_type]);

  const selectedProfileName = useMemo(() => {
    if (!node) return '';
    return node.profile_name || '';
  }, [node]);

  // ─── No node selected: return nothing (parent controls visibility) ──
  if (!node || !selectedNodeId) {
    return null;
  }

  // ─── Handlers ───────────────────────────────────────────────
  const handleProfileSelect = (profileName: string) => {
    const selected = profiles.find((p: any) => (p.name || p.Name || p.ParserName) === profileName);
    updateNodeConfig(node.id, {
      profile_name: profileName,
      profile_id: selected?.id ?? selected?.Id ?? null,
    });
  };

  const handleConnProfileSelect = (name: string) => {
    updateNodeConfig(node.id, { connection_profile_name: name });
  };

  const handleConfigChange = (key: string, value: any) => {
    const current = node.inline_config || {};
    updateNodeConfig(node.id, { inline_config: { ...current, [key]: value } });
  };

  const handleConditionChange = (next: NodeCondition | undefined) => {
    updateNodeConfig(node.id, { condition: next });
  };

  // Context for specialized config widgets (switch/merge) — keeps rendering
  // fully driven by config_schema field types, no per-node hardcoding.
  const configFieldCtx: ConfigFieldContext = {
    node,
    nodes,
    edges,
    variables: pipelineVariables,
    nodeTypeRegistry,
    inlineConfig: node.inline_config || {},
    onConfigChange: handleConfigChange,
  };

  const handleMergeModeChange = (value: string) => {
    // merge_mode lives in inline_config per the backend contract.
    updateNodeConfig(node.id, {
      inline_config: { ...(node.inline_config || {}), merge_mode: value },
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Node Header ──────────────────────────────────────── */}
      <div className="px-3 pt-2.5 pb-2 border-b border-border bg-muted/20">
        <div className="flex items-center gap-2">
          <div
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
            style={{ background: getCategoryColor(nodeType?.category) }}
          >
            <Settings2 className="w-3 h-3 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-foreground truncate">{nodeType?.display_name || node.type_key}</div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Badge variant="secondary" className="text-[9px] font-mono px-1.5 py-0 h-4">{node.step_name}</Badge>
              <Badge
                className="text-[9px] font-semibold px-1.5 py-0 h-4"
                style={{ background: getCategoryColor(nodeType?.category), color: '#fff', border: 'none' }}
              >
                {nodeType?.category || 'Node'}
              </Badge>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => setSelectedNode(null)}>
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* ── Back to Graph Settings bar (per prototype) ─── */}
      <div className="px-3 py-2 border-b border-border bg-muted/30 shrink-0">
        <button
          onClick={() => setSelectedNode(null)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Graph Settings</span>
        </button>
      </div>

      {/* ── Tabs: Server-driven tab plan from nodeType.tabs ───
           Fallback: ['general','config'] for profile-based, ['general','input','output'] for capability-based
      */}
      {(() => {
        // Use server-driven tabs array, or compute sensible defaults
        const baseTabPlan = nodeType?.tabs || (() => {
          const hasCapability = !!nodeType?.capability_schema;
          const hasConfig = !!nodeType?.config_schema && Object.keys(nodeType.config_schema).length > 0;
          if (nodeType?.profile_type) {
            return hasCapability ? ['general', 'config', 'input', 'output'] : ['general', 'config'];
          }
          if (hasCapability) return ['general', 'input', 'output'];
          return hasConfig ? ['general', 'config'] : ['general'];
        })();

        // Expose the live "Run" tab whenever a quick run is selected, so each
        // node surfaces its own execution identity & status (matches prototype).
        const tabPlan = quickRunDetail && !baseTabPlan.includes('run')
          ? [...baseTabPlan, 'run']
          : baseTabPlan;

        // Map tab IDs to display labels
        const TAB_LABEL: Record<string, string> = {
          general: 'General',
          config: 'Config',
          input: nodeType?.profile_type ? 'Input (Artifact)' : 'Input',
          output: 'Output',
          run: 'Run',
        };

        // Ensure active tab is valid for this node type. An external request
        // (e.g. "Open in Run tab →") takes priority over the current tab.
        const validTabIds = tabPlan;
        const requestHonoured = requestedConfigTab && validTabIds.includes(requestedConfigTab);
        const desiredTab = requestHonoured ? requestedConfigTab! : activeTab;
        const effectiveActiveTab = validTabIds.includes(desiredTab) ? desiredTab : validTabIds[0];
        if (effectiveActiveTab !== activeTab) {
          setTimeout(() => setActiveTab(effectiveActiveTab as ConfigTab), 0);
        }
        if (requestHonoured) {
          setTimeout(() => setRequestedConfigTab(null), 0);
        }

        // Error badge for input tab
        const artifactErrors = nodeErrors.filter((e) =>
          e.message?.includes('requires artifact input') || e.message?.includes('artifact'),
        );

        return (
          <Tabs value={effectiveActiveTab} onValueChange={(v) => setActiveTab(v as ConfigTab)} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <TabsList className={`mx-3 mt-2 h-8 shrink-0 grid`} style={{ gridTemplateColumns: `repeat(${tabPlan.length}, minmax(0, 1fr))` }}>
              {tabPlan.map((tabId) => (
                <TabsTrigger key={tabId} value={tabId} className="text-[10px] px-1 relative">
                  {TAB_LABEL[tabId] || tabId}
                  {tabId === 'input' && artifactErrors.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                    </span>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>

        {/* ── Tab: General ─────────────────────────────────── */}
        <TabsContent value="general" className="flex-1 min-h-0 overflow-y-auto m-0">
          <div className="px-4 py-3 space-y-4">
              {/* Validation Errors */}
              {nodeErrors.length > 0 && (
                <div className="p-2.5 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-800">
                  {nodeErrors.map((err, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px] text-red-600 dark:text-red-400 mb-1 last:mb-0">
                      <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                      {err.message}
                    </div>
                  ))}
                </div>
              )}

              {/* Node-kind badges (matches prototype) */}
              {(() => {
                const isProfileBased = !!nodeType?.profile_type;
                const isInlineConfig = !nodeType?.profile_type && !!nodeType?.config_schema && Object.keys(nodeType.config_schema).length > 0;
                const isControl = isControlNode(nodeType);
                const needsConnection = !!nodeType?.requires_connection_profile;
                if (!isProfileBased && !isInlineConfig && !isControl && !needsConnection) return null;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {isProfileBased && (
                      <Badge variant="outline" className="text-[9px] h-5 px-2 font-semibold uppercase border-blue-300 text-blue-600 dark:border-blue-700 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20">
                        Profile-based ({nodeType?.profile_type})
                      </Badge>
                    )}
                    {isInlineConfig && (
                      <Badge variant="outline" className="text-[9px] h-5 px-2 font-semibold uppercase border-purple-300 text-purple-600 dark:border-purple-700 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-950/20">
                        Inline config
                      </Badge>
                    )}
                    {isControl && (
                      <Badge variant="outline" className="text-[9px] h-5 px-2 font-semibold uppercase border-indigo-300 text-indigo-600 dark:border-indigo-700 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20">
                        Control node
                      </Badge>
                    )}
                    {needsConnection && (
                      <Badge variant="outline" className="text-[9px] h-5 px-2 font-semibold uppercase border-amber-300 text-amber-600 dark:border-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/20">
                        Requires connection
                      </Badge>
                    )}
                  </div>
                );
              })()}

              {/* Deprecation pill (matches prototype) */}
              {(nodeType?.replacement_type_key || nodeType?.status === 'deprecated') && (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800">
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    ⚠ This node type is deprecated{nodeType?.replacement_type_key && <> — use <strong>{nodeType.replacement_type_key}</strong> instead</>}.
                  </p>
                </div>
              )}

              {/* Core fields — step name + type key */}
              <div className="grid grid-cols-2 gap-2">
                <FieldRow label="Step Name">
                  <Input
                    type="text"
                    value={node.step_name}
                    readOnly
                    className="h-8 text-xs bg-muted/50 cursor-not-allowed"
                    placeholder="Auto-generated"
                    title="Step name is auto-generated and cannot be edited"
                  />
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Auto-generated from node type. Used in state paths like state.{'{step_name}'}.{'{field}'}
                  </p>
                </FieldRow>
                <FieldRow label="Type Key">
                  <Input
                    type="text"
                    value={node.type_key}
                    readOnly
                    className="h-8 text-xs bg-muted/40 text-muted-foreground cursor-default"
                  />
                </FieldRow>
              </div>

              {/* Profile */}
              {nodeType?.profile_type && (
                <FieldRow label={profileLabel}>
                  {profilesLoading ? (
                    <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading profiles...
                    </div>
                  ) : profiles.length > 0 ? (
                    <Select value={selectedProfileName} onValueChange={handleProfileSelect}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="-- select profile --" />
                      </SelectTrigger>
                      <SelectContent>
                        {profiles.map((p: any) => {
                          const name = p.name || p.Name || p.ParserName || `Profile #${p.id || p.Id}`;
                          return (
                            <SelectItem key={name} value={name}>
                              <span className="text-xs">{name}</span>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="p-2.5 text-center text-[11px] text-muted-foreground bg-muted/30 rounded-md border border-dashed border-border">
                      No profiles for <span className="font-semibold">{nodeType.profile_type}</span>
                    </div>
                  )}
                  {/* Profile field hint - matches prototype */}
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {nodeType?.profile_type ? `Profiles for ${nodeType.profile_type}.` : node?.type_key ? `Profiles for ${node.type_key}.` : 'Select the profile used by this node.'}
                  </p>
                </FieldRow>
              )}

              {/* Connection Profile */}
              {nodeType?.requires_connection_profile && (
                <FieldRow label="Connection Profile Name">
                  {connProfilesLoading ? (
                    <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading connections...
                    </div>
                  ) : connProfiles.length > 0 ? (
                    <Select value={node.connection_profile_name || ''} onValueChange={handleConnProfileSelect}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select connection..." />
                      </SelectTrigger>
                      <SelectContent>
                        {connProfiles.map((cp: any) => (
                          <SelectItem key={cp.name} value={cp.name}>
                            <div className="flex items-center gap-2">
                              <span className="text-xs">{cp.name}</span>
                              <Badge variant="outline" className="text-[9px] h-4 px-1 font-normal">
                                {cp.type || cp.connection_type}
                              </Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={node.connection_profile_name ?? ''}
                      onChange={(e) => handleConnProfileSelect(e.target.value)}
                      placeholder="e.g. openai_prod, qdrant_main"
                      className="h-8 text-xs"
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground mt-1">Reference an existing connection_profile by name.</p>
                </FieldRow>
              )}

              {/* Config fields with tab='general' (matches prototype) */}
              {nodeType && Object.entries(nodeType.config_schema || {}).filter(([, raw]) => raw?.tab === 'general').length > 0 && (
                <div className="space-y-3">
                  {Object.entries(nodeType.config_schema)
                    .filter(([, raw]) => raw?.tab === 'general')
                    .map(([key, raw]) => (
                      <ConfigField
                        key={key}
                        field={{ key, ...raw }}
                        value={node.inline_config?.[key]}
                        onChange={(val) => handleConfigChange(key, val)}
                      />
                    ))}
                </div>
              )}

              {/* Merge Mode */}
              {incomingEdgeCount > 1 && (
                <SettingsSection title="Merge Mode" icon={<ArrowLeftCircle className="w-3.5 h-3.5" />}>
                  <RadioGroup
                    value={node.inline_config?.merge_mode || 'all_success'}
                    onValueChange={handleMergeModeChange}
                    className="space-y-1.5"
                  >
                    {[
                      { value: 'all_success', label: 'Wait for all', desc: 'All parents must succeed' },
                      { value: 'none_failed_min_one_success', label: 'Partial results', desc: 'At least one succeeded' },
                      { value: 'one_success', label: 'First to complete', desc: 'Other outputs may be lost' },
                    ].map((opt) => (
                      <label
                        key={opt.value}
                        className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/50 cursor-pointer transition-colors"
                      >
                        <RadioGroupItem value={opt.value} className="mt-0.5" />
                        <div>
                          <div className="text-xs font-medium text-foreground">{opt.label}</div>
                          <div className="text-[10px] text-muted-foreground">{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </RadioGroup>
                </SettingsSection>
              )}

              {/* Runtime fields — conditional based on node semantic (matches prototype) */}
              {isApprovalNode(nodeType) ? (
                /* Approval nodes: show approval deadline */
                <div className="grid grid-cols-2 gap-2">
                  <FieldRow label="Approval wait deadline (s)">
                    <Input
                      type="number"
                      value={node.timeout_seconds}
                      onChange={(e) => updateNodeConfig(node.id, { timeout_seconds: parseInt(e.target.value) || 3600 })}
                      className="h-8 text-xs" min={60}
                    />
                  </FieldRow>
                </div>
              ) : isPureControlNode(nodeType) ? (
                /* Pure control nodes: no timeout fields, show message */
                <p className="text-[11px] text-muted-foreground italic">
                  Executed in-orchestrator (no worker) — timeout, polling, and retries don't apply. Control-node logic is deterministic.
                </p>
              ) : (
                /* Worker and other nodes: show all runtime fields */
                <div className="grid grid-cols-2 gap-2">
                  <FieldRow label="Timeout (s)">
                    <Input
                      type="number"
                      value={node.timeout_seconds}
                      onChange={(e) => updateNodeConfig(node.id, { timeout_seconds: parseInt(e.target.value) || 3600 })}
                      className="h-8 text-xs" min={60}
                    />
                  </FieldRow>
                  <FieldRow label="Poll interval (s)">
                    <Input
                      type="number"
                      value={node.poll_interval_seconds}
                      onChange={(e) => updateNodeConfig(node.id, { poll_interval_seconds: parseInt(e.target.value) || 10 })}
                      className="h-8 text-xs" min={5} max={60}
                    />
                  </FieldRow>
                  <FieldRow label="Max retries">
                    <Input
                      type="number"
                      value={node.max_retries}
                      onChange={(e) => updateNodeConfig(node.id, { max_retries: parseInt(e.target.value) || 0 })}
                      className="h-8 text-xs" min={0} max={10}
                    />
                  </FieldRow>
                  <FieldRow label="Retry delay (s)">
                    <Input
                      type="number"
                      value={node.retry_delay_seconds}
                      onChange={(e) => updateNodeConfig(node.id, { retry_delay_seconds: parseInt(e.target.value) || 30 })}
                      className="h-8 text-xs" min={10} max={600}
                    />
                  </FieldRow>
                </div>
              )}
            </div>
        </TabsContent>

        {/* ── Tab: Config ──────────────────────────────────── */}
        <TabsContent value="config" className="flex-1 min-h-0 overflow-y-auto m-0">
          <div className="px-4 py-3 space-y-4">
            {profileSchemaLoading ? (
              <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading profile schema...
              </div>
            ) : (() => {
              // Fully dynamic: every field is driven by config_schema field types.
              const cfgFields = configFields.filter((f) => (f as any).tab !== 'general');
              const decision = isDecisionNode(nodeType);
              const hasContent = cfgFields.length > 0 || decision;

              if (!hasContent) {
                return (
                  <div className="p-3 bg-muted/30 rounded-lg border border-dashed border-border">
                    <p className="text-[11px] text-muted-foreground text-center">
                      No configuration fields defined for this node type.
                    </p>
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {/* Decision condition builder — semantic-driven, NOT a config_schema field */}
                  {decision && (
                    <>
                      <div>
                        <h4 className="text-xs font-semibold text-foreground mb-1">If / Else condition</h4>
                        <p className="text-[11px] text-muted-foreground">
                          Define the if/else condition on this node. Connect the <strong>true</strong> and <strong>false</strong> output handles to assign the two branches.
                        </p>
                      </div>
                      <DecisionRuleBuilder
                        condition={node.condition}
                        variables={pipelineVariables}
                        onChange={handleConditionChange}
                      />
                    </>
                  )}

                  {/* All config_schema fields rendered dynamically by their declared type */}
                  {cfgFields.length > 0 && (
                    <div className="space-y-3">
                      {cfgFields.map((field) => (
                        <ConfigField
                          key={field.key}
                          field={field}
                          value={node.inline_config?.[field.key]}
                          onChange={(val) => handleConfigChange(field.key, val)}
                          ctx={configFieldCtx}
                        />
                      ))}
                    </div>
                  )}

                  {/* Decision branch mapping + simulate — derived routing info */}
                  {decision && (
                    <>
                      <BranchMapping node={node} nodes={nodes} edges={edges} />
                      <details className="group">
                        <summary className="text-[11px] text-muted-foreground cursor-pointer select-none hover:text-foreground">
                          ▸ Simulate condition
                        </summary>
                        <div className="mt-2">
                          <DecisionSimulate node={node} nodes={nodes} edges={edges} variables={pipelineVariables} />
                        </div>
                      </details>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </TabsContent>

        {/* ── Tab: Input ───────────────────────────────────── */}
        <TabsContent value="input" className="flex-1 min-h-0 overflow-y-auto m-0">
          <div className="px-4 py-3 space-y-4">
            {/* Validation Errors for Artifact Bindings */}
            {(() => {
              const artifactErrors = nodeErrors.filter((e) =>
                e.message?.includes('requires artifact input') || e.message?.includes('artifact'),
              );
              if (artifactErrors.length === 0) return null;
              return (
                <div className="p-2.5 bg-red-50 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-800">
                  <div className="flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-400 font-medium mb-1.5">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    {artifactErrors.length} required artifact input{artifactErrors.length === 1 ? '' : 's'} missing
                  </div>
                  {artifactErrors.map((err, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[10px] text-red-500 dark:text-red-400 mb-0.5 last:mb-0 pl-4">
                      • {err.message}
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* FieldMapper for capability schema inputs - Profile-based nodes only show Artifact Binding */}
            <FieldMapper
              node={node}
              nodeType={nodeType}
              nodes={nodes}
              edges={edges}
              nodeTypeRegistry={nodeTypeRegistry}
              tab="input"
            />
            {/* Legacy Ports (fallback when no capability schema and not profile-based) */}
            {(!nodeType?.capability_schema || (!nodeType.capability_schema.input_fields && !nodeType.capability_schema.artifact_inputs)) &&
              !nodeType?.profile_type && (
              <SettingsSection title="Input Ports" icon={<ArrowLeftCircle className="w-3.5 h-3.5" />} defaultOpen>
                <div className="space-y-1.5">
                  {nodeType?.input_ports?.map((p) => (
                    <div key={`in-${p.name}`} className="flex items-center gap-2 py-1 px-2 bg-blue-50/50 dark:bg-blue-950/20 rounded-md">
                      <ArrowLeftCircle className="w-3 h-3 text-blue-500 shrink-0" />
                      <span className="text-[11px] font-medium text-foreground">{p.label || p.name}</span>
                      <span className="text-[10px] text-muted-foreground/60 ml-auto">{(p.ref_types || []).join(', ')}</span>
                      {p.required && <Badge variant="destructive" className="text-[8px] h-3.5 px-1">req</Badge>}
                    </div>
                  ))}
                  {!nodeType?.input_ports?.length && (
                    <p className="text-[11px] text-muted-foreground/60">No input ports defined</p>
                  )}
                </div>
              </SettingsSection>
            )}
          </div>
        </TabsContent>

        {/* ── Tab: Output ──────────────────────────────────── */}
        <TabsContent value="output" className="flex-1 min-h-0 overflow-y-auto m-0">
          <div className="px-4 py-3 space-y-4">
            <OutputsTab
              node={node}
              nodeType={nodeType}
              variables={pipelineVariables}
              onBindingsChange={(bindings) => updateNodeConfig(node.id, { bindings })}
            />
          </div>
        </TabsContent>

        {/* ── Tab: Run (live execution identity & status) ──── */}
        {tabPlan.includes('run') && (
          <TabsContent value="run" className="flex-1 min-h-0 overflow-y-auto m-0">
            <NodeRunTab nodeId={node.id} nodeTypeKey={node.type_key} stepName={node.step_name} />
          </TabsContent>
        )}
      </Tabs>
      );
    })()}

      {/* ── Footer ──────────────────────────────────────────── */}
      {/* Small, low-emphasis delete affordance in the corner (per design feedback:
          the big red button felt too heavy). Nodes can also be removed with the
          keyboard Delete/Backspace key on the canvas. */}
      <div className="px-3 py-2 border-t border-border shrink-0 flex items-center justify-end">
        <button
          type="button"
          onClick={() => setDeleteConfirmOpen(true)}
          title="Delete node (or press Delete on the canvas)"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors"
        >
          <Trash2 className="w-3 h-3" /> Delete node
        </button>
      </div>

      {/* ── Delete Confirmation Dialog ───────────────────── */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete node?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete <span className="font-semibold">{node.step_name}</span>? All connected edges will also be removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { setDeleteConfirmOpen(false); removeNode(node.id); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete Node
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Collapsible Settings Section ─────────────────────────────
function SettingsSection({
  title, icon, children, defaultOpen = false,
}: {
  title: string; icon?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full px-3 py-2 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
      >
        {icon && <span className="text-muted-foreground">{icon}</span>}
        <span className="text-xs font-semibold text-foreground flex-1">{title}</span>
        {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      {open && <div className="px-3 py-2.5 border-t border-border">{children}</div>}
    </div>
  );
}

// ─── Lightweight collapsible section (inline header, no card border) ───
function CollapsibleSection({
  title, subtitle, count, defaultOpen = true, children,
}: {
  title: string; subtitle?: string; count?: number; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 w-full py-1.5 text-left group"
      >
        {open
          ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
        <span className="text-[12px] font-semibold text-foreground flex-1 group-hover:text-primary transition-colors">{title}</span>
        {count !== undefined && (
          <Badge variant="secondary" className="text-[9px] h-4 px-1.5 font-normal">{count}</Badge>
        )}
      </button>
      {open && (
        <div className="mt-1 space-y-2">
          {subtitle && <p className="text-[10px] text-muted-foreground">{subtitle}</p>}
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Field Row ────────────────────────────────────────────────
function FieldRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground font-medium">{label}</Label>
      {children}
    </div>
  );
}

// ─── Dynamic Config Field (from config_schema — API-driven) ────
function ConfigField({
  field, value, onChange, ctx,
}: {
  field: ConfigFieldSpec & { key: string };
  value: any;
  onChange: (val: any) => void;
  /** Graph context for specialized widgets (switch/merge). Optional. */
  ctx?: ConfigFieldContext;
}) {
  // Use label from schema if provided, otherwise humanize key
  const label = field.label || humanize(field.key);
  const desc = field.description;
  const currentVal = value ?? field.default ?? '';

  // ─── Specialized control-node widgets (require graph ctx) ────
  if (ctx) {
    if (field.type === 'switch_cases_editor') {
      return <SwitchCasesEditor fieldKey={field.key} spec={field} value={value} ctx={ctx} />;
    }
    if (field.type === 'switch_on_picker') {
      return <SwitchOnPicker fieldKey={field.key} spec={field} value={value} ctx={ctx} />;
    }
    if (field.type === 'merge_keys_picker') {
      return <MergeKeysPicker fieldKey={field.key} spec={field} value={value} ctx={ctx} />;
    }
  }

  const isRequired = field.required === true || field.required === 'always' || field.required_always;

  // locked fields: show read-only with lock indicator
  if (field.locked) {
    return (
      <FieldRow label={label}>
        <div className="flex items-center gap-1.5">
          <Input
            type="text"
            value={currentVal !== '' && currentVal != null ? String(currentVal) : ''}
            readOnly
            className="h-8 text-xs bg-muted/40 text-muted-foreground cursor-default flex-1"
          />
          <span className="text-[10px] text-muted-foreground shrink-0" title="Managed by profile">🔒</span>
        </div>
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // expression_allowed indicator helper
  const exprBadge = field.expression_allowed ? (
    <span className="ml-1 text-[9px] font-mono text-violet-500 bg-violet-50 dark:bg-violet-950/30 px-1 rounded" title="Supports {{ state.x }} expressions">&#123;&#123;&#125;&#125;</span>
  ) : null;

  if (field.type === 'boolean') {
    return (
      <div className="flex items-center justify-between">
        <div>
          <Label className="text-[11px] text-foreground font-medium">
            {label}
            {isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}
          </Label>
          {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
        </div>
        <Switch checked={!!currentVal} onCheckedChange={onChange} />
      </div>
    );
  }

  if (field.type === 'select') {
    // options can be string[] or {label, value}[]; option_groups for grouped selects
    const opts = (field.options || []) as any[];
    const groups = field.option_groups || [];
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
        <Select value={String(currentVal)} onValueChange={onChange}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="-- select --" />
          </SelectTrigger>
          <SelectContent>
            {groups.length > 0
              ? groups.map((g) => (
                  <div key={g.group}>
                    <div className="px-2 py-1 text-[9px] font-semibold uppercase text-muted-foreground">{g.group}</div>
                    {g.options.map((o) => (
                      <SelectItem key={String(o.value)} value={String(o.value)} className="text-xs">
                        {o.label}
                        {o.description && (
                          <span className="block text-[9px] text-muted-foreground leading-tight">{o.description}</span>
                        )}
                      </SelectItem>
                    ))}
                  </div>
                ))
              : opts.map((o: any) => {
              const val = typeof o === 'object' ? String(o.value) : String(o);
              const lbl = typeof o === 'object' ? String(o.label) : String(o);
              return <SelectItem key={val} value={val} className="text-xs">{lbl}</SelectItem>;
            })}
          </SelectContent>
        </Select>
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // connection_profile_picker, model_picker, extraction_profile_picker — render as text input with hint
  if (field.type === 'connection_profile_picker' || field.type === 'model_picker' || field.type === 'extraction_profile_picker') {
    const pickerHint = field.type === 'connection_profile_picker' ? 'Connection profile name'
      : field.type === 'model_picker' ? 'Model identifier'
      : 'Extraction profile name';
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}</>}>
        <Input
          type="text"
          value={typeof currentVal === 'string' ? currentVal : (currentVal != null ? String(currentVal) : '')}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 text-xs"
          placeholder={field.placeholder || pickerHint}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // variable_map — key-value pairs (JSON object editor)
  if (field.type === 'variable_map') {
    const mapVal = typeof currentVal === 'object' && currentVal !== null
      ? JSON.stringify(currentVal, null, 2)
      : String(currentVal || '{}');
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Textarea
          value={mapVal}
          onChange={(e) => {
            try { onChange(JSON.parse(e.target.value)); } catch { onChange(e.target.value); }
          }}
          className="text-xs font-mono min-h-[60px] resize-y"
          placeholder='{"key": "value"}'
          spellCheck={false}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // variable_ref — pipeline variable reference
  if (field.type === 'variable_ref') {
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Input
          type="text"
          value={typeof currentVal === 'string' ? currentVal : (currentVal != null ? String(currentVal) : '')}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 text-xs font-mono"
          placeholder={field.placeholder || '${variable_name}'}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // template_select — jinja2/handlebars template picker (text input for now)
  if (field.type === 'template_select') {
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Input
          type="text"
          value={typeof currentVal === 'string' ? currentVal : (currentVal != null ? String(currentVal) : '')}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 text-xs"
          placeholder={field.placeholder || 'template name or path'}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'text') {
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
        <Textarea
          value={typeof currentVal === 'string' ? currentVal : String(currentVal)}
          onChange={(e) => onChange(e.target.value)}
          className="text-xs min-h-[60px] resize-y"
          placeholder={field.placeholder || desc || `Enter ${label.toLowerCase()}...`}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'code') {
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <div className="relative">
          <span className="absolute top-1.5 right-2 text-[9px] text-muted-foreground font-mono z-10">Python</span>
          <Textarea
            value={typeof currentVal === 'string' ? currentVal : String(currentVal)}
            onChange={(e) => onChange(e.target.value)}
            className="text-xs font-mono min-h-[120px] resize-y"
            placeholder={field.placeholder || 'def run(context: dict) -> dict:\n    return context'}
            spellCheck={false}
          />
        </div>
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'json') {
    const jsonVal = typeof currentVal === 'object' ? JSON.stringify(currentVal, null, 2) : String(currentVal);
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Textarea
          value={jsonVal}
          onChange={(e) => {
            try { onChange(JSON.parse(e.target.value)); } catch { onChange(e.target.value); }
          }}
          className="text-xs font-mono min-h-[60px] resize-y"
          placeholder="{}"
          spellCheck={false}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'array') {
    const arrVal = Array.isArray(currentVal) ? currentVal.join('\n') : String(currentVal);
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Textarea
          value={arrVal}
          onChange={(e) => onChange(e.target.value.split('\n').filter(Boolean))}
          className="text-xs min-h-[60px] resize-y"
          placeholder="One item per line"
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'integer' || field.type === 'number') {
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}</>}>
        <Input
          type="number"
          step={field.type === 'number' ? 0.1 : 1}
          min={field.min}
          max={field.max}
          value={currentVal !== '' && currentVal != null ? String(currentVal) : ''}
          onChange={(e) => onChange(field.type === 'integer' ? (parseInt(e.target.value) || 0) : (parseFloat(e.target.value) || 0))}
          className="h-8 text-xs"
          placeholder={field.placeholder || desc || ''}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // Default: string input (covers 'string' and unknown types)
  return (
    <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
      <Input
        type="text"
        value={typeof currentVal === 'string' ? currentVal : (currentVal != null ? String(currentVal) : '')}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 text-xs"
        placeholder={field.placeholder || desc || `Enter ${label.toLowerCase()}...`}
      />
      {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
    </FieldRow>
  );
}

// ─── Source Mode Types ────────────────────────────────────────
type SourceMode = 'upstream' | 'inline' | 'variable' | 'skip';

// ─── Reachable Field (from upstream nodes) ────────────────────
interface ReachableField {
  path: string;
  display_path: string;
  type: string;
  is_branch_conditional?: boolean;
  artifact_type?: string;
  artifact_state?: string;
  /** The upstream step name that produced this field */
  producer_step_name: string;
  /** The upstream node type key that produced this field */
  producer_type_key: string;
  field_name?: string;
  description?: string;
  always_present?: boolean;
  per_folder?: boolean;
}

// ─── Variable Definition (pipeline variables) ─────────────────
interface VariableDefinition {
  name: string;
  type: string;
  default_value?: unknown;
  description?: string;
  required?: boolean;
}

// ─── Helper: detect source mode from node config ──────────────
function detectSourceMode(
  fieldName: string,
  inlineConfig: Record<string, any> | undefined,
  bindings: import('../types').VariableBinding[] | undefined,
): SourceMode {
  if (inlineConfig?.[fieldName] !== undefined) return 'inline';
  const binding = bindings?.find((b) => b.direction === 'in' && b.slot === fieldName);
  if (binding) {
    // Check if variable looks like a path (upstream) or simple name (variable)
    return binding.variable.includes('.') ? 'upstream' : 'variable';
  }
  return 'skip';
}

// ─── Helper: merge base capability_schema with all queue variants ──
// The backend may declare extra fields only inside capability_schemas_by_queue
// (per source-shape/queue variant, e.g. folder / source_csv / source_text).
// The inspector must surface EVERY field the node can emit/consume regardless
// of which variant is active, so we union them. This keeps field loading fully
// dynamic — new variants or fields appear automatically with no code changes.
function getMergedCapabilitySchema(
  nodeType: NodeTypeInfo | undefined,
): import('../types').CapabilitySchema | undefined {
  if (!nodeType) return undefined;
  const base = nodeType.capability_schema;
  const byQueue = nodeType.capability_schemas_by_queue;
  const defaultArtifact = (nodeType as any).default_artifact_capability_schema as
    | import('../types').CapabilitySchema
    | null
    | undefined;
  if (!base && !byQueue && !defaultArtifact) return undefined;

  const merged: import('../types').CapabilitySchema = {
    worker: base?.worker ?? nodeType.type_key,
    version: base?.version,
    input_fields: { ...(base?.input_fields || {}) },
    output_fields: { ...(base?.output_fields || {}) },
    artifact_inputs: { ...(base?.artifact_inputs || {}) },
    artifact_outputs: { ...(base?.artifact_outputs || {}) },
    state_per_folder_fields: { ...(base?.state_per_folder_fields || {}) },
    output_field_templates: { ...(base?.output_field_templates || {}) },
    adapters: base?.adapters,
  };

  const absorb = (variant: import('../types').CapabilitySchema | null | undefined) => {
    if (!variant || typeof variant !== 'object') return;
    Object.assign(merged.input_fields, variant.input_fields || {});
    Object.assign(merged.output_fields, variant.output_fields || {});
    Object.assign(merged.artifact_inputs!, variant.artifact_inputs || {});
    Object.assign(merged.artifact_outputs!, variant.artifact_outputs || {});
    Object.assign(merged.state_per_folder_fields!, variant.state_per_folder_fields || {});
    Object.assign(merged.output_field_templates!, variant.output_field_templates || {});
  };

  if (byQueue) {
    for (const variant of Object.values(byQueue)) absorb(variant as any);
  }
  absorb(defaultArtifact);

  return merged;
}

// ─── Helper: get node semantic (for branch detection) ─────────
function getNodeSemanticForReachable(nodeType: NodeTypeInfo | undefined): string {
  if (!nodeType) return 'worker';
  if (nodeType.node_semantic) return nodeType.node_semantic;
  const fallback: Record<string, string> = {
    noop: 'noop', passthrough: 'passthrough', split: 'split', merge: 'merge',
    decision: 'decision', switch: 'switch', approval: 'approval', parser_router: 'decision'
  };
  return fallback[nodeType.type_key] ?? 'worker';
}

// ─── Helper: get reachable fields from upstream nodes ──────────
// BFS walk through all ancestors to collect output fields (matches prototype)
function getReachableFields(
  nodes: WorkflowNodeInstance[],
  edges: WorkflowEdge[],
  nodeId: string,
  nodeTypes: NodeTypeInfo[],
): ReachableField[] {
  const reachable: ReachableField[] = [];
  const seenPaths = new Set<string>();
  const visited = new Map<string, boolean>(); // nodeId -> isConditional
  const queue: Array<{ id: string; conditional: boolean }> = [];

  // Build incoming edge map
  const incoming = new Map<string, string[]>();
  for (const e of edges) {
    const list = incoming.get(e.target) ?? [];
    list.push(e.source);
    incoming.set(e.target, list);
  }

  // Build node lookup
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const typeByKey = new Map(nodeTypes.map((t) => [t.type_key, t]));

  // Initialize queue with direct parents
  for (const src of incoming.get(nodeId) ?? []) {
    queue.push({ id: src, conditional: false });
  }

  while (queue.length > 0) {
    const { id, conditional } = queue.shift()!;

    // Skip if already visited with same or less restrictive conditionality
    const prev = visited.get(id);
    if (prev !== undefined && prev === false) continue;
    if (prev === true && conditional === true) continue;
    visited.set(id, conditional);

    const ancestor = nodeById.get(id);
    if (!ancestor) continue;

    const nt = typeByKey.get(ancestor.type_key);
    const schema = getMergedCapabilitySchema(nt);

    // Add output fields from this ancestor
    if (schema?.output_fields) {
      for (const [fieldName, rawSpec] of Object.entries(schema.output_fields)) {
        const spec = rawSpec as { type?: string; description?: string; always_present?: boolean; implicit?: boolean };
        if (spec.implicit) continue;

        const path = `state.${ancestor.step_name}.${fieldName}`;
        if (seenPaths.has(path)) continue;
        seenPaths.add(path);

        reachable.push({
          path,
          display_path: `${ancestor.step_name}.${fieldName}`,
          field_name: fieldName,
          type: spec.type ?? 'any',
          always_present: spec.always_present === true,
          description: spec.description,
          producer_step_name: ancestor.step_name,
          producer_type_key: ancestor.type_key,
          is_branch_conditional: conditional,
        });
      }
    }

    // Add per-folder state fields
    if (schema?.state_per_folder_fields) {
      for (const [fieldName, rawSpec] of Object.entries(schema.state_per_folder_fields)) {
        const spec = rawSpec as { type?: string; description?: string; always_present?: boolean; implicit?: boolean };
        if (spec.implicit) continue;

        const path = `state.${ancestor.step_name}.${fieldName}`;
        if (seenPaths.has(path)) continue;
        seenPaths.add(path);

        reachable.push({
          path,
          display_path: `${ancestor.step_name}.${fieldName}`,
          field_name: fieldName,
          type: spec.type ?? 'any',
          always_present: spec.always_present === true,
          description: spec.description,
          producer_step_name: ancestor.step_name,
          producer_type_key: ancestor.type_key,
          is_branch_conditional: conditional,
          per_folder: true,
        });
      }
    }

    // Add artifact outputs
    if (schema?.artifact_outputs) {
      for (const [handleName, rawSpec] of Object.entries(schema.artifact_outputs)) {
        const spec = rawSpec as { artifact_type?: string; state?: string; description?: string; always_present?: boolean };

        const path = `state.${ancestor.step_name}.${handleName}`;
        if (seenPaths.has(path)) continue;
        seenPaths.add(path);

        reachable.push({
          path,
          display_path: `${ancestor.step_name}.${handleName}`,
          field_name: handleName,
          type: 'artifact_handle',
          always_present: spec.always_present === true,
          description: spec.description,
          producer_step_name: ancestor.step_name,
          producer_type_key: ancestor.type_key,
          is_branch_conditional: conditional,
          artifact_type: spec.artifact_type,
          artifact_state: spec.state,
        });
      }
    }

    // Check if this is a branch node (decision/switch/router)
    const sem = getNodeSemanticForReachable(nt);
    const isBranchNode = sem === 'decision' || sem === 'switch' || ancestor.type_key === 'parser_router';
    const nextConditional = conditional || isBranchNode;

    // Continue BFS with this node's parents
    for (const src of incoming.get(id) ?? []) {
      queue.push({ id: src, conditional: nextConditional });
    }
  }

  return reachable;
}

// ─── Helper: auto-pick upstream field ─────────────────────────
function autoPickUpstream(
  fieldName: string,
  fieldSpec: CapabilitySchemaField,
  reachable: ReachableField[],
): string | undefined {
  // Try to find a type-compatible upstream field
  const compatible = reachable.filter((r) => r.type === fieldSpec.type);
  if (compatible.length === 1) return compatible[0].path;
  // Try to find by name similarity
  const byName = reachable.filter((r) => r.path.toLowerCase().includes(fieldName.toLowerCase()));
  if (byName.length === 1) return byName[0].path;
  return undefined;
}

// ─── Field Row with Source Mode Picker ─────────────────────────
function FieldRowMapped({
  fieldName,
  fieldSpec,
  isInstanceRequired,
  mode,
  value,
  inlineValue,
  reachable,
  variables,
  onChangeMode,
  onChangeValue,
  onToggleRequired,
}: {
  fieldName: string;
  fieldSpec: CapabilitySchemaField;
  isInstanceRequired: boolean;
  mode: SourceMode;
  value: string | undefined;
  inlineValue: unknown;
  reachable: ReachableField[];
  variables: VariableDefinition[];
  onChangeMode: (m: SourceMode) => void;
  onChangeValue: (v: unknown) => void;
  onToggleRequired: (v: boolean) => void;
}) {
  const isRequired = fieldSpec.required === 'always';
  const typedReachable = reachable.filter((r) => r.type === fieldSpec.type);
  const otherReachable = reachable.filter((r) => !typedReachable.includes(r));

  return (
    <div className={`p-2.5 rounded-lg border ${isRequired ? 'border-red-200 dark:border-red-800 bg-red-50/30 dark:bg-red-950/10' : 'border-border bg-muted/20'}`}>
      {/* Field Header */}
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-[11px] font-medium text-foreground">{fieldName}</span>
        <Badge variant="outline" className="text-[8px] h-3.5 px-1 font-mono">{fieldSpec.type}</Badge>
        {isRequired && <Badge variant="destructive" className="text-[8px] h-3.5 px-1">required</Badge>}
        {!isRequired && isInstanceRequired && (
          <Badge variant="secondary" className="text-[8px] h-3.5 px-1">instance-required</Badge>
        )}
        {!isRequired && !isInstanceRequired && <Badge variant="secondary" className="text-[8px] h-3.5 px-1">optional</Badge>}
      </div>

      {fieldSpec.description && (
        <p className="text-[10px] text-muted-foreground mb-2">{fieldSpec.description}</p>
      )}

      {/* Source Mode Buttons */}
      <div className="flex flex-wrap gap-1 mb-2">
        <button
          type="button"
          onClick={() => onChangeMode('upstream')}
          className={`px-2 py-1 text-[10px] rounded-md transition-colors ${
            mode === 'upstream'
              ? 'bg-primary text-primary-foreground'
              : 'bg-background border border-border hover:bg-muted'
          }`}
          title="Map from upstream node output"
        >
          ⬆ Upstream
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('inline')}
          className={`px-2 py-1 text-[10px] rounded-md transition-colors ${
            mode === 'inline'
              ? 'bg-primary text-primary-foreground'
              : 'bg-background border border-border hover:bg-muted'
          }`}
          title="Set a literal value"
        >
          ✏ Inline
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('variable')}
          className={`px-2 py-1 text-[10px] rounded-md transition-colors ${
            mode === 'variable'
              ? 'bg-primary text-primary-foreground'
              : 'bg-background border border-border hover:bg-muted'
          }`}
          title="Bind to pipeline variable"
        >
          {'{ }'} Variable
        </button>
        {!isRequired && (
          <button
            type="button"
            onClick={() => onChangeMode('skip')}
            className={`px-2 py-1 text-[10px] rounded-md transition-colors ${
              mode === 'skip'
                ? 'bg-amber-500 text-white'
                : 'bg-background border border-border hover:bg-muted'
            }`}
            title="Use default value"
          >
            — Skip
          </button>
        )}
      </div>

      {/* Value Control based on mode */}
      <div className="space-y-2">
        {mode === 'upstream' && (
          <Select value={value || '__none__'} onValueChange={(v) => onChangeValue(v === '__none__' ? undefined : v)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Select upstream field..." />
            </SelectTrigger>
            <SelectContent>
              {typedReachable.length > 0 && (
                <SelectItem value="__header1__" disabled className="text-xs font-semibold text-muted-foreground">Type-compatible upstream fields</SelectItem>
              )}
              {typedReachable.map((r) => (
                <SelectItem key={r.path} value={r.path} className="text-xs pl-4">
                  {r.display_path}
                  {r.is_branch_conditional && ' ⚠ branch'}
                </SelectItem>
              ))}
              {otherReachable.length > 0 && (
                <SelectItem value="__header2__" disabled className="text-xs font-semibold text-muted-foreground">Other fields</SelectItem>
              )}
              {otherReachable.map((r) => (
                <SelectItem key={r.path} value={r.path} className="text-xs text-muted-foreground pl-4">
                  {r.display_path} ({r.type})
                </SelectItem>
              ))}
              {reachable.length === 0 && (
                <SelectItem value="__none__" disabled className="text-xs text-muted-foreground">No upstream fields available</SelectItem>
              )}
            </SelectContent>
          </Select>
        )}

        {mode === 'inline' && (
          <Input
            type="text"
            value={inlineValue == null ? '' : String(inlineValue)}
            onChange={(e) => onChangeValue(e.target.value)}
            placeholder={fieldSpec.default != null ? `Default: ${String(fieldSpec.default)}` : `Enter ${fieldSpec.type} value`}
            className="h-8 text-xs"
          />
        )}

        {mode === 'variable' && (
          <Select value={value || '__none__'} onValueChange={(v) => onChangeValue(v === '__none__' ? undefined : v)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Select variable..." />
            </SelectTrigger>
            <SelectContent>
              {variables.length === 0 && (
                <SelectItem value="__none__" disabled className="text-xs text-muted-foreground">No variables defined</SelectItem>
              )}
              {variables.map((v) => (
                <SelectItem key={v.name} value={v.name} className="text-xs">
                  {v.name} ({v.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {mode === 'skip' && (
          <p className="text-[10px] text-muted-foreground italic">
            Field will be omitted; worker uses its default
          </p>
        )}
      </div>

      {/* Instance Required Checkbox */}
      {!isRequired && (mode === 'upstream' || mode === 'variable') && (
        <label className="flex items-center gap-2 mt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isInstanceRequired}
            onChange={(e) => onToggleRequired(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-border"
          />
          <span className="text-[10px] text-muted-foreground">
            Fail this step if the bound value is null at dispatch
          </span>
        </label>
      )}
    </div>
  );
}

// ─── Artifact Input Row ───────────────────────────────────────
function ArtifactInputRow({
  slotName,
  spec,
  binding,
  reachable,
  onChangeSource,
  onToggleSkipIfNull,
}: {
  slotName: string;
  spec: { artifact_type: string; state?: string; required?: string; description?: string };
  binding: import('../types').VariableBinding | undefined;
  reachable: ReachableField[];
  onChangeSource: (path: string | undefined) => void;
  onToggleSkipIfNull: (v: boolean) => void;
}) {
  const isRequired = (spec.required ?? 'always') === 'always';
  const noBinding = !binding;
  const matchingHandles = reachable.filter(
    (r) => r.type === 'artifact_handle' && r.artifact_type === spec.artifact_type,
  );
  const selectedPath = binding?.variable ?? '';
  const selectedHandle = matchingHandles.find((r) => r.path === selectedPath);
  const isBranchConditional = selectedHandle?.is_branch_conditional === true;
  const skipIfNull = binding?.skip_if_null === true;

  return (
    <div className={`p-2.5 rounded-lg border ${isRequired && noBinding ? 'border-red-200 dark:border-red-800 bg-red-50/30 dark:bg-red-950/10' : 'border-blue-200 dark:border-blue-800 bg-blue-50/30 dark:bg-blue-950/10'}`}>
      {/* Header */}
      <div className="flex items-center gap-2 mb-1.5">
        {isRequired && noBinding && (
          <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
        )}
        <span className="text-[11px] font-medium text-foreground">{slotName}</span>
        <Badge variant="outline" className="text-[8px] h-3.5 px-1 font-mono bg-blue-100 dark:bg-blue-900">
          {spec.artifact_type}
          {spec.state && ` · ${spec.state}`}
        </Badge>
        {isRequired && noBinding && (
          <Badge variant="destructive" className="text-[8px] h-3.5 px-1">required</Badge>
        )}
        {isRequired && !noBinding && (
          <Badge variant="outline" className="text-[8px] h-3.5 px-1 border-green-300 text-green-600 bg-green-50">bound</Badge>
        )}
        {!isRequired && <Badge variant="secondary" className="text-[8px] h-3.5 px-1">optional</Badge>}
      </div>

      {/* Validation Error Message */}
      {isRequired && noBinding && (
        <div className="flex items-start gap-1.5 mb-2 p-1.5 rounded bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800">
          <AlertCircle className="w-3 h-3 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span className="text-[10px] text-red-600 dark:text-red-400 leading-tight">
            This artifact input is required. Select a source from upstream nodes.
          </span>
        </div>
      )}

      {spec.description && (
        <p className="text-[10px] text-muted-foreground mb-2">{spec.description}</p>
      )}

      {/* Source Selector */}
      <Select value={selectedPath || '__unbound__'} onValueChange={(v) => onChangeSource(v === '__unbound__' ? undefined : v)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue placeholder="Select artifact source..." />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__unbound__" className="text-xs text-muted-foreground">— unbound —</SelectItem>
          {matchingHandles.map((r) => (
            <SelectItem key={r.path} value={r.path} className="text-xs">
              {r.display_path}
              {r.artifact_state && ` (${r.artifact_state})`}
              {r.is_branch_conditional && ' ⚠ branch'}
            </SelectItem>
          ))}
          {matchingHandles.length === 0 && (
            <SelectItem value="__none__" disabled className="text-xs text-muted-foreground">
              No matching {spec.artifact_type} source upstream
            </SelectItem>
          )}
        </SelectContent>
      </Select>

      {/* Skip if null checkbox for branch-conditional */}
      {isBranchConditional && (
        <div className="mt-2 p-2 bg-amber-50 dark:bg-amber-950/20 rounded border border-amber-200 dark:border-amber-800">
          <p className="text-[10px] text-amber-700 dark:text-amber-400 mb-1">
            ⚠ Upstream step may be skipped at runtime (conditional branch)
          </p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipIfNull}
              onChange={(e) => onToggleSkipIfNull(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-border"
            />
            <span className="text-[10px] text-muted-foreground">
              Skip this step instead of failing when artifact is absent
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

// ─── Field Mapper (Main Component) ────────────────────────────
export function FieldMapper({
  node,
  nodeType,
  nodes,
  edges,
  nodeTypeRegistry,
  tab,
}: {
  node: WorkflowNodeInstance;
  nodeType: NodeTypeInfo | undefined;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
  nodeTypeRegistry: NodeTypeInfo[];
  tab: 'input' | 'output';
}) {
  const updateNodeConfig = useWorkflowStore((s) => s.updateNodeConfig);
  // Merge base + queue-variant + default-artifact schemas so every field the
  // node can emit/consume is surfaced, regardless of active source-shape/queue.
  const schema = useMemo(() => getMergedCapabilitySchema(nodeType), [nodeType]);

  // Get reachable upstream fields (for input tab only)
  const reachable = useMemo(() => {
    if (tab !== 'input') return [];
    return getReachableFields(nodes, edges, node.id, nodeTypeRegistry);
  }, [nodes, edges, node.id, nodeTypeRegistry, tab]);

  // Local state for source modes (initialized from existing bindings/inline_config)
  const [modes, setModes] = useState<Record<string, SourceMode>>(() => {
    const out: Record<string, SourceMode> = {};
    const fields = tab === 'input' ? schema?.input_fields : schema?.output_fields;
    if (fields) {
      for (const fname of Object.keys(fields)) {
        out[fname] = detectSourceMode(fname, node.inline_config, node.bindings);
      }
    }
    return out;
  });

  if (!schema) {
    return (
      <div className="p-4 text-center text-[11px] text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-border">
        <p className="font-medium mb-1">No Capability Schema</p>
        <p>This node type does not have a registered capability schema.</p>
      </div>
    );
  }

  const fields = tab === 'input' ? schema.input_fields : schema.output_fields;
  const artifacts = tab === 'input' ? schema.artifact_inputs : schema.artifact_outputs;
  const isProfileBased = !!nodeType?.profile_type;

  // Filter visible fields based on node type
  // For profile-based nodes (Ingest, Parser, Text Processing, Chunking, Embedding, Export):
  // - Input tab: NO input fields shown (managed by profile), only artifact_inputs
  // - Output tab: Show output fields normally
  const visibleFields = Object.entries(fields || {}).filter(([, rawSpec]) => {
    const spec = rawSpec as CapabilitySchemaField;
    if (spec.implicit) return false;
    if (spec.queue_routing) return false;
    // For profile-based nodes in input tab: hide ALL input fields (they're managed by profile)
    if (isProfileBased && tab === 'input') return false;
    return true;
  });

  const artifactEntries = Object.entries(artifacts || {});

  if (visibleFields.length === 0 && artifactEntries.length === 0) {
    return (
      <div className="p-4 text-center text-[11px] text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-border">
        <p className="font-medium mb-1">No Configurable Fields</p>
        <p>{isProfileBased ? 'All parameters managed by profile' : 'No fields available for this node'}</p>
      </div>
    );
  }

  // Helper: write field binding
  function writeField(fieldName: string, mode: SourceMode, value: unknown) {
    const inline = { ...(node.inline_config || {}) };
    let bindings = (node.bindings || []).filter(
      (b) => !(b.direction === 'in' && b.slot === fieldName),
    );

    if (mode === 'inline') {
      inline[fieldName] = value;
    } else {
      delete inline[fieldName];
    }
    if ((mode === 'upstream' || mode === 'variable') && typeof value === 'string' && value) {
      bindings = [...bindings, { variable: value, slot: fieldName, direction: 'in' }];
    }

    updateNodeConfig(node.id, { bindings, inline_config: inline });
  }

  // Helper: toggle instance required
  function toggleInstanceRequired(fieldName: string, checked: boolean) {
    const bindings = (node.bindings || []).map((b) =>
      b.direction === 'in' && b.slot === fieldName
        ? { ...b, instance_required: checked || undefined }
        : b,
    );
    updateNodeConfig(node.id, { bindings, inline_config: node.inline_config || {} });
  }

  // Helper: write artifact binding
  function writeArtifactBinding(slotName: string, path: string | undefined) {
    const bindings = (node.bindings || []).filter(
      (b) => !(b.direction === 'in' && b.slot === slotName),
    );
    if (path) {
      bindings.push({ variable: path, slot: slotName, direction: 'in' });
    }
    updateNodeConfig(node.id, { bindings, inline_config: node.inline_config || {} });
  }

  // Helper: toggle skip if null for artifacts
  function toggleArtifactSkipIfNull(slotName: string, checked: boolean) {
    const bindings = (node.bindings || []).map((b) =>
      b.direction === 'in' && b.slot === slotName
        ? { ...b, skip_if_null: checked || undefined }
        : b,
    );
    updateNodeConfig(node.id, { bindings, inline_config: node.inline_config || {} });
  }

  return (
    <div className="space-y-4">
      {/* Summary Pills */}
      <div className="flex flex-wrap gap-1.5">
        {isProfileBased ? (
          <>
            <Badge variant="secondary" className="text-[9px] h-5">{visibleFields.length} overridable</Badge>
            {artifactEntries.length > 0 && (
              <Badge variant="destructive" className="text-[9px] h-5">{artifactEntries.length} artifact input{artifactEntries.length === 1 ? '' : 's'}</Badge>
            )}
          </>
        ) : (
          <>
            <Badge variant="destructive" className="text-[9px] h-5">
              {visibleFields.filter(([, s]) => (s as CapabilitySchemaField).required === 'always').length} required
            </Badge>
            <Badge variant="secondary" className="text-[9px] h-5">
              {visibleFields.filter(([, s]) => (s as CapabilitySchemaField).required !== 'always').length} optional
            </Badge>
          </>
        )}
      </div>

      {/* Hint Text */}
      <p className="text-[10px] text-muted-foreground">
        {isProfileBased
          ? 'Required parameters covered by profile. Override optional values via upstream, inline, or variable.'
          : 'For each required input, pick a source: upstream output, inline literal, or pipeline variable.'}
      </p>

      {/* Input Fields */}
      {visibleFields.length > 0 && tab === 'input' && (
        <div className="border-t border-border pt-2">
        <CollapsibleSection title="Input Fields" count={visibleFields.length} defaultOpen>
          <div className="space-y-3">
            {visibleFields.map(([fname, rawSpec]) => {
              const spec = rawSpec as CapabilitySchemaField;
              const mode = modes[fname] ?? 'skip';
              const inlineValue = node.inline_config?.[fname];
              const bindingForField = (node.bindings || []).find(
                (b) => b.direction === 'in' && b.slot === fname,
              );
              let value: string | undefined = bindingForField?.variable;

              // Auto-pick upstream if in upstream mode but no value
              if (mode === 'upstream' && !value) {
                const picked = autoPickUpstream(fname, spec, reachable);
                if (picked) {
                  value = picked;
                  setTimeout(() => writeField(fname, 'upstream', picked), 0);
                }
              }

              const isInstanceRequired = bindingForField?.instance_required === true;

              return (
                <FieldRowMapped
                  key={fname}
                  fieldName={fname}
                  fieldSpec={spec}
                  isInstanceRequired={isInstanceRequired}
                  mode={mode}
                  value={value}
                  inlineValue={inlineValue}
                  reachable={reachable}
                  variables={[]} // TODO: get from graph variables
                  onChangeMode={(m) => {
                    setModes((prev) => ({ ...prev, [fname]: m }));
                    if (m === 'skip') {
                      writeField(fname, 'skip', undefined);
                    } else if (m === 'upstream') {
                      const picked = autoPickUpstream(fname, spec, reachable);
                      if (picked) writeField(fname, 'upstream', picked);
                    }
                  }}
                  onChangeValue={(v) => writeField(fname, mode, v)}
                  onToggleRequired={(v) => toggleInstanceRequired(fname, v)}
                />
              );
            })}
          </div>
        </CollapsibleSection>
        </div>
      )}

      {/* Output Fields (read-only display) */}
      {visibleFields.length > 0 && tab === 'output' && (
        <div className="border-t border-border pt-2">
        <CollapsibleSection title="Output Fields" count={visibleFields.length} defaultOpen>
          <div className="space-y-2">
            {visibleFields.map(([fname, spec]) => (
              <div key={fname} className="p-2 rounded-md bg-muted/30 border border-border/50">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium">{fname}</span>
                  <Badge variant="outline" className="text-[8px] h-3.5 px-1 font-mono">{(spec as CapabilitySchemaField).type}</Badge>
                  {(spec as CapabilitySchemaField).required === 'always' && (
                    <Badge variant="destructive" className="text-[8px] h-3.5 px-1">required</Badge>
                  )}
                </div>
                {(spec as CapabilitySchemaField).description && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">{(spec as CapabilitySchemaField).description}</p>
                )}
              </div>
            ))}
          </div>
        </CollapsibleSection>
        </div>
      )}

      {/* Artifact Binding (input tab only) — shown FIRST, matches prototype */}
      {artifactEntries.length > 0 && tab === 'input' && (
        <div className="border-t border-border pt-2">
        <CollapsibleSection
          title="Artifact Binding"
          subtitle="Connect the upstream step's artifact output to this node's input slot. The pipeline engine fans out one task per item."
          count={artifactEntries.length}
          defaultOpen
        >
          <div className="space-y-3">
            {artifactEntries.map(([slotName, rawSpec]) => {
              const spec = rawSpec as { artifact_type: string; state?: string; required?: string; description?: string };
              const binding = (node.bindings || []).find(
                (b) => b.direction === 'in' && b.slot === slotName,
              );
              return (
                <div key={slotName}>
                  <ArtifactInputRow
                    slotName={slotName}
                    spec={spec}
                    binding={binding}
                    reachable={reachable}
                    onChangeSource={(path) => writeArtifactBinding(slotName, path)}
                    onToggleSkipIfNull={(v) => toggleArtifactSkipIfNull(slotName, v)}
                  />
                  {/* The binding decides which text is classified (backend 2026-10-07). */}
                  {node.type_key === 'classification' && slotName === 'text_elements' && (
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      Bind to the text-processing step to classify the cleaned (masked) text, or to the parser step to
                      classify the raw text.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CollapsibleSection>
        </div>
      )}

      {/* State Explorer - shows reachable fields grouped by upstream node (matches prototype, shown BELOW Artifact Binding) */}
      {tab === 'input' && reachable.length > 0 && (
        <div className="border-t border-border pt-2">
          <CollapsibleSection
            title="State Explorer"
            subtitle={`${reachable.length} reachable field${reachable.length === 1 ? '' : 's'} from upstream nodes`}
            count={reachable.length}
            defaultOpen={false}
          >
            <StateExplorerGroups fields={reachable} />
          </CollapsibleSection>
        </div>
      )}

      {/* Artifact Outputs (output tab only - read-only) */}
      {artifactEntries.length > 0 && tab === 'output' && (
        <div className="border-t border-border pt-2">
        <CollapsibleSection title="Artifact Outputs" count={artifactEntries.length} defaultOpen>
          <div className="space-y-2">
            {artifactEntries.map(([name, spec]) => (
              <div key={name} className="p-2 rounded-md bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium">{name}</span>
                  <Badge variant="outline" className="text-[8px] h-3.5 px-1 font-mono bg-blue-100 dark:bg-blue-900">
                    {(spec as { artifact_type: string }).artifact_type}
                  </Badge>
                  {(spec as { required?: string }).required === 'always' && (
                    <Badge variant="destructive" className="text-[8px] h-3.5 px-1">required</Badge>
                  )}
                </div>
                {(spec as { description?: string }).description && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">{(spec as { description?: string }).description}</p>
                )}
              </div>
            ))}
          </div>
        </CollapsibleSection>
        </div>
      )}
    </div>
  );
}

// ─── State Explorer Groups (groups fields by upstream node) ────
function StateExplorerGroups({ fields }: { fields: ReachableField[] }) {
  // Group fields by producer_step_name
  const groups = useMemo(() => {
    const map = new Map<string, ReachableField[]>();
    for (const field of fields) {
      const list = map.get(field.producer_step_name) ?? [];
      list.push(field);
      map.set(field.producer_step_name, list);
    }
    return Array.from(map.entries());
  }, [fields]);

  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const [stepName] of groups) {
      initial.add(stepName);
    }
    return initial;
  });
  const [copied, setCopied] = useState<string | null>(null);

  const toggleGroup = (stepName: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(stepName)) {
        next.delete(stepName);
      } else {
        next.add(stepName);
      }
      return next;
    });
  };

  const copyPath = (path: string) => {
    navigator.clipboard.writeText(path).then(() => {
      setCopied(path);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  return (
    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
      {groups.map(([stepName, stepFields]) => {
        const isOpen = openGroups.has(stepName);
        return (
          <div key={stepName} className="border border-border rounded-md overflow-hidden">
            {/* Group header - clickable to toggle */}
            <button
              type="button"
              onClick={() => toggleGroup(stepName)}
              className="flex items-center gap-2 w-full px-2 py-1.5 bg-muted/30 border-b border-border hover:bg-muted/50 transition-colors text-left"
            >
              <span className="text-[10px] text-muted-foreground shrink-0">
                {isOpen ? '▼' : '▶'}
              </span>
              <span className="text-[11px] font-semibold text-foreground">{stepName}</span>
              <span className="text-[10px] text-muted-foreground">({stepFields[0]?.producer_type_key})</span>
              <Badge variant="secondary" className="text-[9px] h-4 px-1.5 ml-auto">
                {stepFields.length} field{stepFields.length !== 1 ? 's' : ''}
              </Badge>
            </button>
            {/* Fields table - collapsible */}
            {isOpen && (
              <div className="divide-y divide-border">
                {stepFields.map((field) => (
                  <div
                    key={field.path}
                    className={`flex items-center justify-between px-2 py-1.5 ${field.is_branch_conditional ? 'bg-amber-50/30 dark:bg-amber-950/10' : ''}`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <code className="text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate">
                        {field.display_path}
                      </code>
                      {field.is_branch_conditional && (
                        <span title="Branch-conditional: only present if this decision branch ran" className="text-amber-500 text-[10px]">
                          ⚠
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="outline" className="text-[8px] h-4 px-1 font-mono">
                        {field.artifact_type ? `${field.artifact_type}` : field.type}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => copyPath(field.display_path)}
                        className="text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                        title="Copy path to clipboard"
                      >
                        {copied === field.display_path ? '✓' : '⎘'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Category color helper ────────────────────────────────────
function getCategoryColor(category?: string): string {
  const colors: Record<string, string> = {
    'AI & LLM': '#8B5CF6',
    'Classification': '#F59E0B',
    'Control': '#6366F1',
    'Extraction': '#EC4899',
    'Integration': '#3B82F6',
    'Processing': '#06B6D4',
    'Sink': '#10B981',
    'Source': '#4A90D9',
    'Transform': '#F97316',
  };
  return colors[category || ''] || '#6B7280';
}
