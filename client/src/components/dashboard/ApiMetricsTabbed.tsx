import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DataTableShell, useDataTable, DataTableToolbar, DataTablePagination, paginateData } from "@/components/ui/data-table";
import { Table, TableBody, TableCell, TableHeader, TableRow, ResizableTableHead } from "@/components/ui/table";
import { ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Activity, Clock, Star, TrendingUp, Search, BarChart3, Cloud, Calendar, Waypoints, ArrowUpCircle, PieChart as PieChartIcon, Target } from "lucide-react";

interface ApiMetricsTabbedProps {
  metricsData: any;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  queries: any[];
  filteredQueries: any[];
  dailyData: any[];
  apiBreakdownData: any[];
  mostActiveApi: string;
  mostActiveApiCalls: number;
  failedQueriesCount: number;
  getGradientColor: (index: number) => { from: string; to: string };
  COLORS: string[];
  theme?: string;
}

// Horizon UI design tokens
const H = {
  primary:   '#4318FF',
  secondary: '#6AD2FF',
  text:      '#2B3674',
  muted:     '#A3AED0',
  border:    '#E0E5F2',
  bg:        '#F4F7FE',
  card:      '#FFFFFF',
  shadow:    '0px 18px 40px rgba(112,144,176,0.12)',
  green:     '#01B574',
  orange:    '#FF6B00',
  grid:      '#E9EDF7',
} as const;

const HORIZON_CHART_COLORS = [H.primary, H.secondary, '#3311CC', H.green, H.orange, '#868CFF', '#38BDF8', '#059669'] as const;

type QuerySortField = 'api_name' | 'query_text' | 'response_time_ms' | 'top_result_score' | 'num_results' | 'called_at' | 'is_success';
type QuerySortDir = 'asc' | 'desc';

const QUERY_COLUMNS = [
  { key: 'api_name', label: 'API Name', filterable: true, searchable: true },
  { key: 'query_text', label: 'Query Text', filterable: true, searchable: true },
  { key: 'response_time_ms', label: 'Response Time', filterable: true, searchable: false },
  { key: 'top_result_score', label: 'Score', filterable: true, searchable: false },
  { key: 'num_results', label: 'Results', filterable: false, searchable: false },
  { key: 'called_at', label: 'Called At', filterable: false, searchable: false },
  { key: 'is_success', label: 'Status', filterable: true, searchable: false },
];

function SortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: QuerySortField;
  sortField: QuerySortField;
  sortDir: QuerySortDir;
  onSort: (field: QuerySortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 font-semibold hover:text-foreground transition-colors"
    >
      {label}
      {active
        ? sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
        : <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      }
    </button>
  );
}

function getQueryFieldValue(query: any, key: string): string {
  switch (key) {
    case 'api_name': return query.api_name ?? '';
    case 'query_text': return query.query_text ?? '';
    case 'response_time_ms': return String(query.response_time_ms ?? '');
    case 'top_result_score': return query.top_result_score !== null ? String(query.top_result_score) : '';
    case 'num_results': return String(query.num_results ?? '');
    case 'called_at': return query.called_at ?? '';
    case 'is_success': return query.is_success ? 'Success' : 'Failed';
    default: return '';
  }
}

