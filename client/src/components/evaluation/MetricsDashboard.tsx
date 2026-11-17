import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';

interface MetricValue {
  value: number | string;
  label: string;
  color?: 'green' | 'blue' | 'yellow' | 'red';
}

interface QueryResult {
  query: string;
  precision_at_1?: number;
  precision_at_3?: number;
  precision_at_5?: number;
  recall_at_1?: number;
  recall_at_3?: number;
  recall_at_5?: number;
  f1_at_1?: number;
  f1_at_3?: number;
  f1_at_5?: number;
  relevance_rate?: number;
  mrr?: number;
  semantic_similarity?: number;
  word_overlap?: number;
  answer_match_score?: number;
  answer_quality?: string;
  answer_quality_score?: number;
  retrieved_documents: string[];
  expected_documents: string[];
}

interface AggregatedMetrics {
  success_rate?: number;
  total_queries?: number;
  successful_queries?: number;
  relevance_rate?: number;
  precision?: Record<string, number>;
  recall?: Record<string, number>;
  f1?: Record<string, number>;
  mrr?: number;
  coverage?: number;
  semantic_similarity?: number;
  word_overlap?: number;
  answer_match_score?: number;
  answer_quality_distribution?: Record<string, number>;
}

interface MetricsDashboardProps {
  responseJson: any;  // More flexible to handle different response structures
}

// Helper to get color based on score
const getScoreColor = (score: number): 'green' | 'blue' | 'yellow' | 'red' => {
  if (score >= 0.8) return 'green'; // Excellent
  if (score >= 0.6) return 'blue'; // Good
  if (score >= 0.4) return 'yellow'; // Fair
  return 'red'; // Poor
};

const getColorClass = (color: 'green' | 'blue' | 'yellow' | 'red'): string => {
  const colors = {
    green: 'bg-green-50 border-green-200 text-green-900',
    blue: 'bg-blue-50 border-blue-200 text-blue-900',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-900',
    red: 'bg-red-50 border-red-200 text-red-900',
  };
  return colors[color];
};

const getColorText = (color: 'green' | 'blue' | 'yellow' | 'red'): string => {
  const colors = {
    green: 'text-green-600',
    blue: 'text-blue-600',
    yellow: 'text-yellow-600',
    red: 'text-red-600',
  };
  return colors[color];
};

const getColorBg = (color: 'green' | 'blue' | 'yellow' | 'red'): string => {
  const colors = {
    green: 'bg-green-100',
    blue: 'bg-blue-100',
    yellow: 'bg-yellow-100',
    red: 'bg-red-100',
  };
  return colors[color];
};

// Percentage Ring Component
const PercentageRing: React.FC<{ percentage: number; label: string; color: 'green' | 'blue' | 'yellow' | 'red' }> = ({
  percentage,
  label,
  color,
}) => {
  const circumference = 2 * Math.PI * 45;
  const offset = circumference - (percentage / 100) * circumference;

  const colors = {
    green: '#10B981',
    blue: '#3B82F6',
    yellow: '#F59E0B',
    red: '#EF4444',
  };

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-24 h-24">
        <svg width={110} height={110} viewBox="0 0 110 110" style={{ transform: 'rotate(-90deg)' }}>
          {/* Background circle */}
          <circle cx="55" cy="55" r="45" fill="none" stroke="#E5E7EB" strokeWidth="8" />
          {/* Progress circle */}
          <circle
            cx="55"
            cy="55"
            r="45"
            fill="none"
            stroke={colors[color]}
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center flex-col">
          <span className={`text-2xl font-bold ${getColorText(color)}`}>{Math.round(percentage)}%</span>
        </div>
      </div>
      <p className="text-sm font-medium text-gray-700 mt-3 text-center">{label}</p>
    </div>
  );
};

