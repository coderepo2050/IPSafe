import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { IconBadge } from '@/components/ui/icon-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import {
  IconArrowLeft,
  IconLineChart,
  IconTarget,
  IconChart,
  IconTrend,
  IconClock,
  IconSuccess,
  IconSearch,
} from '@/lib/icons';
import { QueryDetailModal, type QueryDetail } from './QueryDetailModal';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  HEADLINE_METRICS,
  RANKING_METRICS,
  evaluationTypeLabel,
  formatDateTime,
  formatMetric,
  formatSeconds,
  isJudgeRun,
  isNumber,
  isRunFinished,
  parseMaybeJson,
  readErrorMessage,
  judgeSummary,
  runAggregate,
  runJudge,
  runStatusClass,
} from '../evaluationMetrics';

interface EvaluationResultsProps {
  runId: string;
  onBack: () => void;
}

type StatusFilter = 'all' | 'COMPLETED' | 'FAILED' | 'PENDING';

/** One row of `GET .../run/{id}/queries`. */
function mapQuery(query: any): QueryDetail {
  return {
    id: query.query_id,
    question: query.question || '—',
    status: String(query.status || 'PENDING').toUpperCase(),
    referenceAnswer: query.reference_answer || null,
    expectedDocuments: parseMaybeJson<string[]>(query.expected_documents) || [],
    expectedPassages: parseMaybeJson<Array<{ document?: string; text?: string }>>(query.expected_passages) || [],
    retrievedResults: parseMaybeJson<any[]>(query.retrieved_results) || [],
    metrics: parseMaybeJson<Record<string, any>>(query.query_metrics) || {},
    errorMessage: query.error_message || null,
    createdAt: query.created_at || null,
    updatedAt: query.updated_at || null,
  };
}

async function loadRun(runId: string) {
  const id = encodeURIComponent(runId);
  const [summaryResponse, queriesResponse, runResponse] = await Promise.all([
    fetch(`/api/evaluation-metrics/evaluation-run/summary?runId=${id}`),
    fetch(`/api/evaluation-metrics/evaluation-run/queries?runId=${id}`),
    fetch(`/api/evaluation-metrics/evaluation-run?runId=${id}`),
  ]);
  if (!summaryResponse.ok) throw new Error(await readErrorMessage(summaryResponse, 'Failed to fetch evaluation summary'));
  if (!queriesResponse.ok) throw new Error(await readErrorMessage(queriesResponse, 'Failed to fetch evaluation queries'));
  const summary = await summaryResponse.json();
  const queriesData = await queriesResponse.json();
  const runView = runResponse.ok ? await runResponse.json() : null;
  return { summary, runView, queries: (queriesData?.queries || []).map(mapQuery) as QueryDetail[] };
}

