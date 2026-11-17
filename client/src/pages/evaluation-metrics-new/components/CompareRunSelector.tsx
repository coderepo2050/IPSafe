import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ChevronRight, X } from 'lucide-react';
import { IconReport } from '@/lib/icons';
import { formatMetric, runAggregate } from '../evaluationMetrics';

interface EvaluationRun {
  id: string;
  date: string;
  apiName: string;
  apiVersion: number;
  precision: string;
  mrr: string;
  status: 'success' | 'failed' | 'running';
}

interface CompareRunSelectorProps {
  currentRunId: string;
  apiName: string;
  onSelect: (selectedRunId: string) => void;
  onClose: () => void;
}

export function CompareRunSelector({ currentRunId, apiName, onSelect, onClose }: CompareRunSelectorProps) {
  const { toast } = useToast();
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string>('');

  useEffect(() => {
    const fetchRuns = async () => {
      try {
        setIsLoading(true);
        const apiEndpoint = `/api/evaluation-metrics/evaluation-runs?searchApiName=${encodeURIComponent(apiName)}`;
        console.log(`[Evaluation Metrics New] Calling API endpoint: ${apiEndpoint}`);
        const response = await fetch(apiEndpoint);
        if (!response.ok) throw new Error('Failed to fetch evaluations');
        const data = await response.json();

        // Transform and filter out current run
        const transformedRuns: EvaluationRun[] = (data?.runs || [])
          .filter((run: any) => run.run_id !== currentRunId)
          .map((run: any) => {
            const dateObj = run.completed_at ? new Date(run.completed_at) : new Date();
            const dateStr = dateObj.toLocaleDateString('en-CA') + ' ' + dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

            const upper = String(run.status || '').toUpperCase();
            const status: 'success' | 'failed' | 'running' =
              upper === 'COMPLETED' ? 'success' : upper === 'FAILED' ? 'failed' : 'running';
            const aggregate = runAggregate(run);

            return {
              id: run.run_id,
              date: dateStr,
              apiName: run.search_api_name || run.api_name || apiName,
              apiVersion: run.search_api_version ?? run.api_version ?? 1,
              precision: formatMetric(aggregate.final_avg_precision),
              mrr: formatMetric(aggregate.final_avg_mrr),
              status,
            };
          });

        setRuns(transformedRuns);
      } catch (error) {
        console.error('Error fetching runs:', error);
        toast({ title: 'Error', description: 'Failed to load evaluation runs', variant: 'destructive' });
      } finally {
        setIsLoading(false);
      }
    };

    fetchRuns();
  }, [apiName, currentRunId, toast]);

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { bg: string; text: string; border: string }> = {
      success: { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-200' },
      failed: { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200' },
      running: { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-200' },
    };
    const config = statusMap[status] || statusMap.running;
    return <Badge className={`${config.bg} ${config.text} ${config.border}`}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
  };

  const handleCompare = () => {
    if (!selectedRunId) {
      toast({ title: 'Error', description: 'Please select a run to compare', variant: 'destructive' });
      return;
    }
    onSelect(selectedRunId);
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <Card className="w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col rounded-xl border-border/70 shadow-xl">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border/70 px-6 py-4">
          <CardTitle className="text-base font-semibold">Select Run to Compare</CardTitle>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </CardHeader>

        <CardContent className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : runs.length === 0 ? (
            <EmptyState
              icon={IconReport}
              title="No runs to compare"
              description="No other evaluation runs available for this API."
              className="py-8"
            />
          ) : (
            <div className="space-y-2">
              {runs.map((run) => (
                <div
                  key={run.id}
                  onClick={() => setSelectedRunId(run.id)}
                  className={`p-4 border rounded-xl cursor-pointer transition-all ${
                    selectedRunId === run.id
                      ? 'border-primary bg-primary/5 shadow-sm'
                      : 'border-border/70 hover:border-primary/40 hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex gap-3 items-start">
                        <div className="w-4 h-4 rounded border-2 border-border mt-1 flex-shrink-0 transition-colors" style={selectedRunId === run.id ? { borderColor: '#3b82f6', backgroundColor: '#3b82f6' } : {}} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-semibold text-sm text-foreground truncate">{run.apiName}</p>
                            <Badge variant="outline" className="text-xs">v{run.apiVersion}</Badge>
                          </div>
                          <p className="font-mono text-xs text-muted-foreground mb-2 break-all">{run.id}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span><strong className="font-medium text-foreground">Date:</strong> {run.date}</span>
                            <span><strong className="font-medium text-foreground">Precision:</strong> {run.precision}</span>
                            <span><strong className="font-medium text-foreground">MRR:</strong> {run.mrr}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="ml-4 flex-shrink-0">
                      {getStatusBadge(run.status)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>

        <div className="border-t border-border/70 bg-muted/30 px-6 py-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" className="rounded-lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" className="rounded-lg shadow-sm" onClick={handleCompare} disabled={!selectedRunId || isLoading}>
            Compare
          </Button>
        </div>
      </Card>
    </div>
  );
}
