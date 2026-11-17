import { useState, useEffect, useRef } from 'react';
import { X, Loader2, Rocket, CheckCircle2, XCircle, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { useToast } from '@/hooks/use-toast';
import { useWorkflowStore } from '../workflowStore';
import type { BuildHistoryEntry } from '../workflowStore';
import { workflowApi } from '../workflowApi';
import type { BuildResponse } from '../types';

interface BuildWizardProps {
  open: boolean;
  onClose: () => void;
  onBuildSuccess?: (dagId: string) => void;
  onApiResponse?: (response: unknown) => void;
}

const SCHEDULE_OPTIONS = [
  { value: '0', label: 'Every minute' },
  { value: '1', label: 'Every 5 minutes' },
  { value: '2', label: 'Every 30 minutes' },
  { value: '3', label: 'Hourly' },
  { value: '4', label: 'Daily' },
];

export default function BuildWizard({ open, onClose, onBuildSuccess, onApiResponse }: BuildWizardProps) {
  const { toast } = useToast();
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const workflowDescription = useWorkflowStore((s) => s.workflowDescription);
  const getGraphJson = useWorkflowStore((s) => s.getGraphJson);
  const setWorkflowMeta = useWorkflowStore((s) => s.setWorkflowMeta);

  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Config
  const [name, setName] = useState('');
  const [isFetchingName, setIsFetchingName] = useState(false);
  const [nameFormatError, setNameFormatError] = useState('');
  const [description, setDescription] = useState(workflowDescription);
  const [schedule, setSchedule] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Reset form and fetch DAG-safe name every time dialog opens
  useEffect(() => {
    if (!open) return;
    // Reset all Step 1 fields
    const now = new Date();
    const localDt = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setStartDate(localDt);
    setEndDate('');
    setSchedule('4');
    setNameFormatError('');
    setDescription(workflowDescription);
    setStep(1);
    setBuildResult(null);
    setDeployLogs([]);

    // Fetch DAG-safe name from backend
    if (workflowName) {
      setName(workflowName); // show raw name immediately while loading
      setIsFetchingName(true);
      workflowApi.fetchName(workflowName)
        .then((fetched) => { if (fetched) setName(fetched); })
        .catch(() => {})
        .finally(() => setIsFetchingName(false));
    } else {
      setName('');
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step 2: Deploy
  const [deploying, setDeploying] = useState(false);
  const [buildResult, setBuildResult] = useState<BuildResponse | null>(null);
  const [deployLogs, setDeployLogs] = useState<string[]>([]);
  const [buildStep, setBuildStep] = useState(0); // 0=idle, 1=submitting, 2=generating, 3=deploying, 4=done
  const abortControllerRef = useRef<AbortController | null>(null);
  const buildStepTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentBuildIdRef = useRef<string | null>(null);

  const setBuildStatus = useWorkflowStore((s) => s.setBuildStatus);
  const pushBuildHistory = useWorkflowStore((s) => s.pushBuildHistory);
  const updateBuildHistory = useWorkflowStore((s) => s.updateBuildHistory);

  if (!open) return null;

  const BUILD_STEPS = [
    { label: 'Submitting request…', sub: 'Sending graph and config to backend' },
    { label: 'Validating graph…', sub: 'Checking node configs and connections' },
    { label: 'Generating DAG…', sub: 'Building Airflow DAG from workflow graph' },
    { label: 'Deploying to Airflow…', sub: 'Writing DAG file and registering pipeline' },
  ];

  const cancelBuild = () => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    if (buildStepTimerRef.current) clearInterval(buildStepTimerRef.current);
    if (currentBuildIdRef.current) {
      updateBuildHistory(currentBuildIdRef.current, { status: 'cancelled', completedAt: new Date().toISOString() });
      currentBuildIdRef.current = null;
    }
    setBuildStatus(null);
    setDeploying(false);
    setBuildStep(0);
    setDeployLogs((prev) => [...prev, '\u26a0\ufe0f Build cancelled by user.']);
    toast({ title: 'Build cancelled', description: 'Pipeline publish was cancelled.', variant: 'destructive' });
  };

  const runBuild = async () => {
    const ac = new AbortController();
    abortControllerRef.current = ac;
    setDeploying(true);
    setBuildResult(null);
    setBuildStep(1);
    setDeployLogs(['Submitting build request…']);
    setBuildStatus({ workflowName: name, status: 'building' });
    const buildId = `${name}-${Date.now()}`;
    currentBuildIdRef.current = buildId;
    pushBuildHistory({ id: buildId, workflowName: name, status: 'building', startedAt: new Date().toISOString() });
    toast({ title: 'Publishing pipeline…', description: 'DAG deployment started. This may take a few minutes.', duration: 5000 });

    // Animate through build steps while waiting for the API response
    let step = 1;
    buildStepTimerRef.current = setInterval(() => {
      step = Math.min(step + 1, BUILD_STEPS.length);
      setBuildStep(step);
    }, 4500);

    try {
      setWorkflowMeta(name, description);

      const result = await workflowApi.build({
        workflow_name: name,
        description,
        graph: getGraphJson(),
        schedule: Number(schedule),
        start_date_time: new Date(startDate).toISOString(),
        end_date_time: endDate ? new Date(endDate).toISOString() : undefined,
      });

      if (buildStepTimerRef.current) clearInterval(buildStepTimerRef.current);
      if (ac.signal.aborted) return;

      setBuildResult(result);
      onApiResponse?.(result);
      setBuildStep(BUILD_STEPS.length + 1); // done

      if (result.status === 'success') {
        setDeployLogs([
          '✅ Graph validation passed',
          '✅ Profile configs frozen',
          `✅ DAG file generated (${result.pipeline_name})`,
          '✅ DAG file written to Airflow',
          '✅ Pipeline built — registering with Airflow…',
        ]);
        setBuildStatus({ workflowName: name, status: 'success', dagId: result.airflow_dag_id ?? undefined });
        if (currentBuildIdRef.current) updateBuildHistory(currentBuildIdRef.current, { status: 'success', completedAt: new Date().toISOString(), dagId: result.airflow_dag_id ?? undefined });
        toast({ title: '✅ Pipeline built — registering', description: `DAG: ${result.airflow_dag_id}`, duration: 8000 });
        if (result.airflow_dag_id) onBuildSuccess?.(result.airflow_dag_id);
      } else {
        const msg = result.message || 'Unknown error';
        setDeployLogs([`❌ Pipeline publish failed: ${msg}`, '   Check the error details below and retry.']);
        setBuildStatus({ workflowName: name, status: 'failed', message: msg });
        if (currentBuildIdRef.current) updateBuildHistory(currentBuildIdRef.current, { status: 'failed', completedAt: new Date().toISOString(), message: msg });
        toast({ title: '❌ Pipeline publish failed', description: msg, variant: 'destructive', duration: 10000 });
      }
    } catch (err: any) {
      if (buildStepTimerRef.current) clearInterval(buildStepTimerRef.current);
      if (ac.signal.aborted) return; // cancelled by user
      const msg = err.message || 'Build request failed';
      setDeployLogs([`❌ Error: ${msg}`, '   Check your network connection and retry.']);
      setBuildStatus({ workflowName: name, status: 'failed', message: msg });
      if (currentBuildIdRef.current) updateBuildHistory(currentBuildIdRef.current, { status: 'failed', completedAt: new Date().toISOString(), message: msg });
      toast({ title: '❌ Pipeline publish failed', description: msg, variant: 'destructive', duration: 10000 });
      setBuildResult({ status: 'validation_failed', build_id: null, pipeline_name: null, pipeline_design_id: null, deployment_version: null, airflow_dag_id: null, message: msg });
      onApiResponse?.({ status: 'validation_failed', message: msg });
    } finally {
      setDeploying(false);
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50">
      <div className="w-[600px] max-h-[80vh] bg-card rounded-xl shadow-2xl flex flex-col overflow-hidden border border-border">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Rocket className="w-5 h-5 text-primary" />
            <span className="text-base font-semibold text-foreground">Build Pipeline</span>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Step indicator */}
        <div className="flex px-5 py-3 gap-2 border-b border-border/50">
          {[1, 2].map((s) => (
            <div
              key={s}
              className={`flex-1 h-1 rounded-full transition-colors ${s <= step ? 'bg-primary' : 'bg-muted'}`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 p-5 overflow-y-auto">
          {/* Step 1: Configure */}
          {step === 1 && (
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Step 1: Configure Deployment</h3>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs">Workflow Name *</Label>
                  <div className="relative mt-1">
                    <Input
                      value={name}
                      readOnly
                      className="text-sm bg-muted cursor-default pr-8"
                      placeholder={isFetchingName ? 'Fetching name…' : 'Workflow name'}
                    />
                    {isFetchingName && (
                      <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-muted-foreground" />
                    )}
                    {!isFetchingName && name && (
                      <CheckCircle2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-green-500" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Auto-generated from workflow name</p>
                  {nameFormatError && (
                    <p className="text-[11px] text-destructive mt-0.5">{nameFormatError}</p>
                  )}
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="mt-1 w-full min-h-[60px] px-3 py-2 text-sm bg-background border border-input rounded-md resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="What does this pipeline do?"
                  />
                </div>
                <div>
                  <Label className="text-xs">Schedule <span className="text-destructive">*</span></Label>
                  <Select value={schedule} onValueChange={setSchedule}>
                    <SelectTrigger className="mt-1 text-sm">
                      <SelectValue placeholder="Select schedule interval" />
                    </SelectTrigger>
                    <SelectContent>
                      {SCHEDULE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Start Date <span className="text-destructive">*</span></Label>
                  <div className="mt-1">
                    <DateTimePicker value={startDate} onChange={setStartDate} placeholder="Select start date & time" />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">End Date (optional)</Label>
                  <div className="mt-1">
                    <DateTimePicker value={endDate} onChange={setEndDate} placeholder="Select end date & time" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Deploy */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground">Step 2: Deploy to Airflow</h3>

              {/* Pre-publish: ready state */}
              {!deploying && !buildResult && buildStep === 0 && (
                <div className="text-center py-6">
                  <Rocket className="w-10 h-10 text-primary mx-auto mb-3 opacity-80" />
                  <p className="text-sm text-muted-foreground mb-1">
                    Ready to publish <strong className="text-foreground">{name}</strong> to Airflow
                  </p>
                  <p className="text-xs text-muted-foreground mb-5">
                    This may take a few minutes. Keep this window open until complete.
                  </p>
                  <Button onClick={runBuild} className="gap-2 px-6">
                    <Rocket className="w-4 h-4" /> Publish Now
                  </Button>
                </div>
              )}

              {/* In-progress: animated step tracker */}
              {deploying && (
                <div className="space-y-3">
                  {BUILD_STEPS.map((s, i) => {
                    const stepNum = i + 1;
                    const done = buildStep > stepNum;
                    const active = buildStep === stepNum;
                    return (
                      <div key={i} className={`flex items-start gap-3 p-3 rounded-lg border transition-all ${
                        done ? 'bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-800' :
                        active ? 'bg-primary/5 border-primary/30' :
                        'bg-muted/30 border-border opacity-40'
                      }`}>
                        <div className="mt-0.5 shrink-0">
                          {done
                            ? <CheckCircle2 className="w-4 h-4 text-green-500" />
                            : active
                              ? <Loader2 className="w-4 h-4 text-primary animate-spin" />
                              : <div className="w-4 h-4 rounded-full border-2 border-muted-foreground/30" />
                          }
                        </div>
                        <div>
                          <p className={`text-xs font-medium ${done ? 'text-green-700 dark:text-green-400' : active ? 'text-primary' : 'text-muted-foreground'}`}>
                            {s.label}
                          </p>
                          {active && <p className="text-[11px] text-muted-foreground mt-0.5">{s.sub}</p>}
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[11px] text-muted-foreground text-center pt-1">
                    Do not close this window while publishing is in progress.
                  </p>
                </div>
              )}

              {/* Success result */}
              {buildResult?.status === 'success' && (
                <div className="rounded-lg border border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-950/30 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 className="w-5 h-5 text-green-600" />
                    <span className="text-sm font-semibold text-green-700 dark:text-green-400">Pipeline built — registering with Airflow…</span>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <div>Pipeline: <Badge variant="secondary" className="text-[10px] font-mono">{buildResult.pipeline_name}</Badge></div>
                    <div>DAG ID: <Badge variant="secondary" className="text-[10px] font-mono">{buildResult.airflow_dag_id}</Badge></div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-green-200 dark:border-green-800">
                    {deployLogs.map((log, i) => (
                      <div key={i} className="text-[11px] text-green-600 dark:text-green-400 leading-5">{log}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Failure result */}
              {buildResult && buildResult.status !== 'success' && (
                <div className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/30 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <XCircle className="w-5 h-5 text-red-600" />
                    <span className="text-sm font-semibold text-red-700 dark:text-red-400">Pipeline publish failed</span>
                  </div>
                  <p className="text-xs text-red-600 dark:text-red-400 mb-2">{buildResult.message}</p>
                  {deployLogs.length > 0 && (
                    <div className="bg-gray-900 rounded p-3 font-mono text-xs text-gray-300 max-h-[150px] overflow-y-auto">
                      {deployLogs.map((log, i) => <div key={i}>{log}</div>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-between px-5 py-3 border-t border-border">
          {/* Left: Back/Cancel */}
          {deploying ? (
            <Button variant="destructive" size="sm" onClick={cancelBuild} className="gap-1.5">
              <Ban className="w-3.5 h-3.5" /> Cancel Build
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (step === 1) onClose();
                else if (buildResult) { setBuildResult(null); setBuildStep(0); setDeployLogs([]); }
                else setStep(1);
              }}
            >
              {step === 1 ? 'Cancel' : buildResult ? 'Retry' : 'Back'}
            </Button>
          )}

          {/* Right: Next / Done */}
          {step === 1 && (
            <Button
              size="sm"
              onClick={() => {
                if (!name.trim()) {
                  toast({ title: 'Workflow name required', description: 'Workflow name could not be loaded. Please retry.', variant: 'destructive' });
                  return;
                }
                if (!startDate) {
                  toast({ title: 'Start date required', description: 'Please select a start date and time.', variant: 'destructive' });
                  return;
                }
                if (!schedule) {
                  toast({ title: 'Schedule required', description: 'Please select a schedule interval.', variant: 'destructive' });
                  return;
                }
                setStep(2);
              }}
              disabled={isFetchingName || !name.trim() || !startDate || !schedule || !!nameFormatError}
            >
              Next
            </Button>
          )}
          {step === 2 && !deploying && buildResult?.status === 'success' && (
            <Button size="sm" onClick={onClose} className="gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Done
            </Button>
          )}
          {step === 2 && !deploying && buildResult && buildResult.status !== 'success' && (
            <Button size="sm" onClick={runBuild} className="gap-1.5">
              <Rocket className="w-3.5 h-3.5" /> Retry Publish
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
