import { useState, useEffect, useMemo, useCallback } from "react";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActorAttributionCell, ActorAttributionHeader } from "@/components/ActorAttributionColumns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import { useCapabilities, mergedInputFields } from "@/contexts/CapabilitiesContext";
import {
  distributeErrors,
  errorsForField,
  parseFieldErrors,
  EMPTY_DISTRIBUTED_ERRORS,
  type DistributedErrors,
} from "@/lib/profileErrors";
import { humanizeFieldKey } from "@/types/profileSchema";
import { traceDerived, traceHttp } from "@/lib/headlessTrace";
import { DatabaseErrorBanner } from "@/components/DatabaseErrorBanner";
import { testFilesApi } from "@/services/testFilesApi";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  ResizableTableHead,
  TableHeader,
  TableRow,
  MaterialTableContainer,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { DocumentViewer } from "@/components/DocumentViewer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  FileText,
  Settings,
  Play,
  Save,
  Trash2,
  Plus,
  Search,
  Filter,
  Edit,
  Eye,
  Clock,
  CheckCircle,
  AlertCircle,
  ArrowLeft,
  Loader2,
  FolderOpen,
  X,
  Grid3X3,
  List,
  Upload,
  Download,
  ChevronDown,
  ChevronRight,
  Cpu,
  Cloud,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { DeleteConfirmationDialog, UnsavedChangesDialog } from "@/components/ConfirmationDialog";
