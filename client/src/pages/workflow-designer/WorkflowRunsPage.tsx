import { useEffect, useState, useCallback } from 'react';
import { useLocation } from 'wouter';
import { ArrowLeft, Loader2, RefreshCw, Clock, CheckCircle, XCircle, RotateCcw, ChevronDown, ChevronRight, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { workflowApi } from './workflowApi';
import { useWorkflowStore } from './workflowStore';
import type { RunInfo, StepDetail, RunDetailResponse } from './types';

const STATUS_CONFIG: Record<string, { icon: React.ComponentType<any>; className: string; label: string }> = {
  not_started: { icon: Clock, className: 'text-muted-foreground', label: 'Not Started' },
  submitted: { icon: Loader2, className: 'text-blue-500 animate-spin', label: 'Submitted' },
  in_progress: { icon: Loader2, className: 'text-blue-500 animate-spin', label: 'In Progress' },
  success: { icon: CheckCircle, className: 'text-green-500', label: 'Success' },
  failed: { icon: XCircle, className: 'text-red-500', label: 'Failed' },
  skipped: { icon: Clock, className: 'text-muted-foreground', label: 'Skipped' },
};

export default function WorkflowRunsPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const deployedDagId = useWorkflowStore((s) => s.deployedDagId);
  const [dagId, setDagId] = useState(deployedDagId || '');
  const [runs, setRuns] = useState<RunInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRun, setSelectedRun] = useState<RunDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Retrigger state
  const [retriggerStep, setRetriggerStep] = useState<StepDetail | null>(null);
  const [retriggerOverrides, setRetriggerOverrides] = useState<string>('{}');
  const [retriggerReason, setRetriggerReason] = useState('');
  const [retriggering, setRetriggering] = useState(false);

  const fetchRuns = useCallback(async () => {
    if (!dagId) return;
    setLoading(true);
    try {
      const data = await workflowApi.listRuns(dagId);
      setRuns(data.runs || []);
    } catch (err) {
      console.error('Failed to fetch runs:', err);
      setRuns([]);
    } finally {
      setLoading(false);
    }
  }, [dagId]);

  useEffect(() => {
    if (dagId) fetchRuns();
  }, [dagId, fetchRuns]);

  // Poll every 15 seconds
  useEffect(() => {
    if (!dagId) return;
    const interval = setInterval(fetchRuns, 15000);
    return () => clearInterval(interval);
  }, [dagId, fetchRuns]);

  const fetchRunDetail = async (run: RunInfo) => {
    setLoadingDetail(true);
    setRetriggerStep(null);
    try {
      const detail = await workflowApi.getRunDetail(run.dag_id, run.run_id);
      setSelectedRun(detail);
    } catch (err) {
      console.error('Failed to fetch run detail:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const openRetrigger = (step: StepDetail) => {
    setRetriggerStep(step);
    const configStr = step.dispatch_payload?.step_config
      ? JSON.stringify(step.dispatch_payload.step_config, null, 2)
      : '{}';
    setRetriggerOverrides(configStr);
    setRetriggerReason('');
  };

  const submitRetrigger = async () => {
    if (!retriggerStep || !selectedRun) return;
    setRetriggering(true);
    try {
      let overrides: Record<string, any> = {};
      try { overrides = JSON.parse(retriggerOverrides); } catch { /* keep empty */ }

      const result = await workflowApi.retriggerStep({
        dag_id: selectedRun.dag_id,
        run_id: selectedRun.run_id,
        step_name: retriggerStep.step_name,
        config_overrides: overrides,
        reason: retriggerReason || undefined,
      });
      toast({ title: 'Retrigger submitted', description: result.message });
      setRetriggerStep(null);
      // Re-fetch detail
      if (selectedRun) {
        const detail = await workflowApi.getRunDetail(selectedRun.dag_id, selectedRun.run_id);
        setSelectedRun(detail);
      }
    } catch (err: any) {
      toast({ title: 'Retrigger failed', description: err?.message || 'Could not retrigger step', variant: 'destructive' });
    } finally {
      setRetriggering(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Button variant="outline" size="sm" onClick={() => setLocation('/workflow-designer')} className="gap-2">
          <ArrowLeft className="w-4 h-4" /> Back
        </Button>
        <div>
          <h1 className="text-xl font-bold text-foreground">Workflow Runs</h1>
          <p className="text-xs text-muted-foreground">Monitor pipeline execution and retrigger failed steps</p>
        </div>
      </div>

      {/* DAG ID Input */}
      <div className="flex gap-2 mb-5">
        <Input
          value={dagId}
          onChange={(e) => setDagId(e.target.value)}
          placeholder="Enter DAG ID (e.g. my_pipeline_d1)"
          className="max-w-sm text-sm"
        />
        <Button onClick={fetchRuns} disabled={!dagId || loading} size="sm" className="gap-2">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Load Runs
        </Button>
      </div>

      {/* Runs list + Detail */}
      <div className="flex gap-5">
        {/* Left: Runs list */}
        <div className="flex-1">
          {loading && runs.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
              <p className="text-sm">Loading runs...</p>
            </div>
          ) : runs.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground bg-card rounded-lg border border-border">
              <p className="text-sm">{dagId ? 'No runs found for this DAG.' : 'Enter a DAG ID to view runs.'}</p>
            </div>
          ) : (
            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold text-blue-700 uppercase tracking-wider">Run ID</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold text-blue-700 uppercase tracking-wider">Started</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-semibold text-blue-700 uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr
                      key={run.run_id}
                      onClick={() => fetchRunDetail(run)}
                      className={`border-b border-border/50 cursor-pointer hover:bg-muted/30 transition-colors ${
                        selectedRun?.run_id === run.run_id ? 'bg-primary/5' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        <code className="text-[11px] text-muted-foreground">{run.run_id.slice(0, 40)}{run.run_id.length > 40 ? '...' : ''}</code>
                      </td>
                      <td className="px-3 py-2.5 text-xs">{run.start_date ? new Date(run.start_date).toLocaleString() : '—'}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant="secondary" className="text-[10px]">{run.state || 'running'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Run Detail */}
        {selectedRun && (
          <div className="w-[460px] bg-card rounded-lg border border-border overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-border">
              <div className="text-sm font-semibold text-foreground">Run Detail</div>
              <div className="text-[10px] text-muted-foreground mt-0.5 font-mono truncate">{selectedRun.run_id}</div>
            </div>

            {loadingDetail ? (
              <div className="py-10 text-center text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
              </div>
            ) : (
              <ScrollArea className="flex-1 max-h-[500px]">
                <div className="p-3 space-y-1">
                  {selectedRun.steps.map((step) => {
                    const cfg = STATUS_CONFIG[step.status] || STATUS_CONFIG.not_started;
                    const StatusIcon = cfg.icon;
                    const canRetrigger = step.status === 'failed' || step.status === 'success';
                    return (
                      <div key={step.step_name} className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="flex items-center gap-2.5">
                          <StatusIcon className={`w-4 h-4 shrink-0 ${cfg.className}`} />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-medium text-foreground">{step.step_name}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {step.node_type} · Attempt {step.attempt_number}/{step.max_retries + 1}
                              {step.started_at && ` · ${new Date(step.started_at).toLocaleTimeString()}`}
                            </div>
                          </div>
                          <Badge variant={step.status === 'failed' ? 'destructive' : step.status === 'success' ? 'default' : 'secondary'} className="text-[10px]">
                            {cfg.label}
                          </Badge>
                          {canRetrigger && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => openRetrigger(step)}
                              title="Retrigger this step"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>

                        {/* Dispatch payload expandable */}
                        {step.dispatch_payload && (
                          <ExpandableJson label="Dispatch Payload" data={step.dispatch_payload} />
                        )}
                        {step.task_ids && step.task_ids.length > 0 && (
                          <div className="mt-1.5 text-[10px] text-muted-foreground">
                            Tasks: {step.task_ids.map((t) => t.slice(0, 8)).join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            )}

            {/* Retrigger Form */}
            {retriggerStep && (
              <div className="border-t border-border p-4 bg-muted/30">
                <div className="flex items-center gap-2 mb-3">
                  <RotateCcw className="w-4 h-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    Retrigger: {retriggerStep.step_name}
                  </span>
                  <Button variant="ghost" size="icon" className="h-5 w-5 ml-auto" onClick={() => setRetriggerStep(null)}>
                    <XCircle className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <div className="space-y-2">
                  <div>
                    <Label className="text-[10px] text-muted-foreground">Config Overrides (JSON)</Label>
                    <textarea
                      value={retriggerOverrides}
                      onChange={(e) => setRetriggerOverrides(e.target.value)}
                      className="w-full h-24 mt-1 px-2 py-1.5 text-[11px] font-mono bg-background border border-border rounded-md resize-y focus:outline-none focus:ring-1 focus:ring-primary"
                      placeholder='{"ParserName": "tesseract", "DPI": 400}'
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-muted-foreground">Reason (optional)</Label>
                    <Input
                      value={retriggerReason}
                      onChange={(e) => setRetriggerReason(e.target.value)}
                      className="h-7 text-xs mt-1"
                      placeholder="Why are you retriggering?"
                    />
                  </div>
                  <Button size="sm" className="w-full gap-2" onClick={submitRetrigger} disabled={retriggering}>
                    {retriggering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {retriggering ? 'Submitting...' : 'Submit Retrigger'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ExpandableJson({ label, data }: { label: string; data: Record<string, any> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1.5">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors">
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {label}
      </button>
      {open && (
        <pre className="mt-1 p-2 bg-muted rounded text-[10px] font-mono text-muted-foreground overflow-x-auto max-h-32">
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}
