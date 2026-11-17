import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { SectionCard } from '@/components/ui/section-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ArrowUpRight, ArrowDownRight, Download } from 'lucide-react';
import { IconArrowLeft, IconChart, IconTrend } from '@/lib/icons';
import { AlertTriangle } from 'lucide-react';
import {
  HEADLINE_METRICS,
  RANKING_METRICS,
  aggregateKeyLabel,
  evaluationTypeLabel,
  formatMetric,
  isNumber,
  readErrorMessage,
} from '../evaluationMetrics';

interface EvaluationComparisonProps {
  compareRunId: string;
  onBack: () => void;
}

export function EvaluationComparison({ compareRunId, onBack }: EvaluationComparisonProps) {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [comparisons, setComparisons] = useState<any[]>([]);
  const [selectedComparisonIdx, setSelectedComparisonIdx] = useState(0);

  const formatPercent = (value: number | null | undefined) => {
    if (value === null || value === undefined) return '0%';
    const num = Number(value);
    if (Number.isNaN(num)) return '0%';
    const percent = num <= 1 ? num * 100 : num;
    return `${Math.round(percent * 10) / 10}%`;
  };

  const formatSignedPercent = (value: number | null | undefined) => {
    if (value === null || value === undefined) return '+0%';
    const num = Number(value);
    if (Number.isNaN(num)) return '+0%';
    const percent = num <= 1 ? num * 100 : num;
    const rounded = Math.round(percent * 10) / 10;
    return `${rounded >= 0 ? '+' : ''}${rounded}%`;
  };

  const formatDateTime = (value?: string | null) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  useEffect(() => {
    const fetchComparison = async () => {
      try {
        setIsLoading(true);
        // Use proxy endpoint to avoid CORS issues
        const apiEndpoint = `/api/evaluation-metrics/evaluation-run/compare?runId=${encodeURIComponent(compareRunId)}`;
        console.log(`[Evaluation Metrics New] Calling API endpoint: ${apiEndpoint}`);
        const response = await fetch(apiEndpoint);

        if (!response.ok) {
          throw new Error(await readErrorMessage(response, `Failed to fetch comparison: ${response.status}`));
        }
        const data = await response.json();
        setComparisons(data.comparisons || []);
      } catch (error) {
        console.error('Error fetching comparison:', error);
        toast({ 
          title: 'Error', 
          description: error instanceof Error ? error.message : 'Failed to load comparison data', 
          variant: 'destructive' 
        });
      } finally {
        setIsLoading(false);
      }
    };

    if (compareRunId) {
      fetchComparison();
    }
  }, [compareRunId, toast]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-72 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (comparisons.length === 0 || !comparisons[selectedComparisonIdx]) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6">
        <EmptyState
          icon={IconChart}
          title="No comparison data"
          description="No comparison data available for this run."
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

  const currentComparison = comparisons[selectedComparisonIdx];
  const metrics1 = currentComparison.metrics_1 || {};
  const metrics2 = currentComparison.metrics_2 || {};
  const info1 = currentComparison.info_1 || {};
  const info2 = currentComparison.info_2 || {};
  const config1 = currentComparison.config_1 || {};
  const config2 = currentComparison.config_2 || {};
  const winners = currentComparison.winners || {};
  // `comparable: false` = the runs must not be compared (different datasets,
  // evaluation types or aggregation rules). Show `reason`, and no winners.
  const comparable = currentComparison.comparable !== false;
  const paired = currentComparison.paired || null;

  const getWinnerBadge = (metric: string) => {
    if (!comparable) return <Badge className="bg-gray-100 text-gray-600 border-gray-200">—</Badge>;
    const winner = winners[metric];
    if (winner === 'tie') return <Badge className="bg-gray-200 text-gray-800 border-gray-300">Tie</Badge>;
    if (winner === currentComparison.run_id_1) return <Badge className="bg-blue-200 text-blue-800 border-blue-300">Run 1</Badge>;
    if (winner === currentComparison.run_id_2) return <Badge className="bg-green-200 text-green-800 border-green-300">Run 2</Badge>;
    return <Badge className="bg-gray-100 text-gray-600 border-gray-200">—</Badge>;
  };

  // Winners are keyed by the aggregate keys: final_avg_* and final_completed_avg_*
  // for each metric, plus the unanswerable pass rate. Ranking keys appear only when
  // a run measured them (cut-offs above top_k are absent).
  const metricRows = [
    ...[...HEADLINE_METRICS, ...RANKING_METRICS].flatMap((m) => [`final_avg_${m.key}`, `final_completed_avg_${m.key}`]),
    'final_no_answer_pass_rate',
  ]
    .filter((key) => key in metrics1 || key in metrics2 || key in winners)
    .map((key) => ({ key, label: aggregateKeyLabel(key) }));
  const pairedMetricLabel = (key: string) =>
    [...HEADLINE_METRICS, ...RANKING_METRICS].find((m) => m.key === key)?.label ?? key;

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="Evaluation Comparison"
        subtitle="Side-by-side metrics comparison of multiple evaluation runs"
        icon={IconTrend}
        iconVariant="primary"
        actions={
          <>
            <Button variant="outline" size="sm" className="gap-1.5 rounded-lg">
              <Download className="w-3.5 h-3.5" />
              Export Report
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 shrink-0 rounded-lg" onClick={onBack}>
              <IconArrowLeft className="w-3.5 h-3.5" />
              Back
            </Button>
          </>
        }
      />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 space-y-4">
      {/* Comparison Selector */}
      {comparisons.length > 1 && (
        <SectionCard
          title="Select Comparison"
          description="Choose which run pair to inspect."
          className="rounded-xl border-border/70"
        >
          <div className="flex gap-2 flex-wrap">
            {comparisons.map((comp, idx) => (
              <button
                key={idx}
                onClick={() => setSelectedComparisonIdx(idx)}
                className={`px-4 py-2 rounded-lg border transition-colors text-left ${
                  selectedComparisonIdx === idx
                    ? 'border-primary bg-primary/5 text-foreground shadow-sm'
                    : 'border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                <div className="font-medium">{comp.info_2?.api_name || 'Run 2'}</div>
                <div className="text-xs text-muted-foreground font-mono">{comp.run_id_2?.slice(0, 8)}...</div>
              </button>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Comparison Header - Run Info */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-xl border-blue-200 bg-blue-50 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Run 1 (Baseline)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Run ID</p>
              <p className="font-mono text-sm text-foreground break-all">{currentComparison.run_id_1}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">API Name</p>
              <p className="text-sm text-foreground">{info1.api_name || '—'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">API Version</p>
              <p className="text-sm text-foreground">v{info1.api_version ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Evaluation Type</p>
              <p className="text-sm text-foreground">{evaluationTypeLabel(info1.evaluation_type)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Questions</p>
              <p className="text-sm text-foreground tabular-nums">
                {metrics1.final_completed_queries ?? '—'} completed · {metrics1.final_failed_queries ?? '—'} failed
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dataset</p>
              <p className="font-mono text-xs text-foreground break-all">{info1.dataset_hash || '—'}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border-green-200 bg-green-50 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Run 2 (Current)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Run ID</p>
              <p className="font-mono text-sm text-foreground break-all">{currentComparison.run_id_2}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">API Name</p>
              <p className="text-sm text-foreground">{info2.api_name || '—'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">API Version</p>
              <p className="text-sm text-foreground">v{info2.api_version ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Evaluation Type</p>
              <p className="text-sm text-foreground">{evaluationTypeLabel(info2.evaluation_type)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Questions</p>
              <p className="text-sm text-foreground tabular-nums">
                {metrics2.final_completed_queries ?? '—'} completed · {metrics2.final_failed_queries ?? '—'} failed
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dataset</p>
              <p className="font-mono text-xs text-foreground break-all">{info2.dataset_hash || '—'}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Not comparable: say why, and name no winners */}
      {!comparable && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">These runs cannot be compared</p>
            <p>{currentComparison.reason || 'The backend marked these runs as not comparable.'}</p>
          </div>
        </div>
      )}

      {/* Metrics Comparison */}
      <SectionCard
        title="Metrics Comparison"
        description="Performance metrics for Run 1 vs Run 2"
        className="rounded-xl border-border/70"
      >
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/60">
              <tr>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Metric</th>
                <th className="text-center py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Run 1 Value</th>
                <th className="text-center py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Run 2 Value</th>
                <th className="text-center py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">Winner</th>
              </tr>
            </thead>
            <tbody>
              {metricRows.map((row) => {
                const value1 = metrics1[row.key];
                const value2 = metrics2[row.key];

                if (value1 === undefined && value2 === undefined) return null;

                const formatValue = (val: any) => formatMetric(val);

                return (
                  <tr key={row.key} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                    <td className="py-3 px-4 font-medium text-foreground">{row.label}</td>
                    <td className="py-3 px-4 text-center text-muted-foreground font-medium tabular-nums">{formatValue(value1)}</td>
                    <td className="py-3 px-4 text-center text-muted-foreground font-medium tabular-nums">{formatValue(value2)}</td>
                    <td className="py-3 px-4 text-center">
                      {getWinnerBadge(row.key)}
                    </td>
                  </tr>
                );
              }).filter(Boolean)}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Per-question (paired) comparison — comparable runs only */}
      {comparable && (paired || currentComparison.paired_reason) && (
        <SectionCard
          title="Question-by-Question Comparison"
          description="The same questions in both runs, compared one by one. Difference = Run 1 minus Run 2."
          className="rounded-xl border-border/70"
        >
          {!paired ? (
            <p className="text-sm text-muted-foreground">{currentComparison.paired_reason}</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {paired.matched_questions} matched question(s)
                {(paired.unmatched?.run_1 || paired.unmatched?.run_2)
                  ? ` · unmatched: ${paired.unmatched?.run_1 ?? 0} in Run 1, ${paired.unmatched?.run_2 ?? 0} in Run 2`
                  : ''}
              </p>
              {paired.warning && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{paired.warning}</span>
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/60">
                    <tr>
                      {['Metric', 'Pairs', 'Run 1 better', 'Run 2 better', 'Ties', 'Mean difference', 'p-value', 'Verdict'].map((h) => (
                        <th key={h} className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-blue-700">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(paired.metrics || {}).map(([key, v]: [string, any]) => (
                      <tr key={key} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                        <td className="py-3 px-4 font-medium text-foreground">{pairedMetricLabel(key)}</td>
                        <td className="py-3 px-4 tabular-nums">{v.pairs}</td>
                        <td className="py-3 px-4 tabular-nums">{v.wins_1}</td>
                        <td className="py-3 px-4 tabular-nums">{v.wins_2}</td>
                        <td className="py-3 px-4 tabular-nums">{v.ties}</td>
                        <td className="py-3 px-4 tabular-nums">
                          {isNumber(v.mean_difference) ? `${v.mean_difference > 0 ? '+' : ''}${Math.round(v.mean_difference * 1000) / 10} pts` : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums">{isNumber(v.p_value) ? v.p_value.toFixed(4) : '—'}</td>
                        <td className="py-3 px-4">
                          {v.significant
                            ? <Badge className="bg-blue-100 text-blue-800 border-blue-200">Likely a real difference</Badge>
                            : <span className="text-xs text-muted-foreground">No clear difference</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">
                "Likely a real difference" means p &lt; 0.05 for that metric. It is a flag, not proof: there is no correction for testing several metrics at once.
              </p>
            </div>
          )}
        </SectionCard>
      )}

      {/* Winners Summary */}
      {comparable && (
      <SectionCard
        title="Performance Winners"
        description="Which run came out ahead on each metric."
        className="rounded-xl border-border/70"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {metricRows.map((row) => {
            const winner = winners[row.key];
            const color = winner === currentComparison.run_id_1 ? 'bg-blue-50 border-blue-200' :
                         winner === currentComparison.run_id_2 ? 'bg-green-50 border-green-200' :
                         'bg-muted/50 border-border/60';
            return (
              <div key={row.key} className={`p-4 rounded-xl border transition-colors ${color}`}>
                <p className="text-sm text-muted-foreground mb-2">{row.label}</p>
                {winner === 'tie' ? (
                  <p className="text-lg font-semibold text-gray-700">Tie</p>
                ) : winner === currentComparison.run_id_1 ? (
                  <p className="text-lg font-semibold text-blue-700">Run 1 Wins</p>
                ) : winner === currentComparison.run_id_2 ? (
                  <p className="text-lg font-semibold text-green-700">Run 2 Wins</p>
                ) : (
                  <p className="text-lg font-semibold text-gray-700">—</p>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>
      )}

      {/* Configuration Comparison */}
      {config1 && config2 && (
        <SectionCard
          title="Configuration Differences"
          description="Key configuration parameters for each run"
          className="rounded-xl border-border/70"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Run 1 Config</h3>
              <div className="space-y-2 text-sm">
                {Object.entries(config1)
                  .filter(([key]) => !['name', 'pipeline_id', 'pipeline_name'].includes(key))
                  .slice(0, 8)
                  .map(([key, value]: any) => (
                    <div key={key} className="flex justify-between gap-4 bg-muted/50 border border-border/60 rounded-lg px-3 py-2">
                      <span className="text-muted-foreground">{key.replace(/_/g, ' ')}:</span>
                      <span className="font-medium text-foreground text-right break-all">{String(value)}</span>
                    </div>
                  ))}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">Run 2 Config</h3>
              <div className="space-y-2 text-sm">
                {Object.entries(config2)
                  .filter(([key]) => !['name', 'pipeline_id', 'pipeline_name'].includes(key))
                  .slice(0, 8)
                  .map(([key, value]: any) => (
                    <div key={key} className="flex justify-between gap-4 bg-muted/50 border border-border/60 rounded-lg px-3 py-2">
                      <span className="text-muted-foreground">{key.replace(/_/g, ' ')}:</span>
                      <span className="font-medium text-foreground text-right break-all">{String(value)}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </SectionCard>
      )}
      </div>
    </div>
  );
}
