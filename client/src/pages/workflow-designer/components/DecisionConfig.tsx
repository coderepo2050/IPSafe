import { useMemo, useState } from 'react';
import { Plus, Trash2, Code2, X, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import type {
  NodeCondition,
  ConditionClause,
  ConditionOperator,
  WorkflowNodeInstance,
  WorkflowEdge,
} from '../types';
import type { PipelineVariable } from '../workflowStore';

// ─── Operators (matches prototype) ────────────────────────────
const OPERATORS: ConditionOperator[] = [
  '==', '!=', '>', '<', '>=', '<=',
  'contains', 'not_contains', 'starts_with', 'ends_with',
  'is_empty', 'is_not_empty', 'in', 'not_in',
];
const UNARY_OPERATORS = new Set<ConditionOperator>(['is_empty', 'is_not_empty']);
const EMPTY_GROUP: NodeCondition = { logic: 'and', conditions: [] };

type ValueKind = 'string' | 'number' | 'boolean' | 'variable';

function valueKindOf(c: ConditionClause): ValueKind {
  if (c.value_variable != null && c.value_variable !== '') return 'variable';
  if (typeof c.value === 'number') return 'number';
  if (typeof c.value === 'boolean') return 'boolean';
  return 'string';
}

function coerceToKind(raw: unknown, kind: ValueKind): string | number | boolean {
  if (kind === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  if (kind === 'boolean') return raw === true || raw === 'true';
  return raw == null ? '' : String(raw);
}

// ═══════════════════════════════════════════════════════════════
// Evaluation logic (matches prototype DecisionSimulate)
// ═══════════════════════════════════════════════════════════════
function applyOp(op: ConditionOperator, actual: unknown, expected: unknown): boolean {
  try {
    switch (op) {
      case '==': return actual === expected;
      case '!=': return actual !== expected;
      case '>': return (actual as number) > (expected as number);
      case '<': return (actual as number) < (expected as number);
      case '>=': return (actual as number) >= (expected as number);
      case '<=': return (actual as number) <= (expected as number);
      case 'contains': return actual != null && String(actual).includes(String(expected));
      case 'not_contains': return actual == null || !String(actual).includes(String(expected));
      case 'starts_with': return actual != null && String(actual).startsWith(String(expected));
      case 'ends_with': return actual != null && String(actual).endsWith(String(expected));
      case 'is_empty': return actual == null || actual === '' || (Array.isArray(actual) && actual.length === 0);
      case 'is_not_empty': return !(actual == null || actual === '' || (Array.isArray(actual) && actual.length === 0));
      case 'in': return Array.isArray(expected) ? expected.includes(actual) : String(expected ?? '').includes(String(actual ?? ''));
      case 'not_in': return Array.isArray(expected) ? !expected.includes(actual) : !String(expected ?? '').includes(String(actual ?? ''));
      default: return false;
    }
  } catch {
    return false;
  }
}

function evaluateClause(c: ConditionClause, bag: Record<string, unknown>): boolean {
  const actual = bag[c.variable];
  let expected: unknown = c.value_variable ? bag[c.value_variable] : c.value;
  if (actual != null && expected != null) {
    if (typeof actual === 'number' && typeof expected === 'string') {
      const n = Number(expected);
      if (Number.isFinite(n)) expected = n;
    } else if (typeof expected === 'number' && typeof actual === 'string') {
      const n = Number(actual);
      if (Number.isFinite(n)) return applyOp(c.operator, n, expected);
    }
  }
  return applyOp(c.operator, actual, expected);
}

function evaluateGroup(g: NodeCondition, bag: Record<string, unknown>): boolean {
  const subGroups = g.groups ?? [];
  if (!g.conditions.length && !subGroups.length) return true;
  const results = g.conditions.map((c) => evaluateClause(c, bag));
  for (const sub of subGroups) results.push(evaluateGroup(sub, bag));
  return g.logic === 'or' ? results.some(Boolean) : results.every(Boolean);
}

interface TraceRow { label: string; passed: boolean; depth: number; }
function traceGroup(g: NodeCondition, bag: Record<string, unknown>, depth = 0): TraceRow[] {
  const rows: TraceRow[] = [];
  for (const c of g.conditions) {
    const rhs = c.value_variable ? `$${c.value_variable}` : JSON.stringify(c.value ?? '');
    const label = UNARY_OPERATORS.has(c.operator) ? `${c.variable} ${c.operator}` : `${c.variable} ${c.operator} ${rhs}`;
    rows.push({ label, passed: evaluateClause(c, bag), depth });
  }
  for (const sub of g.groups ?? []) {
    rows.push({ label: `(${(sub.logic ?? 'and').toUpperCase()} group)`, passed: evaluateGroup(sub, bag), depth });
    rows.push(...traceGroup(sub, bag, depth + 1));
  }
  return rows;
}

// ═══════════════════════════════════════════════════════════════
// Rule Builder
// ═══════════════════════════════════════════════════════════════
function cloneGroup(g: NodeCondition): NodeCondition {
  return {
    logic: g.logic,
    conditions: [...(g.conditions ?? [])],
    groups: g.groups ? g.groups.map(cloneGroup) : undefined,
  };
}

function VariableSelect({
  value,
  variables,
  onPick,
}: {
  value: string;
  variables: PipelineVariable[];
  onPick: (v: string) => void;
}) {
  const knownVar = variables.some((v) => v.name === value);
  return (
    <select
      className="h-7 text-[11px] rounded-md border border-border bg-background px-1.5 min-w-0 flex-1"
      value={value}
      onChange={(e) => onPick(e.target.value)}
      aria-label="variable"
    >
      <option value="" disabled>— select variable —</option>
      {variables.map((v) => (
        <option key={v.name} value={v.name}>
          {v.name} ({v.type}{(v.scope ?? 'run') === 'entity' ? ' · per-doc' : ''})
        </option>
      ))}
      {value && !knownVar && <option value={value}>{value} (unlisted)</option>}
    </select>
  );
}

function GroupEditor({
  group,
  path,
  variables,
  depth,
  onSetLogic,
  onAddClause,
  onUpdateClause,
  onRemoveClause,
  onAddSubGroup,
  onRemoveGroup,
}: {
  group: NodeCondition;
  path: number[];
  variables: PipelineVariable[];
  depth: number;
  onSetLogic: (path: number[], logic: 'and' | 'or') => void;
  onAddClause: (path: number[]) => void;
  onUpdateClause: (path: number[], i: number, patch: Partial<ConditionClause>) => void;
  onRemoveClause: (path: number[], i: number) => void;
  onAddSubGroup: (path: number[]) => void;
  onRemoveGroup: (path: number[]) => void;
}) {
  return (
    <div className={`rounded-md border border-border p-2 space-y-2 ${depth > 0 ? 'bg-muted/30' : 'bg-background'}`}>
      {/* Logic toggle */}
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-md border border-border overflow-hidden">
          {(['and', 'or'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => onSetLogic(path, l)}
              className={`px-2 py-0.5 text-[10px] font-semibold uppercase transition-colors ${
                group.logic === l ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">
          {group.logic === 'and' ? 'All must be true' : 'Any can be true'}
        </span>
        {depth > 0 && (
          <button
            type="button"
            onClick={() => onRemoveGroup(path)}
            className="ml-auto text-muted-foreground hover:text-destructive"
            title="Remove group"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Clauses */}
      {group.conditions.map((clause, i) => {
        const kind = valueKindOf(clause);
        const isUnary = UNARY_OPERATORS.has(clause.operator);
        return (
          <div key={i} className="flex items-center gap-1.5 flex-wrap">
            <VariableSelect
              value={clause.variable}
              variables={variables}
              onPick={(v) => onUpdateClause(path, i, { variable: v })}
            />
            <select
              className="h-7 text-[11px] rounded-md border border-border bg-background px-1.5"
              value={clause.operator}
              onChange={(e) => onUpdateClause(path, i, { operator: e.target.value as ConditionOperator })}
              aria-label="operator"
            >
              {OPERATORS.map((op) => <option key={op} value={op}>{op}</option>)}
            </select>
            {!isUnary && (
              <>
                <select
                  className="h-7 text-[11px] rounded-md border border-border bg-background px-1.5"
                  value={kind}
                  onChange={(e) => {
                    const newKind = e.target.value as ValueKind;
                    if (newKind === 'variable') {
                      onUpdateClause(path, i, { value: undefined, value_variable: variables[0]?.name ?? '' });
                    } else {
                      onUpdateClause(path, i, { value_variable: undefined, value: coerceToKind(clause.value, newKind) });
                    }
                  }}
                  aria-label="value kind"
                >
                  <option value="string">str</option>
                  <option value="number">num</option>
                  <option value="boolean">bool</option>
                  <option value="variable">var</option>
                </select>
                {kind === 'variable' ? (
                  <VariableSelect
                    value={clause.value_variable ?? ''}
                    variables={variables}
                    onPick={(v) => onUpdateClause(path, i, { value_variable: v })}
                  />
                ) : kind === 'boolean' ? (
                  <select
                    className="h-7 text-[11px] rounded-md border border-border bg-background px-1.5 flex-1"
                    value={clause.value === true ? 'true' : 'false'}
                    onChange={(e) => onUpdateClause(path, i, { value: e.target.value === 'true' })}
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <Input
                    type={kind === 'number' ? 'number' : 'text'}
                    value={clause.value != null ? String(clause.value) : ''}
                    onChange={(e) => onUpdateClause(path, i, { value: coerceToKind(e.target.value, kind) })}
                    className="h-7 text-[11px] flex-1 min-w-[60px]"
                    placeholder="value"
                  />
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => onRemoveClause(path, i)}
              className="text-muted-foreground hover:text-destructive shrink-0"
              title="Remove condition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}

      {/* Nested groups */}
      {(group.groups ?? []).map((sub, gi) => (
        <GroupEditor
          key={gi}
          group={sub}
          path={[...path, gi]}
          variables={variables}
          depth={depth + 1}
          onSetLogic={onSetLogic}
          onAddClause={onAddClause}
          onUpdateClause={onUpdateClause}
          onRemoveClause={onRemoveClause}
          onAddSubGroup={onAddSubGroup}
          onRemoveGroup={onRemoveGroup}
        />
      ))}

      {/* Add buttons */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAddClause(path)}
          className="flex items-center gap-1 text-[10px] text-primary hover:text-primary/80"
        >
          <Plus className="w-3 h-3" /> Add condition
        </button>
        <button
          type="button"
          onClick={() => onAddSubGroup(path)}
          className="flex items-center gap-1 text-[10px] text-primary hover:text-primary/80"
        >
          <Plus className="w-3 h-3" /> Add group
        </button>
      </div>
    </div>
  );
}

export function DecisionRuleBuilder({
  condition,
  variables,
  onChange,
}: {
  condition: NodeCondition | undefined;
  variables: PipelineVariable[];
  onChange: (next: NodeCondition | undefined) => void;
}) {
  const current = useMemo<NodeCondition>(() => condition ?? { ...EMPTY_GROUP }, [condition]);
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState(() => JSON.stringify(condition ?? EMPTY_GROUP, null, 2));
  const [rawError, setRawError] = useState<string | null>(null);

  const isEmpty = (current.conditions?.length ?? 0) === 0 && (current.groups?.length ?? 0) === 0;

  const commit = (next: NodeCondition | undefined) => {
    onChange(next);
    setRawText(JSON.stringify(next ?? EMPTY_GROUP, null, 2));
    setRawError(null);
  };

  const mutateAt = (path: number[], mutate: (g: NodeCondition) => void): NodeCondition => {
    const root = cloneGroup(current);
    let target = root;
    for (const idx of path) {
      target.groups = target.groups ?? [];
      target.groups[idx] = cloneGroup(target.groups[idx]);
      target = target.groups[idx];
    }
    mutate(target);
    return root;
  };

  const setLogic = (path: number[], logic: 'and' | 'or') => commit(mutateAt(path, (g) => { g.logic = logic; }));
  const addClause = (path: number[]) => commit(mutateAt(path, (g) => {
    g.conditions = [...g.conditions, { variable: variables[0]?.name ?? '', operator: '==', value: '' }];
  }));
  const updateClause = (path: number[], i: number, patch: Partial<ConditionClause>) => commit(mutateAt(path, (g) => {
    const next = [...g.conditions];
    next[i] = { ...next[i], ...patch };
    g.conditions = next;
  }));
  const removeClause = (path: number[], i: number) => commit(mutateAt(path, (g) => {
    g.conditions = g.conditions.filter((_, idx) => idx !== i);
  }));
  const addSubGroup = (path: number[]) => commit(mutateAt(path, (g) => {
    g.groups = [...(g.groups ?? []), { logic: 'and', conditions: [] }];
  }));
  const removeGroup = (path: number[]) => {
    if (path.length === 0) { commit(undefined); return; }
    const parentPath = path.slice(0, -1);
    const childIdx = path[path.length - 1];
    commit(mutateAt(parentPath, (g) => {
      const groups = (g.groups ?? []).filter((_, idx) => idx !== childIdx);
      g.groups = groups.length ? groups : undefined;
    }));
  };

  const applyRaw = () => {
    try {
      const parsed = JSON.parse(rawText);
      const hasC = Array.isArray(parsed?.conditions);
      const hasG = Array.isArray(parsed?.groups);
      if (!parsed || !('logic' in parsed) || (!hasC && !hasG)) {
        setRawError('Expected { logic, conditions: [...] } or { logic, groups: [...] }');
        return;
      }
      if (!hasC) parsed.conditions = [];
      commit(parsed);
      setRawMode(false);
    } catch (e) {
      setRawError(String(e));
    }
  };

  return (
    <div className="space-y-2">
      {/* Toolbar: JSON / Clear */}
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-[11px] gap-1"
          onClick={() => { setRawText(JSON.stringify(current, null, 2)); setRawMode((v) => !v); }}
        >
          <Code2 className="w-3 h-3" /> JSON
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-[11px] text-muted-foreground"
          onClick={() => commit(undefined)}
          disabled={isEmpty}
        >
          Clear
        </Button>
      </div>

      {rawMode ? (
        <div className="space-y-1.5">
          <Textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            spellCheck={false}
            className="text-[11px] font-mono"
          />
          {rawError && <p className="text-[10px] text-red-500">{rawError}</p>}
          <div className="flex items-center gap-1.5">
            <Button size="sm" className="h-7 text-[11px]" onClick={applyRaw}>Apply JSON</Button>
            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setRawMode(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <>
          {isEmpty && (
            <p className="text-[11px] text-muted-foreground">
              No condition set. The node routes to the <em>false</em> branch until at least one condition is added.
            </p>
          )}
          {variables.length === 0 && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              No graph variables yet. Add variables from the graph Variables tab first.
            </p>
          )}
          <GroupEditor
            group={current}
            path={[]}
            variables={variables}
            depth={0}
            onSetLogic={setLogic}
            onAddClause={addClause}
            onUpdateClause={updateClause}
            onRemoveClause={removeClause}
            onAddSubGroup={addSubGroup}
            onRemoveGroup={removeGroup}
          />
        </>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Branch Mapping (True / False edge targets)
// ═══════════════════════════════════════════════════════════════
export function BranchMapping({
  node,
  nodes,
  edges,
}: {
  node: WorkflowNodeInstance;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
}) {
  const trueTargets = edges.filter((e) => e.source === node.id && (e.source_port ?? 'true') === 'true');
  const falseTargets = edges.filter((e) => e.source === node.id && e.source_port === 'false');

  const renderTargets = (list: WorkflowEdge[]) => {
    if (list.length === 0) return <span className="text-[10px] text-muted-foreground italic">terminal</span>;
    return list.map((e) => {
      const target = nodes.find((n) => n.id === e.target);
      return (
        <Badge key={e.id ?? `${e.source}-${e.target}`} variant="secondary" className="text-[9px] h-4 px-1.5">
          {target?.step_name ?? e.target}
        </Badge>
      );
    });
  };

  return (
    <div className="rounded-md border border-border p-2.5 space-y-2">
      <h4 className="text-[11px] font-semibold text-foreground">Branch mapping</h4>
      <div className="flex items-center gap-2">
        <Badge className="text-[9px] h-4 px-1.5 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400 border-none">TRUE:</Badge>
        <div className="flex flex-wrap gap-1">{renderTargets(trueTargets)}</div>
      </div>
      <div className="flex items-center gap-2">
        <Badge className="text-[9px] h-4 px-1.5 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border-none">FALSE:</Badge>
        <div className="flex flex-wrap gap-1">{renderTargets(falseTargets)}</div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Decision Simulate (local condition eval)
// ═══════════════════════════════════════════════════════════════
export function DecisionSimulate({
  node,
  nodes,
  edges,
  variables,
}: {
  node: WorkflowNodeInstance;
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];
  variables: PipelineVariable[];
}) {
  const outgoing = edges.filter((e) => e.source === node.id);
  const trueEdge = outgoing.find((e) => (e.source_port ?? 'true') === 'true') ?? null;
  const falseEdge = outgoing.find((e) => e.source_port === 'false') ?? null;

  const [bag, setBag] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const v of variables) {
      if (v.default_value !== undefined) out[v.name] = v.default_value == null ? '' : String(v.default_value);
    }
    return out;
  });
  const [tested, setTested] = useState<boolean | null>(null);

  const parsedBag = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const [k, raw] of Object.entries(bag)) {
      if (raw === '') continue;
      if (raw === 'true') out[k] = true;
      else if (raw === 'false') out[k] = false;
      else if (/^-?\d+(\.\d+)?$/.test(raw)) out[k] = Number(raw);
      else out[k] = raw;
    }
    return out;
  }, [bag]);

  const hasCondition = node.condition && ((node.condition.conditions?.length ?? 0) > 0 || (node.condition.groups?.length ?? 0) > 0);
  const traceRows = useMemo(() => {
    if (!node.condition) return [];
    return traceGroup(node.condition, parsedBag);
  }, [node.condition, parsedBag]);

  const runTest = () => {
    if (!node.condition) { setTested(null); return; }
    setTested(evaluateGroup(node.condition, parsedBag));
  };

  if (variables.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-[11px] text-muted-foreground">
          Enter hypothetical variable values. Nothing runs against real data — this is a local eval of condition groups.
        </p>
        <p className="text-[11px] text-muted-foreground italic">No variables defined.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-muted-foreground">
        Enter hypothetical variable values. Nothing runs against real data — this is a local eval of condition groups.
      </p>
      <div className="space-y-1.5">
        {variables.map((v) => (
          <div key={v.name} className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-foreground w-1/3 truncate" title={v.name}>{v.name}</span>
            <Input
              value={bag[v.name] ?? ''}
              onChange={(e) => setBag((prev) => ({ ...prev, [v.name]: e.target.value }))}
              className="h-7 text-[11px] flex-1"
              placeholder={`${v.type} value`}
            />
          </div>
        ))}
      </div>
      <Button size="sm" className="h-7 text-[11px] gap-1" onClick={runTest} disabled={!hasCondition}>
        <Play className="w-3 h-3" /> Run test
      </Button>

      <div className="pt-1">
        <h5 className="text-[11px] font-semibold text-foreground mb-1">Which branch fires?</h5>
        {!hasCondition ? (
          <p className="text-[11px] text-muted-foreground">Define a node-level condition to simulate this if/else branch.</p>
        ) : tested === null ? (
          <p className="text-[11px] text-muted-foreground">Enter values and run the test.</p>
        ) : (
          <div className="space-y-2">
            <div className={`p-2 rounded-md text-[11px] font-medium ${tested ? 'bg-green-50 dark:bg-green-950/20 text-green-700 dark:text-green-400' : 'bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400'}`}>
              {tested ? 'TRUE' : 'FALSE'} branch →{' '}
              {tested
                ? (nodes.find((n) => n.id === trueEdge?.target)?.step_name ?? 'terminal')
                : (nodes.find((n) => n.id === falseEdge?.target)?.step_name ?? 'terminal')}
            </div>
            {traceRows.length > 0 && (
              <div className="space-y-0.5">
                {traceRows.map((row, i) => (
                  <div key={i} className="flex items-center gap-1.5 text-[10px]" style={{ paddingLeft: `${row.depth * 12}px` }}>
                    <span className={row.passed ? 'text-green-600' : 'text-red-500'}>{row.passed ? '✓' : '✗'}</span>
                    <code className="font-mono text-muted-foreground">{row.label}</code>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
