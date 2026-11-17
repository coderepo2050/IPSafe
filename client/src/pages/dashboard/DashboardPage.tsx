import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PageHeader } from "@/components/ui/page-header";
import { IconBadge } from "@/components/ui/icon-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
// No longer using Dialog modals, using collapsible sections below cards
import {
  IconActivity,
  IconDocument,
  IconWaypoints,
  IconServer,
  IconSearch,
  IconDatabase,
  IconRun,
  IconSettings,
  IconDelete,
  IconAdd,
  IconRefresh,
  IconLoading,
  IconTarget,
  IconChart,
  IconPieChart,
  IconArrowUpCircle,
  IconClock,
  IconAlert,
} from "@/lib/icons";
import { Link } from "wouter";
import { useApiCallsCount, useDocumentsVectorizedCount, useActiveApisStatus, useActiveApisData, useApiMetrics, useDocumentVectorizedMetrics, type ActiveApi } from "@/hooks/useDashboardData";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "@/components/ui/theme-provider";
import { useEffect, useState } from "react";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { useQueryClient } from "@tanstack/react-query";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Badge } from "@/components/ui/badge";
import { ApiMetricsTabbed } from "@/components/dashboard/ApiMetricsTabbed";

export default function DashboardPage() {
  const { toast } = useToast();
  const { theme } = useTheme();
  const queryClient = useQueryClient();
  
  // State for which section is currently open - API Metrics opens by default
  const [openSection, setOpenSection] = useState<'activeApis' | 'apiMetrics' | 'documentsVectorized' | null>('apiMetrics');
  
  // State for metrics tabs and search
  const [activeTab, setActiveTab] = useState("overview");
  const [searchTerm, setSearchTerm] = useState("");
  
  // API metrics hook - using real API data
  const { data: metricsData, isLoading: isLoadingMetrics, error: metricsError, refetch: refetchMetrics } = useApiMetrics();
  
  // Document Vectorized metrics hook - using real API data
  const { data: documentVectorizedData, isLoading: isLoadingDocVectorized, error: docVectorizedError } = useDocumentVectorizedMetrics();
  
  // Delete state management
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [isRefreshingDashboard, setIsRefreshingDashboard] = useState(false);
  
  // API data hooks
  const { data: apiCallsData, isLoading: isLoadingApiCalls, error: apiCallsError } = useApiCallsCount();
  const { data: documentsData, isLoading: isLoadingDocuments, error: documentsError } = useDocumentsVectorizedCount();
  const { data: activeApisData, isLoading: isLoadingActiveApis, error: activeApisError } = useActiveApisStatus();
  const { data: activeApisListData, isLoading: isLoadingActiveApisList, error: activeApisListError } = useActiveApisData();

  // Process metrics data for charts and tables
  const queries = metricsData?.recent_queries?.rows?.map((row: any[]) => ({
    api_name: row[0],
    query_text: row[1],
    response_time_ms: row[2],
    top_result_score: row[3],
    num_results: row[4],
    called_at: row[5],
    is_success: row[6]
  })) || [];

  const filteredQueries = queries.filter(q =>
    q.query_text.toLowerCase().includes(searchTerm.toLowerCase()) ||
    q.api_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const successRate = queries.length > 0
    ? ((queries.filter(q => q.is_success).length / queries.length) * 100).toFixed(1)
    : 0;

  // Prepare chart data
  const dailyData = metricsData?.time_series?.daily
    ?.filter((d: any) => d.total_queries > 0)
    .map((d: any) => ({
      date: new Date(d.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      responseTime: d.average_response_time_ms,
      queries: d.total_queries,
      score: d.average_top_result_score
    })) || [];

  // API breakdown data
  const apiCounts: Record<string, number> = {};
  queries.forEach(q => {
    apiCounts[q.api_name] = (apiCounts[q.api_name] || 0) + 1;
  });

  const apiBreakdownData = Object.entries(apiCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, value: count }));

  const COLORS = ['#667eea', '#06b6d4', '#10b981', '#ec4899'];

  const getGradientColor = (index: number) => {
    const colorPairs = [
      { from: '#667eea', to: '#764ba2' },
      { from: '#06b6d4', to: '#0891b2' },
      { from: '#10b981', to: '#059669' },
      { from: '#ec4899', to: '#be185d' }
    ];
    return colorPairs[index % colorPairs.length];
  };

  const mostActiveApi = metricsData?.most_active_api?.api_name || 'N/A';
  const mostActiveApiCalls = metricsData?.most_active_api?.total_calls || 0;
  const failedQueriesCount = queries.filter(q => !q.is_success).length;

  // Debug logging for metrics data
  console.log('🔍 [Dashboard] metricsData:', metricsData);
  console.log('🔍 [Dashboard] peak_hour:', metricsData?.peak_hour);
  console.log('🔍 [Dashboard] peak_hour_total_queries:', metricsData?.peak_hour_total_queries);
  console.log('🔍 [Dashboard] most_active_api:', metricsData?.most_active_api);
  console.log('🔍 [Dashboard] mostActiveApi:', mostActiveApi);
  console.log('🔍 [Dashboard] mostActiveApiCalls:', mostActiveApiCalls);

  // Show error toast notifications
  useEffect(() => {
    if (apiCallsError) {
      toast({
        title: "API Error",
        description: "Failed to load API calls count",
        variant: "destructive",
      });
    }
  }, [apiCallsError, toast]);

  useEffect(() => {
    if (documentsError) {
      toast({
        title: "API Error", 
        description: "Failed to load documents vectorized count",
        variant: "destructive",
      });
    }
  }, [documentsError, toast]);

  useEffect(() => {
    if (activeApisError) {
      toast({
        title: "API Error",
        description: "Failed to load active APIs status",
        variant: "destructive",
      });
    }
  }, [activeApisError, toast]);

  useEffect(() => {
    if (activeApisListError) {
      toast({
        title: "API Error",
        description: "Failed to load active APIs data",
        variant: "destructive",
      });
    }
  }, [activeApisListError, toast]);

  useEffect(() => {
    if (metricsError) {
      console.error("Metrics Error Details:", metricsError);
      toast({
        title: "API Error",
        description: metricsError instanceof Error ? metricsError.message : "Failed to load API metrics data",
        variant: "destructive",
      });
    }
  }, [metricsError, toast]);

  // Helper function to format numbers
  const formatNumber = (num: number | string) => {
    const n = typeof num === 'string' ? parseInt(num) : num;
    if (isNaN(n)) return "0";
    return new Intl.NumberFormat().format(n);
  };

  // Prepare stats with real API data
  const getStatValue = (isLoading: boolean, error: any, data: any, cardTitle: string) => {
    if (isLoading) return "...";
    if (error || data?.fallback) {
      // Return specific message based on card type
      if (cardTitle === "Active APIs") return "No Active APIs Available";
      if (cardTitle === "Total API Calls") return "No API Calls Available";
      if (cardTitle === "Documents Vectorized") return "No Documents Available";
      return "N/A";
    }
    return formatNumber(data?.count || 0);
  };

  // Remove trend data as requested - no longer needed

  const stats = [
    {
      title: "Total API Calls",
      value: getStatValue(isLoadingApiCalls, apiCallsError, apiCallsData, "Total API Calls"),
      description: "Search requests",
      icon: IconActivity,
      onClick: () => {
        setOpenSection(openSection === 'apiMetrics' ? null : 'apiMetrics');
        if (openSection !== 'apiMetrics') {
          refetchMetrics();
        }
      },
      colorVariant: "blue" as const,
    },
    {
      title: "Active APIs",
      value: getStatValue(isLoadingActiveApis, activeApisError, activeApisData, "Active APIs"),
      description: "APIs Deployed",
      icon: IconWaypoints,
      onClick: () => setOpenSection(openSection === 'activeApis' ? null : 'activeApis'),
      colorVariant: "purple" as const,
    },
    {
      title: "Documents Vectorized",
      value: getStatValue(isLoadingDocuments, documentsError, documentsData, "Documents Vectorized"),
      description: "Documents processed",  
      icon: IconDocument,
      onClick: () => setOpenSection(openSection === 'documentsVectorized' ? null : 'documentsVectorized'),
      colorVariant: "green" as const,
    },
  ];

  // Get APIs from API data - no fallback, show empty state when no data
  const hasRealApiData = activeApisListData && !activeApisListData.fallback && Array.isArray(activeApisListData.data);
  const apisData = hasRealApiData ? activeApisListData.data : [];
  
  const apis: (ActiveApi & { icon: any })[] = apisData.map(api => ({
    ...api,
    icon: api.url?.includes('financial') ? IconSearch : IconDatabase, // Assign icons based on URL
  }));

  // Check if we should show empty state
  const shouldShowEmptyState = !isLoadingActiveApisList && (!activeApisListData || activeApisListData.fallback || !Array.isArray(activeApisListData.data) || activeApisListData.data.length === 0);

  // Delete API function
  const handleDeleteApi = async (api: ActiveApi) => {
    try {
      setIsDeleting(api.id);
      console.log(`🗑️ Deleting API: ${api.name} (ID: ${api.id})`);
      
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.SEARCH_API.DELETE}/${encodeURIComponent(api.name)}`);
      console.log(`🔗 Delete URL: ${deleteUrl}`);
      
      const response = await fetch(deleteUrl, {
        method: "DELETE",
        credentials: 'include',
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        console.error(`❌ Delete failed: ${response.status} ${response.statusText} ${errorText}`);
        throw new Error(`Failed to delete API: ${response.status} ${response.statusText}`);
      }
      
      const result = await response.json();
      console.log("✅ API deleted successfully:", result);
      
      toast({
        title: "Success",
        description: `API "${api.name}" has been deleted successfully.`,
        variant: "default",
      });
      
      // Close the dialog and refresh data by invalidating queries
      
      // Invalidate and refetch the dashboard data
      await queryClient.invalidateQueries({ queryKey: ["dashboard", "search-apis", "data"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard", "search-apis", "status"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard", "active-apis"] });
      
    } catch (error: any) {
      console.error("❌ Delete error:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete API. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(null);
    }
  };

  const handleRefreshDashboard = async () => {
    setIsRefreshingDashboard(true);
    try {
      await queryClient.invalidateQueries(
        { queryKey: ["dashboard"] },
        { throwOnError: true },
      );
      toast({
        title: "Dashboard refreshed",
        description: "Dashboard data is up to date.",
      });
    } catch (error) {
      toast({
        title: "Refresh failed",
        description: error instanceof Error ? error.message : "Failed to refresh dashboard data.",
        variant: "destructive",
      });
    } finally {
      setIsRefreshingDashboard(false);
    }
  };


  return (
    <div className="dashboard-page">
      <PageHeader
        title="Dashboard"
        subtitle="Overview of API activity, deployments, and document processing"
        icon={IconActivity}
        actions={
          <Button variant="outline" size="sm" onClick={handleRefreshDashboard} disabled={isRefreshingDashboard}>
            <IconRefresh className={`mr-2 h-4 w-4 ${isRefreshingDashboard ? "animate-spin" : ""}`} />
            {isRefreshingDashboard ? "Refreshing..." : "Refresh"}
          </Button>
        }
      />

      <div className="p-4 pt-2">
      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4 dashboard-colorful-stats">
        {stats.map((stat, index) => (
          <StatCard key={index} {...stat} />
        ))}
      </div>
      
      {/* Show loading indicator if any API data is still loading */}
      {(isLoadingApiCalls || isLoadingDocuments || isLoadingActiveApis || isLoadingActiveApisList) && (
        <div className="flex items-center justify-center p-4 mb-4">
          <LoadingSpinner />
          <span className="ml-2 text-sm text-muted-foreground">Loading dashboard data...</span>
        </div>
      )}

      {/* Collapsible Sections Below Cards */}
      
      {/* Active APIs Section */}
      {openSection === 'activeApis' && (
        <Card variant="elevated" className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IconBadge icon={IconServer} size="sm" variant="primary" />
              Active APIs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex justify-end mb-4">
              <Link href="/api/manage-new/create">
                <Button data-testid="create-api-button">
                  <IconAdd className="w-4 h-4 mr-2" />
                  Create API
                </Button>
              </Link>
            </div>
            {shouldShowEmptyState ? (
              <div className="text-center py-8">
                <IconServer className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold text-foreground mb-2">No Active APIs Available</h3>
                <p className="text-muted-foreground mb-4">
                  API data is not available or the service is currently unavailable.
                </p>
                <Link href="/api/manage-new/create">
                  <Button>
                    <IconAdd className="w-4 h-4 mr-2" />
                    Create Your First API
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {apis.map((api) => {
                  const IconComponent = api.icon;
                  return (
                    <div
                      key={api.id}
                      className="flex items-center justify-between p-4 bg-muted/30 rounded-lg border border-border"
                      data-testid={`api-item-${api.id}`}
                    >
                      <div className="flex items-center space-x-4">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <IconComponent className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <h4 className="font-semibold text-foreground">{api.name}</h4>
                          <p className="text-sm text-muted-foreground">{api.url}</p>
                          <div className="flex items-center mt-1">
                            <StatusBadge status="success">Active</StatusBadge>
                            <span className="text-xs text-muted-foreground ml-2">
                              {(() => {
                                if (!api.lastUsed) return "Never used";
                                const d = new Date(api.lastUsed);
                                return !isNaN(d.getTime())
                                  ? `Last used ${d.toLocaleDateString()}`
                                  : "Never used";
                              })()}
                            </span>
                          </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Link href={`/api/manage-new?tab=test&apiName=${encodeURIComponent(api.name)}`}>
                        <Button variant="outline" size="sm" data-testid={`test-api-${api.id}`}>
                          <IconRun className="w-4 h-4 mr-1" />
                          Test
                        </Button>
                      </Link>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="destructive"
                            size="sm"
                            data-testid={`delete-api-${api.id}`}
                            disabled={isDeleting === api.id}
                          >
                            {isDeleting === api.id ? (
                              <IconLoading className="w-4 h-4 mr-1 animate-spin" />
                            ) : (
                              <IconDelete className="w-4 h-4 mr-1" />
                            )}
                            Delete
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete API</AlertDialogTitle>
                            <AlertDialogDescription>
                              Are you sure you want to delete the API "{api.name}"? This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteApi(api)}
                              className="bg-red-600 hover:bg-red-700"
                              disabled={isDeleting === api.id}
                            >
                              {isDeleting === api.id ? (
                                <>
                                  <IconLoading className="w-4 h-4 mr-2 animate-spin" />
                                  Deleting...
                                </>
                              ) : (
                                "Delete"
                              )}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Documents Vectorized Section */}
      {openSection === 'documentsVectorized' && (
        <Card variant="elevated" className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IconBadge icon={IconDocument} size="sm" variant="success" />
              Documents Vectorization Analytics
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingDocVectorized ? (
              <div className="flex items-center justify-center p-8">
                <LoadingSpinner />
                <span className="ml-2 text-sm text-muted-foreground">Loading document vectorization data...</span>
              </div>
            ) : docVectorizedError ? (
              <div className="text-center py-8">
                <IconDocument className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">Failed to load document vectorization data</p>
                <p className="text-sm text-muted-foreground mt-2">{docVectorizedError.message}</p>
              </div>
            ) : !documentVectorizedData ? (
              <div className="text-center py-8">
                <IconDocument className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No document vectorization data available</p>
              </div>
            ) : (
            <div className="space-y-6">
              {/* Summary Stats Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-green-200 dark:border-green-800">
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-green-600 dark:text-green-400">Success Rate</p>
                        <p className="text-3xl font-bold text-green-700 dark:text-green-300 mt-2">
                          {documentVectorizedData.success_rate_percent}%
                        </p>
                      </div>
                      <div className="p-3 bg-green-100 dark:bg-green-900 rounded-full">
                        <IconTarget className="w-8 h-8 text-green-600 dark:text-green-400" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-blue-50 to-cyan-50 dark:from-blue-950 dark:to-cyan-950 border-blue-200 dark:border-blue-800">
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium" style={theme === 'horizon-ui' ? { color: '#A3AED0' } : { color: undefined }}><span className={theme !== 'horizon-ui' ? 'text-blue-600 dark:text-blue-400' : ''}>Total Documents</span></p>
                        <p className="text-3xl font-bold mt-2" style={theme === 'horizon-ui' ? { color: '#2B3674' } : { color: undefined }}><span className={theme !== 'horizon-ui' ? 'text-blue-700 dark:text-blue-300' : ''}>{documentVectorizedData.total_documents}</span></p>
                      </div>
                      <div className="p-3 rounded-full" style={theme === 'horizon-ui' ? { background: '#4318FF', boxShadow: '0 4px 16px rgba(67,24,255,0.30)' } : { background: undefined }} >
                        <IconDocument className="w-8 h-8" style={theme === 'horizon-ui' ? { color: '#ffffff' } : { color: undefined }} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <Card
                  className={theme !== 'horizon-ui' ? 'bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 border-purple-200 dark:border-purple-800' : ''}
                  style={theme === 'horizon-ui' ? { background: '#FFFFFF', border: '1px solid #E0E5F2', borderRadius: '20px', boxShadow: '0px 18px 40px rgba(112,144,176,0.12)' } : {}}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium" style={theme === 'horizon-ui' ? { color: '#A3AED0' } : { color: undefined }}><span className={theme !== 'horizon-ui' ? 'text-purple-600 dark:text-purple-400' : ''}>Avg Chunks/Doc</span></p>
                        <p className="text-3xl font-bold mt-2" style={theme === 'horizon-ui' ? { color: '#2B3674' } : { color: undefined }}><span className={theme !== 'horizon-ui' ? 'text-purple-700 dark:text-purple-300' : ''}>{documentVectorizedData.average_chunks_per_document}</span></p>
                      </div>
                      <div className="p-3 rounded-full" style={theme === 'horizon-ui' ? { background: '#7551FF', boxShadow: '0 4px 16px rgba(117,81,255,0.30)' } : { background: undefined }}>
                        <IconChart className="w-8 h-8" style={theme === 'horizon-ui' ? { color: '#ffffff' } : { color: undefined }} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Success Rate Pie Chart */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center">
                      <IconPieChart className="w-4 h-4 mr-2 text-green-600" />
                      Success vs Failure Rate
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={[
                            { name: 'Success', value: documentVectorizedData.success_rate_percent, fill: '#10b981' },
                            { name: 'Failure', value: 100 - documentVectorizedData.success_rate_percent, fill: '#ef4444' }
                          ]}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ name, value }) => `${name}: ${value}%`}
                          outerRadius={80}
                          dataKey="value"
                        >
                          <Cell key="success" fill="#10b981" />
                          <Cell key="failure" fill="#ef4444" />
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                {/* Documents Per Process Bar Chart */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center">
                      <IconChart className="w-4 h-4 mr-2 text-blue-600" />
                      Documents Per Process
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={documentVectorizedData.documents_per_process}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis 
                          dataKey="process_name" 
                          stroke="#6b7280"
                          fontSize={12}
                        />
                        <YAxis stroke="#6b7280" fontSize={12} />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                            border: '1px solid #e5e7eb',
                            borderRadius: '8px',
                            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                          }}
                        />
                        <Bar
                          dataKey="total_documents"
                          fill={theme === 'horizon-ui' ? 'url(#colorDocumentsHorizon)' : 'url(#colorDocuments)'}
                          radius={[8, 8, 0, 0]}
                        />
                        <defs>
                          <linearGradient id="colorDocuments" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.9}/>
                            <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.9}/>
                          </linearGradient>
                          <linearGradient id="colorDocumentsHorizon" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4318FF" stopOpacity={0.9}/>
                            <stop offset="95%" stopColor="#6AD2FF" stopOpacity={0.85}/>
                          </linearGradient>
                        </defs>
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>

              {/* Failure Stages Details */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center">
                    <IconAlert className="w-4 h-4 mr-2 text-orange-600" />
                    Failure Rate Per Stage
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Embedding Stage */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-sm flex items-center">
                          <IconDatabase className="w-4 h-4 mr-2 text-purple-600" />
                          Embedding Stage
                        </h4>
                      </div>
                      {(documentVectorizedData.failure_rate_per_stage?.embedding ?? []).map((item: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-purple-50 dark:bg-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-800">
                          <div className="flex items-center space-x-2">
                            <Badge variant="secondary" className="bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200">
                              {item.status}
                            </Badge>
                          </div>
                          <span className="text-2xl font-bold text-purple-700 dark:text-purple-300">{item.count}</span>
                        </div>
                      ))}
                    </div>

                    {/* Export Stage */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-sm flex items-center">
                          <IconArrowUpCircle className="w-4 h-4 mr-2 text-cyan-600" />
                          Export Stage
                        </h4>
                      </div>
                      {(documentVectorizedData.failure_rate_per_stage?.export ?? []).map((item: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-cyan-50 dark:bg-cyan-950/30 rounded-lg border border-cyan-200 dark:border-cyan-800">
                          <div className="flex items-center space-x-2">
                            <Badge variant="secondary" className="bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200">
                              {item.status}
                            </Badge>
                          </div>
                          <span className="text-2xl font-bold text-cyan-700 dark:text-cyan-300">{item.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Metadata */}
              <div className="flex items-center justify-between text-sm text-muted-foreground border-t pt-4">
                <div className="flex items-center space-x-2">
                  <IconClock className="w-4 h-4" />
                  <span>Generated: {new Date(documentVectorizedData.generated_at).toLocaleString()}</span>
                </div>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => window.location.reload()}
                >
                  <IconRefresh className="w-4 h-4 mr-2" />
                  Refresh Data
                </Button>
              </div>
            </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* API Metrics Section */}
      {openSection === 'apiMetrics' && (
        <Card variant="elevated" className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IconBadge icon={IconActivity} size="sm" variant="primary" />
              API Call Metrics
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingMetrics ? (
              <div className="flex items-center justify-center p-8">
                <LoadingSpinner />
                <span className="ml-2 text-sm text-muted-foreground">Loading metrics data...</span>
              </div>
            ) : metricsData ? (
              <ApiMetricsTabbed
                metricsData={metricsData}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                queries={queries}
                filteredQueries={filteredQueries}
                dailyData={dailyData}
                apiBreakdownData={apiBreakdownData}
                mostActiveApi={mostActiveApi}
                mostActiveApiCalls={mostActiveApiCalls}
                failedQueriesCount={failedQueriesCount}
                getGradientColor={getGradientColor}
                COLORS={COLORS}
                theme={theme}
              />
            ) : (
              <div className="text-center py-8">
                <IconActivity className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No metrics data available</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      </div>
    </div>
  );
}
