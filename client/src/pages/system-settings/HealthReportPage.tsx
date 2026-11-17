import { useCallback, useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import { safeHref } from "@/lib/safeHref";
import {
  Activity,
  Cpu,
  HardDrive,
  Database,
  Server,
  Wifi,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Zap,
  BarChart3,
  Globe,
  ChevronDown,
  ChevronRight,
  X,
} from "lucide-react";

interface ErrorLog {
  id: string;
  timestamp: string;
  service: string;
  severity: "low" | "medium" | "high" | "critical";
  message: string;
}

interface ApiEndpoint {
  endpoint: string;
  method: string;
  avgResponseTime: number;
  requests24h: number;
  errorRate: number;
  status: "healthy" | "degraded" | "down";
}

export default function HealthReportPage() {
  const { toast } = useToast();
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  // Fetch system health data with CQRS policy
  const { data: healthData, isLoading: healthLoading, isFetching: healthFetching, refetch: refetchHealth, error: healthError } = useQuery({
    queryKey: ["system-health"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.SYSTEM.HEALTH);
        console.log('🔍 Fetching system health from:', url);

        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        console.log('Health Response status:', response.status, response.statusText);

        if (!response.ok) {
          const errorText = await response.text();
          console.error('❌ Health API error:', errorText);
          throw new Error(`Failed to fetch health data: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        console.log('✅ Health API Response:', data);
        
        // Transform the response to ensure we have an array format for services
        if (data && !Array.isArray(data) && !data.services) {
          // If we get a single service object, wrap it in an array
          return {
            services: [data],
            overall_status: data.status || data.health || "unknown"
          };
        }
        
        return data;
      } catch (error) {
        console.error('Error fetching health data:', error);
        throw error;
      }
    },
    staleTime: 30000, // CQRS: 30 seconds cache
    retry: 3,
    refetchOnWindowFocus: false,
  });

  // Fetch worker health detailed data with CQRS policy
  const { data: workersData, isLoading: workersLoading, isFetching: workersFetching, refetch: refetchWorkers, error: workersError } = useQuery({
    queryKey: ["workers-health"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.SYSTEM.WORKERS_DETAILED);
        console.log('🔍 Fetching workers health from:', url);

        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        console.log('Workers Response status:', response.status, response.statusText);

        if (!response.ok) {
          const errorText = await response.text();
          console.error('❌ Workers API error:', errorText);
          throw new Error(`Failed to fetch workers data: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        console.log('✅ Workers API Response:', data);
        
        // Transform the response to ensure we have proper format
        if (Array.isArray(data)) {
          return { workers: data };
        }
        
        return data;
      } catch (error) {
        console.error('Error fetching workers data:', error);
        throw error;
      }
    },
    staleTime: 30000, // CQRS: 30 seconds cache
    retry: 3,
    refetchOnWindowFocus: false,
  });

  // API endpoints health
  const [apiEndpoints] = useState<ApiEndpoint[]>([
    { endpoint: "/api/search", method: "POST", avgResponseTime: 124, requests24h: 45230, errorRate: 0.2, status: "healthy" },
    { endpoint: "/api/upload", method: "POST", avgResponseTime: 456, requests24h: 12340, errorRate: 1.5, status: "healthy" },
    { endpoint: "/api/process", method: "POST", avgResponseTime: 2340, requests24h: 8920, errorRate: 0.8, status: "healthy" },
    { endpoint: "/api/embeddings", method: "POST", avgResponseTime: 890, requests24h: 23450, errorRate: 0.5, status: "healthy" },
    { endpoint: "/api/collections", method: "GET", avgResponseTime: 67, requests24h: 5670, errorRate: 0.1, status: "healthy" },
  ]);

  // Error logs
  const [errorLogs] = useState<ErrorLog[]>([
    { id: "1", timestamp: "2024-12-24T11:45:00", service: "File Storage", severity: "medium", message: "Slow response time detected" },
    { id: "2", timestamp: "2024-12-24T10:30:00", service: "Processing Queue", severity: "low", message: "Queue size increased to 150 items" },
    { id: "3", timestamp: "2024-12-24T09:15:00", service: "API Gateway", severity: "low", message: "Rate limit reached for IP 192.168.1.100" },
    { id: "4", timestamp: "2024-12-24T08:00:00", service: "Database - Replica", severity: "medium", message: "Replication lag detected (5s)" },
  ]);

  const refreshInProgress = healthFetching || workersFetching;

  const refreshHealthData = useCallback(async (showToast = true) => {
    try {
      const [healthResult, workersResult] = await Promise.all([
        refetchHealth(),
        refetchWorkers(),
      ]);
      const refreshError = healthResult.error || workersResult.error;

      if (healthResult.isError || workersResult.isError) {
        if (showToast) {
          toast({
            title: "Refresh Failed",
            description: refreshError instanceof Error ? refreshError.message : "Failed to refresh some health data. Please try again.",
            variant: "destructive",
            duration: 5000,
          });
        }
        return false;
      }

      setLastRefresh(new Date());
      if (showToast) {
        toast({
          title: "Health Data Refreshed",
          description: "All metrics updated successfully",
          duration: 3000,
        });
      }
      return true;
    } catch (error) {
      console.error('Error refreshing data:', error);
      if (showToast) {
        toast({
          title: "Refresh Failed",
          description: error instanceof Error ? error.message : "Failed to refresh some health data. Please try again.",
          variant: "destructive",
          duration: 5000,
        });
      }
      return false;
    }
  }, [refetchHealth, refetchWorkers, toast]);

  const handleRefresh = useCallback(() => refreshHealthData(), [refreshHealthData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      void refreshHealthData(false);
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshHealthData]);

  // Handle API errors
  useEffect(() => {
    if (healthError) {
      toast({
        title: "Health Service Unavailable",
        description: "Unable to connect to health monitoring service. Please check if the service is running and try again.",
        variant: "destructive",
        duration: 5000,
      });
    }
  }, [healthError, toast]);

  useEffect(() => {
    if (workersError) {
      toast({
        title: "Workers Service Unavailable", 
        description: "Unable to connect to workers monitoring service. Please check if the service is running and try again.",
        variant: "destructive",
        duration: 5000,
      });
    }
  }, [workersError, toast]);

  const toggleRow = (key: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(key)) {
      newExpanded.delete(key);
    } else {
      newExpanded.add(key);
    }
    setExpandedRows(newExpanded);
  };

  // Helper function to check if a value is an object or array
  const isExpandable = (value: any): boolean => {
    if (value === null || value === undefined) return false;
    
    // Check for non-empty objects with multiple properties or complex nested structure
    if (typeof value === "object" && !Array.isArray(value)) {
      const keys = Object.keys(value);
      if (keys.length === 0) return false;
      
      // Consider expandable if:
      // 1. Has more than 2 properties, OR
      // 2. Has nested objects/arrays, OR 
      // 3. Has properties with long string values
      return keys.length > 2 || 
             keys.some(key => typeof value[key] === 'object' && value[key] !== null) ||
             keys.some(key => typeof value[key] === 'string' && value[key].length > 50);
    }
    
    // Check for non-empty arrays with objects
    if (Array.isArray(value) && value.length > 0) {
      return value.some(item => typeof item === "object" && item !== null);
    }
    
    return false;
  };

  // Helper function to get all column headers from dynamic data
  const getColumns = (data: any[]): string[] => {
    if (!data || data.length === 0) return [];
    const columns = new Set<string>();
    data.forEach(item => {
      Object.keys(item).forEach(key => {
        // Include all keys in the main table except for highly complex expandable ones
        if (!isExpandable(item[key]) || 
            (typeof item[key] === 'object' && item[key] !== null && 
             Object.keys(item[key]).length <= 2)) {
          columns.add(key);
        }
      });
    });
    return Array.from(columns);
  };

  // Helper function to get service columns excluding 'key' and 'details'
  const getServiceColumns = (data: any[]): string[] => {
    const allColumns = getColumns(data);
    return allColumns.filter(col => 
      col.toLowerCase() !== 'key' && 
      col.toLowerCase() !== 'details'
    );
  };

  const getComponentStatuses = (components: any): Array<[string, any]> => {
    if (Array.isArray(components)) {
      return components.map((component, index) => [
        component?.name ?? `Component ${index + 1}`,
        component && typeof component === "object" && "status" in component
          ? component.status
          : component,
      ]);
    }

    if (components && typeof components === "object") {
      return Object.entries(components).map(([name, component]) => [
        name,
        component && typeof component === "object" && "status" in component
          ? component.status
          : component,
      ]);
    }

    return [];
  };

  const getComponentLabel = (componentName: string): string => {
    const normalizedName = componentName.toLowerCase().replace(/[_\s-]/g, "");
    const labels: Record<string, string> = {
      metadatabase: "Database",
      scheduler: "Job Dispatcher",
      trigger: "Event Listener",
      triggerer: "Event Listener",
      dagprocessor: "Workflow Parser",
    };

    return labels[normalizedName] ?? componentName.replace(/[_-]/g, " ");
  };

  // Helper function to render cell value
  const renderCellValue = (value: any): React.ReactNode => {
    if (value === null || value === undefined) return <span className="text-muted-foreground">-</span>;
    if (typeof value === "boolean") return (
      <Badge variant="outline" className={value ? "text-green-600" : "text-red-600"}>
        {value ? "Yes" : "No"}
      </Badge>
    );
    if (typeof value === "string") {
      // Check if it's a status field and render badge
      const lowerValue = value.toLowerCase();
      if (lowerValue === "healthy") {
        return <Badge className="bg-green-100 text-green-800 border-green-200 whitespace-nowrap inline-flex items-center max-w-[150px]"><CheckCircle className="h-3 w-3 mr-1 flex-shrink-0" /><span className="truncate">Healthy</span></Badge>;
      }
      if (lowerValue === "responding" || lowerValue === "active") {
        return <Badge className="bg-green-100 text-green-800 border-green-200 whitespace-nowrap inline-flex items-center max-w-[150px]"><CheckCircle className="h-3 w-3 mr-1 flex-shrink-0" /><span className="truncate">{value}</span></Badge>;
      }
      if (lowerValue === "degraded" || lowerValue === "warning" || lowerValue === "unhealthy") {
        return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200 whitespace-nowrap inline-flex items-center max-w-[150px]"><AlertTriangle className="h-3 w-3 mr-1 flex-shrink-0" /><span className="truncate">{value}</span></Badge>;
      }
      // `unresponsive`: a queue whose consumers answered no ping and has no last-seen record.
      if (lowerValue === "down" || lowerValue === "not responding" || lowerValue === "critical" || lowerValue === "unresponsive") {
        return <Badge className="bg-red-100 text-red-800 border-red-200 whitespace-nowrap inline-flex items-center max-w-[150px]"><XCircle className="h-3 w-3 mr-1 flex-shrink-0" /><span className="truncate">{value}</span></Badge>;
      }
      // `unknown`: e.g. the search reranker before the first search needed it.
      if (lowerValue === "idle" || lowerValue === "inactive" || lowerValue === "unknown") {
        return <Badge variant="secondary" className="whitespace-nowrap inline-flex items-center max-w-[150px]"><Clock className="h-3 w-3 mr-1 flex-shrink-0" /><span className="truncate">{value}</span></Badge>;
      }
      // Handle URLs and long text
      if (value.startsWith('http')) {
        return (
          <a href={safeHref(value)} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 underline block max-w-[200px] truncate" title={value}>
            {value.length > 30 ? `${value.substring(0, 30)}...` : value}
          </a>
        );
      }
      // Handle long text values
      if (value.length > 25) {
        return (
          <span className="text-sm block max-w-[200px] truncate" title={value}>
            {value}
          </span>
        );
      }
    }
    if (typeof value === "number") {
      return <span className="font-mono text-sm">{value.toLocaleString()}</span>;
    }
    if (typeof value === "object") {
      // For expandable complex objects, show indicator
      if (isExpandable(value)) {
        return <span className="text-xs text-muted-foreground italic">View details ⤴</span>;
      }
      
      // For simple objects, try to display them in a readable way
      if (!Array.isArray(value) && value !== null) {
        const keys = Object.keys(value);
        if (keys.length === 1) {
          // Single property object - show the value
          const key = keys[0];
          return renderCellValue(value[key]);
        } else if (keys.length <= 2) {
          // Small object - show key-value pairs
          return (
            <div className="text-xs space-y-1">
              {keys.map(key => (
                <div key={key} className="flex gap-1">
                  <span className="font-medium text-muted-foreground">{key}:</span>
                  <span>{String(value[key])}</span>
                </div>
              ))}
            </div>
          );
        }
      }
      
      // Fallback to JSON for other objects/arrays
      return (
        <pre className="text-xs bg-muted p-2 rounded overflow-auto max-w-xs">
          {JSON.stringify(value, null, 2)}
        </pre>
      );
    }
    return <span className="text-sm">{String(value)}</span>;
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "low":
        return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Low</Badge>;
      case "medium":
        return <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">Medium</Badge>;
      case "high":
        return <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">High</Badge>;
      case "critical":
        return <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Critical</Badge>;
      default:
        return <Badge variant="outline">Unknown</Badge>;
    }
  };

  const overallHealth = healthData?.overall_status || healthData?.status || "Unknown";

  // Extract services array from health data - handle different response formats
  const services = Array.isArray(healthData?.services) ? healthData.services 
    : Array.isArray(healthData) ? healthData 
    : [];
  
  // Get columns for services table (excluding key and details)
  const serviceColumns = getServiceColumns(services);

  // Extract workers array from workers data - handle different response formats
  const workers = Array.isArray(workersData?.workers) ? workersData.workers
    : Array.isArray(workersData?.data) ? workersData.data
    : Array.isArray(workersData) ? workersData 
    : [];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Activity className="h-8 w-8 text-primary" />
            System Health Report
          </h1>
          <p className="text-muted-foreground mt-1">Real-time monitoring and diagnostics</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-sm text-muted-foreground">
            Last updated: {lastRefresh.toLocaleTimeString()}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { void handleRefresh(); }}
            disabled={refreshInProgress}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshInProgress ? 'animate-spin' : ''}`} />
            {refreshInProgress ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Button
            variant={autoRefresh ? "default" : "outline"}
            size="sm"
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            {autoRefresh ? "Auto-refresh On" : "Auto-refresh Off"}
          </Button>
        </div>
      </div>

      {/* Detailed Tabs */}
      <Tabs defaultValue="services" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 lg:w-auto">
          <TabsTrigger value="services">Services</TabsTrigger>
          <TabsTrigger value="resources">Active Workers</TabsTrigger>
        </TabsList>

        {/* Services Tab */}
        <TabsContent value="services" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Service Health Status</CardTitle>
              <CardDescription>Monitor individual service health and availability</CardDescription>
            </CardHeader>
            <CardContent>
              {healthLoading ? (
                <div className="flex items-center justify-center p-8">
                  <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground mr-2" />
                  <span className="text-muted-foreground">Loading health data...</span>
                </div>
              ) : healthError ? (
                <div className="flex flex-col items-center justify-center p-8 text-center">
                  <XCircle className="h-12 w-12 text-red-500 mb-4" />
                  <div className="text-lg font-medium text-red-700 mb-2">Service Connection Failed</div>
                  <div className="text-sm text-muted-foreground mb-4">
                    Unable to fetch health data from the monitoring service.
                  </div>
                  <Button variant="outline" onClick={() => refetchHealth()}>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Retry
                  </Button>
                </div>
              ) : services.length === 0 ? (
                <div className="text-center p-8 text-muted-foreground">
                  <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <div>No service health data available</div>
                </div>
              ) : (
                <div className="rounded-lg border overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          {serviceColumns.map((col) => (
                            <TableHead key={col} className="font-semibold capitalize whitespace-nowrap">
                              {col.replace(/_/g, " ")}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {services.map((service: any, idx: number) => {
                          const rowKey = `service-${idx}`;
                          const componentStatuses = getComponentStatuses(service.details?.components);
                          // search_apis: details.failed = [{name, reason}] when an API failed to load at boot.
                          // search_reranker: details.last_error / retry_in_seconds when the model could not load.
                          const failedApis: Array<{ name?: string; reason?: string }> = Array.isArray(service.details?.failed) ? service.details.failed : [];
                          const lastError: string | undefined = typeof service.details?.last_error === 'string' ? service.details.last_error : undefined;
                          const retryIn: number | undefined = typeof service.details?.retry_in_seconds === 'number' ? service.details.retry_in_seconds : undefined;
                          const hasExpandableData = componentStatuses.length > 0 || failedApis.length > 0 || Boolean(lastError);
                          const isExpanded = expandedRows.has(rowKey);

                          return (
                            <>
                              <TableRow key={rowKey} className="hover:bg-muted/30 transition-colors">
                                {serviceColumns.map((col) => (
                                  <TableCell key={col} className="font-medium">
                                    {col.toLowerCase() === 'name' ? (
                                      <div className="flex items-center gap-2">
                                        {hasExpandableData && (
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 w-7 p-0 flex-shrink-0"
                                            onClick={() => toggleRow(rowKey)}
                                            title={isExpanded ? "Collapse details" : "Expand details"}
                                            aria-label={isExpanded ? "Collapse component statuses" : "Expand component statuses"}
                                            aria-expanded={isExpanded}
                                          >
                                            {isExpanded ? (
                                              <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                            ) : (
                                              <ChevronRight className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                            )}
                                          </Button>
                                        )}
                                        <div className="max-w-xs">
                                          {renderCellValue(service[col])}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="max-w-xs">
                                        {renderCellValue(service[col])}
                                      </div>
                                    )}
                                  </TableCell>
                                ))}
                              </TableRow>
                              {hasExpandableData && isExpanded && (
                                <TableRow>
                                  <TableCell colSpan={serviceColumns.length} className="bg-muted/20 p-0">
                                    <div className="px-4 py-4">
                                      
                                      {failedApis.length > 0 && (
                                        <div className="mb-3 rounded-md border border-yellow-200 bg-yellow-50 dark:bg-yellow-500/10">
                                          <p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-yellow-800 dark:text-yellow-300">
                                            Search APIs that failed to load at boot ({failedApis.length})
                                          </p>
                                          <div className="divide-y divide-yellow-200">
                                            {failedApis.map((f, i) => (
                                              <div key={`${f.name}-${i}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 px-4 py-2.5 text-sm">
                                                <span className="truncate font-medium" title={f.name}>{f.name || '—'}</span>
                                                <span className="break-words text-muted-foreground">{f.reason || '—'}</span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                      {lastError && (
                                        <div className="mb-3 rounded-md border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm dark:bg-yellow-500/10">
                                          <p className="text-xs font-semibold uppercase tracking-wide text-yellow-800 dark:text-yellow-300">Last error</p>
                                          <p className="mt-1 break-words">{lastError}</p>
                                          {retryIn !== undefined && (
                                            <p className="mt-1 text-xs text-muted-foreground">Next load attempt in {Math.round(retryIn)}s</p>
                                          )}
                                        </div>
                                      )}
                                      {componentStatuses.length > 0 && (
                                      <div className="divide-y rounded-md border bg-white dark:bg-background">
                                        {componentStatuses.map(([componentName, status]) => (
                                          <div key={componentName} className="grid min-w-0 grid-cols-[minmax(0,3.10fr)_minmax(0,1.88fr)] items-center px-4 py-3.5">
                                            <span className="truncate text-sm font-medium">{getComponentLabel(componentName)}</span>
                                            <div className="justify-self-start">{renderCellValue(status)}</div>
                                          </div>
                                        ))}
                                      </div>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )}
                            </>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Active Workers Tab (previously Resources) */}
        <TabsContent value="resources" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Active Workers</CardTitle>
              <CardDescription>Detailed worker health and status information</CardDescription>
            </CardHeader>
            <CardContent>
              {workersLoading ? (
                <div className="flex items-center justify-center p-8">
                  <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground mr-2" />
                  <span className="text-muted-foreground">Loading worker data...</span>
                </div>
              ) : workersError ? (
                <div className="flex flex-col items-center justify-center p-8 text-center">
                  <XCircle className="h-12 w-12 text-red-500 mb-4" />
                  <div className="text-lg font-medium text-red-700 mb-2">Workers Service Connection Failed</div>
                  <div className="text-sm text-muted-foreground mb-4">
                    Unable to fetch worker data from the monitoring service.
                  </div>
                  <Button variant="outline" onClick={() => refetchWorkers()}>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Retry
                  </Button>
                </div>
              ) : !Array.isArray(workers) || workers.length === 0 ? (
                <div className="text-center p-8 text-muted-foreground">
                  <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <div>No worker data available</div>
                </div>
              ) : (
                <div className="rounded-lg border overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          {(() => {
                            // Get all column headers dynamically from workers data
                            const workerColumns = getColumns(workers);
                            return workerColumns.map((col) => (
                              <TableHead key={col} className="font-semibold capitalize whitespace-nowrap">
                                {col.replace(/_/g, " ")}
                              </TableHead>
                            ));
                          })()}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {workers.map((worker: any, idx: number) => {
                          const workerKey = `worker-${idx}`;
                          const isExpanded = expandedRows.has(workerKey);
                          const workerColumns = getColumns(workers);
                          
                          // Extract main properties and nested properties
                          const mainProps: any = {};
                          const nestedProps: any = {};
                          
                          Object.keys(worker).forEach(key => {
                            if (isExpandable(worker[key])) {
                              nestedProps[key] = worker[key];
                            } else {
                              mainProps[key] = worker[key];
                            }
                          });
                          
                          const hasNested = Object.keys(nestedProps).length > 0;

                          return (
                            <>
                              <TableRow key={workerKey} className="hover:bg-muted/30 transition-colors">
                                {workerColumns.map((col) => (
                                  <TableCell key={col} className="font-medium">
                                    {col.toLowerCase().includes('name') || col.toLowerCase() === 'worker_name' ? (
                                      <div className="flex items-center gap-2">
                                        {hasNested && (
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-6 w-6 p-0 hover:bg-blue-100 dark:hover:bg-blue-950 flex-shrink-0"
                                            onClick={() => toggleRow(workerKey)}
                                            title={isExpanded ? "Collapse details" : "Expand details"}
                                          >
                                            {isExpanded ? (
                                              <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                            ) : (
                                              <ChevronRight className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                            )}
                                          </Button>
                                        )}
                                        <div className="max-w-xs">
                                          {(col === 'worker_name' || col === 'machine_name') && worker[col] == null
                                            ? <span className="italic text-muted-foreground">{col === 'worker_name' ? 'unknown worker' : 'unknown machine'}</span>
                                            : renderCellValue(worker[col])}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="max-w-xs">
                                        {renderCellValue(worker[col])}
                                      </div>
                                    )}
                                  </TableCell>
                                ))}
                              </TableRow>
                              {hasNested && isExpanded && (
                                <TableRow>
                                  <TableCell colSpan={workerColumns.length} className="bg-muted/20 p-0">
                                    <div className="p-4 space-y-3">
                                      <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                                        <span>Additional Details</span>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => toggleRow(workerKey)}
                                          className="h-6 w-6 p-0 ml-auto"
                                          title="Collapse details"
                                        >
                                          <X className="h-3 w-3" />
                                        </Button>
                                      </div>
                                      {Object.keys(worker).map(key => {
                                        const value = worker[key];
                                        // Show all properties, not just expandable ones
                                        if (isExpandable(value)) {
                                          return (
                                            <div key={key} className="space-y-2">
                                              <div className="text-sm font-semibold capitalize flex items-center gap-2">
                                                <span className="bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 px-2 py-1 rounded text-xs font-medium">
                                                  {key.replace(/_/g, " ")}
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                  {Array.isArray(value) ? `${value.length} items` : `${Object.keys(value).length} properties`}
                                                </span>
                                              </div>
                                              <div className="bg-background rounded-lg p-3 border">
                                                {Array.isArray(value) ? (
                                                  <div className="space-y-2">
                                                    {value.map((item, index) => (
                                                      <div key={index} className="p-2 bg-muted/50 rounded">
                                                        <div className="text-xs font-medium text-muted-foreground mb-1">Item {index + 1}</div>
                                                        {typeof item === 'object' ? (
                                                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                                                            {Object.entries(item).map(([itemKey, itemValue]) => (
                                                              <div key={itemKey} className="flex flex-col space-y-1">
                                                                <span className="font-medium text-muted-foreground capitalize text-xs">
                                                                  {itemKey.replace(/_/g, " ")}
                                                                </span>
                                                                <span className="break-words">{renderCellValue(itemValue)}</span>
                                                              </div>
                                                            ))}
                                                          </div>
                                                        ) : (
                                                          <span className="text-sm font-mono">{String(item)}</span>
                                                        )}
                                                      </div>
                                                    ))}
                                                  </div>
                                                ) : (
                                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
                                                    {Object.entries(value).map(([subKey, subValue]) => (
                                                      <div key={subKey} className="flex flex-col space-y-1">
                                                        <span className="font-medium text-muted-foreground capitalize text-xs">
                                                          {subKey.replace(/_/g, " ")}
                                                        </span>
                                                        <span className="break-words">{renderCellValue(subValue)}</span>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        } else {
                                          // Show simple properties that aren't in the main table
                                          const workerColumns = getColumns(workers);
                                          if (!workerColumns.includes(key)) {
                                            return (
                                              <div key={key} className="flex justify-between items-center py-1 border-b border-muted/30">
                                                <span className="text-sm font-medium text-muted-foreground capitalize">
                                                  {key.replace(/_/g, " ")}
                                                </span>
                                                <span className="text-sm">{renderCellValue(value)}</span>
                                              </div>
                                            );
                                          }
                                        }
                                        return null;
                                      })}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )}
                            </>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>
    </div>
  );
}