// Progress Bar Component
const ProgressBar: React.FC<{ value: number; label: string; color: 'green' | 'blue' | 'yellow' | 'red' }> = ({
  value,
  label,
  color,
}) => {
  const percentage = Math.min(100, Math.max(0, value * 100));
  const colors = {
    green: 'bg-green-500',
    blue: 'bg-blue-500',
    yellow: 'bg-yellow-500',
    red: 'bg-red-500',
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex-1">
        <div className="flex justify-between mb-1">
          <span className="text-sm font-medium text-gray-700">{label}</span>
          <span className="text-sm font-semibold text-gray-900">{(value * 100).toFixed(1)}%</span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div className={`${colors[color]} h-2 rounded-full transition-all`} style={{ width: `${percentage}%` }} />
        </div>
      </div>
    </div>
  );
};

// Interpretation Badge
const InterpretationBadge: React.FC<{ score: number }> = ({ score }) => {
  const badges = {
    green: { text: 'Excellent', bg: 'bg-green-100', fg: 'text-green-700' },
    blue: { text: 'Good', bg: 'bg-blue-100', fg: 'text-blue-700' },
    yellow: { text: 'Fair', bg: 'bg-yellow-100', fg: 'text-yellow-700' },
    red: { text: 'Poor', bg: 'bg-red-100', fg: 'text-red-700' },
  };
  const color = getScoreColor(score);
  const badge = badges[color];
  return <Badge className={`${badge.bg} ${badge.fg} border-0`}>{badge.text}</Badge>;
};