export function EvaluationResults({ runId, onBack }: EvaluationResultsProps) {
  const { toast } = useToast();
  const [queries, setQueries] = useState<QueryDetail[]>([]);
  const [selectedQuery, setSelectedQuery] = useState<QueryDetail | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [runView, setRunView] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false);
  const [lastRefreshTime, setLastRefreshTime] = useState<Date | null>(null);

  useEffect(() => {
    const fetchResults = async () => {
      try {
        setIsLoading(true);
        const data = await loadRun(runId);
        setSummary(data.summary);
        setRunView(data.runView);
        setQueries(data.queries);
        setLastRefreshTime(new Date());
        setIsAutoRefreshing(!isRunFinished(data.summary?.run?.status));
      } catch (error) {
        console.error('Error fetching results:', error);
        toast({
          title: 'Error',
          description: error instanceof Error ? error.message : 'Failed to load evaluation results',
          variant: 'destructive',
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchResults();
  }, [runId, toast]);

  // Auto-refresh every 5 seconds while the evaluation is running.
  useEffect(() => {
    if (!isAutoRefreshing) return;

    const interval = setInterval(async () => {
      try {
        const data = await loadRun(runId);
        setSummary(data.summary);
        setRunView(data.runView);
        setQueries(data.queries);
        setLastRefreshTime(new Date());
        if (isRunFinished(data.summary?.run?.status)) {
          setIsAutoRefreshing(false);
          toast({ title: 'Evaluation Complete', description: 'Refresh stopped', variant: 'default' });
        }
      } catch (error) {
        console.error('Error auto-refreshing results:', error);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [isAutoRefreshing, runId, toast]);

  const run = summary?.run || {};
  const metrics = summary?.metrics || {};
  // Full aggregate from the run view; the summary carries only the headline subset.
  const aggregate: Record<string, any> = { ...(metrics?.aggregated || {}), ...runAggregate(runView) };
  const judge = isJudgeRun(run.evaluation_type || run.type);

  const counts = useMemo(() => ({
    completed: queries.filter((q) => q.status === 'COMPLETED').length,
    failed: queries.filter((q) => q.status === 'FAILED').length,
    pending: queries.filter((q) => q.status !== 'COMPLETED' && q.status !== 'FAILED').length,
  }), [queries]);

  const filteredQueries = useMemo(() => {
    return queries.filter((query) => {
      const matchesSearch = query.question.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'PENDING'
          ? query.status !== 'COMPLETED' && query.status !== 'FAILED'
          : query.status === statusFilter);
      return matchesSearch && matchesStatus;
    });
  }, [queries, searchTerm, statusFilter]);

  // Headline tiles: the all-questions average (failures count as 0), with the
  // completed-only average beside it.
  const headlineIcons = [
    { icon: IconTarget, variant: 'primary' as const },
    { icon: IconTrend, variant: 'success' as const },
    { icon: IconChart, variant: 'secondary' as const },
    { icon: IconSearch, variant: 'warning' as const },
  ];

  // Real run averages only. Unmeasured metrics are left out rather than drawn as 0.
  const metricChartData = [...HEADLINE_METRICS, ...RANKING_METRICS]
    .filter((m) => isNumber(aggregate[`final_avg_${m.key}`]))
    .map((m) => ({
      name: m.label,
      all: Math.round(aggregate[`final_avg_${m.key}`] * 1000) / 10,
      completed: isNumber(aggregate[`final_completed_avg_${m.key}`])
        ? Math.round(aggregate[`final_completed_avg_${m.key}`] * 1000) / 10
        : null,
    }));

  const outcomeBreakdown = [
    { label: 'Completed', value: counts.completed },
    { label: 'Failed', value: counts.failed },
    { label: 'Pending', value: counts.pending },
  ];

  const statusBadge = (status: string) => (
    <Badge className={runStatusClass(status)}>{status}</Badge>
  );

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-80 rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  const done = counts.completed + counts.failed;
  const progress = Math.round((done / Math.max(queries.length, 1)) * 100);

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="Evaluation Results"
        subtitle={`Run ${runId}`}
        icon={IconLineChart}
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
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span><strong className="font-medium text-foreground">API:</strong> {run.api_name || '—'}</span>
          <span><strong className="font-medium text-foreground">Version:</strong> v{run.api_version ?? 1}</span>
          <span><strong className="font-medium text-foreground">Evaluation:</strong> {evaluationTypeLabel(run.evaluation_type || run.type)}</span>
          {runJudge(runView) && (
            <span><strong className="font-medium text-foreground">Judge:</strong> {judgeSummary(runJudge(runView))}</span>
          )}
          <span><strong className="font-medium text-foreground">Completed:</strong> {formatDateTime(run.completed_at)}</span>
        </div>
      </PageHeader>

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 space-y-4">
      {/* Progress Indicator */}
      {isAutoRefreshing && (
        <Card className="rounded-xl bg-blue-50 border-blue-200 shadow-sm">
          <CardContent className="p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-pulse"></div>
                  <span className="text-sm font-semibold text-blue-900">Evaluation in Progress</span>
                </div>
                {lastRefreshTime && (
                  <span className="text-xs text-blue-700">Last updated: {lastRefreshTime.toLocaleTimeString()}</span>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm text-blue-900">
                  <span>Completion Progress</span>
                  <span className="font-semibold">{done} / {queries.length} ({progress}%)</span>
                </div>
                <div className="w-full bg-blue-200 rounded-full h-2 overflow-hidden">
                  <div className="bg-blue-600 h-full transition-all duration-300 ease-out" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 text-center text-xs">
                <div>
                  <p className="font-semibold text-green-700">{counts.completed}</p>
                  <p className="text-green-600">Completed</p>
                </div>
                <div>
                  <p className="font-semibold text-yellow-700">{counts.pending}</p>
                  <p className="text-yellow-600">Pending</p>
                </div>
                <div>
                  <p className="font-semibold text-red-700">{counts.failed}</p>
                  <p className="text-red-600">Failed</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {HEADLINE_METRICS.map((m, i) => (
          <Card key={m.key} className="rounded-xl border-border/70 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex items-center gap-3">
              <IconBadge icon={headlineIcons[i].icon} variant={headlineIcons[i].variant} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{m.label}</p>
                <p className="text-xl font-semibold tabular-nums text-foreground">{formatMetric(aggregate[`final_avg_${m.key}`])}</p>
                <p className="text-xs text-muted-foreground tabular-nums">Completed only: {formatMetric(aggregate[`final_completed_avg_${m.key}`])}</p>
              </div>
            </CardContent>
          </Card>
        ))}
        <Card className="rounded-xl border-border/70 shadow-sm">
          <CardContent className="p-4 flex items-center gap-3">
            <IconBadge icon={IconSuccess} variant="success" size="md" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Questions</p>
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {aggregate.final_completed_queries ?? counts.completed} / {aggregate.final_total_queries ?? queries.length}
              </p>
              <p className={`text-xs tabular-nums ${(aggregate.final_failed_queries ?? counts.failed) > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
                completed · {aggregate.final_failed_queries ?? counts.failed} failed (counted as 0)
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border/70 shadow-sm">
          <CardContent className="p-4 flex items-center gap-3">
            <IconBadge icon={IconClock} variant="muted" size="md" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {judge ? 'Judge LLM calls' : 'Avg response time'}
              </p>
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {judge
                  ? (aggregate.final_judge_calls ?? '—')
                  : formatSeconds(aggregate.final_avg_response_time_seconds ?? metrics.avg_response_time_seconds)}
              </p>
              {judge && (
                <p className="text-xs text-muted-foreground">Each call costs money. Avg response {formatSeconds(aggregate.final_avg_response_time_seconds)}</p>
              )}
              {judge && (aggregate.final_judge_blocked_requests ?? 0) > 0 && (
                <p className="text-xs text-red-600">{aggregate.final_judge_blocked_requests} blocked by the guardrail (failed, counted as 0)</p>
              )}
            </div>
          </CardContent>
        </Card>
        {(aggregate.final_no_answer_queries ?? 0) > 0 && (
          <Card className="rounded-xl border-border/70 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <IconBadge icon={IconTarget} variant="secondary" size="md" />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Unanswerable pass rate</p>
                <p className="text-xl font-semibold tabular-nums text-foreground">{formatMetric(aggregate.final_no_answer_pass_rate)}</p>
                <p className="text-xs text-muted-foreground">
                  {aggregate.final_no_answer_passed ?? 0} of {aggregate.final_no_answer_queries} passed
                  {aggregate.final_no_answer_reason ? ` · ${aggregate.final_no_answer_reason}` : ''}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Charts Grid — measured values only */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="rounded-xl border-border/70 shadow-sm lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Run Averages</CardTitle>
            <p className="text-sm text-muted-foreground">All questions (failures count as 0) vs completed questions only, in %</p>
          </CardHeader>
          <CardContent>
            {metricChartData.length === 0 ? (
              <p className="text-sm text-muted-foreground">No averages yet — they are written when the run finishes.</p>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={metricChartData} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" interval={0} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Bar dataKey="all" fill="#667eea" name="All questions" />
                  <Bar dataKey="completed" fill="#a3b1f5" name="Completed only" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-xl border-border/70 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Question Outcomes</CardTitle>
            <p className="text-sm text-muted-foreground">Completed, failed and pending questions</p>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={outcomeBreakdown} dataKey="value" nameKey="label" cx="50%" cy="50%" outerRadius={90}>
                  {outcomeBreakdown.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={['#10b981', '#ef4444', '#f59e0b'][index]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Query Results */}
      <Card className="rounded-xl border-border/70 shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle className="text-base font-semibold">Questions</CardTitle>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                placeholder="Search questions..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 w-full sm:w-64 rounded-lg text-sm"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="all">All Status</option>
                <option value="COMPLETED">Completed</option>
                <option value="PENDING">Pending</option>
                <option value="FAILED">Failed</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-border/70">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/60">
                <tr>
                  {['#', 'Question', 'Status', 'Precision', 'Recall', 'MRR', 'nDCG', 'Results', 'Actions'].map((h, i) => (
                    <th key={h} className={`${i > 1 ? 'text-center' : 'text-left'} py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredQueries.map((query, idx) => {
                  const m = query.metrics || {};
                  return (
                    <tr key={query.id || idx} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                      <td className="py-3 px-4 text-muted-foreground font-medium tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 text-foreground max-w-xs truncate" title={query.question}>
                        {query.question}
                        {m.no_answer && <Badge variant="outline" className="ml-2 text-[10px]">unanswerable</Badge>}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {statusBadge(query.status)}
                        {/* e.g. "judge request blocked by guardrail profile '<name>'" */}
                        {query.status === 'FAILED' && query.errorMessage && (
                          <p className="mt-1 max-w-[16rem] truncate text-xs text-red-600" title={query.errorMessage}>{query.errorMessage}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatMetric(m.precision)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatMetric(m.recall)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatMetric(m.mrr)}</td>
                      <td className="py-3 px-4 text-center tabular-nums" title={m.ndcg_basis === 'ordering_only' ? 'Ordering only — 1.0 does not mean perfect' : undefined}>
                        {formatMetric(m.ndcg)}
                        {m.ndcg_basis === 'ordering_only' && isNumber(m.ndcg) && <span className="ml-1 text-[10px] text-amber-600">order</span>}
                      </td>
                      <td className="py-3 px-4 text-center text-muted-foreground tabular-nums">{m.retrieved_count ?? query.retrievedResults.length}</td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => setSelectedQuery(query)}
                          className="text-primary hover:text-primary/80 font-medium hover:underline transition-colors"
                        >
                          Details →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredQueries.length === 0 && (
              <EmptyState
                icon={IconSearch}
                title="No matching questions"
                description="No questions match your filters."
                className="py-10"
              />
            )}
          </div>
        </CardContent>
      </Card>

      {/* Query Detail Modal */}
      {selectedQuery && (
        <QueryDetailModal
          query={selectedQuery}
          onClose={() => setSelectedQuery(null)}
        />
      )}
      </div>
    </div>
  );
}
