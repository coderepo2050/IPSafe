import { useQuery } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";

export interface ApiMetricsData {
  average_response_time_ms: number;
  average_top_result_score: number;
  total_queries_analyzed: number;
  success_rate?: number;
  peak_hour: number;
  peak_hour_total_queries: number;
  peak_window?: string;
  peak_window_timestamp?: string;
  peak_window_label?: string;
  distribution_total_queries: number;
  most_active_api: {
    api_name: string;
    total_calls: number;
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

// Hook to fetch metrics from real API endpoint
export function useTestMetrics() {
  return useQuery({
    queryKey: ["test-metrics", "api-bi"],
    queryFn: async (): Promise<ApiMetricsData> => {
      console.log('📊 Fetching API metrics from real API endpoint...');
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.METRICS.API_BI);
      console.log('🔗 API Metrics URL:', url);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      
      if (!response.ok) {
        console.error(`❌ Failed to fetch API metrics: ${response.status} ${response.statusText}`);
        throw new Error(`HTTP ${response.status}: Failed to fetch API metrics`);
      }
      
      const data = await response.json();
      console.log('✅ API metrics fetched successfully:', data);
      return data;
    },
    staleTime: 60000, // Consider data fresh for 1 minute
    retry: 2,
  });
}