import { validateProfileName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
import { ProfileNameHelpTooltip } from "@/components/ui/help-tooltip";

interface TextProcessingProfile {
  id?: string;
  name: string;
  type: string;
  status?: string;
  config: {
    // New format nested under Filters
    Filters?: {
      WhitespaceRemove?: boolean;
      RemovePageNumbers?: boolean;
      ConvertToLowercase?: boolean;
      PII?: boolean;
    };
    // Description in config
    description?: string;
    // Legacy flat keys for backward compatibility (read-only)
    removeWhitespace?: boolean;
    convertToLowercase?: boolean;
    removePageNumbers?: boolean;
    removePII?: boolean;
  };
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

// Stable module-scope sort types so React doesn't see a new type identity per render.
type TPSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type TPSortDir = 'asc' | 'desc';

// Stable module-scope column config — keeping this OUT of the component body
// prevents `TP_COLUMNS` from being a new array reference on every render, which
// (combined with `useDataTable().state` being passed into memo deps) was causing
// the table header tree to reconcile aggressively on each render.
const EMPTY_PROFILES: TextProcessingProfile[] = [];

const TP_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "created_by_name", label: "Created by", filterable: true, searchable: true },
  { key: "updated_by_name", label: "Modified by", filterable: true, searchable: true },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

// Stable module-scope sort-header component. Previously this was declared INSIDE
// `TextprocessingPage`, which meant a brand-new component identity on every
// parent render — forcing React to unmount/remount the header cells (and their
// refs) on every reconcile pass and, in combination with the rich `columnMenu`
// children, exceeding React's nested-update limit on initial render.
function TpSortHeader({
  label,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  label: string;
  field: TPSortField;
  sortField: TPSortField;
  sortDir: TPSortDir;
  onSort: (field: TPSortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
    >
      {label}
      {active
        ? sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
        : <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      }
    </button>
  );
}

function getTpFieldValue(item: TextProcessingProfile, key: string): string {
  switch (key) {
    case "name": return item.name ?? "";
    case "description": return item.description ?? "";
    case "type": return item.type ?? "";
    case "created_by_name": return item.created_by_name ?? "";
    case "updated_by_name": return item.updated_by_name ?? "";
    default: return "";
  }
}

// Text Processing Filter Details for Rich UI Display
const TEXT_PROCESSING_FILTER_DETAILS: Record<string, {
  label: string;
  icon: string;
  category: string;
  tags: string[];
  performance: string;
  quality: string;
  purpose: string;
  bestFor: string;
  examples: string;
  howItWorks: string;
  categoryColor: string;
}> = {
  WhitespaceRemove: {
    label: 'Remove Whitespace',
    icon: '🧹',
    category: 'Cleaning',
    tags: ['Formatting', 'Normalization'],
    performance: 'Very Fast',
    quality: 'Good',
    purpose: 'Remove extra spaces and line breaks',
    bestFor: 'Text normalization, data cleaning',
    examples: 'Removing multiple spaces, extra line breaks, trailing whitespace',
    howItWorks: 'Uses regex patterns to identify and remove excessive whitespace characters',
    categoryColor: 'bg-blue-100 text-blue-700',
  },
  ConvertToLowercase: {
    label: 'Convert to Lowercase',
    icon: '🔡',
    category: 'Cleaning',
    tags: ['Normalization', 'Case Conversion'],
    performance: 'Very Fast',
    quality: 'Good',
    purpose: 'Convert all text to lowercase',
    bestFor: 'Case-insensitive processing, text standardization',
    examples: 'Converting "Hello World" to "hello world"',
    howItWorks: 'Applies lowercase transformation to all characters in the text',
    categoryColor: 'bg-blue-100 text-blue-700',
  },
  RemovePageNumbers: {
    label: 'Remove Page Numbers',
    icon: '🔢',
    category: 'Cleaning',
    tags: ['Formatting', 'Pattern Removal'],
    performance: 'Fast',
    quality: 'Very Good',
    purpose: 'Remove page number patterns',
    bestFor: 'Document preprocessing, removing pagination artifacts',
    examples: 'Removing "Page 1", "1 of 10", footer/header page numbers',
    howItWorks: 'Uses pattern matching to identify and remove common page number formats',
    categoryColor: 'bg-blue-100 text-blue-700',
  },
  PII: {
    label: 'PII Detection',
    icon: '🔒',
    category: 'Security',
    tags: ['Privacy', 'Compliance'],
    performance: 'Moderate',
    quality: 'Excellent',
    purpose: 'Detect personally identifiable information',
    bestFor: 'Privacy compliance, data security audits',
    examples: 'Detecting SSN, email addresses, phone numbers, credit cards',
    howItWorks: 'Uses regex patterns and NLP models to identify PII entities in text',
    categoryColor: 'bg-orange-100 text-orange-700',
  },
};

type FilterPresentation = (typeof TEXT_PROCESSING_FILTER_DETAILS)[string];

/**
 * Presentation for one filter card.
 *
 * `TEXT_PROCESSING_FILTER_DETAILS` above is a PRESENTATION overlay: icons,
 * category badges and the explanatory copy the cards show. It no longer decides
 * which filters exist — that comes from the backend's `Filters` object schema.
 * A filter the backend starts serving before we have written copy for it still
 * renders, using the neutral presentation below, instead of silently vanishing.
 */
function getFilterPresentation(key: string): FilterPresentation {
  const known = TEXT_PROCESSING_FILTER_DETAILS[key];
  if (known) return known;

  return {
    label: humanizeFieldKey(key),
    icon: '⚙️',
    category: 'Processing',
    tags: [],
    performance: '—',
    quality: '—',
    purpose: 'Served by the backend text-processing schema.',
    bestFor: '',
    examples: '',
    howItWorks: '',
    categoryColor: 'bg-slate-100 text-slate-700',
  };
}

export default function TextprocessingPage() {
  const [, setLocation] = useLocation();
  const activeTab = 'manage' as const;
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingProfileName, setEditingProfileName] = useState<string>("");
  const [viewingProfile, setViewingProfile] = useState<TextProcessingProfile | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    WhitespaceRemove: false,
    RemovePageNumbers: false,
    ConvertToLowercase: false,
    PII: false,
  });
  const [originalFormData, setOriginalFormData] = useState<any>(null);
  
  // Confirmation dialog states
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [profileToDelete, setProfileToDelete] = useState<{ name: string } | null>(null);

  // Validation error states
  const [nameError, setNameError] = useState("");
  
  // Text processing and analysis states
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [isProcessedOutputExpanded, setIsProcessedOutputExpanded] = useState(false);
  const [isParsedOutputExpanded, setIsParsedOutputExpanded] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedProfileForAnalysis, setSelectedProfileForAnalysis] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);
  const [taskMessage, setTaskMessage] = useState<string | null>(null);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultView, setResultView] = useState<'table' | 'json'>('table');
  
  // Output viewing modal state (for viewing parser_output or processed_text in popup)
  const [outputModalOpen, setOutputModalOpen] = useState(false);
  const [outputModalContent, setOutputModalContent] = useState<string>('');
  const [outputModalTitle, setOutputModalTitle] = useState<string>('Output');
  const [outputModalView, setOutputModalView] = useState<'formatted' | 'json'>('formatted');
  
  // Parser profile selection and dataset states
  const [selectedParserProfile, setSelectedParserProfile] = useState<string>("");
  const [selectedTextProcessingProfile, setSelectedTextProcessingProfile] = useState<string>("");
  const [selectedDataset, setSelectedDataset] = useState<string>("");
  const [isDatasetSectionCollapsed, setIsDatasetSectionCollapsed] = useState(false);
  const [selectedDatasetFileId, setSelectedDatasetFileId] = useState<string>("");
  const [selectedDatasetFileName, setSelectedDatasetFileName] = useState<string>("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [preloadedFile, setPreloadedFile] = useState<File | null>(null);
  const [preloadedFilePreview, setPreloadedFilePreview] = useState<string | null>(null);
  const [isLoadingPreloadedFile, setIsLoadingPreloadedFile] = useState(false);
  const [processedFiles, setProcessedFiles] = useState<any[]>([]);
  const [isLoadingProcessedFiles, setIsLoadingProcessedFiles] = useState(false);
  const [isTextProcessedFileSelected, setIsTextProcessedFileSelected] = useState(false);
  const [hasTextProcessingOutput, setHasTextProcessingOutput] = useState(false);
  const [isParsedFilesSectionCollapsed, setIsParsedFilesSectionCollapsed] = useState(false);
  const [isTextProcessedFilesSectionCollapsed, setIsTextProcessedFilesSectionCollapsed] = useState(false);

  // Track selected filter for details panel
  const [selectedFilterDetail, setSelectedFilterDetail] = useState<string | null>(null);

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    description: 300,
    type: 200,
    created: 150,
    updated: 150,
    action: 200,
  });

  const handleColumnResize = useCallback(
    (column: keyof typeof columnWidths, width: number) => {
      setColumnWidths(prev => ({ ...prev, [column]: width }));
    },
    [],
  );

  const [tpSortField, setTpSortField] = useState<TPSortField>('updated');
  const [tpSortDir, setTpSortDir] = useState<TPSortDir>('desc');

  const handleTpSort = useCallback((field: TPSortField) => {
    if (tpSortField === field) {
      setTpSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setTpSortField(field);
      setTpSortDir('desc');
    }
  }, [tpSortField]);

  const tpDt = useDataTable(10);
  const hasSearch = tpDt.state.globalSearch.trim().length > 0;

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleTpSort(key as TPSortField);
    tpDt.setSort(key, dir);
  }, [handleTpSort, tpDt.setSort]);

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMessageState = saveMessage ?? { type: 'success' as const, text: '' };

  // Load capabilities from context
  const { textprocessingCapabilities, isLoading: capabilitiesLoading, error: capabilitiesError, refetch: refetchCapabilities } = useCapabilities();

  // Generate preprocessing options from capabilities
  const PREPROCESSING_OPTIONS = textprocessingCapabilities.map((cap) => ({
    id: cap.capability_key,
    label: cap.display_name,
    key: cap.capability_key,
  }));

  // ── Headless: which filters exist comes from the backend, not from this file ──
  // The backend serves the text-processing variant's `Filters` object schema.
  // We read its `properties` keys so a filter added or removed backend-side shows
  // up here with no frontend change. `TEXT_PROCESSING_FILTER_DETAILS` below is
  // now presentation only (icon, category, copy) — it no longer decides which
  // filters exist. If the backend has not enriched `Filters` with `properties`
  // yet (their phase P3), we fall back to the presentation map's keys so the page
  // renders exactly as it does today.
  const filterKeys = useMemo<string[]>(() => {
    const enabled = textprocessingCapabilities.filter((cap) => cap.is_enabled);
    const declared = new Set<string>();

    for (const capability of enabled) {
      const fields = mergedInputFields(capability);
      const filtersSpec = fields.Filters;
      for (const key of Object.keys(filtersSpec?.properties || {})) {
        declared.add(key);
      }
    }

    if (declared.size === 0) {
      const fallback = Object.keys(TEXT_PROCESSING_FILTER_DETAILS);
      traceDerived('schema', 'TextProcessing filters — using local fallback list', {
        'why': "The Filters field in capability_schema declares no `properties`, so the backend has not enriched it yet (their phase P3).",
        'source': '/profiles/listcapability?capability_type=Textprocessing',
        'filters shown': fallback,
      });
      return fallback;
    }
    // Keep the established display order for filters we have presentation for,
    // then append anything new the backend has started serving.
    const known = Object.keys(TEXT_PROCESSING_FILTER_DETAILS).filter((k) => declared.has(k));
    const extra = Array.from(declared).filter((k) => !(k in TEXT_PROCESSING_FILTER_DETAILS));

    traceDerived('schema', 'TextProcessing filters from backend schema', {
      'source': '/profiles/listcapability?capability_type=Textprocessing -> Filters.properties',
      'declared by backend': Array.from(declared),
      'filters shown': [...known, ...extra],
      'new (no local presentation yet)': extra,
    });

    return [...known, ...extra];
  }, [textprocessingCapabilities]);

  // Field-addressed validation errors returned by the backend on save (FE-1).
  // The frontend enforces no rules of its own — it only renders what came back.
  const [saveErrors, setSaveErrors] = useState<DistributedErrors>(EMPTY_DISTRIBUTED_ERRORS);

  // Fetch text processing profiles from API
  const { data: profilesData, isLoading, refetch } = useQuery<TextProcessingProfile[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      try {
        console.log('ðŸ”„ Fetching text processing profiles...');
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`);
        console.log('ðŸ“ Calling:', url);
        const response = await fetch(url, {
          credentials: 'include',
        });
        console.log('ðŸ“¡ Response status:', response.status);
        
        if (!response.ok) {
          const errorText = await response.text();
          console.error('âŒ API error:', errorText);
          throw new Error(`Failed to fetch profiles: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('âœ… Profiles data:', data);
        
        // Handle both array and object responses
        let profilesArray = data;
        
        // If response is wrapped in an object with 'profiles' key
        if (data && typeof data === 'object' && !Array.isArray(data) && data.profiles) {
          console.log('ðŸ“¦ Unwrapping profiles from object');
          profilesArray = data.profiles;
        }
        
        // Ensure we always return an array
        if (!Array.isArray(profilesArray)) {
          console.warn('âš ï¸ Response is not an array:', data);
          return [];
        }
        
        return profilesArray;
      } catch (error) {
        console.error('âŒ Error fetching profiles:', error);
        toast({
          title: "Error",
          description: "Failed to load text processing profiles",
          variant: "destructive",
          duration: 3000,
        });
        return [];
      }
    },
    refetchInterval: 30000,
  });
  const profiles = profilesData ?? EMPTY_PROFILES;

  const hasProfiles=Array.isArray(profilesData) && profilesData.length > 0;

  // Fetch parser profiles from API
  const { data: parserProfiles = [] } = useQuery<any[]>({
    queryKey: ["parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=Parser`);
        const response = await fetch(url, { credentials: 'include' });
        if (!response.ok) throw new Error(`Failed to fetch parser profiles: ${response.status}`);
        const data = await response.json();
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error('âŒ Error fetching parser profiles:', error);
        return [];
      }
    },
  });


  // Fetch datasets using useQuery pattern with testFilesApi
  const { data: datasets = [], isLoading: isLoadingDatasets } = useQuery<Array<{ id: string, name: string, description: string }>>({
    queryKey: ["test-datasets"],
    queryFn: async () => {
      try {
        const response = await testFilesApi.listDatasets();
        
        // Handle response format - follow existing pattern
        if (Array.isArray(response)) {
          return response.map((item: any) => ({
            id: item.id || item.name || '',
            name: item.name || '',
            description: item.description || '',
            created_at: item.created_at || ''
          }));
        } else if (response && response.datasets && Array.isArray(response.datasets)) {
          return response.datasets.map((item: any) => ({
            id: item.id || item.name || '',
            name: item.name || '',
            description: item.description || '',
            created_at: item.created_at || ''
          }));
        } else {
          return [];
        }
      } catch (error) {
        console.error('âŒ Error fetching datasets:', error);
        return [];
      }
    },
    enabled: false,
    refetchInterval: false,
  });

  // Fetch dataset files using useQuery pattern with testFilesApi
  const { data: datasetFiles = [], isLoading: isLoadingDatasetFiles } = useQuery<Array<{ file_id: string, file_name: string, thumbnail: string }>>({
    queryKey: ["dataset-files", selectedParserProfile, selectedDataset],
    queryFn: async () => {
      if (!selectedParserProfile || !selectedDataset) {
        console.log('🔍 Text Processing: Skipping dataset files fetch - missing profile or dataset');
        return [];
      }

      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      if (!selectedParser) {
        console.log('🔍 Text Processing: Skipping dataset files fetch - parser not found');
        return [];
      }

      console.log('🔍 Text Processing: Fetching parsed files for:', {
        parser_profile: selectedParser.name,
        dataset_name: selectedDataset
      });

      try {
        const response = await testFilesApi.listDatasetFiles({
          step: 'parser',
          parser_profile: selectedParser.name,
          dataset_name: selectedDataset
        });

        const responseData = response as any;
        console.log('📦 Text Processing: API response:', responseData);

        // Return files from the API response - handle multiple response formats
        const filesArray =
          (Array.isArray(responseData?.parsed_files) && responseData.parsed_files.length > 0 && responseData.parsed_files) ||
          (Array.isArray(responseData?.test_files) && responseData.test_files.length > 0 && responseData.test_files) ||
          (Array.isArray(responseData?.files) && responseData.files.length > 0 && responseData.files) ||
          (Array.isArray(responseData) && responseData.length > 0 && responseData) ||
          [];

        if (filesArray.length > 0) {
          const mappedFiles = filesArray.map((item: any) => ({
            file_id: item.file_id || item.test_file_id || item.id || '',
            file_name: item.file_name || item.fileName || item.name || '',
            thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || ''
          }));
          console.log('✅ Text Processing: Returning', mappedFiles.length, 'parsed files');
          return mappedFiles;
        }

        console.log('⚠️ Text Processing: No files found in response');
        return [];
      } catch (error) {
        console.error('❌ Text Processing: Error fetching dataset files:', error);
        return [];
      }
    },
    enabled: false,
    refetchInterval: false,
    staleTime: 0,
  });

  // Load processed files when profiles and dataset are selected
  useEffect(() => {
    if (false && selectedDataset && selectedParserProfile && selectedTextProcessingProfile) {
      loadProcessedFiles();
    } else {
      setProcessedFiles((prev) => (prev.length === 0 ? prev : []));
    }
  }, [selectedDataset, selectedParserProfile, selectedTextProcessingProfile, activeTab]);

  useEffect(() => {
    setIsProcessedOutputExpanded(Boolean(testResults?.trim()));
  }, [testResults]);

  useEffect(() => {
    setIsParsedOutputExpanded(Boolean(testDocument?.trim()));
  }, [testDocument]);

  // Load file preview with parsed output from parser step
  const loadPreloadedFilePreview = async (fileId: string, fileName: string, fileThumbnail?: string | null) => {
    setIsLoadingPreloadedFile(true);
    // Clear previous results immediately to avoid showing stale data
    setTestResults('');
    setTestDocument('');
    console.log('='.repeat(80));
    console.log('📂 LOAD FILE FOR TEXT PROCESSING - Starting');
    console.log('  fileId:', fileId);
    console.log('  fileName:', fileName);
    console.log('='.repeat(80));
    
    try {
      // Get selected parser profile name - this is needed to fetch the parser output
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      console.log('  selectedParser:', selectedParser?.name || 'NOT SELECTED');
      
      let url: string;
      
      if (selectedParser) {
        // Fetch the PARSER output (from Test Parser page) with include_output=true
        // step=parser, profile_name=parser_profile_name, include dataset_name for proper lookup
        const encodedFileId = encodeURIComponent(fileId);
        const encodedProfileName = encodeURIComponent(selectedParser.name);
        const encodedDatasetName = encodeURIComponent(selectedDataset || '');
        url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=parser&profile_name=${encodedProfileName}&parser_profile=${encodedProfileName}&dataset_name=${encodedDatasetName}&include_output=true`
        );
        console.log('Loading file with PARSER output from:', url);
      } else {
        // Fallback to basic file loading without parsed output
        url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${fileId}`);
        console.log('Loading file (basic) from:', url);
      }
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      console.log('  Response status:', response.status);
      
      if (!response.ok) {
        throw new Error(`Failed to load file: ${response.status}`);
      }

      const result = await response.json();
      console.log('✅ File data loaded');
      console.log('  Result keys:', Object.keys(result));
      console.log('  Has output:', !!result.output);
      console.log('  Has output_json:', !!result.output_json);
      
      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (value.startsWith('data:') || value.startsWith('http') || value.startsWith('blob:')) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith('.pdf')) return 'application/pdf';
        if (lowerName.endsWith('.png')) return 'image/png';
        if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
        if (lowerName.endsWith('.gif')) return 'image/gif';
        if (lowerName.endsWith('.webp')) return 'image/webp';
        if (lowerName.endsWith('.bmp')) return 'image/bmp';
        if (lowerName.endsWith('.txt')) return 'text/plain';
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith('data:')) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      const previewFromThumbnail = normalizePreviewUrl(result.thumbnail) || normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString = typeof fileContentRaw === 'string' ? fileContentRaw : null;
      const resolvedContentType =
        result.content_type ||
        result.contentType ||
        result.content?.content_type ||
        result.content?.contentType ||
        result.mime_type ||
        result.file?.content_type ||
        contentTypeFromDataUrl(fileContentString) ||
        contentTypeFromDataUrl(previewFromThumbnail) ||
        inferMimeType(fileName) ||
        'application/octet-stream';

      const previewContentType = contentTypeFromDataUrl(previewFromThumbnail) || (previewFromThumbnail ? 'image/png' : null);

      let previewSet = false;
      if (fileContentString) {
        // Convert base64 file_content to blob URL for PDF/image preview
        try {
          const base64Data = fileContentString.startsWith('data:')
            ? fileContentString.split(',')[1]
            : fileContentString;
          if (base64Data) {
            const binaryString = atob(base64Data);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: resolvedContentType });
            const blobUrl = URL.createObjectURL(blob);
            setPreloadedFilePreview(blobUrl);
            previewSet = true;
          }
        } catch (error) {
          console.error('❌ Failed to convert base64 to blob:', error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }
      
      // Extract and load parser output for text processing input
      // The output comes from the parser step (saved in Test Parser page)
      // We want to show ONLY {"parser_output": [...]} format - no test_file_id, parser_profile, etc.
      console.log('='.repeat(80));
      console.log('EXTRACTING PARSER OUTPUT FROM API RESPONSE');
      console.log('='.repeat(80));
      console.log('Full result:', JSON.stringify(result, null, 2).substring(0, 500));
      console.log('result keys:', Object.keys(result));
      if (result.output) console.log('result.output type:', typeof result.output, 'keys:', Object.keys(result.output || {}));
      if (result.output_json) console.log('result.output_json type:', typeof result.output_json);
      
      let parserOutputFound = false;
      let parserOutputArray: any[] | null = null;
      
      // Parse output_json if it's a string
      let outputJsonParsed = result.output_json;
      if (typeof result.output_json === 'string') {
        try {
          outputJsonParsed = JSON.parse(result.output_json);
          console.log('Parsed output_json from string, keys:', Object.keys(outputJsonParsed || {}));
        } catch {
          console.log('output_json is string but not valid JSON');
        }
      }
      
      // Extract the parser_output ARRAY - check ALL possible paths
      // API response structure: { test_file_id, parser_profile, output: { parser_output: [...] } }
      
      // Path 1: result.output.parser_output (MOST COMMON from this API)
      if (!parserOutputArray && result.output?.parser_output) {
        parserOutputArray = result.output.parser_output;
        console.log('FOUND at: result.output.parser_output, length:', parserOutputArray?.length);
      }
      // Path 1b: result.output.output.parser_output (nested)
      if (!parserOutputArray && result.output?.output?.parser_output) {
        parserOutputArray = result.output.output.parser_output;
        console.log('FOUND at: result.output.output.parser_output, length:', parserOutputArray?.length);
      }
      // Path 2: output_json.parser_output
      if (!parserOutputArray && outputJsonParsed?.parser_output) {
        parserOutputArray = outputJsonParsed.parser_output;
        console.log('FOUND at: output_json.parser_output, length:', parserOutputArray?.length);
      }
      // Path 3: output_json.output.parser_output (nested)
      if (!parserOutputArray && outputJsonParsed?.output?.parser_output) {
        parserOutputArray = outputJsonParsed.output.parser_output;
        console.log('FOUND at: output_json.output.parser_output, length:', parserOutputArray?.length);
      }
      // Path 3b: output_json.output.output.parser_output (double nested)
      if (!parserOutputArray && outputJsonParsed?.output?.output?.parser_output) {
        parserOutputArray = outputJsonParsed.output.output.parser_output;
        console.log('FOUND at: output_json.output.output.parser_output, length:', parserOutputArray?.length);
      }
      // Path 4: result.parser_output (direct)
      if (!parserOutputArray && result.parser_output) {
        parserOutputArray = result.parser_output;
        console.log('FOUND at: result.parser_output, length:', parserOutputArray?.length);
      }
      // Path 5: result.output is direct array
      if (!parserOutputArray && Array.isArray(result.output)) {
        parserOutputArray = result.output;
        console.log('FOUND at: result.output (direct array), length:', parserOutputArray?.length);
      }
      // Path 6: output_json is direct array
      if (!parserOutputArray && Array.isArray(outputJsonParsed)) {
        parserOutputArray = outputJsonParsed;
        console.log('FOUND at: output_json (direct array), length:', parserOutputArray?.length);
      }
      
      if (parserOutputArray) {
        // Ensure it's an array
        if (!Array.isArray(parserOutputArray)) {
          parserOutputArray = [parserOutputArray];
        }

        console.log('parserOutputArray length:', parserOutputArray.length);

        // Always keep JSON format for input_text and display
        const wrappedOutput = { parser_output: parserOutputArray };
        const outputText = JSON.stringify(wrappedOutput, null, 2);
        console.log('Setting testDocument JSON length:', outputText.length);
        setTestDocument(outputText);
        parserOutputFound = true;
      }
      
      if (!parserOutputFound) {
        console.log('WARNING: No parser_output found in any path');
        console.log('Available paths checked: result.output.parser_output, output_json.parser_output, result.parser_output, etc.');
        // Set empty to trigger the "no parser output" message
        setTestDocument('');
      }
      console.log('='.repeat(80));
      
      // Create a pseudo-file object for DocumentViewer compatibility
      if (fileContentString) {
        const pseudoFile = new File([], fileName, { type: resolvedContentType });
        setPreloadedFile(pseudoFile);
      } else if (previewFromThumbnail) {
        const pseudoFile = new File([], fileName, { type: previewContentType || 'image/png' });
        setPreloadedFile(pseudoFile);
      } else {
        setPreloadedFile(null);
      }
      
      // toast({ title: 'File loaded', description: 'File content loaded successfully.', duration: 3000 });
    } catch (error) {
      console.error('Error loading file preview:', error);
      // toast({ title: 'Failed to load file', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive', duration: 3000 });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load text processed file preview and output (for already processed files)
  const loadTextProcessedFilePreview = async (fileId: string, fileName: string, fileThumbnail?: string | null) => {
    setIsLoadingPreloadedFile(true);
    // Clear previous results immediately to avoid showing stale data
    setTestResults('');
    setTestDocument('');
    setHasTextProcessingOutput(false);
    console.log('='.repeat(80));
    console.log('📂 LOAD TEXT PROCESSED FILE - Starting');
    console.log('  fileId:', fileId);
    console.log('  fileName:', fileName);
    console.log('='.repeat(80));
    
    try {
      // Get selected parser and text processing profile names
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      console.log('  selectedParser:', selectedParser?.name || 'NOT SELECTED');
      console.log('  selectedTextProcessingProfile:', selectedTextProcessingProfile || 'NOT SELECTED');
      
      if (!selectedParser || !selectedTextProcessingProfile) {
        throw new Error('Parser and Text Processing profiles must be selected');
      }

      // Fetch the text processing output with step=textprocessing
      const encodedFileId = encodeURIComponent(fileId);
      const encodedParserName = encodeURIComponent(selectedParser.name);
      const encodedTextProcName = encodeURIComponent(selectedTextProcessingProfile);
      const encodedDatasetName = encodeURIComponent(selectedDataset || '');
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=textprocessing&parser_profile=${encodedParserName}&textprocessing_profile=${encodedTextProcName}&profile_name=${encodedTextProcName}&dataset_name=${encodedDatasetName}&include_output=true`
      );
      console.log('Loading text processed file from:', url);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      console.log('  Response status:', response.status);
      
      if (!response.ok) {
        throw new Error(`Failed to load text processed file: ${response.status}`);
      }

      const result = await response.json();
      console.log('✅ Text processed file data loaded');
      console.log('  Result keys:', Object.keys(result));
      console.log('  Full result preview:', JSON.stringify(result, null, 2).substring(0, 1000));
      
      // Helper functions (same as loadPreloadedFilePreview)
      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (value.startsWith('data:') || value.startsWith('http') || value.startsWith('blob:')) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith('.pdf')) return 'application/pdf';
        if (lowerName.endsWith('.png')) return 'image/png';
        if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
        if (lowerName.endsWith('.gif')) return 'image/gif';
        if (lowerName.endsWith('.webp')) return 'image/webp';
        if (lowerName.endsWith('.bmp')) return 'image/bmp';
        if (lowerName.endsWith('.txt')) return 'text/plain';
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith('data:')) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      // Set file preview (same logic as loadPreloadedFilePreview)
      const previewFromThumbnail = normalizePreviewUrl(result.thumbnail) || normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString = typeof fileContentRaw === 'string' ? fileContentRaw : null;
      const resolvedContentType =
        result.content_type ||
        result.contentType ||
        result.content?.content_type ||
        result.content?.contentType ||
        result.mime_type ||
        result.file?.content_type ||
        contentTypeFromDataUrl(fileContentString) ||
        contentTypeFromDataUrl(previewFromThumbnail) ||
        inferMimeType(fileName) ||
        'application/octet-stream';

      const previewContentType = contentTypeFromDataUrl(previewFromThumbnail) || (previewFromThumbnail ? 'image/png' : null);

      let previewSet = false;
      if (fileContentString) {
        // Convert base64 file_content to blob URL for PDF/image preview
        try {
          const base64Data = fileContentString.startsWith('data:')
            ? fileContentString.split(',')[1]
            : fileContentString;
          if (base64Data) {
            const binaryString = atob(base64Data);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: resolvedContentType });
            const blobUrl = URL.createObjectURL(blob);
            setPreloadedFilePreview(blobUrl);
            previewSet = true;
          }
        } catch (error) {
          console.error('❌ Failed to convert base64 to blob:', error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }

      // Create pseudo file for DocumentViewer
      if (fileContentString) {
        const pseudoFile = new File([], fileName, { type: resolvedContentType });
        setPreloadedFile(pseudoFile);
      } else if (previewFromThumbnail) {
        const pseudoFile = new File([], fileName, { type: previewContentType || 'image/png' });
        setPreloadedFile(pseudoFile);
      } else {
        setPreloadedFile(null);
      }

      // Extract text processing output and set to testResults
      console.log('='.repeat(80));
      console.log('EXTRACTING TEXT PROCESSING OUTPUT');
      console.log('='.repeat(80));
      console.log('Full API result:', JSON.stringify(result, null, 2).substring(0, 2000));

      // The API response structure for step=textprocessing is:
      // result = {
      //   file_id, file_name, mime_type, file_content,
      //   output: {
      //     test_file_id, parser_profile, textprocessing_profile,
      //     output: <actual text processing result or null>
      //   }
      // }
      // The ACTUAL text processing result is at result.output.output
      // When nothing has been saved yet, result.output.output is null.

      // Resolve result.output (may be string or object)
      let outerOutput = result.output;
      if (typeof outerOutput === 'string') {
        try { outerOutput = JSON.parse(outerOutput); } catch { outerOutput = null; }
      }

      // The actual saved text processing output is at outerOutput.output
      let innerOutput: any = null;
      if (outerOutput && typeof outerOutput === 'object') {
        innerOutput = outerOutput.output ?? null;
        if (typeof innerOutput === 'string') {
          try { innerOutput = JSON.parse(innerOutput); } catch { /* keep as string */ }
        }
      }

      console.log('outerOutput keys:', outerOutput && typeof outerOutput === 'object' ? Object.keys(outerOutput) : String(outerOutput));
      console.log('innerOutput (actual text processing result):', innerOutput === null ? 'null' : JSON.stringify(innerOutput, null, 2).substring(0, 500));

      // Also check result.output_json as an alternative path
      let outputJsonParsed = result.output_json ?? null;
      if (typeof outputJsonParsed === 'string') {
        try { outputJsonParsed = JSON.parse(outputJsonParsed); } catch { outputJsonParsed = null; }
      }

      // Find the actual text processing result — only use innerOutput or output_json,
      // never the outer wrapper object (which contains test_file_id/parser_profile metadata,
      // not the actual text processing data).
      let textProcOutput: any = null;

      // 1. innerOutput (result.output.output) — the canonical location
      if (innerOutput !== null && innerOutput !== undefined) {
        textProcOutput = innerOutput;
        console.log('FOUND at: result.output.output');
      }

      // 2. result.output_json
      if (textProcOutput === null && outputJsonParsed !== null && outputJsonParsed !== undefined) {
        textProcOutput = outputJsonParsed;
        console.log('FOUND at: result.output_json');
      }

      // 3. Direct fields on result (runtime textprocessing returns Processed_text at root)
      if (textProcOutput === null && result.Processed_text) {
        textProcOutput = result.Processed_text;
        console.log('FOUND at: result.Processed_text');
      }
      if (textProcOutput === null && result.Processed_json) {
        textProcOutput = result.Processed_json;
        console.log('FOUND at: result.Processed_json');
      }

      console.log('Final textProcOutput:', textProcOutput !== null ? 'FOUND' : 'NULL — no saved output');

      // Only show output if there is actual content (not null / not empty)
      const isValidOutput = textProcOutput !== null &&
        textProcOutput !== undefined &&
        (
          (typeof textProcOutput === 'string' && textProcOutput.trim().length > 0) ||
          (typeof textProcOutput === 'object' && Object.keys(textProcOutput).length > 0)
        );

      if (isValidOutput) {
        const outputString = typeof textProcOutput === 'string'
          ? textProcOutput
          : JSON.stringify(textProcOutput, null, 2);
        setTestResults(outputString);
        setHasTextProcessingOutput(true);
        setIsProcessedOutputExpanded(true);
        console.log('✅ Text processing output loaded, length:', outputString.length);
      } else {
        console.log('⚠️ No text processing output found (null or empty) — leaving results empty');
        setTestResults('');
        setHasTextProcessingOutput(false);
      }

      // Also extract and load the parser output into testDocument for reference
      console.log('='.repeat(80));
      console.log('EXTRACTING PARSER OUTPUT FOR REFERENCE');
      console.log('='.repeat(80));
      
      let parserOutputArray: any[] | null = null;

      // Actual structure: result.output.output.parser_output
      // outerOutput = result.output (the wrapper object)
      // innerOutput = result.output.output (the actual saved text processing result)
      if (!parserOutputArray && innerOutput?.parser_output) {
        parserOutputArray = innerOutput.parser_output;
        console.log('FOUND parser_output at: result.output.output.parser_output');
      }
      if (!parserOutputArray && outerOutput?.parser_output) {
        parserOutputArray = outerOutput.parser_output;
        console.log('FOUND parser_output at: result.output.parser_output');
      }
      if (!parserOutputArray && result.parser_output) {
        parserOutputArray = result.parser_output;
        console.log('FOUND parser_output at: result.parser_output');
      }
      
      if (parserOutputArray) {
        if (!Array.isArray(parserOutputArray)) {
          parserOutputArray = [parserOutputArray];
        }
        const wrappedOutput = { parser_output: parserOutputArray };
        const outputText = JSON.stringify(wrappedOutput, null, 2);
        setTestDocument(outputText);
        console.log('✅ Parser output loaded for reference, length:', outputText.length);
      } else {
        console.log('⚠️ No parser_output found');
        setTestDocument('');
      }
      
      // Clear task ID since this is an already-processed file
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      
      // toast({ title: 'Text processed file loaded', description: 'File and processing results loaded successfully.', duration: 3000 });
    } catch (error) {
      console.error('Error loading text processed file:', error);
      // toast({ title: 'Failed to load file', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive', duration: 3000 });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load processed files for the selected dataset and profiles
  const loadProcessedFiles = async () => {
    if (!selectedDataset || !selectedParserProfile || !selectedTextProcessingProfile) {
      setProcessedFiles([]);
      return;
    }

    setIsLoadingProcessedFiles(true);
    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      if (!selectedParser) {
        setProcessedFiles([]);
        return;
      }

      const response = await testFilesApi.listDatasetFiles({
        step: 'textprocessing',
        parser_profile: selectedParser.name,
        textprocessing_profile: selectedTextProcessingProfile,
        dataset_name: selectedDataset,
      });

      const responseAny = response as any;
      console.log('📋 Text processed files API response:', responseAny);
      
      let filesArray: any[] = [];
      
      // Handle nested structure: text_processed_files[].files (API returns this format)
      if (Array.isArray(responseAny?.text_processed_files)) {
        // Find the matching profile entry and extract its files
        const matchingProfile = responseAny.text_processed_files.find(
          (entry: any) => entry.textprocessing_profile === selectedTextProcessingProfile
        );
        if (matchingProfile && Array.isArray(matchingProfile.files)) {
          filesArray = matchingProfile.files;
          console.log('✅ Found files in text_processed_files for profile:', selectedTextProcessingProfile);
        }
      }
      
      // Fallback: try other possible response structures
      if (filesArray.length === 0) {
        filesArray =
          (Array.isArray(responseAny?.textprocessing_files) && responseAny.textprocessing_files) ||
          (Array.isArray(responseAny?.processed_files) && responseAny.processed_files) ||
          (Array.isArray(responseAny?.files) && responseAny.files) ||
          (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
          (Array.isArray(response) && response) ||
          [];
      }

      const mappedFiles = filesArray.map((item: any) => ({
        file_id: item.file_id || item.test_file_id || item.id || '',
        file_name: item.file_name || item.fileName || item.name || '',
        thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || ''
      }));

      console.log('✅ Loaded processed files:', mappedFiles);
      setProcessedFiles(mappedFiles);
    } catch (error) {
      console.error('Error loading processed files:', error);
      setProcessedFiles([]);
    } finally {
      setIsLoadingProcessedFiles(false);
    }
  };

  // Check if profile name exists
  const loadProfileConfig = async (profileName: string) => {
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profileName)}&type=Textprocessing`);
      const response = await fetch(url, {
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error("Failed to load profile");
      }
      const data = await response.json();
      traceHttp({ method: 'GET', url, status: response.status, ok: true, response: data });
      return data;
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load profile configuration",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }
  };

  const checkProfileExists = async (name: string): Promise<boolean> => {
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.EXISTS}?name=${encodeURIComponent(name)}&type=Textprocessing`);
      const response = await fetch(url, {
        credentials: 'include',
      });
      if (!response.ok) return false;
      const data = await response.json();
      return data.exists || false;
    } catch (error) {
      console.error('Error checking profile exists:', error);
      return false;
    }
  };

  // Add profile mutation
  const addProfileMutation = useMutation({
    mutationFn: async (profileData: TextProcessingProfile) => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.ADD);
      console.log('âž• Creating text processing profile via:', url);
      console.log('ðŸ“¤ Profile data being sent:', JSON.stringify(profileData, null, 2));
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: 'include',
        body: JSON.stringify(profileData),
      });
      if (!response.ok) {
        let errorData: any = {};
        try {
          const text = await response.text();
          if (text) {
            try { errorData = JSON.parse(text); } catch { errorData = { message: text }; }
          }
        } catch { }
        // Field-addressed validation errors (HTTP 422) are attached to the error
        // so `onError` can route each message to the input that caused it. The
        // backend's wording is used verbatim — we never rewrite it.
        const fieldErrors = parseFieldErrors(errorData);
        const statusMessage = response.status === 409 ? "This profile name already exists. Please choose a different name." :
                              response.status === 400 ? 'Invalid profile configuration' :
                              response.status === 401 || response.status === 403 ? 'Not authorized' :
                              (fieldErrors.length === 1 ? fieldErrors[0].message : undefined) ||
                              errorData.message || 'Failed to create profile';
        const error = new Error(statusMessage);
        (error as any).profileName = profileData.name;
        (error as any).fieldErrors = fieldErrors;
        throw error;
      }
      return response.json();
    },
    onSuccess: () => {
      setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
      toast({
        title: "Success",
        description: "Text processing profile created successfully",
        duration: 3000,
      });
      setIsCreating(false);
      setOriginalFormData(null);
      resetForm();
      refetch();
    },
    onError: (error: any) => {
      // Attach each backend message to the input it names; anything unaddressed
      // becomes the form-level banner.
      setSaveErrors(distributeErrors(error?.fieldErrors ?? []));
      toast({
        title: "Error",
        description: `${error.message || 'Unknown error'}`,
        variant: "destructive",
        duration: 4000,
      });
    },
  });

  // Update profile mutation
  const updateProfileMutation = useMutation({
    mutationFn: async (profileData: TextProcessingProfile) => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.UPDATE);
      console.log('ðŸ”„ Updating text processing profile via:', url);
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: 'include',
        body: JSON.stringify(profileData),
      });
      if (!response.ok) {
        let errorData: any = {};
        try {
          const text = await response.text();
          if (text) {
            try { errorData = JSON.parse(text); } catch { errorData = { message: text }; }
          }
        } catch { }
        const fieldErrors = parseFieldErrors(errorData);
        const statusMessage = response.status === 409 ? "This profile name already exists. Please choose a different name." :
                              response.status === 400 ? 'Invalid profile configuration' :
                              response.status === 401 || response.status === 403 ? 'Not authorized' :
                              (fieldErrors.length === 1 ? fieldErrors[0].message : undefined) ||
                              errorData.message || 'Failed to update profile';
        const error = new Error(statusMessage);
        (error as any).profileName = profileData.name;
        (error as any).fieldErrors = fieldErrors;
        throw error;
      }
      return response.json();
    },
    onSuccess: () => {
      setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
      toast({
        title: "Success",
        description: "Text processing profile updated successfully",
        duration: 3000,
      });
      setIsCreating(false);
      setIsEditing(false);
      setEditingProfileName("");
      setOriginalFormData(null);
      resetForm();
      refetch();
    },
    onError: (error: any) => {
      const profileName = (error as any)?.profileName || editingProfileName || formData.name;
      setSaveErrors(distributeErrors(error?.fieldErrors ?? []));
      toast({
        title: "Error",
        description: `Failed to update profile "${profileName}": ${error.message || 'Unknown error'}`,
        variant: "destructive",
        duration: 4000,
      });
    },
  });

  // Delete profile mutation
  const deleteProfileMutation = useMutation({
    mutationFn: async (profileName: string) => {
      // Use query param variant and include type=Textprocessing to match external API via proxy
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.DELETE}?name=${encodeURIComponent(profileName)}&type=Textprocessing`);
      console.log('ðŸ—‘ï¸ Deleting text processing profile via:', deleteUrl);
      const response = await fetch(deleteUrl, {
        method: "DELETE",
        credentials: 'include',
      });

      if (!response.ok) {
        let errorData: any = {};
        let errorText = '';
        try {
          const responseText = await response.text();
          errorText = responseText;
          console.log('âŒ Raw error response:', responseText);
          if (responseText) {
            try { errorData = JSON.parse(responseText); } catch { errorData = { message: responseText }; }
          }
        } catch (readError) {
          console.log('âŒ Failed to read error response:', readError);
        }
        throw new Error(errorData.message || errorText || `Failed to delete: ${response.status} ${response.statusText}`);
      }

      // Some proxies/external APIs may return empty body or HTML; guard JSON parsing
      let result: any = null;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        result = await response.json();
        console.log('âœ… Textprocessing profile deleted successfully:', result);
        if (result?.status === 'error') {
          throw new Error(result.message || 'Failed to delete text processing profile');
        }
      } else {
        const text = await response.text().catch(() => '');
        console.log('â„¹ï¸ Delete response (non-JSON):', text);
      }

      return { status: 'success' };
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Profile deleted successfully",
        duration: 3000,
      });
      const deletedName = profileToDelete?.name;
      setProfileToDelete(null);
      // Bug 11 fix: Remove from cache immediately and invalidate to release name uniqueness constraint
      if (deletedName) {
        queryClient.setQueryData(["textprocessing-profiles"], (old: any) =>
          Array.isArray(old) ? old.filter((p: any) => p.name !== deletedName) : old
        );
      }
      queryClient.invalidateQueries({ queryKey: ["textprocessing-profiles"] });
      refetch();
    },
    onError: (error: any) => {
      const profileName = profileToDelete?.name || 'Profile';
      toast({
        title: "Error",
        description: `Failed to delete "${profileName}": ${error.message || 'Unknown error'}`,
        variant: "destructive",
        duration: 4000,
      });
    },
  });

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      WhitespaceRemove: false,
      RemovePageNumbers: false,
      ConvertToLowercase: false,
      PII: false,
    });
    setSelectedFilterDetail(null);
  };

  const handleCreateProfile = () => {
    const emptyData = {
      name: "",
      description: "",
      WhitespaceRemove: false,
      RemovePageNumbers: false,
      ConvertToLowercase: false,
      PII: false,
    };
    setOriginalFormData(emptyData);
    setIsCreating(true);
    setIsEditing(false);
    resetForm();
    setNameError("");
  };

  const handleEvaluateProfile = (profile: TextProcessingProfile) => {
    const profileId = profile.id ?? profile.name;
    setLocation(`/profileevaluation?textProcessingProfileId=${encodeURIComponent(profileId)}`);

  };
  const handleEditProfile = async (profile: TextProcessingProfile) => {
    const config = await loadProfileConfig(profile.name);
    if (config) {
      // Prefer new Filters structure, fallback to legacy flat fields
      const filters = config.config?.Filters || {};
      const formDataUpdate = {
        name: profile.name,
        description: config.config?.description || profile.description || "",
        // Legacy flat spellings, kept so profiles saved before the `Filters`
        // object existed still open correctly.
        WhitespaceRemove: (typeof filters.WhitespaceRemove === 'boolean' ? filters.WhitespaceRemove : config.config?.removeWhitespace) || false,
        ConvertToLowercase: (typeof filters.ConvertToLowercase === 'boolean' ? filters.ConvertToLowercase : config.config?.convertToLowercase) || false,
        RemovePageNumbers: (typeof filters.RemovePageNumbers === 'boolean' ? filters.RemovePageNumbers : config.config?.removePageNumbers) || false,
        PII: (typeof filters.PII === 'boolean' ? filters.PII : config.config?.removePII) || false,
        // Then every filter the saved config actually carries, so a filter the
        // backend has added since is hydrated without a code change here.
        ...Object.fromEntries(
          Object.entries(filters).filter(([, value]) => typeof value === 'boolean'),
        ),
      };
      setFormData(formDataUpdate);
      setOriginalFormData(formDataUpdate);
      setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
      
      // Set selectedFilterDetail to first selected filter
      const firstSelectedFilter = Object.entries(formDataUpdate).find(
        ([key, val]) => val && key !== 'name' && key !== 'description'
      );
      if (firstSelectedFilter) {
        setSelectedFilterDetail(firstSelectedFilter[0]);
      }
      
      setSelectedProfileForAnalysis(profile.name); // Load saved profile in dropdown
      setEditingProfileName(profile.name);
      setIsEditing(true);
      setIsCreating(true);
      setNameError("");
    }
  };

  const handleViewProfile = async (profile: TextProcessingProfile) => {
    const config = await loadProfileConfig(profile.name);
    if (config) {
      setViewingProfile(config);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    // Name format is checked on save/blur, not per keystroke. The name is
    // locked while editing, so only a new profile is checked.
    if (!isEditing) {
      const formatError = validateProfileName(formData.name);
      if (formatError) {
        setNameError(formatError);
        revealFieldErrors();
        return;
      }
    }

    // Clear the previous attempt's backend messages so stale errors never sit
    // next to an input the user has since corrected.
    setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);

    // Validate form
    if (!formData.name.trim()) {
      toast({
        title: "Validation Error",
        description: "Profile name is required",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Check if name exists (only for new profiles)
    if (!isEditing) {
      const exists = await checkProfileExists(formData.name);
      if (exists) {
        toast({
          title: "Profile Exists",
          description: "The profile name already exists. Please choose a different name.",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }
    }

    const profileData: TextProcessingProfile = {
      name: formData.name,
      type: "Textprocessing",
      status: "active",
      description: formData.description,
      config: {
        // Built from the schema-derived filter list rather than a hardcoded set,
        // so a filter the backend adds is saved without a change here.
        Filters: Object.fromEntries(
          filterKeys.map((key) => [key, Boolean(formData[key as keyof typeof formData])]),
        ),
        description: formData.description,
      },
    };

    console.log('ðŸ’¾ Saving profile data:', JSON.stringify(profileData, null, 2));
    console.log('ðŸ’¾ Form data state:', formData);

    if (isEditing) {
      updateProfileMutation.mutate(profileData);
    } else {
      addProfileMutation.mutate(profileData);
    }
  };

  // Show delete confirmation
  const handleDeleteClick = (profileName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setProfileToDelete({ name: profileName });
    setDeleteConfirmOpen(true);
  };

  // Actual delete after confirmation
  const handleDeleteProfile = () => {
    if (!profileToDelete) return;
    setDeleteConfirmOpen(false);
    deleteProfileMutation.mutate(profileToDelete.name);
  };

  // Check for unsaved changes
  const hasUnsavedChanges = () => {
    if (!originalFormData) return false;
    return JSON.stringify(formData) !== JSON.stringify(originalFormData);
  };

  // Handle cancel with unsaved changes check
  const handleCancelClick = () => {
    if (hasUnsavedChanges()) {
      setShowUnsavedDialog(true);
    } else {
      handleDiscardChanges();
    }
  };

  // Discard changes and reset form
  const handleDiscardChanges = () => {
    setShowUnsavedDialog(false);
    setIsCreating(false);
    setIsEditing(false);
    setEditingProfileName("");
    resetForm();
    setOriginalFormData(null);
  };

  // Process text handler - only creates task
  const processText = async () => {
    console.log('ðŸš€ processText function started');
    
    if (!testDocument.trim()) {
      console.log('âŒ No text provided');
      // toast({ title: "No text provided", description: "Please provide sample text to process.", variant: "destructive", duration: 3000 });
      return;
    }
    console.log('âœ… Text validation passed, length:', testDocument.length);

    if (!selectedProfileForAnalysis) {
      console.log('âŒ No profile selected');
      // toast({ title: "No Profile Selected", description: "Please select a profile from the dropdown before processing text.", variant: "destructive", duration: 3000 });
      return;
    }
    console.log('âœ… Profile validation passed:', selectedProfileForAnalysis);

    console.log('📄 Setting isCreatingTask to true');
    setIsCreatingTask(true);
    setTaskStatus(null);
    setTaskMessage(null);
    
    try {
      // Get the selected profile
      const selectedProfile = profiles.find((p: TextProcessingProfile) => p.name === selectedProfileForAnalysis);
      if (!selectedProfile) {
        throw new Error('Selected profile not found');
      }

      // Call the real API to create a text processing task (like Parser page)
      const apiTaskId = await createTextProcessingTask(selectedProfile);
      
      if (!apiTaskId) {
        throw new Error('Failed to create text processing task');
      }

      console.log('🎯 Real API task ID:', apiTaskId);
      setTaskId(apiTaskId);
      setTaskStatus("submitted");
      setTaskMessage("Task created. Click 'View Results' to fetch.");
      
      // toast({ title: "Task created", description: `Task ID: ${apiTaskId}. Click 'View Results' to fetch results.`, duration: 3000 });
      
    } catch (error: any) {
      console.error('❌ Error in processText:', error);
      // toast({ title: "Task Creation Failed", description: error.message || "Failed to create task. Please try again.", variant: "destructive", duration: 3000 });
    } finally {
      console.log('📄 Setting isCreatingTask to false');
      setIsCreatingTask(false);
    }
  };

  // Run analysis handler - single fetch like Parser page's runDocumentAnalysis (no polling)
  const runAnalysis = async () => {
    if (!taskId) {
      // toast({ title: "No task available", description: "Please process text first to create a task.", variant: "destructive", duration: 3000 });
      return;
    }

    setIsAnalyzing(true);
    setTestResults(JSON.stringify({ status: "fetching", message: `Fetching results for task ID: ${taskId}...` }));

    console.log('🔍 Fetching results for task ID:', taskId, 'with status:', taskStatus);

    try {
      // Single fetch to get current status (like Parser page - no polling)
      const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING.RUNTIME_STATUS}/${taskId}`);
      console.log(`🌐 Fetching results from: ${statusUrl}`);

      const statusResponse = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      if (!statusResponse.ok) {
        throw new Error(`Failed to get analysis results: ${statusResponse.status} ${statusResponse.statusText}`);
      }

      // Validate response - handle non-JSON responses gracefully
      let result: any;
      const responseText = await statusResponse.text();
      try {
        result = JSON.parse(responseText);
      } catch {
        console.error('❌ Runtime returned invalid JSON:', responseText.substring(0, 500));
        result = { status: "error", message: "Runtime returned invalid JSON response", raw_response: responseText.substring(0, 1000) };
      }

      // Normalize: ensure result is an object
      if (result === null || result === undefined) {
        result = { status: "error", message: "Empty response from runtime" };
      } else if (typeof result === 'string') {
        result = { status: "unknown", result: result };
      } else if (Array.isArray(result)) {
        result = { status: "completed", result: result };
      }

      console.log('📦 Results received:', JSON.stringify(result).substring(0, 500));

      // Update task status from the result
      const normalizedStatus = result.status || result.task_status || result.state || "unknown";
      setTaskStatus(normalizedStatus);
      if (result.message) {
        setTaskMessage(result.message);
      }

      // Display results regardless of status (like Parser page)
      setTestResults(JSON.stringify(result, null, 2));
      setHasTextProcessingOutput(normalizedStatus !== 'error');

      // Show appropriate status update
      if (normalizedStatus === 'completed' || normalizedStatus === 'success') {
        // toast({ title: "Analysis completed", description: "Text processing completed successfully.", variant: "success", duration: 3000 });
      } else if (normalizedStatus === 'failed' || normalizedStatus === 'failure' || normalizedStatus === 'error') {
        // toast({ title: "Analysis failed", description: result.error || "The text processing task failed.", variant: "destructive", duration: 3000 });
      } else if (normalizedStatus === 'pending' || normalizedStatus === 'submitted') {
        setTaskMessage("No result found yet.");
        // toast({ title: "Task status", description: `Task is currently: ${normalizedStatus}`, duration: 3000 });
      }

      console.log('✅ Results fetched successfully');
    } catch (error: any) {
      console.error('❌ Error in runAnalysis:', error);
      setTaskStatus("failed");
      setTaskMessage(error.message || "Analysis failed.");
      // toast({ title: "Analysis Failed", description: error.message || "Failed to get results.", variant: "destructive", duration: 3000 });
      setTestResults(JSON.stringify({ status: "error", message: error.message || "Analysis failed" }, null, 2));
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Extract task ID from API response (mirror Test Parser implementation)
  const extractTaskId = (data: any): string | null => {
    try {
      if (!data) return null;
      if (typeof data === 'string') return data;
      return (
        data.task_id ||
        data.taskId ||
        data.id ||
        data.TaskId ||
        data?.data?.task_id ||
        data?.data?.taskId ||
        data?.result?.task_id ||
        null
      );
    } catch {
      return null;
    }
  };

  // Create text processing task
  const createTextProcessingTask = async (profile: TextProcessingProfile): Promise<string | null> => {
    try {
      console.log('ï¿½ Starting createTextProcessingTask function');
      console.log('ðŸ“ Input parameters:', {
        profile_name: profile.name,
        text_length: testDocument.length,
        config: profile.config,
        timestamp: new Date().toISOString()
      });

      // Build input_text or layout_json depending on parsed output availability
      let textToProcess = testDocument;
      let layoutJsonToProcess = '';

      try {
        const parsed = JSON.parse(testDocument);
        console.log('📄 Parsed testDocument, keys:', typeof parsed === 'object' ? Object.keys(parsed) : 'N/A');

        if (parsed?.parser_output && Array.isArray(parsed.parser_output)) {
          layoutJsonToProcess = JSON.stringify({ parser_output: parsed.parser_output }, null, 2);
          textToProcess = '';
          console.log('✅ Using parser_output JSON wrapper for layout_json');
        } else if (Array.isArray(parsed)) {
          layoutJsonToProcess = JSON.stringify({ parser_output: parsed }, null, 2);
          textToProcess = '';
          console.log('✅ Wrapped array as parser_output for layout_json');
        } else if (typeof parsed === 'object' && parsed !== null) {
          layoutJsonToProcess = JSON.stringify(parsed, null, 2);
          textToProcess = '';
          console.log('✅ Using object JSON for layout_json');
        }
      } catch {
        // If not JSON, use as-is
        console.log('ℹ️ testDocument is not JSON, using as plain text');
      }
      
      // Build FormData payload (new API expects `input_text`/`layout_json` + `textprocessing_profile`)
      const formData = new FormData();
      formData.append('input_text', textToProcess);
      formData.append('layout_json', layoutJsonToProcess);
      formData.append('textprocessing_profile', profile.name);
      
      console.log('='.repeat(80));
      console.log('📝 SENDING TO API - FormData Parameters:');
      console.log('='.repeat(80));
      console.log('Parameter: input_text');
      console.log('  Original testDocument length:', testDocument.length, 'characters');
      console.log('  input_text length:', textToProcess.length, 'characters');
      console.log('  input_text (first 500 chars):', textToProcess.substring(0, 500));
      console.log('  input_text (last 100 chars):', textToProcess.substring(Math.max(0, textToProcess.length - 100)));
      console.log('-'.repeat(80));
      console.log('Parameter: layout_json');
      console.log('  layout_json length:', layoutJsonToProcess.length, 'characters');
      console.log('  layout_json (first 500 chars):', layoutJsonToProcess.substring(0, 500));
      console.log('  layout_json (last 100 chars):', layoutJsonToProcess.substring(Math.max(0, layoutJsonToProcess.length - 100)));
      console.log('-'.repeat(80));
      console.log('Parameter: textprocessing_profile');
      console.log('  Value:', profile.name);
      console.log('  Profile Config:', JSON.stringify(profile.config, null, 2));
      console.log('='.repeat(80));

      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEXTPROCESSING.RUNTIME_TEXTPROCESS);
      console.log('🌐 API Endpoint:', apiUrl);

      console.log('📡 Making POST request with FormData...');
      const response = await fetch(apiUrl, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      console.log('ðŸ“¥ Response received:');
      console.log('  Status:', response.status);
      console.log('  Status Text:', response.statusText);
      console.log('  Headers:', Object.fromEntries(response.headers.entries()));

      if (!response.ok) {
        console.error('âŒ Response not OK, reading error text...');
        const errorText = await response.text();
        console.error('âŒ Response error body:', errorText);
        throw new Error(`Failed to create text processing task: ${response.status} ${response.statusText} - ${errorText}`);
      }

      console.log('âœ… Response OK, parsing JSON...');
      const taskData = await response.json();
      console.log('ðŸ“¦ Task data received:', JSON.stringify(taskData, null, 2));
      
      const newTaskId = extractTaskId(taskData);
      console.log('📝 Extracted task ID:', newTaskId);
      
      if (!newTaskId) {
        console.error('❌ No task ID in response!');
        console.error('❌ Available keys:', Object.keys(taskData));
        throw new Error('No task ID returned from text processing API');
      }

      console.log('✅ Text processing task created successfully!');
      console.log('🏷️ API Task ID:', newTaskId);
      console.log('ðŸ“Š Task creation summary:', {
        task_id: newTaskId,
        profile_used: profile.name,
        text_length: testDocument.length,
        created_at: new Date().toISOString(),
        api_url: apiUrl
      });
      
      return newTaskId;

    } catch (error) {
      console.error('âŒ createTextProcessingTask ERROR:', error);
      console.error('âŒ Error type:', typeof error);
      console.error('âŒ Error name:', error instanceof Error ? error.name : 'Unknown');
      console.error('âŒ Error message:', error instanceof Error ? error.message : String(error));
      console.error('âŒ Error stack:', error instanceof Error ? error.stack : 'No stack');
      
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      return null;
    }
  };

  // Poll for text processing results
  const pollForResults = async (currentTaskId: string) => {
    console.log('ðŸ”„ Starting pollForResults for task ID:', currentTaskId);
    let attempts = 0;
    const maxAttempts = 30; // 30 attempts with 2-second intervals = 1 minute max
    
    while (attempts < maxAttempts) {
      attempts++;
      console.log(`ðŸ“Š Polling attempt ${attempts}/${maxAttempts} for task ID: ${currentTaskId}`);
      
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds between polls
      
      const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING.RUNTIME_STATUS}/${currentTaskId}`);
      console.log(`ðŸŒ Fetching status from: ${statusUrl}`);
      
      try {
        const statusResponse = await fetch(statusUrl, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });
        
        console.log(`ðŸ“¥ Status response (attempt ${attempts}):`, {
          status: statusResponse.status,
          statusText: statusResponse.statusText,
          ok: statusResponse.ok
        });
        
        if (!statusResponse.ok) {
          if (statusResponse.status === 404) {
            console.log('â³ Task not found yet (404), continuing polling...');
            continue;
          }
          const errorText = await statusResponse.text();
          console.error(`âŒ Status check failed: ${statusResponse.status} - ${errorText}`);
          throw new Error(`Failed to get processing results: ${statusResponse.status} ${statusResponse.statusText}`);
        }

        // Validate response - handle non-JSON responses gracefully
        let result: any;
        const pollResponseText = await statusResponse.text();
        try {
          result = JSON.parse(pollResponseText);
        } catch {
          console.error(`❌ Poll: Runtime returned invalid JSON (attempt ${attempts}):`, pollResponseText.substring(0, 500));
          // Continue polling — transient bad response
          continue;
        }

        // Normalize: ensure result is an object
        if (result === null || result === undefined) {
          continue;
        } else if (typeof result === 'string') {
          result = { status: "unknown", result: result };
        } else if (Array.isArray(result)) {
          result = { status: "completed", result: result };
        }

        console.log(`📦 Status result (attempt ${attempts}):`, JSON.stringify(result, null, 2).substring(0, 500));
        
        // Check if task is complete
        if (result.status === 'completed' || result.status === 'success' || result.result) {
          console.log('âœ… Task completed successfully!');
          // Extract only the result/output for display - prioritize text processing specific fields
          const textOutput = result.Processed_text || result.Processed_json || result.result || result.output || result.processed_text || result;
          setTestResults(JSON.stringify(textOutput, null, 2));
          setHasTextProcessingOutput(true);
          // toast({ title: "Processing completed", description: "Text processing completed successfully.", duration: 3000 });
          return;
        } else if (result.status === 'failed' || result.status === 'error') {
          console.error('âŒ Task failed:', result);
          throw new Error(`Processing task failed: ${result.error || 'Unknown error'}`);
        }
        
        console.log(`â³ Task still processing (status: ${result.status}), continuing...`);
      } catch (fetchError) {
        console.error(`âŒ Fetch error on attempt ${attempts}:`, fetchError);
        if (attempts === maxAttempts) {
          throw fetchError;
        }
        console.log('ðŸ”„ Retrying after error...');
      }
    }
    
    // If we reach here, polling timed out
    console.error('â° Polling timed out after', maxAttempts, 'attempts');
    throw new Error('Text processing timed out. Please try with shorter text or simpler processing options.');
  };

  // Helper function to get output preview from raw JSON
  const getOutputPreview = (raw: string | null | undefined): string => {
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw);
      // Prioritize text-processing-specific fields first, then generic result/output
      const candidates = [
        parsed?.Processed_text,
        parsed?.Processed_json,
        parsed?.processed_text,
        parsed?.processed_json,
        parsed?.textprocessing_output,
        parsed?.result,
        parsed?.output,
        parsed?.fullApiResponse?.result,
        parsed?.fullApiResponse?.output,
      ];

      const value = candidates.find((v) => v !== undefined && v !== null);
      if (value === undefined || value === null) {
        // If raw is valid JSON but none of the known keys matched,
        // return the raw content directly (it might be the output itself)
        if (typeof parsed === 'string') return parsed;
        if (typeof parsed === 'object' && parsed !== null) {
          // If the data has parser_output array, extract text from each element
          // (text processing stores results as modified parser_output elements)
          if (parsed.parser_output && Array.isArray(parsed.parser_output)) {
            const texts = parsed.parser_output
              .map((item: any) => item?.text || '')
              .filter((t: string) => t.trim().length > 0);
            if (texts.length > 0) return texts.join('\n\n');
          }
          return JSON.stringify(parsed, null, 2);
        }
        return '';
      }
      if (typeof value === 'string') return value;
      // If the value has parser_output array, extract text from each element
      if (typeof value === 'object' && value !== null && value.parser_output && Array.isArray(value.parser_output)) {
        const texts = value.parser_output
          .map((item: any) => item?.text || '')
          .filter((t: string) => t.trim().length > 0);
        if (texts.length > 0) return texts.join('\n\n');
      }
      return JSON.stringify(value, null, 2);
    } catch {
      // If not JSON, return raw text as-is (could be plain processed text)
      return raw;
    }
  };

  const renderResultValue = (value: any) => {
    if (value === null || value === undefined) {
      return <span className="text-gray-500 italic">Empty</span>;
    }

    if (typeof value === 'string') {
      if (!value.trim()) {
        return <span className="text-gray-500 italic">Empty</span>;
      }

      const isMultiline = value.includes('\n');
      if (isMultiline) {
        const firstLine = value.split('\n')[0] || '';
        const preview = firstLine.length > 120 ? `${firstLine.slice(0, 120)}...` : firstLine;
        return (
          <details className="text-sm">
            <summary className="cursor-pointer text-blue-600 hover:text-blue-800">
              {preview || 'Show full content'}
            </summary>
            <div className="mt-2 p-2 bg-gray-50 rounded border max-h-96 overflow-y-auto">
              <pre className="text-xs font-mono whitespace-pre-wrap">{value}</pre>
            </div>
          </details>
        );
      }

      return <span>{value}</span>;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        return <span className="text-gray-500 italic">Empty</span>;
      }
      return (
        <pre className="text-xs font-mono whitespace-pre-wrap">
          {JSON.stringify(value, null, 2)}
        </pre>
      );
    }

    if (typeof value === 'object') {
      const keys = Object.keys(value);
      if (keys.length === 0) {
        return <span className="text-gray-500 italic">Empty</span>;
      }
      return (
        <pre className="text-xs font-mono whitespace-pre-wrap">
          {JSON.stringify(value, null, 2)}
        </pre>
      );
    }

    return <span>{String(value)}</span>;
  };

  // Save text processing output to API
  const saveTextProcessingOutput = async (): Promise<void> => {
    console.log('='.repeat(80));
    console.log('💾 SAVE TEXT PROCESSING OUTPUT - Starting save process');
    console.log('='.repeat(80));

    if (!selectedDatasetFileId) {
      console.error('❌ Missing test_file_id');
      throw new Error('Missing test_file_id');
    }
    console.log('✅ test_file_id:', selectedDatasetFileId);

    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    if (!selectedParser) {
      console.error('❌ Missing parser_profile_name');
      throw new Error('Missing parser_profile_name');
    }
    console.log('✅ parser_profile_name:', selectedParser.name);

    if (!selectedProfileForAnalysis) {
      console.error('❌ Missing textprocessing_profile_name');
      throw new Error('Missing textprocessing_profile_name');
    }
    console.log('✅ textprocessing_profile_name:', selectedProfileForAnalysis);

    if (!testResults || !testResults.trim()) {
      console.error('❌ No results to save');
      throw new Error('No results to save');
    }
    console.log('✅ testResults available, length:', testResults.length);

    let parsed: any;
    try {
      parsed = JSON.parse(testResults);
      console.log('✅ testResults parsed successfully');
      console.log('  Parsed keys:', Object.keys(parsed));
    } catch {
      console.error('❌ Results are not valid JSON');
      throw new Error('Results are not valid JSON');
    }

    console.log('-'.repeat(80));
    console.log('🔍 Searching for output in parsed results...');

    // Priority order for text processing output
    // First check for Processed_json (the actual processed content, excluding task_id, status)
    console.log('  Checking parsed?.Processed_json:', parsed?.Processed_json ? 'FOUND' : 'null');
    console.log('  Checking parsed?.processed_json:', parsed?.processed_json ? 'FOUND' : 'null');
    console.log('  Checking parsed?.result:', parsed?.result ? 'FOUND' : 'null');
    console.log('  Checking parsed?.output:', parsed?.output ? 'FOUND' : 'null');
    console.log('  Checking parsed?.processed_text:', parsed?.processed_text ? 'FOUND' : 'null');
    console.log('  Checking parsed?.Processed_text:', (parsed as any)?.Processed_text ? 'FOUND' : 'null');
    console.log('  Checking parsed?.processedText:', (parsed as any)?.processedText ? 'FOUND' : 'null');

    let outputJsonRaw = 
      // Prefer Processed_json which contains only the actual processed content
      parsed?.Processed_json ??
      parsed?.processed_json ??
      parsed?.result ?? 
      parsed?.output ??
      parsed?.processed_text ??
      (parsed as any)?.Processed_text ??
      (parsed as any)?.processedText ??
      parsed?.result?.processed_text ??
      parsed?.output?.processed_text ??
      parsed?.fullApiResponse?.result ??
      parsed?.fullApiResponse?.output ??
      null;

    // If it's a string, try to parse it
    if (typeof outputJsonRaw === 'string') {
      try {
        outputJsonRaw = JSON.parse(outputJsonRaw);
      } catch {
        // Keep as string if not valid JSON
      }
    }

    // Fallback: if none of the specific fields matched, use the parsed object itself
    // (text processing output may be stored as {"parser_output": [...]} with modified text)
    if (outputJsonRaw === null || outputJsonRaw === undefined) {
      if (typeof parsed === 'object' && parsed !== null && Object.keys(parsed).length > 0) {
        outputJsonRaw = parsed;
        console.log('Using parsed object itself as output (fallback), keys:', Object.keys(parsed));
      }
    }

    if (outputJsonRaw === null || outputJsonRaw === undefined) {
      console.error('❌ No output found to save');
      console.error('  Full parsed object:', JSON.stringify(parsed, null, 2).substring(0, 1000));
      throw new Error('No output found to save');
    }

    console.log('✅ output found:');
    console.log('  Type:', typeof outputJsonRaw);
    console.log('  Is Array:', Array.isArray(outputJsonRaw));

    // API requires output_json to be an object {}, not an array []
    // If output is an array, wrap it in { result: [...] }
    const outputJson = Array.isArray(outputJsonRaw) 
      ? { result: outputJsonRaw }
      : (typeof outputJsonRaw === 'object' && outputJsonRaw !== null)
        ? outputJsonRaw
        : { result: outputJsonRaw };

    console.log('✅ Final output_json (wrapped for API):');
    console.log('  Keys:', Object.keys(outputJson));
    console.log('  Full output_json:', JSON.stringify(outputJson, null, 2).substring(0, 1000));

    console.log('-'.repeat(80));
    console.log('📦 SAVE PAYLOAD:');
    console.log('  test_file_id:', selectedDatasetFileId);
    console.log('  parser_profile_name:', selectedParser.name);
    console.log('  textprocessing_profile_name:', selectedProfileForAnalysis);
    console.log('  output_json keys:', Object.keys(outputJson));
    console.log('  output_json full content:', JSON.stringify(outputJson, null, 2));
    console.log('='.repeat(80));

    const saveResult = await testFilesApi.saveTextProcessingOutput({
      test_file_id: selectedDatasetFileId,
      parser_profile_name: selectedParser.name,
      textprocessing_profile_name: selectedProfileForAnalysis,
      output_json: outputJson,
    });

    console.log('✅ SAVE RESULT FROM API:', saveResult);

    // Refresh processed files list after save
    try {
      await loadProcessedFiles();
    } catch (error) {
      console.warn('⚠️ Failed to refresh processed files after save:', error);
    }

    // Ensure saved file shows up immediately in Text Processed list
    setProcessedFiles((prev) => {
      const exists = prev.some((file) => file.file_id === selectedDatasetFileId);
      if (exists) return prev;

      const fallbackFile = (datasetFiles || []).find((file) => file.file_id === selectedDatasetFileId);
      if (!fallbackFile) return prev;

      return [
        {
          file_id: fallbackFile.file_id,
          file_name: fallbackFile.file_name,
          thumbnail: fallbackFile.thumbnail,
        },
        ...prev,
      ];
    });

    console.log('✅ SAVE TEXT PROCESSING OUTPUT - Complete');
    console.log('='.repeat(80));
    setSaveMessage({ type: 'success', text: 'Results saved successfully.' });
    setTimeout(() => setSaveMessage(null), 4000);
  };

  // Download results as JSON file
  const downloadResultsJson = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = selectedDatasetFileName
      ? `textprocessing-results-${selectedDatasetFileName}-${timestamp}.json`
      : `textprocessing-results-${timestamp}.json`;

    // Extract only the result/output from the results
    let outputToSave = testResults || '';
    try {
      const parsed = JSON.parse(testResults || '{}');
      const resultOutput = parsed.result || parsed.output || parsed.processed_text || 
                          parsed.fullApiResponse?.result || parsed.fullApiResponse?.output || parsed;
      outputToSave = JSON.stringify(resultOutput, null, 2);
    } catch {
      // If parsing fails, use original testResults
    }

    const blob = new Blob([outputToSave], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    // toast({ title: 'Downloaded', description: `Results saved as ${filename}`, variant: 'success', duration: 3000 });
  };

  const sortedTpProfiles = useMemo(() => {
    const arr = Array.isArray(profiles) ? [...profiles] : [];
    return arr.sort((a, b) => {
      let cmp = 0;
      if (tpSortField === 'name') cmp = (a.name || '').localeCompare(b.name || '');
      else if (tpSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (tpSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (tpSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (tpSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (tpSortField === 'created') cmp = new Date(a.created_at || a.createdAt || 0).getTime() - new Date(b.created_at || b.createdAt || 0).getTime();
      else cmp = new Date(a.updated_at || a.updatedAt || a.created_at || a.createdAt || 0).getTime() - new Date(b.updated_at || b.updatedAt || b.created_at || b.createdAt || 0).getTime();
      return tpSortDir === 'asc' ? cmp : -cmp;
    });
  }, [profiles, tpSortField, tpSortDir]);

  const filteredProfiles = useMemo(() =>
    applyDataTableFilters(sortedTpProfiles, tpDt.state, TP_COLUMNS, getTpFieldValue)
  , [sortedTpProfiles, tpDt.state]);

  const pagedTpProfiles = useMemo(() =>
    paginateData(filteredProfiles, tpDt.state.page, tpDt.state.pageSize)
  , [filteredProfiles, tpDt.state.page, tpDt.state.pageSize]);

  const getTpUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedTpProfiles.forEach((p) => { const v = getTpFieldValue(p, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };

  const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
      case "active":
        return (
          <Badge variant="default" className="bg-green-100 text-green-800">
            <CheckCircle className="w-3 h-3 mr-1" />
            Active
          </Badge>
        );
      case "inactive":
        return (
          <Badge variant="secondary">
            <Clock className="w-3 h-3 mr-1" />
            Inactive
          </Badge>
        );
      case "error":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" />
            Error
          </Badge>
        );
      default:
        return <Badge variant="outline">{status || "Unknown"}</Badge>;
    }
  };

  return (
    <div className="p-4 space-y-4">
      {/* DB Error Banner */}
      {capabilitiesError && (
        <DatabaseErrorBanner error={capabilitiesError} onRetry={refetchCapabilities} />
      )}
      
      {activeTab === 'manage' && !isCreating && !isEditing && (
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
            <p className="text-sm text-muted-foreground">
              Manage your text processing profile configurations
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <Button onClick={handleCreateProfile} className="px-6">
              <Plus className="w-4 h-4 mr-2" />
              Create Profile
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
      )}

      {activeTab === 'manage' && (
        <div className="space-y-3">
      {/* Main Content: Inline Toggle Layout (matches Parser page pattern) */}
      <div className="relative" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
        {/* Saved Profiles Grid */}
        {!isCreating && (
        <Card>
          <CardContent className="p-6 overflow-y-auto h-full">
          {isLoading ? (
            <div className="text-center py-12">
              <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
              <p className="text-muted-foreground">Loading text processing profiles...</p>
            </div>
          ) : !hasProfiles ? (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium text-muted-foreground mb-2">
                No Text Processing Profiles Configured
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Configure your first text processing profile to enable document preprocessing
              </p>
                <Button onClick={handleCreateProfile}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Profile
                </Button>
            </div>
          ) : viewMode === 'cards' ? (
            <>
            <DataTableToolbar
                state={tpDt.state}
                columns={TP_COLUMNS}
                onGlobalSearchChange={tpDt.setGlobalSearch}
                onGlobalConditionChange={tpDt.setGlobalCondition}
                onColumnFilterChange={tpDt.setColumnFilter}
                onColumnFilterRemove={tpDt.removeColumnFilter}
                onClearAll={tpDt.clearAllFilters}
                getUniqueValues={getTpUniqueValues}
                totalFiltered={filteredProfiles.length}
                totalAll={sortedTpProfiles.length}
                searchPlaceholder="Search profiles..."
              />
              {filteredProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                          <Search className="w-12 h-12 mb-4 opacity-50" />
                          <p className="text-lg font-medium mb-2">
                            No profiles match your filters.
                          </p>
                </div>
              ) : (
            <div className="grid grid-cols-1 pt-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredProfiles.map((profile) => (
                <Card key={profile.name} className="transition-all hover:shadow-md cursor-pointer" onClick={() => handleEditProfile(profile)}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 bg-muted rounded-lg">
                        <FileText className="w-5 h-5 text-muted-foreground" />
                      </div>
                      <div className="flex-1">
                        <CardTitle className="text-base">{profile.name}</CardTitle>              
                      <CardDescription className="capitalize">
                        {profile.type.replace("-", " ")}
                      </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <div className="flex items-center justify-between mb-4">
                      <Badge variant="secondary">
                        {profile.status || "Active"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {(profile.createdAt || profile.created_at) ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : '-'}
                      </span>
                    </div>
                    
                      <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                        {profile.description || "No description"}
                      </p>
                    
                    {/* Action Buttons */}
                    <div className="flex space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditProfile(profile);
                        }}
                      >
                        <FolderOpen className="w-4 h-4 mr-1" />
                        Open
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEvaluateProfile(profile);
                        }}
                      >
                        <Play className="w-4 h-4 mr-1" />
                        Evaluate
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={(e) => handleDeleteClick(profile.name, e)}
                        disabled={deleteProfileMutation.isPending}
                      >
                        {deleteProfileMutation.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>)}
            </>
          ) : (
              <div className="flex flex-col gap-2">
              <DataTableToolbar
                state={tpDt.state}
                columns={TP_COLUMNS}
                onGlobalSearchChange={tpDt.setGlobalSearch}
                onGlobalConditionChange={tpDt.setGlobalCondition}
                onColumnFilterChange={tpDt.setColumnFilter}
                onColumnFilterRemove={tpDt.removeColumnFilter}
                onClearAll={tpDt.clearAllFilters}
                getUniqueValues={getTpUniqueValues}
                totalFiltered={filteredProfiles.length}
                totalAll={sortedTpProfiles.length}
                searchPlaceholder="Search profiles..."
              />
              {pagedTpProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                          <Search className="w-12 h-12 mb-4 opacity-50" />
                          <p className="text-lg font-medium mb-2">
                            No profiles match your filters.
                          </p>
                        </div>
              ) : (
              <div className="overflow-x-auto">
              <Table className="w-full">
                <TableHeader>
                  <TableRow>
                    {!tpDt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={tpDt.state} columns={TP_COLUMNS} onSort={handleColumnSort} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} getUniqueValues={getTpUniqueValues} />}><TpSortHeader label="Name" field="name" sortField={tpSortField} sortDir={tpSortDir} onSort={handleTpSort} /></ResizableTableHead>}
                    {!tpDt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.description} onResize={(w) => handleColumnResize('description', w)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={tpDt.state} columns={TP_COLUMNS} onSort={handleColumnSort} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} getUniqueValues={getTpUniqueValues} />}><TpSortHeader label="Description" field="description" sortField={tpSortField} sortDir={tpSortDir} onSort={handleTpSort} /></ResizableTableHead>}
                    {!tpDt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize('type', w)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={tpDt.state} columns={TP_COLUMNS} onSort={handleColumnSort} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} getUniqueValues={getTpUniqueValues} />}><TpSortHeader label="Type" field="type" sortField={tpSortField} sortDir={tpSortDir} onSort={handleTpSort} /></ResizableTableHead>}
                    {!tpDt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize('created', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={tpDt.state} columns={TP_COLUMNS} onSort={handleColumnSort} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} filterable={false} />}><TpSortHeader label="Creation Date" field="created" sortField={tpSortField} sortDir={tpSortDir} onSort={handleTpSort} /></ResizableTableHead>}
                    <ActorAttributionHeader column="created_by_name" controls={{ state: tpDt.state, columns: TP_COLUMNS, onSort: handleColumnSort, onFilterChange: tpDt.setColumnFilter, onFilterRemove: tpDt.removeColumnFilter, onToggleHidden: tpDt.toggleHiddenColumn, onShowAll: tpDt.showAllColumns, getUniqueValues: getTpUniqueValues }} />
                    {!tpDt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(w) => handleColumnResize('updated', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={tpDt.state} columns={TP_COLUMNS} onSort={handleColumnSort} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} filterable={false} />}><TpSortHeader label="Modified date" field="updated" sortField={tpSortField} sortDir={tpSortDir} onSort={handleTpSort} /></ResizableTableHead>}
                    <ActorAttributionHeader column="updated_by_name" controls={{ state: tpDt.state, columns: TP_COLUMNS, onSort: handleColumnSort, onFilterChange: tpDt.setColumnFilter, onFilterRemove: tpDt.removeColumnFilter, onToggleHidden: tpDt.toggleHiddenColumn, onShowAll: tpDt.showAllColumns, getUniqueValues: getTpUniqueValues }} />
                    <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize('action', w)} minWidth={180} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={tpDt.state} columns={TP_COLUMNS} onFilterChange={tpDt.setColumnFilter} onFilterRemove={tpDt.removeColumnFilter} onToggleHidden={tpDt.toggleHiddenColumn} onShowAll={tpDt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                  </TableRow>
                </TableHeader>
              <TableBody>
                {pagedTpProfiles.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No profiles match the current filters.</TableCell></TableRow>
                ) : pagedTpProfiles.map((profile) => (
                  <TableRow key={profile.name} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleEditProfile(profile)}>
                    {!tpDt.state.hiddenColumns.includes('name') && <TableCell><div className="flex items-center space-x-3"><div className="p-1.5 bg-muted rounded"><FileText className="w-4 h-4 text-muted-foreground" /></div><div><p className="font-medium text-gray-900">{profile.name}</p></div></div></TableCell>}
                    {!tpDt.state.hiddenColumns.includes('description') && <TableCell><p className="text-sm break-words">{profile.description || '-'}</p></TableCell>}
                    {!tpDt.state.hiddenColumns.includes('type') && <TableCell><p className="text-sm break-words">{profile.type || ''}</p></TableCell>}
                    {!tpDt.state.hiddenColumns.includes('created') && <TableCell><span className="text-sm text-muted-foreground">{(profile.createdAt || profile.created_at) ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="created_by_name" actorId={profile.created_by} actorName={profile.created_by_name} hiddenColumns={tpDt.state.hiddenColumns} />
                    {!tpDt.state.hiddenColumns.includes('updated') && <TableCell><span className="text-sm text-muted-foreground">{(profile.updatedAt || profile.updated_at) ? new Date(profile.updatedAt || profile.updated_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="updated_by_name" actorId={profile.updated_by} actorName={profile.updated_by_name} hiddenColumns={tpDt.state.hiddenColumns} />
                    <TableCell>
                      <div className="flex items-center space-x-2">
                        <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleEditProfile(profile); }}><FolderOpen className="w-4 h-4 mr-1" />Open</Button>
                        <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleEvaluateProfile(profile); }}><Play className="w-4 h-4 mr-1" />Evaluate</Button>
                        <Button variant="destructive" size="sm" onClick={(e) => handleDeleteClick(profile.name, e)} disabled={deleteProfileMutation.isPending}>
                          {deleteProfileMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
              </div>)}
              <DataTablePagination
                page={tpDt.state.page}
                pageSize={tpDt.state.pageSize}
                total={filteredProfiles.length}
                onPageChange={tpDt.setPage}
                onPageSizeChange={tpDt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
              </div>
          )}
          </CardContent>
        </Card>
        )}

        {/* Full Width Create/Edit Form */}
        {isCreating && (
          <div className="space-y-4 h-[calc(100vh-220px)]">
            {/* Header Section with Back Button and Title */}
            <div className="pb-3 border-b border-gray-200">
              {/* Back Button with Title - Matching Parser Page */}
              <div className="flex items-start gap-3 mb-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="group gap-2 pr-4 flex-shrink-0 transition-all duration-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700"
                  onClick={() => {
                    if (hasUnsavedChanges()) {
                      setShowUnsavedDialog(true);
                    } else {
                      setIsCreating(false);
                      setIsEditing(false);
                      resetForm();
                    }
                  }}
                >
                  <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
                  Back
                </Button>
                <div>
                  <h1 className="text-lg font-semibold text-gray-900">Configure Text Processing Profile</h1>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Select a text processing type and configure the required settings for document processing
                  </p>
                </div>
              </div>
            </div>

            {/* Main Form Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Form Side */}
              <div className="w-full">
                <form onSubmit={(e) => { e.preventDefault(); handleSaveProfile(e); }} className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Settings className="h-5 w-5" />
                        {isEditing ? 'Edit Text Processing Profile' : 'Create Text Processing Profile'}
                      </CardTitle>
                      <CardDescription>Select text processing types and configure the required settings</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {/* Validation messages the backend did not attach to a
                          specific field. Shown verbatim. */}
                      {saveErrors.formLevel.length > 0 && (
                        <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
                          {saveErrors.formLevel.map((err, i) => (
                            <p key={i} className="text-sm text-destructive">{err.message}</p>
                          ))}
                        </div>
                      )}

                      {/* Profile Name */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-1">
                          <Label htmlFor="profile-name">Profile Name *</Label>
                          <ProfileNameHelpTooltip />
                        </div>
                        <FieldErrorPopover error={nameError}>
                          <Input
                            id="profile-name"
                            value={formData.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData({ ...formData, name: val });
                              setNameError("");
                            }}
                            onBlur={(e) => setNameError(validateProfileName(e.target.value))}
                            placeholder="Enter a unique name for this profile"
                            disabled={isEditing}
                            required
                          />
                        </FieldErrorPopover>
                        {errorsForField(saveErrors, 'name').map((err, i) => (
                          <p key={i} className="text-xs text-destructive">{err.message}</p>
                        ))}
                      </div>

                      {/* Description */}
                      <div className="space-y-3">
                        <Label htmlFor="profile-description">Description</Label>
                        <Textarea
                          id="profile-description"
                          value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                          placeholder="Enter profile description"
                          rows={3}
                          className="bg-background"
                        />
                      </div>

                      {/* Processing Options - Multi-select */}
                      <div className="space-y-3">
                        <Label>Text Processing Types * (Multi-select)</Label>
                        
                        {/* Filter Options Grid - Side by Side 2 Columns
                            The list of filters comes from the backend's `Filters`
                            object schema (see `filterKeys`); this map supplies
                            presentation only. */}
                        <div className="grid grid-cols-2 gap-3">
                          {filterKeys.map((key) => {
                            const details = getFilterPresentation(key);
                            // The backend addresses a sub-field as `Filters.<key>`.
                            const filterErrors = errorsForField(saveErrors, `Filters.${key}`);
                            return (
                            <div
                              key={key}
                              className={`p-3 border-2 rounded-lg cursor-pointer transition-all flex flex-col gap-2 ${
                                filterErrors.length > 0
                                  ? 'border-destructive bg-destructive/5'
                                  : formData[key as keyof typeof formData]
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border bg-background hover:border-primary/50'
                              }`}
                              onClick={() => setSelectedFilterDetail(key)}
                            >
                              <div className="flex items-start gap-2">
                                <Checkbox
                                  checked={Boolean(formData[key as keyof typeof formData])}
                                  onCheckedChange={(checked) => {
                                    const newState = checked === true;
                                    setFormData((prev) => ({ ...prev, [key]: newState }));
                                    if (newState) {
                                      setSelectedFilterDetail(key);
                                    }
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-5 h-5 flex-shrink-0 mt-0.5 bg-background border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                                />
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-lg">{details.icon}</span>
                                    <span className="font-medium text-gray-900 text-sm">{details.label}</span>
                                  </div>
                                  <Badge className={`text-xs mt-1 ${details.categoryColor}`}>
                                    {details.category}
                                  </Badge>
                                </div>
                              </div>
                              <p className="text-xs text-gray-600 pl-7">{details.purpose}</p>
                              <div className="flex items-center gap-2 text-xs pl-7">
                                <span className="text-gray-600">{details.performance}</span>
                                <span className="text-gray-600">{details.quality}</span>
                              </div>
                              {/* Backend validation message, shown verbatim */}
                              {filterErrors.map((err, i) => (
                                <p key={i} className="text-xs text-destructive pl-7">{err.message}</p>
                              ))}
                            </div>
                            );
                          })}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        if (hasUnsavedChanges()) {
                          setShowUnsavedDialog(true);
                        } else {
                          handleDiscardChanges();
                        }
                      }}
                      variant="outline"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={!formData.name.trim() || !Object.entries(formData).some(([k, v]) => v && k !== 'name' && k !== 'description') || addProfileMutation.isPending || updateProfileMutation.isPending}
                    >
                      {(addProfileMutation.isPending || updateProfileMutation.isPending) ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          {isEditing ? 'Update' : 'Create'}
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </div>

              {/* Details Panel - Right Side */}
              <div className="hidden lg:flex lg:flex-col">
                {selectedFilterDetail && TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail] ? (
                  <Card>
                    <CardHeader className="py-3 px-4 border-b">
                      <CardTitle className="text-sm font-semibold text-foreground">
                        Text Processing Details
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table className="w-full">
                        <TableBody>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground w-[40%]">Type Name</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              <div className="flex items-center gap-2">
                                <span>{TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].icon}</span>
                                <span className="font-medium">{TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].label}</span>
                              </div>
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Category</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].category}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Performance</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].performance}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Quality</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm font-medium">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].quality}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Purpose</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].purpose}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Best For</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].bestFor}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Examples</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].examples}
                            </TableCell>
                          </TableRow>
                          <TableRow>
                            <TableCell className="py-2.5 px-4 text-sm text-muted-foreground align-top">How It Works</TableCell>
                            <TableCell className="py-2.5 px-4 text-sm">
                              {TEXT_PROCESSING_FILTER_DETAILS[selectedFilterDetail].howItWorks}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="flex items-center justify-center bg-muted/20 border-dashed">
                    <CardContent className="text-center py-10">
                      <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">
                        Select a text processing type to view details
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* View Profile Dialog */}
      {viewingProfile && (
        <AlertDialog open={!!viewingProfile} onOpenChange={() => setViewingProfile(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Profile Details: {viewingProfile.name}</AlertDialogTitle>
              <AlertDialogDescription>
                <div className="space-y-3 mt-4">
                  <div>
                    <strong>Status:</strong>
                    <div className="mt-1">{getStatusBadge(viewingProfile.status || "active")}</div>
                  </div>
                  <div>
                    <strong>Active Processing Options:</strong>
                    <ul className="space-y-1 mt-2">
                      {PREPROCESSING_OPTIONS.filter(
                        (opt) => viewingProfile.config?.[opt.key as keyof typeof viewingProfile.config]
                      ).map((opt) => (
                        <li key={opt.id} className="flex items-center text-sm">
                          <CheckCircle className="w-3 h-3 mr-2 text-green-600" />
                          {opt.label}
                        </li>
                      ))}
                      {PREPROCESSING_OPTIONS.filter(
                        (opt) => viewingProfile.config?.[opt.key as keyof typeof viewingProfile.config]
                      ).length === 0 && (
                        <li className="text-sm text-muted-foreground">No options selected</li>
                      )}
                    </ul>
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogAction onClick={() => setViewingProfile(null)}>Close</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        onConfirm={handleDeleteProfile}
        title="Delete Text Processing Profile"
        description="Are you sure you want to delete this text processing profile? This action cannot be undone."
        itemName={profileToDelete?.name}
        itemLabel="Profile to be deleted:"
        buttonLabel="Delete Profile"
        isDeleting={deleteProfileMutation.isPending}
      />

      {/* Unsaved Changes Dialog */}
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onOpenChange={setShowUnsavedDialog}
        onDiscard={handleDiscardChanges}
        onSave={formData.name.trim() ? () => {
          setShowUnsavedDialog(false);
          handleSaveProfile({ preventDefault: () => {} } as React.FormEvent);
        } : undefined}
        changes={[
          ...(formData.name !== (originalFormData?.name || "") ? ["Profile name"] : []),
          ...(formData.WhitespaceRemove !== (originalFormData?.WhitespaceRemove || false) ? ["Remove whitespace"] : []),
          ...(formData.ConvertToLowercase !== (originalFormData?.ConvertToLowercase || false) ? ["Convert to lowercase"] : []),
          ...(formData.RemovePageNumbers !== (originalFormData?.RemovePageNumbers || false) ? ["Remove page numbers"] : []),
          ...(formData.PII !== (originalFormData?.PII || false) ? ["PII settings"] : [])
        ]}
        isSaving={addProfileMutation.isPending || updateProfileMutation.isPending}
        isUpdating={isEditing}
        isEditMode={isEditing}
      />
        </div>
      )}

      {/* Test Text Processing Tab */}
      {false && (
          <div className="h-[calc(100vh-220px)]">
            <div className="grid grid-cols-[280px_1fr] gap-4 h-full">
              {/* <Card className="flex flex-col overflow-hidden"> */}
              <Collapsible
                open={!isDatasetSectionCollapsed}
                onOpenChange={(open) => setIsDatasetSectionCollapsed(!open)}
                className="flex flex-col gap-2.5 p-4 bg-card border border-border rounded-lg shadow-sm overflow-y-auto overflow-x-hidden min-w-0"
              >
                {/* <CardHeader className="pb-3">
                  <CardTitle className="text-base">Profile Selection</CardTitle>
                </CardHeader> */}
                <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-between mb-2"
                    >
                      <span className="text-xs font-semibold">
                        Profile Selection
                      </span>
                      {isDatasetSectionCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </Button>
                  </CollapsibleTrigger>

                {/* <CardContent className="flex-1 overflow-y-auto space-y-4"> */}
                <CollapsibleContent className="space-y-2.5"> 

                  {/* Select Dataset */}
                  <div className="space-y-1.5 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                    <Label
                      htmlFor="dataset-selection"
                      className="text-xs font-medium text-gray-700"
                    >
                      Select Dataset
                    </Label>
                    <Select
                      value={selectedDataset}
                      onValueChange={(value) => {
                        setSelectedDataset(value);
                        setSelectedDatasetFileId("");
                        setSelectedDatasetFileName("");
                        setPreloadedFile(null);
                        setPreloadedFilePreview(null);
                        setTestDocument("");
                        setTestResults("");
                        setTaskId(null);
                        setTaskStatus(null);
                        setTaskMessage(null);
                      }}
                      disabled={
                        isLoadingDatasets || 
                        // !selectedParserProfile || 
                        // !selectedTextProcessingProfile ||
                        datasets.length === 0
                      }
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue placeholder={
                          isLoadingDatasets 
                            ? "Loading..." 
                            : datasets.length === 0 
                              ? "No datasets" 
                              : "Select dataset"
                        } />
                      </SelectTrigger>
                      <SelectContent className="max-w-[260px]">
                        {datasets.length === 0 ? (
                          <SelectItem value="none" disabled>
                            <div className="flex items-center space-x-2 text-muted-foreground">
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span>No Dataset Available</span>
                            </div>
                          </SelectItem>
                        ) : (
                          datasets.map((dataset) => (
                            <SelectItem key={dataset.id} value={dataset.name}>
                              <div className="flex flex-col gap-1">
                                <span className="font-medium">
                                  {dataset.name}
                                </span>
                                {dataset.description && (
                                  <span className="text-xs text-muted-foreground">
                                    {dataset.description}
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>


                  {/* Select Parser Profile */}
                  <div className="space-y-1.5 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                    <Label
                      htmlFor="parser-profile-selection"
                      className="text-xs font-medium text-gray-700"
                    >
                      Select Parser Profile
                    </Label>
                    <Select
                      value={selectedParserProfile}
                      onValueChange={(value) => {
                        setSelectedParserProfile(value);
                        setSelectedDatasetFileId("");
                        setSelectedDatasetFileName("");
                        setPreloadedFile(null);
                        setPreloadedFilePreview(null);
                        setTestDocument("");
                        setTestResults("");
                        setTaskId(null);
                        setTaskStatus(null);
                        setTaskMessage(null);
                      }}
                      disabled={!selectedDataset || parserProfiles.length === 0}
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue placeholder={parserProfiles.length === 0 ? "No parsers" : "Select parser"} />
                      </SelectTrigger>
                      <SelectContent className="max-w-[260px]">
                        {parserProfiles.length === 0 ? (
                          <SelectItem value="none" disabled>
                            <div className="flex items-center space-x-2 text-muted-foreground">
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span>No Parser Available</span>
                            </div>
                          </SelectItem>
                        ) : (
                          parserProfiles.map((parser: any) => (
                            <SelectItem key={parser.id} value={parser.id}>
                              <div className="flex items-center gap-2 w-full overflow-hidden">
                                {[
                                  "azure-document-ai",
                                  "google-document-ai",
                                ].includes(parser.type) ? (
                                  <Cloud className="w-4 h-4 flex-shrink-0" />
                                ) : (
                                  <Cpu className="w-4 h-4 flex-shrink-0" />
                                )}
                                <span className="truncate">{parser.name}</span>
                              </div>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Select Text Processing Profile */}
                  <div className="space-y-1.5 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                    <Label
                      htmlFor="textprocessing-profile-selection"
                      className="text-xs font-medium text-gray-700"
                    >
                      Select Text Processing Profile
                    </Label>
                    <Select
                      value={selectedTextProcessingProfile}
                      onValueChange={(value) => {
                        setSelectedTextProcessingProfile(value);
                        setSelectedProfileForAnalysis(value);
                        setTestResults("");
                        setTaskId(null);
                        setTaskStatus(null);
                        setTaskMessage(null);
                      }}
                      disabled={!selectedDataset || !selectedParserProfile || profiles.length === 0}
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue placeholder={profiles.length === 0 ? "No profiles" : "Select profile"} />
                      </SelectTrigger>
                      <SelectContent className="max-w-[260px]">
                        {Array.isArray(profiles) && profiles.map((profile: TextProcessingProfile) => (
                          <SelectItem key={profile.id || profile.name} value={profile.name}>
                            <div className="flex items-center gap-2 w-full overflow-hidden">
                              <Settings className="w-4 h-4 flex-shrink-0" />
                              <span className="truncate">{profile.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Parsed Files - Collapsible Thumbnails */}
                  {selectedParserProfile && selectedDataset && datasetFiles.length > 0 && (
                    <Collapsible
                      open={!isParsedFilesSectionCollapsed}
                      onOpenChange={(open) => setIsParsedFilesSectionCollapsed(!open)}
                      className="bg-white rounded border border-gray-200/40"
                    >
                      <CollapsibleTrigger asChild>
                        <Button variant="ghost" size="sm" className="w-full justify-between p-2.5">
                          <span className="text-xs font-medium text-gray-700">
                            Parsed Files ({datasetFiles.length})
                          </span>
                          {isParsedFilesSectionCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="p-2 space-y-2 max-h-[400px] overflow-y-auto">
                        {isLoadingDatasetFiles ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                          {datasetFiles.map((file) => (
                            <button
                              key={file.file_id}
                              className={`relative group aspect-square rounded border overflow-hidden hover:border-primary transition-all ${
                                selectedDatasetFileId === file.file_id && !isTextProcessedFileSelected
                                  ? 'ring-2 ring-blue-500/40 border-blue-300 bg-blue-50/30'
                                  : 'border-gray-200 hover:shadow-sm'
                              }`}
                              onClick={() => {
                                setSelectedDatasetFileId(file.file_id);
                                setSelectedDatasetFileName(file.file_name);
                                setIsTextProcessedFileSelected(false);
                                setHasTextProcessingOutput(false);
                                loadPreloadedFilePreview(file.file_id, file.file_name, file.thumbnail);
                                setTestResults("");
                                setTaskId(null);
                                setTaskStatus(null);
                                setTaskMessage(null);
                              }}
                            >
                              {file.thumbnail ? (
                                <img
                                  src={file.thumbnail.startsWith('data:') ? file.thumbnail :
                                    file.thumbnail.startsWith('http') ? file.thumbnail :
                                      `data:image/png;base64,${file.thumbnail}`}
                                  alt={file.file_name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const parent = e.currentTarget.parentElement;
                                    if (parent) {
                                      const fallback = parent.querySelector('.fallback-icon');
                                      if (fallback) fallback.classList.remove('hidden');
                                    }
                                  }}
                                />
                              ) : null}
                              <div className={`w-full h-full flex items-center justify-center bg-gray-100 fallback-icon ${file.thumbnail ? 'hidden' : ''}`}>
                                <FileText className="w-8 h-8 text-gray-400" />
                              </div>
                              <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-[10px] p-1 truncate">
                                {file.file_name}
                              </div>
                            </button>
                          ))}
                        </div>
                        )}
                      </CollapsibleContent>
                    </Collapsible>
                  )}

                  {/* Text Processed Files - Collapsible Section */}
                  {selectedParserProfile && selectedDataset && selectedTextProcessingProfile && processedFiles.length > 0 && (
                    <Collapsible
                      open={!isTextProcessedFilesSectionCollapsed}
                      onOpenChange={(open) => setIsTextProcessedFilesSectionCollapsed(!open)}
                      className="bg-white rounded border border-green-200/60"
                    >
                      <CollapsibleTrigger asChild>
                        <Button variant="ghost" size="sm" className="w-full justify-between p-2.5">
                          <span className="text-xs font-medium text-green-700">
                            Text Processed Files ({processedFiles.length})
                          </span>
                          {isTextProcessedFilesSectionCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="p-2 space-y-2 max-h-[400px] overflow-y-auto">
                        {isLoadingProcessedFiles ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                          {processedFiles.map((file) => (
                            <button
                              key={file.file_id}
                              className={`relative group aspect-square rounded border overflow-hidden transition-all ${
                                selectedDatasetFileId === file.file_id && isTextProcessedFileSelected
                                  ? 'ring-2 ring-green-500/40 border-green-400 bg-green-50/50'
                                  : 'border-green-200 bg-green-50/30 hover:border-green-500 hover:shadow-sm'
                              }`}
                              onClick={() => {
                                setSelectedDatasetFileId(file.file_id);
                                setSelectedDatasetFileName(file.file_name);
                                setIsTextProcessedFileSelected(true);
                                loadTextProcessedFilePreview(file.file_id, file.file_name, file.thumbnail);
                              }}
                            >
                              {file.thumbnail ? (
                                <img
                                  src={file.thumbnail.startsWith('data:') ? file.thumbnail :
                                    file.thumbnail.startsWith('http') ? file.thumbnail :
                                      `data:image/png;base64,${file.thumbnail}`}
                                  alt={file.file_name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const parent = e.currentTarget.parentElement;
                                    if (parent) {
                                      const fallback = parent.querySelector('.fallback-icon');
                                      if (fallback) fallback.classList.remove('hidden');
                                    }
                                  }}
                                />
                              ) : null}
                              <div className={`w-full h-full flex items-center justify-center bg-green-100 fallback-icon ${file.thumbnail ? 'hidden' : ''}`}>
                                <CheckCircle className="w-8 h-8 text-green-600" />
                              </div>
                              <div className="absolute bottom-0 left-0 right-0 bg-green-600/80 text-white text-[10px] p-1 truncate">
                                {file.file_name}
                              </div>
                            </button>
                          ))}
                          </div>
                        )}
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                {/* </CardContent>
              </Card> */}
                </CollapsibleContent>
              </Collapsible>

              {/* Right Side: Document Preview and Result Analysis */}
              <div className="grid grid-cols-[1fr_320px] gap-4 h-full">
              {/* Left Panel: Document Preview */}
              <Card className="flex flex-col h-full overflow-hidden">
                <CardHeader className="flex-shrink-0 pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base mb-2">
                      Document Preview
                    </CardTitle>
                    {taskId && !isTextProcessedFileSelected && (
                      <div className="text-xs text-green-700 px-2 py-1 bg-green-50 rounded border border-green-200">
                        <span className="font-medium">Task ID:</span>{" "}
                        <span className="font-mono">{taskId}</span>
                      </div>
                    )}
                    {(taskStatus || taskMessage) && !isTextProcessedFileSelected && (
                      <div className="text-xs text-amber-700 px-2 py-1 bg-amber-50 rounded border border-amber-200">
                        <span className="font-medium">Status:</span>{" "}
                        <span className="font-mono">
                          {taskStatus || "Unknown"}
                        </span>
                        {taskMessage ? ` - ${taskMessage}` : ""}
                      </div>
                    )}
                    {isTextProcessedFileSelected && (
                      <div className="text-xs text-green-700 px-2 py-1 bg-green-50 rounded border border-green-200">
                        <span className="font-medium">Status:</span>{" "}
                        <span className="font-mono">Text Processed</span>
                      </div>
                    )}
                    {selectedDatasetFileName && (
                      <div className="text-xs text-blue-700 px-2 py-1 bg-blue-50 rounded border border-blue-200">
                        <span className="font-medium">File:</span>{" "}
                        <span className="font-mono truncate max-w-[200px]">{selectedDatasetFileName}</span>
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="flex-1 min-h-0 p-0">
                  {isLoadingPreloadedFile ? (
                    <div className="flex items-center justify-center h-full">
                      <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                      <span className="ml-3">Loading file preview...</span>
                    </div>
                  ) : preloadedFilePreview ? (
                    <DocumentViewer 
                      file={preloadedFile} 
                      filePreview={preloadedFilePreview}
                      preloadedFileName={selectedDatasetFileName}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full text-center p-8">
                      <div>
                        <FileText className="w-16 h-16 mx-auto mb-4 text-gray-400 opacity-50" />
                        <p className="text-lg font-medium mb-2">No document selected</p>
                        <p className="text-sm text-muted-foreground">Select a file from the Test File Load section</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Right Panel: Result Analysis */}
              <Card className="flex flex-col h-full overflow-hidden">
                <CardHeader className="flex-shrink-0 pb-3">
                  <CardTitle className="flex items-center text-base">
                    <Play className="w-4 h-4 mr-2 text-primary" />
                    Result Analysis
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Process text and view results
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 flex-1 overflow-y-auto overflow-x-hidden">
                  {/* Action Buttons */}
                  <div className="flex-shrink-0 space-y-2">
                    {(() => {
                      // Check if we have processed output
                      let hasProcessedOutput = false;
                      try {
                        if (testResults && testResults.trim()) {
                          const parsed = JSON.parse(testResults);
                          // Check for actual content - empty arrays/null don't count
                          const hasContent = (v: any) => v && (Array.isArray(v) ? v.length > 0 : true);
                          hasProcessedOutput = !!(
                            hasContent(parsed.Processed_json) ||
                            hasContent(parsed.processed_json) ||
                            hasContent(parsed.result) ||
                            hasContent(parsed.output) ||
                            hasContent(parsed.processed_text) ||
                            hasContent(parsed.parser_output) ||
                            parsed.status === 'completed' ||
                            parsed.status === 'success'
                          );
                        }
                      } catch {
                        hasProcessedOutput = false;
                      }

                      // If a text processed file is selected, only show View Full Results button
                      if (isTextProcessedFileSelected) {
                        if (hasProcessedOutput) {
                          return (
                            <Button
                              onClick={() => setResultModalOpen(true)}
                              className="w-full"
                              size="default"
                            >
                              <FileText className="w-4 h-4 mr-2" />
                              View Results
                            </Button>
                          );
                        } else {
                          // Text processed file selected but no output yet (loading or missing)
                          return (
                            <div className="text-center py-4 text-muted-foreground">
                              <p className="text-sm">Loading text processing results...</p>
                            </div>
                          );
                        }
                      }

                      if (hasProcessedOutput && !isAnalyzing && !isCreatingTask) {
                        // Results available - show View Full Results and Save Results buttons
                        return (
                          <div className="space-y-2">
                            <Button
                              onClick={() => setResultModalOpen(true)}
                              className="w-full"
                              size="default"
                            >
                              <FileText className="w-4 h-4 mr-2" />
                              View Full Results
                            </Button>
                            <Button
                              onClick={async () => {
                                try {
                                  if (selectedDatasetFileId) {
                                    await saveTextProcessingOutput();
                                    // Reload processed files after saving
                                    await loadProcessedFiles();
                                    // toast({ title: 'Results Saved', description: 'Results saved successfully.', variant: 'success', duration: 3000 });
                                  } else {
                                    downloadResultsJson();
                                    // toast({ title: 'Downloaded', description: 'Results downloaded as JSON file.', variant: 'success', duration: 3000 });
                                  }
                                } catch (err) {
                                  setSaveMessage({ type: 'error', text: 'Failed to save results. Please try again.' });
                                  setTimeout(() => setSaveMessage(null), 4000);
                                }
                              }}
                              variant="outline"
                              className="w-full"
                              size="default"
                            >
                              <Save className="w-4 h-4 mr-2" />
                              Save Results
                            </Button>
                          </div>
                        );
                      } else if (taskId && !hasProcessedOutput && !isCreatingTask) {
                        // Task created but no results yet - show View Results (matches Parser page pattern)
                        return (
                          <div className="space-y-2">
                            <Button
                              onClick={runAnalysis}
                              disabled={!taskId || !selectedProfileForAnalysis || isAnalyzing}
                              className="w-full"
                              size="default"
                            >
                              {isAnalyzing ? (
                                <>
                                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  Fetching Results...
                                </>
                              ) : (
                                <>
                                  <FileText className="w-4 h-4 mr-2" />
                                  View Results
                                </>
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              className="w-full"
                              size="default"
                              disabled={true}
                            >
                              <Save className="w-4 h-4 mr-2" />
                              Save Results
                            </Button>
                          </div>
                        );
                      } else {
                        // No task yet - show Process button (only for non-processed files)
                        // Enable when: file is selected AND text processing profile is selected AND not a text processed file
                        const canProcess = !isTextProcessedFileSelected && (!!selectedDatasetFileId || (testDocument && testDocument.trim())) && !!selectedProfileForAnalysis;
                        return (
                          <Button
                            onClick={processText}
                            disabled={!canProcess || isCreatingTask}
                            className="w-full"
                            size="default"
                          >
                            {isCreatingTask ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Creating Task...
                              </>
                            ) : (
                              <>
                                <Cpu className="w-4 h-4 mr-2" />
                                Process
                              </>
                            )}
                          </Button>
                        );
                      }
                    })()}
                  </div>

                  {/* Save message */}
                  {saveMessageState.text && (
                    <div className={`p-2.5 rounded border text-sm ${
                      saveMessageState.type === 'success'
                        ? 'bg-green-50 border-green-200 text-green-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}>
                      {saveMessageState.text}
                    </div>
                  )}

                  {/* Text Processing Output - collapsible */}
                  {testResults && (!isTextProcessedFileSelected || hasTextProcessingOutput) && (
                    <Collapsible
                      open={isProcessedOutputExpanded}
                      onOpenChange={setIsProcessedOutputExpanded}
                      className="space-y-2"
                    >
                      <CollapsibleTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full justify-between p-2 h-auto hover:bg-blue-50"
                        >
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-blue-600" />
                            <span className="text-sm font-medium text-blue-600">Text Processing Output</span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isProcessedOutputExpanded ? 'rotate-180' : ''}`}
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div
                          className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-3 max-h-[300px] overflow-auto cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
                          onClick={() => setResultModalOpen(true)}
                          title="Click to view in popup"
                        >
                          <pre className="text-xs whitespace-pre-wrap font-mono text-blue-900 dark:text-blue-100">
                            {getOutputPreview(testResults) || '[]'}
                          </pre>
                          <p className="text-xs text-blue-600 dark:text-blue-400 text-center mt-2 opacity-70">Click to view full results</p>
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  )}

                  {/* Parsed Output Section - Shows parser_output from saved parser results */}
                  {selectedDatasetFileId && (
                    <Collapsible
                      open={isParsedOutputExpanded}
                      onOpenChange={setIsParsedOutputExpanded}
                      className="space-y-2"
                    >
                      <CollapsibleTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full justify-between p-2 h-auto hover:bg-green-50"
                        >
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-green-600" />
                            <span className="text-sm font-medium text-green-600">Parsed Output (parser_output)</span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isParsedOutputExpanded ? 'rotate-180' : ''}`}
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div 
                          className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-3 max-h-[300px] overflow-auto cursor-pointer hover:bg-green-100 dark:hover:bg-green-900 transition-colors"
                          onClick={() => {
                            if (testDocument && testDocument.trim()) {
                              setOutputModalContent(testDocument);
                              setOutputModalTitle('Parsed Output (parser_output)');
                              setOutputModalOpen(true);
                            }
                          }}
                          title="Click to view in popup"
                        >
                          {testDocument && testDocument.trim() ? (
                            <pre className="text-xs whitespace-pre-wrap break-words text-green-900 dark:text-green-100 font-mono">
                              {testDocument}
                            </pre>
                          ) : (
                            <div className="text-center py-4 text-muted-foreground">
                              <p className="text-sm">No parser_output found for this file.</p>
                              <p className="text-xs mt-1">Parse this file in the Test Parser page first.</p>
                            </div>
                          )}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  )}

                  {!testResults && !taskId && !isTextProcessedFileSelected && (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                      <p>No results yet</p>
                      <p className="text-sm">Load a file and run processing to see results</p>
                    </div>
                  )}

                  {/* Show loading indicator when loading text processed file */}
                  {!testResults && isTextProcessedFileSelected && isLoadingPreloadedFile && (
                    <div className="text-center py-12 text-muted-foreground">
                      <Loader2 className="w-16 h-16 mx-auto mb-4 animate-spin opacity-50" />
                      <p>Loading text processing results...</p>
                      <p className="text-sm">Please wait while we fetch the saved output</p>
                    </div>
                  )}

                  {/* Show message when text processed file is selected but no results loaded yet */}
                  {!testResults && isTextProcessedFileSelected && !isLoadingPreloadedFile && (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                      <p>No text processing output found</p>
                      <p className="text-sm">The saved results may be empty or in an unexpected format</p>
                    </div>
                  )}
                </CardContent>
              </Card>
              </div>
            </div>
          </div>
      )}

      {/* Results Modal */}
      <Dialog open={resultModalOpen} onOpenChange={(open) => { setResultModalOpen(open); if (!open) setResultView('table'); }}>
        {resultModalOpen && (
        <DialogContent className="max-w-7xl max-h-[90vh] w-[95vw] md:w-[90vw] lg:w-[85vw] p-0 gap-0 overflow-hidden [&>button]:hidden">
          <DialogHeader className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50 sticky top-0 z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                    <FileText className="w-4 h-4 text-blue-600" />
                  </div>
                  <DialogTitle className="text-lg font-semibold text-gray-900">Text Processing Results</DialogTitle>
                </div>
                <Badge variant="secondary" className="text-xs shrink-0 hidden sm:inline-flex">
                  {selectedDatasetFileName ? `File: ${selectedDatasetFileName}` : 'Processing Output'}
                </Badge>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-white rounded-lg p-1 border shadow-sm">
                  <Button
                    type="button"
                    size="sm"
                    variant={resultView === 'table' ? 'default' : 'ghost'}
                    onClick={() => setResultView('table')}
                    className="h-7 px-3 text-xs"
                  >
                    Formatted
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={resultView === 'json' ? 'default' : 'ghost'}
                    onClick={() => setResultView('json')}
                    className="h-7 px-3 text-xs"
                  >
                    Raw JSON
                  </Button>
                </div>
                <Button 
                  type="button" 
                  size="sm" 
                  variant="ghost" 
                  onClick={() => setResultModalOpen(false)}
                  className="h-8 w-8 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {/* Status info badges in modal - matching Document Preview pattern */}
            <div className="flex items-center gap-2 flex-wrap mt-1">
              {taskId && (
                <div className="text-xs text-green-700 px-1.5 py-0.5 bg-green-50 rounded border border-green-200">
                  <span className="font-medium">Task ID:</span>{" "}
                  <span className="font-mono text-xs text-green-800">{taskId}</span>
                </div>
              )}
              {taskStatus && (
                <div className="text-xs text-amber-700 px-1.5 py-0.5 bg-amber-50 rounded border border-amber-200">
                  <span className="font-medium">Status:</span>{" "}
                  <span className="font-mono">{taskStatus}</span>
                  {taskMessage ? ` - ${taskMessage}` : ""}
                </div>
              )}
              <Badge variant="secondary" className="text-xs sm:hidden self-start">
                {selectedDatasetFileName ? `File: ${selectedDatasetFileName}` : 'Processing Output'}
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-hidden bg-gray-50">
            <div className="h-[calc(90vh-140px)] overflow-auto p-6">
              {resultView === 'table' ? (
                (() => {
                  try {
                    const parsed = JSON.parse(testResults || '{}');
                    if (!parsed || typeof parsed !== 'object') {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <div className="text-sm text-gray-800 break-words">
                            {renderResultValue(parsed)}
                          </div>
                        </div>
                      );
                    }

                    if (Object.keys(parsed).length === 0) {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <div className="text-sm text-gray-500 italic">Empty</div>
                        </div>
                      );
                    }

                    return (
                      <div className="bg-white rounded-lg shadow-sm border p-6">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="bg-gradient-to-r from-blue-50 to-indigo-50">
                                <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700 w-1/3">Key</th>
                                <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700">Value</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(parsed).map(([key, value]) => (
                                <tr key={key} className="hover:bg-gray-50">
                                  <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600 bg-gray-50">{key}</td>
                                  <td className="border border-gray-300 px-4 py-2 text-gray-900 break-words">
                                    {renderResultValue(value)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  } catch {
                    return (
                      <div className="bg-white rounded-lg shadow-sm border p-6">
                        <pre className="text-sm whitespace-pre-wrap font-mono text-red-800 break-words">{testResults}</pre>
                      </div>
                    );
                  }
                })()
              ) : (
                <div className="bg-white rounded-lg shadow-sm border p-6">
                  <h3 className="font-semibold text-gray-700 mb-4 text-lg flex items-center gap-2">
                    <FileText className="w-5 h-5" />
                    Raw JSON Output
                  </h3>
                  <div className="bg-gray-900 rounded-xl p-5 border shadow-sm">
                    <pre className="text-xs font-mono text-green-400 whitespace-pre-wrap leading-relaxed break-words overflow-wrap-anywhere">
                      {testResults}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t bg-white sticky bottom-0 z-10">
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(testResults || '');
                    // toast({ title: 'Copied', description: 'Results copied to clipboard.', variant: 'success', duration: 3000 });
                  } catch (err) {
                    // toast({ title: 'Copy failed', description: 'Could not copy to clipboard.', variant: 'destructive', duration: 3000 });
                  }
                }}
                className="flex items-center gap-2 justify-center sm:w-auto"
              >
                <Download className="w-4 h-4" />
                Copy Raw JSON
              </Button>
              <Button
                type="button"
                variant="default"
                onClick={() => {
                  try {
                    downloadResultsJson();
                  } catch (err) {
                    // toast({ title: 'Download failed', description: 'Could not download results.', variant: 'destructive', duration: 3000 });
                  }
                }}
                className="flex items-center gap-2 justify-center sm:w-auto"
              >
                <Download className="w-4 h-4" />
                Download JSON
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
        )}
      </Dialog>

      {/* Output Viewing Modal - for parser_output and processed_text popup */}
      <Dialog open={outputModalOpen} onOpenChange={(open) => { setOutputModalOpen(open); if (!open) setOutputModalView('formatted'); }}>
        {outputModalOpen && (
        <DialogContent className="max-w-7xl max-h-[90vh] w-[95vw] md:w-[90vw] lg:w-[85vw] p-0 gap-0 overflow-hidden [&>button]:hidden">
          <DialogHeader className="px-6 py-4 border-b bg-gradient-to-r from-green-50 to-emerald-50 sticky top-0 z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-green-600" />
                </div>
                <DialogTitle className="text-lg font-semibold text-gray-900 truncate">
                  {outputModalTitle}
                </DialogTitle>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-white rounded-lg p-1 border shadow-sm">
                  <Button
                    type="button"
                    size="sm"
                    variant={outputModalView === 'formatted' ? 'default' : 'ghost'}
                    onClick={() => setOutputModalView('formatted')}
                    className="h-7 px-3 text-xs"
                  >
                    Formatted
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={outputModalView === 'json' ? 'default' : 'ghost'}
                    onClick={() => setOutputModalView('json')}
                    className="h-7 px-3 text-xs"
                  >
                    Raw JSON
                  </Button>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOutputModalOpen(false)}
                  className="h-8"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-hidden bg-gray-50">
            <div className="h-[calc(90vh-140px)] overflow-auto p-6">
              {outputModalView === 'formatted' ? (
                <div className="space-y-4">
                  {(() => {
                    try {
                      const parsed = JSON.parse(outputModalContent);
                      const items = parsed.parser_output || parsed.processed_text || parsed.result || (Array.isArray(parsed) ? parsed : null);
                      
                      if (Array.isArray(items)) {
                        return items.map((item: any, index: number) => (
                          <div key={index} className="bg-white rounded-lg shadow-sm border p-4">
                            <div className="font-medium text-sm text-gray-500 mb-2">Item {index + 1}</div>
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-sm">
                                <tbody>
                                  {Object.entries(item).map(([key, value]) => (
                                    <tr key={key} className="hover:bg-gray-50">
                                      <td className="border border-gray-200 px-3 py-2 font-medium text-gray-600 bg-gray-50 w-1/4">{key}</td>
                                      <td className="border border-gray-200 px-3 py-2 text-gray-900 break-words">
                                        {typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ));
                      }

                      if (typeof parsed === 'object' && parsed !== null) {
                        return (
                          <div className="bg-white rounded-lg shadow-sm border p-4">
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-sm">
                                <thead>
                                  <tr className="bg-gradient-to-r from-green-50 to-emerald-50">
                                    <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700 w-1/3">Key</th>
                                    <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700">Value</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {Object.entries(parsed).map(([key, value]) => (
                                    <tr key={key} className="hover:bg-gray-50">
                                      <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600 bg-gray-50">{key}</td>
                                      <td className="border border-gray-300 px-4 py-2 text-gray-900 break-words">
                                        {typeof value === 'object' ? (
                                          <pre className="text-xs whitespace-pre-wrap font-mono">{JSON.stringify(value, null, 2)}</pre>
                                        ) : String(value)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-4">
                          <pre className="text-sm whitespace-pre-wrap break-words font-mono">{outputModalContent}</pre>
                        </div>
                      );
                    } catch {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-4">
                          <pre className="text-sm whitespace-pre-wrap break-words font-mono">{outputModalContent}</pre>
                        </div>
                      );
                    }
                  })()}
                </div>
              ) : (
                <div className="bg-gray-900 rounded-xl p-5 border shadow-sm">
                  <pre className="text-xs font-mono text-green-400 whitespace-pre-wrap leading-relaxed break-words">
                    {(() => {
                      try {
                        const parsed = JSON.parse(outputModalContent);
                        return JSON.stringify(parsed, null, 2);
                      } catch {
                        return outputModalContent;
                      }
                    })()}
                  </pre>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t bg-white sticky bottom-0 z-10">
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-muted-foreground">
                {outputModalContent.length} characters
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    let downloadContent = outputModalContent;
                    try {
                      const parsed = JSON.parse(outputModalContent);
                      downloadContent = JSON.stringify(parsed, null, 2);
                    } catch {}
                    const blob = new Blob([downloadContent], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${outputModalTitle.replace(/\s+/g, '_').toLowerCase()}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download JSON
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => setOutputModalOpen(false)}
                >
                  Close
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
