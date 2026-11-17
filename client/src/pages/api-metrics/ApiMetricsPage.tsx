import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Activity, Clock, Target, TrendingUp, Search, BarChart3, Star, CheckCircle, ArrowUpCircle, Info, Cloud, Calendar, PieChart as PieChartIcon } from "lucide-react";
import { useApiMetrics } from "@/hooks/useDashboardData";

export default function ApiMetricsPage() {
  const { data: metricsData, isLoading, error } = useApiMetrics();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading metrics...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <p className="text-destructive text-lg font-semibold mb-2">Error loading metrics</p>
          <p className="text-muted-foreground">{error instanceof Error ? error.message : 'Failed to load API metrics data'}</p>
        </div>
      </div>
    );
  }

  if (!metricsData) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-muted-foreground">No metrics data available</p>
      </div>
    );
  }

  // Transform queries data
  const queries = metricsData.recent_queries.rows.map(row => ({
    api_name: row[0],
    query_text: row[1],
    response_time_ms: row[2],
    top_result_score: row[3],
    num_results: row[4],
    called_at: row[5],
    is_success: row[6]
  }));

  const filteredQueries = queries.filter(q =>
    q.query_text.toLowerCase().includes(searchTerm.toLowerCase()) ||
    q.api_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const successRate = queries.length > 0
    ? ((queries.filter(q => q.is_success).length / queries.length) * 100).toFixed(1)
    : 0;

  // Prepare chart data
  const hourlyData = metricsData.time_series.hourly
    .filter(d => d.total_queries > 0)
    .map(d => ({
      time: new Date(d.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      responseTime: d.average_response_time_ms,
      queries: d.total_queries,
      score: d.average_top_result_score
    }));

  const dailyData = metricsData.time_series.daily
    .filter(d => d.total_queries > 0)
    .map(d => ({
      date: new Date(d.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      responseTime: d.average_response_time_ms,
      queries: d.total_queries,
      score: d.average_top_result_score
    }));

  // API breakdown data
  const apiCounts: Record<string, number> = {};
  queries.forEach(q => {
    apiCounts[q.api_name] = (apiCounts[q.api_name] || 0) + 1;
  });

  const apiBreakdownData = Object.entries(apiCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, value: count }));

  // Refined color palette - 4 main gradient themes
  const COLORS = [
    '#667eea', // Purple
    '#06b6d4', // Cyan
    '#10b981', // Emerald
    '#ec4899'  // Pink
  ];

  // Function to get gradient color based on index
  const getGradientColor = (index: number) => {
    const colorPairs = [
      { from: '#667eea', to: '#764ba2' }, // Purple gradient
      { from: '#06b6d4', to: '#0891b2' }, // Cyan gradient
      { from: '#10b981', to: '#059669' }, // Emerald gradient
      { from: '#ec4899', to: '#be185d' }  // Pink gradient
    ];
    return colorPairs[index % colorPairs.length];
  };

  // Calculate Most Active API
  const mostActiveApi = Object.entries(queries.reduce((acc, q) => {
    acc[q.api_name] = (acc[q.api_name] || 0) + 1;
    return acc;
  }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

  const failedQueriesCount = queries.filter(q => !q.is_success).length;

  return (
    <div className="p-6 space-y-6 min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900">
      {/* Header */}
      <Card className="border-t-4 border-t-primary shadow-xl">
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-3xl font-bold bg-gradient-to-r from-primary to-purple-600 bg-clip-text text-transparent flex items-center gap-3">
                <BarChart3 className="w-8 h-8 text-primary" />
                API Metrics Dashboard
              </CardTitle>
              <p className="text-muted-foreground mt-2">Real-time monitoring and analytics</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-muted-foreground">Modified date</p>
              <p className="font-semibold">{new Date(metricsData.generated_at).toLocaleString()}</p>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Tabs */}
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
            {/* AVG RESPONSE TIME */}
            <Card className="relative bg-gradient-to-br from-purple-50 via-purple-100/50 to-white dark:from-purple-950/30 dark:via-purple-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-purple-200 dark:border-purple-800/40">
              <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <div className="absolute -right-8 -top-8 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-all duration-500"></div>
              <CardContent className="pt-6 relative z-10">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500 via-purple-600 to-purple-700 flex items-center justify-center mb-4 shadow-2xl shadow-purple-500/30 group-hover:shadow-purple-500/50 transition-shadow duration-500">
                  <Clock className="w-8 h-8 text-white" />
                </div>
                <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1">Avg Response Time</p>
                <p className="text-4xl font-extrabold mt-2 bg-gradient-to-r from-purple-600 via-purple-700 to-purple-800 bg-clip-text text-transparent">{Math.round(metricsData.average_response_time_ms)}ms</p>
                <div className="flex items-center mt-3 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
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
                <p className="text-4xl font-extrabold mt-2 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 bg-clip-text text-transparent">{(metricsData.average_top_result_score * 100).toFixed(1)}%</p>
                <div className="flex items-center mt-3 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
                  <ArrowUpCircle className="w-4 h-4 mr-1.5" />
                  <span>Quality improved</span>
                </div>
              </CardContent>
            </Card>

            {/* TOTAL QUERIES */}
            <Card className="relative bg-gradient-to-br from-pink-50 via-pink-100/50 to-white dark:from-pink-950/30 dark:via-pink-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-pink-200 dark:border-pink-800/40">
              <div className="absolute inset-0 bg-gradient-to-br from-pink-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <div className="absolute -right-8 -top-8 w-32 h-32 bg-pink-500/5 rounded-full blur-2xl group-hover:bg-pink-500/10 transition-all duration-500"></div>
              <CardContent className="pt-6 relative z-10">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-pink-500 via-pink-600 to-pink-700 flex items-center justify-center mb-4 shadow-2xl shadow-pink-500/30 group-hover:shadow-pink-500/50 transition-shadow duration-500">
                  <Search className="w-8 h-8 text-white" />
                </div>
                <p className="text-xs font-semibold text-pink-600 dark:text-pink-400 uppercase tracking-wider mb-1">Total Queries</p>
                <p className="text-4xl font-extrabold mt-2 bg-gradient-to-r from-pink-600 via-pink-700 to-pink-800 bg-clip-text text-transparent">{metricsData.total_queries_analyzed}</p>
                <div className="flex items-center mt-3 text-slate-600 dark:text-slate-400 text-sm font-medium">
                  <Info className="w-4 h-4 mr-1.5" />
                  <span>All time count</span>
                </div>
              </CardContent>
            </Card>

            {/* SUCCESS RATE */}
            <Card className="relative bg-gradient-to-br from-cyan-50 via-cyan-100/50 to-white dark:from-cyan-950/30 dark:via-cyan-900/20 dark:to-slate-900 hover:shadow-2xl hover:scale-105 transition-all duration-500 overflow-hidden group border-2 border-cyan-200 dark:border-cyan-800/40">
              <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <div className="absolute -right-8 -top-8 w-32 h-32 bg-cyan-500/5 rounded-full blur-2xl group-hover:bg-cyan-500/10 transition-all duration-500"></div>
              <CardContent className="pt-6 relative z-10">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-500 via-cyan-600 to-cyan-700 flex items-center justify-center mb-4 shadow-2xl shadow-cyan-500/30 group-hover:shadow-cyan-500/50 transition-shadow duration-500">
                  <CheckCircle className="w-8 h-8 text-white" />
                </div>
                <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider mb-1">Success Rate</p>
                <p className="text-4xl font-extrabold mt-2 bg-gradient-to-r from-cyan-600 via-cyan-700 to-cyan-800 bg-clip-text text-transparent">{successRate}%</p>
                <div className="flex items-center mt-3 text-emerald-600 dark:text-emerald-400 text-sm font-medium">
                  <ArrowUpCircle className="w-4 h-4 mr-1.5" />
                  <span>Highly reliable</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Quick Overview - Recent Activity */}
          <Card className="relative shadow-2xl bg-gradient-to-br from-slate-50 via-white to-slate-50 dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 overflow-hidden border-2 border-slate-200 dark:border-slate-800">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-500/8 via-purple-500/8 to-pink-500/8"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl font-bold bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
                <Activity className="w-6 h-6 mr-3 text-blue-600" />
                Quick Overview - Recent Activity
              </CardTitle>
            </CardHeader>
            <CardContent className="relative z-10">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="relative border-2 border-purple-200 dark:border-purple-800/40 rounded-2xl p-5 bg-gradient-to-br from-purple-50 via-purple-100/30 to-white dark:from-purple-950/30 dark:via-purple-900/20 dark:to-slate-900 overflow-hidden group hover:shadow-2xl hover:scale-105 transition-all duration-500">
                  <div className="absolute inset-0 bg-gradient-to-br from-purple-500/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                  <div className="absolute -right-6 -top-6 w-24 h-24 bg-purple-500/10 rounded-full blur-2xl"></div>
                  <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-2 relative z-10">Most Active API</p>
                  <p className="text-2xl font-extrabold text-purple-700 dark:text-purple-300 relative z-10">{mostActiveApi}</p>
                </div>
                <div className="relative border-2 border-cyan-200 dark:border-cyan-800/40 rounded-2xl p-5 bg-gradient-to-br from-cyan-50 via-cyan-100/30 to-white dark:from-cyan-950/30 dark:via-cyan-900/20 dark:to-slate-900 overflow-hidden group hover:shadow-2xl hover:scale-105 transition-all duration-500">
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                  <div className="absolute -right-6 -top-6 w-24 h-24 bg-cyan-500/10 rounded-full blur-2xl"></div>
                  <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider mb-2 relative z-10">Top Query</p>
                  <p className="text-2xl font-extrabold text-cyan-700 dark:text-cyan-300 relative z-10">{metricsData.keyword_cloud[0]?.text || 'N/A'}</p>
                </div>
                <div className="relative border-2 border-red-200 dark:border-red-800/40 rounded-2xl p-5 bg-gradient-to-br from-red-50 via-red-100/30 to-white dark:from-red-950/30 dark:via-red-900/20 dark:to-slate-900 overflow-hidden group hover:shadow-2xl hover:scale-105 transition-all duration-500">
                  <div className="absolute inset-0 bg-gradient-to-br from-red-500/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                  <div className="absolute -right-6 -top-6 w-24 h-24 bg-red-500/10 rounded-full blur-2xl"></div>
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400 uppercase tracking-wider mb-2 relative z-10">Failed Queries</p>
                  <p className="text-2xl font-extrabold text-red-700 dark:text-red-300 relative z-10">{failedQueriesCount}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Analytics Tab */}
        <TabsContent value="charts" className="space-y-6 mt-6">
          {/* Daily Query Trend - Full Width */}
          <Card className="relative shadow-xl bg-gradient-to-br from-rose-50 via-pink-50 to-purple-50 dark:from-rose-950 dark:via-pink-950 dark:to-purple-950 overflow-hidden border-2 border-rose-200 dark:border-rose-800">
            <div className="absolute inset-0 bg-gradient-to-br from-rose-500/5 via-pink-500/5 to-purple-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl bg-gradient-to-r from-rose-600 via-pink-600 to-purple-600 bg-clip-text text-transparent">
                <Activity className="w-6 h-6 mr-3 text-rose-600" />
                Daily Query Trend
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-2">Track query volume and average scores over time</p>
            </CardHeader>
            <CardContent className="relative z-10">
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" opacity={0.3} />
                  <XAxis 
                    dataKey="date" 
                    stroke="#64748b"
                    style={{ fontSize: '0.875rem', fontWeight: 500 }}
                  />
                  <YAxis 
                    yAxisId="left" 
                    stroke="#8b5cf6" 
                    label={{ value: 'Queries', angle: -90, position: 'insideLeft', style: { fill: '#8b5cf6', fontWeight: 600 } }}
                    style={{ fontSize: '0.875rem', fontWeight: 500 }}
                  />
                  <YAxis 
                    yAxisId="right" 
                    orientation="right" 
                    stroke="#f59e0b"
                    domain={[0, 1]}
                    label={{ value: 'Avg Score', angle: 90, position: 'insideRight', style: { fill: '#f59e0b', fontWeight: 600 } }}
                    style={{ fontSize: '0.875rem', fontWeight: 500 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(255, 255, 255, 0.98)',
                      border: '2px solid #8b5cf6',
                      borderRadius: '12px',
                      padding: '16px',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.12)'
                    }}
                    labelStyle={{ color: '#1e293b', fontWeight: '700', marginBottom: '8px', fontSize: '0.95rem' }}
                  />
                  <Legend 
                    wrapperStyle={{ paddingTop: '20px', fontSize: '0.95rem', fontWeight: 600 }}
                    iconType="circle"
                  />
                  <Line 
                    yAxisId="left"
                    type="monotone" 
                    dataKey="queries" 
                    stroke="#8b5cf6" 
                    strokeWidth={3}
                    dot={{ fill: '#8b5cf6', r: 6, strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 9, fill: '#7c3aed', stroke: '#fff', strokeWidth: 3 }}
                    name="Queries"
                  />
                  <Line 
                    yAxisId="right"
                    type="monotone" 
                    dataKey="score" 
                    stroke="#f59e0b" 
                    strokeWidth={3}
                    dot={{ fill: '#f59e0b', r: 6, strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 9, fill: '#d97706', stroke: '#fff', strokeWidth: 3 }}
                    name="Avg Score"
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* API Usage Distribution - Full Width */}
          <Card className="relative shadow-xl bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50 dark:from-indigo-950 dark:via-purple-950 dark:to-pink-950 overflow-hidden border-2 border-indigo-200 dark:border-indigo-800">
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 via-purple-500/5 to-pink-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
                <PieChartIcon className="w-6 h-6 mr-3 text-indigo-600" />
                API Usage Distribution
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-2">Breakdown of API calls across different services</p>
            </CardHeader>
            <CardContent className="relative z-10">
              <ResponsiveContainer width="100%" height={450}>
                <PieChart>
                  <Pie
                    data={apiBreakdownData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(1)}%`}
                    outerRadius={150}
                    innerRadius={0}
                    paddingAngle={3}
                    dataKey="value"
                    animationBegin={0}
                    animationDuration={1000}
                  >
                    {apiBreakdownData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={COLORS[index % COLORS.length]}
                        stroke="#ffffff"
                        strokeWidth={3}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0];
                        const value = Number(data.value) || 0;
                        const colorIndex = apiBreakdownData.findIndex(item => item.name === data.name);
                        const totalValue = apiBreakdownData.reduce((sum, item) => sum + item.value, 0);
                        const percentage = totalValue > 0 ? ((value / totalValue) * 100).toFixed(1) : '0.0';
                        return (
                          <div 
                            className="rounded-xl shadow-2xl p-5 bg-white dark:bg-slate-900 border-2"
                            style={{
                              borderColor: COLORS[colorIndex % COLORS.length]
                            }}
                          >
                            <p className="font-bold text-xl mb-3" style={{ color: COLORS[colorIndex % COLORS.length] }}>
                              {data.name}
                            </p>
                            <p className="text-gray-700 dark:text-gray-300 font-semibold text-base">
                              API Calls: <span className="text-xl font-bold">{value}</span>
                            </p>
                            <p className="text-gray-600 dark:text-gray-400 text-sm mt-2 font-medium">
                              {percentage}% of total
                            </p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Legend 
                    verticalAlign="bottom" 
                    height={40}
                    iconType="circle"
                    wrapperStyle={{
                      paddingTop: '24px',
                      fontSize: '0.95rem',
                      fontWeight: 600
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Queries Tab */}
        <TabsContent value="queries" className="space-y-6 mt-6">
          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-purple-500" />
            <Input
              placeholder="Search by query text or API name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-12 h-14 border-2 border-purple-200 dark:border-purple-800/40 focus:border-purple-500 dark:focus:border-purple-600 rounded-xl bg-white dark:bg-slate-900 shadow-lg transition-all duration-300 text-base"
            />
          </div>

          {/* Queries Table */}
          <Card className="relative shadow-2xl bg-gradient-to-br from-slate-50 via-white to-purple-50/30 dark:from-slate-900 dark:via-slate-950 dark:to-purple-950/30 overflow-hidden border-2 border-slate-200 dark:border-slate-800">
            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 via-cyan-500/5 to-emerald-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-xl">
                <Search className="w-6 h-6 mr-3 text-purple-600" />
                Recent API Queries 
                <span className="ml-3 px-3 py-1 bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded-full text-sm font-semibold">
                  {filteredQueries.length}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="relative z-10">
              <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
                <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-gradient-to-r from-purple-100 via-cyan-100 to-emerald-100 dark:from-purple-950/50 dark:via-cyan-950/50 dark:to-emerald-950/50 sticky top-0 z-10 backdrop-blur-sm">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="font-bold text-purple-700 dark:text-purple-300 text-sm">API Name</TableHead>
                        <TableHead className="font-bold text-cyan-700 dark:text-cyan-300 text-sm">Query</TableHead>
                        <TableHead className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">Response Time</TableHead>
                        <TableHead className="font-bold text-pink-700 dark:text-pink-300 text-sm">Score</TableHead>
                        <TableHead className="font-bold text-indigo-700 dark:text-indigo-300 text-sm">Results</TableHead>
                        <TableHead className="font-bold text-rose-700 dark:text-rose-300 text-sm">Called At</TableHead>
                        <TableHead className="font-bold text-violet-700 dark:text-violet-300 text-sm">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredQueries.map((query, index) => (
                        <TableRow 
                          key={index} 
                          className="hover:bg-gradient-to-r hover:from-purple-50/50 hover:via-cyan-50/50 hover:to-emerald-50/50 dark:hover:from-purple-950/20 dark:hover:via-cyan-950/20 dark:hover:to-emerald-950/20 transition-all duration-300 border-b border-slate-100 dark:border-slate-800/50"
                        >
                          <TableCell className="font-semibold text-purple-700 dark:text-purple-300">{query.api_name}</TableCell>
                          <TableCell className="max-w-xs truncate text-slate-700 dark:text-slate-300" title={query.query_text}>{query.query_text}</TableCell>
                          <TableCell className={query.response_time_ms > 1000 ? "text-orange-600 dark:text-orange-400 font-semibold" : "text-emerald-600 dark:text-emerald-400 font-semibold"}>
                            {query.response_time_ms}ms
                          </TableCell>
                          <TableCell className="font-medium">
                            {query.top_result_score ? (
                              <span className="px-2 py-1 bg-pink-100 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300 rounded-lg font-semibold">
                                {(query.top_result_score * 100).toFixed(0)}%
                              </span>
                            ) : (
                              <span className="text-slate-400">N/A</span>
                            )}
                          </TableCell>
                          <TableCell className="font-medium text-indigo-600 dark:text-indigo-400">{query.num_results}</TableCell>
                          <TableCell className="text-sm text-slate-600 dark:text-slate-400">{new Date(query.called_at).toLocaleString()}</TableCell>
                          <TableCell>
                            <Badge
                              variant={query.is_success ? "default" : "destructive"}
                              className="font-semibold rounded-lg px-3 py-1 shadow-md"
                            >
                              {query.is_success ? "✓ Success" : "✗ Failed"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Word Cloud Tab */}
        <TabsContent value="wordcloud" className="space-y-6 mt-6">
          {/* Word Cloud */}
          <Card className="relative shadow-2xl bg-gradient-to-br from-white via-purple-50/40 to-cyan-50/40 dark:from-slate-900 dark:via-purple-950/30 dark:to-cyan-950/30 overflow-hidden border-2 border-purple-200 dark:border-purple-800/40">
            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/8 via-cyan-500/8 to-emerald-500/8"></div>
            <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl"></div>
            <div className="absolute bottom-0 left-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="flex items-center text-2xl w-full justify-center bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600 bg-clip-text text-transparent font-extrabold">
                <Cloud className="w-7 h-7 mr-3 text-purple-600" />
                Popular Search Terms
              </CardTitle>
              <p className="text-center text-sm text-muted-foreground mt-2">Most frequently searched keywords</p>
            </CardHeader>
            <CardContent className="relative z-10">
              <div className="flex flex-wrap gap-4 justify-center items-center min-h-[350px] p-10 bg-gradient-to-br from-white/60 via-purple-50/30 to-cyan-50/30 dark:from-slate-900/60 dark:via-purple-950/30 dark:to-cyan-950/30 rounded-2xl border-2 border-purple-200 dark:border-purple-800/30 backdrop-blur-md shadow-inner">
                {metricsData.keyword_cloud.map((keyword, index) => {
                  const fontSize = 0.9 + (keyword.weight / 10) * 0.2;
                  const fontWeight = 500 + (keyword.weight / 10) * 35;
                  const gradient = getGradientColor(index);
                  return (
                    <span
                      key={index}
                      className="inline-block px-5 py-2.5 rounded-2xl cursor-pointer transition-all duration-500 hover:scale-125 hover:shadow-2xl hover:z-10 relative overflow-hidden group"
                      style={{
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
                          background: `linear-gradient(135deg, ${gradient.from}30, ${gradient.to}40)`
                        }}
                      ></div>
                    </span>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Keyword Statistics Table */}
          <Card className="relative shadow-2xl bg-gradient-to-br from-white via-slate-50/50 to-purple-50/30 dark:from-slate-900 dark:via-slate-950 dark:to-purple-950/30 overflow-hidden border-2 border-slate-200 dark:border-slate-800">
            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 via-cyan-500/5 to-emerald-500/5"></div>
            <CardHeader className="relative z-10">
              <CardTitle className="text-xl bg-gradient-to-r from-purple-600 via-cyan-600 to-emerald-600 bg-clip-text text-transparent font-bold">Keyword Statistics</CardTitle>
              <p className="text-sm text-muted-foreground mt-2">Detailed breakdown of search term popularity</p>
            </CardHeader>
            <CardContent className="relative z-10">
              <div className="rounded-xl border-2 border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
                <Table>
                  <TableHeader className="bg-gradient-to-r from-purple-100 via-cyan-100 to-emerald-100 dark:from-purple-950/50 dark:via-cyan-950/50 dark:to-emerald-950/50">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="font-bold text-purple-700 dark:text-purple-300 text-center w-16">#</TableHead>
                      <TableHead className="font-bold text-cyan-700 dark:text-cyan-300 w-48">Keyword</TableHead>
                      <TableHead className="font-bold text-emerald-700 dark:text-emerald-300 text-center w-24">Count</TableHead>
                      <TableHead className="font-bold text-pink-700 dark:text-pink-300 text-center w-24">Weight</TableHead>
                      <TableHead className="font-bold text-indigo-700 dark:text-indigo-300">Popularity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(() => {
                      // Calculate max weight for proper percentage calculation
                      const maxWeight = Math.max(...metricsData.keyword_cloud.map(k => k.weight));
                      
                      return metricsData.keyword_cloud.map((keyword, index) => {
                        const gradient = getGradientColor(index);
                        const percentage = maxWeight > 0 ? (keyword.weight / maxWeight) * 100 : 0;
                        
                        return (
                          <TableRow key={index} className="hover:bg-gradient-to-r hover:from-purple-50/50 hover:via-cyan-50/50 hover:to-emerald-50/50 dark:hover:from-purple-950/20 dark:hover:via-cyan-950/20 dark:hover:to-emerald-950/20 transition-all duration-300 border-b border-slate-100 dark:border-slate-800/50">
                            <TableCell className="text-center text-slate-600 dark:text-slate-400 w-16 font-semibold">{index + 1}</TableCell>
                            <TableCell className="w-48">
                              <span 
                                className="font-bold text-base px-4 py-2 rounded-xl inline-block shadow-sm hover:shadow-md transition-shadow duration-300"
                                style={{ 
                                  background: `linear-gradient(135deg, ${gradient.from}20, ${gradient.to}30)`,
                                  color: gradient.from,
                                  border: `2px solid ${gradient.from}40`
                                }}
                              >
                                {keyword.text}
                              </span>
                            </TableCell>
                            <TableCell className="text-center w-24 font-bold text-emerald-600 dark:text-emerald-400">{keyword.count}</TableCell>
                            <TableCell className="text-center font-bold w-24 text-pink-600 dark:text-pink-400">{keyword.weight}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-4">
                                <div className="flex-1 bg-slate-200 dark:bg-slate-800 rounded-full h-7 overflow-hidden shadow-inner">
                                  <div
                                    className="h-full rounded-full transition-all duration-700 shadow-lg"
                                    style={{
                                      width: `${percentage}%`,
                                      background: `linear-gradient(90deg, ${gradient.from}, ${gradient.to})`,
                                      boxShadow: `0 2px 8px ${gradient.from}40`
                                    }}
                                  />
                                </div>
                                <span 
                                  className="text-base font-extrabold min-w-[60px] text-right"
                                  style={{ color: gradient.from }}
                                >
                                  {percentage.toFixed(0)}%
                                </span>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      });
                    })()}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
