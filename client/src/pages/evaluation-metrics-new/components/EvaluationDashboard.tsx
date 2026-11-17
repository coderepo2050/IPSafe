import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { SectionCard } from '@/components/ui/section-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useActiveApisData } from '@/hooks/useDashboardData';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { IconEvaluation, IconRun, IconReport } from '@/lib/icons';
import { evaluationTypeLabel, formatMetric, isNumber, runAggregate } from '../evaluationMetrics';

interface EvaluationRun {
  id: string;
  date: string;
  type: string;
  /** Headline run averages (`final_avg_*`); null = not applicable / not finalized. */
  precision: number | null;
  recall: number | null;
  mrr: number | null;
  totalQueries: number;
  failedQueries: number;
  status: 'completed' | 'failed' | 'running';
}

interface EvaluationDashboardProps {
  selectedApi: string;
  onApiChange: (api: string) => void;
  onNewEvaluation: (apiName: string, apiVersion?: number) => void;
  onViewDetails: (runId: string) => void;
}

type SortField = 'id' | 'date' | 'type' | 'precision' | 'recall' | 'mrr' | 'totalQueries' | 'status';
type SortDirection = 'asc' | 'desc' | null;

export function EvaluationDashboard({ selectedApi, onApiChange, onNewEvaluation, onViewDetails }: EvaluationDashboardProps) {
  const { toast } = useToast();
  const { data: activeApisResponse, isLoading: isLoadingApis, error: apisError } = useActiveApisData();
  const [evaluations, setEvaluations] = useState<EvaluationRun[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [resizing, setResizing] = useState<{ field: string; startX: number; startWidth: number } | null>(null);

  const apis = React.useMemo(() => {
    const source = activeApisResponse?.data;
    if (!Array.isArray(source)) {
      return [] as Array<{ name: string; version?: number; endpoints: string[] }>;
    }

    const byName = new Map<string, { name: string; version?: number; endpoints: string[] }>();

    source.forEach((api: any) => {
      const name = String(api?.name || '').trim();
      if (!name) return;

      const existing = byName.get(name) || { name, version: undefined, endpoints: [] };

      if (typeof api?.version === 'number') {
        existing.version =
          existing.version == null ? api.version : Math.max(existing.version, api.version);
      }

      const endpoints =
        Array.isArray(api?.endpoints) && api.endpoints.length > 0
          ? api.endpoints
          : [api?.url ? `${api.url}/search` : `/api/${name}/search`];

      endpoints.forEach((endpoint: unknown) => {
        if (typeof endpoint !== 'string') return;
        const normalized = endpoint.trim();
        if (!normalized) return;
        if (!existing.endpoints.includes(normalized)) {
          existing.endpoints.push(normalized);
        }
      });

      byName.set(name, existing);
    });

    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [activeApisResponse]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDirection === 'asc') setSortDirection('desc');
      else if (sortDirection === 'desc') { setSortField(null); setSortDirection(null); }
      else setSortDirection('asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const getSortedEvaluations = () => {
    if (!sortField || !sortDirection) return evaluations;
    return [...evaluations].sort((a, b) => {
      let aVal: any = a[sortField];
      let bVal: any = b[sortField];
      // n/a (null) metrics sort below every measured value.
      if (aVal === null) aVal = -1;
      if (bVal === null) bVal = -1;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
      }
      const aStr = String(aVal || '');
      const bStr = String(bVal || '');
      return sortDirection === 'asc' ? aStr.localeCompare(bStr) : bStr.localeCompare(aStr);
    });
  };

  const handleResizeStart = useCallback((field: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.target as HTMLElement).closest('th');
    const startWidth = th?.offsetWidth || 120;
    setResizing({ field, startX: e.clientX, startWidth });
  }, []);

  useEffect(() => {
    if (!resizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      const diff = e.clientX - resizing.startX;
      const newWidth = Math.max(60, resizing.startWidth + diff);
      setColumnWidths(prev => ({ ...prev, [resizing.field]: newWidth }));
    };
    const handleMouseUp = () => setResizing(null);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizing]);

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 ml-1 opacity-40" />;
    if (sortDirection === 'asc') return <ArrowUp className="w-3 h-3 ml-1 text-primary" />;
    return <ArrowDown className="w-3 h-3 ml-1 text-primary" />;
  };

  useEffect(() => {
    if (!apisError) return;
    toast({ title: 'Error', description: 'Failed to load APIs', variant: 'destructive' });
  }, [apisError, toast]);

  // Fetch evaluations when API is selected
  useEffect(() => {
    if (!selectedApi) {
      setEvaluations([]);
      return;
    }

    const fetchEvaluations = async () => {
      try {
        setIsLoading(true);
        // Fetch from evaluation metrics proxy endpoint
        const apiEndpoint = `/api/evaluation-metrics/evaluation-runs?searchApiName=${encodeURIComponent(selectedApi)}`;
        console.log(`[Evaluation Metrics New] Calling API endpoint: ${apiEndpoint}`);
        const response = await fetch(apiEndpoint);
        if (!response.ok) throw new Error('Failed to fetch evaluations');
        const data = await response.json();
        
        // Transform API response to EvaluationRun interface
        const transformedEvals: EvaluationRun[] = (data?.runs || []).map((run: any) => {
          const metrics = runAggregate(run);
          
          // Format date as "2026-02-18 16:39"
          const dateObj = run.completed_at ? new Date(run.completed_at) : new Date();
          const dateStr = dateObj.toLocaleDateString('en-CA') + ' ' + dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
          
          // A completed run with some failed questions is still completed; the
          // failed count is shown beside it (failures count as 0 in the averages).
          const upper = String(run.status || '').toUpperCase();
          const status: EvaluationRun['status'] =
            upper === 'COMPLETED' ? 'completed' : upper === 'FAILED' ? 'failed' : 'running';
          const pick = (key: string) => (isNumber(metrics[key]) ? metrics[key] : null);

          return {
            id: run.run_id,
            date: dateStr,
            type: evaluationTypeLabel(run.type),
            precision: pick('final_avg_precision'),
            recall: pick('final_avg_recall'),
            mrr: pick('final_avg_mrr'),
            totalQueries: run.total_queries ?? 0,
            failedQueries: run.failed_queries ?? 0,
            status,
          };
        });
        
        setEvaluations(transformedEvals);
      } catch (error) {
        console.error('Error fetching evaluations:', error);
        toast({ title: 'Error', description: 'Failed to load evaluations', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    };

    fetchEvaluations();
  }, [selectedApi, toast]);

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { bg: string; text: string; border: string }> = {
      completed: { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-200' },
      failed: { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200' },
      running: { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-200' },
    };
    const config = statusMap[status] || statusMap.running;
    return <Badge className={`${config.bg} ${config.text} ${config.border}`}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
  };

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="API Evaluations"
        subtitle="Monitor, analyze, and optimize your API performance with comprehensive evaluations"
        icon={IconEvaluation}
        iconVariant="primary"
      />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 space-y-4">
        {/* API Selector */}
        <SectionCard
          title="Select API to Evaluate"
          description="Choose a search API to view its evaluation history."
          className="rounded-xl border-border/70"
        >
          <Select value={selectedApi} onValueChange={onApiChange}>
            <SelectTrigger className="h-10 max-w-md rounded-lg text-sm">
              <SelectValue placeholder="Choose an API..." />
            </SelectTrigger>
            <SelectContent>
              {isLoadingApis ? (
                <div className="p-3 space-y-2" aria-busy="true">
                  <Skeleton className="h-7 w-full rounded-md" />
                  <Skeleton className="h-7 w-full rounded-md" />
                  <Skeleton className="h-7 w-full rounded-md" />
                </div>
              ) : apis.length > 0 ? (
                apis.map((api) => (
                  <SelectItem key={api.name} value={api.name}>
                    {api.name}
                  </SelectItem>
                ))
              ) : (
                <div className="p-4 text-sm text-muted-foreground">No APIs available</div>
              )}
            </SelectContent>
          </Select>
          {apisError && (
            <p className="mt-2 text-xs text-destructive">Failed to load active APIs from dashboard data.</p>
          )}
        </SectionCard>

        {/* Evaluations Section */}
        {selectedApi && (
          <SectionCard
            title="Evaluation History"
            description={`Runs recorded for ${selectedApi}`}
            className="rounded-xl border-border/70"
            actions={
              <Button
                size="sm"
                className="gap-1.5 rounded-lg shadow-sm"
                onClick={() => {
                  const selectedApiObj = apis.find((api) => api.name === selectedApi);
                  onNewEvaluation(selectedApi, selectedApiObj?.version);
                }}
              >
                <IconRun className="w-3.5 h-3.5" />
                Run New Evaluation
              </Button>
            }
          >
            {isLoading ? (
              <div className="space-y-2" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-lg" />
                ))}
              </div>
            ) : evaluations.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm table-fixed" style={{ minWidth: '960px' }}>
                  <thead className="border-b bg-muted/60">
                    <tr>
                      {[
                        { field: 'id' as SortField, label: 'Evaluation ID', defaultWidth: 220 },
                        { field: 'date' as SortField, label: 'Date & Time', defaultWidth: 150 },
                        { field: 'type' as SortField, label: 'Type', defaultWidth: 130 },
                        { field: 'precision' as SortField, label: 'Precision', defaultWidth: 95 },
                        { field: 'recall' as SortField, label: 'Recall', defaultWidth: 85 },
                        { field: 'mrr' as SortField, label: 'MRR', defaultWidth: 80 },
                        { field: 'totalQueries' as SortField, label: 'Questions', defaultWidth: 110 },
                        { field: 'status' as SortField, label: 'Status', defaultWidth: 100 },
                      ].map((col) => (
                        <th
                          key={col.field}
                          className="text-left py-3 px-3 text-xs font-semibold uppercase tracking-wide text-blue-700 whitespace-nowrap select-none relative group"
                          style={{ width: columnWidths[col.field] || col.defaultWidth }}
                        >
                          <div
                            className="flex items-center cursor-pointer hover:text-primary transition-colors"
                            onClick={() => handleSort(col.field)}
                          >
                            <span>{col.label}</span>
                            {getSortIcon(col.field)}
                          </div>
                          <div
                            className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-primary/50 transition-colors opacity-0 group-hover:opacity-100"
                            onMouseDown={(e) => handleResizeStart(col.field, e)}
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {getSortedEvaluations().map((eval_) => (
                      <tr key={eval_.id} className="border-b last:border-0 hover:bg-muted/50 cursor-pointer transition-colors" onClick={() => onViewDetails(eval_.id)}>
                        <td className="py-3 px-3 text-foreground font-medium truncate" title={eval_.id}>{eval_.id}</td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{eval_.date}</td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">{eval_.type}</td>
                        <td className="py-3 px-3 text-foreground whitespace-nowrap tabular-nums">{formatMetric(eval_.precision)}</td>
                        <td className="py-3 px-3 text-foreground whitespace-nowrap tabular-nums">{formatMetric(eval_.recall)}</td>
                        <td className="py-3 px-3 text-foreground whitespace-nowrap tabular-nums">{formatMetric(eval_.mrr)}</td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap tabular-nums">
                          {eval_.totalQueries}
                          {eval_.failedQueries > 0 && (
                            <span className="ml-1 text-xs text-red-600">({eval_.failedQueries} failed)</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{getStatusBadge(eval_.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={IconReport}
                title="No evaluations yet"
                description="No evaluations found for this API. Run a new evaluation to see results here."
              />
            )}
          </SectionCard>
        )}
      </div>
    </div>
  );
}
