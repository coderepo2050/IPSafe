import { useMemo, useState } from 'react';
import { Plus, Trash2, Play, Code2, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import type { WorkflowNodeInstance, WorkflowEdge } from '../types';
import type { PipelineVariable } from '../workflowStore';

// Switch cases: value -> port name
export type SwitchCases = Record<string, string>;

interface SwitchConfigProps {
  node: WorkflowNodeInstance;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
  variables: PipelineVariable[];
  inlineConfig: Record<string, any>;
  onChange: (key: string, value: any) => void;
}

export function SwitchConfig({
  node,
  nodes,
  edges,
  variables,
  inlineConfig,
  onChange,
}: SwitchConfigProps) {
  // Read current values
  const cases: SwitchCases = inlineConfig.cases ?? {};
  const switchOn: string = inlineConfig.switch_on ?? '';
  const entityRouting: boolean = inlineConfig.entity_routing ?? false;

  // Outgoing edges from this switch node
  const outgoingEdges = useMemo(
    () => edges.filter((e) => e.source === node.id),
    [edges, node.id]
  );

  // Default branch is the one connected to 'default' port
  const defaultEdge = outgoingEdges.find((e) => e.source_port === 'default');
  const defaultTarget = defaultEdge
    ? nodes.find((n) => n.id === defaultEdge.target)
    : null;

  // Filter variables based on entity_routing
  const availableVars = useMemo(() => {
    if (entityRouting) {
      return variables.filter((v) => v.scope === 'entity');
    }
    return variables.filter((v) => v.scope !== 'entity');
  }, [variables, entityRouting]);

  // State for case rows editing
  const [caseValue, setCaseValue] = useState('');
  const [casePort, setCasePort] = useState('');

  // JSON editor state for raw cases editing
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState(() => JSON.stringify(cases, null, 2));
  const [rawError, setRawError] = useState<string | null>(null);

  // Simulate state
  const [simOpen, setSimOpen] = useState(false);
  const [testValue, setTestValue] = useState('');
  const [testResult, setTestResult] = useState<{ port: string | null; target: string | null } | null>(null);

  const addCase = () => {
    if (!caseValue || !casePort) return;
    const next = { ...cases, [caseValue]: casePort };
    onChange('cases', next);
    setCaseValue('');
    setCasePort('');
  };

  const removeCase = (value: string) => {
    const next = { ...cases };
    delete next[value];
    onChange('cases', next);
  };

  const applyRaw = () => {
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setRawError('Expected an object like {"value": "port_name"}');
        return;
      }
      onChange('cases', parsed);
      setRawError(null);
      setRawMode(false);
    } catch (e) {
      setRawError(String(e));
    }
  };

  const runSimulation = () => {
    if (!switchOn || testValue === '') {
      setTestResult(null);
      return;
    }
    // Find matching case
    const matchedPort = cases[testValue];
    if (matchedPort) {
      const edge = outgoingEdges.find((e) => e.source_port === matchedPort);
      const target = edge ? nodes.find((n) => n.id === edge.target) : null;
      setTestResult({ port: matchedPort, target: target?.step_name ?? null });
    } else {
      // Default
      const edge = outgoingEdges.find((e) => e.source_port === 'default');
      const target = edge ? nodes.find((n) => n.id === edge.target) : null;
      setTestResult({ port: 'default', target: target?.step_name ?? null });
    }
  };

  // Get unique port names from edges (excluding default)
  const usedPorts = useMemo(() => {
    const ports = new Set<string>();
    outgoingEdges.forEach((e) => {
      if (e.source_port && e.source_port !== 'default') {
        ports.add(e.source_port);
      }
    });
    return Array.from(ports);
  }, [outgoingEdges]);

  return (
    <div className="space-y-4">
      {/* Entity Routing Toggle */}
      <div className="flex items-start gap-3 p-2.5 rounded-md bg-muted/30 border border-border">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <Switch
              checked={entityRouting}
              onCheckedChange={(v) => onChange('entity_routing', v)}
              id="entity-routing"
            />
            <label htmlFor="entity-routing" className="text-[11px] font-medium cursor-pointer">
              entity routing
            </label>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">
            When ON, each document is routed independently using its per-document variable. switch_on
            options below are restricted to per-document variables. When OFF, switch_on options are
            restricted to run-level variables and the entire run takes one branch.
          </p>
        </div>
      </div>

      {/* Switch On Variable */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-foreground">switch on</label>
        <select
          className="w-full h-8 text-[11px] rounded-md border border-border bg-background px-2"
          value={switchOn}
          onChange={(e) => onChange('switch_on', e.target.value)}
        >
          <option value="">— select variable —</option>
          {availableVars.length === 0 && (
            <option value="" disabled>
              No {entityRouting ? 'per-document' : 'run-level'} variables yet
            </option>
          )}
          {availableVars.map((v) => (
            <option key={v.name} value={v.name}>
              {v.name} ({v.type})
            </option>
          ))}
        </select>
        <p className="text-[10px] text-muted-foreground">
          Variable whose value is matched against cases. The dropdown is filtered by the entity_routing
          toggle above — per-document variables when ON, run-level variables when OFF.
        </p>
        {availableVars.length === 0 && variables.length > 0 && (
          <p className="text-[10px] text-amber-600">
            No {entityRouting ? 'per-document' : 'run-level'} variables yet — add one in the Variables tab.
          </p>
        )}
      </div>

      {/* Cases Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-foreground">cases</label>
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-[10px] gap-1"
            onClick={() => {
              setRawText(JSON.stringify(cases, null, 2));
              setRawMode((v) => !v);
            }}
          >
            <Code2 className="w-3 h-3" />
            {rawMode ? 'Visual' : 'JSON'}
          </Button>
        </div>

        <p className="text-[10px] text-muted-foreground">
          Each row maps a list of switch_on values to one of this Switch's outgoing branches. Use '+ Add
          case' to wire a new branch from inside the inspector; the dropdown picks any node in the graph.
        </p>

        {rawMode ? (
          <div className="space-y-1.5">
            <Textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              className="text-[11px] font-mono"
              placeholder='{"pdf": "port_pdf", "docx": "port_docx"}'
            />
            {rawError && <p className="text-[10px] text-red-500">{rawError}</p>}
            <div className="flex items-center gap-1.5">
              <Button size="sm" className="h-6 text-[10px]" onClick={applyRaw}>
                Apply JSON
              </Button>
              <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => setRawMode(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Existing cases */}
            {Object.entries(cases).length === 0 ? (
              <p className="text-[10px] text-muted-foreground italic">
                No case branches yet. Click "+ Add case" below to wire one to any node.
              </p>
            ) : (
              <div className="space-y-1">
                {Object.entries(cases).map(([value, port]) => {
                  const edge = outgoingEdges.find((e) => e.source_port === port);
                  const target = edge ? nodes.find((n) => n.id === edge.target) : null;
                  return (
                    <div
                      key={value}
                      className="flex items-center justify-between p-2 rounded-md bg-muted/30 border border-border"
                    >
                      <div className="flex items-center gap-2">
                        <code className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded">{value}</code>
                        <span className="text-[10px] text-muted-foreground">→</span>
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">
                          {port}
                        </Badge>
                        {target && (
                          <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                            {target.step_name}
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCase(value)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add case row */}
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
                {usedPorts.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="default">default</option>
              </select>
              <Button size="sm" className="h-7 text-[10px] gap-1" onClick={addCase} disabled={!caseValue || !casePort}>
                <Plus className="w-3 h-3" /> Add case
              </Button>
            </div>
          </>
        )}
      </div>

      {/* Default Branch */}
      <div className="rounded-md border border-border p-2.5 space-y-1.5">
        <label className="text-[11px] font-medium text-foreground">Default branch (when no case matches)</label>
        <select
          className="w-full h-8 text-[11px] rounded-md border border-border bg-background px-2"
          value={defaultEdge?.target ?? ''}
          onChange={(e) => {
            const targetId = e.target.value;
            // Remove existing default edge if any
            const existingDefault = edges.find((ed) => ed.source === node.id && ed.source_port === 'default');
            if (existingDefault) {
              // This would need a callback to update edges - for now just informative
              console.log('Would update default edge to', targetId);
            }
          }}
        >
          <option value="">— none (unmatched packages skip) —</option>
          {nodes
            .filter((n) => n.id !== node.id)
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.step_name}
              </option>
            ))}
        </select>
        {defaultTarget ? (
          <p className="text-[10px] text-muted-foreground">
            Currently routes to: <strong>{defaultTarget.step_name}</strong>
          </p>
        ) : (
          <p className="text-[10px] text-amber-600">
            No default branch connected. Unmatched values will cause errors.
          </p>
        )}
      </div>

      {/* Case ports → branches summary */}
      <div className="rounded-md border border-border p-2.5 space-y-1.5">
        <h4 className="text-[11px] font-semibold text-foreground">Case ports → branches</h4>
        {outgoingEdges.length === 0 ? (
          <p className="text-[10px] text-muted-foreground italic">No outgoing edges yet.</p>
        ) : (
          <div className="space-y-1">
            {outgoingEdges.map((e) => {
              const target = nodes.find((n) => n.id === e.target);
              return (
                <div key={e.id ?? `${e.source}-${e.target}`} className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">
                    {e.source_port || '(unset)'}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">→</span>
                  <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                    {target?.step_name ?? e.target}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Simulate Switch */}
      <details className="group" open={simOpen}>
        <summary
          className="flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer select-none hover:text-foreground"
          onClick={() => setSimOpen((v) => !v)}
        >
          {simOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          Simulate switch
        </summary>
        <div className="mt-2 space-y-2">
          <p className="text-[10px] text-muted-foreground">
            Enter a hypothetical value for <code>{switchOn || 'switch_on'}</code> to see which port the switch
            would route to.
          </p>
          <div className="flex items-center gap-2">
            <Input
              placeholder="test value"
              value={testValue}
              onChange={(e) => setTestValue(e.target.value)}
              className="h-7 text-[11px] flex-1"
            />
            <Button size="sm" className="h-7 text-[10px] gap-1" onClick={runSimulation} disabled={!switchOn}>
              <Play className="w-3 h-3" /> Run test
            </Button>
          </div>
          {testResult && (
            <div
              className={`p-2 rounded-md text-[11px] ${
                testResult.port === 'default'
                  ? 'bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400'
                  : 'bg-green-50 dark:bg-green-950/20 text-green-700 dark:text-green-400'
              }`}
            >
              <strong>{testResult.port}</strong> branch
              {testResult.target && (
                <span>
                  {' '}
                  → <strong>{testResult.target}</strong>
                </span>
              )}
              {testResult.port === 'default' && !testResult.target && (
                <span> (no default connected - would error)</span>
              )}
            </div>
          )}
        </div>
      </details>

      {/* Hint */}
      <p className="text-[10px] text-muted-foreground leading-relaxed border-t border-border pt-2">
        <strong>switch_on:</strong> pipeline variable whose value is matched. <strong>cases:</strong> JSON map
        of value → source_port, e.g.{' '}
        <code className="text-[9px] bg-muted px-1 rounded">{'{"pdf":"port_pdf","docx":"port_docx"}'}</code>.
        Assign each outgoing edge's <strong>Case port</strong> in the Edges list. Unmatched values route to the
        default port.
      </p>
    </div>
  );
}
