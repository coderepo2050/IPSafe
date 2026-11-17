import { useState, useCallback, useEffect } from "react";
import * as React from "react";
import { useLocation } from "wouter";
import ReactFlow, {
  Node,
  Edge,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  Handle,
  Position,
} from "reactflow";
import "reactflow/dist/style.css";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DataSourceConfigForm } from "@/components/DataSourceConfigForm";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { featureFlags, isConnectorVisible, isParserVisible } from "@/lib/featureFlags";
import type { Connector, ParserProfile } from "@shared/schema";
import {
  Database,
  FileText,
  Cpu,
  Send,
  Play,
  Save,
  Settings,
  Workflow,
  FolderOpen,
  Type,
  Layers,
  Share2,
  Download,
  Trash2,
  Eye,
  Search,
  Grid3X3,
  List,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Loader2,
  X,
  RefreshCw,
  CalendarIcon,
  Clock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, parse } from "date-fns";

// Custom node types with Unstructured UI styling
const nodeTypes = {
  source: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <FolderOpen className="w-8 h-8 text-yellow-600 dark:text-yellow-500" />
        <div className="text-lg font-semibold">Source</div>
        <div className="text-xs text-muted-foreground">{data.connectorName || data.sourceType || 'Configure source'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
  
  parser: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <FileText className="w-8 h-8 text-blue-600 dark:text-blue-500" />
        <div className="text-lg font-semibold">Parser</div>
        <div className="text-xs text-muted-foreground truncate max-w-[120px]">{data.parserProfileName || data.parserType || 'Document parser'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
  
  textProcessing: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <Type className="w-8 h-8 text-purple-600 dark:text-purple-500" />
        <div className="text-lg font-semibold">Text Processing</div>
        <div className="text-xs text-muted-foreground truncate max-w-[120px]">{data.processingType || 'Clean & normalize'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
  
  chunk: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <Layers className="w-8 h-8 text-green-600 dark:text-green-500" />
        <div className="text-lg font-semibold">Chunk</div>
        <div className="text-xs text-muted-foreground truncate max-w-[120px]">{data.chunkSize || '1000 tokens'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
  
  embedding: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <Share2 className="w-8 h-8 text-orange-600 dark:text-orange-500" />
        <div className="text-lg font-semibold">Embedding</div>
        <div className="text-xs text-muted-foreground truncate max-w-[120px]">{data.embeddingModel || 'text-embedding-3'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
  
  export: ({ data, selected }: { data: any; selected: boolean }) => (
    <div 
      className={`px-8 py-6 rounded-lg border-2 transition-all min-w-[200px] ${
        selected 
          ? 'border-primary bg-primary/5 shadow-lg' 
          : 'border-border bg-card hover:border-primary/50'
      }`}
    >
      <Handle 
        type="target" 
        position={Position.Left} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
      <div className="flex flex-col items-center gap-2">
        <Download className="w-8 h-8 text-green-600 dark:text-green-500" />
        <div className="text-lg font-semibold">Export</div>
        <div className="text-xs text-muted-foreground truncate max-w-[120px]">{data.destination || 'Configure destination'}</div>
      </div>
      <Handle 
        type="source" 
        position={Position.Right} 
        style={{ background: '#6b7280', width: '12px', height: '12px' }} 
      />
    </div>
  ),
};

// Fixed linear workflow nodes
const initialNodes: Node[] = [
  {
    id: "source",
    type: "source",
    position: { x: 50, y: 250 },
    data: { 
      label: "Source",
      sourceType: "",
      configuration: {}
    },
  },
  {
    id: "parser",
    type: "parser",
    position: { x: 300, y: 250 },
    data: { 
      label: "Parser",
      parserType: "",
      configuration: {}
    },
  },
  {
    id: "textProcessing",
    type: "textProcessing",
    position: { x: 550, y: 250 },
    data: { 
      label: "Text Processing",
      processingType: "",
      configuration: {}
    },
  },
  {
    id: "chunk",
    type: "chunk",
    position: { x: 800, y: 250 },
    data: { 
      label: "Chunk",
      chunkSize: "",
      configuration: {}
    },
  },
  {
    id: "embedding",
    type: "embedding",
    position: { x: 1050, y: 250 },
    data: { 
      label: "Embedding",
      embeddingModel: "",
      configuration: {}
    },
  },
  {
    id: "export",
    type: "export",
    position: { x: 1300, y: 250 },
    data: { 
      label: "Export",
      destination: "",
      configuration: {}
    },
  },
];

// Fixed edges connecting the pipeline
const initialEdges: Edge[] = [
  { id: "e-source-parser", source: "source", target: "parser", animated: true },
  { id: "e-parser-textProcessing", source: "parser", target: "textProcessing", animated: true },
  { id: "e-textProcessing-chunk", source: "textProcessing", target: "chunk", animated: true },
  { id: "e-chunk-embedding", source: "chunk", target: "embedding", animated: true },
  { id: "e-embedding-export", source: "embedding", target: "export", animated: true },
];

// Types for saved pipeline - match backend API response
interface SavedPipeline {
  id?: number;
  pipeline_name: string;
  template_name?: string;
  description?: string | null;
  version?: string;
  import_profile?: string | null;
  parsing_profile?: string | null;
  text_processing_profile?: string | null;
  chunking_profile?: string | null;
  embedding_profile?: string | null;
  export_profile?: string | null;
  created_at?: string;
  created_datetime?: string;
  updated_at?: string;
}

interface TemplateVersion {
  id?: number;
  version: string | number;
  version_number?: string | number;
  template_name?: string;
  description?: string;
  import_profile_name?: string;
  parsing_profile_name?: string;
  text_processing_profile_name?: string;
  chunking_profile_name?: string;
  embedding_profile_name?: string;
  export_profile_name?: string;
  is_active?: boolean;
  created_at?: string;
  created_datetime?: string;
  [key: string]: unknown;
}

export default function PipelineDesigner() {
  const [, setLocation] = useLocation();
  const [currentView, setCurrentView] = useState<'landing' | 'designer'>('landing'); // Add view state
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list'); // Add view mode toggle
  const [searchTerm, setSearchTerm] = useState(""); // Add search functionality

  type PipelineSortField = 'name' | 'description' | 'created';
  type PipelineSortDir = 'asc' | 'desc';
  const [pipelineSortField, setPipelineSortField] = useState<PipelineSortField>('created');
  const [pipelineSortDir, setPipelineSortDir] = useState<PipelineSortDir>('desc');

  const handlePipelineSort = (field: PipelineSortField) => {
    if (pipelineSortField === field) setPipelineSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setPipelineSortField(field); setPipelineSortDir('desc'); }
  };

  function PipelineSortHeader({ label, field }: { label: string; field: PipelineSortField }) {
    const active = pipelineSortField === field;
    return (
      <button
        onClick={() => handlePipelineSort(field)}
        className="flex items-center gap-1 group text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        {label}
        {active
          ? pipelineSortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
          : <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
        }
      </button>
    );
  }
  const [expandedVersionRows, setExpandedVersionRows] = useState<Set<string>>(new Set());
  const [templateVersions, setTemplateVersions] = useState<Record<string, TemplateVersion[]>>({});
  const [loadingVersions, setLoadingVersions] = useState<Set<string>>(new Set());
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versionsModalTemplate, setVersionsModalTemplate] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [pipelineName, setPipelineName] = useState("");
  const [pipelineNameError, setPipelineNameError] = useState("");
  const [pipelineDescription, setPipelineDescription] = useState("");
  const [selectedConnectorId, setSelectedConnectorId] = useState<string>("");
  const [selectedParserProfileId, setSelectedParserProfileId] = useState<string>("");
  const [selectedTextProcessingProfileId, setSelectedTextProcessingProfileId] = useState<string>("");
  const [selectedChunkingProfileId, setSelectedChunkingProfileId] = useState<string>("");
  const [selectedEmbeddingProfileId, setSelectedEmbeddingProfileId] = useState<string>("");
  const [selectedExportProfileId, setSelectedExportProfileId] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null); // Track which pipeline is being deleted
  const [loadedPipelineConfig, setLoadedPipelineConfig] = useState<any>(null); // Store loaded pipeline data
  const [isPipelineSaved, setIsPipelineSaved] = useState(false); // Track if pipeline is saved
  const [savedPipelineName, setSavedPipelineName] = useState<string>(""); // Store saved pipeline name
  
  // Change tracking states
  const [originalPipelineName, setOriginalPipelineName] = useState<string>(""); // Track original name for change detection
  const [originalProfileSelections, setOriginalProfileSelections] = useState<{
    connectorId: string;
    parserProfileId: string;
    textProcessingProfileId: string;
    chunkingProfileId: string;
    embeddingProfileId: string;
    exportProfileId: string;
  }>({
    connectorId: "",
    parserProfileId: "",
    textProcessingProfileId: "",
    chunkingProfileId: "",
    embeddingProfileId: "",
    exportProfileId: "",
  });
  const [isUpdating, setIsUpdating] = useState(false); // Track update operation
  const [showUnsavedChangesDialog, setShowUnsavedChangesDialog] = useState(false); // Confirmation dialog
  
  // Build Process Dialog States
  const [showBuildDialog, setShowBuildDialog] = useState(false);
  const [buildProcessName, setBuildProcessName] = useState("");
  const [buildStartDate, setBuildStartDate] = useState("");
  const [buildStartTime, setBuildStartTime] = useState("");
  const [buildStartDateTime, setBuildStartDateTime] = useState("");
  const [buildEndDate, setBuildEndDate] = useState("");
  const [buildEndTime, setBuildEndTime] = useState("");
  const [buildEndDateTime, setBuildEndDateTime] = useState("");
  const [buildSchedule, setBuildSchedule] = useState<string>("");
  const [isBuilding, setIsBuilding] = useState(false);
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [startTimeOpen, setStartTimeOpen] = useState(false);
  const [endDateOpen, setEndDateOpen] = useState(false);
  const [endTimeOpen, setEndTimeOpen] = useState(false);
  
  // Process name validation states
  const [isCheckingProcessName, setIsCheckingProcessName] = useState(false);
  const [processNameExists, setProcessNameExists] = useState<boolean | null>(null);
  const [processNameValidationMessage, setProcessNameValidationMessage] = useState("");
  const [processNameFormatError, setProcessNameFormatError] = useState("");
  
  // Layout collapse states
  const [isPipelineExpanded, setIsPipelineExpanded] = useState(true);
  const [isConfigExpanded, setIsConfigExpanded] = useState(true);
  const [isConfigVisible, setIsConfigVisible] = useState(false); // Track if config panel should be visible
  
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch saved connectors based on source type (Import profiles)
  const sourceType = selectedNode?.type === "source" ? selectedNode?.data?.sourceType : null;
  const { data: savedConnectors = [], isLoading: isLoadingConnectors } = useQuery<Connector[]>({
    queryKey: sourceType ? [`/api/connectors?type=${sourceType === 'local' ? 'file-upload' : sourceType}`] : [],
    enabled: !!sourceType,
  });

  // Fetch Import profiles for Source node
  const { data: importProfiles = [], isLoading: isLoadingImportProfiles } = useQuery<any[]>({
    queryKey: ["import-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.LIST}?type=import`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch import profiles");
      const data = await response.json();
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Fetch saved parser profiles based on parser type
  const parserType = selectedNode?.type === "parser" ? selectedNode?.data?.parserType : null;
  // Map UI parser types to API values
  const parserTypeMap: Record<string, string> = {
    'azure-ai': 'azure-ai',
    'google-ai': 'google-ai',
    'tesseract': 'tesseract',
    'unstructured': 'unstructured',
    'paddle': 'paddle'
  };
  const mappedParserType = parserType ? (parserTypeMap[parserType] || parserType) : null;
  
  const { data: savedParserProfiles = [], isLoading: isLoadingParserProfiles } = useQuery<ParserProfile[]>({
    queryKey: mappedParserType ? [`/api/parser-profiles?type=${mappedParserType}`] : [],
    enabled: !!parserType,
  });

  // Fetch Parser profiles from external API
  const { data: parserProfilesExternal = [], isLoading: isLoadingParserProfilesExternal } = useQuery<any[]>({
    queryKey: ["parser-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch parser profiles");
      const data = await response.json();
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Fetch Text Processing profiles
  const { data: textProcessingProfiles = [], isLoading: isLoadingTextProcessingProfiles } = useQuery<any[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch text processing profiles");
      const data = await response.json();
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Fetch Chunking profiles
  const { data: chunkingProfiles = [], isLoading: isLoadingChunkingProfiles } = useQuery<any[]>({
    queryKey: ["chunking-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST}?type=Chunking`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch chunking profiles");
      const data = await response.json();
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Fetch Embedding profiles
  const { data: embeddingProfiles = [], isLoading: isLoadingEmbeddingProfiles } = useQuery<any[]>({
    queryKey: ["embedding-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.LIST}?type=Embedding`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch embedding profiles");
      const data = await response.json();
      const arr = Array.isArray(data) ? data : (data.profiles || []);
      console.log("ðŸ”„ Embedding profiles loaded:", arr.map((p: any) => ({ id: p?.id, name: p?.name })).slice(0, 10));
      return arr;
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Fetch Export profiles
  const { data: exportProfiles = [], isLoading: isLoadingExportProfiles } = useQuery<any[]>({
    queryKey: ["export-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.LIST}?type=Export`);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch export profiles");
      const data = await response.json();
      const arr = Array.isArray(data) ? data : (data.profiles || []);
      console.log("ðŸ”„ Export profiles loaded:", arr.map((p: any) => ({ id: p?.id, name: p?.name })).slice(0, 10));
      return arr;
    },
    staleTime: 30000, // Cache for 30 seconds
    refetchOnWindowFocus: false,
  });

  // Load saved pipelines for the grid - following parser page pattern
  const {
    data: savedPipelines = [],
    isLoading: isLoadingSavedPipelines,
    refetch: refetchPipelines,
    error: pipelinesError,
  } = useQuery<SavedPipeline[]>({
    queryKey: ["pipeline-list"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.LIST);
        console.log('ï¿½ Pipeline Designer: Fetching pipelines from:', url);
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
        });
        
        console.log('ðŸ“Š Pipeline API Response status:', response.status, response.statusText);
        console.log('ðŸ“Š Pipeline API Response headers:', response.headers.get('content-type'));
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('âŒ Pipeline API error text:', errorText);
          throw new Error(`Failed to fetch pipelines: ${response.status} ${response.statusText}`);
        }
        
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
          const responseText = await response.text();
          console.error('âŒ Pipeline API: Expected JSON but got:', contentType, 'Response:', responseText.substring(0, 200));
          throw new Error(`Expected JSON response but got ${contentType}`);
        }
        
        const data = await response.json();
        console.log('âœ… Pipeline API Raw response:', data);
        console.log('ðŸ“‹ Pipeline API Response type:', typeof data);
        console.log('ðŸ“‹ Pipeline API Is Array?', Array.isArray(data));
        console.log('ðŸ“‹ Pipeline API Has pipelines property?', data && typeof data === 'object' && 'pipelines' in data);
        
        // Transform response to SavedPipeline format - following parser pattern  
        if (Array.isArray(data)) {
          console.log('ðŸ“¤ Pipeline API: Returning direct array, length:', data.length);
          // Map the API response to match SavedPipeline interface
          return data.map((item: any) => ({
            id: item.id,
            pipeline_name: item.pipeline_name || item.template_name || item.name,
            template_name: item.template_name,
            description: item.description,
            version: item.version,
            import_profile: item.import_profile,
            parsing_profile: item.parsing_profile,
            text_processing_profile: item.text_processing_profile,
            chunking_profile: item.chunking_profile,
            embedding_profile: item.embedding_profile,
            export_profile: item.export_profile,
            created_at: item.created_at || item.created_datetime,
            created_datetime: item.created_datetime,
            updated_at: item.updated_at,
          }));
        } else if (data && typeof data === 'object' && 'pipelines' in data && Array.isArray(data.pipelines)) {
          console.log('ðŸ“‹ Pipeline API: Extracting pipelines array, length:', data.pipelines.length);
          console.log('ðŸ“‹ Pipeline API: First pipeline:', data.pipelines[0]);
          return data.pipelines.map((item: any) => ({
            id: item.id,
            pipeline_name: item.pipeline_name || item.template_name || item.name,
            template_name: item.template_name,
            description: item.description,
            version: item.version,
            import_profile: item.import_profile,
            parsing_profile: item.parsing_profile,
            text_processing_profile: item.text_processing_profile,
            chunking_profile: item.chunking_profile,
            embedding_profile: item.embedding_profile,
            export_profile: item.export_profile,
            created_at: item.created_at || item.created_datetime,
            created_datetime: item.created_datetime,
            updated_at: item.updated_at,
          }));
        } else {
          console.warn('âš ï¸ Pipeline API: Unexpected response format, returning empty array:', data);
          return [];
        }
      } catch (error) {
        console.error('âŒ Pipeline API fetch error:', error);
        return []; // Return empty array on error like parser implementation
      }
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
    retry: false,
    enabled: true, // Enable the API call
  });

  // Filter pipelines based on search term
  const filteredPipelines = Array.isArray(savedPipelines) 
    ? savedPipelines.filter((pipeline) =>
        pipeline.pipeline_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        pipeline.import_profile?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        pipeline.parsing_profile?.toLowerCase().includes(searchTerm.toLowerCase())
      ).sort((a, b) => {
        let cmp = 0;
        if (pipelineSortField === 'name') cmp = (a.pipeline_name || '').localeCompare(b.pipeline_name || '');
        else if (pipelineSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
        else cmp = new Date(a.created_at || a.created_datetime || 0).getTime() - new Date(b.created_at || b.created_datetime || 0).getTime();
        return pipelineSortDir === 'asc' ? cmp : -cmp;
      })
    : [];

  // Initialize selections from node data when a node is selected
  useEffect(() => {
    if (selectedNode) {
      console.log("ðŸ” Node selected:", selectedNode.type, "Loaded config:", loadedPipelineConfig);
      
      // Check if we have loaded pipeline configuration to apply
      if (loadedPipelineConfig) {
        switch (selectedNode.type) {
          case "source":
            const importId = loadedPipelineConfig.import_profile_id ? loadedPipelineConfig.import_profile_id.toString() : "";
            if (importId) {
              console.log("ðŸ” Setting import profile from loaded config:", importId);
              setSelectedConnectorId(importId);
            }
            break;
          case "parser":
            const parserId = loadedPipelineConfig.parsing_profile_id ? loadedPipelineConfig.parsing_profile_id.toString() : "";
            if (parserId) {
              console.log("ðŸ” Setting parser profile from loaded config:", parserId);
              setSelectedParserProfileId(parserId);
            }
            break;
          case "textProcessing":
            const textProcessingId = loadedPipelineConfig.text_processing_profile_id ? loadedPipelineConfig.text_processing_profile_id.toString() : "";
            if (textProcessingId) {
              console.log("ðŸ” Setting text processing profile from loaded config:", textProcessingId);
              setSelectedTextProcessingProfileId(textProcessingId);
            }
            break;
          case "chunk":
            const chunkingId = loadedPipelineConfig.chunking_profile_id ? loadedPipelineConfig.chunking_profile_id.toString() : "";
            if (chunkingId) {
              console.log("ðŸ” Setting chunking profile from loaded config:", chunkingId);
              setSelectedChunkingProfileId(chunkingId);
            }
            break;
          case "embedding":
            const embeddingId = loadedPipelineConfig.embedding_profile_id ? loadedPipelineConfig.embedding_profile_id.toString() : "";
            if (embeddingId) {
              console.log("ðŸ” Setting embedding profile from loaded config:", embeddingId);
              setSelectedEmbeddingProfileId(embeddingId);
            }
            break;
          case "export":
            const exportId = loadedPipelineConfig.export_profile_id ? loadedPipelineConfig.export_profile_id.toString() : "";
            if (exportId) {
              console.log("ðŸ” Setting export profile from loaded config:", exportId);
              setSelectedExportProfileId(exportId);
            }
            break;
        }
      } else {
        // Fallback to node data if no loaded config
        switch (selectedNode.type) {
          case "source":
            setSelectedConnectorId(
              selectedNode.data.profileId?.toString?.() ||
                selectedNode.data.connectorId?.toString?.() ||
                ""
            );
            break;
          case "parser":
            setSelectedParserProfileId(selectedNode.data.parserProfileId?.toString?.() || "");
            break;
          case "textProcessing":
            setSelectedTextProcessingProfileId(selectedNode.data.textProcessingProfileId?.toString?.() || "");
            break;
          case "chunk":
            setSelectedChunkingProfileId(selectedNode.data.chunkingProfileId?.toString?.() || "");
            break;
          case "embedding":
            setSelectedEmbeddingProfileId(selectedNode.data.embeddingProfileId?.toString?.() || "");
            break;
          case "export":
            setSelectedExportProfileId(selectedNode.data.exportProfileId?.toString?.() || "");
            break;
        }
      }
    }
  }, [selectedNode?.id, loadedPipelineConfig]); // Re-run when selected node or loaded config changes

  // OLD RESET LOGIC REMOVED - Keep selections until user explicitly changes them
  // This allows the dropdown values to persist when switching between nodes

  const onNodeClick = useCallback((event: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
    setIsConfigVisible(true); // Show config panel when node is clicked
  }, []);

  const handleConfigUpdate = (nodeId: string, field: string, value: any) => {
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === nodeId) {
          const updatedNode = {
            ...node,
            data: {
              ...node.data,
              [field]: value,
              configuration: {
                ...node.data.configuration,
                [field]: value
              }
            },
          };
          // Update selectedNode if it's the same node
          if (selectedNode && selectedNode.id === nodeId) {
            setSelectedNode(updatedNode);
          }
          return updatedNode;
        }
        return node;
      })
    );
  };

  const handleSavePipeline = async () => {
    // Validation
    if (!pipelineName.trim()) {
      toast({
        title: "Process name required",
        description: "Please enter a name for your process before saving.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(pipelineName)) {
      toast({
        title: "Invalid process name",
        description: "Name can only contain letters, numbers, underscores and dashes. No spaces or special characters.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (pipelineName.length > 250) {
      toast({
        title: "Process name too long",
        description: "Name must be under 250 characters.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!pipelineDescription.trim()) {
      toast({
        title: "Description required",
        description: "Please enter a description for your process before saving.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Validate that at least one profile is selected
    const hasProfiles = [
      selectedConnectorId,
      selectedParserProfileId,
      selectedTextProcessingProfileId,
      selectedChunkingProfileId,
      selectedEmbeddingProfileId,
      selectedExportProfileId,
    ].some((v) => v && v !== "new");

    if (!hasProfiles) {
      toast({
        title: "No profiles selected",
        description: "Please select at least one profile before saving the process.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    setIsSaving(true);

    try {
      // Check if pipeline name already exists using proxy API
      const checkUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.CHECK)}?pipeline_name=${encodeURIComponent(pipelineName)}`;
      console.log("ðŸ” Checking pipeline name at URL:", checkUrl);
      
      const checkResponse = await fetch(checkUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        }
      });
      
      console.log("ðŸ“¡ Check response status:", checkResponse.status, checkResponse.statusText);
      
      if (!checkResponse.ok) {
        const errorText = await checkResponse.text();
        console.error("âŒ Check error response:", errorText);
        toast({
          title: "Failed to check process name",
          description: `Error: ${checkResponse.status} ${checkResponse.statusText}`,
          variant: "destructive",
          duration: 3000,
        });
        setIsSaving(false);
        return;
      }
      
      const checkData = await checkResponse.json();
      console.log("âœ… Check response:", checkData);
      
      // Handle backend response format: {exists: "yes"/"no"}
      const pipelineExists = checkData.exists === "yes" || checkData.exists === true;
      
      if (pipelineExists) {
        toast({
          title: "Process name already exists",
          description: "This process name is already exists. Please choose a different name.",
          variant: "destructive",
          duration: 3000,
        });
        setIsSaving(false);
        return;
      }

      console.log("ðŸ”Ž Selected values before save:", {
        import_selected: selectedConnectorId,
        parser_selected: selectedParserProfileId,
        textproc_selected: selectedTextProcessingProfileId,
        chunk_selected: selectedChunkingProfileId,
        embedding_selected: selectedEmbeddingProfileId,
        export_selected: selectedExportProfileId,
      });

      // Prepare pipeline data - backend expects *_profile_id fields with numeric IDs
      // UI stores selected values as stringified IDs for Select components; older state may
      // keep names. Normalize: if name provided, try to find matching profile.id; guard NaN.
      const toId = (v: string | null | undefined, list: any[]) => {
        if (!v || v === "new") return null;
        // If already numeric string
        if (/^\d+$/.test(v)) return Number(v);
        // Try mapping from name -> id
        const found = Array.isArray(list)
          ? list.find((p: any) => p?.name === v || p?.id?.toString?.() === v)
          : undefined;
        const n = Number(found?.id);
        return Number.isFinite(n) ? n : null;
      };

      const pipelineData = {
        pipeline_name: pipelineName,
        import_profile_id: toId(selectedConnectorId, importProfiles),
        parsing_profile_id: toId(selectedParserProfileId, parserProfilesExternal),
        text_processing_profile_id: toId(selectedTextProcessingProfileId, textProcessingProfiles),
        chunking_profile_id: toId(selectedChunkingProfileId, chunkingProfiles),
        embedding_profile_id: toId(selectedEmbeddingProfileId, embeddingProfiles),
        export_profile_id: toId(selectedExportProfileId, exportProfiles),
        description: pipelineDescription || null,
      } as const;

      // Save pipeline using proxy API
      const saveUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.SAVE);
      console.log("ðŸŒ Using proxy API URL:", saveUrl);
  console.log("ðŸ§© Saving pipeline with data:", pipelineData);
      
      const saveResponse = await fetch(saveUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(pipelineData),
      });
      
      console.log("ðŸ“¡ Response status:", saveResponse.status, saveResponse.statusText);
      
      if (!saveResponse.ok) {
        const errorText = await saveResponse.text();
        console.error("âŒ Error response:", errorText);
        toast({
          title: "Failed to save process",
          description: `Error: ${saveResponse.status} ${saveResponse.statusText}`,
          variant: "destructive",
          duration: 3000,
        });
        setIsSaving(false);
        return;
      }
      
  const savedData = await saveResponse.json();
      console.log("âœ… Successfully saved pipeline:", savedData);

      // Set pipeline as saved - keep form state so user can immediately click Build Process
      setIsPipelineSaved(true);
      setSavedPipelineName(pipelineName);

      toast({
        title: "Process saved successfully",
        description: `Process "${pipelineName}" has been saved. You can now click Build Process.`,
        duration: 3000,
      });

  // Refresh grid
  try { await refetchPipelines(); } catch {}

    } catch (error) {
      console.error("Error saving pipeline:", error);
      toast({
        title: "Error saving process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Function to detect if there are unsaved changes
  const hasUnsavedChanges = () => {
    const nameChanged = pipelineName !== originalPipelineName;
    const profilesChanged = (
      selectedConnectorId !== originalProfileSelections.connectorId ||
      selectedParserProfileId !== originalProfileSelections.parserProfileId ||
      selectedTextProcessingProfileId !== originalProfileSelections.textProcessingProfileId ||
      selectedChunkingProfileId !== originalProfileSelections.chunkingProfileId ||
      selectedEmbeddingProfileId !== originalProfileSelections.embeddingProfileId ||
      selectedExportProfileId !== originalProfileSelections.exportProfileId
    );
    return nameChanged || profilesChanged;
  };

  // Function to handle pipeline updates
  const handleUpdatePipeline = async () => {
    // Validation
    if (!pipelineName.trim()) {
      toast({
        title: "Process name required",
        description: "Please enter a name for your process before updating.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!pipelineDescription.trim()) {
      toast({
        title: "Description required",
        description: "Please enter a description for your process before updating.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Validate that at least one profile is selected
    const hasProfiles = [
      selectedConnectorId,
      selectedParserProfileId,
      selectedTextProcessingProfileId,
      selectedChunkingProfileId,
      selectedEmbeddingProfileId,
      selectedExportProfileId,
    ].some((v) => v && v !== "new");

    if (!hasProfiles) {
      toast({
        title: "No profiles selected",
        description: "Please select at least one profile before updating the process.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    setIsUpdating(true);

    try {
      // Prepare pipeline data for update - same format as save but using original pipeline name
      const toId = (v: string | null | undefined, list: any[]) => {
        if (!v || v === "new") return null;
        // If already numeric string
        if (/^\d+$/.test(v)) return Number(v);
        // Try mapping from name -> id
        const found = Array.isArray(list)
          ? list.find((p: any) => p?.name === v || p?.id?.toString?.() === v)
          : undefined;
        const n = Number(found?.id);
        return Number.isFinite(n) ? n : null;
      };

      const pipelineData = {
        pipeline_name: pipelineName,
        import_profile_id: toId(selectedConnectorId, importProfiles),
        parsing_profile_id: toId(selectedParserProfileId, parserProfilesExternal),
        text_processing_profile_id: toId(selectedTextProcessingProfileId, textProcessingProfiles),
        chunking_profile_id: toId(selectedChunkingProfileId, chunkingProfiles),
        embedding_profile_id: toId(selectedEmbeddingProfileId, embeddingProfiles),
        export_profile_id: toId(selectedExportProfileId, exportProfiles),
        description: pipelineDescription || null,
      } as const;

      console.log("ðŸ§© Updating pipeline with data:", pipelineData);

      // Update pipeline using proxy API
      const updateUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.UPDATE);
      console.log("ðŸŒ Using update API URL:", updateUrl);
      
      const updateResponse = await fetch(updateUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(pipelineData),
      });
      
      console.log("ðŸ“¡ Update response status:", updateResponse.status, updateResponse.statusText);
      
      if (!updateResponse.ok) {
        const errorText = await updateResponse.text();
        console.error("âŒ Update error response:", errorText);
        toast({
          title: "Failed to update process",
          description: `Error: ${updateResponse.status} ${updateResponse.statusText}`,
          variant: "destructive",
          duration: 3000,
        });
        setIsUpdating(false);
        return;
      }
      
      const updatedData = await updateResponse.json();
      console.log("âœ… Successfully updated pipeline:", updatedData);

      // Update the original values to reflect current state
      setOriginalPipelineName(pipelineName);
      setOriginalProfileSelections({
        connectorId: selectedConnectorId,
        parserProfileId: selectedParserProfileId,
        textProcessingProfileId: selectedTextProcessingProfileId,
        chunkingProfileId: selectedChunkingProfileId,
        embeddingProfileId: selectedEmbeddingProfileId,
        exportProfileId: selectedExportProfileId,
      });
      
      // Update saved pipeline name if it changed
      setSavedPipelineName(pipelineName);

      toast({
        title: "Process updated successfully",
        description: `Process "${pipelineName}" has been updated with all selected profiles.`,
        duration: 3000,
      });

      // Refresh grid
      try { await refetchPipelines(); } catch {}

    } catch (error) {
      console.error("Error updating pipeline:", error);
      toast({
        title: "Error updating process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsUpdating(false);
    }
  };

  // Function to handle unsaved changes confirmation
  const handleCloseWithUnsavedChanges = () => {
    if (hasUnsavedChanges()) {
      setShowUnsavedChangesDialog(true);
    } else {
      setCurrentView('landing');
    }
  };

  // Function to discard changes and go back
  const handleDiscardChanges = () => {
    setShowUnsavedChangesDialog(false);
    setCurrentView('landing');
  };

  // Placeholders for future grid actions (list wiring pending)
  const handleDeletePipeline = async (pipelineName: string) => {
    setIsDeleting(pipelineName);
    try {
      const res = await fetch(`${buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.DELETE)}/${encodeURIComponent(pipelineName)}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`${res.status} ${res.statusText}: ${errorText}`);
      }
      
      const data = await res.json();
      console.log("âœ… Pipeline deleted:", data);
      
      toast({ 
        title: "Process deleted successfully", 
        description: `Process "${pipelineName}" has been deleted.`,
        duration: 3000,
      });
      
      // Refresh the pipeline list
      try { 
        await refetchPipelines(); 
      } catch (refreshError) {
        console.warn("Failed to refresh pipeline list:", refreshError);
      }
    } catch (err) {
      console.error("âŒ Pipeline delete error:", err);
      toast({ 
        variant: "destructive", 
        title: "Delete failed", 
        description: err instanceof Error ? err.message : String(err),
        duration: 3000,
      });
    } finally {
      setIsDeleting(null);
    }
  };

  const fetchTemplateVersions = async (templateName: string) => {
    // Clear stale data and mark as loading
    setTemplateVersions(prev => {
      const next = { ...prev };
      delete next[templateName];
      return next;
    });
    setLoadingVersions(prev => new Set(prev).add(templateName));
    try {
      const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.VERSIONS)}?template_name=${encodeURIComponent(templateName)}`;
      const res = await fetch(url, { headers: { "Content-Type": "application/json" } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = await res.json();
      // Backend returns { status, template_name, versions: [...] }
      const versions: TemplateVersion[] = Array.isArray(data) ? data : (data.versions ?? data.data ?? []);
      setTemplateVersions(prev => ({ ...prev, [templateName]: versions }));
    } catch (err) {
      console.error("âŒ Failed to load versions for", templateName, err);
      setTemplateVersions(prev => ({ ...prev, [templateName]: [] }));
    } finally {
      setLoadingVersions(prev => { const s = new Set(prev); s.delete(templateName); return s; });
    }
  };

  const toggleVersionRow = (templateName: string) => {
    setExpandedVersionRows(prev => {
      const next = new Set(prev);
      if (next.has(templateName)) {
        next.delete(templateName);
      } else {
        next.add(templateName);
        if (!templateVersions[templateName]) {
          fetchTemplateVersions(templateName);
        }
      }
      return next;
    });
  };

  const handleRunPipeline = async () => {
    // Set default start date and time to current
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    const localTime = now.toTimeString().slice(0, 5);
    setBuildStartDate(localDate);
    setBuildStartTime(localTime);
    
    // Combine for datetime field
    const localDateTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setBuildStartDateTime(localDateTime);
    
    // Fetch suggested pipeline name from the backend (template/fetch-name)
    const templateName = pipelineName || savedPipelineName;
    let processNameToUse = templateName;
    if (templateName) {
      try {
        const fetchNameUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEMPLATE.FETCH_NAME}?template_name=${encodeURIComponent(templateName)}`);
        const fetchNameRes = await fetch(fetchNameUrl, { headers: { "Content-Type": "application/json" } });
        if (fetchNameRes.ok) {
          const fetchNameData = await fetchNameRes.json();
          if (fetchNameData.pipeline_name) {
            // Replace any non-alphanumeric/underscore chars (dag_id safe)
            processNameToUse = String(fetchNameData.pipeline_name).replace(/[^a-zA-Z0-9_]/g, '_');
          }
        }
      } catch (err) {
        console.warn("âš ï¸ Could not fetch pipeline name from API, using template name", err);
      }
    }
    setBuildProcessName(processNameToUse);
    // Reset validation state for fresh dialog
    setProcessNameValidationMessage("");
    setProcessNameExists(null);
    setProcessNameFormatError("");
    // Open the Build Process dialog
    setShowBuildDialog(true);
  };

  // Function to check if process name exists (disabled - no Airflow check needed)
  const checkProcessNameExists = async (processName: string): Promise<boolean> => {
    return false;
  };

  // Function to validate process name format (alphanumeric and underscores only)
  const validateProcessNameFormat = (processName: string) => {
    // Allow alphanumeric characters and underscores only
    const validFormatRegex = /^[a-zA-Z0-9_]+$/;
    
    if (!processName.trim()) {
      setProcessNameFormatError("");
      return true;
    }

    if (!validFormatRegex.test(processName)) {
      setProcessNameFormatError("âš ï¸ Only alphanumeric characters and underscores are allowed");
      return false;
    }

    setProcessNameFormatError("");
    return true;
  };

  // Process name validation function (only called on blur)
  const validateProcessName = useCallback(
    async (processName: string) => {
      if (!processName.trim()) {
        setProcessNameExists(null);
        setProcessNameValidationMessage("");
        return;
      }

      // First check format validation
      if (!validateProcessNameFormat(processName)) {
        return;
      }

      setIsCheckingProcessName(true);
      setProcessNameValidationMessage("Checking availability...");

      try {
        const exists = await checkProcessNameExists(processName);
        setProcessNameExists(exists);
        
        if (exists) {
          setProcessNameValidationMessage("âŒ Process name already exists");
        } else {
          // Don't show success message, just clear the error
          setProcessNameValidationMessage("");
        }
      } catch (error) {
        setProcessNameExists(null);
        setProcessNameValidationMessage("âš ï¸ Unable to check process name");
      } finally {
        setIsCheckingProcessName(false);
      }
    },
    []
  );

  // Function to handle dialog close and reset validation state
  const handleBuildDialogClose = (open: boolean) => {
    setShowBuildDialog(open);
    if (!open) {
      // Reset validation state when closing
      setProcessNameExists(null);
      setProcessNameValidationMessage("");
      setProcessNameFormatError("");
      setIsCheckingProcessName(false);
    }
  };

  const handleBuildProcess = async () => {
    // Validation
    if (!buildProcessName.trim()) {
      toast({
        title: "Process name required",
        description: "Please enter a process name for the build process.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Check for format validation errors
    if (processNameFormatError) {
      toast({
        title: "Invalid process name format",
        description: "Process name can only contain alphanumeric characters and underscores.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!buildStartDate || !buildStartTime) {
      toast({
        title: "Start date and time required",
        description: "Please select a start date and time for the build process.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!buildSchedule) {
      toast({
        title: "Schedule required",
        description: "Please select a schedule for the build process.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    setIsBuilding(true);

    try {
      // Prepare the request body according to the Swagger API specification
      const requestBody = {
        process_name: buildProcessName.trim(), // Use the user-provided process name
        pipeline_name: savedPipelineName || pipelineName || "", // Include the saved pipeline name
        start_date_time: `${buildStartDate}T${buildStartTime}`,
        schedule: parseInt(buildSchedule), // Convert to integer as shown in Swagger
        ...(buildEndDate && buildEndTime && { end_date_time: `${buildEndDate}T${buildEndTime}` }) // Only include if provided
      };

      console.log("ðŸš€ Building process with data:", requestBody);

      const buildUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.BUILD_PIPELINE);
      console.log("ðŸŒ Using build process URL:", buildUrl);

      const response = await fetch(buildUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("âŒ Build process error:", errorText);
        
        let errorMessage = `Error: ${response.status} ${response.statusText}`;
        
        // Try to parse error details for better user experience
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.detail) {
            if (errorData.detail.includes("profile_configs")) {
              errorMessage = "Backend database configuration issue. Please contact system administrator.";
            } else {
              errorMessage = errorData.detail;
            }
          }
        } catch (e) {
          // Use default error message if JSON parsing fails
        }
        
        toast({
          title: "Build process failed",
          description: errorMessage,
          variant: "destructive",
          duration: 3000,
        });
        setIsBuilding(false);
        return;
      }

      const result = await response.json();
      console.log("âœ… Build process result:", result);

      toast({
        title: "Build process started successfully",
        description: `Process "${buildProcessName}" has been scheduled successfully. Please check the Process/Jobs page for more details after 5 minutes.`,
        duration: 3000,
      });

      // Close dialog and reset form
      setShowBuildDialog(false);
      setBuildProcessName("");
      setBuildStartDate("");
      setBuildStartTime("");
      setBuildEndDate("");
      setBuildEndTime("");
      
      // Reset validation state
      setProcessNameExists(null);
      setProcessNameValidationMessage("");
      setProcessNameFormatError("");
      setIsCheckingProcessName(false);
    } catch (error) {
      console.error("Error building process:", error);
      toast({
        title: "Error building process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsBuilding(false);
    }
  };

  // Function to reset all pipeline state to create a new session
  const createNewPipelineSession = () => {
    console.log("ðŸ”„ Creating new pipeline session - resetting all state");
    
    // Reset all profile selections to default empty values
    setSelectedConnectorId("");
    setSelectedParserProfileId("");
    setSelectedTextProcessingProfileId("");
    setSelectedChunkingProfileId("");
    setSelectedEmbeddingProfileId("");
    setSelectedExportProfileId("");
    
    // Reset pipeline metadata
    setPipelineName("");
    setLoadedPipelineConfig(null);
    setIsPipelineSaved(false);
    setSavedPipelineName("");
    
    // Reset change tracking
    setOriginalPipelineName("");
    setOriginalProfileSelections({
      connectorId: "",
      parserProfileId: "",
      textProcessingProfileId: "",
      chunkingProfileId: "",
      embeddingProfileId: "",
      exportProfileId: "",
    });
    
    // Reset selected node
    setSelectedNode(null);
    
    // Reset build dialog states
    setShowBuildDialog(false);
    setBuildStartDate("");
    setBuildStartTime("");
    setBuildEndDate("");
    setBuildEndTime("");
    setIsBuilding(false);
    
    // Reset nodes to initial state with empty configurations
    setNodes(initialNodes.map(node => ({
      ...node,
      data: {
        ...node.data,
        configuration: {},
        profileId: undefined,
        connectorName: undefined,
        parserProfileName: undefined,
        // Reset any other dynamic data properties
        sourceType: node.id === "source" ? node.data.sourceType : undefined,
        embeddingModel: undefined,
        destination: undefined,
        chunkSize: undefined,
      }
    })));
    
    // Switch to designer view
    setCurrentView('designer');
    
    console.log("âœ… New pipeline session created - all state reset to defaults");
    
    toast({
      title: "New Process Session",
      description: "Started fresh process designer with default settings",
      duration: 3000,
    });
  };

  // Function to load saved pipeline configuration
  const handleLoadPipeline = async (pipelineName: string, initialDescription?: string) => {
    try {
      console.log("ðŸ”„ Loading pipeline configuration for:", pipelineName);
      
      // Wait for profile data to be loaded before proceeding
      const maxWaitTime = 5000; // 5 seconds max wait
      const checkInterval = 100; // Check every 100ms
      let waitTime = 0;
      
      while (waitTime < maxWaitTime) {
        const allProfilesLoaded = 
          !isLoadingImportProfiles && 
          !isLoadingParserProfilesExternal && 
          !isLoadingTextProcessingProfiles && 
          !isLoadingChunkingProfiles && 
          !isLoadingEmbeddingProfiles && 
          !isLoadingExportProfiles;
          
        if (allProfilesLoaded) {
          console.log("âœ… All profile data is loaded, proceeding with pipeline load");
          break;
        }
        
        console.log("â³ Waiting for profile data to load...", {
          importLoading: isLoadingImportProfiles,
          parserLoading: isLoadingParserProfilesExternal,
          textProcessingLoading: isLoadingTextProcessingProfiles,
          chunkingLoading: isLoadingChunkingProfiles,
          embeddingLoading: isLoadingEmbeddingProfiles,
          exportLoading: isLoadingExportProfiles
        });
        
        await new Promise(resolve => setTimeout(resolve, checkInterval));
        waitTime += checkInterval;
      }
      
      console.log("ðŸ” Final profile data check:", {
        importProfiles: importProfiles.length,
        parserProfiles: parserProfilesExternal.length,
        textProcessingProfiles: textProcessingProfiles.length,
        chunkingProfiles: chunkingProfiles.length,
        embeddingProfiles: embeddingProfiles.length,
        exportProfiles: exportProfiles.length
      });
      
      const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.GET_CONFIG)}?pipeline_name=${encodeURIComponent(pipelineName)}`;
      console.log("ðŸŒ Fetching pipeline config from:", url);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        }
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error("âŒ Failed to load pipeline config:", errorText);
        toast({
          title: "Failed to load pipeline",
          description: `Error: ${response.status} ${response.statusText}`,
          variant: "destructive",
          duration: 3000,
        });
        return;
      }
      
      const data = await response.json();
      console.log("âœ… Pipeline configuration loaded:", data);
      
      // Extract pipeline object from response (backend returns { status, pipeline: {...} })
      const pipelineConfig = data.pipeline || data;
      
      // Store the pipeline configuration for later use when nodes are clicked
      setLoadedPipelineConfig(pipelineConfig);
      
      // Set pipeline name and description
      setPipelineName(pipelineConfig.pipeline_name || pipelineName);
      // Use description from getconfig response; fall back to the description already
      // known from the list (passed as initialDescription) if the config API omits it.
      setPipelineDescription(pipelineConfig.description || initialDescription || "");
      
      console.log("ðŸ” Stored pipeline configuration:", {
        import_profile_id: pipelineConfig.import_profile_id,
        parsing_profile_id: pipelineConfig.parsing_profile_id,
        text_processing_profile_id: pipelineConfig.text_processing_profile_id,
        chunking_profile_id: pipelineConfig.chunking_profile_id,
        embedding_profile_id: pipelineConfig.embedding_profile_id,
        export_profile_id: pipelineConfig.export_profile_id
      });
      
      // Set dropdown selections based on loaded profile IDs
      // This ensures dropdowns show the correct saved profile when user clicks on a node
      if (pipelineConfig.import_profile_id) {
        setSelectedConnectorId(pipelineConfig.import_profile_id.toString());
      }
      if (pipelineConfig.parsing_profile_id) {
        setSelectedParserProfileId(pipelineConfig.parsing_profile_id.toString());
      }
      if (pipelineConfig.text_processing_profile_id) {
        setSelectedTextProcessingProfileId(pipelineConfig.text_processing_profile_id.toString());
      }
      if (pipelineConfig.chunking_profile_id) {
        setSelectedChunkingProfileId(pipelineConfig.chunking_profile_id.toString());
      }
      if (pipelineConfig.embedding_profile_id) {
        setSelectedEmbeddingProfileId(pipelineConfig.embedding_profile_id.toString());
      }
      if (pipelineConfig.export_profile_id) {
        setSelectedExportProfileId(pipelineConfig.export_profile_id.toString());
      }
      
      // Fetch and populate each profile's detailed configuration
      // This ensures each node loads with the saved profile's actual config values
      await populateNodesWithProfileConfigs(pipelineConfig);
      
      // Set pipeline as saved (since it was loaded from existing pipeline)
      setIsPipelineSaved(true);
      setSavedPipelineName(pipelineConfig.pipeline_name || pipelineName);
      
      // Store original values for change detection
      setOriginalPipelineName(pipelineConfig.pipeline_name || pipelineName);
      setOriginalProfileSelections({
        connectorId: pipelineConfig.import_profile_id ? pipelineConfig.import_profile_id.toString() : "",
        parserProfileId: pipelineConfig.parsing_profile_id ? pipelineConfig.parsing_profile_id.toString() : "",
        textProcessingProfileId: pipelineConfig.text_processing_profile_id ? pipelineConfig.text_processing_profile_id.toString() : "",
        chunkingProfileId: pipelineConfig.chunking_profile_id ? pipelineConfig.chunking_profile_id.toString() : "",
        embeddingProfileId: pipelineConfig.embedding_profile_id ? pipelineConfig.embedding_profile_id.toString() : "",
        exportProfileId: pipelineConfig.export_profile_id ? pipelineConfig.export_profile_id.toString() : "",
      });
      
      // Switch to designer view
      setCurrentView('designer');
      
      // Hide configuration panel when opening a saved process
      setIsConfigVisible(false);
      setSelectedNode(null);
      
      toast({
        title: "Process loaded successfully",
        description: `Process "${pipelineName}" configuration has been loaded with all profile details.`,
        duration: 3000,
      });
      
    } catch (error) {
      console.error("âŒ Error loading pipeline:", error);
      toast({
        title: "Error loading process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  // Helper function to fetch profile configs and populate nodes
  const populateNodesWithProfileConfigs = async (pipelineConfig: any) => {
    try {
      console.log("ðŸ”„ Fetching detailed configs for all profiles...");
      
      // Fetch import profile config if exists
      if (pipelineConfig.import_profile_id) {
        const importProfile = importProfiles.find(p => p && p.id == pipelineConfig.import_profile_id);
        if (importProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.GET_CONFIG}?name=${encodeURIComponent(importProfile.name)}&type=import`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Import profile config loaded:", configData);
              // Update source node with config
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "source") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        profileId: importProfile.id,
                        connectorName: importProfile.name,
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load import profile config:", err);
          }
        }
      }

      // Fetch parser profile config if exists
      if (pipelineConfig.parsing_profile_id) {
        const parserProfile = parserProfilesExternal.find(p => p && p.id == pipelineConfig.parsing_profile_id);
        if (parserProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.GET_CONFIG}?name=${encodeURIComponent(parserProfile.name)}&type=parser`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Parser profile config loaded:", configData);
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "parser") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        parserProfileId: parserProfile.id,
                        parserProfileName: parserProfile.name,
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load parser profile config:", err);
          }
        }
      }

      // Fetch text processing profile config if exists
      if (pipelineConfig.text_processing_profile_id) {
        const textProcessingProfile = textProcessingProfiles.find(p => p && p.id == pipelineConfig.text_processing_profile_id);
        if (textProcessingProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(textProcessingProfile.name)}&type=Textprocessing`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Text processing profile config loaded:", configData);
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "textProcessing") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        textProcessingProfileId: textProcessingProfile.id,
                        profileName: textProcessingProfile.name,
                        processingType: configData.config?.processingType || textProcessingProfile.name,
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load text processing profile config:", err);
          }
        }
      }

      // Fetch chunking profile config if exists
      if (pipelineConfig.chunking_profile_id) {
        const chunkingProfile = chunkingProfiles.find(p => p && p.id == pipelineConfig.chunking_profile_id);
        if (chunkingProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(chunkingProfile.name)}&type=Chunking`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Chunking profile config loaded:", configData);
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "chunk") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        chunkingProfileId: chunkingProfile.id,
                        profileName: chunkingProfile.name,
                        chunkSize: configData.config?.chunkSize || configData.config?.chunk_size || '1000',
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load chunking profile config:", err);
          }
        }
      }

      // Fetch embedding profile config if exists
      if (pipelineConfig.embedding_profile_id) {
        const embeddingProfile = embeddingProfiles.find(p => p && p.id == pipelineConfig.embedding_profile_id);
        if (embeddingProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(embeddingProfile.name)}&type=Embedding`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Embedding profile config loaded:", configData);
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "embedding") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        embeddingProfileId: embeddingProfile.id,
                        profileName: embeddingProfile.name,
                        embeddingModel: configData.config?.embeddingmodel || configData.config?.embedding_model || embeddingProfile.name,
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load embedding profile config:", err);
          }
        }
      }

      // Fetch export profile config if exists
      if (pipelineConfig.export_profile_id) {
        const exportProfile = exportProfiles.find(p => p && p.id == pipelineConfig.export_profile_id);
        if (exportProfile?.name) {
          try {
            const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.GET_CONFIG}?name=${encodeURIComponent(exportProfile.name)}&type=Export`);
            const configResponse = await fetch(configUrl);
            if (configResponse.ok) {
              const configData = await configResponse.json();
              console.log("âœ… Export profile config loaded:", configData);
              setNodes((nds) =>
                nds.map((node) => {
                  if (node.id === "export") {
                    return {
                      ...node,
                      data: {
                        ...node.data,
                        configuration: configData.config || {},
                        exportProfileId: exportProfile.id,
                        profileName: exportProfile.name,
                        destination: configData.config?.vectordb || configData.config?.destination || exportProfile.name,
                      },
                    };
                  }
                  return node;
                })
              );
            }
          } catch (err) {
            console.warn("âš ï¸ Failed to load export profile config:", err);
          }
        }
      }

      console.log("âœ… All profile configs populated successfully");
    } catch (error) {
      console.error("âŒ Error populating profile configs:", error);
      // Don't throw - allow pipeline to load even if some configs fail
    }
  };

  // Configuration panels for each node type
  const renderConfigPanel = () => {
    if (!selectedNode) {
      return (
        <div className="text-center text-muted-foreground py-8">
          <Settings className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>Select a node to configure its properties</p>
        </div>
      );
    }

    switch (selectedNode.type) {
      case "source":
        const selectedImportProfile = importProfiles.find(p => p && p.id != null && p.id.toString() === selectedConnectorId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-import-profile" className="block mb-2">Use Saved Import Profile</Label>
              <Select 
                key={`import-select-${selectedConnectorId}`}
                value={selectedConnectorId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ Import select changed:", { value });
                  if (value === "new") {
                    // Navigate to Import Connectors page to create new profile
                    setLocation("/import-connectors");
                  } else {
                    setSelectedConnectorId(value);
                    const profile = importProfiles.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ Import selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                profileId: profile.id,
                                connectorName: profile.name,
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Import profile loaded",
                        description: `Using saved import profile: ${profile.name}`,
                        duration: 3000,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-import-profile" data-testid="select-saved-import-profile" className="w-full">
                  <SelectValue placeholder={isLoadingImportProfiles ? "Loading..." : "Select an import profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {importProfiles.length > 0 && <Separator className="my-1" />}
                  {/* Show profile names, but the select value carries the numeric id as string */}
                  {importProfiles.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedConnectorId && selectedConnectorId !== "new" && selectedImportProfile && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Import Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedImportProfile.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedImportProfile.status || 'Active'}</span></div>
                    <div>Type: <span className="font-medium">{selectedImportProfile.type || 'Import'}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      case "parser":
        const selectedParserProfileExternal = parserProfilesExternal.find(p => p && p.id != null && p.id.toString() === selectedParserProfileId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-parser-profile-external" className="block mb-2">Use Saved Parser Profile</Label>
              <Select 
                key={`parser-select-${selectedParserProfileId}`}
                value={selectedParserProfileId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ Parser select changed:", { value });
                  if (value === "new") {
                    // Navigate to Parsers page to create new profile
                    setLocation("/parsers");
                  } else {
                    setSelectedParserProfileId(value);
                    const profile = parserProfilesExternal.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ Parser selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                parserProfileId: profile.id,
                                parserProfileName: profile.name,
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Parser profile loaded",
                        description: `Using saved parser profile: ${profile.name}`,
                        duration: 3000,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-parser-profile-external" data-testid="select-saved-parser-profile-external" className="w-full">
                  <SelectValue placeholder={isLoadingParserProfilesExternal ? "Loading..." : "Select a parser profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {parserProfilesExternal.length > 0 && <Separator className="my-1" />}
                  {parserProfilesExternal.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedParserProfileId && selectedParserProfileId !== "new" && selectedParserProfileExternal && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Parser Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedParserProfileExternal.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedParserProfileExternal.status}</span></div>
                    <div>Type: <span className="font-medium">{selectedParserProfileExternal.type}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      case "textProcessing":
        const selectedTextProcessingProfile = textProcessingProfiles.find(p => p && p.id != null && p.id.toString() === selectedTextProcessingProfileId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-textprocessing-profile" className="block mb-2">Use Saved Text Processing Profile</Label>
              <Select 
                key={`textprocessing-select-${selectedTextProcessingProfileId}`}
                value={selectedTextProcessingProfileId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ TextProcessing select changed:", { value });
                  if (value === "new") {
                    // Navigate to Text Processing page to create new profile
                    setLocation("/textprocessing");
                  } else {
                    setSelectedTextProcessingProfileId(value);
                    const profile = textProcessingProfiles.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ TextProcessing selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                textProcessingProfileId: profile.id,
                                profileName: profile.name,
                                processingType: profile.config?.processingType || profile.name,
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Text processing profile loaded",
                        description: `Using saved profile: ${profile.name}`,
                        duration: 3000,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-textprocessing-profile" data-testid="select-saved-textprocessing-profile" className="w-full">
                  <SelectValue placeholder={isLoadingTextProcessingProfiles ? "Loading..." : "Select a text processing profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {textProcessingProfiles.length > 0 && <Separator className="my-1" />}
                  {textProcessingProfiles.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedTextProcessingProfileId && selectedTextProcessingProfileId !== "new" && selectedTextProcessingProfile && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedTextProcessingProfile.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedTextProcessingProfile.status}</span></div>
                    <div>Type: <span className="font-medium">{selectedTextProcessingProfile.type}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      case "chunk":
        const selectedChunkingProfile = chunkingProfiles.find(p => p && p.id != null && p.id.toString() === selectedChunkingProfileId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-chunking-profile" className="block mb-2">Use Saved Chunking Profile</Label>
              <Select 
                key={`chunking-select-${selectedChunkingProfileId}`}
                value={selectedChunkingProfileId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ Chunking select changed:", { value });
                  if (value === "new") {
                    // Navigate to Chunking page to create new profile
                    setLocation("/chunking");
                  } else {
                    setSelectedChunkingProfileId(value);
                    const profile = chunkingProfiles.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ Chunking selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                chunkingProfileId: profile.id,
                                profileName: profile.name,
                                chunkSize: profile.config?.chunkSize || profile.config?.chunk_size || '1000',
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Chunking profile loaded",
                        description: `Using saved profile: ${profile.name}`,
                        duration: 3000,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-chunking-profile" data-testid="select-saved-chunking-profile" className="w-full">
                  <SelectValue placeholder={isLoadingChunkingProfiles ? "Loading..." : "Select a chunking profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {chunkingProfiles.length > 0 && <Separator className="my-1" />}
                  {chunkingProfiles.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedChunkingProfileId && selectedChunkingProfileId !== "new" && selectedChunkingProfile && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedChunkingProfile.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedChunkingProfile.status}</span></div>
                    <div>Type: <span className="font-medium">{selectedChunkingProfile.type}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      case "embedding":
        const selectedEmbeddingProfile = embeddingProfiles.find(p => p && p.id != null && p.id.toString() === selectedEmbeddingProfileId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-embedding-profile" className="block mb-2">Use Saved Embedding Profile</Label>
              <Select 
                key={`embedding-select-${selectedEmbeddingProfileId}`}
                value={selectedEmbeddingProfileId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ Embedding select changed:", { value });
                  if (value === "new") {
                    // Navigate to Embedding page to create new profile
                    setLocation("/embedding");
                  } else {
                    setSelectedEmbeddingProfileId(value);
                    const profile = embeddingProfiles.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ Embedding selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                embeddingProfileId: profile.id,
                                profileName: profile.name,
                                embeddingModel: profile.config?.embeddingmodel || profile.config?.embedding_model || profile.name,
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Embedding profile loaded",
                        description: `Using saved profile: ${profile.name}`,
                        duration: 3000,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-embedding-profile" data-testid="select-saved-embedding-profile" className="w-full">
                  <SelectValue placeholder={isLoadingEmbeddingProfiles ? "Loading..." : "Select an embedding profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {embeddingProfiles.length > 0 && <Separator className="my-1" />}
                  {embeddingProfiles.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedEmbeddingProfileId && selectedEmbeddingProfileId !== "new" && selectedEmbeddingProfile && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedEmbeddingProfile.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedEmbeddingProfile.status}</span></div>
                    <div>Type: <span className="font-medium">{selectedEmbeddingProfile.type}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      case "export":
        const selectedExportProfile = exportProfiles.find(p => p && p.id != null && p.id.toString() === selectedExportProfileId);
        
        return (
          <div className="space-y-4 w-full">
            <div className="w-full">
              <Label htmlFor="saved-export-profile" className="block mb-2">Use Saved Export Profile</Label>
              <Select 
                key={`export-select-${selectedExportProfileId}`}
                value={selectedExportProfileId}
                onValueChange={(value) => {
                  console.log("ðŸŸ¡ Export select changed:", { value });
                  if (value === "new") {
                    // Navigate to Export page to create new profile
                    setLocation("/export");
                  } else {
                    setSelectedExportProfileId(value);
                    const profile = exportProfiles.find(p => p && p.id != null && p.id.toString() === value);
                    console.log("ðŸŸ¢ Export selected profile:", profile);
                    if (profile) {
                      setNodes((nds) =>
                        nds.map((node) => {
                          if (node.id === selectedNode.id) {
                            return {
                              ...node,
                              data: {
                                ...node.data,
                                configuration: profile.config || {},
                                exportProfileId: profile.id,
                                profileName: profile.name,
                                destination: profile.config?.vectordb || profile.config?.destination || profile.name,
                              },
                            };
                          }
                          return node;
                        })
                      );
                      toast({
                        title: "Export profile loaded",
                        description: `Using saved profile: ${profile.name}`,
                      });
                    }
                  }
                }}
              >
                <SelectTrigger id="saved-export-profile" data-testid="select-saved-export-profile" className="w-full">
                  <SelectValue placeholder={isLoadingExportProfiles ? "Loading..." : "Select an export profile"} />
                </SelectTrigger>
                <SelectContent 
                  position="popper" 
                  side="bottom" 
                  align="end"
                  sideOffset={5}
                  alignOffset={-10}
                  avoidCollisions={true}
                  className="z-[9999] min-w-[250px] max-w-[400px]"
                >
                  <SelectItem value="new">Configure New</SelectItem>
                  {exportProfiles.length > 0 && <Separator className="my-1" />}
                  {exportProfiles.map((profile) => (
                    <SelectItem key={(profile.id ?? profile.name)} value={profile.id?.toString?.() || ""}>
                      <span className="truncate">{profile.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {selectedExportProfileId && selectedExportProfileId !== "new" && selectedExportProfile && (
              <Alert>
                <AlertDescription className="space-y-2">
                  <div className="font-semibold">Profile Details:</div>
                  <div className="text-sm space-y-1">
                    <div className="break-words">Name: <span className="font-medium">{selectedExportProfile.name}</span></div>
                    <div>Status: <span className="font-medium">{selectedExportProfile.status}</span></div>
                    <div>Type: <span className="font-medium">{selectedExportProfile.type}</span></div>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  // Render landing page (process list) or designer based on view state
  if (currentView === 'landing') {
    return (
      <>
      <div className="pipeline-designer p-4 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Templates</h1>
            <p className="text-sm text-muted-foreground">
              Create and manage your data processing workflows
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <Button
              onClick={createNewPipelineSession}
              className="px-6"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Template
            </Button>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search templates..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 w-64"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetchPipelines()}
              disabled={isLoadingSavedPipelines}
              title="Refresh pipelines"
            >
              <RefreshCw className="w-4 h-4" />
            </Button>
            <div className="flex items-center border rounded-lg">
              <Button
                variant={viewMode === 'cards' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('cards')}
                className="rounded-r-none"
              >
                <Grid3X3 className="w-4 h-4" />
              </Button>
              <Button
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('list')}
                className="rounded-l-none"
              >
                <List className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Process Grid */}
        <Card>
          <CardContent className="pt-6">
            {isLoadingSavedPipelines ? (
              <div className="text-center py-8 text-muted-foreground">
                Loading processes...
              </div>
            ) : pipelinesError ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>Error loading processes: {pipelinesError.message}</p>
                <Button 
                  variant="outline" 
                  onClick={() => refetchPipelines()}
                  className="mt-2"
                >
                  Try Again
                </Button>
              </div>
            ) : filteredPipelines.length === 0 && searchTerm ? (
              <div className="text-center py-8 text-muted-foreground">
                <Search className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No processes found for "{searchTerm}"</p>
                <p className="text-sm">Try adjusting your search terms</p>
                <Button
                  variant="ghost"
                  onClick={() => setSearchTerm("")}
                  className="mt-4"
                >
                  Clear Search
                </Button>
              </div>
            ) : filteredPipelines.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Workflow className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No processes found</p>
                <p className="text-sm">Create your first process to see it here</p>
              </div>
            ) : viewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredPipelines.map((pipeline, index) => (
                  <Card 
                    key={pipeline.id || pipeline.pipeline_name || index} 
                    className="transition-all hover:shadow-lg hover:border-primary/30 cursor-pointer transform hover:scale-[1.02]"
                    // onClick={() => handleLoadPipeline(pipeline.pipeline_name, pipeline.description ?? undefined)}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-center space-x-3">
                        <div className="p-2 bg-muted rounded-lg">
                          <Workflow className="w-5 h-5 text-muted-foreground" />
                        </div>
                        <div className="flex-1">
                          <CardTitle className="text-base flex items-center justify-between">
                            {pipeline.pipeline_name}
                            <span className="text-xs text-muted-foreground font-normal opacity-60">
                              {/* Click to open */}
                              {(pipeline.created_at || pipeline.created_datetime)
                            ? new Date(pipeline.created_at || pipeline.created_datetime!).toLocaleDateString()
                            : '-'}
                            </span>
                          </CardTitle>
                          <CardDescription className="text-sm">
                            {pipeline.description || pipeline.import_profile || pipeline.parsing_profile || '-'}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      {/* <div className="flex items-center justify-between mb-4">
                        <Badge variant="secondary" className="text-xs">
                          Active
                        </Badge>
                        <span className="text-xs text-muted-foreground ml-auto">
                          {(pipeline.created_at || pipeline.created_datetime)
                            ? new Date(pipeline.created_at || pipeline.created_datetime!).toLocaleDateString()
                            : '-'}
                        </span>
                      </div> */}
                      
                      {/* Action Buttons */}
                      <div className="flex space-x-2" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => handleLoadPipeline(pipeline.pipeline_name, pipeline.description ?? undefined)}
                        >
                          <FolderOpen className="w-4 h-4 mr-1" />
                          Open
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleDeletePipeline(pipeline.pipeline_name)}
                          disabled={isDeleting === pipeline.pipeline_name}
                        >
                          {isDeleting === pipeline.pipeline_name ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead><PipelineSortHeader label="Name" field="name" /></TableHead>
                      <TableHead><PipelineSortHeader label="Description" field="description" /></TableHead>
                      <TableHead><PipelineSortHeader label="Creation Date" field="created" /></TableHead>
                      <TableHead>Active Versions</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPipelines.map((pipeline, index) => (
                        <TableRow 
                          key={pipeline.id || pipeline.pipeline_name || index}
                          className="hover:bg-muted/50"
                        >
                          <TableCell className="font-medium">{pipeline.pipeline_name}</TableCell>
                          <TableCell className="font-medium">{pipeline.description || '-'}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {(pipeline.created_at || pipeline.created_datetime)
                              ? new Date(pipeline.created_at || pipeline.created_datetime!).toLocaleDateString()
                              : '-'}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {pipeline.version || '-'}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center space-x-2" onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  console.log('Versions button clicked for:', pipeline.pipeline_name);
                                  setVersionsModalTemplate(pipeline.pipeline_name);
                                  setShowVersionsModal(true);
                                  fetchTemplateVersions(pipeline.pipeline_name);
                                }}
                                className="flex items-center gap-1 text-xs"
                              >
                                {loadingVersions.has(pipeline.pipeline_name) ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Layers className="w-3 h-3" />
                                )}
                                Versions
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleLoadPipeline(pipeline.pipeline_name, pipeline.description ?? undefined)}
                              >
                                <FolderOpen className="w-4 h-4 mr-1" />
                                Open
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => handleDeletePipeline(pipeline.pipeline_name)}
                                disabled={isDeleting === pipeline.pipeline_name}
                              >
                                {isDeleting === pipeline.pipeline_name ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Versions Modal */}
      <Dialog open={showVersionsModal} onOpenChange={(open) => { if (!open) { setShowVersionsModal(false); setVersionsModalTemplate(null); } }}>
        <DialogContent className="sm:max-w-[750px] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="w-5 h-5" />
              Versions for {versionsModalTemplate}
            </DialogTitle>
            <DialogDescription>
              All saved versions for this template. Fields highlighted in amber changed from the previous version.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            {versionsModalTemplate && loadingVersions.has(versionsModalTemplate) ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center">
                <Loader2 className="w-5 h-5 animate-spin" />
                Loading versions...
              </div>
            ) : versionsModalTemplate && (!templateVersions[versionsModalTemplate] || templateVersions[versionsModalTemplate].length === 0) ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No versions available.</p>
            ) : versionsModalTemplate && templateVersions[versionsModalTemplate] ? (
              <div className="space-y-3">
                {templateVersions[versionsModalTemplate].map((v, vi, arr) => {
                  const prev = arr[vi + 1];
                  const changed = (field: keyof typeof v) =>
                    prev !== undefined && String(v[field] ?? '') !== String(prev[field] ?? '');
                  const fieldCls = (field: keyof typeof v) =>
                    `text-xs rounded px-1 -mx-1 py-0.5 ${changed(field) ? 'bg-amber-100 dark:bg-amber-900/40 ring-1 ring-amber-300 dark:ring-amber-600' : ''}`;
                  return (
                  <div key={vi} className="rounded-lg border bg-muted/20 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-sm">{String(v.version ?? v.version_number ?? `v${vi + 1}`)}</span>
                      <div className="flex items-center gap-2">
                        {v.is_active !== undefined && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            v.is_active ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                          }`}>{v.is_active ? 'Active' : 'Inactive'}</span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {(v.created_at || v.created_datetime)
                            ? new Date(String(v.created_at || v.created_datetime)).toLocaleString()
                            : '-'}
                        </span>
                      </div>
                    </div>
                    {v.description && (
                      <p className={`text-sm ${changed('description') ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-muted-foreground'}`}>
                        {String(v.description)}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1 pt-1">
                      {v.import_profile_name && (
                        <div className={fieldCls('import_profile_name')}><span className="text-muted-foreground">Import: </span><span className="font-medium">{String(v.import_profile_name)}</span></div>
                      )}
                      {v.parsing_profile_name && (
                        <div className={fieldCls('parsing_profile_name')}><span className="text-muted-foreground">Parser: </span><span className="font-medium">{String(v.parsing_profile_name)}</span></div>
                      )}
                      {v.text_processing_profile_name && (
                        <div className={fieldCls('text_processing_profile_name')}><span className="text-muted-foreground">Text Processing: </span><span className="font-medium">{String(v.text_processing_profile_name)}</span></div>
                      )}
                      {v.chunking_profile_name && (
                        <div className={fieldCls('chunking_profile_name')}><span className="text-muted-foreground">Chunking: </span><span className="font-medium">{String(v.chunking_profile_name)}</span></div>
                      )}
                      {v.embedding_profile_name && (
                        <div className={fieldCls('embedding_profile_name')}><span className="text-muted-foreground">Embedding: </span><span className="font-medium">{String(v.embedding_profile_name)}</span></div>
                      )}
                      {v.export_profile_name && (
                        <div className={fieldCls('export_profile_name')}><span className="text-muted-foreground">Export: </span><span className="font-medium">{String(v.export_profile_name)}</span></div>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowVersionsModal(false); setVersionsModalTemplate(null); }}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
    );
  }

  // Existing designer view
  return (
    <div 
      className="pipeline-designer p-4 space-y-6 relative overflow-hidden"
      style={{ 
        isolation: 'isolate',
        position: 'relative',
        zIndex: 1,
        pointerEvents: 'auto',
        contain: 'layout style',
        width: '100%',
        maxWidth: '100vw'
      }}
      onMouseEnter={(e) => e.stopPropagation()}
      onMouseLeave={(e) => e.stopPropagation()}
    >
      {/* Invisible blocker to prevent edge hover detection */}
      <div 
        className="fixed inset-0 pointer-events-none z-50"
        style={{
          background: 'transparent',
          pointerEvents: 'none'
        }}
        onMouseEnter={(e) => e.stopPropagation()}
        onMouseLeave={(e) => e.stopPropagation()}
      />
      
      {/* Header Actions */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button 
              variant="ghost" 
              size="sm"
              onClick={handleCloseWithUnsavedChanges}
              className="flex items-center gap-1 shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back to Templates</span>
            </Button>
            <div className="flex flex-col">
              <Input
                placeholder="Template name"
                value={pipelineName}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.length > 250) {
                    setPipelineNameError("Name must be under 250 characters");
                    return;
                  }
                  if (val && !/^[a-zA-Z0-9_-]+$/.test(val)) {
                    setPipelineNameError("Only letters, numbers, underscores and dashes allowed");
                    return;
                  }
                  setPipelineNameError("");
                  setPipelineName(val);
                }}
                maxLength={250}
                className={`w-48 ${pipelineNameError ? 'border-red-500' : ''}`}
                data-testid="input-pipeline-name"
              />
              {pipelineNameError && (
                <span className="text-xs text-red-500 mt-0.5">{pipelineNameError}</span>
              )}
            </div>
            <Input
              placeholder="Description"
              value={pipelineDescription}
              onChange={(e) => setPipelineDescription(e.target.value)}
              className="w-56"
              data-testid="input-pipeline-description"
            />
          </div>
          <div className="flex items-center gap-3">
          {/* Conditional Save/Update Button */}
          {loadedPipelineConfig ? (
            // Update button - shown when process was loaded from saved process
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleUpdatePipeline} 
              disabled={isUpdating || !pipelineName.trim() || !!pipelineNameError || !hasUnsavedChanges()}
              data-testid="button-update-pipeline"
            >
              <Save className="w-4 h-4 mr-2" />
              {isUpdating ? "Updating..." : "Update Process"}
            </Button>
          ) : (
            // Save button - shown when creating new process
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleSavePipeline} 
              disabled={isSaving || !pipelineName.trim() || !!pipelineNameError}
              data-testid="button-save-pipeline"
            >
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? "Saving..." : "Save Template"}
            </Button>
          )}
          <Button 
            size="sm" 
            onClick={handleRunPipeline} 
            disabled={!isPipelineSaved}
            data-testid="button-build-process"
          >
            <Play className="w-4 h-4 mr-2" />
            Build Pipeline
          </Button>
          
          {/* Layout toggle buttons */}
            {/* <div className="hidden lg:flex gap-1 border-l pl-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsPipelineExpanded(!isPipelineExpanded)}
              title="Toggle Process Canvas"
            >
              {isPipelineExpanded ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsConfigExpanded(!isConfigExpanded)}
              title="Toggle Configuration Panel"
            >
              {isConfigExpanded ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </Button>
          </div>*/}
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 relative">
        {/* Additional blocker for right edge */}
        <div 
          className="fixed top-0 right-0 h-full w-4 z-40 pointer-events-auto"
          style={{
            background: 'transparent',
            pointerEvents: 'auto'
          }}
          onMouseEnter={(e) => e.stopPropagation()}
          onMouseLeave={(e) => e.stopPropagation()}
          onMouseMove={(e) => e.stopPropagation()}
        />
        {/* Pipeline Canvas - Main section (75%) */}
        <div 
          className={`transition-all duration-300 ${
            isPipelineExpanded 
              ? (isConfigExpanded && isConfigVisible ? 'w-full lg:w-[75%]' : 'w-full') 
              : 'hidden lg:block lg:w-0 lg:overflow-hidden'
          }`}
          style={{ 
            isolation: 'isolate',
            position: 'relative',
            zIndex: 10,
            pointerEvents: 'auto'
          }}
          onMouseEnter={(e) => e.stopPropagation()}
          onMouseLeave={(e) => e.stopPropagation()}
        >
          <Card className="h-[500px]">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Process Workflow</CardTitle>
                <CardDescription>
                  Click on any stage to configure its properties
                </CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsPipelineExpanded(!isPipelineExpanded)}
                className="lg:hidden"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-0 h-[calc(100%-80px)]">
              <div className="h-full w-full">
                <ReactFlow
                  key={`reactflow-${isConfigVisible}`}
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onNodeClick={onNodeClick}
                  nodeTypes={nodeTypes}
                  fitView
                  fitViewOptions={{
                    padding: 0.2,
                    includeHiddenNodes: false,
                    minZoom: 0.1,
                    maxZoom: 1.5,
                  }}
                  attributionPosition="bottom-left"
                  nodesDraggable={true}
                  nodesConnectable={false}
                  elementsSelectable={true}
                  zoomOnScroll={true}
                  panOnScroll={true}
                  panOnDrag={true}
                  preventScrolling={true}
                  minZoom={0.1}
                  maxZoom={1.5}
                  defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
                >
                  <Controls showInteractive={false} />
                  <Background variant={"dots" as any} gap={20} size={1} color="#e5e7eb" />
                </ReactFlow>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Properties Panel - Configuration section (25%) */}
        {isConfigVisible && (
          <div 
            className={`transition-all duration-300 ${
              isConfigExpanded 
                ? (isPipelineExpanded ? 'w-full lg:w-[25%]' : 'w-full') 
                : 'hidden lg:block lg:w-0 lg:overflow-hidden'
            }`}
            style={{ 
              isolation: 'isolate',
              position: 'relative',
              zIndex: 10,
              pointerEvents: 'auto'
            }}
            onMouseEnter={(e) => e.stopPropagation()}
            onMouseLeave={(e) => {
              e.stopPropagation();
              setIsConfigVisible(false); // Hide config panel on mouse leave
            }}
          >
            <Card 
              className="h-[500px] relative z-10 pipeline-config-card" 
              style={{ 
                pointerEvents: 'auto',
                position: 'relative',
                isolation: 'isolate'
              }}
            >
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg">Configuration</CardTitle>
                  <CardDescription className="break-words text-wrap">
                    {selectedNode ? selectedNode.data.label : 'Select a node'}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsConfigVisible(false)}
                    title="Close Configuration"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsConfigExpanded(!isConfigExpanded)}
                    className="lg:hidden"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </CardHeader>
            <CardContent 
              className="p-4 relative z-10 card-content break-words text-wrap overflow-hidden" 
              style={{ 
                wordBreak: 'break-word', 
                overflowWrap: 'anywhere',
                pointerEvents: 'auto',
                position: 'relative',
                isolation: 'isolate',
                transform: 'translateZ(0)', // Force hardware acceleration
                willChange: 'auto' // Prevent CSS optimizations that might interfere
              }}
            >
              <ScrollArea className="h-[400px] pr-4">
                <div className="space-y-4 break-words overflow-wrap-anywhere">
                  {selectedNode && selectedNode.type && (
                    <div className="mb-4">
                      <Badge variant="outline" className="w-full justify-center py-2 text-sm break-words">
                        {selectedNode.type.charAt(0).toUpperCase() + selectedNode.type.slice(1)} Stage
                      </Badge>
                    </div>
                  )}
                  <div className="w-full break-words overflow-wrap-anywhere">
                    {renderConfigPanel()}
                  </div>
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
        )}
      </div>

      {/* Build Process Dialog */}
      <Dialog open={showBuildDialog} onOpenChange={handleBuildDialogClose}>
        <DialogContent className="sm:max-w-[550px] max-h-[85vh] overflow-y-auto [&>button[data-radix-dialog-close]]:hidden [&>button[aria-label='Close']]:hidden [&>button.absolute]:hidden">
          <DialogHeader>
            <DialogTitle>Build Pipeline</DialogTitle>
            <DialogDescription>
              Configure the build schedule for pipeline: <strong>{savedPipelineName || "Current Pipeline"}</strong>
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 px-6 py-4">
            <div className="space-y-2">
              <Label htmlFor="process-name">
                Pipeline Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="process-name"
                type="text"
                value={buildProcessName}
                readOnly
                className="w-full bg-muted cursor-default"
              />
              <div className="text-xs text-muted-foreground">
                Auto-generated from pipeline name
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="schedule">
                Schedule <span className="text-red-500">*</span>
              </Label>
              <select
                id="schedule"
                value={buildSchedule}
                onChange={(e) => setBuildSchedule(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                required
              >
                <option value="">Select schedule interval</option>
                <option value="0">1 min</option>
                <option value="1">5 mins</option>
                <option value="2">30 mins</option>
                <option value="3">Every Hour</option>
                <option value="4">Per Day</option>
              </select>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>
                  Start Date <span className="text-red-500">*</span>
                </Label>
                <div className="flex gap-1">
                  <Input
                    type="date"
                    value={buildStartDate}
                    onChange={(e) => {
                      setBuildStartDate(e.target.value);
                      if (e.target.value && buildStartTime) {
                        setBuildStartDateTime(`${e.target.value}T${buildStartTime}`);
                      }
                    }}
                    className="flex-1 [&::-webkit-calendar-picker-indicator]:hidden"
                    required
                  />
                  <Popover modal={false} open={startDateOpen} onOpenChange={setStartDateOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="icon" className="shrink-0" type="button">
                        <CalendarIcon className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-0"
                      align="end"
                      sideOffset={4}
                      style={{ zIndex: 1002 }}
                      onOpenAutoFocus={(e) => e.preventDefault()}
                    >
                      <Calendar
                        mode="single"
                        selected={buildStartDate ? parse(buildStartDate, "yyyy-MM-dd", new Date()) : undefined}
                        onSelect={(date) => {
                          if (date) {
                            const formatted = format(date, "yyyy-MM-dd");
                            setBuildStartDate(formatted);
                            if (formatted && buildStartTime) {
                              setBuildStartDateTime(`${formatted}T${buildStartTime}`);
                            }
                          }
                          setStartDateOpen(false);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="space-y-2">
                <Label>
                  Start Time <span className="text-red-500">*</span>
                </Label>
                <div className="flex gap-1">
                  <Input
                    type="text"
                    placeholder="HH:MM"
                    value={buildStartTime ? (() => {
                      const [h, m] = buildStartTime.split(':').map(Number);
                      const ampm = h >= 12 ? 'PM' : 'AM';
                      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
                      return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
                    })() : ''}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9:aApPmM\s]/g, '');
                      const match = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?$/);
                      if (match) {
                        let hr = parseInt(match[1], 10);
                        const min = parseInt(match[2], 10);
                        const period = match[3]?.toUpperCase();
                        if (period === 'PM' && hr < 12) hr += 12;
                        if (period === 'AM' && hr === 12) hr = 0;
                        if (hr >= 0 && hr <= 23 && min >= 0 && min <= 59) {
                          const newTime = `${hr.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
                          setBuildStartTime(newTime);
                          if (buildStartDate) {
                            setBuildStartDateTime(`${buildStartDate}T${newTime}`);
                          }
                        }
                      }
                    }}
                    className="flex-1"
                    required
                  />
                  <Popover modal={false} open={startTimeOpen} onOpenChange={setStartTimeOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="icon" className="shrink-0" type="button">
                        <Clock className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-3"
                      align="end"
                      sideOffset={4}
                      style={{ zIndex: 1002 }}
                      onOpenAutoFocus={(e) => e.preventDefault()}
                    >
                      <div className="flex flex-col gap-2">
                        <p className="text-sm font-medium">Select time</p>
                        <div className="flex items-center gap-2">
                          <select
                            className="flex h-9 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            value={buildStartTime ? buildStartTime.split(':')[0] : ''}
                            onChange={(e) => {
                              const mins = buildStartTime ? buildStartTime.split(':')[1] : '00';
                              const newTime = `${e.target.value}:${mins}`;
                              setBuildStartTime(newTime);
                              if (buildStartDate) {
                                setBuildStartDateTime(`${buildStartDate}T${newTime}`);
                              }
                              setStartTimeOpen(false);
                            }}
                          >
                            <option value="" disabled>HH</option>
                            {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map((h) => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                          <span className="text-lg font-medium">:</span>
                          <select
                            className="flex h-9 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            value={buildStartTime ? buildStartTime.split(':')[1] : ''}
                            onChange={(e) => {
                              const hrs = buildStartTime ? buildStartTime.split(':')[0] : '00';
                              const newTime = `${hrs}:${e.target.value}`;
                              setBuildStartTime(newTime);
                              if (buildStartDate) {
                                setBuildStartDateTime(`${buildStartDate}T${newTime}`);
                              }
                              setStartTimeOpen(false);
                            }}
                          >
                            <option value="" disabled>MM</option>
                            {Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0')).map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-1">
                  End Date
                  <span className="text-xs text-muted-foreground">(Optional)</span>
                </Label>
                <div className="flex gap-1">
                  <Input
                    type="date"
                    value={buildEndDate}
                    onChange={(e) => {
                      setBuildEndDate(e.target.value);
                      if (e.target.value && buildEndTime) {
                        setBuildEndDateTime(`${e.target.value}T${buildEndTime}`);
                      } else if (!e.target.value) {
                        setBuildEndDateTime("");
                      }
                    }}
                    className="flex-1 [&::-webkit-calendar-picker-indicator]:hidden"
                  />
                  <Popover modal={false} open={endDateOpen} onOpenChange={setEndDateOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="icon" className="shrink-0" type="button">
                        <CalendarIcon className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-0"
                      align="end"
                      sideOffset={4}
                      style={{ zIndex: 1002 }}
                      onOpenAutoFocus={(e) => e.preventDefault()}
                    >
                      <Calendar
                        mode="single"
                        selected={buildEndDate ? parse(buildEndDate, "yyyy-MM-dd", new Date()) : undefined}
                        onSelect={(date) => {
                          if (date) {
                            const formatted = format(date, "yyyy-MM-dd");
                            setBuildEndDate(formatted);
                            if (formatted && buildEndTime) {
                              setBuildEndDateTime(`${formatted}T${buildEndTime}`);
                            }
                          } else {
                            setBuildEndDate("");
                            setBuildEndDateTime("");
                          }
                          setEndDateOpen(false);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-1">
                  End Time
                  <span className="text-xs text-muted-foreground">(Optional)</span>
                </Label>
                <div className="flex gap-1">
                  <Input
                    type="text"
                    placeholder="HH:MM"
                    value={buildEndTime ? (() => {
                      const [h, m] = buildEndTime.split(':').map(Number);
                      const ampm = h >= 12 ? 'PM' : 'AM';
                      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
                      return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
                    })() : ''}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^0-9:aApPmM\s]/g, '');
                      const match = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?$/);
                      if (match) {
                        let hr = parseInt(match[1], 10);
                        const min = parseInt(match[2], 10);
                        const period = match[3]?.toUpperCase();
                        if (period === 'PM' && hr < 12) hr += 12;
                        if (period === 'AM' && hr === 12) hr = 0;
                        if (hr >= 0 && hr <= 23 && min >= 0 && min <= 59) {
                          const newTime = `${hr.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
                          setBuildEndTime(newTime);
                          if (buildEndDate) {
                            setBuildEndDateTime(`${buildEndDate}T${newTime}`);
                          }
                        }
                      } else if (e.target.value === '') {
                        setBuildEndTime('');
                        setBuildEndDateTime('');
                      }
                    }}
                    className="flex-1"
                  />
                  <Popover modal={false} open={endTimeOpen} onOpenChange={setEndTimeOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="icon" className="shrink-0" type="button">
                        <Clock className="h-4 w-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-3"
                      align="end"
                      sideOffset={4}
                      style={{ zIndex: 1002 }}
                      onOpenAutoFocus={(e) => e.preventDefault()}
                    >
                      <div className="flex flex-col gap-2">
                        <p className="text-sm font-medium">Select time</p>
                        <div className="flex items-center gap-2">
                          <select
                            className="flex h-9 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            value={buildEndTime ? buildEndTime.split(':')[0] : ''}
                            onChange={(e) => {
                              const mins = buildEndTime ? buildEndTime.split(':')[1] : '00';
                              const newTime = `${e.target.value}:${mins}`;
                              setBuildEndTime(newTime);
                              if (buildEndDate) {
                                setBuildEndDateTime(`${buildEndDate}T${newTime}`);
                              }
                              setEndTimeOpen(false);
                            }}
                          >
                            <option value="" disabled>HH</option>
                            {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map((h) => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                          <span className="text-lg font-medium">:</span>
                          <select
                            className="flex h-9 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            value={buildEndTime ? buildEndTime.split(':')[1] : ''}
                            onChange={(e) => {
                              const hrs = buildEndTime ? buildEndTime.split(':')[0] : '00';
                              const newTime = `${hrs}:${e.target.value}`;
                              setBuildEndTime(newTime);
                              if (buildEndDate) {
                                setBuildEndDateTime(`${buildEndDate}T${newTime}`);
                              }
                              setEndTimeOpen(false);
                            }}
                          >
                            <option value="" disabled>MM</option>
                            {Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0')).map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleBuildDialogClose(false)}
              disabled={isBuilding}
            >
              Cancel
            </Button>
            <Button
              onClick={handleBuildProcess}
              disabled={
                isBuilding || 
                !buildProcessName.trim() || 
                !buildStartDateTime || 
                !buildSchedule ||
                processNameExists === true ||
                isCheckingProcessName ||
                !!processNameFormatError
              }
            >
              {isBuilding ? "Building..." : "Build Pipeline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Confirmation Dialog */}
      <Dialog open={showUnsavedChangesDialog} onOpenChange={setShowUnsavedChangesDialog}>
        <DialogContent className="sm:max-w-[500px] [&>button]:hidden">
          <DialogHeader>
            <DialogTitle>Unsaved Changes</DialogTitle>
            <DialogDescription>
              You have unsaved changes to the process. What would you like to do?
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-4">
            <p className="text-sm text-muted-foreground">
              Changes detected in:
            </p>
            <ul className="mt-2 text-sm space-y-1">
              {pipelineName !== originalPipelineName && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Pipeline name: "{originalPipelineName}" â†’ "{pipelineName}"</span>
                </li>
              )}
              {selectedConnectorId !== originalProfileSelections.connectorId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Import profile selection</span>
                </li>
              )}
              {selectedParserProfileId !== originalProfileSelections.parserProfileId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Parser profile selection</span>
                </li>
              )}
              {selectedTextProcessingProfileId !== originalProfileSelections.textProcessingProfileId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Text processing profile selection</span>
                </li>
              )}
              {selectedChunkingProfileId !== originalProfileSelections.chunkingProfileId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Chunking profile selection</span>
                </li>
              )}
              {selectedEmbeddingProfileId !== originalProfileSelections.embeddingProfileId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Embedding profile selection</span>
                </li>
              )}
              {selectedExportProfileId !== originalProfileSelections.exportProfileId && (
                <li className="flex items-center space-x-2">
                  <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                  <span>Export profile selection</span>
                </li>
              )}
            </ul>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowUnsavedChangesDialog(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDiscardChanges}
            >
              Discard Changes
            </Button>
            {loadedPipelineConfig ? (
              <Button
                onClick={() => {
                  setShowUnsavedChangesDialog(false);
                  handleUpdatePipeline();
                }}
                disabled={isUpdating}
              >
                {isUpdating ? "Updating..." : "Save Changes"}
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setShowUnsavedChangesDialog(false);
                  handleSavePipeline();
                }}
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : "Save Pipeline"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