export function ApiMetricsTabbed({
  metricsData,
  activeTab,
  setActiveTab,
  searchTerm,
  setSearchTerm,
  queries,
  filteredQueries,
  dailyData,
  apiBreakdownData,
  mostActiveApi,
  mostActiveApiCalls,
  failedQueriesCount,
  getGradientColor,
  COLORS,
  theme,
}: ApiMetricsTabbedProps) {
  const queryDt = useDataTable(10);
  const [sortField, setSortField] = React.useState<QuerySortField>('called_at');
  const [sortDir, setSortDir] = React.useState<QuerySortDir>('desc');

  // Sorting handler
  const handleSort = React.useCallback((field: QuerySortField) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  }, [sortField]);

  // Apply sorting to filtered queries
  const sortedQueries = React.useMemo(() => {
    const arr = [...filteredQueries];
    return arr.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'api_name': cmp = (a.api_name || '').localeCompare(b.api_name || ''); break;
        case 'query_text': cmp = (a.query_text || '').localeCompare(b.query_text || ''); break;
        case 'response_time_ms': cmp = (a.response_time_ms || 0) - (b.response_time_ms || 0); break;
        case 'top_result_score': cmp = ((a.top_result_score ?? -1) - (b.top_result_score ?? -1)); break;
        case 'num_results': cmp = (a.num_results || 0) - (b.num_results || 0); break;
        case 'called_at': cmp = new Date(a.called_at || 0).getTime() - new Date(b.called_at || 0).getTime(); break;
        case 'is_success': cmp = (a.is_success === b.is_success) ? 0 : a.is_success ? -1 : 1; break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredQueries, sortField, sortDir]);

  const pagedQueries = paginateData(sortedQueries, queryDt.state.page, queryDt.state.pageSize);

  // Sync external search with data table
  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    queryDt.setGlobalSearch(value);
  };

  // Column widths for resizable columns
  const [columnWidths, setColumnWidths] = React.useState<Record<string, number>>({
    api_name: 160,
    query_text: 350,
    response_time_ms: 140,
    top_result_score: 100,
    num_results: 90,
    called_at: 170,
    is_success: 100,
  });

  const handleColumnResize = React.useCallback((key: string, width: number) => {
    setColumnWidths(prev => ({ ...prev, [key]: width }));
  }, []);

  const isHorizon = theme === 'horizon-ui';

  // Horizon UI stat card definitions
  const horizonCards = [
    {
      label: 'Avg Response Time',
      value: `${metricsData.average_response_time_ms?.toFixed(0) || 0}ms`,
      sub: 'Performance optimized',
      icon: Clock,
      iconBg: H.primary,
      iconShadow: `0 4px 16px rgba(67,24,255,0.30)`,
      textColor: H.text,
    },
    {
      label: 'Avg Result Score',
      value: `${(metricsData.average_top_result_score * 100).toFixed(1)}%`,
      sub: 'Quality improved',
      icon: Star,
      iconBg: H.green,
      iconShadow: `0 4px 16px rgba(1,181,116,0.30)`,
      textColor: H.text,
    },
    {
      label: 'Peak Hour Queries',
      value: String(metricsData.peak_hour_total_queries || metricsData.usage?.peak_hour_total_queries || 0),
      sub: metricsData.peak_window_label || metricsData.peak_window_timestamp || `Hour ${metricsData.peak_hour || 0}:00`,
      icon: TrendingUp,
      iconBg: H.orange,
      iconShadow: `0 4px 16px rgba(255,107,0,0.30)`,
      textColor: H.text,
    },
    {
      label: 'Most Active API',
      value: metricsData?.most_active_api?.api_name || mostActiveApi || 'N/A',
      sub: `${metricsData?.most_active_api?.total_calls || mostActiveApiCalls || 0} calls`,
      icon: Waypoints,
      iconBg: '#7551FF',
      iconShadow: `0 4px 16px rgba(117,81,255,0.30)`,
      textColor: H.text,
    },
  ];
  
  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="grid w-full max-w-2xl grid-cols-4 h-12">
        <TabsTrigger value="overview" className="text-base">
          <Activity className="w-4 h-4 mr-2" />
          Overview
        </TabsTrigger>
        <TabsTrigger value="charts" className="text-base">
          <BarChart3 className="w-4 h-4 mr-2" />
          Analytics
        </TabsTrigger>
        <TabsTrigger value="queries" className="text-base">
          <Search className="w-4 h-4 mr-2" />
          Queries
        </TabsTrigger>
        <TabsTrigger value="wordcloud" className="text-base">
          <Cloud className="w-4 h-4 mr-2" />
          Word Cloud
        </TabsTrigger>
      </TabsList>

      {/* Overview Tab */}
      <TabsContent value="overview" className="space-y-6 mt-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {isHorizon ? (
            // Horizon UI stat cards
            horizonCards.map((card) => {
              const Icon = card.icon;
              return (
                <Card
                  key={card.label}
                  className="hover:scale-105 transition-all duration-300"
                  style={{
                    background: H.card,
                    border: `1px solid ${H.border}`,
                    borderRadius: '20px',
                    boxShadow: H.shadow,
                  }}
                >
                  <CardContent className="pt-6">
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
                      style={{ background: card.iconBg, boxShadow: card.iconShadow }}
                    >
                      <Icon className="w-7 h-7 text-white" />
                    </div>
                    <p
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: H.muted }}
                    >
                      {card.label}
                    </p>
                    <p
                      className="text-3xl font-bold tracking-tight mt-2"
                      style={{ color: card.textColor, fontFamily: '"DM Sans", "Inter", sans-serif' }}
                    >
                      {card.value}
                    </p>
                    <p className="mt-2 text-sm" style={{ color: H.muted }}>
                      {card.sub}
                    </p>
                  </CardContent>
                </Card>
              );
            })
          ) : (
            <>
              {/* AVG RESPONSE TIME */}
              <Card className="relative bg-gradient-to-br from-purple-50 via-purple-100/50 to-white dark:from-purple-950/30 dark:via-purple-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-purple-200 dark:border-purple-800/40">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                <div className="absolute -right-8 -top-8 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-all duration-500"></div>
                <CardContent className="pt-6 relative z-10">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500 via-purple-600 to-purple-700 flex items-center justify-center mb-4 shadow-2xl shadow-purple-500/30 group-hover:shadow-purple-500/50 transition-shadow duration-500">
                    <Clock className="w-8 h-8 text-white" />
                  </div>
                  <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1">Avg Response Time</p>
                  <p className="text-3xl font-semibold tracking-tight mt-2 bg-gradient-to-r from-purple-600 via-purple-700 to-purple-800 bg-clip-text text-transparent">{metricsData.average_response_time_ms?.toFixed(0) || 0}ms</p>
                  <div className="flex items-center mt-3 text-purple-600 dark:text-purple-400 text-sm font-medium">
                    <ArrowUpCircle className="w-4 h-4 mr-1.5" />
                    <span>Performance optimized</span>
                  </div>
                </CardContent>
              </Card>

              {/* AVG RESULT SCORE */}
              <Card className="relative bg-gradient-to-br from-emerald-50 via-emerald-100/50 to-white dark:from-emerald-950/30 dark:via-emerald-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-emerald-200 dark:border-emerald-800/40">
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                <div className="absolute -right-8 -top-8 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all duration-500"></div>
                <CardContent className="pt-6 relative z-10">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-emerald-700 flex items-center justify-center mb-4 shadow-2xl shadow-emerald-500/30 group-hover:shadow-emerald-500/50 transition-shadow duration-500">
                    <Star className="w-8 h-8 text-white" />
                  </div>
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-1">Avg Result Score</p>
                  <p className="text-3xl font-semibold tracking-tight mt-2 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 bg-clip-text text-transparent">{(metricsData.average_top_result_score * 100).toFixed(1)}%</p>
                  <div className="flex items-center mt-3 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
                    <ArrowUpCircle className="w-4 h-4 mr-1.5" />
                    <span>Quality improved</span>
                  </div>
                </CardContent>
              </Card>

              {/* PEAK HOUR QUERIES */}
              <Card className="relative bg-gradient-to-br from-orange-50 via-orange-100/50 to-white dark:from-orange-950/30 dark:via-orange-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-orange-200 dark:border-orange-800/40">
                <div className="absolute inset-0 bg-gradient-to-br from-orange-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                <div className="absolute -right-8 -top-8 w-32 h-32 bg-orange-500/5 rounded-full blur-2xl group-hover:bg-orange-500/10 transition-all duration-500"></div>
                <CardContent className="pt-6 relative z-10">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 via-orange-600 to-orange-700 flex items-center justify-center mb-4 shadow-2xl shadow-orange-500/30 group-hover:shadow-orange-500/50 transition-shadow duration-500">
                    <TrendingUp className="w-8 h-8 text-white" />
                  </div>
                  <p className="text-xs font-semibold text-orange-600 dark:text-orange-400 uppercase tracking-wider mb-1">Peak Hour Queries</p>
                  <p className="text-3xl font-semibold tracking-tight mt-2 bg-gradient-to-r from-orange-600 via-orange-700 to-orange-800 bg-clip-text text-transparent">
                    {metricsData.peak_hour_total_queries || metricsData.usage?.peak_hour_total_queries || 0}
                  </p>
                  <div className="flex items-center mt-3 text-orange-600 dark:text-orange-400 text-sm font-medium">
                    <Calendar className="w-4 h-4 mr-1.5" />
                    <span>
                      {metricsData.peak_window_label ||
                       metricsData.peak_window_timestamp ||
                       `Hour ${metricsData.peak_hour || metricsData.usage?.peak_hour || 0}:00`}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* MOST ACTIVE API */}
              <Card className="relative bg-gradient-to-br from-purple-50 via-purple-100/50 to-white dark:from-purple-950/30 dark:via-purple-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-purple-200 dark:border-purple-800/40">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                <div className="absolute -right-8 -top-8 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-all duration-500"></div>
                <CardContent className="pt-6 relative z-10">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500 via-purple-600 to-purple-700 flex items-center justify-center mb-4 shadow-2xl shadow-purple-500/30 group-hover:shadow-purple-500/50 transition-shadow duration-500">
                    <Waypoints className="w-8 h-8 text-white" />
                  </div>
                  <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1">Most Active API</p>
                  <p className="text-3xl font-semibold tracking-tight mt-2 bg-gradient-to-r from-purple-600 via-purple-700 to-purple-800 bg-clip-text text-transparent">
                    {metricsData?.most_active_api?.api_name || mostActiveApi || 'N/A'}
                  </p>
                  <div className="flex items-center mt-3 text-purple-600 dark:text-purple-400 text-sm font-medium">
                    <Badge className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-3 py-1">
                      {metricsData?.most_active_api?.total_calls || mostActiveApiCalls || 0} calls
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </TabsContent>

      {/* Analytics Tab - Daily Query Trend & API Distribution */}
      <TabsContent value="charts" className="space-y-6 mt-6">
        {/* Daily Query Trend */}
        {isHorizon ? (
          <Card
            style={{
              background: H.card,
              border: `1px solid ${H.border}`,
              borderRadius: '20px',
              boxShadow: H.shadow,
            }}
          >
            <CardHeader>
              <CardTitle
                className="flex items-center text-xl font-bold"
                style={{ color: H.text, fontFamily: '"DM Sans","Inter",sans-serif' }}
              >
                <Activity className="w-6 h-6 mr-3" style={{ color: H.primary }} />
                Daily Query Trend
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={H.grid} />
                  <XAxis dataKey="date" stroke={H.muted} tick={{ fill: H.muted, fontSize: 12 }} />
                  <YAxis yAxisId="left" stroke={H.primary} tick={{ fill: H.muted, fontSize: 12 }} label={{ value: 'Queries', angle: -90, position: 'insideLeft', fill: H.text }} />
                  <YAxis yAxisId="right" orientation="right" stroke={H.secondary} tick={{ fill: H.muted, fontSize: 12 }} label={{ value: 'Avg Score', angle: 90, position: 'insideRight', fill: H.text }} domain={[0, 1]} />
                  <Tooltip contentStyle={{ background: H.card, border: `1px solid ${H.border}`, borderRadius: '12px', color: H.text }} />
                  <Legend wrapperStyle={{ color: H.text }} />
                  <Line yAxisId="left" type="monotone" dataKey="queries" stroke={H.primary} strokeWidth={3} dot={{ fill: H.primary, r: 5, strokeWidth: 2, stroke: H.card }} activeDot={{ r: 7 }} name="Query Volume" />
                  <Line yAxisId="right" type="monotone" dataKey="score" stroke={H.secondary} strokeWidth={3} dot={{ fill: H.secondary, r: 5, strokeWidth: 2, stroke: H.card }} activeDot={{ r: 7 }} name="Avg Score" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        ) : (
          <Card className="relative shadow-xl bg-gradient-to-br from-rose-50 via-pink-50 to-purple-50 dark:from-rose-950 dark:via-pink-950 dark:to-purple-950 overflow-hidden border-2 border-rose-200 dark:border-rose-800">
            <div className="absolute inset-0 bg-gradient-to-br from-rose-500/5 via-pink-500/5 to-purple-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl bg-gradient-to-r from-rose-600 via-pink-600 to-purple-600 bg-clip-text text-transparent">
                <Activity className="w-6 h-6 mr-3 text-rose-600" />
                Daily Query Trend
              </CardTitle>
            </CardHeader>
            <CardContent className="relative z-10">
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" stroke="#64748b" />
                  <YAxis yAxisId="left" stroke="#8b5cf6" label={{ value: 'Queries', angle: -90, position: 'insideLeft' }} />
                  <YAxis yAxisId="right" orientation="right" stroke="#f472b6" label={{ value: 'Avg Score', angle: 90, position: 'insideRight' }} domain={[0, 1]} />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="left" type="monotone" dataKey="queries" stroke="#8b5cf6" strokeWidth={3} dot={{ fill: '#8b5cf6', r: 5 }} name="Query Volume" />
                  <Line yAxisId="right" type="monotone" dataKey="score" stroke="#f472b6" strokeWidth={3} dot={{ fill: '#f472b6', r: 5 }} name="Avg Score" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        {/* API Usage Distribution */}
        {isHorizon ? (
          <Card
            style={{
              background: H.card,
              border: `1px solid ${H.border}`,
              borderRadius: '20px',
              boxShadow: H.shadow,
            }}
          >
            <CardHeader>
              <CardTitle
                className="flex items-center text-xl font-bold"
                style={{ color: H.text, fontFamily: '"DM Sans","Inter",sans-serif' }}
              >
                <PieChartIcon className="w-6 h-6 mr-3" style={{ color: H.secondary }} />
                API Usage Distribution
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <PieChart>
                  <Pie
                    data={apiBreakdownData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, value }) => `${name}: ${value}`}
                    outerRadius={120}
                    fill={H.primary}
                    dataKey="value"
                  >
                    {apiBreakdownData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={HORIZON_CHART_COLORS[index % HORIZON_CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: H.card, border: `1px solid ${H.border}`, borderRadius: '12px', color: H.text }} />
                  <Legend wrapperStyle={{ color: H.text }} />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        ) : (
          <Card className="relative shadow-xl bg-gradient-to-br from-cyan-50 via-blue-50 to-indigo-50 dark:from-cyan-950 dark:via-blue-950 dark:to-indigo-950 overflow-hidden border-2 border-cyan-200 dark:border-cyan-800">
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 via-blue-500/5 to-indigo-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600 bg-clip-text text-transparent">
                <PieChartIcon className="w-6 h-6 mr-3 text-cyan-600" />
                API Usage Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="relative z-10">
              <ResponsiveContainer width="100%" height={400}>
                <PieChart>
                  <Pie
                    data={apiBreakdownData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, value }) => `${name}: ${value}`}
                    outerRadius={120}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {apiBreakdownData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      {/* Queries Tab */}
      <TabsContent value="queries" className="space-y-6 mt-6">
        <Card
          className={isHorizon ? '' : 'relative shadow-2xl bg-gradient-to-br from-white via-slate-50/50 to-slate-100/50 dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 overflow-hidden border-2 border-slate-200 dark:border-slate-800'}
          style={isHorizon ? {
            background: H.card,
            border: `1px solid ${H.border}`,
            borderRadius: '20px',
            boxShadow: H.shadow,
          } : {}}
        >
          {!isHorizon && <div className="absolute inset-0 bg-gradient-to-br from-slate-500/3 via-gray-500/3 to-slate-500/3"></div>}
          <CardHeader className="relative z-10">
            <CardTitle
              className={isHorizon ? 'text-xl font-bold' : 'text-xl bg-gradient-to-r from-slate-700 to-gray-700 dark:from-slate-300 dark:to-gray-300 bg-clip-text text-transparent font-bold'}
              style={isHorizon ? { color: H.text, fontFamily: '"DM Sans","Inter",sans-serif' } : {}}
            >
              Query History
            </CardTitle>
          </CardHeader>
          <CardContent className="relative z-10 p-0">
            <DataTableShell className="flex flex-col gap-0 shadow-none">
              <div className="border-b border-border p-3">
                <DataTableToolbar
                  state={queryDt.state}
                  columns={QUERY_COLUMNS}
                  onGlobalSearchChange={handleSearchChange}
                  onGlobalConditionChange={queryDt.setGlobalCondition}
                  onColumnFilterChange={queryDt.setColumnFilter}
                  onColumnFilterRemove={queryDt.removeColumnFilter}
                  onClearAll={queryDt.clearAllFilters}
                  getUniqueValues={(col) => {
                    const vals = new Set<string>();
                    queries.forEach((q) => {
                      const v = getQueryFieldValue(q, col);
                      if (v) vals.add(v);
                    });
                    return Array.from(vals).sort();
                  }}
                  totalFiltered={filteredQueries.length}
                  totalAll={queries.length}
                  searchPlaceholder="Search queries or APIs..."
                />
              </div>
              <Table variant="modern">
                <TableHeader>
                  <TableRow>
                    <ResizableTableHead width={columnWidths.api_name} onResize={(w) => handleColumnResize("api_name", w)} minWidth={150}>
                      <SortHeader label="API Name" field="api_name" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.query_text} onResize={(w) => handleColumnResize("query_text", w)} minWidth={200}>
                      <SortHeader label="Query Text" field="query_text" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.response_time_ms} onResize={(w) => handleColumnResize("response_time_ms", w)} minWidth={120}>
                      <SortHeader label="Response Time" field="response_time_ms" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.top_result_score} onResize={(w) => handleColumnResize("top_result_score", w)} minWidth={90}>
                      <SortHeader label="Score" field="top_result_score" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.num_results} onResize={(w) => handleColumnResize("num_results", w)} minWidth={80}>
                      <SortHeader label="Results" field="num_results" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.called_at} onResize={(w) => handleColumnResize("called_at", w)} minWidth={150}>
                      <SortHeader label="Called At" field="called_at" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                    <ResizableTableHead width={columnWidths.is_success} onResize={(w) => handleColumnResize("is_success", w)} minWidth={90}>
                      <SortHeader label="Status" field="is_success" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </ResizableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedQueries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        {searchTerm ? `No queries match "${searchTerm}"` : "No query history available."}
                      </TableCell>
                    </TableRow>
                  ) : pagedQueries.map((query, index) => (
                    <TableRow key={index}>
                      <TableCell className="font-medium">{query.api_name}</TableCell>
                      <TableCell>
                        <div className="truncate" title={query.query_text}>{query.query_text}</div>
                      </TableCell>
                      <TableCell>
                        <Badge className={`whitespace-nowrap ${query.response_time_ms > 1000 ? "bg-red-100 text-red-700" : query.response_time_ms > 500 ? "bg-yellow-100 text-yellow-700" : "bg-green-100 text-green-700"}`}>
                          {query.response_time_ms}ms
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{query.top_result_score !== null ? query.top_result_score.toFixed(2) : 'N/A'}</Badge>
                      </TableCell>
                      <TableCell className="text-center">{query.num_results}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{new Date(query.called_at).toLocaleString()}</TableCell>
                      <TableCell>
                        <Badge variant={query.is_success ? "default" : "destructive"}>{query.is_success ? "Success" : "Failed"}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <DataTablePagination
                page={queryDt.state.page}
                pageSize={queryDt.state.pageSize}
                total={sortedQueries.length}
                onPageChange={queryDt.setPage}
                onPageSizeChange={queryDt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </DataTableShell>
          </CardContent>
        </Card>
      </TabsContent>

      {/* Word Cloud Tab */}
      <TabsContent value="wordcloud" className="space-y-6 mt-6">
        <Card
          className={isHorizon ? '' : 'relative shadow-2xl bg-gradient-to-br from-white via-purple-50/40 to-cyan-50/40 dark:from-slate-900 dark:via-purple-950/30 dark:to-cyan-950/30 overflow-hidden border-2 border-purple-200 dark:border-purple-800/40'}
          style={isHorizon ? {
            background: H.card,
            border: `1px solid ${H.border}`,
            borderRadius: '20px',
            boxShadow: H.shadow,
          } : {}}
        >
          {!isHorizon && (
            <>
              <div className="absolute inset-0 bg-gradient-to-br from-purple-500/8 via-cyan-500/8 to-emerald-500/8"></div>
              <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl"></div>
              <div className="absolute bottom-0 left-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl"></div>
            </>
          )}
          <CardHeader className="relative z-10">
            <CardTitle
              className={isHorizon
                ? 'flex items-center text-2xl w-full justify-center font-extrabold'
                : 'flex items-center text-2xl w-full justify-center bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600 bg-clip-text text-transparent font-extrabold'
              }
              style={isHorizon ? { color: H.text, fontFamily: '"DM Sans","Inter",sans-serif' } : {}}
            >
              <Cloud className="w-7 h-7 mr-3" style={{ color: isHorizon ? H.primary : undefined }} />
              Popular Search Terms
            </CardTitle>
            <p className="text-center text-sm text-muted-foreground mt-2">Most frequently searched keywords</p>
          </CardHeader>
          <CardContent className="relative z-10">
            <div
              className={isHorizon
                ? 'flex flex-wrap gap-4 justify-center items-center min-h-[350px] p-10 rounded-2xl'
                : 'flex flex-wrap gap-4 justify-center items-center min-h-[350px] p-10 bg-gradient-to-br from-white/60 via-purple-50/30 to-cyan-50/30 dark:from-slate-900/60 dark:via-purple-950/30 dark:to-cyan-950/30 rounded-2xl border-2 border-purple-200 dark:border-purple-800/30 backdrop-blur-md shadow-inner'
              }
              style={isHorizon ? { background: H.bg, border: `1px solid ${H.border}` } : {}}
            >
              {metricsData.keyword_cloud.map((keyword: any, index: number) => {
                const fontSize = 0.9 + (keyword.weight / 10) * 0.2;
                const fontWeight = 500 + (keyword.weight / 10) * 35;
                const gradient = getGradientColor(index);
                const hColor = HORIZON_CHART_COLORS[index % HORIZON_CHART_COLORS.length];
                return (
                  <span
                    key={index}
                    className="inline-block px-5 py-2.5 rounded-2xl cursor-pointer transition-all duration-500 hover:scale-125 hover:shadow-2xl hover:z-10 relative overflow-hidden group"
                    style={isHorizon ? {
                      fontSize: `${fontSize}rem`,
                      fontWeight: fontWeight,
                      background: `${hColor}18`,
                      color: hColor,
                      border: `2px solid ${hColor}40`,
                      boxShadow: `0 4px 12px ${hColor}20`,
                    } : {
                      fontSize: `${fontSize}rem`,
                      fontWeight: fontWeight,
                      background: `linear-gradient(135deg, ${gradient.from}20, ${gradient.to}30)`,
                      color: gradient.from,
                      border: `2px solid ${gradient.from}40`,
                      boxShadow: `0 4px 12px ${gradient.from}20`
                    }}
                    title={`"${keyword.text}" - Count: ${keyword.count}, Weight: ${keyword.weight}`}
                  >
                    <span className="relative z-10">{keyword.text}</span>
                    <div
                      className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                      style={{
                        background: isHorizon
                          ? `${hColor}30`
                          : `linear-gradient(135deg, ${gradient.from}30, ${gradient.to}40)`
                      }}
                    ></div>
                  </span>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
