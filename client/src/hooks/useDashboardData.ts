import { useQuery } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";

// Use local proxy endpoints to avoid CORS issues
const API_BASE_URL = "/api/dashboard";

// Export interfaces
export type { ActiveApi, ActiveApisDataResponse, ApiMetricsData, DocumentVectorizedData };

// Interface for API response
interface ApiCountResponse {
  count: number;
  error?: string;
  fallback?: boolean;
  [key: string]: any; // Allow for additional fields
}

// Interface for Active API item
interface ActiveApi {
  id: string;
  name: string;
  url: string;
  status: string;
  lastUsed: string;
  [key: string]: any; // Allow for additional fields
}

// Interface for Active APIs data response
interface ActiveApisDataResponse {
  data: ActiveApi[];
  error?: string;
  fallback?: boolean;
}

// Interface for API BI Metrics response
interface ApiMetricsData {
  average_response_time_ms: number;
  average_top_result_score: number;
  total_queries_analyzed: number;
  success_rate?: number;
  peak_hour?: number;
  peak_hour_total_queries?: number;
  peak_window?: string;
  peak_window_timestamp?: string;
  peak_window_label?: string;
  distribution_total_queries?: number;
  most_active_api?: {
    api_name: string;
    total_calls: number;
  };
  usage?: {
    hour_of_day_distribution?: any[];
    peak_hour?: number;
    peak_hour_total_queries?: number;
  };
  recent_queries: {
    columns: string[];
    rows: any[][];
  };
  keyword_cloud: Array<{
    text: string;
    count: number;
    weight: number;
  }>;
  time_series: {
    hourly: Array<{
      timestamp: string;
      average_response_time_ms: number;
      average_top_result_score: number;
      total_queries: number;
    }>;
    daily: Array<{
      timestamp: string;
      average_response_time_ms: number;
      average_top_result_score: number;
      total_queries: number;
    }>;
  };
  generated_at: string;
}

// Interface for Document Vectorized Metrics response
interface DocumentVectorizedData {
  success_rate_percent: number;
  failure_rate_per_stage: {
    embedding: Array<{
      status: string;
      count: number;
    }>;
    export: Array<{
      status: string;
      count: number;
    }>;
  };
  documents_per_process: Array<{
    process_name: string;
    total_documents: number;
  }>;
  average_chunks_per_document: number;
  total_documents: number;
  generated_at: string;
}

// Hook for total API calls count
export function useApiCallsCount() {
  return useQuery({
    queryKey: ["dashboard", "metrics", "logs", "count"],
    queryFn: async (): Promise<ApiCountResponse> => {
      const response = await fetch(`${API_BASE_URL}/metrics/logs/count`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Include cookies for authentication if needed
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch API calls count`);
      }
      
      const data = await response.json();
      return data;
    },
    refetchInterval: 30000, // Refetch every 30 seconds
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });
}

// Hook for documents vectorized count
export function useDocumentsVectorizedCount() {
  return useQuery({
    queryKey: ["dashboard", "metrics", "vectorize-documents", "count"],
    queryFn: async (): Promise<ApiCountResponse> => {
      const response = await fetch(`${API_BASE_URL}/metrics/vectorize-documents/count`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Include cookies for authentication if needed
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch documents vectorized count`);
      }
      
      const data = await response.json();
      return data;
    },
    refetchInterval: 30000, // Refetch every 30 seconds
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });
}

// Hook for active APIs status
export function useActiveApisStatus() {
  return useQuery({
    queryKey: ["dashboard", "search-apis", "status"],
    queryFn: async (): Promise<ApiCountResponse> => {
      const response = await fetch(`${API_BASE_URL}/search-apis/status`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Include cookies for authentication if needed
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch active APIs status`);
      }
      
      const data = await response.json();
      return data;
    },
    refetchInterval: 30000, // Refetch every 30 seconds
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });
}

// Hook for active APIs data (full JSON for grid rows)
export function useActiveApisData() {
  return useQuery({
    queryKey: ["dashboard", "search-apis", "data"],
    queryFn: async (): Promise<ActiveApisDataResponse> => {
      const response = await fetch(`${API_BASE_URL}/search-apis/data`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include", // Include cookies for authentication if needed
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch active APIs data`);
      }
      
      const data = await response.json();
      return data;
    },
    refetchInterval: 30000, // Refetch every 30 seconds
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });
}

// Hook for API BI metrics - Following CQRS pattern like profile pages
export function useApiMetrics() {
  return useQuery({
    queryKey: ["dashboard", "metrics", "api-bi"],
    queryFn: async (): Promise<ApiMetricsData> => {
      // Use buildApiUrl like profile pages do (QuickSetup.tsx, PipelineDesigner.tsx)
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.METRICS.API_BI);
      console.log('📊 [API BI] Fetching from:', url);
      console.log('📊 [API BI] Full URL:', window.location.origin + url);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      console.log('📊 [API BI] Response status:', response.status);
      
      if (!response.ok) {
        console.error(`❌ [API BI] Failed: ${response.status} ${response.statusText}`);
        throw new Error(`HTTP ${response.status}: Failed to fetch API metrics`);
      }
      
      const data = await response.json();
      console.log('✅ [API BI] Successfully fetched data:', data);
      console.log('✅ [API BI] Data keys:', Object.keys(data));
      console.log('✅ [API BI] peak_hour:', data.peak_hour);
      console.log('✅ [API BI] peak_hour_total_queries:', data.peak_hour_total_queries);
      console.log('✅ [API BI] most_active_api:', data.most_active_api);
      
      return data;
    },
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    staleTime: 60000, // Consider data fresh for 1 minute
  });
}

// Hook for Document Vectorized metrics - Following CQRS pattern like profile pages
export function useDocumentVectorizedMetrics() {
  return useQuery({
    queryKey: ["dashboard", "metrics", "document-vectorized"],
    queryFn: async (): Promise<DocumentVectorizedData> => {
      // Use buildApiUrl like profile pages do (QuickSetup.tsx, PipelineDesigner.tsx)
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.METRICS.DOCUMENT_VECTORIZED);
      console.log('📊 [Document Vectorized] Fetching from:', url);
      console.log('📊 [Document Vectorized] Full URL:', window.location.origin + url);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      console.log('📊 [Document Vectorized] Response status:', response.status);
      console.log('📊 [Document Vectorized] Response headers:', Object.fromEntries(response.headers.entries()));
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`❌ [Document Vectorized] Failed: ${response.status} ${response.statusText}`);
        console.error(`❌ [Document Vectorized] Error body:`, errorText.substring(0, 500));
        throw new Error(`HTTP ${response.status}: Failed to fetch document vectorized metrics`);
      }
      
      const contentType = response.headers.get('content-type');
      console.log('📊 [Document Vectorized] Content-Type:', contentType);
      
      const text = await response.text();
      console.log('📊 [Document Vectorized] Raw response (first 500 chars):', text.substring(0, 500));
      
      let data;
      try {
        data = JSON.parse(text);
        console.log('✅ [Document Vectorized] Successfully parsed JSON:', data);
      } catch (parseError) {
        console.error('❌ [Document Vectorized] JSON parse error:', parseError);
        console.error('❌ [Document Vectorized] Response was:', text.substring(0, 1000));
        throw new Error('Failed to parse Document Vectorized response as JSON');
      }
      
      return data;
    },
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    staleTime: 60000, // Consider data fresh for 1 minute
  });
}