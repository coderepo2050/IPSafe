import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import {
  HEADLINE_METRICS,
  RANKING_METRICS,
  describeRetrievedResult,
  formatDateTime,
  formatMetric,
  isNumber,
  ndcgBasisNote,
  runStatusClass,
} from '../evaluationMetrics';

/** One question of a run, as mapped from `GET .../run/{id}/queries`. */
export interface QueryDetail {
  id: string;
  question: string;
  status: string;
  referenceAnswer?: string | null;
  expectedDocuments: string[];
  expectedPassages: Array<{ document?: string; text?: string }>;
  retrievedResults: any[];
  /** `query_metrics` — per-question metrics; null values mean "not applicable". */
  metrics: Record<string, any>;
  errorMessage?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface QueryDetailModalProps {
  query: QueryDetail;
  onClose: () => void;
}

const MATCH_BASIS_LABEL: Record<string, string> = {
  passage: 'Expected passages',
  llm_grade: 'LLM judge grades',
  semantic: 'Semantic match to the answer key',
  doc_name: 'Document names only',
};

/** Judge grade 0–3; grade 2 or higher counts as relevant (`judge_relevant_grade`). */
function gradeClass(grade: number, relevantGrade: number): string {
  if (grade >= relevantGrade) return 'bg-green-100 text-green-800 border-green-200';
  if (grade > 0) return 'bg-yellow-100 text-yellow-800 border-yellow-200';
  return 'bg-gray-100 text-gray-700 border-gray-200';
}

export function QueryDetailModal({ query, onClose }: QueryDetailModalProps) {
  const m = query.metrics || {};
  const grades: number[] = Array.isArray(m.judge_grades) ? m.judge_grades : [];
  const relevantGrade = isNumber(m.judge_relevant_grade) ? m.judge_relevant_grade : 2;
  const relevantFlags: boolean[] = Array.isArray(m.relevant_flags) ? m.relevant_flags : [];
  const metricTiles = [...HEADLINE_METRICS, ...RANKING_METRICS].filter((x) => x.key in m);
  const basisNote = ndcgBasisNote(m.ndcg_basis);

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-auto">
      <Card className="w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col my-auto rounded-xl border-border/70 shadow-xl">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border/70 px-6 py-4">
          <CardTitle className="text-base font-semibold">Question Details</CardTitle>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </CardHeader>

        <CardContent className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Question */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Question</h3>
            <p className="text-sm text-muted-foreground p-3 bg-muted/50 rounded-lg border border-border/60">{query.question}</p>
          </div>

          {/* Status & how it was scored */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Status</p>
              <Badge className={runStatusClass(query.status)}>{query.status}</Badge>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Scored by</p>
              <p className="text-sm font-medium text-foreground">
                {m.no_answer ? 'Unanswerable question' : MATCH_BASIS_LABEL[m.match_basis] || m.match_basis || '—'}
              </p>
            </div>
            {m.recall_basis && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Recall basis</p>
                <p className="text-sm font-medium text-foreground">{String(m.recall_basis).replace(/_/g, ' ')}</p>
              </div>
            )}
            {isNumber(m.judge_calls) && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Judge calls</p>
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {m.judge_calls}{m.judge_model ? ` · ${m.judge_model}` : ''}
                </p>
              </div>
            )}
          </div>

          {/* Unanswerable verdict */}
          {m.no_answer && (
            <div className={`rounded-lg border p-3 text-sm ${m.no_answer_passed === false ? 'bg-red-50 border-red-200 text-red-800' : 'bg-green-50 border-green-200 text-green-800'}`}>
              The documents cannot answer this question.{' '}
              {m.no_answer_passed === true && 'Passed: no relevant chunk was returned.'}
              {m.no_answer_passed === false && 'Failed: the API returned chunks graded relevant.'}
              {m.no_answer_passed === undefined && 'Decided at run level from the median best score.'}
              {' '}Ranking metrics do not apply.
            </div>
          )}

