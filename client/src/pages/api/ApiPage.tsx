import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useActiveApisData } from "@/hooks/useDashboardData";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Plus,
  Settings,
  Terminal,
  Send,
  Code,
  Download,
  Copy,
  Play,
  CheckCircle,
  Clock,
  AlertCircle,
  Database,
  Shield,
  Globe,
  Key,
  BookOpen,
  TrendingUp,
  Users,
  Activity,
  Zap,
  FileText,
  Upload,
  Eye,
  EyeOff,
  RotateCcw,
  Save,
  Loader2,
} from "lucide-react";

interface SearchResult {
  id: string;
  text: string;
  source: string;
  relevance: number;
  metadata?: Record<string, any>;
}

const CreateApiForm = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingCollections, setIsLoadingCollections] = useState(false);
  const [collections, setCollections] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    apiName: "",
    databaseType: "",
    collectionName: "",
    similarityMetric: "",
    topK: "10",
  });

  // Load collections when Qdrant is selected
  const loadQdrantCollections = async () => {
    setIsLoadingCollections(true);
    try {
      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.QDRANT.GET_COLLECTIONS);
      console.log("🔧 Loading Qdrant collections from:", apiUrl);
      
      const response = await fetch(apiUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const result = await response.json();
      console.log("✅ Qdrant collections:", result);
      
      // Extract collection names from the response
      if (result.collections && Array.isArray(result.collections)) {
        setCollections(result.collections);
      } else if (Array.isArray(result)) {
        setCollections(result);
      } else {
        setCollections([]);
      }
    } catch (error: any) {
      console.error("❌ Failed to load collections:", error);
      toast({
        title: "Warning",
        description: "Failed to load collections. Using default similarity metrics.",
        variant: "destructive",
      });
      // Set default similarity metrics if API fails
      setCollections(["cosine", "euclidean", "dot_product"]);
    } finally {
      setIsLoadingCollections(false);
    }
  };

  // Effect to load collections when database type changes to Qdrant
  React.useEffect(() => {
    if (formData.databaseType === "qdrant") {
      loadQdrantCollections();
      // Reset collection and similarity metric when database type changes
      setFormData(prev => ({ ...prev, collectionName: "", similarityMetric: "" }));
    } else {
      setCollections([]);
      setFormData(prev => ({ ...prev, collectionName: "", similarityMetric: "" }));
    }
  }, [formData.databaseType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    
    try {
      console.log("Creating API:", formData);
      
      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.GENERATE);
      console.log("🔧 Creating API via proxy:", apiUrl);
      
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: formData.apiName,
          collection: formData.collectionName,
          metric: formData.similarityMetric,
          top_k: parseInt(formData.topK),
          filters: {}
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      console.log("✅ API creation result:", result);
      
      // Invalidate and refetch the active APIs data to update the Test API dropdown immediately
      await queryClient.invalidateQueries({
        queryKey: ["dashboard", "search-apis", "data"]
      });
      
      toast({
        title: "Success",
        description: "API created successfully!",
      });
      
      // Reset form after successful creation
      setFormData({
        apiName: "",
        databaseType: "",
        collectionName: "",
        similarityMetric: "",
        topK: "10",
      });
      setCollections([]);
    } catch (error: any) {
      console.error("❌ Failed to create API:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to create API. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Settings className="w-5 h-5 mr-2 text-primary" />
              Create API
            </CardTitle>
            <CardDescription>
              Configure your search API
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="apiName">API Name *</Label>
              <Input
                id="apiName"
                placeholder="e.g., Financial Search API"
                value={formData.apiName}
                onChange={(e) =>
                  setFormData({ ...formData, apiName: e.target.value })
                }
                required
                data-testid="input-api-name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="databaseType">Database Type *</Label>
              <Select
                value={formData.databaseType}
                onValueChange={(value) =>
                  setFormData({ ...formData, databaseType: value })
                }
              >
                <SelectTrigger data-testid="select-database-type">
                  <SelectValue placeholder="Select database type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qdrant">Qdrant</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectionName">Collection Name *</Label>
              <Select
                value={formData.collectionName}
                onValueChange={(value) =>
                  setFormData({ ...formData, collectionName: value })
                }
                disabled={!formData.databaseType || isLoadingCollections}
              >
                <SelectTrigger data-testid="select-collection-name">
                  <SelectValue 
                    placeholder={
                      !formData.databaseType 
                        ? "Select database type first" 
                        : isLoadingCollections 
                        ? "Loading collections..." 
                        : "Select collection"
                    } 
                  />
                </SelectTrigger>
                <SelectContent>
                  {isLoadingCollections ? (
                    <div className="flex items-center justify-center p-2">
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      <span className="text-sm text-muted-foreground">Loading...</span>
                    </div>
                  ) : collections.length > 0 ? (
                    collections.map((collection) => (
                      <SelectItem key={collection} value={collection}>
                        {collection}
                      </SelectItem>
                    ))
                  ) : formData.databaseType ? (
                    <div className="p-2 text-center text-sm text-muted-foreground">
                      No collections available
                    </div>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="similarityMetric">Similarity Metric *</Label>
              <Select
                value={formData.similarityMetric}
                onValueChange={(value) =>
                  setFormData({ ...formData, similarityMetric: value })
                }
              >
                <SelectTrigger data-testid="select-similarity-metric">
                  <SelectValue placeholder="Select similarity metric" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cosine">Cosine</SelectItem>
                  <SelectItem value="euclidean">Euclidean</SelectItem>
                  <SelectItem value="dot_product">Dot Product</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="topK">Top K *</Label>
              <Input
                id="topK"
                type="number"
                min="1"
                max="100"
                placeholder="10"
                value={formData.topK}
                onChange={(e) =>
                  setFormData({ ...formData, topK: e.target.value })
                }
                required
                data-testid="input-top-k"
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={
                !formData.apiName || 
                !formData.databaseType || 
                !formData.collectionName ||
                !formData.similarityMetric || 
                !formData.topK ||
                isCreating ||
                isLoadingCollections
              }
              data-testid="button-create-api"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Creating API...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Create API
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  );
};

const TestApiForm = ({ initialApiId, initialApiName }: { initialApiId?: string; initialApiName?: string }) => {
  const [selectedApi, setSelectedApi] = useState("");
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [responseTime, setResponseTime] = useState<number | null>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [rawResponse, setRawResponse] = useState<any>(null);
  const [headers, setHeaders] = useState<Record<string, string>>({});

  // Load active APIs from dashboard
  const { data: activeApisResponse, isLoading: isLoadingApis, error: apisError } = useActiveApisData();
  
  // Transform active APIs data for the dropdown
  const availableApis = React.useMemo(() => {
    if (!activeApisResponse?.data || !Array.isArray(activeApisResponse.data)) {
      return [];
    }
    
    return activeApisResponse.data.flatMap(api => {
      // Each active API can have multiple endpoints
      if (api.endpoints && Array.isArray(api.endpoints) && api.endpoints.length > 0) {
        return api.endpoints.map((endpoint, index) => ({
          id: `${api.id}-${index}`,
          name: `${api.name}`,
          endpoint: endpoint,
          description: `API: ${api.name} - Endpoint: ${endpoint}`,
          apiName: api.name,
          baseUrl: api.url || `/api/${api.name}`,
          shortEndpoint: endpoint.split('/').pop() || endpoint // Just the last part of the endpoint
        }));
      } else {
        // Fallback: create single endpoint entry if endpoints array is not available
        // Use the url from the transformed data or create a default search endpoint
        const fallbackEndpoint = api.url ? `${api.url}/search` : `/api/${api.name}/search`;
        return [{
          id: api.id || api.name,
          name: `${api.name}`,
          endpoint: fallbackEndpoint,
          description: `API: ${api.name} - Default search endpoint`,
          apiName: api.name,
          baseUrl: api.url || `/api/${api.name}`,
          shortEndpoint: 'search'
        }];
      }
    });
  }, [activeApisResponse]);
  
  // Set selected API when initialApiId or initialApiName is provided and APIs are loaded
  useEffect(() => {
    if (availableApis.length > 0 && !selectedApi) {
      let matchingApi = null;
      
      // Try to find by ID first
      if (initialApiId) {
        matchingApi = availableApis.find(api => api.id === initialApiId);
        if (matchingApi) {
          console.log('🎯 Auto-selecting API from URL by ID:', matchingApi.name, matchingApi.id);
        }
      }
      
      // If not found by ID, try to find by name
      if (!matchingApi && initialApiName) {
        matchingApi = availableApis.find(api => api.apiName === initialApiName || api.name === initialApiName);
        if (matchingApi) {
          console.log('🎯 Auto-selecting API from URL by name:', matchingApi.name, matchingApi.id);
        }
      }
      
      if (matchingApi) {
        setSelectedApi(matchingApi.id);
      } else {
        console.log('⚠️ API not found in available APIs. Searched for:', { initialApiId, initialApiName });
        console.log('Available APIs:', availableApis.map(a => ({ id: a.id, name: a.name, apiName: a.apiName })));
      }
    }
  }, [initialApiId, initialApiName, availableApis, selectedApi]);

  const handleSendRequest = async () => {
    if (!selectedApi || !query) return;

    setIsLoading(true);
    const startTime = Date.now();

    try {
      const selectedApiData = availableApis.find(api => api.id === selectedApi);
      if (!selectedApiData) {
        throw new Error("Selected API not found");
      }
      console.log("🧪 API Test: Sending request to:", selectedApiData.endpoint);
      
      // Use local proxy route to avoid CORS issues
      const response = await fetch('/api/test-api/call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          endpoint: selectedApiData.endpoint,
          query: query,
          method: 'POST'
        }),
      });
      
      const endTime = Date.now();
      const responseTime = endTime - startTime;
      
      // Get response data
      const responseData = await response.json();
      
      // Set response data
      setResponseTime(responseTime);
      setStatusCode(responseData.status || response.status);
      
      // Format the raw response for better display
      const formattedRawResponse = {
        status: responseData.status || response.status,
        statusText: responseData.statusText || response.statusText,
        success: responseData.success || response.ok,
        url: responseData.url,
        timestamp: responseData.timestamp,
        requestBody: responseData.requestBody,
        data: responseData.data
      };
      
      setRawResponse(formattedRawResponse);
      setHeaders({
        "Content-Type": "application/json",
        "X-API-Version": "1.0",
        "X-Request-ID": `req_${Math.random().toString(36).substring(7)}`,
        "X-Response-Time": `${responseTime}ms`,
        "X-Proxy": "true",
      });
      
      // If the response has results, format them for display
      if (responseData.data && Array.isArray(responseData.data.results)) {
        // Ensure all results have required properties with defaults
        const formattedResults = responseData.data.results.map((result: any, index: number) => ({
          id: result.id || `result-${index}`,
          text: result.text || result.payload?.text || JSON.stringify(result, null, 2),
          source: result.source || result.metadata?.source || selectedApiData.name,
          relevance: typeof result.relevance === 'number' ? result.relevance : 
                    typeof result.score === 'number' ? result.score : 1.0,
          metadata: result.metadata || {
            endpoint: selectedApiData.endpoint,
            timestamp: new Date().toISOString(),
            status: responseData.status,
          },
        }));
        setResults(formattedResults);
      } else if (responseData.data && typeof responseData.data === 'object') {
        // Create a result from the response data
        setResults([{
          id: "1",
          text: JSON.stringify(responseData.data, null, 2),
          source: selectedApiData.name,
          relevance: 1.0,
          metadata: {
            endpoint: selectedApiData.endpoint,
            timestamp: new Date().toISOString(),
            status: responseData.status,
          },
        }]);
      } else {
        // Handle plain text responses or error responses
        setResults([{
          id: "1", 
          text: responseData.message || String(responseData.data || responseData),
          source: selectedApiData.name,
          relevance: responseData.error ? 0.0 : 1.0,
          metadata: {
            endpoint: selectedApiData.endpoint,
            timestamp: new Date().toISOString(),
            status: responseData.status,
            error: responseData.error || false,
          },
        }]);
      }
    } catch (error) {
      const endTime = Date.now();
      const responseTime = endTime - startTime;
      
      setResponseTime(responseTime);
      setStatusCode(500);
      setRawResponse({
        error: true,
        message: error instanceof Error ? error.message : "Failed to send request",
        timestamp: new Date().toISOString()
      });
      setHeaders({
        "Content-Type": "application/json",
        "X-Error": "true",
        "X-Response-Time": `${responseTime}ms`,
      });
      setResults([]);
    }
    
    setIsLoading(false);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const downloadResults = () => {
    const dataStr = JSON.stringify(rawResponse, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const exportFileDefaultName = 'search_results.json';
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  const selectedApiDetails = availableApis.find(api => api.id === selectedApi);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
      {/* Request Section */}
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Send className="w-5 h-5 mr-2 text-primary" />
              API Request
            </CardTitle>
            <CardDescription>
              Configure and send your search request
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              <Label htmlFor="api-select">Select API Endpoint</Label>
              <Select
                value={selectedApi}
                onValueChange={setSelectedApi}
                disabled={isLoadingApis}
              >
                <SelectTrigger data-testid="select-api-endpoint">
                  <SelectValue 
                    placeholder={
                      isLoadingApis 
                        ? "Loading APIs..." 
                        : availableApis.length === 0 
                        ? "No active APIs available" 
                        : "Choose an endpoint"
                    } 
                  />
                </SelectTrigger>
                <SelectContent>
                  {isLoadingApis ? (
                    <div className="flex items-center justify-center p-2">
                      <LoadingSpinner size="sm" className="mr-2" />
                      <span className="text-sm text-muted-foreground">Loading APIs...</span>
                    </div>
                  ) : availableApis.length === 0 ? (
                    <div className="p-2 text-center text-sm text-muted-foreground">
                      No active APIs available
                    </div>
                  ) : (
                    availableApis.map((api) => (
                      <SelectItem key={api.id} value={api.id}>
                        <div className="flex flex-col w-full">
                          <span className="font-medium truncate">{api.name}</span>
                          <span className="text-xs text-muted-foreground truncate">
                            {api.shortEndpoint || api.endpoint.split('/').pop()}
                          </span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              
              {apisError && (
                <div className="mt-2">
                  <p className="text-xs text-destructive">
                    Failed to load active APIs: {apisError.message}
                  </p>
                </div>
              )}
              
              {selectedApiDetails && (
                <div className="mt-2 p-2 bg-muted/30 rounded border">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">{selectedApiDetails.apiName}</span>
                    <br />
                    <span className="font-mono">{selectedApiDetails.endpoint}</span>
                  </p>
                </div>
              )}
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="search-query">Search Query</Label>
              <Textarea
                id="search-query"
                placeholder="Enter your search query here..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-[100px] resize-none"
                data-testid="input-search-query"
              />
            </div>
            
            <Button
              onClick={handleSendRequest}
              disabled={!selectedApi || !query || isLoading}
              className="w-full"
              data-testid="button-send-request"
            >
              {isLoading ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Sending Request...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-2" />
                  Send Request
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Code className="w-5 h-5 mr-2 text-primary" />
              Request Details
            </CardTitle>
            <CardDescription>
              HTTP request information
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Method:</span>
              <Badge variant="outline" className="font-mono">POST</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Content-Type:</span>
              <Badge variant="outline" className="font-mono">application/json</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Proxy URL:</span>
              <Badge variant="outline" className="font-mono">
                /api/test-api/call
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Target URL:</span>
              <Badge variant="outline" className="font-mono text-xs break-all">
                {selectedApiDetails ? `${import.meta.env.VITE_EXTERNAL_API_BASE_URL || "http://10.73.88.101:8000"}${selectedApiDetails.endpoint}` : "Select an API"}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Endpoint:</span>
              <Badge variant="outline" className="font-mono">
                {selectedApiDetails?.endpoint || "Select an API"}
              </Badge>
            </div>
            {selectedApiDetails && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Full URL:</span>
                <Badge variant="outline" className="font-mono text-xs break-all">
                  {(import.meta.env.VITE_EXTERNAL_API_BASE_URL || "http://10.73.88.101:8000")}{selectedApiDetails.endpoint}
                </Badge>
              </div>
            )}
            {query && (
              <div className="pt-2 border-t">
                <span className="text-muted-foreground text-xs">Request Body:</span>
                <pre className="mt-1 p-2 bg-muted rounded text-xs font-mono overflow-x-auto">
{JSON.stringify({ search_term: query, limit: 10, include_metadata: true }, null, 2)}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Response Section */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center">
                  <Terminal className="w-5 h-5 mr-2 text-primary" />
                  Response
                </CardTitle>
                <CardDescription>
                  API response and search results
                </CardDescription>
              </div>
              {statusCode && responseTime && (
                <div className="flex items-center space-x-3">
                  <Badge 
                    variant={statusCode >= 200 && statusCode < 300 ? "default" : "destructive"}
                    className={
                      statusCode >= 200 && statusCode < 300 
                        ? "bg-success/10 text-success border-success/20" 
                        : "bg-destructive/10 text-destructive border-destructive/20"
                    }
                  >
                    {statusCode >= 200 && statusCode < 300 ? (
                      <CheckCircle className="w-3 h-3 mr-1" />
                    ) : (
                      <AlertCircle className="w-3 h-3 mr-1" />
                    )}
                    {statusCode} {statusCode >= 200 && statusCode < 300 ? 'OK' : statusCode === 422 ? 'Unprocessable Entity' : 'Error'}
                  </Badge>
                  <div className="flex items-center text-xs text-muted-foreground">
                    <Clock className="w-3 h-3 mr-1" />
                    {responseTime}ms
                  </div>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {!results.length && !isLoading && (
              <div className="text-center py-8 text-muted-foreground">
                <Terminal className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p className="text-sm">Send a request to see the response</p>
              </div>
            )}

            {isLoading && (
              <div className="text-center py-8">
                <LoadingSpinner className="mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Processing your request...</p>
              </div>
            )}

            {results.length > 0 && (
              <Tabs defaultValue="results" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="results" data-testid="tab-results">Results</TabsTrigger>
                  <TabsTrigger value="json" data-testid="tab-json">Raw JSON</TabsTrigger>
                  <TabsTrigger value="headers" data-testid="tab-headers">Headers</TabsTrigger>
                </TabsList>
                
                <TabsContent value="results" className="space-y-4 mt-4">
                  <div className="space-y-4 max-h-96 overflow-y-auto">
                    {results.map((result) => (
                      <div
                        key={result.id}
                        className="p-4 bg-muted/30 rounded-lg border border-border"
                        data-testid={`search-result-${result.id}`}
                      >
                        <div className="flex items-start justify-between mb-2">
                          <Badge variant="outline" className="text-xs">
                            Relevance: {(result.relevance || 0).toFixed(2)}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {result.source}
                          </span>
                        </div>
                        <p className="text-sm text-foreground leading-relaxed">
                          {result.text}
                        </p>
                        {result.metadata && (
                          <div className="mt-2 pt-2 border-t border-border/50">
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              {Object.entries(result.metadata).map(([key, value]) => (
                                <div key={key} className="flex justify-between">
                                  <span className="text-muted-foreground capitalize">
                                    {key}:
                                  </span>
                                  <span className="font-mono">{String(value)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </TabsContent>
                
                <TabsContent value="json" className="mt-4">
                  <div className="relative">
                    <Button
                      variant="outline"
                      size="sm"
                      className="absolute right-2 top-2 z-10"
                      onClick={() => copyToClipboard(JSON.stringify(rawResponse, null, 2))}
                      data-testid="button-copy-json"
                    >
                      <Copy className="w-3 h-3" />
                    </Button>
                    <pre className="p-4 bg-muted rounded-lg text-xs font-mono overflow-auto max-h-96 pr-16">
                      {JSON.stringify(rawResponse, null, 2)}
                    </pre>
                  </div>
                </TabsContent>
                
                <TabsContent value="headers" className="mt-4">
                  <div className="space-y-2">
                    {Object.entries(headers).map(([key, value]) => (
                      <div key={key} className="flex justify-between text-sm">
                        <span className="text-muted-foreground font-medium">{key}:</span>
                        <span className="font-mono">{value}</span>
                      </div>
                    ))}
                  </div>
                </TabsContent>
              </Tabs>
            )}

            {results.length > 0 && (
              <div className="mt-4 pt-4 border-t border-border">
                <Button
                  variant="outline"
                  onClick={downloadResults}
                  className="w-full"
                  data-testid="button-download-results"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download Results
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default function ApiPage() {
  const [location] = useLocation();
  
  // Parse URL parameters using useMemo to ensure proper initialization
  const { tabParam, apiIdParam, apiNameParam } = React.useMemo(() => {
    // Use window.location.search to get the query string
    const searchParams = new URLSearchParams(window.location.search);
    const tab = searchParams.get('tab');
    const apiId = searchParams.get('apiId');
    const apiName = searchParams.get('apiName');
    console.log('📍 ApiPage URL params:', { location, search: window.location.search, tab, apiId, apiName });
    return {
      tabParam: tab,
      apiIdParam: apiId,
      apiNameParam: apiName
    };
  }, [location]);
  
  // Set initial tab value based on URL parameter - default to 'test' if tab param exists
  const [activeTab, setActiveTab] = useState(() => {
    const initialTab = tabParam === 'test' ? 'test' : (tabParam === 'create' ? 'create' : 'create');
    console.log('🎨 Initial tab:', initialTab, 'from tabParam:', tabParam);
    return initialTab;
  });
  
  // Update active tab when URL changes
  React.useEffect(() => {
    console.log('🔄 URL changed, tab param:', tabParam);
    if (tabParam === 'test') {
      console.log('🎯 Setting tab to test');
      setActiveTab('test');
    } else if (tabParam === 'create') {
      console.log('🎯 Setting tab to create');
      setActiveTab('create');
    }
  }, [tabParam]);
  
  return (
    <div className="p-4 space-y-4 md:space-y-5">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="create" className="flex items-center">
            <Plus className="w-4 h-4 mr-2" />
            Create API
          </TabsTrigger>
          <TabsTrigger value="test" className="flex items-center">
            <Terminal className="w-4 h-4 mr-2" />
            Test API
          </TabsTrigger>
        </TabsList>
        
        <TabsContent value="create" className="mt-6">
          <CreateApiForm />
        </TabsContent>
        
        <TabsContent value="test" className="mt-6">
          <TestApiForm initialApiId={apiIdParam || undefined} initialApiName={apiNameParam || undefined} />
        </TabsContent>
      </Tabs>
    </div>
  );
}