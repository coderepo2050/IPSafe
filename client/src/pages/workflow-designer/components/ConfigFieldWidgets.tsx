import { useMemo, useState } from 'react';
import { Plus, Trash2, Play, Code2, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import type { ConfigFieldSpec, WorkflowNodeInstance, WorkflowEdge, NodeTypeInfo } from '../types';
import type { PipelineVariable } from '../workflowStore';

/**
 * Shared context passed to specialized config widgets so they can resolve
 * graph state (variables, edges, sibling config values) WITHOUT hardcoding
 * per-node-type logic. Driven entirely by the node-type config_schema.
 */
export interface ConfigFieldContext {
  node: WorkflowNodeInstance;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
  variables: PipelineVariable[];
  nodeTypeRegistry: NodeTypeInfo[];
  /** Current inline_config values for sibling-field lookups (e.g. entity_routing) */
  inlineConfig: Record<string, any>;
  /** Update any inline_config field by key */
  onConfigChange: (key: string, value: any) => void;
}

function FieldLabel({ label, required, desc }: { label: string; required?: boolean; desc?: string }) {
  return (
    <div className="mb-1">
      <label className="text-[11px] font-medium text-foreground">
        {label}
        {required && <span className="ml-1 text-[9px] text-red-500">*</span>}
      </label>
      {desc && <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{desc}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// switch_on_picker — variable dropdown filtered by entity_routing sibling
// ═══════════════════════════════════════════════════════════════
export function SwitchOnPicker({
  fieldKey,
  spec,
  value,
  ctx,
}: {
  fieldKey: string;
  spec: ConfigFieldSpec;
  value: any;
  ctx: ConfigFieldContext;
}) {
  const label = spec.label || 'Switch On';
  const entityRouting = !!ctx.inlineConfig.entity_routing;
  const availableVars = useMemo(() => {
    if (entityRouting) return ctx.variables.filter((v) => v.scope === 'entity');
    return ctx.variables.filter((v) => (v.scope ?? 'run') !== 'entity');
  }, [ctx.variables, entityRouting]);

  return (
    <div>
      <FieldLabel label={label} required desc={spec.description} />
      <select
        className="w-full h-8 text-[11px] rounded-md border border-border bg-background px-2"
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => ctx.onConfigChange(fieldKey, e.target.value)}
      >
        <option value="">— select variable —</option>
        {availableVars.map((v) => (
          <option key={v.name} value={v.name}>
            {v.name} ({v.type})
          </option>
        ))}
      </select>
      {availableVars.length === 0 && (
        <p className="text-[10px] text-amber-600 mt-1">
          No {entityRouting ? 'per-document' : 'run-level'} variables yet — add one in the Variables tab.
        </p>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// switch_cases_editor — value→port rows + routing summary + simulate
// ═══════════════════════════════════════════════════════════════
export function SwitchCasesEditor({
  fieldKey,
  spec,
  value,
  ctx,
}: {
  fieldKey: string;
  spec: ConfigFieldSpec;
  value: any;
  ctx: ConfigFieldContext;
}) {
  const label = spec.label || 'Cases';
  const cases: Record<string, string> = value && typeof value === 'object' ? value : {};
  const switchOn: string = ctx.inlineConfig.switch_on ?? '';

  const outgoingEdges = useMemo(
    () => ctx.edges.filter((e) => e.source === ctx.node.id),
    [ctx.edges, ctx.node.id]
  );
  const usedPorts = useMemo(() => {
    const ports = new Set<string>();
    outgoingEdges.forEach((e) => {
      if (e.source_port && e.source_port !== 'default') ports.add(e.source_port);
    });
    return Array.from(ports);
  }, [outgoingEdges]);

  const [caseValue, setCaseValue] = useState('');
  const [casePort, setCasePort] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState(() => JSON.stringify(cases, null, 2));
  const [rawError, setRawError] = useState<string | null>(null);
  const [simOpen, setSimOpen] = useState(false);
  const [testValue, setTestValue] = useState('');
  const [testResult, setTestResult] = useState<{ port: string; target: string | null } | null>(null);

  const addCase = () => {
    if (!caseValue || !casePort) return;
    ctx.onConfigChange(fieldKey, { ...cases, [caseValue]: casePort });
    setCaseValue('');
    setCasePort('');
  };
  const removeCase = (k: string) => {
    const next = { ...cases };
    delete next[k];
    ctx.onConfigChange(fieldKey, next);
  };
  const applyRaw = () => {
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setRawError('Expected an object like {"value": "port_name"}');
        return;
      }
      ctx.onConfigChange(fieldKey, parsed);
      setRawError(null);
      setRawMode(false);
    } catch (e) {
      setRawError(String(e));
    }
  };
  const runSimulation = () => {
    if (testValue === '') { setTestResult(null); return; }
    const matchedPort = cases[testValue] ?? 'default';
    const edge = outgoingEdges.find((e) => e.source_port === matchedPort);
    const target = edge ? ctx.nodes.find((n) => n.id === edge.target) : null;
    setTestResult({ port: matchedPort, target: target?.step_name ?? null });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-medium text-foreground">
          {label}<span className="ml-1 text-[9px] text-red-500">*</span>
        </label>
        <Button
          variant="outline"
          size="sm"
          className="h-6 text-[10px] gap-1"
          onClick={() => { setRawText(JSON.stringify(cases, null, 2)); setRawMode((v) => !v); }}
        >
          <Code2 className="w-3 h-3" />{rawMode ? 'Visual' : 'JSON'}
        </Button>
      </div>
      {spec.description && <p className="text-[10px] text-muted-foreground">{spec.description}</p>}

      {rawMode ? (
        <div className="space-y-1.5">
          <Textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            spellCheck={false}
            className="text-[11px] font-mono"
            placeholder={spec.placeholder || '{"pdf": "port_pdf", "docx": "port_docx"}'}
          />
          {rawError && <p className="text-[10px] text-red-500">{rawError}</p>}
          <div className="flex items-center gap-1.5">
            <Button size="sm" className="h-6 text-[10px]" onClick={applyRaw}>Apply JSON</Button>
            <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => setRawMode(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <>
          {Object.entries(cases).length === 0 ? (
            <p className="text-[10px] text-muted-foreground italic">
              No case branches yet. Click "+ Add case" below to wire one to any node.
            </p>
          ) : (
            <div className="space-y-1">
              {Object.entries(cases).map(([val, port]) => {
                const edge = outgoingEdges.find((e) => e.source_port === port);
                const target = edge ? ctx.nodes.find((n) => n.id === edge.target) : null;
                return (
                  <div key={val} className="flex items-center justify-between p-2 rounded-md bg-muted/30 border border-border">
                    <div className="flex items-center gap-2 flex-wrap">
                      <code className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded">{val}</code>
                      <span className="text-[10px] text-muted-foreground">→</span>
                      <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">{port}</Badge>
                      {target && <Badge variant="secondary" className="text-[9px] h-4 px-1.5">{target.step_name}</Badge>}
                    </div>
                    <button type="button" onClick={() => removeCase(val)} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Input
              placeholder="value (e.g., pdf)"
              value={caseValue}
              onChange={(e) => setCaseValue(e.target.value)}
              className="h-7 text-[11px] flex-1"
            />
            <select
              className="h-7 text-[11px] rounded-md border border-border bg-background px-2"
              value={casePort}
              onChange={(e) => setCasePort(e.target.value)}
            >
              <option value="">— port —</option>
              {usedPorts.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value="default">default</option>
            </select>
            <Button size="sm" className="h-7 text-[10px] gap-1" onClick={addCase} disabled={!caseValue || !casePort}>
              <Plus className="w-3 h-3" /> Add case
            </Button>
          </div>
        </>
      )}

      {/* Routing summary: case ports → branches */}
      <div className="rounded-md border border-border p-2.5 space-y-1.5">
        <h4 className="text-[11px] font-semibold text-foreground">Case ports → branches</h4>
        {outgoingEdges.length === 0 ? (
          <p className="text-[10px] text-muted-foreground italic">No outgoing edges yet.</p>
        ) : (
          <div className="space-y-1">
            {outgoingEdges.map((e) => {
              const target = ctx.nodes.find((n) => n.id === e.target);
              return (
                <div key={e.id ?? `${e.source}-${e.target}`} className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">{e.source_port || '(unset)'}</Badge>
                  <span className="text-[10px] text-muted-foreground">→</span>
                  <Badge variant="secondary" className="text-[9px] h-4 px-1.5">{target?.step_name ?? e.target}</Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Simulate switch */}
      <details open={simOpen}>
        <summary
          className="flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer select-none hover:text-foreground"
          onClick={(e) => { e.preventDefault(); setSimOpen((v) => !v); }}
        >
          {simOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          Simulate switch
        </summary>
        <div className="mt-2 space-y-2">
          <p className="text-[10px] text-muted-foreground">
            Enter a hypothetical value for <code>{switchOn || 'switch_on'}</code> to see which port the switch would route to.
          </p>
          <div className="flex items-center gap-2">
            <Input placeholder="test value" value={testValue} onChange={(e) => setTestValue(e.target.value)} className="h-7 text-[11px] flex-1" />
            <Button size="sm" className="h-7 text-[10px] gap-1" onClick={runSimulation}>
              <Play className="w-3 h-3" /> Run test
            </Button>
          </div>
          {testResult && (
            <div className={`p-2 rounded-md text-[11px] ${testResult.port === 'default' ? 'bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400' : 'bg-green-50 dark:bg-green-950/20 text-green-700 dark:text-green-400'}`}>
              <strong>{testResult.port}</strong> branch
              {testResult.target && <span> → <strong>{testResult.target}</strong></span>}
              {!testResult.target && <span> (no branch connected on this port)</span>}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// merge_keys_picker — chips with suggestions from upstream capability schemas
// ═══════════════════════════════════════════════════════════════
export function MergeKeysPicker({
  fieldKey,
  spec,
  value,
  ctx,
}: {
  fieldKey: string;
  spec: ConfigFieldSpec;
  value: any;
  ctx: ConfigFieldContext;
}) {
  const label = spec.label || 'Merge Keys';
  const keys: string[] = Array.isArray(value)
    ? value
    : typeof value === 'string' && value.trim()
      ? value.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const [draft, setDraft] = useState('');

  // Suggestions: gather output field names from upstream (incoming) nodes' capability schemas
  const suggestions = useMemo(() => {
    const incoming = ctx.edges.filter((e) => e.target === ctx.node.id).map((e) => e.source);
    const out = new Set<string>([String(spec.default ?? 'folder_ids')]);
    for (const srcId of incoming) {
      const srcNode = ctx.nodes.find((n) => n.id === srcId);
      if (!srcNode) continue;
      const nt = ctx.nodeTypeRegistry.find((t) => t.type_key === srcNode.type_key);
      const fields = nt?.capability_schema?.output_fields;
      if (fields) Object.keys(fields).forEach((k) => out.add(k));
    }
    return Array.from(out).filter((s) => !keys.includes(s));
  }, [ctx.edges, ctx.nodes, ctx.node.id, ctx.nodeTypeRegistry, keys, spec.default]);

  const commit = (next: string[]) => ctx.onConfigChange(fieldKey, next);
  const addKey = (k: string) => {
    const v = k.trim();
    if (v && !keys.includes(v)) commit([...keys, v]);
  };
  const removeKey = (k: string) => commit(keys.filter((x) => x !== k));

  return (
    <div>
      <FieldLabel label={label} desc={spec.description} />
      <div className="flex flex-wrap gap-1 mb-1.5">
        {keys.length === 0 && <span className="text-[10px] text-muted-foreground italic">No keys — defaults to folder_ids.</span>}
        {keys.map((k) => (
          <Badge key={k} variant="secondary" className="text-[9px] h-5 px-1.5 gap-1">
            {k}
            <button type="button" onClick={() => removeKey(k)} className="hover:text-destructive">
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </Badge>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Input
          placeholder={spec.placeholder || 'add key'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addKey(draft); setDraft(''); } }}
          className="h-7 text-[11px] flex-1"
        />
        <Button size="sm" className="h-7 text-[10px] gap-1" onClick={() => { addKey(draft); setDraft(''); }} disabled={!draft.trim()}>
          <Plus className="w-3 h-3" /> Add
        </Button>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          <span className="text-[9px] text-muted-foreground">Suggestions:</span>
          {suggestions.slice(0, 12).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addKey(s)}
              className="text-[9px] px-1.5 py-0.5 rounded border border-dashed border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
