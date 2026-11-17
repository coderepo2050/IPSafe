/**
 * NodePropertiesModal — modal wrapper around the same logic as ConfigPanel.
 *
 * Mirrors ConfigPanel field derivation exactly:
 *  - uses node.inline_config (not node.config)
 *  - uses dynamic tab plan from nodeType.tabs (or computed defaults)
 *  - uses profileSchema override from getProfileConfig
 *  - applies evaluateWhen / hidden / tab filtering on config fields
 *  - passes connection_profile_type filter to listConnectionProfiles
 */
import { useMemo, useState, useEffect } from 'react';
import {
  X, Settings2, AlertCircle, Loader2,
  ChevronDown, ChevronRight,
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
import { useWorkflowStore } from '../workflowStore';
import { workflowApi } from '../workflowApi';
import type { NodeTypeInfo, ConfigFieldSpec, WhenClause } from '../types';
import { FieldMapper, OutputsTab } from './ConfigPanel';

// ─── evaluateWhen: matches ConfigPanel logic exactly ──────────────────────────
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

function humanize(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const PROFILE_LABEL: Record<string, string> = {
  parsing: 'Parser Profile',
  import: 'Import Profile',
  chunking: 'Chunking Profile',
  text_processing: 'Text Processing Profile',
  embedding: 'Embedding Profile',
  export: 'Export Profile',
  classification: 'Classification Profile',
  extraction: 'Extraction Profile',
};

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

// ─── Field Row (matches ConfigPanel) ─────────────────────────────────────────
function FieldRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground font-medium">{label}</Label>
      {children}
    </div>
  );
}