export const MetricsDashboard: React.FC<MetricsDashboardProps> = ({ responseJson }) => {
  const [expandedQuery, setExpandedQuery] = React.useState<number | null>(null);

  // Handle both direct and nested response structures
  let aggregatedMetrics = responseJson.aggregated_metrics || {};
  let individualResults = responseJson.individual_results || [];

  // Check if response is nested under a 'data' or 'result' key
  if (!aggregatedMetrics.success_rate && !aggregatedMetrics.relevance_rate && responseJson.data) {
    aggregatedMetrics = responseJson.data.aggregated_metrics || {};
    individualResults = responseJson.data.individual_results || [];
  }
  
  // Fallback: if still empty, try direct properties
  if (!aggregatedMetrics.success_rate && responseJson.success_rate) {
    aggregatedMetrics = responseJson as any;
  }

  // Calculate percentages - handle both 0-1 and 0-100 formats
  const successRate = Math.abs((aggregatedMetrics.success_rate || 0)) > 1 
    ? (aggregatedMetrics.success_rate || 0)
    : ((aggregatedMetrics.success_rate || 0) * 100);
  
  const relevanceRate = Math.abs((aggregatedMetrics.relevance_rate || 0)) > 1 
    ? (aggregatedMetrics.relevance_rate || 0)
    : ((aggregatedMetrics.relevance_rate || 0) * 100);
  
  const coverage = Math.abs((aggregatedMetrics.coverage || 0)) > 1 
    ? (aggregatedMetrics.coverage || 0)
    : ((aggregatedMetrics.coverage || 0) * 100);
  
  const avgPrecisionAt1 = aggregatedMetrics.precision?.['1'] || 0;
  const mrrValue = aggregatedMetrics.mrr || 0;

  const qualityDistribution = aggregatedMetrics.answer_quality_distribution || {};

  return (
    <div className="space-y-6">
      {/* Header with metadata */}
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-2xl font-bold">Evaluation Results Dashboard</h2>
          <p className="text-sm text-gray-500 mt-1">
            {aggregatedMetrics.total_queries && `${aggregatedMetrics.total_queries} queries evaluated`}
          </p>
        </div>
        <div className="flex gap-4 text-sm text-gray-600">
          {responseJson.timestamp && <div>{new Date(responseJson.timestamp).toLocaleDateString()}</div>}
          {responseJson.threshold && <div>Threshold: {responseJson.threshold}</div>}
        </div>
      </div>

      {/* Main Metrics Grid */}
      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Key Performance Indicators</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {successRate >= 0 && (
              <div className="flex justify-center">
                <PercentageRing
                  percentage={successRate}
                  label="Success Rate"
                  color={getScoreColor(successRate / 100)}
                />
              </div>
            )}
            {relevanceRate >= 0 && (
              <div className="flex justify-center">
                <PercentageRing
                  percentage={relevanceRate}
                  label="Relevance Rate"
                  color={getScoreColor(relevanceRate / 100)}
                />
              </div>
            )}
            {coverage >= 0 && (
              <div className="flex justify-center">
                <PercentageRing percentage={coverage} label="Document Coverage" color={getScoreColor(coverage / 100)} />
              </div>
            )}
            {avgPrecisionAt1 >= 0 && (
              <div className="flex justify-center">
                <PercentageRing
                  percentage={avgPrecisionAt1 * 100}
                  label="Precision@1"
                  color={getScoreColor(avgPrecisionAt1)}
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Detailed Metrics */}
      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Detailed Metrics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {aggregatedMetrics.precision?.['3'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.precision['3']} label="Precision@3" color={getScoreColor(aggregatedMetrics.precision['3'])} />
          )}
          {aggregatedMetrics.precision?.['5'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.precision['5']} label="Precision@5" color={getScoreColor(aggregatedMetrics.precision['5'])} />
          )}
          {aggregatedMetrics.recall?.['1'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.recall['1']} label="Recall@1" color={getScoreColor(aggregatedMetrics.recall['1'])} />
          )}
          {aggregatedMetrics.recall?.['3'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.recall['3']} label="Recall@3" color={getScoreColor(aggregatedMetrics.recall['3'])} />
          )}
          {aggregatedMetrics.recall?.['5'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.recall['5']} label="Recall@5" color={getScoreColor(aggregatedMetrics.recall['5'])} />
          )}
          {aggregatedMetrics.f1?.['1'] !== undefined && (
            <ProgressBar value={aggregatedMetrics.f1['1']} label="F1@1" color={getScoreColor(aggregatedMetrics.f1['1'])} />
          )}
          {mrrValue > 0 && (
            <ProgressBar value={Math.min(mrrValue, 1)} label={`MRR: ${mrrValue.toFixed(3)}`} color={getScoreColor(Math.min(mrrValue, 1))} />
          )}
          {aggregatedMetrics.semantic_similarity !== undefined && (
            <ProgressBar value={aggregatedMetrics.semantic_similarity} label="Semantic Similarity" color={getScoreColor(aggregatedMetrics.semantic_similarity)} />
          )}
          {aggregatedMetrics.word_overlap !== undefined && (
            <ProgressBar value={aggregatedMetrics.word_overlap} label="Word Overlap" color={getScoreColor(aggregatedMetrics.word_overlap)} />
          )}
          {aggregatedMetrics.answer_match_score !== undefined && (
            <ProgressBar value={aggregatedMetrics.answer_match_score} label="Answer Match Score" color={getScoreColor(aggregatedMetrics.answer_match_score)} />
          )}
        </CardContent>
      </Card>

      {/* Quality Distribution */}
      {Object.keys(qualityDistribution).length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Answer Quality Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {Object.entries(qualityDistribution).map(([quality, count]) => (
                <div key={quality} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <span className="font-medium text-gray-700">{quality}</span>
                  <div className="flex items-center gap-3">
                    <div className="w-32 bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full ${getColorBg(getScoreColor((count as any) / 100))}`}
                        style={{ width: `${Math.min(((count as any) / (aggregatedMetrics.total_queries || 1)) * 100, 100)}%` }}
                      />
                    </div>
                    <span className="text-sm font-semibold text-gray-900 w-12 text-right">{String(count)}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Individual Query Results */}
      {individualResults.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Query-by-Query Results</CardTitle>
            <p className="text-sm text-gray-500 mt-2">{individualResults.length} queries analyzed</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {individualResults.map((result: any, idx: number) => (
              <div
                key={idx}
                className="border border-gray-200 rounded-lg overflow-hidden hover:border-gray-300 transition-colors"
              >
                {/* Query Header */}
                <button
                  onClick={() => setExpandedQuery(expandedQuery === idx ? null : idx)}
                  className="w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center gap-3 flex-1 text-left">
                    <TrendingUp className="w-4 h-4 text-gray-400" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-gray-900 truncate">{result.query}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        Quality: {result.answer_quality || 'N/A'} | Match: {(result.answer_match_score || 0).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <InterpretationBadge score={result.answer_quality_score || 0} />
                      {expandedQuery === idx ? (
                        <ChevronUp className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </div>
                  </div>
                </button>

                {/* Query Details */}
                {expandedQuery === idx && (
                  <div className="px-4 py-4 bg-white border-t border-gray-200 space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {result.precision_at_1 !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">Precision@1</p>
                          <p className="text-lg font-bold text-gray-900">{(result.precision_at_1 * 100).toFixed(0)}%</p>
                        </div>
                      )}
                      {result.recall_at_1 !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">Recall@1</p>
                          <p className="text-lg font-bold text-gray-900">{(result.recall_at_1 * 100).toFixed(0)}%</p>
                        </div>
                      )}
                      {result.f1_at_1 !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">F1@1</p>
                          <p className="text-lg font-bold text-gray-900">{(result.f1_at_1 * 100).toFixed(0)}%</p>
                        </div>
                      )}
                      {result.mrr !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">MRR</p>
                          <p className="text-lg font-bold text-gray-900">{result.mrr.toFixed(3)}</p>
                        </div>
                      )}
                      {result.semantic_similarity !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">Semantic Similarity</p>
                          <p className="text-lg font-bold text-gray-900">{(result.semantic_similarity * 100).toFixed(0)}%</p>
                        </div>
                      )}
                      {result.relevance_rate !== undefined && (
                        <div className="p-3 bg-gray-50 rounded">
                          <p className="text-xs text-gray-600">Relevance Rate</p>
                          <p className="text-lg font-bold text-gray-900">{(result.relevance_rate * 100).toFixed(0)}%</p>
                        </div>
                      )}
                    </div>

                    {/* Documents */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {result.retrieved_documents && result.retrieved_documents.length > 0 && (
                        <div className="p-3 bg-blue-50 border border-blue-100 rounded">
                          <p className="text-xs font-semibold text-blue-900 mb-2">Retrieved ({result.retrieved_documents.length})</p>
                          <ul className="text-xs text-blue-800 space-y-1">
                            {result.retrieved_documents.slice(0, 3).map((doc: any, i: number) => (
                              <li key={i} className="truncate">{doc}</li>
                            ))}
                            {result.retrieved_documents.length > 3 && (
                              <li className="text-blue-600 font-semibold">+{result.retrieved_documents.length - 3} more</li>
                            )}
                          </ul>
                        </div>
                      )}
                      {result.expected_documents && result.expected_documents.length > 0 && (
                        <div className="p-3 bg-green-50 border border-green-100 rounded">
                          <p className="text-xs font-semibold text-green-900 mb-2">Expected ({result.expected_documents.length})</p>
                          <ul className="text-xs text-green-800 space-y-1">
                            {result.expected_documents.slice(0, 3).map((doc: any, i: number) => (
                              <li key={i} className="truncate">{doc}</li>
                            ))}
                            {result.expected_documents.length > 3 && (
                              <li className="text-green-600 font-semibold">+{result.expected_documents.length - 3} more</li>
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Legend */}
      <Card className="border-0 shadow-sm bg-gray-50">
        <CardHeader>
          <CardTitle className="text-sm">Score Interpretation Guide</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-green-500" />
              <span className="text-gray-700">
                <span className="font-semibold">Excellent:</span> 80-100%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-blue-500" />
              <span className="text-gray-700">
                <span className="font-semibold">Good:</span> 60-79%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-yellow-500" />
              <span className="text-gray-700">
                <span className="font-semibold">Fair:</span> 40-59%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500" />
              <span className="text-gray-700">
                <span className="font-semibold">Poor:</span> 0-39%
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default MetricsDashboard;
