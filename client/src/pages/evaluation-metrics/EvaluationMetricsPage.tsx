import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useActiveApisData } from "@/hooks/useDashboardData";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  PieChart,
  Pie,
  Cell,
  Area,
  AreaChart,
  Line,
} from "recharts";
import {
  Upload,
  FileJson,
  Play,
  BarChart3,
  TrendingUp,
  CheckCircle,
  AlertCircle,
  Activity,
  Search,
  Filter,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Target,
  Zap,
  Layers,
  Database,
} from "lucide-react";
import { MetricCard } from "@/components/MetricCard";
import { motion } from "framer-motion";

interface MetricsData {
  aggregated_metrics: {
    total_queries: number;
    successful_queries: number;
    failed_queries: number;
    success_rate: number;
    queries_found_expected_doc: number;
    top_result_accuracy: number;
    "Avg_Doc_P@1": number;
    "Avg_Doc_R@1": number;
    "Avg_Doc_P@3": number;
    "Avg_Doc_R@3": number;
    "Avg_Doc_P@5": number;
    "Avg_Doc_R@5": number;
    Avg_Doc_MRR: number;
    avg_relevance_score: number;
    avg_first_relevant_position: number;
    avg_unique_docs_per_query: number;
    avg_expected_doc_coverage: number;
  };
  individual_results: any[];
}

