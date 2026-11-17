import { useState, useCallback } from 'react';
import {
  Variable, GitBranch, AlertCircle, Info,
  Plus, Trash2, ChevronDown, CheckCircle2, AlertTriangle,
  MapPin, Hash, Eye, EyeOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { useWorkflowStore } from '../workflowStore';
import type { PipelineVariable } from '../workflowStore';

const VARIABLE_TYPES = ['string', 'integer', 'float', 'boolean', 'date', 'datetime', 'list', 'json'] as const;

function VariableRow({
  variable,
  onUpdate,
  onDelete,
}: {
  variable: PipelineVariable;
  onUpdate: (v: PipelineVariable) => void;
  onDelete: () => void;
}) {
  const [showSecret, setShowSecret] = useState(false);

  return (
    <div className="p-2.5 border border-border rounded-lg bg-card space-y-2">
      <div className="flex items-center gap-2">
        <Input
          value={variable.name}
          onChange={(e) => onUpdate({ ...variable, name: e.target.value })}
          placeholder="Variable name"
          className="h-7 text-xs flex-1"
        />
        <Select
          value={variable.type}
          onValueChange={(v: any) => onUpdate({ ...variable, type: v })}
        >
          <SelectTrigger className="h-7 text-xs w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VARIABLE_TYPES.map((t) => (
              <SelectItem key={t} value={t} className="text-xs">{t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="icon" onClick={onDelete} className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0">
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Input
            value={variable.default_value ?? ''}
            onChange={(e) => onUpdate({ ...variable, default_value: e.target.value })}
            placeholder="Default value"
            type={variable.is_secret && !showSecret ? 'password' : 'text'}
            className="h-7 text-xs pr-8"
          />
          {variable.is_secret && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowSecret((v) => !v)}
            >
              {showSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer">
            <Switch
              checked={!!variable.required}
              onCheckedChange={(v) => onUpdate({ ...variable, required: v })}
              className="scale-75"
            />
            Required
          </label>
          <label className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer">
            <Switch
              checked={!!variable.is_secret}
              onCheckedChange={(v) => onUpdate({ ...variable, is_secret: v })}
              className="scale-75"
            />
            Secret
          </label>
        </div>
        {/* Per-document scope checkbox - disabled for system variables */}
        <label className={`flex items-center gap-1 text-xs cursor-pointer ${variable.is_system ? 'text-muted-foreground/50' : 'text-muted-foreground'}`}>
          <Switch
            checked={variable.scope === 'entity'}
            onCheckedChange={(v) => onUpdate({ ...variable, scope: v ? 'entity' : 'run' })}
            className="scale-75"
            disabled={variable.is_system}
          />
          Per-document
        </label>
      </div>
      {variable.description !== undefined && (
        <Input
          value={variable.description}
          onChange={(e) => onUpdate({ ...variable, description: e.target.value })}
          placeholder="Description (optional)"
          className="h-6 text-xs"
        />
      )}
    </div>
  );
}

export default function GraphPropertiesPanel() {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const maxActiveRuns = useWorkflowStore((s) => s.maxActiveRuns);
  const quarantineFailedEntities = useWorkflowStore((s) => s.quarantineFailedEntities);
  const pipelineVariables = useWorkflowStore((s) => s.pipelineVariables);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const workflowId = useWorkflowStore((s) => s.workflowId);
  const workflowDescription = useWorkflowStore((s) => s.workflowDescription);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);
  const setWorkflowSettings = useWorkflowStore((s) => s.setWorkflowSettings);
  const setPipelineVariables = useWorkflowStore((s) => s.setPipelineVariables);
  const setSelectedNode = useWorkflowStore((s) => s.setSelectedNode);
  const setWorkflowMeta = useWorkflowStore((s) => s.setWorkflowMeta);
  const updateEdge = useWorkflowStore((s) => s.updateEdge);
  const removeEdge = useWorkflowStore((s) => s.removeEdge);

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;

  const addVariable = useCallback(() => {
    const newVar: PipelineVariable = {
      name: `var_${pipelineVariables.length + 1}`,
      type: 'string',
      default_value: '',
      required: false,
      is_secret: false,
    };
    setPipelineVariables([...pipelineVariables, newVar]);
  }, [pipelineVariables, setPipelineVariables]);

  const updateVariable = useCallback((idx: number, updated: PipelineVariable) => {
    const updated_list = pipelineVariables.map((v, i) => (i === idx ? updated : v));
    setPipelineVariables(updated_list);
  }, [pipelineVariables, setPipelineVariables]);

  const deleteVariable = useCallback((idx: number) => {
    setPipelineVariables(pipelineVariables.filter((_, i) => i !== idx));
  }, [pipelineVariables, setPipelineVariables]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Tabs */}
      <Tabs defaultValue="settings" className="flex flex-col h-full overflow-hidden">
        <TabsList className="mx-3 mt-2 mb-1 grid grid-cols-4 h-8 text-xs shrink-0">
          <TabsTrigger id="graph-panel-tab-settings" value="settings" className="text-xs">Settings</TabsTrigger>
          <TabsTrigger id="graph-panel-tab-variables" value="variables" className="text-xs gap-1">
            Vars
            {pipelineVariables.length > 0 && (
              <Badge variant="secondary" className="text-[10px] h-3.5 px-1 ml-0.5">{pipelineVariables.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger id="graph-panel-tab-edges" value="edges" className="text-xs">Edges</TabsTrigger>
          <TabsTrigger id="graph-panel-tab-validation" value="validation" className="text-xs gap-1">
            Issues
            {(errorCount + warningCount) > 0 && (
              <Badge variant="destructive" className="text-[10px] h-3.5 px-1 ml-0.5">{errorCount + warningCount}</Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ── Scroll container: all TabsContent are absolute-positioned inside this ── */}
        <div className="relative flex-1 min-h-0 overflow-hidden">

          {/* ── Settings Tab ─────────────────────────────────────────── */}
          <TabsContent value="settings" className="absolute inset-0 overflow-y-auto m-0 border-0">
          <div className="px-3 py-3 space-y-4">
            <div>
              <p className="text-xs font-semibold text-foreground mb-1">Graph / Template Settings</p>
              <p className="text-xs text-muted-foreground mb-3">
                Select a node to edit node-level configuration.
              </p>

              {/* Graph Overview table */}
              <div className="border border-border rounded-md overflow-hidden text-xs mb-3">
                {[
                  { label: 'Nodes', value: nodes.length },
                  { label: 'Edges', value: edges.length },
                  { label: 'Variables', value: pipelineVariables.length },
                  { label: 'Max active runs', value: maxActiveRuns },
                ].map(({ label, value }) => (
                  <div key={label} className="flex items-center justify-between px-2.5 py-1.5 odd:bg-muted/20">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium">{value}</span>
                  </div>
                ))}
              </div>

              {/* Max Active Runs input */}
              <div className="space-y-1 mb-3">
                <Label className="text-xs text-foreground">Max Active Runs</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={maxActiveRuns}
                  onChange={(e) => setWorkflowSettings({ maxActiveRuns: parseInt(e.target.value) || 1 })}
                  className="h-7 text-xs"
                />
              </div>

              {/* Quarantine failed documents */}
              <div className="flex items-start gap-2 mb-3">
                <Checkbox
                  id="quarantine-check"
                  checked={quarantineFailedEntities}
                  onCheckedChange={(v) => setWorkflowSettings({ quarantineFailedEntities: Boolean(v) })}
                  className="mt-0.5"
                />
                <div>
                  <label htmlFor="quarantine-check" className="text-xs cursor-pointer select-none">
                    Quarantine failed documents
                  </label>
                  {quarantineFailedEntities && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Failed entities are isolated — pipeline continues with ≥1 surviving document
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Template Info */}
            <div className="border-t border-border pt-3 space-y-3">
              <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Template Info</Label>

              {/* Workflow Name (editable when no ID yet) */}
              <div className="space-y-1">
                <Label className="text-xs text-foreground">Name</Label>
                <Input
                  type="text"
                  value={workflowName}
                  onChange={(e) => setWorkflowMeta(e.target.value, workflowDescription)}
                  placeholder="Workflow name..."
                  className="h-7 text-xs"
                />
              </div>

              {/* Workflow Description */}
              <div className="space-y-1">
                <Label className="text-xs text-foreground">Description</Label>
                <Input
                  type="text"
                  value={workflowDescription}
                  onChange={(e) => setWorkflowMeta(workflowName, e.target.value)}
                  placeholder="Optional description..."
                  className="h-7 text-xs"
                />
              </div>

              {/* Template ID (read-only, only shown if saved) */}
              {workflowId && (
                <div className="flex justify-between text-xs pt-1">
                  <span className="text-muted-foreground">Template ID</span>
                  <span className="font-medium font-mono">{workflowId}</span>
                </div>
              )}
            </div>

            {/* Node list */}
            {nodes.length > 0 && (
              <div className="border-t border-border pt-3">
                <p className="text-xs font-medium mb-2">Node List</p>
                <div className="space-y-1">
                  {nodes.map((n) => {
                    const nt = nodeTypeRegistry.find((t) => t.type_key === n.type_key);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs hover:bg-muted/50 border border-transparent hover:border-border transition-colors text-left"
                        onClick={() => setSelectedNode(n.id)}
                        title={`Click to select ${n.step_name}`}
                      >
                        <span className="text-sm shrink-0">{nt?.icon ?? '●'}</span>
                        <span className="flex-1 truncate font-medium">{n.step_name}</span>
                        <span className="text-xs text-muted-foreground shrink-0">{n.type_key}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-border pt-3">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="w-3 h-3" />
                Click a node on the canvas to configure it
              </div>
            </div>
          </div>
          </TabsContent>

          {/* ── Variables Tab ─────────────────────────────────────────── */}
          <TabsContent value="variables" className="absolute inset-0 overflow-y-auto m-0 border-0">
          <div className="px-3 py-3 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium">Pipeline Variables</p>
                <p className="text-xs text-muted-foreground">Reusable values across all nodes</p>
              </div>
              <Button size="sm" variant="outline" onClick={addVariable} className="h-7 gap-1 text-xs">
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>

            {pipelineVariables.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground">
                <Variable className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-xs">No variables defined</p>
                <p className="text-xs">Add variables to reuse values across steps</p>
              </div>
            ) : (
              <div className="space-y-2">
                {pipelineVariables.map((v, idx) => (
                  <VariableRow
                    key={idx}
                    variable={v}
                    onUpdate={(updated) => updateVariable(idx, updated)}
                    onDelete={() => deleteVariable(idx)}
                  />
                ))}
              </div>
            )}
          </div>
          </TabsContent>

          {/* ── Edges Tab ─────────────────────────────────────────────── */}
          <TabsContent value="edges" className="absolute inset-0 overflow-y-auto m-0 border-0">
          <div className="px-3 py-3 space-y-3">
            <div>
              <p className="text-xs font-medium">Edges</p>
              <p className="text-xs text-muted-foreground">{edges.length} connection{edges.length !== 1 ? 's' : ''} in this graph</p>
            </div>
            {edges.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground">
                <GitBranch className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-xs">No edges yet</p>
                <p className="text-xs">Connect nodes on the canvas</p>
              </div>
            ) : (
              <div className="space-y-2">
                {edges.map((e) => {
                  const sourceNode = nodes.find((n) => n.id === e.source);
                  const targetNode = nodes.find((n) => n.id === e.target);
                  const sourceNodeType = nodeTypeRegistry.find((t) => t.type_key === sourceNode?.type_key);
                  const isDecisionSource = sourceNode?.type_key === 'decision' || sourceNode?.type_key === 'parser_router';
                  const isSwitchSource = sourceNode?.type_key === 'switch' || sourceNode?.type_key === 'classification';
                  const showBranchSelector = isDecisionSource || isSwitchSource;
                  return (
                    <div
                      key={e.id}
                      className="p-2.5 rounded-md border border-border bg-card space-y-2 text-xs"
                    >
                      {/* Source → Target */}
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                        <span
                          className="truncate text-muted-foreground max-w-[90px] cursor-pointer hover:text-foreground"
                          title={sourceNode?.step_name}
                          onClick={() => setSelectedNode(e.source)}
                        >
                          {sourceNode?.step_name || e.source}
                        </span>
                        <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0 -rotate-90" />
                        <span
                          className="truncate font-medium max-w-[90px] cursor-pointer hover:text-primary"
                          title={targetNode?.step_name}
                          onClick={() => setSelectedNode(e.target)}
                        >
                          {targetNode?.step_name || e.target}
                        </span>
                      </div>

                      {/* Branch selector for Decision/Switch sources */}
                      {showBranchSelector && (
                        <div className="flex items-center gap-2">
                          <Label className="text-xs text-muted-foreground shrink-0">
                            {isDecisionSource ? 'Branch' : 'Case'}
                          </Label>
                          {isDecisionSource ? (
                            <Select
                              value={e.branch || 'true'}
                              onValueChange={(v) => e.id && updateEdge(e.id, { branch: v })}
                            >
                              <SelectTrigger className="h-6 text-xs w-20 px-2">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="true" className="text-xs">True</SelectItem>
                                <SelectItem value="false" className="text-xs">False</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              type="text"
                              value={e.branch || ''}
                              onChange={(ev) => e.id && updateEdge(e.id, { branch: ev.target.value })}
                              placeholder="Case name"
                              className="h-6 text-xs w-24 px-1.5"
                              list={`case-ports-${e.id}`}
                            />
                          )}
                          {isDecisionSource && (
                            <span className="text-[10px] text-muted-foreground italic">
                              Assigns branch only. Condition is on the decision node.
                            </span>
                          )}
                        </div>
                      )}

                      {/* Priority + Default + Delete */}
                      <div className="flex items-center gap-2">
                        <Label className="text-xs text-muted-foreground shrink-0">Priority</Label>
                        <Input
                          type="number"
                          min={0}
                          value={e.priority ?? 0}
                          onChange={(ev) => e.id && updateEdge(e.id, { priority: parseInt(ev.target.value) || 0 })}
                          className="h-6 text-xs w-14 px-1.5"
                        />
                        <label className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer select-none">
                          <Checkbox
                            checked={!!e.is_default}
                            onCheckedChange={(v) => e.id && updateEdge(e.id, { is_default: Boolean(v) })}
                            className="w-3 h-3"
                          />
                          Default
                        </label>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 ml-auto text-muted-foreground hover:text-destructive"
                          onClick={() => e.id && removeEdge(e.id)}
                          title="Delete edge"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </TabsContent>

          {/* ── Validation Tab ────────────────────────────────────────── */}
          <TabsContent value="validation" className="absolute inset-0 overflow-y-auto m-0 border-0">
          <div className="px-3 py-3 space-y-3">
            {validationIssues.length === 0 ? (
              <div className="text-center py-6 text-emerald-600">
                <CheckCircle2 className="w-8 h-8 mx-auto mb-2" />
                <p className="text-xs font-medium">Graph is valid</p>
                <p className="text-xs text-muted-foreground">No issues detected</p>
              </div>
            ) : (
              <>
                <div className="flex gap-3">
                  {errorCount > 0 && (
                    <div className="flex items-center gap-1 text-xs text-red-600">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span className="font-medium">{errorCount} error{errorCount !== 1 ? 's' : ''}</span>
                    </div>
                  )}
                  {warningCount > 0 && (
                    <div className="flex items-center gap-1 text-xs text-amber-600">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span className="font-medium">{warningCount} warning{warningCount !== 1 ? 's' : ''}</span>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  {validationIssues.map((issue, idx) => (
                    <div
                      key={idx}
                      className={`p-2 rounded-md border text-xs ${
                        issue.severity === 'error'
                          ? 'bg-red-50 border-red-200 dark:bg-red-950/20 dark:border-red-800'
                          : 'bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800'
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        {issue.severity === 'error' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        )}
                        <span className="flex-1 leading-relaxed">{issue.message}</span>
                      </div>
                      {issue.node_id && (
                        <button
                          onClick={() => setSelectedNode(issue.node_id)}
                          className="mt-1.5 flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          <MapPin className="w-2.5 h-2.5" /> Go to node
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground border-t border-border pt-2">
              <Hash className="w-3 h-3" />
              {nodes.length} nodes · {edges.length} edges
            </div>
          </div>
          </TabsContent>

        </div>{/* end relative scroll container */}
      </Tabs>
    </div>
  );
}