          {/* Answer key */}
          {(query.referenceAnswer || query.expectedDocuments.length > 0 || query.expectedPassages.length > 0) && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Answer Key</h3>
              {query.expectedPassages.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Expected passages
                    {isNumber(m.passage_min_coverage) && ` — a returned chunk matches when it covers at least ${Math.round(m.passage_min_coverage * 100)}% of a passage's words`}
                  </p>
                  {query.expectedPassages.map((p, i) => (
                    <div key={i} className="p-3 bg-blue-50 rounded-lg border border-blue-200">
                      <p className="text-xs font-semibold text-blue-900 mb-1">{p.document || '—'}</p>
                      <p className="text-sm text-blue-900 whitespace-pre-wrap">{p.text}</p>
                    </div>
                  ))}
                </div>
              )}
              {query.referenceAnswer && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Reference answer</p>
                  <p className="text-sm text-muted-foreground p-3 bg-blue-50 rounded-lg border border-blue-200">{query.referenceAnswer}</p>
                </div>
              )}
              {query.expectedDocuments.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Expected documents:</span> {query.expectedDocuments.join(', ')}
                </p>
              )}
            </div>
          )}

          {/* Retrieved Results, with the judge grade beside each chunk */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Returned Chunks ({query.retrievedResults.length})</h3>
            {grades.length > 0 && (
              <p className="text-xs text-muted-foreground">Judge grade 0–3 per chunk; {relevantGrade} or higher counts as relevant.</p>
            )}
            <div className="space-y-3">
              {query.retrievedResults.map((raw, idx) => {
                const r = describeRetrievedResult(raw);
                const grade = grades[idx];
                const relevant = relevantFlags[idx];
                return (
                  <div key={r.chunkId || idx} className="border border-border/70 rounded-xl p-4">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                          <Badge className="bg-blue-100 text-blue-800 border-blue-200">#{idx + 1}</Badge>
                          <span className="text-sm font-semibold text-foreground truncate">{r.documentName}</span>
                          {isNumber(grade) && (
                            <Badge className={gradeClass(grade, relevantGrade)}>Grade {grade}</Badge>
                          )}
                          {relevant === true && <Badge variant="outline" className="text-green-700 border-green-300">relevant</Badge>}
                        </div>
                        <p className="text-muted-foreground text-xs whitespace-pre-wrap line-clamp-6">{r.text || '—'}</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-lg font-semibold tabular-nums text-primary">{isNumber(r.score) ? r.score.toFixed(3) : '—'}</p>
                        <p className="text-xs text-muted-foreground">Search score</p>
                      </div>
                    </div>
                    {r.chunkId && <p className="text-xs text-muted-foreground font-mono break-all">Chunk: {r.chunkId}</p>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Metrics — null means "not applicable" */}
          {metricTiles.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Retrieval Metrics</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {metricTiles.map((x) => (
                  <div key={x.key} className="bg-muted/50 p-3 rounded-lg border border-border/60">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">{x.label}</p>
                    <p className="text-sm font-semibold tabular-nums text-foreground">{formatMetric(m[x.key])}</p>
                  </div>
                ))}
              </div>
              {basisNote && <p className="text-xs text-muted-foreground">nDCG basis: {basisNote}</p>}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {isNumber(m.retrieved_count) && <span>Returned: {m.retrieved_count}</span>}
                {isNumber(m.expected_item_count) && <span>Expected items: {m.expected_item_count}</span>}
                {isNumber(m.expected_passage_count) && <span>Expected passages: {m.expected_passage_count}</span>}
                {isNumber(m.best_score) && <span>Best score: {m.best_score.toFixed(3)}</span>}
                {isNumber(m.payload_max_length) && <span>Payload max length: {m.payload_max_length}</span>}
              </div>
            </div>
          )}

          {/* Error Message */}
          {query.errorMessage && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-xs text-red-600 uppercase tracking-wide font-semibold mb-1">Error</p>
              <p className="text-sm text-red-700">{query.errorMessage}</p>
            </div>
          )}

          {/* Timestamps */}
          <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground bg-muted/50 p-3 rounded-lg border border-border/60">
            <div>
              <p className="font-semibold text-foreground">Created</p>
              <p>{formatDateTime(query.createdAt)}</p>
            </div>
            <div>
              <p className="font-semibold text-foreground">Updated</p>
              <p>{formatDateTime(query.updatedAt)}</p>
            </div>
          </div>
        </CardContent>

        <div className="border-t border-border/70 bg-muted/30 px-6 py-4 flex justify-end">
          <Button size="sm" className="rounded-lg" onClick={onClose}>Close</Button>
        </div>
      </Card>
    </div>
  );
}
