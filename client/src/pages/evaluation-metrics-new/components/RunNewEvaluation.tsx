import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/page-header';
import { SectionCard } from '@/components/ui/section-card';
import { IconBadge } from '@/components/ui/icon-badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogClose } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ConnectionProfileSelect } from '@/components/profile-form/ConnectionProfileSelect';
import { ModelSelect } from '@/components/profile-form/ModelSelect';
import { API_CONFIG, buildApiUrl } from '@/config/api';
import { useProfileNameOptions } from '@/hooks/useProfileNameOptions';
import { useToast } from '@/hooks/use-toast';
import { readErrorMessage } from '../evaluationMetrics';
import { AlertCircle, CheckCircle, Upload, X } from 'lucide-react';
import { IconArrowLeft, IconRun, IconUpload, IconSuccess } from '@/lib/icons';

interface RunNewEvaluationProps {
  apiName?: string;
  apiVersion?: number;
  onBack: () => void;
  onSuccess: (runId: string) => void;
}

export function RunNewEvaluation({ apiName = '', apiVersion, onBack, onSuccess }: RunNewEvaluationProps) {
  const { toast } = useToast();
  const [datasetFile, setDatasetFile] = useState<File | null>(null);
  const [evaluationType, setEvaluationType] = useState<string>('');
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [runId, setRunId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Groups the run searches as. Required by an API that enforces document security.
  const [searchAsGroups, setSearchAsGroups] = useState('');
  // LLM-judge settings — all three required for a judge run since 2026-10-08,
  // never sent for a vector-similarity run (the backend answers 400 either way).
  const [judgeConnection, setJudgeConnection] = useState('');
  const [judgeModel, setJudgeModel] = useState('');
  const [judgeGuardrail, setJudgeGuardrail] = useState('');
  const guardrailNames = useProfileNameOptions(['guardrail']).guardrail ?? [];

  // Prefill the judge guardrail with the API's own LLM guardrail
  // (`config.guardrails.llm_profile`), when it has one. The user may change it.
  useEffect(() => {
    if (!apiName) return;
    let cancelled = false;
    fetch(`${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.GET_CONFIG)}/${encodeURIComponent(apiName)}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const llmProfile = data?.config?.guardrails?.llm_profile;
        if (!cancelled && typeof llmProfile === 'string' && llmProfile) {
          setJudgeGuardrail((current) => current || llmProfile);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiName]);

  // `value` is what the backend receives as `evaluation_type`; any value naming
  // "llm" or "judge" selects the judge.
  const evaluationTypes = [
    {
      id: 'vector-similarity',
      value: 'vector similarity',
      title: 'Vector Similarity',
      description: 'Scores the returned chunks against the answer key in your dataset (passages, chunks, answer or document names).',
    },
    {
      id: 'llm-judge',
      value: 'llm judge',
      title: 'LLM as Judge',
      description: 'An LLM grades each returned chunk 0–3. Works with a questions-only dataset. Each graded chunk is one LLM call, which costs money.',
    },
  ];
  const isJudge = evaluationType === 'llm-judge';
  const judgeReady = Boolean(judgeConnection && judgeModel.trim() && judgeGuardrail);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
        toast({ title: 'Invalid File', description: 'Please upload a JSON file', variant: 'destructive' });
        return;
      }
      setDatasetFile(file);
    }
  };

  const handleSubmit = async () => {
    if (!evaluationType) {
      toast({ title: 'Missing Selection', description: 'Please select an evaluation type', variant: 'destructive' });
      return;
    }

    if (!datasetFile) {
      toast({ title: 'Missing File', description: 'Please upload a dataset file', variant: 'destructive' });
      return;
    }

    if (!apiName) {
      toast({ title: 'Missing API', description: 'API name is required', variant: 'destructive' });
      return;
    }

    if (isJudge && !judgeReady) {
      toast({ title: 'Missing judge settings', description: 'Choose the judge connection, model and guardrail profile.', variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('search_api_name', apiName);
      // The live :8000 contract names the form field `evaluation_type`; the newer
      // backend code reads it under the alias `type`. Send both with the same value.
      const selectedType = evaluationTypes.find((t) => t.id === evaluationType);
      const typeValue = selectedType?.value || 'vector similarity';
      formData.append('evaluation_type', typeValue);
      formData.append('type', typeValue);
      const groups = searchAsGroups.split(',').map((g) => g.trim()).filter(Boolean);
      if (groups.length) formData.append('user_context', JSON.stringify(groups));
      if (isJudge) {
        formData.append('judge_connection_profile', judgeConnection);
        formData.append('judge_model', judgeModel.trim());
        formData.append('judge_guardrail_profile', judgeGuardrail);
      }
      formData.append('file', datasetFile);

      // Use evaluation metrics proxy endpoint
      const apiEndpoint = '/api/evaluation-metrics/evaluation-run/upload';
      console.log(`[Evaluation Metrics New] Calling API endpoint: ${apiEndpoint}`);
      const response = await fetch(apiEndpoint, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        // A 400 names the dataset question that failed validation — show it as is.
        throw new Error(await readErrorMessage(response, 'Failed to start evaluation'));
      }
      
      const data = await response.json();
      console.log('Upload response:', data);
      
      const newRunId = data?.run_id || data?.id || '';
      setRunId(newRunId);
      setShowSuccessModal(true);
      
      toast({ 
        title: 'Success', 
        description: 'Evaluation started successfully',
      });
    } catch (error) {
      console.error('Error starting evaluation:', error);
      toast({ 
        title: 'Error', 
        description: error instanceof Error ? error.message : 'Failed to start evaluation. Please try again.',
        variant: 'destructive'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="Run New Evaluation"
        subtitle="Provide a JSON dataset with queries and expected results to evaluate your API"
        icon={IconRun}
        iconVariant="primary"
        actions={
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0 rounded-lg" onClick={onBack}>
            <IconArrowLeft className="w-3.5 h-3.5" />
            Back
          </Button>
        }
      >
        <div className="flex items-center gap-2">
          <Badge className="bg-blue-100 text-blue-800 border-blue-200">
            {apiName ? `${apiName} (v${apiVersion || 1})` : 'API Name'}
          </Badge>
          <Badge variant="outline">Ready</Badge>
        </div>
      </PageHeader>

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-5 space-y-4">
        {/* Alert */}
        <Alert className="rounded-xl">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-sm space-y-2">
            <p>
              Evaluation measures <strong>retrieval only</strong>: which chunks the API returns for each
              question, and in what order. It does not generate or grade an answer.
            </p>
            <p>
              Upload a JSON list of questions (or <code>{'{"dataset": [...]}'}</code>). Each item needs a{' '}
              <code>question</code>, plus at most one kind of answer key:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <code>expected_passages</code>: <code>{'[{"document": "...", "text": "..."}]'}</code> — the document and
                the exact text that answers the question. Copy the text from the <strong>parsed</strong> document,
                not the original file: PDF hyphenation or OCR differences can push a copied passage under the 50% match.
              </li>
              <li>
                <code>expected_documents</code>, <code>expected_chunk_text</code> or <code>reference_answer</code>.
              </li>
              <li>
                <code>{'"expected_none": true'}</code> for a question the documents <strong>cannot</strong> answer. It must
                carry no answer key.
              </li>
            </ul>
          </AlertDescription>
        </Alert>

        {/* Dataset Upload Section */}
        <SectionCard
          title="Dataset Configuration"
          description="Upload the evaluation dataset in JSON format."
          className="rounded-xl border-border/70"
        >
          <div>
            <Label className="text-xs font-semibold tracking-wide mb-2 block">Upload Dataset</Label>
            <div className="rounded-xl border-2 border-dashed border-border p-8 text-center hover:border-primary/60 hover:bg-muted/40 transition-colors cursor-pointer">
              <input
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                className="hidden"
                id="dataset-upload"
              />
              <label htmlFor="dataset-upload" className="cursor-pointer block">
                <IconUpload className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                <p className="font-semibold text-foreground mb-1">
                  {datasetFile ? datasetFile.name : 'Click to upload or drag and drop'}
                </p>
                <p className="text-sm text-muted-foreground">JSON format (required)</p>
              </label>
            </div>
            {datasetFile && (
              <div className="mt-4 bg-green-50 border border-green-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-green-800">
                  <IconSuccess className="w-5 h-5" />
                  <span className="text-sm">File ready: {datasetFile.name}</span>
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        {/* Search as groups (document security) */}
        <SectionCard
          title="Search As (optional)"
          description="Groups the evaluation searches as. Required when the API enforces document security; otherwise leave empty."
          className="rounded-xl border-border/70"
        >
          <Label htmlFor="eval-search-as" className="text-xs font-semibold tracking-wide mb-2 block">
            Groups (comma-separated)
          </Label>
          <Input
            id="eval-search-as"
            value={searchAsGroups}
            onChange={(e) => setSearchAsGroups(e.target.value)}
            placeholder="e.g. group:hr, group:finance"
            className="max-w-xl"
          />
        </SectionCard>

        {/* Evaluation Type Selection */}
        <SectionCard
          title="Evaluation Type"
          description="Choose how this run should score retrieval quality."
          className="rounded-xl border-border/70"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {evaluationTypes.map((type) => (
              <div
                key={type.id}
                onClick={() => setEvaluationType(type.id)}
                className={`p-5 border rounded-xl cursor-pointer transition-all ${
                  evaluationType === type.id
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : 'border-border/70 bg-card hover:border-primary/40 hover:shadow-sm'
                }`}
              >
                <div className="mb-1 font-semibold text-foreground">{type.title}</div>
                <p className="text-sm text-muted-foreground">{type.description}</p>
              </div>
            ))}
          </div>

          {isJudge && (
            <div className="mt-5 space-y-4 border-t pt-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="judge-connection" className="text-xs font-semibold tracking-wide">Judge LLM connection *</Label>
                  <ConnectionProfileSelect
                    id="judge-connection"
                    category="llm"
                    value={judgeConnection}
                    // A new connection lists different models.
                    onChange={(connection) => {
                      setJudgeConnection(connection);
                      setJudgeModel('');
                    }}
                    placeholder="Select an LLM connection"
                  />
                  <p className="text-xs text-muted-foreground">The judge supports AWS Bedrock and Ollama connections.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="judge-model" className="text-xs font-semibold tracking-wide">Judge model *</Label>
                  <ModelSelect id="judge-model" connection={judgeConnection || undefined} value={judgeModel} onChange={setJudgeModel} />
                  <Input
                    aria-label="Custom judge model id"
                    value={judgeModel}
                    onChange={(e) => setJudgeModel(e.target.value)}
                    placeholder="or type a model id"
                    className="h-8 text-xs"
                    disabled={!judgeConnection}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="judge-guardrail" className="text-xs font-semibold tracking-wide">Judge guardrail profile *</Label>
                  {/* Required: no "None" option, so it can be changed but not cleared. */}
                  <Select value={judgeGuardrail} onValueChange={setJudgeGuardrail}>
                    <SelectTrigger id="judge-guardrail" className="h-9 text-sm">
                      <SelectValue placeholder="Select a guardrail profile" />
                    </SelectTrigger>
                    <SelectContent>
                      {judgeGuardrail && !guardrailNames.includes(judgeGuardrail) && (
                        <SelectItem value={judgeGuardrail} className="text-sm">{judgeGuardrail}</SelectItem>
                      )}
                      {guardrailNames.map((name) => (
                        <SelectItem key={name} value={name} className="text-sm">{name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Pre-filled with the API's own LLM guardrail when it has one.</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                The judge sees only what the guardrail lets through: masked text reaches the judge masked. A question whose
                judge request the guardrail blocks is marked failed and counts as 0.
              </p>
            </div>
          )}
        </SectionCard>

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onBack} className="rounded-lg">
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={isSubmitting || !evaluationType || !datasetFile || (isJudge && !judgeReady)}
            className="gap-1.5 rounded-lg shadow-sm min-w-[130px]"
          >
            {isSubmitting ? 'Starting...' : (
              <>
                <IconRun className="w-3.5 h-3.5" />
                Start Evaluation
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Success Modal */}
      <Dialog open={showSuccessModal} onOpenChange={setShowSuccessModal}>
        <DialogContent className="sm:max-w-[480px] rounded-xl [&>button[aria-label='Close']]:hidden">
          <DialogHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <IconBadge icon={IconSuccess} variant="success" size="md" />
                <DialogTitle className="text-xl font-semibold">Evaluation Started</DialogTitle>
              </div>
              <DialogClose asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Close"
                  className="shrink-0 rounded-lg"
                >
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
          </DialogHeader>
          <div className="space-y-4 px-6 py-4">
            <p className="text-sm text-muted-foreground">Your evaluation run has been started successfully</p>
            <div className="bg-muted/50 border border-border/60 p-4 rounded-lg">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Run ID</p>
              <p className="font-mono text-lg font-semibold text-primary break-all">{runId}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 px-6 py-4 bg-muted/30 border-t border-border">
            <Button size="sm" onClick={() => {
              setShowSuccessModal(false);
              if (runId) onSuccess(runId); else onBack();
            }} className="w-full rounded-lg">
              View Results
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowSuccessModal(false)} className="w-full rounded-lg">
              Run Another Evaluation
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
