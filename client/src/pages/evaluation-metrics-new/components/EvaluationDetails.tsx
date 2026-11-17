import React, { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { SectionCard } from '@/components/ui/section-card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconBadge } from '@/components/ui/icon-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Download, RotateCw } from 'lucide-react';
import { IconArrowLeft, IconReport, IconTarget, IconTrend, IconChart, IconSearch } from '@/lib/icons';
import {
  HEADLINE_METRICS,
  RANKING_METRICS,
  evaluationTypeLabel,
  formatDateTime,
  formatMetric,
  formatSeconds,
  isJudgeRun,
  isNumber,
  readErrorMessage,
  runAggregate,
  runJudge,
  runStatusClass,
} from '../evaluationMetrics';


interface EvaluationDetailsProps {
  runId: string;
  onBack: () => void;
  onViewResults: (runId: string) => void;
  onCompare?: (runId: string) => void;
}

const HEADLINE_ICONS = {
  precision: { icon: IconTarget, variant: 'primary' as const },
  recall: { icon: IconTrend, variant: 'success' as const },
  mrr: { icon: IconChart, variant: 'secondary' as const },
  coverage: { icon: IconSearch, variant: 'warning' as const },
};

export function EvaluationDetails({ runId, onBack, onViewResults, onCompare }: EvaluationDetailsProps) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);
  // The run view carries the full aggregate; the summary only the four headlines.
  const [runView, setRunView] = useState<any>(null);
  const [isResuming, setIsResuming] = useState(false);

  const handleCompare = () => {
    if (onCompare) {
      onCompare(runId);
    } else {
      toast({ title: 'Error', description: 'Comparison view not available', variant: 'destructive' });
    }
  };

  const handleResume = async () => {
    setIsResuming(true);
    try {
      const apiEndpoint = `/api/evaluation-metrics/evaluation-run/resume?runId=${encodeURIComponent(runId)}`;
      const response = await fetch(apiEndpoint, { method: 'POST' });
      if (!response.ok) throw new Error(await readErrorMessage(response, 'Failed to resume evaluation run'));
      await response.json();
      toast({ title: 'Resumed', description: 'Evaluation run resumed successfully' });
    } catch (error) {
      console.error('Error resuming evaluation run:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to resume evaluation run',
        variant: 'destructive',
      });
    } finally {
      setIsResuming(false);
    }
  };

  useEffect(() => {
    const fetchDetails = async () => {
      try {
        setIsLoading(true);
        const [summaryResponse, runResponse] = await Promise.all([
          fetch(`/api/evaluation-metrics/evaluation-run/summary?runId=${encodeURIComponent(runId)}`),
          fetch(`/api/evaluation-metrics/evaluation-run?runId=${encodeURIComponent(runId)}`),
        ]);
        if (!summaryResponse.ok) {
          throw new Error(await readErrorMessage(summaryResponse, 'Failed to fetch evaluation details'));
        }
        setSummary(await summaryResponse.json());
        // The run view is optional: without it the headline tiles still render.
        setRunView(runResponse.ok ? await runResponse.json() : null);
      } catch (error) {
        console.error('Error fetching evaluation details:', error);
        toast({
          title: 'Error',
          description: error instanceof Error ? error.message : 'Failed to load evaluation details',
          variant: 'destructive',
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchDetails();
  }, [runId, toast]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-72 rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6">
        <EmptyState
          icon={IconReport}
          title="No evaluation data"
          description="No evaluation data available for this run."
          action={
            <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={onBack}>
              <IconArrowLeft className="w-3.5 h-3.5" />
              Back to Dashboard
            </Button>
          }
        />
      </div>
    );
  }

  const run = summary?.run || {};
  const dataset = summary?.dataset || {};
  const configuration = summary?.configuration || {};
  const rawConfig = configuration.raw_snapshot || {};
  const metrics = summary?.metrics || {};
  // Prefer the run view's full aggregate; fall back to the summary's headline subset.
  const aggregate = { ...(metrics?.aggregated || {}), ...runAggregate(runView) };
  const timeline = summary?.timeline || [];
  const judge = isJudgeRun(run.evaluation_type || run.type);
  const judgeSettings = runJudge(runView);

  const totalQueries = aggregate.final_total_queries ?? dataset.total_queries ?? (run.successful_queries ?? 0) + (run.failed_queries ?? 0);
  const completedQueries = aggregate.final_completed_queries ?? run.successful_queries;
  const failedQueries = aggregate.final_failed_queries ?? run.failed_queries;
  const measured: Record<string, number> = aggregate.final_measured_queries || {};
  const rankingRows = RANKING_METRICS.filter(
    (m) => `final_avg_${m.key}` in aggregate || `final_completed_avg_${m.key}` in aggregate,
  );
  const noAnswerQueries = aggregate.final_no_answer_queries ?? 0;

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="Evaluation Details"
        subtitle={`Run ${runId}`}
        icon={IconReport}
        iconVariant="primary"
        actions={
          <>
            <Badge className={runStatusClass(run.status)}>{run.status || 'PENDING'}</Badge>
            <Button variant="outline" size="sm" className="gap-1.5 shrink-0 rounded-lg" onClick={onBack}>
              <IconArrowLeft className="w-3.5 h-3.5" />
              Back
            </Button>
          </>
        }
      />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 space-y-4">
        {/* Info Grid - Plain Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'API Name', value: run.api_name || '—' },
            { label: 'API Version', value: `v${run.api_version ?? 1}` },
            { label: 'Evaluation Type', value: evaluationTypeLabel(run.evaluation_type || run.type) },
            { label: 'Date & Time', value: formatDateTime(run.completed_at || run.started_at) },
            ...(judgeSettings
              ? [
                  { label: 'Judge connection', value: judgeSettings.connection_profile || '—' },
                  { label: 'Judge model', value: judgeSettings.model || '—' },
                  { label: 'Judge guardrail', value: judgeSettings.guardrail_profile || '—' },
                ]
              : []),
          ].map((item) => (
            <Card key={item.label} className="rounded-xl border-border/70 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">{item.label}</p>
                <p className="text-sm font-semibold text-foreground truncate" title={String(item.value)}>{item.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Headline averages. Failed questions count as 0 here, so the completed-only
            average is shown beside each one. null = not applicable → "n/a". */}
        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {HEADLINE_METRICS.map((m) => {
            const { icon, variant } = HEADLINE_ICONS[m.key];
            const completedOnly = aggregate[`final_completed_avg_${m.key}`];
            return (
              <Card key={m.key} className="rounded-xl border-border/70 shadow-sm hover:shadow-md transition-shadow">
                <CardContent className="p-4 flex items-center gap-3">
                  <IconBadge icon={icon} variant={variant} size="md" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{m.label}</p>
                    <p className="text-xl font-semibold tabular-nums text-foreground">{formatMetric(aggregate[`final_avg_${m.key}`])}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Completed only: {formatMetric(completedOnly)}
                      {isNumber(measured[m.key]) && <> · over {measured[m.key]} question(s)</>}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          Headline averages count a failed question as 0. "n/a" means the metric does not apply (for example recall without an answer key).
        </p>

        {/* Run counts and cost-relevant figures */}
        <SectionCard
          title="Run Overview"
          description="Questions, timing and, for judge runs, LLM calls."
          className="rounded-xl border-border/70"
        >
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              { label: 'Questions', value: totalQueries ?? '—' },
              { label: 'Completed', value: completedQueries ?? '—' },
              { label: 'Failed', value: failedQueries ?? '—', danger: (failedQueries ?? 0) > 0 },
              { label: 'Avg response time', value: formatSeconds(aggregate.final_avg_response_time_seconds ?? metrics.avg_response_time_seconds) },
              ...(judge ? [{ label: 'Judge LLM calls', value: aggregate.final_judge_calls ?? '—' }] : []),
              // Questions whose judge request the guardrail blocked — failed, counted as 0.
              ...(judge && aggregate.final_judge_blocked_requests !== undefined
                ? [{ label: 'Blocked by guardrail', value: aggregate.final_judge_blocked_requests ?? 0, danger: (aggregate.final_judge_blocked_requests ?? 0) > 0 }]
                : []),
            ].map((item: any) => (
              <div key={item.label} className="bg-muted/50 border border-border/60 p-4 rounded-xl">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">{item.label}</p>
                <p className={`text-2xl font-semibold tabular-nums ${item.danger ? 'text-red-600' : 'text-foreground'}`}>{item.value}</p>
              </div>
            ))}
          </div>
          {noAnswerQueries > 0 && (
            <div className="mt-4 bg-muted/50 border border-border/60 p-4 rounded-xl">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Unanswerable questions</p>
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {formatMetric(aggregate.final_no_answer_pass_rate)}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  pass rate ({aggregate.final_no_answer_passed ?? 0} of {noAnswerQueries} passed)
                </span>
              </p>
              {aggregate.final_no_answer_reason && (
                <p className="text-xs text-muted-foreground mt-1">{aggregate.final_no_answer_reason}</p>
              )}
            </div>
          )}
        </SectionCard>

        {/* Ranking metrics — only cut-offs up to the API's top_k are present */}
        {rankingRows.length > 0 && (
          <SectionCard
            title="Ranking Metrics"
            description="How well the right chunks rank. Cut-offs above the API's top_k are not measured."
            className="rounded-xl border-border/70"
          >
            <div className="overflow-x-auto rounded-lg border border-border/70">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/60">
                  <tr>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Metric</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">All questions</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Completed only</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Measured over</th>
                  </tr>
                </thead>
                <tbody>
                  {rankingRows.map((m) => (
                    <tr key={m.key} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                      <td className="py-3 px-4 font-medium text-foreground">{m.label}</td>
                      <td className="py-3 px-4 text-muted-foreground tabular-nums">{formatMetric(aggregate[`final_avg_${m.key}`])}</td>
                      <td className="py-3 px-4 text-muted-foreground tabular-nums">{formatMetric(aggregate[`final_completed_avg_${m.key}`])}</td>
                      <td className="py-3 px-4 text-muted-foreground tabular-nums">{isNumber(measured[m.key]) ? `${measured[m.key]} question(s)` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {judge && rankingRows.some((m) => m.key === 'ndcg') && (
              <p className="text-xs text-muted-foreground mt-2">
                In a judge run without an answer key, nDCG only says whether chunks came back in grade order; 1.0 does not mean "perfect". The Results view shows each question's basis.
              </p>
            )}
          </SectionCard>
        )}

        {/* Configuration Details */}
        <SectionCard
          title="Configuration Details"
          description="Snapshot of the API configuration used for this run."
          className="rounded-xl border-border/70"
        >
          <div className="space-y-3">
            {[
              { label: 'Evaluation Type', value: evaluationTypeLabel(run.evaluation_type || run.type) },
              { label: 'Pipeline Name', value: rawConfig.pipeline_name },
              { label: 'Embedding Model', value: configuration.embedding_model },
              { label: 'Retrieval Mode', value: configuration.retrieval_mode },
              { label: 'Top K', value: configuration.top_k },
              { label: 'Alpha', value: configuration.alpha },
              { label: 'Score Threshold', value: rawConfig.score_threshold },
            ].map((item) => (
              <div key={item.label} className="flex justify-between items-center gap-4 bg-muted/50 border border-border/60 px-4 py-3 rounded-lg">
                <span className="text-sm font-medium text-muted-foreground">{item.label}</span>
                <code className="text-primary font-mono text-sm break-all text-right">{item.value ?? '—'}</code>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Dataset Information */}
        <SectionCard
          title="Dataset Information"
          description="The dataset this run was evaluated against."
          className="rounded-xl border-border/70"
          contentClassName="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="bg-muted/50 border border-border/60 p-4 rounded-lg">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Dataset</p>
            <p className="text-sm font-medium text-foreground break-all">{dataset.name || '—'}</p>
          </div>
          <div className="bg-muted/50 border border-border/60 p-4 rounded-lg">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Total Questions</p>
            <p className="text-lg font-semibold tabular-nums text-foreground">{totalQueries}</p>
          </div>
          <div className="bg-muted/50 border border-border/60 p-4 rounded-lg">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Completed Rate</p>
            <p className="text-lg font-semibold tabular-nums text-foreground">{formatMetric(metrics.success_rate)}</p>
          </div>
        </SectionCard>

        {/* Execution Timeline */}
        <SectionCard
          title="Execution Timeline"
          description="Lifecycle events recorded for this run."
          className="rounded-xl border-border/70"
        >
          <div className="space-y-3">
            {timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">No timeline events available</p>
            ) : (
              timeline.map((event: any, index: number) => (
                <div key={`${event.timestamp}-${index}`} className="flex items-start gap-4">
                  <div className="w-36 shrink-0 text-sm text-muted-foreground">{formatDateTime(event.timestamp)}</div>
                  <div className="text-sm text-foreground">{event.event}</div>
                </div>
              ))
            )}
          </div>
        </SectionCard>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onViewResults(runId)} className="gap-1.5 rounded-lg shadow-sm">
            <Download className="w-3.5 h-3.5" />
            View Full Report
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={handleCompare}>
            Compare Runs
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={handleResume} disabled={isResuming}>
            <RotateCw className="w-3.5 h-3.5" />
            {isResuming ? 'Resuming...' : 'Resume Run'}
          </Button>
        </div>
      </div>
    </div>
  );
}