// ─── Dynamic Config Field — full parity with ConfigPanel's ConfigField ────────
function ConfigField({
  field, value, onChange,
}: {
  field: ConfigFieldSpec & { key: string };
  value: any;
  onChange: (val: any) => void;
}) {
  const label = (field as any).label || humanize(field.key);
  const desc = field.description;
  const currentVal = value ?? field.default ?? '';
  const isRequired = field.required === true || (field as any).required === 'always' || (field as any).required_always;

  const exprBadge = (field as any).expression_allowed ? (
    <span className="ml-1 text-[9px] font-mono text-violet-500 bg-violet-50 dark:bg-violet-950/30 px-1 rounded" title="Supports {{ state.x }} expressions">&#123;&#123;&#125;&#125;</span>
  ) : null;

  if ((field as any).locked) {
    return (
      <FieldRow label={label}>
        <div className="flex items-center gap-1.5">
          <Input type="text" value={currentVal !== '' && currentVal != null ? String(currentVal) : ''} readOnly className="h-8 text-xs bg-muted/40 text-muted-foreground cursor-default flex-1" />
          <span className="text-[10px] text-muted-foreground shrink-0" title="Managed by profile">🔒</span>
        </div>
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'boolean') {
    return (
      <div className="flex items-center justify-between">
        <div>
          <Label className="text-[11px] text-foreground font-medium">
            {label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}
          </Label>
          {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
        </div>
        <Switch checked={!!currentVal} onCheckedChange={onChange} />
      </div>
    );
  }

  if (field.type === 'select') {
    const opts = ((field as any).options || []) as any[];
    const groups = (field as any).option_groups || [];
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
        <Select value={String(currentVal)} onValueChange={onChange}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="-- select --" /></SelectTrigger>
          <SelectContent>
            {groups.length > 0
              ? groups.map((g: any) => (
                  <div key={g.group}>
                    <div className="px-2 py-1 text-[9px] font-semibold uppercase text-muted-foreground">{g.group}</div>
                    {g.options.map((o: any) => (
                      <SelectItem key={String(o.value)} value={String(o.value)} className="text-xs">{o.label}</SelectItem>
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

  if (field.type === 'text') {
    return (
      <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
        <Textarea
          value={typeof currentVal === 'string' ? currentVal : String(currentVal)}
          onChange={(e) => onChange(e.target.value)}
          className="text-xs min-h-[60px] resize-y"
          placeholder={(field as any).placeholder || desc || `Enter ${label.toLowerCase()}...`}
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
            placeholder={(field as any).placeholder || 'def run(context: dict) -> dict:\n    return context'}
            spellCheck={false}
          />
        </div>
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  if (field.type === 'json' || field.type === 'variable_map') {
    const jsonVal = typeof currentVal === 'object' ? JSON.stringify(currentVal, null, 2) : String(currentVal);
    return (
      <FieldRow label={<>{label}{exprBadge}</>}>
        <Textarea
          value={jsonVal}
          onChange={(e) => { try { onChange(JSON.parse(e.target.value)); } catch { onChange(e.target.value); } }}
          className="text-xs font-mono min-h-[60px] resize-y"
          placeholder={field.type === 'variable_map' ? '{"key": "value"}' : '{}'}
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
          min={(field as any).min}
          max={(field as any).max}
          value={currentVal !== '' && currentVal != null ? String(currentVal) : ''}
          onChange={(e) => onChange(field.type === 'integer' ? (parseInt(e.target.value) || 0) : (parseFloat(e.target.value) || 0))}
          className="h-8 text-xs"
          placeholder={(field as any).placeholder || desc || ''}
        />
        {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
      </FieldRow>
    );
  }

  // Default: string / connection_profile_picker / model_picker / variable_ref / template_select
  return (
    <FieldRow label={<>{label}{isRequired && <span className="ml-1 text-[9px] text-red-500">*</span>}{exprBadge}</>}>
      <Input
        type="text"
        value={typeof currentVal === 'string' ? currentVal : (currentVal != null ? String(currentVal) : '')}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 text-xs"
        placeholder={(field as any).placeholder || desc || `Enter ${label.toLowerCase()}...`}
      />
      {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
    </FieldRow>
  );
}

// ─── Collapsible section ──────────────────────────────────────────────────────
function CollapsibleSection({
  title, children, defaultOpen = true,
}: {
  title: string; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 w-full px-3 py-2 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
        <span className="text-xs font-semibold text-foreground flex-1">{title}</span>
      </button>
      {open && <div className="px-3 py-2.5 border-t border-border">{children}</div>}
    </div>
  );
}

// ─── Main Modal ───────────────────────────────────────────────────────────────

interface NodePropertiesModalProps {
  nodeId: string;
  onClose: () => void;
}

type ModalTabId = 'general' | 'config' | 'input' | 'output' | 'run';

export default function NodePropertiesModal({ nodeId, onClose }: NodePropertiesModalProps) {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);
  const updateNodeConfig = useWorkflowStore((s) => s.updateNodeConfig);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);
  const pipelineVariables = useWorkflowStore((s) => s.pipelineVariables);

  const [activeTab, setActiveTab] = useState<ModalTabId>('general');
  const [profiles, setProfiles] = useState<any[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [connProfiles, setConnProfiles] = useState<any[]>([]);
  const [connProfilesLoading, setConnProfilesLoading] = useState(false);
  const [profileSchema, setProfileSchema] = useState<Record<string, ConfigFieldSpec | any> | null>(null);
  const [profileSchemaLoading, setProfileSchemaLoading] = useState(false);

  const node = useMemo(() => nodes.find((n) => n.id === nodeId), [nodes, nodeId]);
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

  // ─── Config fields — mirrors ConfigPanel exactly (inline_config, profileSchema, evaluateWhen, hidden) ──
  const configFields = useMemo(() => {
    const schema = profileSchema || nodeType?.config_schema;
    if (!schema) return [];
    const currentConfig = node?.inline_config || {};
    return Object.entries(schema)
      .filter(([key]) => key !== 'required')
      .map(([key, fieldSchema]) => ({ key, ...(fieldSchema as ConfigFieldSpec) }))
      .filter((field) => !(field as any).hidden)
      .filter((field) => evaluateWhen((field as any).when, currentConfig));
  }, [profileSchema, nodeType?.config_schema, node?.inline_config]);

  const profileLabel = useMemo(() => {
    if (!nodeType?.profile_type) return '';
    return PROFILE_LABEL[nodeType.profile_type] || humanize(nodeType.profile_type) + ' Profile';
  }, [nodeType?.profile_type]);

  const selectedProfileName = node?.profile_name || '';
  const catColor = getCategoryColor(nodeType?.category);

  // ─── Load processing profiles ──────────────────────────────────────────────
  useEffect(() => {
    if (!nodeType?.profile_type) { setProfiles([]); return; }
    let cancelled = false;
    setProfilesLoading(true);
    workflowApi.listProfiles(nodeType.profile_type).then((data: any) => {
      if (!cancelled) setProfiles(Array.isArray(data) ? data : data?.profiles || []);
    }).catch(() => { if (!cancelled) setProfiles([]); })
      .finally(() => { if (!cancelled) setProfilesLoading(false); });
    return () => { cancelled = true; };
  }, [nodeType?.profile_type]);

  // ─── Load connection profiles (with type filter — matches ConfigPanel) ──────
  useEffect(() => {
    if (!nodeType?.requires_connection_profile) { setConnProfiles([]); return; }
    let cancelled = false;
    setConnProfilesLoading(true);
    const category = (nodeType as any).connection_profile_type || undefined;
    workflowApi.listConnectionProfiles(category).then((data: any) => {
      if (!cancelled) setConnProfiles(Array.isArray(data) ? data : data?.connection_profiles || []);
    }).catch(() => { if (!cancelled) setConnProfiles([]); })
      .finally(() => { if (!cancelled) setConnProfilesLoading(false); });
    return () => { cancelled = true; };
  }, [nodeType?.requires_connection_profile, (nodeType as any)?.connection_profile_type]);

  // ─── Load profile-specific config schema override (matches ConfigPanel) ─────
  useEffect(() => {
    const profName = node?.connection_profile_name;
    if (!profName || !nodeType?.type_key) { setProfileSchema(null); return; }
    let cancelled = false;
    setProfileSchemaLoading(true);
    workflowApi.getProfileConfig(profName, nodeType.type_key).then((data: any) => {
      if (!cancelled) setProfileSchema(data?.config ?? data?.config_schema ?? null);
    }).catch(() => { if (!cancelled) setProfileSchema(null); })
      .finally(() => { if (!cancelled) setProfileSchemaLoading(false); });
    return () => { cancelled = true; };
  }, [node?.connection_profile_name, nodeType?.type_key]);

  // ─── Close on Escape ───────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!node) return null;

  // ─── Handlers — use inline_config (matches ConfigPanel) ───────────────────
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

  const handleMergeModeChange = (value: string) => {
    updateNodeConfig(node.id, {
      inline_config: { ...(node.inline_config || {}), merge_mode: value as 'all_success' | 'none_failed_min_one_success' | 'one_success' },
    });
  };

  // ─── Dynamic tab plan — same logic as ConfigPanel ─────────────────────────
  const tabPlan: ModalTabId[] = (nodeType?.tabs as ModalTabId[] | undefined) || (() => {
    const hasCapability = !!(nodeType as any)?.capability_schema;
    const hasConfig = !!nodeType?.config_schema && Object.keys(nodeType.config_schema).length > 0;
    if (nodeType?.profile_type) {
      return hasCapability ? ['general', 'config', 'input', 'output'] : ['general', 'config'];
    }
    if (hasCapability) return ['general', 'input', 'output'];
    return hasConfig ? ['general', 'config'] : ['general'];
  })() as ModalTabId[];

  const TAB_LABEL: Record<string, string> = {
    general: 'General',
    config: 'Config',
    input: nodeType?.profile_type ? 'Input (Artifact)' : 'Input',
    output: 'Output',
    run: 'Run',
  };

  const effectiveActiveTab = tabPlan.includes(activeTab) ? activeTab : tabPlan[0];

  // control node helpers
  const PURE_CONTROL_SEMANTICS = new Set(['noop', 'passthrough', 'split', 'merge', 'decision', 'switch']);
  const nodeSemanticKey = (nodeType as any)?.node_semantic || (nodeType?.type_key ?? '');
  const isPureControl = PURE_CONTROL_SEMANTICS.has(nodeSemanticKey);
  const isApproval = nodeSemanticKey === 'approval';

  return (
    /* Overlay */
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Dialog */}
      <div className="relative bg-card border border-border rounded-xl shadow-2xl w-[680px] max-w-[95vw] max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150">

        {/* ── Header ──────────────────────────────────────────────────── */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border bg-muted/20 rounded-t-xl shrink-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: catColor }}
          >
            <Settings2 className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-foreground truncate">
              Configure Processor
              <span className="ml-2 text-muted-foreground font-normal text-xs">|</span>
              <span className="ml-2 font-mono text-xs text-muted-foreground">{node.step_name}</span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                style={{ background: catColor + '20', color: catColor }}
              >
                {nodeType?.category || 'Node'}
              </span>
              <span className="text-[10px] text-muted-foreground">{nodeType?.display_name || node.type_key}</span>
              {(nodeType as any)?.deprecated && (
                <Badge variant="outline" className="text-[9px] h-4 text-amber-600 border-amber-400">deprecated</Badge>
              )}
            </div>
          </div>

          {nodeErrors.length > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-md">
              <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
              <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                {nodeErrors.length} issue{nodeErrors.length > 1 ? 's' : ''}
              </span>
            </div>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* ── Validation errors banner ──────────────────────────────── */}
        {nodeErrors.length > 0 && (
          <div className="px-5 py-2 bg-red-50 dark:bg-red-950/20 border-b border-red-200 dark:border-red-800 shrink-0">
            {nodeErrors.map((err, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[11px] text-red-600 dark:text-red-400">
                <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                {err.message}
              </div>
            ))}
          </div>
        )}

        {/* ── Tabs + Content ────────────────────────────────────────── */}
        <Tabs
          value={effectiveActiveTab}
          onValueChange={(v) => setActiveTab(v as ModalTabId)}
          className="flex-1 min-h-0 flex flex-col"
        >
          <TabsList
            className="mx-4 mt-3 h-8 shrink-0 grid"
            style={{ gridTemplateColumns: `repeat(${tabPlan.length}, minmax(0, 1fr))` }}
          >
            {tabPlan.map((tabId) => (
              <TabsTrigger key={tabId} value={tabId} className="text-[10px] px-1">
                {TAB_LABEL[tabId] || tabId}
              </TabsTrigger>
            ))}
          </TabsList>

          {/* ── Tab: General ──────────────────────────────────────── */}
          <TabsContent value="general" className="mt-0 data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:flex-1 data-[state=active]:min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-5 py-4 space-y-4">
                {/* Validation errors */}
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

                {/* Deprecation warning */}
                {((nodeType as any)?.replacement_type_key || (nodeType as any)?.status === 'deprecated') && (
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800">
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      ⚠ This node type is deprecated{(nodeType as any)?.replacement_type_key && <> — use <strong>{(nodeType as any).replacement_type_key}</strong> instead</>}.
                    </p>
                  </div>
                )}

                {/* Step Name + Type Key (read-only — matches ConfigPanel) */}
                <div className="grid grid-cols-2 gap-2">
                  <FieldRow label="Step Name">
                    <Input
                      type="text"
                      value={node.step_name}
                      readOnly
                      className="h-8 text-xs bg-muted/50 cursor-not-allowed"
                      title="Step name is auto-generated and cannot be edited"
                    />
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Auto-generated. Used in state paths like state.{'{step_name}'}.{'{field}'}
                    </p>
                  </FieldRow>
                  <FieldRow label="Type Key">
                    <Input type="text" value={node.type_key} readOnly className="h-8 text-xs bg-muted/40 text-muted-foreground cursor-default" />
                  </FieldRow>
                </div>

                {/* Profile selector (matches ConfigPanel General tab) */}
                {nodeType?.profile_type && (
                  <FieldRow label={profileLabel}>
                    {profilesLoading ? (
                      <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading profiles...
                      </div>
                    ) : profiles.length > 0 ? (
                      <Select value={selectedProfileName} onValueChange={handleProfileSelect}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="-- select profile --" /></SelectTrigger>
                        <SelectContent>
                          {profiles.map((p: any) => {
                            const name = p.name || p.Name || p.ParserName || `Profile #${p.id || p.Id}`;
                            return <SelectItem key={name} value={name}><span className="text-xs">{name}</span></SelectItem>;
                          })}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="p-2.5 text-center text-[11px] text-muted-foreground bg-muted/30 rounded-md border border-dashed border-border">
                        No profiles for <span className="font-semibold">{nodeType.profile_type}</span>
                      </div>
                    )}
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {nodeType?.profile_type ? `Profiles for ${nodeType.profile_type}.` : 'Select the profile used by this node.'}
                    </p>
                  </FieldRow>
                )}

                {/* Connection Profile selector (matches ConfigPanel General tab) */}
                {nodeType?.requires_connection_profile && (
                  <FieldRow label="Connection Profile Name">
                    {connProfilesLoading ? (
                      <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading connections...
                      </div>
                    ) : connProfiles.length > 0 ? (
                      <Select value={node.connection_profile_name || ''} onValueChange={handleConnProfileSelect}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select connection..." /></SelectTrigger>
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

                {/* Config fields with tab='general' (matches ConfigPanel) */}
                {nodeType && Object.entries(nodeType.config_schema || {}).filter(([, raw]) => (raw as any)?.tab === 'general').length > 0 && (
                  <div className="space-y-3">
                    {Object.entries(nodeType.config_schema!)
                      .filter(([, raw]) => (raw as any)?.tab === 'general')
                      .map(([key, raw]) => (
                        <ConfigField
                          key={key}
                          field={{ key, ...(raw as ConfigFieldSpec) }}
                          value={node.inline_config?.[key]}
                          onChange={(val) => handleConfigChange(key, val)}
                        />
                      ))}
                  </div>
                )}

                {/* Merge Mode */}
                {incomingEdgeCount > 1 && (
                  <CollapsibleSection title="Merge Mode">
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
                  </CollapsibleSection>
                )}

                {/* Runtime fields (matches ConfigPanel) */}
                {isApproval ? (
                  <div className="grid grid-cols-2 gap-2">
                    <FieldRow label="Approval wait deadline (s)">
                      <Input type="number" value={node.timeout_seconds} onChange={(e) => updateNodeConfig(node.id, { timeout_seconds: parseInt(e.target.value) || 3600 })} className="h-8 text-xs" min={60} />
                    </FieldRow>
                  </div>
                ) : isPureControl ? (
                  <p className="text-[11px] text-muted-foreground italic">
                    Executed in-orchestrator (no worker) — timeout, polling, and retries don't apply.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <FieldRow label="Timeout (s)">
                      <Input type="number" value={node.timeout_seconds} onChange={(e) => updateNodeConfig(node.id, { timeout_seconds: parseInt(e.target.value) || 3600 })} className="h-8 text-xs" min={60} />
                    </FieldRow>
                    <FieldRow label="Poll interval (s)">
                      <Input type="number" value={node.poll_interval_seconds} onChange={(e) => updateNodeConfig(node.id, { poll_interval_seconds: parseInt(e.target.value) || 10 })} className="h-8 text-xs" min={5} max={60} />
                    </FieldRow>
                    <FieldRow label="Max retries">
                      <Input type="number" value={node.max_retries} onChange={(e) => updateNodeConfig(node.id, { max_retries: parseInt(e.target.value) || 0 })} className="h-8 text-xs" min={0} max={10} />
                    </FieldRow>
                    <FieldRow label="Retry delay (s)">
                      <Input type="number" value={node.retry_delay_seconds} onChange={(e) => updateNodeConfig(node.id, { retry_delay_seconds: parseInt(e.target.value) || 30 })} className="h-8 text-xs" min={10} max={600} />
                    </FieldRow>
                  </div>
                )}
              </div>
            </div>
          </TabsContent>

          {/* ── Tab: Config ───────────────────────────────────────── */}
          <TabsContent value="config" className="mt-0 data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:flex-1 data-[state=active]:min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-5 py-4 space-y-4">
                {profileSchemaLoading ? (
                  <div className="flex items-center gap-2 h-8 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading profile schema...
                  </div>
                ) : (() => {
                  const cfgFields = configFields.filter((f) => (f as any).tab !== 'general');
                  if (cfgFields.length === 0) {
                    return (
                      <div className="p-3 bg-muted/30 rounded-lg border border-dashed border-border">
                        <p className="text-[11px] text-muted-foreground text-center">
                          No configuration fields defined for this node type.
                        </p>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      {cfgFields.map((field) => (
                        <ConfigField
                          key={field.key}
                          field={field}
                          value={node.inline_config?.[field.key]}
                          onChange={(val) => handleConfigChange(field.key, val)}
                        />
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </TabsContent>

          {/* ── Tab: Input ────────────────────────────────────────── */}
          <TabsContent value="input" className="mt-0 data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:flex-1 data-[state=active]:min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-4 py-3 space-y-4">
                <FieldMapper
                  node={node}
                  nodeType={nodeType}
                  nodes={nodes}
                  edges={edges}
                  nodeTypeRegistry={nodeTypeRegistry}
                  tab="input"
                />
              </div>
            </div>
          </TabsContent>

          {/* ── Tab: Output ───────────────────────────────────────── */}
          <TabsContent value="output" className="mt-0 data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:flex-1 data-[state=active]:min-h-0">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-4 py-3 space-y-4">
                <OutputsTab
                  node={node}
                  nodeType={nodeType}
                  variables={pipelineVariables}
                  onBindingsChange={(bindings) => updateNodeConfig(node.id, { bindings })}
                />
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {/* ── Footer ──────────────────────────────────────────────── */}
        <div className="flex items-center justify-end gap-3 px-5 py-3 border-t border-border bg-muted/10 rounded-b-xl shrink-0">
          <Button variant="outline" size="sm" onClick={onClose} className="h-8">
            Cancel
          </Button>
          <Button size="sm" onClick={onClose} className="h-8 min-w-[80px]">
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