export default function EvaluationMetricsPage() {
  const { toast } = useToast();
  const [selectedEndpoint, setSelectedEndpoint] = useState<string>("");
  const [selectedFramework, setSelectedFramework] = useState<string>("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
  const [metricsData, setMetricsData] = useState<MetricsData | null>(null);
  const [isSampleData, setIsSampleData] = useState(false); // Track if current data is sample
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [evaluationProgress, setEvaluationProgress] = useState<string>("");

  const itemsPerPage = 20;

  // Chart colors
  const CHART_COLORS = [
    '#3b82f6', // blue
    '#10b981', // green  
    '#f59e0b', // yellow
    '#ef4444', // red
    '#8b5cf6', // purple
    '#06b6d4', // cyan
  ];

  // Safe number formatting to prevent toFixed errors
  const safeToFixed = (value: any, decimals: number = 2): string => {
    const num = Number(value);
    return (!isNaN(num) && isFinite(num)) ? num.toFixed(decimals) : '0.' + '0'.repeat(decimals);
  };

  const safePercent = (value: any, decimals: number = 1): string => {
    const num = Number(value);
    return (!isNaN(num) && isFinite(num)) ? (num * 100).toFixed(decimals) : '0.' + '0'.repeat(decimals);
  };

  // Fetch available APIs
  const { data: apisResponse, isLoading: isLoadingApis, error: apisError } = useActiveApisData();
  const availableApis = apisResponse?.data || [];

  const selectedApiDetails = availableApis.find((api: any) => api.id === selectedEndpoint);

  // Function to load static metrics data
  const loadStaticMetrics = async () => {
    setIsLoadingMetrics(true);
    setCurrentPage(1); // Reset pagination
    try {
      const response = await fetch("/metrics/Evaluation/user_evaluation_results.json");
      if (!response.ok) {
        throw new Error("Failed to load metrics data");
      }
      const data = await response.json();
      setMetricsData(data);
      setIsSampleData(true); // Mark as sample data
      toast({
        title: "Success",
        description: "Sample evaluation metrics loaded successfully",
      });
    } catch (error) {
      console.error("Error loading static metrics:", error);
      toast({
        title: "Error",
        description: "Could not load sample metrics. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoadingMetrics(false);
    }
  };

  // Process the metrics data to handle actual API response structure
  const processMetricsData = (rawData: any) => {
    // Optimize logging - don't stringify large objects
    console.log('🔍 processMetricsData - Total results:', rawData?.individual_results?.length || 0);
    
    if (!rawData) return null;
    
    // Handle case where there's an error in aggregated_metrics
    if (rawData.aggregated_metrics && rawData.aggregated_metrics.error) {
      console.warn('⚠️ API returned error in aggregated_metrics:', rawData.aggregated_metrics.error);
      // Still try to process individual results if they exist
    }
    
    // Use more lenient filtering for individual_results
    const validResults = rawData.individual_results ? rawData.individual_results.filter((result: any) => {
      const hasData = result && typeof result === 'object' && Object.keys(result).length > 1;
      const hasIdentifier = result.question || result.query || result.id;
      return hasData && hasIdentifier;
    }) : [];
    
    console.log(`🔍 Processed ${validResults.length} valid results from ${rawData.individual_results?.length || 0} total`);
    
    // Create a proper aggregated_metrics if it doesn't exist or has errors
    let processedAggregatedMetrics = rawData.aggregated_metrics;
    if (!processedAggregatedMetrics || processedAggregatedMetrics.error) {
      console.log('🔧 Creating fallback aggregated_metrics');
      processedAggregatedMetrics = {
        total_queries: rawData.total_queries || validResults.length || 0,
        successful_queries: validResults.length,
        failed_queries: (rawData.total_queries || validResults.length) - validResults.length,
        success_rate: validResults.length > 0 ? validResults.length / (rawData.total_queries || validResults.length) : 0,
        ...processedAggregatedMetrics // Keep any existing fields
      };
    }
    
    return {
      ...rawData,
      aggregated_metrics: processedAggregatedMetrics,
      individual_results: validResults,
      processed_count: validResults.length
    };
  };

  // Handle file upload
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.type === "application/json") {
        setUploadedFile(file);
        toast({
          title: "File Uploaded",
          description: `${file.name} uploaded successfully`,
        });
      } else {
        toast({
          title: "Invalid File Type",
          description: "Please upload a JSON file",
          variant: "destructive",
        });
      }
    }
  };

  // Handle drag and drop
  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) {
      if (file.type === "application/json") {
        setUploadedFile(file);
        toast({
          title: "File Uploaded",
          description: `${file.name} uploaded successfully`,
        });
      } else {
        toast({
          title: "Invalid File Type",
          description: "Please upload a JSON file",
          variant: "destructive",
        });
      }
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };

  // Validation helper - check if all required fields are filled
  const isFormValid = () => {
    return !!(selectedEndpoint && selectedFramework && uploadedFile);
  };


  // Process metrics - Call backend API with FormData
  const handleProcess = async () => {
    // Validate all required fields
    if (!selectedEndpoint) {
      toast({
        title: "Missing Endpoint",
        description: "Please select an API endpoint",
        variant: "destructive",
      });
      return;
    }

    if (!uploadedFile) {
      toast({
        title: "Missing JSON File",
        description: "Please upload a JSON file with test data",
        variant: "destructive",
      });
      return;
    }

    if (!selectedFramework) {
      toast({
        title: "Missing Framework",
        description: "Please select an evaluation framework",
        variant: "destructive",
      });
      return;
    }

    setIsProcessing(true);
    setEvaluationProgress("🚀 Initializing evaluation process...");
    setCurrentPage(1); // Reset pagination

    try {
      // Get the selected API details
      const selectedApi = availableApis.find((api: any) => api.id === selectedEndpoint);
      
      // Construct the full API endpoint URL
      // The API data returns: { url: "/api/Manuals", endpoints: [...] }
      // We need to build: <EXTERNAL_API_BASE_URL>/api/Manuals/search
      const apiPrefix = selectedApi?.url || selectedApi?.prefix || "";
      
      // Get the external backend base URL from environment or use default
      const externalApiBase = import.meta.env.VITE_EXTERNAL_API_BASE_URL || "http://10.73.88.101:8000";
      
      // Construct full search endpoint URL
      let apiEndpoint = "";
      if (apiPrefix) {
        // Ensure prefix starts with /
        const normalizedPrefix = apiPrefix.startsWith('/') ? apiPrefix : `/${apiPrefix}`;
        // Build full URL: base + prefix + /search
        apiEndpoint = `${externalApiBase}${normalizedPrefix}/search`;
      } else {
        throw new Error("API endpoint not found. Please select a valid API.");
      }

      console.log("🔗 Target API endpoint:", apiEndpoint);
      console.log("📍 API Prefix:", apiPrefix);
      console.log("🌐 External API Base:", externalApiBase);
      setEvaluationProgress("📋 Validating JSON file format...");
      
      // Validate JSON format before sending
      const fileContent = await uploadedFile.text();
      try {
        JSON.parse(fileContent);
      } catch (parseError) {
        throw new Error("Invalid JSON file format");
      }

      setEvaluationProgress("📦 Preparing request payload...");

      // Prepare FormData payload matching API requirements (as shown in curl example)
      // API expects multipart/form-data with: api_endpoint, evaluation_framework, input_json (file)
      const formData = new FormData();
      formData.append('api_endpoint', apiEndpoint);
      formData.append('evaluation_framework', selectedFramework.toUpperCase());
      formData.append('input_json', uploadedFile);

      console.log("📤 Sending evaluation request:", {
        endpoint: apiEndpoint,
        framework: selectedFramework,
        fileName: uploadedFile.name,
        fileSize: uploadedFile.size
      });

      setEvaluationProgress("🌐 Sending evaluation request to backend API...");

      // Call the backend evaluation metrics endpoint
      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.METRICS.EVALUATION_METRICS);
      
      console.log("🔗 Calling backend API:", apiUrl);
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        body: formData,
        // Don't set Content-Type header - browser will set it with boundary for multipart/form-data
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ API Error:", response.status, errorText);
        throw new Error(`API returned ${response.status}: ${response.statusText}`);
      }

      setEvaluationProgress("📥 Receiving response from server...");

      const contentType = response.headers.get("content-type");
      let responseData;

      // Check if response is JSON
      if (contentType && contentType.includes("application/json")) {
        responseData = await response.json();
        console.log("📥 Received JSON response");
      } else {
        // Handle potential text response
        const textData = await response.text();
        try {
          responseData = JSON.parse(textData);
          console.log("📥 Parsed text response as JSON");
        } catch {
          throw new Error("Invalid response format from API");
        }
      }

      // Debug: Log response summary (avoid stringifying large objects)
      console.log("🔍 API Response Summary:", {
        status: responseData?.status,
        totalQueries: responseData?.aggregated_metrics?.total_queries,
        successfulQueries: responseData?.aggregated_metrics?.successful_queries,
        resultsCount: responseData?.individual_results?.length
      });

      setEvaluationProgress("⚙️ Processing metrics data...");

      // Process the response data asynchronously to avoid blocking UI
      setTimeout(() => {
        try {
          const processedData = processMetricsData(responseData);
          if (!processedData) {
            throw new Error("Unable to process response data");
          }
          setMetricsData(processedData);
          setIsSampleData(false); // Mark as actual API data
          setEvaluationProgress("");

          // Reset the form after successful evaluation
          setSelectedEndpoint("");
          setSelectedFramework("");
          setUploadedFile(null);

          const successCount = responseData?.aggregated_metrics?.successful_queries || 0;
          const totalCount = responseData?.aggregated_metrics?.total_queries || 0;

          toast({
            title: "Evaluation Complete",
            description: `Successfully processed ${successCount} out of ${totalCount} queries`,
          });

          console.log("✅ Evaluation completed successfully");
        } catch (processingError: any) {
          console.error("Error during data processing:", processingError);
          setEvaluationProgress("");
          toast({
            title: "Processing Error",
            description: processingError.message || "Failed to process evaluation data",
            variant: "destructive",
          });
        }
      }, 0);
    } catch (error: any) {
      console.error("Error processing evaluation:", error);
      setEvaluationProgress("");
      toast({
        title: "Evaluation Failed",
        description: error.message || "Failed to process evaluation metrics",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Prepare chart data
  const precisionRecallData = metricsData ? [
    {
      name: "P@1 / R@1",
      Precision: metricsData.aggregated_metrics["Avg_Doc_P@1"] || 0,
      Recall: metricsData.aggregated_metrics["Avg_Doc_R@1"] || 0,
    },
    {
      name: "P@3 / R@3",
      Precision: metricsData.aggregated_metrics["Avg_Doc_P@3"] || 0,
      Recall: metricsData.aggregated_metrics["Avg_Doc_R@3"] || 0,
    },
    {
      name: "P@5 / R@5",
      Precision: metricsData.aggregated_metrics["Avg_Doc_P@5"] || 0,
      Recall: metricsData.aggregated_metrics["Avg_Doc_R@5"] || 0,
    },
  ] : [];

  const radarData = metricsData ? [
    {
      metric: "Success Rate",
      value: metricsData.aggregated_metrics.success_rate || 0,
    },
    {
      metric: "Top Accuracy",
      value: metricsData.aggregated_metrics.top_result_accuracy || 0,
    },
    {
      metric: "MRR",
      value: metricsData.aggregated_metrics.Avg_Doc_MRR || 0,
    },
    {
      metric: "P@5",
      value: metricsData.aggregated_metrics["Avg_Doc_P@5"] || 0,
    },
    {
      metric: "R@5",
      value: metricsData.aggregated_metrics["Avg_Doc_R@5"] || 0,
    },
    {
      metric: "Doc Coverage",
      value: metricsData.aggregated_metrics.avg_expected_doc_coverage || 0,
    },
  ] : [];

  // Use processed data for all calculations
  const processedData = metricsData ? processMetricsData(metricsData) : null;
  const validResults = processedData?.individual_results || [];

  // Prepare individual query performance data for line chart
  const queryPerformanceData = validResults.map((result: any, index: number) => ({
    query: index + 1,
    MRR: result.Doc_MRR || result['Doc_MRR'] || 0,
    "P@5": result['Doc_P@5'] || result.Doc_P5 || 0,
    "R@5": result['Doc_R@5'] || result.Doc_R5 || 0,
    relevance: result.relevance_score ? (result.relevance_score / 100) : 0, // Normalize to 0-1
  }));

  // Distribution of first relevant position
  const positionDistribution = validResults.reduce((acc: any[], result: any) => {
    const pos = result.first_relevant_position;
    if (pos !== undefined && pos !== null && !isNaN(pos)) {
      const existing = acc.find((item: any) => item.position === pos);
      if (existing) {
        existing.count += 1;
      } else {
        acc.push({ position: pos, count: 1 });
      }
    }
    return acc;
  }, []).sort((a: any, b: any) => a.position - b.position);

  // Position distribution for pie chart (grouped)
  const positionDistributionGrouped = validResults.reduce((acc: Record<string, number>, result: any) => {
    const pos = result.first_relevant_position;
    if (pos !== undefined && pos !== null && !isNaN(pos)) {
      const key = pos === 1 ? 'Position 1' :
        pos <= 3 ? 'Position 2-3' :
          pos <= 5 ? 'Position 4-5' : 'Position 6+';
      acc[key] = (acc[key] || 0) + 1;
    }
    return acc;
  }, {});

  const positionPieData = Object.entries(positionDistributionGrouped).map(([name, value]) => ({ name, value }));

  // Performance metrics summary table data
  const performanceTableData = metricsData ? [
    {
      metric: 'Precision',
      at1: safePercent(metricsData.aggregated_metrics["Avg_Doc_P@1"], 1),
      at3: safePercent(metricsData.aggregated_metrics["Avg_Doc_P@3"], 1),
      at5: safePercent(metricsData.aggregated_metrics["Avg_Doc_P@5"], 1),
    },
    {
      metric: 'Recall',
      at1: safePercent(metricsData.aggregated_metrics["Avg_Doc_R@1"], 1),
      at3: safePercent(metricsData.aggregated_metrics["Avg_Doc_R@3"], 1),
      at5: safePercent(metricsData.aggregated_metrics["Avg_Doc_R@5"], 1),
    },
  ] : [];

  // Filter and paginate individual results
  const filteredResults = validResults.filter((result: any) => {
    const matchesSearch = (result.question || '').toLowerCase().includes(searchQuery.toLowerCase());
    let matchesFilter = true;

    if (filterStatus === 'correct') {
      matchesFilter = result.top_result_correct === true;
    } else if (filterStatus === 'incorrect') {
      matchesFilter = result.top_result_correct === false;
    }

    return matchesSearch && matchesFilter;
  });

  const totalPages = Math.ceil(filteredResults.length / itemsPerPage);
  const paginatedResults = filteredResults.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Helper functions
  const toggleRowExpansion = (index: number) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(index)) {
      newExpanded.delete(index);
    } else {
      newExpanded.add(index);
    }
    setExpandedRows(newExpanded);
  };

  const truncateText = (text: string, maxLength: number = 80) => {
    return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
  };

  // Top/Bottom performing queries
  const sortedByMRR = validResults.length > 0 ? [...validResults]
    .filter((result: any) => typeof result.Doc_MRR === 'number' || typeof result['Doc_MRR'] === 'number')
    .sort((a: any, b: any) => (b.Doc_MRR || b['Doc_MRR'] || 0) - (a.Doc_MRR || a['Doc_MRR'] || 0)) : [];
  const topQueries = sortedByMRR.slice(0, 10);
  const bottomQueries = sortedByMRR.slice(-10).reverse();

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-violet-600 dark:from-blue-400 dark:to-violet-400">
            Evaluation Metrics
          </h1>
          <p className="text-muted-foreground mt-2 text-lg">
            Analyze and optimize your API performance with advanced insights
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline" className="text-sm px-4 py-2 h-10 gap-2 border-blue-200 bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800">
            <Activity className="w-4 h-4" />
            Real-time Analysis
          </Badge>
        </div>
      </div>

      {/* Process Section */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="max-w-4xl mx-auto"
      >
        <Card className="border-none shadow-xl bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-950 overflow-hidden relative">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500" />
          <CardHeader>
            <CardTitle className="flex items-center text-xl">
              <div className="p-2 bg-primary/10 rounded-lg mr-3">
                <Play className="w-6 h-6 text-primary" />
              </div>
              Process Configuration
            </CardTitle>
            <CardDescription className="text-base">
              Setup your evaluation pipeline in three simple steps
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Step 1: Select API */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs">1</span>
                  Select Endpoint
                </div>
                <Select
                  value={selectedEndpoint}
                  onValueChange={setSelectedEndpoint}
                  disabled={isLoadingApis}
                >
                  <SelectTrigger className="h-12 bg-background/50 backdrop-blur-sm border-muted-foreground/20 hover:border-primary/50 transition-colors">
                    <SelectValue
                      placeholder={
                        isLoadingApis
                          ? "Loading APIs..."
                          : availableApis.length === 0
                            ? "No active APIs"
                            : "Choose endpoint"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingApis ? (
                      <div className="flex items-center justify-center p-4">
                        <LoadingSpinner size="sm" className="mr-2" />
                        <span className="text-sm text-muted-foreground">Loading...</span>
                      </div>
                    ) : availableApis.length === 0 ? (
                      <div className="p-4 text-center text-sm text-muted-foreground">
                        No active APIs available
                      </div>
                    ) : (
                      availableApis.map((api: any) => {
                        const apiName = api.name || api.apiName || 'Unnamed API';
                        const apiUrl = api.endpoint || api.url || '';

                        return (
                          <SelectItem key={api.id} value={api.id} className="py-3">
                            <div className="flex flex-col gap-1">
                              <span className="font-medium">{apiName}</span>
                              <span className="text-xs text-muted-foreground font-mono">
                                {apiUrl}
                              </span>
                            </div>
                          </SelectItem>
                        );
                      })
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* Step 2: Upload File */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs">2</span>
                  Upload Data
                </div>
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  className={`
                    relative h-12 border-2 border-dashed rounded-md flex items-center justify-center cursor-pointer transition-all duration-200
                    ${uploadedFile ? 'border-green-500 bg-green-50/50 dark:bg-green-900/10' : 'border-muted-foreground/20 hover:border-primary/50 hover:bg-muted/50'}
                  `}
                >
                  <input
                    id="file-upload"
                    type="file"
                    accept=".json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <label htmlFor="file-upload" className="cursor-pointer w-full h-full flex items-center justify-center">
                    {uploadedFile ? (
                      <div className="flex items-center gap-2 text-green-600 dark:text-green-400 px-4 truncate">
                        <FileJson className="w-4 h-4 shrink-0" />
                        <span className="text-sm font-medium truncate">{uploadedFile.name}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Upload className="w-4 h-4" />
                        <span className="text-sm">Drop JSON here</span>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* Step 3: Framework */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/10 text-primary text-xs">3</span>
                  Framework
                </div>
                <Select value={selectedFramework} onValueChange={setSelectedFramework}>
                  <SelectTrigger className="h-12 bg-background/50 backdrop-blur-sm border-muted-foreground/20 hover:border-primary/50 transition-colors">
                    <SelectValue placeholder="Select framework" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ragas" className="py-3">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">RAGAS</span>
                        <span className="text-xs text-muted-foreground">Retrieval Augmented Generation</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="score" className="py-3">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">SCORE</span>
                        <span className="text-xs text-muted-foreground">Standard Comprehensive Outcome</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex gap-4 pt-2">
              <Button
                onClick={handleProcess}
                disabled={!isFormValid() || isProcessing}
                className="flex-1 h-12 text-base shadow-lg shadow-primary/20 hover:shadow-primary/40 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                size="lg"
              >
                {isProcessing ? (
                  <>
                    <LoadingSpinner size="sm" className="mr-2" />
                    {evaluationProgress || "Processing..."}
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 mr-2 fill-current" />
                    Start Evaluation
                  </>
                )}
              </Button>
              <Button
                onClick={loadStaticMetrics}
                variant="outline"
                disabled={isProcessing || isLoadingMetrics || (metricsData !== null && !isSampleData)}
                className="flex-1 h-12 text-base border-muted-foreground/20 hover:bg-muted/50"
                size="lg"
                title={metricsData !== null && !isSampleData ? "Actual data is loaded. Clear results to load sample data." : "Load sample evaluation data"}
              >
                {isLoadingMetrics ? (
                  <>
                    <LoadingSpinner size="sm" className="mr-2" />
                    Loading...
                  </>
                ) : (
                  <>
                    <Database className="w-5 h-5 mr-2" />
                    Load Sample Data
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Progress Animation */}
      {evaluationProgress && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6"
        >
          <Card className="border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50">
            <CardContent className="p-6">
              <div className="flex items-center space-x-4">
                <div className="relative">
                  <div className="animate-spin rounded-full h-8 w-8 border-3 border-blue-600 border-t-transparent"></div>
                  <div className="absolute inset-0 rounded-full bg-blue-100 animate-pulse opacity-75"></div>
                </div>
                <div className="flex-1">
                  <h3 className="text-blue-900 font-semibold text-lg">Processing Evaluation</h3>
                  <p className="text-blue-700 text-sm mt-1">{evaluationProgress}</p>
                  <div className="mt-3 w-full bg-blue-200 rounded-full h-2.5">
                    <div className="bg-gradient-to-r from-blue-600 to-indigo-600 h-2.5 rounded-full animate-pulse" 
                         style={{ width: '65%' }}></div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Metrics View Section */}
      {metricsData && (
        <div className="space-y-6">
          {/* Sample Data Header */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl p-6 bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-64 h-64 bg-white opacity-10 rounded-full -mr-16 -mt-16 blur-3xl" />
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-white opacity-10 rounded-full -ml-10 -mb-10 blur-2xl" />

            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-start gap-4">
                <div className="p-3 bg-white/20 backdrop-blur-md rounded-xl">
                  <Activity className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h3 className="text-2xl font-bold text-white mb-1">Evaluation Results</h3>
                  <p className="text-blue-100 max-w-xl">
                    Comprehensive analysis of your retrieval system performance.
                    These metrics help identify strengths and areas for improvement.
                  </p>
                </div>
              </div>
              {isSampleData && (
                <Badge className="bg-white/20 hover:bg-white/30 text-white border-0 px-4 py-2 text-sm backdrop-blur-md">
                  SAMPLE DATA
                </Badge>
              )}
            </div>
          </motion.div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <MetricCard
              title="Total Queries"
              value={metricsData.aggregated_metrics.total_queries || 0}
              subtext={`Success Rate: ${safePercent(metricsData.aggregated_metrics.success_rate, 1)}%`}
              icon={Database}
              color="#3b82f6"
              delay={0.1}
              trend="up"
              trendValue="100%"
            />

            <MetricCard
              title="Top Accuracy"
              value={`${safePercent(metricsData.aggregated_metrics.top_result_accuracy, 1)}%`}
              subtext="First position correct"
              icon={Target}
              color="#10b981"
              delay={0.2}
              trend="neutral"
              trendValue="Stable"
            />

            <MetricCard
              title="Mean Reciprocal Rank"
              value={safeToFixed(metricsData.aggregated_metrics.Avg_Doc_MRR, 3)}
              subtext="Average MRR score"
              icon={BarChart3}
              color="#8b5cf6"
              delay={0.3}
              data={queryPerformanceData.slice(0, 20)} // Use a subset for sparkline
              dataKey="MRR"
            />

            <MetricCard
              title="Avg Relevance"
              value={safeToFixed(metricsData.aggregated_metrics.avg_relevance_score, 2)}
              subtext={`Avg position: ${safeToFixed(metricsData.aggregated_metrics.avg_first_relevant_position, 2)}`}
              icon={Zap}
              color="#f59e0b"
              delay={0.4}
              data={queryPerformanceData.slice(0, 20)}
              dataKey="relevance"
            />
          </div>

          {/* Second Row of Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <MetricCard
              title="Avg First Position"
              value={safeToFixed(metricsData.aggregated_metrics.avg_first_relevant_position, 2)}
              subtext="Position of first match"
              icon={Search}
              color="#06b6d4"
              delay={0.5}
            />

            <MetricCard
              title="Unique Docs/Query"
              value={safeToFixed(metricsData.aggregated_metrics.avg_unique_docs_per_query, 1)}
              subtext="Average unique results"
              icon={Layers}
              color="#6366f1"
              delay={0.6}
            />

            <MetricCard
              title="Doc Coverage"
              value={`${safePercent(metricsData.aggregated_metrics.avg_expected_doc_coverage, 0)}%`}
              subtext="Expected doc coverage"
              icon={Filter}
              color="#ec4899"
              delay={0.7}
            />

            <MetricCard
              title="Found Expected"
              value={metricsData.aggregated_metrics.queries_found_expected_doc || 0}
              subtext={`Out of ${metricsData.aggregated_metrics.total_queries} queries`}
              icon={CheckCircle}
              color="#22c55e"
              delay={0.8}
            />
          </div>

          {/* Precision and Recall Chart */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <Card className="border-none shadow-lg">
              <CardHeader>
                <CardTitle>Precision and Recall Metrics</CardTitle>
                <CardDescription>
                  Comparison of Precision and Recall at different K values
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={350}>
                  <BarChart data={precisionRecallData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                    <defs>
                      <linearGradient id="colorPrecision" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.3} />
                      </linearGradient>
                      <linearGradient id="colorRecall" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.3} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#6b7280"
                      tickLine={false}
                      axisLine={false}
                      style={{ fontSize: '14px', fontWeight: 500 }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      stroke="#6b7280"
                      tickLine={false}
                      axisLine={false}
                      style={{ fontSize: '12px' }}
                    />
                    <RechartsTooltip
                      cursor={{ fill: 'transparent' }}
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.9)',
                        border: 'none',
                        borderRadius: '12px',
                        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                      }}
                    />
                    <Legend
                      wrapperStyle={{ paddingTop: '20px' }}
                      iconType="circle"
                    />
                    <Bar
                      dataKey="Precision"
                      fill="url(#colorPrecision)"
                      radius={[6, 6, 0, 0]}
                      animationDuration={1500}
                    />
                    <Bar
                      dataKey="Recall"
                      fill="url(#colorRecall)"
                      radius={[6, 6, 0, 0]}
                      animationDuration={1500}
                      animationBegin={300}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </motion.div>

          {/* Radar Chart for Overall Performance */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            <Card className="border-none shadow-lg">
              <CardHeader>
                <CardTitle>Overall Performance Radar</CardTitle>
                <CardDescription>
                  Multi-dimensional view of key performance metrics
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={450}>
                  <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                    <PolarGrid stroke="#e5e7eb" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fill: '#6b7280', fontSize: 12, fontWeight: 500 }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 1]}
                      tick={{ fill: '#9ca3af', fontSize: 10 }}
                    />
                    <Radar
                      name="Performance"
                      dataKey="value"
                      stroke="#8b5cf6"
                      strokeWidth={3}
                      fill="#8b5cf6"
                      fillOpacity={0.2}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.9)',
                        border: 'none',
                        borderRadius: '12px',
                        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                      }}
                    />
                    <Legend />
                  </RadarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </motion.div>

          {/* Performance Metrics Summary Table */}
          <Card className="border-none shadow-lg">
            <CardHeader>
              <CardTitle>📋 Performance Metrics Summary</CardTitle>
              <CardDescription>
                Detailed Precision and Recall values at different cutoff points
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="table-responsive">
                <table className="w-full">
                  <thead className="bg-muted/30">
                    <tr className="border-b border-muted">
                      <th className="text-left py-4 px-6 font-semibold text-blue-700 text-sm">Metric</th>
                      <th className="text-center py-4 px-6 font-semibold text-blue-700 text-sm">@1</th>
                      <th className="text-center py-4 px-6 font-semibold text-blue-700 text-sm">@3</th>
                      <th className="text-center py-4 px-6 font-semibold text-blue-700 text-sm">@5</th>
                    </tr>
                  </thead>
                  <tbody>
                    {performanceTableData.map((row, index) => (
                      <tr key={index} className="border-b border-muted/50 hover:bg-muted/20 transition-colors">
                        <td className="py-4 px-6">
                          <strong className="text-foreground">{row.metric}</strong>
                        </td>
                        <td className="text-center py-4 px-6">
                          <Badge
                            variant="outline"
                            className={row.metric === 'Precision' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-green-50 text-green-700 border-green-200'}
                          >
                            {row.at1}%
                          </Badge>
                        </td>
                        <td className="text-center py-4 px-6">
                          <Badge
                            variant="outline"
                            className={row.metric === 'Precision' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-green-50 text-green-700 border-green-200'}
                          >
                            {row.at3}%
                          </Badge>
                        </td>
                        <td className="text-center py-4 px-6">
                          <Badge
                            variant="outline"
                            className={row.metric === 'Precision' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-green-50 text-green-700 border-green-200'}
                          >
                            {row.at5}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Query Performance Trend */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 }}
          >
            <Card className="border-none shadow-lg">
              <CardHeader>
                <CardTitle>Individual Query Performance Trend</CardTitle>
                <CardDescription>
                  Performance metrics across all {metricsData.individual_results.length} queries
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[450px] overflow-auto">
                  <ResponsiveContainer width="100%" height={Math.max(450, metricsData.individual_results.length * 4)}>
                    <AreaChart data={queryPerformanceData} margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
                      <defs>
                        <linearGradient id="colorMRR" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorP5" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} opacity={0.5} />
                      <XAxis
                        dataKey="query"
                        label={{ value: 'Query Number', position: 'insideBottom', offset: -10, style: { fontSize: '13px', fontWeight: 500 } }}
                        stroke="#6b7280"
                        tickLine={false}
                        axisLine={false}
                        style={{ fontSize: '12px' }}
                      />
                      <YAxis
                        domain={[0, 1]}
                        label={{ value: 'Score', angle: -90, position: 'insideLeft', style: { fontSize: '13px', fontWeight: 500 } }}
                        stroke="#6b7280"
                        tickLine={false}
                        axisLine={false}
                        style={{ fontSize: '12px' }}
                      />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: 'rgba(255, 255, 255, 0.9)',
                          border: 'none',
                          borderRadius: '12px',
                          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                        }}
                      />
                      <Legend
                        wrapperStyle={{ paddingTop: '20px' }}
                        iconType="circle"
                      />
                      <Area
                        type="monotone"
                        dataKey="MRR"
                        stroke="#8b5cf6"
                        fillOpacity={1}
                        fill="url(#colorMRR)"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="P@5"
                        stroke="#3b82f6"
                        fillOpacity={1}
                        fill="url(#colorP5)"
                        strokeWidth={2}
                      />
                      <Line
                        type="monotone"
                        dataKey="relevance"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        dot={false}
                        strokeDasharray="5 5"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* First Relevant Position Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.8 }}
            >
              <Card className="border-none shadow-lg h-full">
                <CardHeader>
                  <CardTitle>First Relevant Position Distribution</CardTitle>
                  <CardDescription>
                    Where the first relevant document appears in results (Bar Chart)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={350}>
                    <BarChart data={positionDistribution} margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} opacity={0.5} />
                      <XAxis
                        dataKey="position"
                        label={{ value: 'Position', position: 'insideBottom', offset: -10, style: { fontSize: '13px', fontWeight: 500 } }}
                        stroke="#6b7280"
                        tickLine={false}
                        axisLine={false}
                        style={{ fontSize: '12px' }}
                      />
                      <YAxis
                        label={{ value: 'Count', angle: -90, position: 'insideLeft', style: { fontSize: '13px', fontWeight: 500 } }}
                        stroke="#6b7280"
                        tickLine={false}
                        axisLine={false}
                        style={{ fontSize: '12px' }}
                      />
                      <RechartsTooltip
                        cursor={{ fill: 'transparent' }}
                        contentStyle={{
                          backgroundColor: 'rgba(255, 255, 255, 0.9)',
                          border: 'none',
                          borderRadius: '12px',
                          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                        }}
                      />
                      <Bar
                        dataKey="count"
                        fill="#f59e0b"
                        radius={[6, 6, 0, 0]}
                        animationDuration={1500}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.8 }}
            >
              <Card className="border-none shadow-lg h-full">
                <CardHeader>
                  <CardTitle>🎪 First Relevant Position</CardTitle>
                  <CardDescription>
                    Position distribution grouped (Pie Chart)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={350}>
                    <PieChart>
                      <Pie
                        data={positionPieData}
                        cx="50%"
                        cy="50%"
                        outerRadius={100}
                        innerRadius={60}
                        paddingAngle={5}
                        dataKey="value"
                        label={({ name, value, percent }) => `${name}: ${value} (${safePercent(percent, 0)}%)`}
                        labelLine={true}
                        animationDuration={1500}
                      >
                        {positionPieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} strokeWidth={0} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: 'rgba(255, 255, 255, 0.9)',
                          border: 'none',
                          borderRadius: '12px',
                          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                        }}
                      />
                      <Legend
                        wrapperStyle={{ paddingTop: '20px' }}
                        iconType="circle"
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </motion.div>
          </div>

          {/* Top Performing Queries */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9 }}
          >
            <Card className="border-none shadow-lg">
              <CardHeader>
                <CardTitle>Top 10 Performing Queries</CardTitle>
                <CardDescription>
                  Queries with highest MRR scores
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                  <div className="space-y-3">
                    {topQueries.map((result, index) => (
                      <div key={index} className="p-4 border rounded-xl hover:bg-muted/50 transition-all hover:shadow-sm">
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex items-center space-x-2">
                            <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-200 border-0">
                              #{index + 1}
                            </Badge>
                            <span className="font-semibold text-sm">MRR: {safeToFixed(result.Doc_MRR, 3)}</span>
                            {result.top_result_correct && (
                              <Badge className="bg-green-100 text-green-700 hover:bg-green-200 border-0">
                                ✓ Top Correct
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground font-medium">
                            Relevance: {safeToFixed(result.relevance_score, 2)}
                          </div>
                        </div>
                        <p className="text-sm text-foreground/80 mb-3 font-medium">{result.question}</p>
                        <div className="grid grid-cols-3 gap-3 text-xs">
                          <div className="p-2 bg-blue-50/50 rounded-lg text-center">
                            <span className="font-medium text-blue-700 block mb-1">P@5</span>
                            {safeToFixed(result["Doc_P@5"], 2)}
                          </div>
                          <div className="p-2 bg-green-50/50 rounded-lg text-center">
                            <span className="font-medium text-green-700 block mb-1">R@5</span>
                            {safeToFixed(result["Doc_R@5"], 2)}
                          </div>
                          <div className="p-2 bg-purple-50/50 rounded-lg text-center">
                            <span className="font-medium text-purple-700 block mb-1">Position</span>
                            {result.first_relevant_position}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Individual Query Results Grid */}
          <Card className="border-none shadow-lg">
            <CardHeader>
              <div className="flex justify-between items-center flex-wrap gap-4">
                <div>
                  <CardTitle>📝 Individual Query Results</CardTitle>
                  <CardDescription>
                    Detailed results for each query with search and filtering
                  </CardDescription>
                </div>
                <div className="flex gap-2 items-center flex-wrap">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="Search queries..."
                      className="pl-10 pr-3 py-2 text-sm border border-input rounded-md bg-background w-48"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                    />
                  </div>
                  <Select
                    value={filterStatus}
                    onValueChange={(value) => {
                      setFilterStatus(value);
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="w-40">
                      <Filter className="w-4 h-4 mr-2" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Results</SelectItem>
                      <SelectItem value="correct">Top Correct</SelectItem>
                      <SelectItem value="incorrect">Top Incorrect</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {paginatedResults.map((result: any, index: number) => {
                  const globalIndex = (currentPage - 1) * itemsPerPage + index;
                  const isExpanded = expandedRows.has(globalIndex);

                  return (
                    <div key={globalIndex} className="border rounded-lg hover:shadow-md transition-all duration-200">
                      <div
                        className="p-4 cursor-pointer"
                        onClick={() => toggleRowExpansion(globalIndex)}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3 flex-1">
                            <Badge variant="outline" className="shrink-0">
                              #{globalIndex + 1}
                            </Badge>
                            <div className="text-sm text-muted-foreground flex-1">
                              {truncateText(result.question)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {result.top_result_correct ? (
                              <Badge className="bg-green-600">✓ Top Correct</Badge>
                            ) : (
                              <Badge variant="destructive">✗ Top Incorrect</Badge>
                            )}
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-muted-foreground" />
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-3">
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">Relevance Score</div>
                            <div className="text-sm font-semibold text-blue-600">
                              {safeToFixed(result.relevance_score, 2)}
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">MRR</div>
                            <div className="text-sm font-semibold text-purple-600">
                              {safePercent(result.Doc_MRR, 1)}%
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">First Position</div>
                            <div className="text-sm font-semibold">
                              {result.first_relevant_position}
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">Unique Docs</div>
                            <div className="text-sm font-semibold">
                              {result.unique_docs_retrieved}
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">Coverage</div>
                            <div className="text-sm font-semibold text-green-600">
                              {safePercent(result.expected_doc_coverage, 0)}%
                            </div>
                          </div>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t p-4 bg-muted/20">
                          <div className="space-y-4">
                            <div>
                              <h6 className="font-semibold text-blue-600 mb-2">Full Question:</h6>
                              <p className="text-sm text-muted-foreground">{result.question}</p>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">Retrieved</div>
                                <div className="text-sm font-semibold">{result.retrieved_count}</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">Expected</div>
                                <div className="text-sm font-semibold">{result.expected_doc_count}</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">P@1</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_P@1'], 1)}%</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">P@3</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_P@3'], 1)}%</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">P@5</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_P@5'], 1)}%</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">R@1</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_R@1'], 1)}%</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">R@3</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_R@3'], 1)}%</div>
                              </div>
                              <div className="bg-background p-3 rounded text-center">
                                <div className="text-xs text-muted-foreground">R@5</div>
                                <div className="text-sm font-semibold">{safePercent(result['Doc_R@5'], 1)}%</div>
                              </div>
                            </div>

                            <div className="grid md:grid-cols-2 gap-4">
                              <div>
                                <h6 className="font-semibold text-green-600 mb-2">Expected Documents:</h6>
                                <div className="bg-background rounded p-3 max-h-40 overflow-y-auto">
                                  {result.expected_documents?.map((doc: string, i: number) => (
                                    <div key={i} className="text-xs p-2 bg-muted rounded mb-1">
                                      📄 {doc}
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <h6 className="font-semibold text-blue-600 mb-2">Top 5 Retrieved Documents:</h6>
                                <div className="bg-background rounded p-3 max-h-40 overflow-y-auto">
                                  {result.top_5_retrieved_docs?.slice(0, 5).map((doc: string, i: number) => (
                                    <div key={i} className="text-xs p-2 bg-muted rounded mb-1">
                                      {i + 1}. {doc}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {result.retrieved_results_details && result.retrieved_results_details.length > 0 && (
                              <div>
                                <h6 className="font-semibold text-orange-600 mb-2">Retrieved Results Details (Top 5):</h6>
                                <div className="bg-background rounded p-3 max-h-48 overflow-y-auto">
                                  {result.retrieved_results_details.slice(0, 5).map((detail: any, i: number) => (
                                    <div key={i} className="text-xs p-2 bg-muted rounded mb-2">
                                      <div className="font-semibold">Pos {detail.position}: {detail.document_name}</div>
                                      <div className="text-muted-foreground mt-1">
                                        Score: {safeToFixed(detail.score, 3)} | Preview: {truncateText(detail.text_preview, 100)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex justify-center items-center gap-4 mt-6 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                  >
                    <ArrowLeft className="w-4 h-4 mr-1" />
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {currentPage} of {totalPages} ({filteredResults.length} results)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* First Relevant Position Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Card>
              <CardHeader>
                <CardTitle>First Relevant Position Distribution</CardTitle>
                <CardDescription>
                  Where the first relevant document appears in results (Bar Chart)
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={350}>
                  <BarChart data={positionDistribution} margin={{ top: 20, right: 30, left: 20, bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.5} />
                    <XAxis
                      dataKey="position"
                      label={{ value: 'Position', position: 'insideBottom', offset: -10, style: { fontSize: '13px', fontWeight: 500 } }}
                      stroke="#6b7280"
                      style={{ fontSize: '12px' }}
                    />
                    <YAxis
                      label={{ value: 'Count', angle: -90, position: 'insideLeft', style: { fontSize: '13px', fontWeight: 500 } }}
                      stroke="#6b7280"
                      style={{ fontSize: '12px' }}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                      }}
                    />
                    <Bar
                      dataKey="count"
                      fill="#f59e0b"
                      radius={[8, 8, 0, 0]}
                      animationDuration={1000}
                      animationBegin={0}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>🎪 First Relevant Position</CardTitle>
                <CardDescription>
                  Position distribution grouped (Pie Chart)
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={350}>
                  <PieChart>
                    <Pie
                      data={positionPieData}
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      innerRadius={40}
                      fill="#8884d8"
                      dataKey="value"
                      label={({ name, value, percent }) => `${name}: ${value} (${(percent * 100).toFixed(0)}%)`}
                      labelLine={true}
                      animationDuration={1200}
                      animationBegin={0}
                    >
                      {positionPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                      }}
                    />
                    <Legend
                      wrapperStyle={{ paddingTop: '20px' }}
                      iconType="circle"
                    />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Top Performing Queries */}
          <Card>
            <CardHeader>
              <CardTitle>Top 10 Performing Queries</CardTitle>
              <CardDescription>
                Queries with highest MRR scores
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-[500px] overflow-y-auto">
                <div className="space-y-3">
                  {topQueries.map((result, index) => (
                    <div key={index} className="p-4 border rounded-lg hover:bg-muted/50 transition-colors">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Badge variant="default" className="bg-green-600">
                            #{index + 1}
                          </Badge>
                          <span className="font-semibold text-sm">MRR: {safeToFixed(result.Doc_MRR, 3)}</span>
                          {result.top_result_correct && (
                            <Badge variant="secondary" className="bg-green-100 text-green-800">
                              ✓ Top Result Correct
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Relevance: {safeToFixed(result.relevance_score, 2)}
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground mb-2">{result.question}</p>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2 bg-blue-50 rounded">
                          <span className="font-medium">P@5:</span> {safeToFixed(result["Doc_P@5"], 2)}
                        </div>
                        <div className="p-2 bg-green-50 rounded">
                          <span className="font-medium">R@5:</span> {safeToFixed(result["Doc_R@5"], 2)}
                        </div>
                        <div className="p-2 bg-purple-50 rounded">
                          <span className="font-medium">Position:</span> {result.first_relevant_position}
                        </div>
                      </div>
                      {result.expected_documents && result.expected_documents.length > 0 && (
                        <div className="mt-2 text-xs">
                          <span className="font-medium">Expected Docs:</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {result.expected_documents.map((doc: string, i: number) => (
                              <Badge key={i} variant="outline" className="text-xs">
                                {doc}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Bottom Performing Queries */}
          <Card>
            <CardHeader>
              <CardTitle>Bottom 10 Performing Queries</CardTitle>
              <CardDescription>
                Queries that need improvement
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-[500px] overflow-y-auto">
                <div className="space-y-3">
                  {bottomQueries.map((result, index) => (
                    <div key={index} className="p-4 border rounded-lg hover:bg-muted/50 transition-colors">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Badge variant="destructive">
                            #{validResults.length - 10 + index + 1}
                          </Badge>
                          <span className="font-semibold text-sm">MRR: {safeToFixed(result.Doc_MRR, 3)}</span>
                          {!result.top_result_correct && (
                            <Badge variant="secondary" className="bg-red-100 text-red-800">
                              ✗ Top Result Incorrect
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Relevance: {safeToFixed(result.relevance_score, 2)}
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground mb-2">{result.question}</p>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2 bg-blue-50 rounded">
                          <span className="font-medium">P@5:</span> {safeToFixed(result["Doc_P@5"], 2)}
                        </div>
                        <div className="p-2 bg-green-50 rounded">
                          <span className="font-medium">R@5:</span> {safeToFixed(result["Doc_R@5"], 2)}
                        </div>
                        <div className="p-2 bg-purple-50 rounded">
                          <span className="font-medium">Position:</span> {result.first_relevant_position}
                        </div>
                      </div>
                      {result.expected_documents && result.expected_documents.length > 0 && (
                        <div className="mt-2 text-xs">
                          <span className="font-medium">Expected Docs:</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {result.expected_documents.map((doc: string, i: number) => (
                              <Badge key={i} variant="outline" className="text-xs">
                                {doc}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* All Individual Results Table */}
          <Card>
            <CardHeader>
              <CardTitle>All Query Results ({validResults.length} queries)</CardTitle>
              <CardDescription>
                Complete breakdown of individual query performance - Page {currentPage} of {Math.ceil(validResults.length / itemsPerPage)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-blue-50/30 sticky top-0">
                      <tr className="border-b border-blue-100">
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">#</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm min-w-[300px]">Question</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">MRR</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">P@5</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">R@5</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">Position</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">Relevance</th>
                        <th className="py-4 px-6 text-left font-semibold text-blue-700 text-sm">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validResults
                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                        .map((result: any, index: number) => {
                          const actualIndex = (currentPage - 1) * itemsPerPage + index;
                          return (
                            <tr key={actualIndex} className="border-b border-blue-50 hover:bg-blue-50/30 transition-colors">
                              <td className="py-4 px-6">{actualIndex + 1}</td>
                              <td className="py-4 px-6 min-w-[300px]">
                                <div className="space-y-1">
                                  <p className="text-xs text-muted-foreground line-clamp-2">{result.question}</p>
                                  {result.expected_documents && result.expected_documents.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {result.expected_documents.slice(0, 2).map((doc: string, i: number) => (
                                        <Badge key={i} variant="outline" className="text-xs">
                                          {doc.substring(0, 20)}...
                                        </Badge>
                                      ))}
                                      {result.expected_documents.length > 2 && (
                                        <Badge variant="outline" className="text-xs">
                                          +{result.expected_documents.length - 2} more
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="py-4 px-6 font-mono">{safeToFixed(result.Doc_MRR || result['Doc_MRR'], 3)}</td>
                              <td className="py-4 px-6 font-mono">{safeToFixed(result["Doc_P@5"] || result.Doc_P5, 2)}</td>
                              <td className="py-4 px-6 font-mono">{safeToFixed(result["Doc_R@5"] || result.Doc_R5, 2)}</td>
                              <td className="py-4 px-6 font-mono">{result.first_relevant_position ?? 'N/A'}</td>
                              <td className="py-4 px-6 font-mono">{safeToFixed(result.relevance_score, 1)}</td>
                              <td className="py-4 px-6">
                                {result.top_result_correct ? (
                                  <Badge variant="default" className="bg-green-600">✓</Badge>
                                ) : (
                                  <Badge variant="destructive">✗</Badge>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                <div className="flex items-center justify-between px-4 py-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, validResults.length)} of {validResults.length} results
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(1)}
                      disabled={currentPage === 1}
                    >
                      <ArrowLeft className="w-4 h-4 mr-1" />
                      First
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronDown className="w-4 h-4 rotate-90" />
                      Previous
                    </Button>
                    <span className="text-sm px-3">
                      Page {currentPage} of {Math.ceil(validResults.length / itemsPerPage)}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.min(Math.ceil(validResults.length / itemsPerPage), prev + 1))}
                      disabled={currentPage === Math.ceil(validResults.length / itemsPerPage)}
                    >
                      Next
                      <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(Math.ceil(validResults.length / itemsPerPage))}
                      disabled={currentPage === Math.ceil(validResults.length / itemsPerPage)}
                    >
                      Last
                      <ArrowRight className="w-4 h-4 ml-1" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Detailed Metrics Table */}
          <Card className="border-none shadow-lg">
            <CardHeader>
              <CardTitle>Detailed Metrics</CardTitle>
              <CardDescription>
                Complete breakdown of all evaluation metrics
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Object.entries(metricsData.aggregated_metrics).map(([key, value]) => {
                  // Helper logic for icon and color
                  let icon = Activity;
                  let colorClass = "text-gray-600";
                  let bgClass = "bg-gray-50 dark:bg-gray-900/50";
                  let label = key.replace(/_/g, " ");

                  if (key.includes("total")) { icon = Database; colorClass = "text-blue-600 dark:text-blue-400"; bgClass = "bg-blue-50 dark:bg-blue-900/20"; }
                  else if (key.includes("success_rate")) { icon = TrendingUp; colorClass = "text-emerald-600 dark:text-emerald-400"; bgClass = "bg-emerald-50 dark:bg-emerald-900/20"; }
                  else if (key.includes("successful")) { icon = CheckCircle; colorClass = "text-green-600 dark:text-green-400"; bgClass = "bg-green-50 dark:bg-green-900/20"; }
                  else if (key.includes("failed")) { icon = AlertCircle; colorClass = "text-red-600 dark:text-red-400"; bgClass = "bg-red-50 dark:bg-red-900/20"; }
                  else if (key.includes("P@")) { icon = Target; colorClass = "text-cyan-600 dark:text-cyan-400"; bgClass = "bg-cyan-50 dark:bg-cyan-900/20"; }
                  else if (key.includes("R@")) { icon = Layers; colorClass = "text-teal-600 dark:text-teal-400"; bgClass = "bg-teal-50 dark:bg-teal-900/20"; }
                  else if (key.includes("MRR")) { icon = BarChart3; colorClass = "text-violet-600 dark:text-violet-400"; bgClass = "bg-violet-50 dark:bg-violet-900/20"; }
                  else if (key.includes("relevance")) { icon = Zap; colorClass = "text-yellow-600 dark:text-yellow-400"; bgClass = "bg-yellow-50 dark:bg-yellow-900/20"; }
                  else if (key.includes("position")) { icon = ArrowRight; colorClass = "text-orange-600 dark:text-orange-400"; bgClass = "bg-orange-50 dark:bg-orange-900/20"; }
                  else if (key.includes("unique")) { icon = FileJson; colorClass = "text-pink-600 dark:text-pink-400"; bgClass = "bg-pink-50 dark:bg-pink-900/20"; }
                  else if (key.includes("coverage")) { icon = Filter; colorClass = "text-rose-600 dark:text-rose-400"; bgClass = "bg-rose-50 dark:bg-rose-900/20"; }
                  else if (key.includes("accuracy")) { icon = Target; colorClass = "text-indigo-600 dark:text-indigo-400"; bgClass = "bg-indigo-50 dark:bg-indigo-900/20"; }
                  else if (key.includes("found")) { icon = Search; colorClass = "text-purple-600 dark:text-purple-400"; bgClass = "bg-purple-50 dark:bg-purple-900/20"; }

                  const IconComponent = icon;

                  // Skip rendering if value is an object (not a primitive)
                  if (typeof value === 'object' && value !== null) {
                    return null;
                  }

                  return (
                    <div key={key} className={`p-4 rounded-xl border border-transparent hover:border-muted-foreground/10 transition-all duration-200 ${bgClass} hover:shadow-md`}>
                      <div className="flex items-start justify-between mb-2">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate pr-2" title={label}>
                          {label}
                        </p>
                        <div className={`p-1.5 rounded-full bg-white/50 dark:bg-black/20`}>
                          <IconComponent className={`w-4 h-4 ${colorClass}`} />
                        </div>
                      </div>
                      <p className={`text-xl font-bold ${colorClass}`}>
                        {typeof value === "number"
                          ? value < 1 && value > 0
                            ? safeToFixed(value, 4)
                            : value % 1 !== 0 ? safeToFixed(value, 2) : value
                          : String(value)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Raw JSON Response */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <FileJson className="w-5 h-5 mr-2" />
                Raw JSON Response
              </CardTitle>
              <CardDescription>
                Complete metrics data in JSON format
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="p-4 bg-muted rounded-lg text-xs font-mono overflow-x-auto max-h-96 overflow-y-auto">
                {JSON.stringify(metricsData, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </div >
      )
      }

      {/* Loading State */}
      {
        (isLoadingMetrics || isProcessing) && !metricsData && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <LoadingSpinner size="lg" className="mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                {isProcessing ? "Processing Evaluation" : "Loading Sample Metrics"}
              </h3>
              <p className="text-sm text-muted-foreground text-center max-w-md">
                {evaluationProgress || "Please wait while we process the evaluation metrics..."}
              </p>
              {isProcessing && (
                <div className="mt-4 space-y-2 w-full max-w-md">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Step 1: Validate inputs</span>
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Step 2: Call evaluation API</span>
                    <LoadingSpinner size="sm" />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground opacity-50">
                    <span>Step 3: Process results</span>
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )
      }

      {/* Empty State */}
      {
        !metricsData && !isProcessing && !isLoadingMetrics && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <BarChart3 className="w-16 h-16 text-muted-foreground/50 mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Metrics Available</h3>
              <p className="text-sm text-muted-foreground text-center max-w-md">
                Click "Sample Data" button above to load sample metrics, or configure the process settings and click "Process Metrics" to evaluate your own endpoint
              </p>
            </CardContent>
          </Card>
        )
      }
    </div >
  );
}
