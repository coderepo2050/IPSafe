import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Settings,
  Database,
  Cpu,
  FileText,
  Shield,
  Filter,
  Gauge,
  Activity,
  Server,
  Sparkles,
  Info,
  AlertCircle,
  Save,
  Eye,
  Zap,
  Key,
  Globe,
  Lock,
  TrendingUp,
  Layers,
  Search,
} from "lucide-react";

/**
 * PROTOTYPE ONLY - NO FUNCTIONALITY
 * This is a redesigned Create API form with all suggested enhancements
 * Use this for team review and design approval
 */

export default function RedesignApiPage() {
  // Prototype state - not connected to any backend
  const [formData, setFormData] = useState({
    // Basic Configuration
    apiName: "",
    databaseType: "qdrant",
    collectionName: "",
    similarityMetric: "cosine",
    topK: 10,
    
    // Advanced Search Configuration
    retrievalMode: "standard",
    payloadMaxLength: 500,
    hnswEF: 128,
    scoreThreshold: 0.0,
    candidateLimit: 50,        // 🆕 NEW: Candidates before reranking
    vectorWeight: 0.7,         // 🆕 NEW: Hybrid search weight (0=keyword, 1=vector)
    
    // Embedding Configuration
    embeddingModel: "nomic-embed-text",
    embeddingProvider: "ollama",
    embeddingDimension: 768,
    batchEmbedding: false,
    
    // Response Configuration
    responseFormat: "json",
    includeMetadata: true,
    includeChunkMetadata: true,    // 🆕 NEW: Chunk-level metadata
    includeVectors: false,
    highlightMatches: false,
    includeScores: true,           // 🆕 NEW: Include hybrid scores
    
    // Authentication & Security
    enableAuthentication: false,
    apiKey: "",
    rateLimitEnabled: false,
    rateLimit: 100,
    enableCors: false,
    allowedOrigins: "",
    ipWhitelist: "",
    
    // Advanced Filtering
    preFilters: "{}",
    postFilters: "{}",
    dateRangeEnabled: false,
    dateFrom: "",
    dateTo: "",
    sourceFilter: [] as string[],
    
    // Performance & Caching
    enableCaching: false,
    cacheTTL: 300,
    timeoutDuration: 5000,
    
    // Monitoring & Logging
    enableLogging: true,
    logLevel: "INFO",
    analyticsTracking: true,
    
    // Database Configuration
    vectorDbHost: "localhost",
    vectorDbPort: 6333,
    connectionPoolSize: 10,
    
    // Advanced Features
    enableReranking: false,
    rerankingModel: "cohere-rerank-v3",
    multiVectorSearch: false,
    hybridSearchWeight: 0.5,
    diversityRanking: false,
  });

  const isFormValid = formData.apiName.trim().length > 0 && formData.collectionName.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    console.log("PROTOTYPE ONLY - Form Data:", formData);
    alert("This is a prototype. No actual API will be created.");
  };

  const generateApiKey = () => {
    const key = "cc_" + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    setFormData({ ...formData, apiKey: key });
  };

  return (
    <div className="w-full max-w-full">
      {/* Header with Prototype Badge */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <Sparkles className="w-8 h-8 text-primary" />
            Create API - Redesign Prototype
          </h1>
          <p className="text-muted-foreground mt-1">
            Enhanced form with advanced configuration options
          </p>
        </div>
        <Badge variant="outline" className="text-amber-600 border-amber-600 px-4 py-2 text-sm">
          <AlertCircle className="w-4 h-4 mr-2" />
          PROTOTYPE ONLY - NO FUNCTIONALITY
        </Badge>
      </div>

      <form onSubmit={handleSubmit} className="w-full space-y-3 md:space-y-4 p-3">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 w-full min-w-0">
          {/* Main Configuration Column */}
          <div className="lg:col-span-2 space-y-4 min-w-0">
            
            {/* Basic Configuration - Always Visible */}
            <Card className="border-2 border-primary/20">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center text-xl">
                  <Settings className="w-5 h-5 mr-2 text-primary" />
                  Basic Configuration
                </CardTitle>
                <CardDescription>
                  Essential settings for your search API
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="apiName" className="flex items-center">
                      API Name <span className="text-destructive ml-1">*</span>
                      <Info className="w-3 h-3 ml-1 text-muted-foreground" />
                    </Label>
                    <Input
                      id="apiName"
                      placeholder="e.g., Financial Search API"
                      value={formData.apiName}
                      onChange={(e) => setFormData({ ...formData, apiName: e.target.value })}
                    />
                    <p className="text-xs text-muted-foreground">Unique identifier for your API</p>
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="databaseType">
                      Database Type <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={formData.databaseType}
                      onValueChange={(value) => setFormData({ ...formData, databaseType: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="qdrant">Qdrant</SelectItem>
                        <SelectItem value="pinecone" disabled>Pinecone (Coming Soon)</SelectItem>
                        <SelectItem value="weaviate" disabled>Weaviate (Coming Soon)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="collectionName">
                      Collection Name <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={formData.collectionName}
                      onValueChange={(value) => setFormData({ ...formData, collectionName: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select collection" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="document_vectors">document_vectors</SelectItem>
                        <SelectItem value="financial_docs">financial_docs</SelectItem>
                        <SelectItem value="legal_contracts">legal_contracts</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="similarityMetric">
                      Similarity Metric <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={formData.similarityMetric}
                      onValueChange={(value) => setFormData({ ...formData, similarityMetric: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cosine">Cosine</SelectItem>
                        <SelectItem value="euclidean">Euclidean</SelectItem>
                        <SelectItem value="dot_product">Dot Product</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="topK" className="flex items-center justify-between">
                    <span>Top K Results <span className="text-destructive">*</span></span>
                    <Badge variant="outline">{formData.topK}</Badge>
                  </Label>
                  <Slider
                    value={[formData.topK]}
                    onValueChange={([value]) => setFormData({ ...formData, topK: value })}
                    min={1}
                    max={100}
                    step={1}
                    className="w-full [&>span>span]:bg-blue-600 [&>span>span]:dark:bg-blue-500 [&>span>button]:border-blue-600 [&>span>button]:dark:border-blue-500"
                  />
                  <p className="text-xs text-muted-foreground">Number of results to return (1-100)</p>
                </div>
              </CardContent>
            </Card>

            {/* Advanced Sections - Default fields visible, Advanced options collapsible */}
            <div className="space-y-3">
              
              {/* Advanced Search Configuration */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Search className="w-5 h-5 text-primary" />
                    </div>
                    Advanced Search Settings
                  </CardTitle>
                  <CardDescription>
                    Configure retrieval mode and search parameters
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Required/Common Fields */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="retrievalMode" className="text-sm font-medium">Retrieval Mode</Label>
                      <Select
                        value={formData.retrievalMode}
                        onValueChange={(value) => setFormData({ ...formData, retrievalMode: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="standard">Keyword</SelectItem>
                          <SelectItem value="hybrid">Hybrid</SelectItem>
                          <SelectItem value="semantic">Semantic</SelectItem>
                          <SelectItem value="keyword">Keyword (BM25)</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">Search algorithm type</p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="payloadMaxLength" className="text-sm font-medium">Payload Max Length</Label>
                      <Input
                        id="payloadMaxLength"
                        type="number"
                        min={100}
                        max={5000}
                        value={formData.payloadMaxLength}
                        onChange={(e) => setFormData({ ...formData, payloadMaxLength: parseInt(e.target.value) })}
                        style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                        className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                      />
                      <p className="text-xs text-muted-foreground">Max characters in response (100-5000)</p>
                    </div>
                  </div>

                  {/* Advanced Options - Nested Accordion */}
                  <div className="mt-6 border-t pt-4">
                    <Accordion type="single" collapsible className="w-full">
                      <AccordionItem value="advanced-search" className="border rounded-md px-3 bg-muted/30">
                        <AccordionTrigger className="hover:no-underline py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <Settings className="w-4 h-4 text-muted-foreground" />
                            <span className="font-medium">Advanced Options</span>
                            <Badge variant="outline" className="text-xs">4 more settings</Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-3 pt-3 pb-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label htmlFor="hnswEF" className="text-sm">HNSW EF Parameter</Label>
                              <Input
                                id="hnswEF"
                                type="number"
                                min={16}
                                max={512}
                                value={formData.hnswEF}
                                onChange={(e) => setFormData({ ...formData, hnswEF: parseInt(e.target.value) })}
                                style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                                className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                              />
                              <p className="text-xs text-muted-foreground">Search accuracy vs speed (16-512)</p>
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor="scoreThreshold" className="text-sm">Score Threshold</Label>
                              <Input
                                id="scoreThreshold"
                                type="number"
                                min={0}
                                max={1}
                                step={0.01}
                                value={formData.scoreThreshold}
                                onChange={(e) => setFormData({ ...formData, scoreThreshold: parseFloat(e.target.value) })}
                                style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                                className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                              />
                              <p className="text-xs text-muted-foreground">Minimum relevance score (0.0-1.0)</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label htmlFor="candidateLimit" className="text-sm flex items-center gap-2">
                                Candidate Limit
                                <Badge variant="outline" className="text-xs bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400">NEW</Badge>
                              </Label>
                              <Input
                                id="candidateLimit"
                                type="number"
                                min={10}
                                max={500}
                                value={formData.candidateLimit}
                                onChange={(e) => setFormData({ ...formData, candidateLimit: parseInt(e.target.value) })}
                                style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                                className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                              />
                              <p className="text-xs text-muted-foreground">Candidates to fetch before reranking (10-500)</p>
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor="vectorWeight" className="text-sm flex items-center gap-2">
                                Vector Weight (Hybrid)
                                <Badge variant="outline" className="text-xs bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400">NEW</Badge>
                              </Label>
                              <div className="space-y-2">
                                <Slider
                                  id="vectorWeight"
                                  min={0}
                                  max={1}
                                  step={0.1}
                                  value={[formData.vectorWeight]}
                                  onValueChange={(value) => setFormData({ ...formData, vectorWeight: value[0] })}
                                  className="w-full [&>span>span]:bg-blue-600 [&>span>span]:dark:bg-blue-500 [&>span>button]:border-blue-600 [&>span>button]:dark:border-blue-500"
                                />
                                <div className="flex justify-between text-xs text-muted-foreground">
                                  <span>Keyword</span>
                                  <span className="font-semibold">{formData.vectorWeight}</span>
                                  <span>Semantic</span>
                                </div>
                              </div>
                              <p className="text-xs text-muted-foreground">0 = Pure keyword, 1 = Pure semantic</p>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </div>
                </CardContent>
              </Card>

              {/* Embedding Configuration */}
              {/* <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Cpu className="w-5 h-5 text-primary" />
                    </div>
                    Embedding & Model Configuration
                  </CardTitle>
                  <CardDescription>
                    Select embedding provider and model
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="embeddingProvider" className="text-sm font-medium">Embedding Provider</Label>
                      <Select
                        value={formData.embeddingProvider}
                        onValueChange={(value) => setFormData({ ...formData, embeddingProvider: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ollama">Ollama (Local)</SelectItem>
                          <SelectItem value="openai">OpenAI</SelectItem>
                          <SelectItem value="cohere">Cohere</SelectItem>
                          <SelectItem value="huggingface">HuggingFace</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="embeddingModel" className="text-sm font-medium">Embedding Model</Label>
                      <Select
                        value={formData.embeddingModel}
                        onValueChange={(value) => setFormData({ ...formData, embeddingModel: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="nomic-embed-text">nomic-embed-text</SelectItem>
                          <SelectItem value="text-embedding-3-small">OpenAI Small</SelectItem>
                          <SelectItem value="text-embedding-3-large">OpenAI Large</SelectItem>
                          <SelectItem value="embed-english-v3.0">Cohere English v3</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-6 border-t pt-4">
                    <Accordion type="single" collapsible className="w-full">
                      <AccordionItem value="advanced-embedding" className="border rounded-md px-3 bg-muted/30">
                        <AccordionTrigger className="hover:no-underline py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <Settings className="w-4 h-4 text-muted-foreground" />
                            <span className="font-medium">Advanced Options</span>
                            <Badge variant="outline" className="text-xs">2 more settings</Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-3 pt-3 pb-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label htmlFor="embeddingDimension" className="text-sm">Embedding Dimension</Label>
                              <Input
                                id="embeddingDimension"
                                type="number"
                                value={formData.embeddingDimension}
                                onChange={(e) => setFormData({ ...formData, embeddingDimension: parseInt(e.target.value) })}
                                disabled
                              />
                              <p className="text-xs text-muted-foreground">Auto-determined by model</p>
                            </div>

                            <div className="space-y-2">
                              <Label className="flex items-center justify-between text-sm">
                                <span>Batch Embedding</span>
                                <Switch
                                  checked={formData.batchEmbedding}
                                  onCheckedChange={(checked) => setFormData({ ...formData, batchEmbedding: checked })}
                                />
                              </Label>
                              <p className="text-xs text-muted-foreground">Process multiple queries at once</p>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </div>
                </CardContent>
              </Card> */}

              {/* Response Configuration */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <FileText className="w-5 h-5 text-primary" />
                    </div>
                    Response Configuration
                  </CardTitle>
                  <CardDescription>
                    Customize response format and content
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="responseFormat" className="text-sm font-medium">Response Format</Label>
                      <Select
                        value={formData.responseFormat}
                        onValueChange={(value) => setFormData({ ...formData, responseFormat: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="json">JSON</SelectItem>
                          <SelectItem value="xml">XML</SelectItem>
                          <SelectItem value="csv">CSV</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                        <Label className="text-sm">Include Metadata</Label>
                        <Switch
                          checked={formData.includeMetadata}
                          onCheckedChange={(checked) => setFormData({ ...formData, includeMetadata: checked })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Advanced Options - Nested Accordion */}
                  <div className="mt-6 border-t pt-4">
                    <Accordion type="single" collapsible className="w-full">
                      <AccordionItem value="advanced-response" className="border rounded-md px-3 bg-muted/30">
                        <AccordionTrigger className="hover:no-underline py-3 text-sm">
                          <div className="flex items-center gap-2">
                            <Settings className="w-4 h-4 text-muted-foreground" />
                            <span className="font-medium">Advanced Options</span>
                            <Badge variant="outline" className="text-xs">4 more settings</Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="space-y-3 pt-3 pb-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex items-center justify-between p-3 bg-muted/10 rounded">
                              <div className="space-y-0.5">
                                <Label className="flex items-center gap-2 text-sm">
                                  Include Chunk Metadata
                                  <Badge variant="outline" className="text-xs bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400">NEW</Badge>
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                  Chunk-level metadata
                                </p>
                              </div>
                              <Switch
                                checked={formData.includeChunkMetadata}
                                onCheckedChange={(checked) => setFormData({ ...formData, includeChunkMetadata: checked })}
                              />
                            </div>

                            <div className="flex items-center justify-between p-3 bg-muted/10 rounded">
                              <div className="space-y-0.5">
                                <Label className="flex items-center gap-2 text-sm">
                                  Include Scores
                                  <Badge variant="outline" className="text-xs bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400">NEW</Badge>
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                  Hybrid scores
                                </p>
                              </div>
                              <Switch
                                checked={formData.includeScores}
                                onCheckedChange={(checked) => setFormData({ ...formData, includeScores: checked })}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex items-center justify-between p-3 bg-muted/10 rounded">
                              <Label className="text-sm">Include Vectors</Label>
                              <Switch
                                checked={formData.includeVectors}
                                onCheckedChange={(checked) => setFormData({ ...formData, includeVectors: checked })}
                              />
                            </div>

                            <div className="flex items-center justify-between p-3 bg-muted/10 rounded">
                              <div className="space-y-0.5">
                                <Label className="text-sm">Highlight Matches</Label>
                                <p className="text-xs text-muted-foreground">
                                  Highlight query terms
                                </p>
                              </div>
                              <Switch
                                checked={formData.highlightMatches}
                                onCheckedChange={(checked) => setFormData({ ...formData, highlightMatches: checked })}
                              />
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </div>
                </CardContent>
              </Card>

              {/* Authentication & Security */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Shield className="w-5 h-5 text-primary" />
                    </div>
                    Authentication & Security
                  </CardTitle>
                  <CardDescription>
                    Secure your API with authentication and access controls
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                    <div className="space-y-0.5">
                      <Label className="flex items-center">
                        <Lock className="w-4 h-4 mr-2" />
                        Enable Authentication
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Require API key for access
                      </p>
                    </div>
                    <Switch
                      checked={formData.enableAuthentication}
                      onCheckedChange={(checked) => setFormData({ ...formData, enableAuthentication: checked })}
                    />
                  </div>

                  {formData.enableAuthentication && (
                    <div className="space-y-3 p-3 bg-muted/10 rounded-lg border-2 border-primary/20">
                      <div className="space-y-2">
                        <Label htmlFor="apiKey" className="flex items-center">
                          <Key className="w-4 h-4 mr-2" />
                          API Key
                        </Label>
                        <div className="flex gap-2">
                          <Input
                            id="apiKey"
                            type="password"
                            placeholder="Generated API key"
                            value={formData.apiKey}
                            readOnly
                          />
                          <Button type="button" variant="outline" onClick={generateApiKey}>
                            <Zap className="w-4 h-4 mr-2" />
                            Generate
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label>Rate Limiting</Label>
                            <Switch
                              checked={formData.rateLimitEnabled}
                              onCheckedChange={(checked) => setFormData({ ...formData, rateLimitEnabled: checked })}
                            />
                          </div>
                          {formData.rateLimitEnabled && (
                            <Input
                              type="number"
                              value={formData.rateLimit}
                              onChange={(e) => setFormData({ ...formData, rateLimit: parseInt(e.target.value) })}
                              placeholder="Requests per minute"
                              style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                              className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                            />
                          )}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label>Enable CORS</Label>
                            <Switch
                              checked={formData.enableCors}
                              onCheckedChange={(checked) => setFormData({ ...formData, enableCors: checked })}
                            />
                          </div>
                          {formData.enableCors && (
                            <Input
                              placeholder="Allowed origins (comma-separated)"
                              value={formData.allowedOrigins}
                              onChange={(e) => setFormData({ ...formData, allowedOrigins: e.target.value })}
                            />
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="ipWhitelist">IP Whitelist</Label>
                        <Textarea
                          id="ipWhitelist"
                          placeholder="192.168.1.1, 10.0.0.0/8"
                          value={formData.ipWhitelist}
                          onChange={(e) => setFormData({ ...formData, ipWhitelist: e.target.value })}
                          rows={2}
                        />
                        <p className="text-xs text-muted-foreground">Comma-separated IP addresses or CIDR blocks</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Advanced Filtering */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Filter className="w-5 h-5 text-primary" />
                    </div>
                    Advanced Filtering
                  </CardTitle>
                  <CardDescription>
                    Filter search results by metadata and date ranges
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="preFilters">Pre-filters (JSON)</Label>
                      <Textarea
                        id="preFilters"
                        placeholder='{"field": "value"}'
                        value={formData.preFilters}
                        onChange={(e) => setFormData({ ...formData, preFilters: e.target.value })}
                        rows={3}
                        className="font-mono text-xs"
                      />
                      <p className="text-xs text-muted-foreground">Applied before search</p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="postFilters">Post-filters (JSON)</Label>
                      <Textarea
                        id="postFilters"
                        placeholder='{"field": "value"}'
                        value={formData.postFilters}
                        onChange={(e) => setFormData({ ...formData, postFilters: e.target.value })}
                        rows={3}
                        className="font-mono text-xs"
                      />
                      <p className="text-xs text-muted-foreground">Applied after search</p>
                    </div>
                  </div>

                  <div className="space-y-3 p-3 bg-muted/10 rounded-lg">
                    <div className="flex items-center justify-between">
                      <Label>Date Range Filter</Label>
                      <Switch
                        checked={formData.dateRangeEnabled}
                        onCheckedChange={(checked) => setFormData({ ...formData, dateRangeEnabled: checked })}
                      />
                    </div>
                    
                    {formData.dateRangeEnabled && (
                      <div className="grid grid-cols-2 gap-4 pt-2">
                        <div className="space-y-2">
                          <Label htmlFor="dateFrom" className="text-xs">From Date</Label>
                          <Input
                            id="dateFrom"
                            type="date"
                            value={formData.dateFrom}
                            onChange={(e) => setFormData({ ...formData, dateFrom: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="dateTo" className="text-xs">To Date</Label>
                          <Input
                            id="dateTo"
                            type="date"
                            value={formData.dateTo}
                            onChange={(e) => setFormData({ ...formData, dateTo: e.target.value })}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sourceFilter">Source Filter</Label>
                    <Input
                      id="sourceFilter"
                      placeholder="Comma-separated sources"
                      onChange={(e) => setFormData({ ...formData, sourceFilter: e.target.value.split(',').map(s => s.trim()) })}
                    />
                    <p className="text-xs text-muted-foreground">Filter by document source</p>
                  </div>
                </CardContent>
              </Card>

              {/* Performance & Caching */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Gauge className="w-5 h-5 text-primary" />
                    </div>
                    Performance & Caching
                  </CardTitle>
                  <CardDescription>
                    Optimize response times with caching
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                    <div className="space-y-0.5">
                      <Label>Enable Caching</Label>
                      <p className="text-xs text-muted-foreground">
                        Cache frequent queries for faster responses
                      </p>
                    </div>
                    <Switch
                      checked={formData.enableCaching}
                      onCheckedChange={(checked) => setFormData({ ...formData, enableCaching: checked })}
                    />
                  </div>

                  {formData.enableCaching && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-muted/10 rounded-lg">
                      <div className="space-y-2">
                        <Label htmlFor="cacheTTL">Cache TTL (seconds)</Label>
                        <Input
                          id="cacheTTL"
                          type="number"
                          min={60}
                          max={86400}
                          value={formData.cacheTTL}
                          onChange={(e) => setFormData({ ...formData, cacheTTL: parseInt(e.target.value) })}
                          style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                          className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                        />
                        <p className="text-xs text-muted-foreground">Time to live: 60s - 24h</p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="timeoutDuration">Timeout (ms)</Label>
                        <Input
                          id="timeoutDuration"
                          type="number"
                          min={1000}
                          max={30000}
                          value={formData.timeoutDuration}
                          onChange={(e) => setFormData({ ...formData, timeoutDuration: parseInt(e.target.value) })}
                          style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                          className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                        />
                        <p className="text-xs text-muted-foreground">Query timeout: 1s - 30s</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Monitoring & Logging */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Activity className="w-5 h-5 text-primary" />
                    </div>
                    Monitoring & Logging
                  </CardTitle>
                  <CardDescription>
                    Track API usage and performance metrics
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                      <Label>Enable Logging</Label>
                      <Switch
                        checked={formData.enableLogging}
                        onCheckedChange={(checked) => setFormData({ ...formData, enableLogging: checked })}
                      />
                    </div>

                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded">
                      <Label>Analytics Tracking</Label>
                      <Switch
                        checked={formData.analyticsTracking}
                        onCheckedChange={(checked) => setFormData({ ...formData, analyticsTracking: checked })}
                      />
                    </div>
                  </div>

                  {formData.enableLogging && (
                    <div className="space-y-2">
                      <Label htmlFor="logLevel">Log Level</Label>
                      <Select
                        value={formData.logLevel}
                        onValueChange={(value) => setFormData({ ...formData, logLevel: value })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DEBUG">DEBUG</SelectItem>
                          <SelectItem value="INFO">INFO</SelectItem>
                          <SelectItem value="WARNING">WARNING</SelectItem>
                          <SelectItem value="ERROR">ERROR</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Database Configuration */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Database className="w-5 h-5 text-primary" />
                    </div>
                    Database Configuration
                  </CardTitle>
                  <CardDescription>
                    Configure vector database connection settings
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="vectorDbHost">Vector DB Host</Label>
                      <Input
                        id="vectorDbHost"
                        placeholder="localhost or IP address"
                        value={formData.vectorDbHost}
                        onChange={(e) => setFormData({ ...formData, vectorDbHost: e.target.value })}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="vectorDbPort">Port</Label>
                      <Input
                        id="vectorDbPort"
                        type="number"
                        value={formData.vectorDbPort}
                        onChange={(e) => setFormData({ ...formData, vectorDbPort: parseInt(e.target.value) })}
                        style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                        className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="connectionPoolSize">Connection Pool Size</Label>
                    <Input
                      id="connectionPoolSize"
                      type="number"
                      min={1}
                      max={50}
                      value={formData.connectionPoolSize}
                      onChange={(e) => setFormData({ ...formData, connectionPoolSize: parseInt(e.target.value) })}
                      style={{ MozAppearance: 'textfield' } as React.CSSProperties}
                      className="[&::-webkit-inner-spin-button]:hidden [&::-webkit-outer-spin-button]:hidden"
                    />
                    <p className="text-xs text-muted-foreground">Max concurrent connections (1-50)</p>
                  </div>
                </CardContent>
              </Card>

              {/* Advanced Features */}
              <Card className="border-2 border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center text-xl">
                    <div className="p-2 rounded-lg bg-primary/10 mr-3">
                      <Sparkles className="w-5 h-5 text-primary" />
                    </div>
                    Advanced Features
                  </CardTitle>
                  <CardDescription>
                    Enable reranking, multi-vector search, and more
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                      <div className="space-y-0.5">
                        <Label>Enable Reranking</Label>
                        <p className="text-xs text-muted-foreground">
                          Improve relevance with cross-encoder
                        </p>
                      </div>
                      <Switch
                        checked={formData.enableReranking}
                        onCheckedChange={(checked) => setFormData({ ...formData, enableReranking: checked })}
                      />
                    </div>

                    {formData.enableReranking && (
                      <div className="space-y-2 p-3 bg-muted/10 rounded-lg">
                        <Label htmlFor="rerankingModel">Reranking Model</Label>
                        <Select
                          value={formData.rerankingModel}
                          onValueChange={(value) => setFormData({ ...formData, rerankingModel: value })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cohere-rerank-v3">Cohere Rerank v3</SelectItem>
                            <SelectItem value="cross-encoder-ms-marco">MS MARCO Cross-Encoder</SelectItem>
                            <SelectItem value="bge-reranker-large">BGE Reranker Large</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                      <div className="space-y-0.5">
                        <Label>Multi-Vector Search</Label>
                        <p className="text-xs text-muted-foreground">
                          Search across multiple collections
                        </p>
                      </div>
                      <Switch
                        checked={formData.multiVectorSearch}
                        onCheckedChange={(checked) => setFormData({ ...formData, multiVectorSearch: checked })}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="flex items-center justify-between">
                        <span>Hybrid Search Weight</span>
                        <Badge variant="outline">{formData.hybridSearchWeight.toFixed(2)}</Badge>
                      </Label>
                      <Slider
                        value={[formData.hybridSearchWeight]}
                        onValueChange={([value]) => setFormData({ ...formData, hybridSearchWeight: value })}
                        min={0}
                        max={1}
                        step={0.1}
                        className="w-full"
                      />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Keyword</span>
                        <span>Semantic</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                      <div className="space-y-0.5">
                        <Label>Diversity Ranking (MMR)</Label>
                        <p className="text-xs text-muted-foreground">
                          Ensure diverse results
                        </p>
                      </div>
                      <Switch
                        checked={formData.diversityRanking}
                        onCheckedChange={(checked) => setFormData({ ...formData, diversityRanking: checked })}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Preview/Summary Column */}
          <div className="min-w-0">
            <Card className="lg:sticky lg:top-4">
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Eye className="w-5 h-5 mr-2 text-primary" />
                  Configuration Preview
                </CardTitle>
                <CardDescription>Review your API settings</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="space-y-2">
                  <h4 className="font-semibold text-foreground">Basic Info</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">API Name:</span>
                      <span className="font-medium">{formData.apiName || "Not set"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Database:</span>
                      <span className="font-medium">{formData.databaseType}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Collection:</span>
                      <span className="font-medium">{formData.collectionName || "Not selected"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Metric:</span>
                      <span className="font-medium">{formData.similarityMetric}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Top K:</span>
                      <span className="font-medium">{formData.topK}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Features Enabled</h4>
                  <div className="flex flex-wrap gap-1">
                    {formData.enableAuthentication && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Lock className="w-3 h-3 mr-1" />
                        Auth
                      </Badge>
                    )}
                    {formData.enableCaching && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Zap className="w-3 h-3 mr-1" />
                        Cache
                      </Badge>
                    )}
                    {formData.enableReranking && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <TrendingUp className="w-3 h-3 mr-1" />
                        Rerank
                      </Badge>
                    )}
                    {formData.enableLogging && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Activity className="w-3 h-3 mr-1" />
                        Logging
                      </Badge>
                    )}
                    {formData.analyticsTracking && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Activity className="w-3 h-3 mr-1" />
                        Analytics
                      </Badge>
                    )}
                    {formData.rateLimitEnabled && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Gauge className="w-3 h-3 mr-1" />
                        Rate Limit
                      </Badge>
                    )}
                    {formData.multiVectorSearch && (
                      <Badge className="text-xs bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">
                        <Layers className="w-3 h-3 mr-1" />
                        Multi-Vector
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Search</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Retrieval Mode:</span>
                      <span className="font-medium">{formData.retrievalMode}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Payload Limit:</span>
                      <span className="font-medium">{formData.payloadMaxLength} chars</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">HNSW EF:</span>
                      <span className="font-medium">{formData.hnswEF}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Score Threshold:</span>
                      <span className="font-medium">{formData.scoreThreshold}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Embedding</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Provider:</span>
                      <span className="font-medium">{formData.embeddingProvider}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Model:</span>
                      <span className="font-medium truncate max-w-[120px]" title={formData.embeddingModel}>
                        {formData.embeddingModel}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Response</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Format:</span>
                      <span className="font-medium">{formData.responseFormat}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Metadata:</span>
                      <span className="font-medium">{formData.includeMetadata ? "On" : "Off"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Chunk Metadata:</span>
                      <span className="font-medium">{formData.includeChunkMetadata ? "On" : "Off"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Vectors:</span>
                      <span className="font-medium">{formData.includeVectors ? "On" : "Off"}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Security</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Authentication:</span>
                      <span className="font-medium">{formData.enableAuthentication ? "Enabled" : "Disabled"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Rate Limit:</span>
                      <span className="font-medium">
                        {formData.rateLimitEnabled ? `${formData.rateLimit}/min` : "Off"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">CORS:</span>
                      <span className="font-medium">{formData.enableCors ? "Enabled" : "Disabled"}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Database</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Host:</span>
                      <span className="font-medium">{formData.vectorDbHost}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Port:</span>
                      <span className="font-medium">{formData.vectorDbPort}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Pool Size:</span>
                      <span className="font-medium">{formData.connectionPoolSize}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t pt-2 space-y-2">
                  <h4 className="font-semibold text-foreground">Performance</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Caching:</span>
                      <span className="font-medium">{formData.enableCaching ? "Enabled" : "Disabled"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Timeout:</span>
                      <span className="font-medium">{formData.timeoutDuration} ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Logging:</span>
                      <span className="font-medium">{formData.enableLogging ? formData.logLevel : "Off"}</span>
                    </div>
                  </div>
                </div>

                <Button type="submit" className="w-full mt-4" disabled={!isFormValid}>
                  <Save className="w-4 h-4 mr-2" />
                  Create API (Prototype)
                </Button>
                
                <p className="text-xs text-center text-muted-foreground">
                  This is a prototype - no actual API will be created
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
