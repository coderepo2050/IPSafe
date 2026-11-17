import { useState, useEffect, useMemo, useCallback } from "react";
import { useLocation } from "wouter";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActorAttributionCell, ActorAttributionHeader } from "@/components/ActorAttributionColumns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  ResizableTableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Search,
  PlusCircle,
  Trash,
  Edit,
  Plus,
  FolderOpen,
  FileText,
  Upload,
  X,
  Play,
  Settings,
  ArrowLeft,
  Grid3X3,
  List,
  Save,
  ChevronDown,
  ChevronRight,
  Cpu,
  Cloud,
  Download,
  Eye,
  CheckCircle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Lock,
} from "lucide-react";
import {
  DeleteConfirmationDialog,
  UnsavedChangesDialog,
} from "@/components/ConfirmationDialog";
import { validateProfileName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
// Headless profile work lives in ./headless/ rather than in this already-long file.
import { useProfileSaveErrors } from "@/components/profile-form";
import { errorsForField, parseFieldErrors } from "@/lib/profileErrors";
import { useEnabledChunkingStrategies } from "./headless/chunkingStrategies";
import { ChunkingSchemaFields } from "./headless/ChunkingSchemaFields";
import { traceHttp } from "@/lib/headlessTrace";
import {
  unwrapChunkingConfig,
  readChunkingNumber,
  readChunkingString,
} from "./headless/chunkingConfigMapping";
import { ProfileNameHelpTooltip } from "@/components/ui/help-tooltip";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import { useCapabilities } from "@/contexts/CapabilitiesContext";
import { DatabaseErrorBanner } from "@/components/DatabaseErrorBanner";
import { testFilesApi } from "@/services/testFilesApi";
import { DocumentViewer } from "@/components/DocumentViewer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";

interface ChunkingProfile {
  id: string;
  name: string;
  type?: string;
  chunkSize: number;
  chunkOverlap: number;
  chunkType: "token" | "character" | "sentence" | "paragraph";
  status: "active" | "inactive" | "error";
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

interface ChunkingCreateOption {
  value: string;
  label: string;
  description?: {
    Speed?: string;
    Purpose?: string;
    Best_for?: string;
    Examples?: string;
    How_it_works?: string;
  };
  queue_name?: string;
  licensing?: string;
  is_default?: boolean;
}

// Presentation only — an emoji per strategy. This is the LAST hardcoded strategy
// table on this page; it decorates the picker and never influences what is saved.
// Keys are matched through `normalizeChunkingKey`, so a backend value in any
// spelling (`fixed_characters`, `Fixed Characters`) still finds its icon, and an
// unknown strategy simply falls back to the default glyph rather than breaking.
//
// `hierarchical` / `recursive_chunking` have no worker in this deployment and are
// no longer OFFERED — the picker is built from enabled capabilities, see
// ./headless/chunkingStrategies.ts. Their icons stay so a profile saved against
// one of them before that fix still renders with something sensible.
const CHUNKING_ICON_MAP: Record<string, string> = {
  fixedcharacters: "📏",
  hierarchical: "🌳",
  pagechunking: "📄",
  recursivechunking: "🔲",
  semanticchunking: "🧠",
  sentencechunking: "✂️",
};

const normalizeChunkingKey = (value?: string | null): string => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
};

const chunkingOptionToUiType = (
  value: string,
): "token" | "character" | "sentence" | "paragraph" => {
  const key = normalizeChunkingKey(value);
  if (key === "sentencechunking") return "sentence";
  if (key === "hierarchical" || key === "recursivechunking") return "paragraph";
  return "character";
};

// DELETED: `chunkingOptionToStrategy` / `strategyToChunkingOption`.
//
// Both were hardcoded strategy tables that re-derived the strategy name instead
// of using the one the backend already gave us. `/profiles/create-options` serves
// `value` === the capability's `queue_name` (`fixed_characters`, `page_chunking`,
// `semantic_chunking`, `sentence_chunking`), the picker stores that value
// verbatim, and it is exactly what `ChunkingStrategy` must be POSTed as. The
// tables only had the opportunity to get it wrong — and did: their fixed-characters
// branch emitted `fixedcharacters`, so every profile saved with that strategy went
// to the DB with a name no capability matches.
//
// Save now sends `formData.chunkingTypeValue` unchanged; edit resolves the stored
// strategy against the fetched option list. Nothing in between.

const CHUNK_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "created_by_name", label: "Created by", filterable: true, searchable: true },
  { key: "updated_by_name", label: "Modified by", filterable: true, searchable: true },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

function getChunkFieldValue(item: ChunkingProfile, key: string): string {
  switch (key) {
    case "name": return item.name ?? "";
    case "description": return item.description ?? "";
    case "type": return item.type ?? "";
    case "created_by_name": return item.created_by_name ?? "";
    case "updated_by_name": return item.updated_by_name ?? "";
    default: return "";
  }
}

type ChunkSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type ChunkSortDir = 'asc' | 'desc';

function ChunkSortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: ChunkSortField;
  sortField: ChunkSortField;
  sortDir: ChunkSortDir;
  onSort: (field: ChunkSortField) => void;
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

export default function ChunkingPage() {
  const [, setLocation] = useLocation();
  const activeTab = "manage" as const;
  const [viewMode, setViewMode] = useState<"cards" | "list">("list");
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [originalProfileName, setOriginalProfileName] = useState<string>("");
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    chunkSize: 500,
    chunkOverlap: 50,
    chunkType: "character" as "token" | "character" | "sentence" | "paragraph",
    chunkingTypeValue: "",
    embeddingProvider: "",
    embeddingModel: "",
    connectionProfile: "",
  });
  const [originalFormData, setOriginalFormData] = useState<any>(null);

  // Embedding configuration states
  const [embeddingModels, setEmbeddingModels] = useState<any[]>([]);
  const [connectionProfiles, setConnectionProfiles] = useState<any[]>([]);
  const [isLoadingEmbeddingModels, setIsLoadingEmbeddingModels] = useState(false);
  const [isLoadingConnectionProfiles, setIsLoadingConnectionProfiles] = useState(false);

  // Confirmation dialog states
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [profileToDelete, setProfileToDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Validation error states
  const [nameError, setNameError] = useState("");

  // Analysis states (sample text only, follow Textprocessing pattern)
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [selectedProfileForAnalysis, setSelectedProfileForAnalysis] =
    useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);
  const [taskMessage, setTaskMessage] = useState<string | null>(null);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultView, setResultView] = useState<"table" | "json">("table");
  const [processingStatus, setProcessingStatus] = useState<string>("");
  const [isChunkingOutputExpanded, setIsChunkingOutputExpanded] =
    useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Output viewing modal state (for viewing parser_output or processed_text)
  const [outputModalOpen, setOutputModalOpen] = useState(false);
  const [outputModalContent, setOutputModalContent] = useState<string>("");
  const [outputModalTitle, setOutputModalTitle] = useState<string>("Output");
  const [outputView, setOutputView] = useState<"table" | "json">("table");

  // Parser, Text Processing profile selection and dataset states
  const [selectedParserProfile, setSelectedParserProfile] =
    useState<string>("");
  const [selectedTextProcessingProfile, setSelectedTextProcessingProfile] =
    useState<string>("");
  const [selectedChunkingProfile, setSelectedChunkingProfile] =
    useState<string>("");
  const [selectedDataset, setSelectedDataset] = useState<string>("");
  const [selectedDatasetFileId, setSelectedDatasetFileId] =
    useState<string>("");
  const [selectedDatasetFileName, setSelectedDatasetFileName] =
    useState<string>("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [preloadedFile, setPreloadedFile] = useState<File | null>(null);
  const [preloadedFilePreview, setPreloadedFilePreview] = useState<
    string | null
  >(null);
  const [isLoadingPreloadedFile, setIsLoadingPreloadedFile] = useState(false);
  const [isParsedOutputExpanded, setIsParsedOutputExpanded] = useState(false);
  const [isProcessedOutputExpanded, setIsProcessedOutputExpanded] =
    useState(false);
  const [isDatasetSectionCollapsed, setIsDatasetSectionCollapsed] =
    useState(false);
  const [isParsedFilesSectionCollapsed, setIsParsedFilesSectionCollapsed] =
    useState(false);
  const [
    isTextProcessedFilesSectionCollapsed,
    setIsTextProcessedFilesSectionCollapsed,
  ] = useState(false);
  const [isChunkedFilesSectionCollapsed, setIsChunkedFilesSectionCollapsed] =
    useState(false);
  const [parsedFiles, setParsedFiles] = useState<any[]>([]);
  const [isLoadingParsedFiles, setIsLoadingParsedFiles] = useState(false);
  const [textProcessedFiles, setTextProcessedFiles] = useState<any[]>([]);
  const [isLoadingTextProcessedFiles, setIsLoadingTextProcessedFiles] =
    useState(false);
  const [chunkedFiles, setChunkedFiles] = useState<any[]>([]);
  const [isLoadingChunkedFiles, setIsLoadingChunkedFiles] = useState(false);
  const [isParsedFileSelected, setIsParsedFileSelected] = useState(false);
  const [isTextProcessedFileSelected, setIsTextProcessedFileSelected] =
    useState(false);
  const [isChunkedFileSelected, setIsChunkedFileSelected] = useState(false);

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    type: 300,
    description: 300,
    created: 150,
    updated: 150,
    action: 200,
  });

  const handleColumnResize = useCallback(
    (column: keyof typeof columnWidths, width: number) => {
      setColumnWidths((prev) => ({ ...prev, [column]: width }));
    },
    [],
  );

  const [chunkSortField, setChunkSortField] = useState<ChunkSortField>('updated');
  const [chunkSortDir, setChunkSortDir] = useState<ChunkSortDir>('desc');

  const handleChunkSort = useCallback((field: ChunkSortField) => {
    if (chunkSortField === field) {
      setChunkSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setChunkSortField(field);
      setChunkSortDir('desc');
    }
  }, [chunkSortField]);

  const chunkDt = useDataTable(10);
  const hasSearch = chunkDt.state.globalSearch.trim().length > 0;

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleChunkSort(key as ChunkSortField);
    chunkDt.setSort(key, dir);
  }, [handleChunkSort, chunkDt.setSort]);


  const { toast } = useToast();
  const queryClient = useQueryClient();
  const saveMessageState = saveMessage ?? { type: 'success' as const, text: '' };

  // Load capabilities from context
  const {
    chunkingCapabilities,
    isLoading: capabilitiesLoading,
    error: capabilitiesError,
    refetch: refetchCapabilities,
  } = useCapabilities();

  const {
    data: chunkingCreateOptions = [],
    isLoading: isLoadingChunkingCreateOptions,
  } = useQuery<ChunkingCreateOption[]>({
    queryKey: ["chunking-create-options"],
    queryFn: async () => {
      const url =
        buildApiUrl(API_CONFIG.ENDPOINTS.PROFILES.CREATE_OPTIONS) +
        "?profile_type=chunking";
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch chunking options: ${response.status}`);
      }
      const data = await response.json();
      return Array.isArray(data?.options) ? data.options : [];
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Only offer strategies this deployment actually has a worker for.
  // `hierarchical` and `recursive_chunking` used to be offered with no worker
  // behind them: the profile saved fine and the pipeline then hung silently.
  // Nothing is hardcoded — the list follows whatever the backend reports as
  // enabled. See ./headless/chunkingStrategies.ts.
  const {
    options: availableChunkingOptions,
    withheld: withheldChunkingOptions,
  } = useEnabledChunkingStrategies(chunkingCreateOptions, chunkingCapabilities);

  // Backend validation messages (FE-1), rendered verbatim next to the field named.
  const saveErrors = useProfileSaveErrors();

  // Values for the fields the selected strategy declares that this page does
  // not hand-build (e.g. SentencesPerChunk, ExcludeFurniture). Rendered by
  // ./headless/ChunkingSchemaFields.tsx and merged into the saved config.
  const [strategyExtras, setStrategyExtras] = useState<Record<string, unknown>>({});

  const getEnrichedChunkingOption = (option: ChunkingCreateOption) => {
    const desc = option.description || {};
    const optionKey = normalizeChunkingKey(option.value);
    return {
      ...option,
      icon: CHUNKING_ICON_MAP[optionKey] || "🧩",
      speed: desc.Speed || "�",
      purpose: desc.Purpose || "�",
      bestFor: desc.Best_for || "�",
      examples: desc.Examples || "�",
      howItWorks: desc.How_it_works || "�",
    };
  };

  // Looked up across ALL options, not just the available ones, so opening an
  // existing profile that was saved against a now-retired strategy still shows
  // what it was set to rather than rendering blank.
  const selectedChunkingCreateOption = chunkingCreateOptions.find(
    (option) => option.value === formData.chunkingTypeValue,
  );
  const enrichedSelectedChunkingOption = selectedChunkingCreateOption
    ? getEnrichedChunkingOption(selectedChunkingCreateOption)
    : null;

  // Fetch embedding models when connection profile changes
  useEffect(() => {
    const fetchEmbeddingModels = async () => {
      if (!formData.connectionProfile) {
        setEmbeddingModels([]);
        setFormData((prev) => ({ ...prev, embeddingProvider: "", embeddingModel: "" }));
        return;
      }

      // Auto-populate provider from selected connection profile's connection_type
      const selectedProfile = connectionProfiles.find((p: any) => p.name === formData.connectionProfile);
      if (selectedProfile?.connection_type) {
        setFormData((prev) => ({
          ...prev,
          embeddingProvider: selectedProfile.connection_type,
          embeddingModel: prev.embeddingModel,
        }));
      }

      setIsLoadingEmbeddingModels(true);
      try {
        const url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.RBAC.CONNECTION_PROFILE_MODELS}/${encodeURIComponent(formData.connectionProfile)}/models`,
        );
        const response = await fetch(url, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
        });

        if (!response.ok) throw new Error(`Failed to fetch models: ${response.status}`);

        const data = await response.json();
        const models = data.models || [];
        setEmbeddingModels(models);
        if (models.length > 0 && !formData.embeddingModel) {
          setFormData((prev) => ({ ...prev, embeddingModel: models[0].model_id || models[0].model_name || "" }));
        }
      } catch (error) {
        console.error("Error fetching embedding models:", error);
        setEmbeddingModels([]);
      } finally {
        setIsLoadingEmbeddingModels(false);
      }
    };

    fetchEmbeddingModels();
  }, [formData.connectionProfile, connectionProfiles]);

  // Fetch connection profiles
  useEffect(() => {
    const fetchConnectionProfiles = async () => {
      setIsLoadingConnectionProfiles(true);
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RBAC.LIST_CONNECTION_PROFILES}?category=embedding`);
        const response = await fetch(url, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
        });

        if (!response.ok) throw new Error(`Failed to fetch connections: ${response.status}`);

        const data = await response.json();
        setConnectionProfiles(data.items || []);
      } catch (error) {
        console.error("? Error fetching connection profiles:", error);
        setConnectionProfiles([]);
      } finally {
        setIsLoadingConnectionProfiles(false);
      }
    };

    fetchConnectionProfiles();
  }, []);

  // Fetch parser profiles from API
  const { data: parserProfiles = [] } = useQuery<any[]>({
    queryKey: ["parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=Parser`,
        );
        const response = await fetch(url, { credentials: "include" });
        if (!response.ok)
          throw new Error(
            `Failed to fetch parser profiles: ${response.status}`,
          );
        const data = await response.json();
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("❌ Error fetching parser profiles:", error);
        return [];
      }
    },
  });

  // Fetch text processing profiles from API
  const { data: textProcessingProfiles = [] } = useQuery<any[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`,
        );
        const response = await fetch(url, { credentials: "include" });
        if (!response.ok)
          throw new Error(
            `Failed to fetch text processing profiles: ${response.status}`,
          );
        const data = await response.json();
        let profilesArray = data;
        if (
          data &&
          typeof data === "object" &&
          !Array.isArray(data) &&
          data.profiles
        ) {
          profilesArray = data.profiles;
        }
        return Array.isArray(profilesArray) ? profilesArray : [];
      } catch (error) {
        console.error("❌ Error fetching text processing profiles:", error);
        return [];
      }
    },
  });

  // Fetch datasets using useQuery pattern with testFilesApi
  const { data: datasets = [], isLoading: isLoadingDatasets } = useQuery<
    Array<{ id: string; name: string; description: string }>
  >({
    queryKey: ["test-datasets"],
    queryFn: async () => {
      try {
        const response = await testFilesApi.listDatasets();

        // Handle response format - follow existing pattern
        if (Array.isArray(response)) {
          return response.map((item: any) => ({
            id: item.id || item.name || "",
            name: item.name || "",
            description: item.description || "",
            created_at: item.created_at || "",
          }));
        } else if (
          response &&
          response.datasets &&
          Array.isArray(response.datasets)
        ) {
          return response.datasets.map((item: any) => ({
            id: item.id || item.name || "",
            name: item.name || "",
            description: item.description || "",
            created_at: item.created_at || "",
          }));
        } else {
          return [];
        }
      } catch (error) {
        console.error("❌ Error fetching datasets:", error);
        return [];
      }
    },
    enabled: false,
    refetchInterval: false,
  });

  // Load file preview with parsed output (matches TextProcessing pattern)
  const loadPreloadedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );
      const selectedChunking = profiles.find(
        (p: ChunkingProfile) => p.id === selectedChunkingProfile,
      );

      let url: string;

      if (selectedParser && selectedTextProc && selectedChunking) {
        // Match TextProcessing pattern: step=textprocessing&profile_name={profile_name}&include_output=true
        // For chunking, we need the text processing output, so use step=textprocessing
        url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${fileId}?step=textprocessing&profile_name=${encodeURIComponent(selectedTextProc.name)}&include_output=true`,
        );
      } else {
        url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${fileId}`,
        );
      }

      console.log("?? Loading file from:", url);

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Failed to load file: ${response.status}`);
      }

      const result = await response.json();
      console.log("? File data loaded:", result);

      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (
          value.startsWith("data:") ||
          value.startsWith("http") ||
          value.startsWith("blob:")
        ) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith(".pdf")) return "application/pdf";
        if (lowerName.endsWith(".png")) return "image/png";
        if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))
          return "image/jpeg";
        if (lowerName.endsWith(".gif")) return "image/gif";
        if (lowerName.endsWith(".webp")) return "image/webp";
        if (lowerName.endsWith(".bmp")) return "image/bmp";
        if (lowerName.endsWith(".txt")) return "text/plain";
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith("data:")) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      const previewFromThumbnail =
        normalizePreviewUrl(result.thumbnail) ||
        normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString =
        typeof fileContentRaw === "string" ? fileContentRaw : null;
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
        "application/octet-stream";

      let previewSet = false;
      if (fileContentString) {
        try {
          const base64Data = fileContentString.startsWith("data:")
            ? fileContentString.split(",")[1]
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
          console.error("? Failed to convert base64 to blob:", error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }

      // Store parsed output for chunking (text processing output) - matches TextProcessing pattern
      // Extract only parser_output from the result
      if (selectedParser && selectedTextProc && selectedChunking) {
        if (result.output) {
          // Extract parser_output if it exists, otherwise use the whole output
          let parserOutput = result.output;
          if (typeof result.output === "object" && result.output !== null) {
            // Handle nested structure: {task_id, status, parser_output: [...]}
            parserOutput = result.output.parser_output || result.output;
          }
          const outputText =
            typeof parserOutput === "string"
              ? parserOutput
              : JSON.stringify(parserOutput, null, 2);
          setTestDocument(outputText);
          setIsParsedOutputExpanded(true);
          console.log(
            "? Parser output loaded for chunking (parser_output only)",
          );
        } else if (result.content) {
          // Extract parser_output from content if it exists
          let parserOutput = result.content;
          if (typeof result.content === "object" && result.content !== null) {
            // Handle nested structure: {task_id, status, parser_output: [...]}
            parserOutput = result.content.parser_output || result.content;
          }
          setTestDocument(
            typeof parserOutput === "string"
              ? parserOutput
              : JSON.stringify(parserOutput, null, 2),
          );
          setIsParsedOutputExpanded(true);
        }
      } else {
        // For basic file loading, use file content if available
        if (result.file_content) {
          try {
            const base64Data = result.file_content;
            const binaryString = atob(base64Data);
            setTestDocument(binaryString);
          } catch (error) {
            console.error("? Failed to decode file content:", error);
          }
        }
      }

      const pseudoFile = new File([new Blob()], fileName, {
        type: resolvedContentType,
      });
      setPreloadedFile(pseudoFile);
    } catch (error) {
      console.error("? Error loading file preview:", error);
      // toast({
      //   title: "Failed to load file",
      //   description: error instanceof Error ? error.message : "Unknown error",
      //   variant: "destructive",
      //   duration: 3000,
      // });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load parsed file preview with parser output
  const loadParsedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    console.log("=".repeat(80));
    console.log("\ud83d\udcc2 LOAD PARSED FILE FOR CHUNKING - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("=".repeat(80));

    try {
      // Get selected parser profile name - this is needed to fetch the parser output
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      console.log("  selectedParser:", selectedParser?.name || "NOT SELECTED");

      let url: string;

      if (selectedParser) {
        // Fetch the PARSER output with include_output=true
        const encodedFileId = encodeURIComponent(fileId);
        const encodedProfileName = encodeURIComponent(selectedParser.name);
        const encodedDatasetName = encodeURIComponent(selectedDataset || "");
        url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=parser&profile_name=${encodedProfileName}&parser_profile=${encodedProfileName}&dataset_name=${encodedDatasetName}&include_output=true`,
        );
        console.log("Loading file with PARSER output from:", url);
      } else {
        // Fallback to basic file loading without parsed output
        url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${fileId}`,
        );
        console.log("Loading file (basic) from:", url);
      }

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      console.log("  Response status:", response.status);

      if (!response.ok) {
        throw new Error(`Failed to load file: ${response.status}`);
      }

      const result = await response.json();
      console.log("\u2705 File data loaded");
      console.log("  Result keys:", Object.keys(result));
      console.log("  Has output:", !!result.output);
      console.log("  Has output_json:", !!result.output_json);

      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (
          value.startsWith("data:") ||
          value.startsWith("http") ||
          value.startsWith("blob:")
        ) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith(".pdf")) return "application/pdf";
        if (lowerName.endsWith(".png")) return "image/png";
        if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))
          return "image/jpeg";
        if (lowerName.endsWith(".gif")) return "image/gif";
        if (lowerName.endsWith(".webp")) return "image/webp";
        if (lowerName.endsWith(".bmp")) return "image/bmp";
        if (lowerName.endsWith(".txt")) return "text/plain";
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith("data:")) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      const previewFromThumbnail =
        normalizePreviewUrl(result.thumbnail) ||
        normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString =
        typeof fileContentRaw === "string" ? fileContentRaw : null;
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
        "application/octet-stream";

      const previewContentType =
        contentTypeFromDataUrl(previewFromThumbnail) ||
        (previewFromThumbnail ? "image/png" : null);

      let previewSet = false;
      if (fileContentString) {
        // Convert base64 file_content to blob URL for PDF/image preview
        try {
          const base64Data = fileContentString.startsWith("data:")
            ? fileContentString.split(",")[1]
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
          console.error("\u274c Failed to convert base64 to blob:", error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }

      // Extract and load parser output for text processing input
      console.log("=".repeat(80));
      console.log("EXTRACTING PARSER OUTPUT FROM API RESPONSE");
      console.log("=".repeat(80));
      console.log(
        "Full result:",
        JSON.stringify(result, null, 2).substring(0, 500),
      );
      console.log("result keys:", Object.keys(result));
      if (result.output)
        console.log(
          "result.output type:",
          typeof result.output,
          "keys:",
          Object.keys(result.output || {}),
        );
      if (result.output_json)
        console.log("result.output_json type:", typeof result.output_json);

      let parserOutputFound = false;
      let parserOutputArray: any[] | null = null;

      // Parse output_json if it's a string
      let outputJsonParsed = result.output_json;
      if (typeof result.output_json === "string") {
        try {
          outputJsonParsed = JSON.parse(result.output_json);
          console.log(
            "Parsed output_json from string, keys:",
            Object.keys(outputJsonParsed || {}),
          );
        } catch {
          console.log("output_json is string but not valid JSON");
        }
      }

      // Extract the parser_output ARRAY - check ALL possible paths
      // API response structure: { test_file_id, parser_profile, output: { parser_output: [...] } }

      // Path 1: result.output.parser_output (MOST COMMON from this API)
      if (!parserOutputArray && result.output?.parser_output) {
        parserOutputArray = result.output.parser_output;
        console.log(
          "FOUND at: result.output.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 1b: result.output.output.parser_output (nested)
      if (!parserOutputArray && result.output?.output?.parser_output) {
        parserOutputArray = result.output.output.parser_output;
        console.log(
          "FOUND at: result.output.output.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 2: output_json.parser_output
      if (!parserOutputArray && outputJsonParsed?.parser_output) {
        parserOutputArray = outputJsonParsed.parser_output;
        console.log(
          "FOUND at: output_json.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 3: output_json.output.parser_output (nested)
      if (!parserOutputArray && outputJsonParsed?.output?.parser_output) {
        parserOutputArray = outputJsonParsed.output.parser_output;
        console.log(
          "FOUND at: output_json.output.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 3b: output_json.output.output.parser_output (double nested)
      if (
        !parserOutputArray &&
        outputJsonParsed?.output?.output?.parser_output
      ) {
        parserOutputArray = outputJsonParsed.output.output.parser_output;
        console.log(
          "FOUND at: output_json.output.output.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 4: result.parser_output (direct)
      if (!parserOutputArray && result.parser_output) {
        parserOutputArray = result.parser_output;
        console.log(
          "FOUND at: result.parser_output, length:",
          parserOutputArray?.length,
        );
      }
      // Path 5: result.output is direct array
      if (!parserOutputArray && Array.isArray(result.output)) {
        parserOutputArray = result.output;
        console.log(
          "FOUND at: result.output (direct array), length:",
          parserOutputArray?.length,
        );
      }
      // Path 6: output_json is direct array
      if (!parserOutputArray && Array.isArray(outputJsonParsed)) {
        parserOutputArray = outputJsonParsed;
        console.log(
          "FOUND at: output_json (direct array), length:",
          parserOutputArray?.length,
        );
      }

      if (parserOutputArray) {
        // Ensure it's an array
        if (!Array.isArray(parserOutputArray)) {
          parserOutputArray = [parserOutputArray];
        }

        console.log("parserOutputArray length:", parserOutputArray.length);

        // Always keep JSON format for input_text and display
        const wrappedOutput = { parser_output: parserOutputArray };
        const outputText = JSON.stringify(wrappedOutput, null, 2);
        console.log("Setting testDocument JSON length:", outputText.length);
        setTestDocument(outputText);
        parserOutputFound = true;
      }

      if (!parserOutputFound) {
        console.log("WARNING: No parser_output found in any path");
        setTestDocument("");
      }
      console.log("=".repeat(80));

      // Create a pseudo-file object for DocumentViewer compatibility
      if (fileContentString) {
        const pseudoFile = new File([], fileName, {
          type: resolvedContentType,
        });
        setPreloadedFile(pseudoFile);
      } else if (previewFromThumbnail) {
        const pseudoFile = new File([], fileName, {
          type: previewContentType || "image/png",
        });
        setPreloadedFile(pseudoFile);
      } else {
        setPreloadedFile(null);
      }

      // toast({
      //   title: 'File loaded',
      //   description: 'File content loaded successfully.',
      //   duration: 3000,
      // });
    } catch (error) {
      console.error("\u274c Error loading file preview:", error);
      // toast({
      //   title: 'Failed to load file',
      //   description: error instanceof Error ? error.message : 'Unknown error',
      //   variant: 'destructive',
      //   duration: 3000,
      // });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load text processed file preview with text processing output
  const loadTextProcessedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    console.log("=".repeat(80));
    console.log("?? LOAD TEXT PROCESSED FILE FOR CHUNKING - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("=".repeat(80));

    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );

      if (!selectedParser || !selectedTextProc) {
        throw new Error("Parser and text processing profiles must be selected");
      }

      // Fetch the text processing output from text processing step
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${fileId}?step=textprocessing&profile_name=${encodeURIComponent(selectedTextProc.name)}&parser_profile=${encodeURIComponent(selectedParser.name)}&textprocessing_profile=${encodeURIComponent(selectedTextProc.name)}&dataset_name=${encodeURIComponent(selectedDataset)}&include_output=true`,
      );

      console.log("Loading text processed file from:", url);

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(
          `Failed to load text processed file: ${response.status}`,
        );
      }

      const result = await response.json();
      console.log("? Text processed file data loaded");
      console.log("  Result keys:", Object.keys(result));

      // Set file preview (reuse helper functions from loadPreloadedFilePreview)
      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (
          value.startsWith("data:") ||
          value.startsWith("http") ||
          value.startsWith("blob:")
        ) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith(".pdf")) return "application/pdf";
        if (lowerName.endsWith(".png")) return "image/png";
        if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))
          return "image/jpeg";
        if (lowerName.endsWith(".gif")) return "image/gif";
        if (lowerName.endsWith(".webp")) return "image/webp";
        if (lowerName.endsWith(".bmp")) return "image/bmp";
        if (lowerName.endsWith(".txt")) return "text/plain";
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith("data:")) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      const previewFromThumbnail =
        normalizePreviewUrl(result.thumbnail) ||
        normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString =
        typeof fileContentRaw === "string" ? fileContentRaw : null;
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
        "application/octet-stream";

      let previewSet = false;
      if (fileContentString) {
        try {
          const base64Data = fileContentString.startsWith("data:")
            ? fileContentString.split(",")[1]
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
          console.error("? Failed to convert base64 to blob:", error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }

      // Create pseudo file for DocumentViewer
      if (fileContentString) {
        const pseudoFile = new File([], fileName, {
          type: resolvedContentType,
        });
        setPreloadedFile(pseudoFile);
      } else if (previewFromThumbnail) {
        const pseudoFile = new File([], fileName, {
          type: contentTypeFromDataUrl(previewFromThumbnail) || "image/png",
        });
        setPreloadedFile(pseudoFile);
      } else {
        setPreloadedFile(null);
      }

      // Extract text processing output for chunking input
      console.log("=".repeat(80));
      console.log("EXTRACTING TEXT PROCESSING OUTPUT FOR CHUNKING");
      console.log("=".repeat(80));

      // Parse output_json if it's a string
      let outputJsonParsed = result.output_json;
      if (typeof result.output_json === "string") {
        try {
          outputJsonParsed = JSON.parse(result.output_json);
        } catch {
          console.log("output_json is string but not valid JSON");
        }
      }

      // Also check result.output
      let outputParsed = result.output;
      if (typeof result.output === "string") {
        try {
          outputParsed = JSON.parse(result.output);
        } catch {
          console.log("result.output is string but not valid JSON");
        }
      }

      // Try multiple paths to find the text processing output
      let textProcOutput = null;

      if (!textProcOutput && outputJsonParsed) {
        textProcOutput = outputJsonParsed;
        console.log("FOUND at: result.output_json (parsed)");
      }
      if (!textProcOutput && outputParsed) {
        textProcOutput = outputParsed;
        console.log("FOUND at: result.output (parsed)");
      }
      if (!textProcOutput && outputParsed?.output) {
        textProcOutput = outputParsed.output;
        console.log("FOUND at: result.output.output");
      }
      if (!textProcOutput && result.Processed_json) {
        textProcOutput = result.Processed_json;
        console.log("FOUND at: result.Processed_json");
      }
      if (!textProcOutput && result.processed_json) {
        textProcOutput = result.processed_json;
        console.log("FOUND at: result.processed_json");
      }

      const isValidOutput =
        textProcOutput &&
        ((typeof textProcOutput === "string" &&
          textProcOutput.trim().length > 0) ||
          (typeof textProcOutput === "object" &&
            Object.keys(textProcOutput).length > 0));

      if (isValidOutput) {
        const outputString =
          typeof textProcOutput === "string"
            ? textProcOutput
            : JSON.stringify(textProcOutput, null, 2);
        // Set text processing output to testResults (for "Processed Text" section)
        setTestResults(outputString);
        console.log(
          "? Text processing output loaded for chunking, length:",
          outputString.length,
        );
      } else {
        console.log("?? No text processing output found");
        setTestResults("");
      }

      // Also extract and load the parser output into testDocument for reference (for "Parsed Output" section)
      console.log("=".repeat(80));
      console.log("EXTRACTING PARSER OUTPUT FOR REFERENCE");
      console.log("=".repeat(80));

      let parserOutputArray: any[] | null = null;

      // Check multiple paths for parser_output
      if (!parserOutputArray && result.output?.parser_output) {
        parserOutputArray = result.output.parser_output;
        console.log("FOUND parser_output at: result.output.parser_output");
      }
      if (!parserOutputArray && result.parser_output) {
        parserOutputArray = result.parser_output;
        console.log("FOUND parser_output at: result.parser_output");
      }
      if (!parserOutputArray && outputJsonParsed?.parser_output) {
        parserOutputArray = outputJsonParsed.parser_output;
        console.log("FOUND parser_output at: output_json.parser_output");
      }
      if (!parserOutputArray && outputParsed?.parser_output) {
        parserOutputArray = outputParsed.parser_output;
        console.log("FOUND parser_output at: output.parser_output");
      }
      if (!parserOutputArray && outputParsed?.output?.parser_output) {
        parserOutputArray = outputParsed.output.parser_output;
        console.log("FOUND parser_output at: output.output.parser_output");
      }
      if (!parserOutputArray && outputJsonParsed?.output?.parser_output) {
        parserOutputArray = outputJsonParsed.output.parser_output;
        console.log("FOUND parser_output at: output_json.output.parser_output");
      }

      if (parserOutputArray) {
        if (!Array.isArray(parserOutputArray)) {
          parserOutputArray = [parserOutputArray];
        }
        const wrappedOutput = { parser_output: parserOutputArray };
        const outputText = JSON.stringify(wrappedOutput, null, 2);
        setTestDocument(outputText);
        setIsParsedOutputExpanded(true);
        console.log(
          "? Parser output loaded for reference, length:",
          outputText.length,
        );
      } else {
        console.log("?? No parser_output found");
        setTestDocument("");
      }

      // Clear task ID since this is an already-processed file (don't clear testResults)
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);

      // toast({
      //   title: 'Text processed file loaded',
      //   description: 'File and processing results loaded successfully.',
      //   duration: 3000,
      // });
    } catch (error) {
      console.error("Error loading text processed file:", error);
      // toast({
      //   title: 'Failed to load file',
      //   description: error instanceof Error ? error.message : 'Unknown error',
      //   variant: 'destructive',
      //   duration: 3000,
      // });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load chunked file preview with chunking output
  // Follows the same pattern as loadTextProcessedFilePreview
  const loadChunkedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    console.log("=".repeat(80));
    console.log("?? LOAD CHUNKED FILE FOR CHUNKING - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("=".repeat(80));

    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );
      const selectedChunk = profiles.find(
        (p: ChunkingProfile) => p.id === selectedChunkingProfile,
      );

      if (!selectedParser || !selectedTextProc || !selectedChunk) {
        throw new Error(
          "All profiles (Parser, Text Processing, Chunking) must be selected",
        );
      }

      // Fetch the chunking output from chunking step (same pattern as loadTextProcessedFilePreview)
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${fileId}?step=chunking&profile_name=${encodeURIComponent(selectedChunk.name)}&parser_profile=${encodeURIComponent(selectedParser.name)}&textprocessing_profile=${encodeURIComponent(selectedTextProc.name)}&chunking_profile=${encodeURIComponent(selectedChunk.name)}&dataset_name=${encodeURIComponent(selectedDataset)}&include_output=true`,
      );

      console.log("Loading chunked file from:", url);

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Failed to load chunked file: ${response.status}`);
      }

      const result = await response.json();
      console.log("? Chunked file data loaded");
      console.log("  Result keys:", Object.keys(result));

      // Set file preview (same logic as loadTextProcessedFilePreview)
      const normalizePreviewUrl = (value?: string | null) => {
        if (!value) return null;
        if (
          value.startsWith("data:") ||
          value.startsWith("http") ||
          value.startsWith("blob:")
        ) {
          return value;
        }
        return `data:image/png;base64,${value}`;
      };

      const inferMimeType = (name: string) => {
        const lowerName = name.toLowerCase();
        if (lowerName.endsWith(".pdf")) return "application/pdf";
        if (lowerName.endsWith(".png")) return "image/png";
        if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))
          return "image/jpeg";
        if (lowerName.endsWith(".gif")) return "image/gif";
        if (lowerName.endsWith(".webp")) return "image/webp";
        if (lowerName.endsWith(".bmp")) return "image/bmp";
        if (lowerName.endsWith(".txt")) return "text/plain";
        return null;
      };

      const contentTypeFromDataUrl = (value?: string | null) => {
        if (!value || !value.startsWith("data:")) return null;
        const match = value.match(/^data:([^;]+);/i);
        return match?.[1] ?? null;
      };

      const previewFromThumbnail =
        normalizePreviewUrl(result.thumbnail) ||
        normalizePreviewUrl(fileThumbnail || null);
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;

      const fileContentString =
        typeof fileContentRaw === "string" ? fileContentRaw : null;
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
        "application/octet-stream";

      let previewSet = false;
      if (fileContentString) {
        try {
          const base64Data = fileContentString.startsWith("data:")
            ? fileContentString.split(",")[1]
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
          console.error("? Failed to convert base64 to blob:", error);
        }
      }

      if (!previewSet && previewFromThumbnail) {
        setPreloadedFilePreview(previewFromThumbnail);
      }

      // Create pseudo file for DocumentViewer
      if (fileContentString) {
        const pseudoFile = new File([], fileName, {
          type: resolvedContentType,
        });
        setPreloadedFile(pseudoFile);
      } else if (previewFromThumbnail) {
        const pseudoFile = new File([], fileName, {
          type: contentTypeFromDataUrl(previewFromThumbnail) || "image/png",
        });
        setPreloadedFile(pseudoFile);
      } else {
        setPreloadedFile(null);
      }

      // Extract chunking output for testResults (for "Chunking Output" section)
      console.log("=".repeat(80));
      console.log("EXTRACTING CHUNKING OUTPUT");
      console.log("=".repeat(80));

      // Parse output_json if it's a string
      let outputJsonParsed = result.output_json;
      if (typeof result.output_json === "string") {
        try {
          outputJsonParsed = JSON.parse(result.output_json);
        } catch {
          console.log("output_json is string but not valid JSON");
        }
      }

      // Also check result.output
      let outputParsed = result.output;
      if (typeof result.output === "string") {
        try {
          outputParsed = JSON.parse(result.output);
        } catch {
          console.log("result.output is string but not valid JSON");
        }
      }

      // Try multiple paths to find the chunking output (mirrors textprocessing extraction)
      // API returns: { output: { chunks: { task_id, status, num_chunks, chunks: [...] } } }
      let chunkingOutput: any = null;

      // Path 1: result.output_json (saved chunking output - highest priority)
      if (!chunkingOutput && outputJsonParsed) {
        chunkingOutput = outputJsonParsed;
        console.log(
          "FOUND at: result.output_json (parsed), keys:",
          Object.keys(outputJsonParsed || {}),
        );
      }
      // Path 2: result.output (API response format)
      if (!chunkingOutput && outputParsed) {
        chunkingOutput = outputParsed;
        console.log(
          "FOUND at: result.output (parsed), keys:",
          Object.keys(outputParsed || {}),
        );
      }
      // Path 2b: result.output.output (nested payload)
      if (!chunkingOutput && outputParsed?.output) {
        chunkingOutput = outputParsed.output;
        console.log("FOUND at: result.output.output");
      }
      // Path 3: result.output.chunks (API returns output.chunks as object with nested chunks array)
      if (!chunkingOutput && outputParsed?.chunks) {
        chunkingOutput = outputParsed.chunks;
        console.log("FOUND at: result.output.chunks");
      }
      // Path 4: result.chunking_output
      if (!chunkingOutput && result.chunking_output) {
        chunkingOutput = result.chunking_output;
        console.log("FOUND at: result.chunking_output");
      }
      // Path 5: result.chunked_output
      if (!chunkingOutput && result.chunked_output) {
        chunkingOutput = result.chunked_output;
        console.log("FOUND at: result.chunked_output");
      }
      // Path 6: result.output.chunking_output
      if (!chunkingOutput && outputParsed?.chunking_output) {
        chunkingOutput = outputParsed.chunking_output;
        console.log("FOUND at: result.output.chunking_output");
      }
      // Path 7: If output_json contains chunks
      if (!chunkingOutput && outputJsonParsed?.chunks) {
        chunkingOutput = outputJsonParsed.chunks;
        console.log("FOUND at: output_json.chunks");
      }
      // Path 8: If output_json contains nested output
      if (!chunkingOutput && outputJsonParsed?.output) {
        chunkingOutput = outputJsonParsed.output;
        console.log("FOUND at: output_json.output");
      }
      // Path 9: If output_json.output.chunks
      if (!chunkingOutput && outputJsonParsed?.output?.chunks) {
        chunkingOutput = outputJsonParsed.output.chunks;
        console.log("FOUND at: output_json.output.chunks");
      }
      // Path 10: result.chunks directly (legacy format)
      if (!chunkingOutput && result.chunks) {
        chunkingOutput = {
          chunks: result.chunks,
          num_chunks: result.num_chunks,
        };
        console.log("FOUND at: result.chunks");
      }
      // Path 11: Check if result.data contains the output (some APIs wrap in data)
      if (!chunkingOutput && result.data) {
        const dataOutput =
          result.data.output_json ||
          result.data.output ||
          result.data.chunks ||
          result.data.chunking_output ||
          result.data.chunked_output ||
          result.data;
        if (
          dataOutput &&
          typeof dataOutput === "object" &&
          Object.keys(dataOutput).length > 0
        ) {
          chunkingOutput = dataOutput;
          console.log("FOUND at: result.data, keys:", Object.keys(dataOutput));
        }
      }
      // Path 12: If result has significant keys that look like chunking data (fallback)
      if (!chunkingOutput) {
        const resultKeys = Object.keys(result);
        const hasChunkingDataKeys = [
          "chunks",
          "chunking_output",
          "chunked_output",
          "num_chunks",
          "chunk_count",
        ].some((k) => resultKeys.includes(k));
        if (hasChunkingDataKeys) {
          chunkingOutput = result;
          console.log(
            "FOUND at: result itself (contains chunking data keys)",
            resultKeys,
          );
        }
      }

      console.log(
        "Final chunkingOutput:",
        chunkingOutput ? "FOUND" : "NOT FOUND",
      );
      if (chunkingOutput) {
        console.log(
          "chunkingOutput keys:",
          typeof chunkingOutput === "object"
            ? Object.keys(chunkingOutput)
            : "N/A",
        );
        console.log(
          "chunkingOutput preview:",
          JSON.stringify(chunkingOutput, null, 2).substring(0, 500),
        );
      }

      // Validate that the output contains actual chunks data
      const hasValidChunks =
        chunkingOutput &&
        ((Array.isArray(chunkingOutput.chunks) &&
          chunkingOutput.chunks.length > 0) ||
          (typeof chunkingOutput === "object" &&
            Object.keys(chunkingOutput).length > 0 &&
            !chunkingOutput.parser_output));

      if (hasValidChunks) {
        const outputString =
          typeof chunkingOutput === "string"
            ? chunkingOutput
            : JSON.stringify(chunkingOutput, null, 2);
        setTestResults(outputString);
        setIsChunkingOutputExpanded(true);
        console.log("? Chunking output loaded, length:", outputString.length);
        if (chunkingOutput.chunks) {
          console.log(
            "? Chunks array length:",
            Array.isArray(chunkingOutput.chunks)
              ? chunkingOutput.chunks.length
              : "not an array",
          );
        }
      } else {
        console.log("?? No valid chunking output found");
        console.log("Available result keys:", Object.keys(result));
        console.log(
          "Full result for debugging:",
          JSON.stringify(result, null, 2).substring(0, 2000),
        );
        setTestResults("");
      }

      // Also extract parser output into testDocument for reference (for "Parsed Output" section)
      console.log("=".repeat(80));
      console.log("EXTRACTING PARSER OUTPUT FOR REFERENCE");
      console.log("=".repeat(80));

      let parserOutputArray: any[] | null = null;

      if (!parserOutputArray && result.output?.parser_output) {
        parserOutputArray = result.output.parser_output;
        console.log("FOUND parser_output at: result.output.parser_output");
      }
      if (!parserOutputArray && result.parser_output) {
        parserOutputArray = result.parser_output;
        console.log("FOUND parser_output at: result.parser_output");
      }
      if (!parserOutputArray && outputJsonParsed?.parser_output) {
        parserOutputArray = outputJsonParsed.parser_output;
        console.log("FOUND parser_output at: output_json.parser_output");
      }
      if (!parserOutputArray && outputParsed?.parser_output) {
        parserOutputArray = outputParsed.parser_output;
        console.log("FOUND parser_output at: output.parser_output");
      }

      if (parserOutputArray) {
        if (!Array.isArray(parserOutputArray)) {
          parserOutputArray = [parserOutputArray];
        }
        const wrappedOutput = { parser_output: parserOutputArray };
        const outputText = JSON.stringify(wrappedOutput, null, 2);
        setTestDocument(outputText);
        setIsParsedOutputExpanded(true);
        console.log(
          "? Parser output loaded for reference, length:",
          outputText.length,
        );
      } else {
        console.log("?? No parser_output found");
        setTestDocument("");
      }

      // Clear task ID since this is an already-chunked file
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);

      // toast({
      //   title: 'Chunked file loaded',
      //   description: 'File and chunking results loaded successfully.',
      //   duration: 3000,
      // });
    } catch (error) {
      console.error("Error loading chunked file:", error);
      // toast({
      //   title: 'Failed to load file',
      //   description: error instanceof Error ? error.message : 'Unknown error',
      //   variant: 'destructive',
      //   duration: 3000,
      // });
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  // Load parsed files when parser profile and dataset are selected
  useEffect(() => {
    if (false && selectedDataset && selectedParserProfile) {
      loadParsedFiles();
    } else {
      setParsedFiles([]);
    }
  }, [selectedDataset, selectedParserProfile, activeTab]);

  // Load text processed files when profiles and dataset are selected
  useEffect(() => {
    if (false && selectedDataset && selectedParserProfile && selectedTextProcessingProfile) {
      loadTextProcessedFiles();
    } else {
      setTextProcessedFiles([]);
    }
  }, [
    selectedDataset,
    selectedParserProfile,
    selectedTextProcessingProfile,
  ]);

  // Load chunked files when all profiles and dataset are selected
  useEffect(() => {
    if (
      false &&
      selectedDataset &&
      selectedParserProfile &&
      selectedTextProcessingProfile &&
      selectedChunkingProfile
    ) {
      loadChunkedFiles();
    } else {
      setChunkedFiles([]);
    }
  }, [
    selectedDataset,
    selectedParserProfile,
    selectedTextProcessingProfile,
    selectedChunkingProfile,
  ]);

  // Auto-expand sections when data is loaded
  useEffect(() => {
    if (testResults && testResults.trim()) {
      setIsProcessedOutputExpanded(true);
    } else {
      setIsProcessedOutputExpanded(false);
    }
  }, [testResults]);

  useEffect(() => {
    if (testDocument && testDocument.trim()) {
      setIsParsedOutputExpanded(true);
    } else {
      setIsParsedOutputExpanded(false);
    }
  }, [testDocument]);

  // Load parsed files from parser step
  const loadParsedFiles = async () => {
    if (!selectedDataset || !selectedParserProfile) {
      setParsedFiles([]);
      return;
    }

    setIsLoadingParsedFiles(true);
    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      if (!selectedParser) {
        setParsedFiles([]);
        return;
      }

      const response = await testFilesApi.listDatasetFiles({
        step: "parser",
        parser_profile: selectedParser.name,
        dataset_name: selectedDataset,
      });

      const responseAny = response as any;
      console.log("📋 Parsed files API response:", responseAny);

      // Handle multiple response formats from the API
      const filesArray =
        (Array.isArray(responseAny?.parsed_files) && responseAny.parsed_files) ||
        (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
        (Array.isArray(responseAny?.files) && responseAny.files) ||
        (Array.isArray(response) && response) ||
        [];

      if (filesArray.length > 0) {
        const mappedFiles = filesArray.map((item: any) => ({
          file_id: item.file_id || item.test_file_id || item.id || "",
          file_name: item.file_name || item.fileName || item.name || "",
          thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
        }));
        console.log("✅ Loaded parsed files:", mappedFiles);
        setParsedFiles(mappedFiles);
      } else {
        console.log("⚠️ No parsed files found in response");
        setParsedFiles([]);
      }
    } catch (error) {
      console.error("Error loading parsed files:", error);
      setParsedFiles([]);
    } finally {
      setIsLoadingParsedFiles(false);
    }
  };

  // Load text processed files from text processing step
  const loadTextProcessedFiles = async () => {
    if (
      !selectedDataset ||
      !selectedParserProfile ||
      !selectedTextProcessingProfile
    ) {
      setTextProcessedFiles([]);
      return;
    }

    setIsLoadingTextProcessedFiles(true);
    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );
      if (!selectedParser || !selectedTextProc) {
        setTextProcessedFiles([]);
        return;
      }

      const response = await testFilesApi.listDatasetFiles({
        step: "textprocessing",
        parser_profile: selectedParser.name,
        textprocessing_profile: selectedTextProc.name,
        dataset_name: selectedDataset,
      });

      const responseAny = response as any;
      console.log("?? Text processed files API response:", responseAny);

      let filesArray: any[] = [];

      // Handle nested structure: text_processed_files[].files (API returns this format)
      if (Array.isArray(responseAny?.text_processed_files)) {
        // Find the matching profile entry and extract its files
        const matchingProfile = responseAny.text_processed_files.find(
          (entry: any) =>
            entry.textprocessing_profile === selectedTextProc.name,
        );
        if (matchingProfile && Array.isArray(matchingProfile.files)) {
          filesArray = matchingProfile.files;
          console.log(
            "? Found files in text_processed_files for profile:",
            selectedTextProc.name,
          );
        }
      }

      // Fallback: try other possible response structures
      if (filesArray.length === 0) {
        filesArray =
          (Array.isArray(responseAny?.textprocessing_files) &&
            responseAny.textprocessing_files) ||
          (Array.isArray(responseAny?.processed_files) &&
            responseAny.processed_files) ||
          (Array.isArray(responseAny?.files) && responseAny.files) ||
          (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
          (Array.isArray(response) && response) ||
          [];
      }

      const mappedFiles = filesArray.map((item: any) => ({
        file_id: item.file_id || item.test_file_id || item.id || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail:
          item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
      }));

      console.log("? Loaded text processed files:", mappedFiles);
      setTextProcessedFiles(mappedFiles);
    } catch (error) {
      console.error("Error loading text processed files:", error);
      setTextProcessedFiles([]);
    } finally {
      setIsLoadingTextProcessedFiles(false);
    }
  };

  // Load chunked files from chunking step
  const loadChunkedFiles = async () => {
    if (
      !selectedDataset ||
      !selectedParserProfile ||
      !selectedTextProcessingProfile ||
      !selectedChunkingProfile
    ) {
      setChunkedFiles([]);
      return;
    }

    setIsLoadingChunkedFiles(true);
    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );
      const selectedChunking = profiles.find(
        (p: ChunkingProfile) => p.id === selectedChunkingProfile,
      );

      if (!selectedParser || !selectedTextProc || !selectedChunking) {
        setChunkedFiles([]);
        return;
      }

      const response = await testFilesApi.listDatasetFiles({
        step: "chunking",
        parser_profile: selectedParser.name,
        textprocessing_profile: selectedTextProc.name,
        chunking_profile: selectedChunking.name,
        dataset_name: selectedDataset,
      });

      console.log("?? Chunked files API response:", response);

      // API returns nested structure: chunked_files[].files (same as text_processed_files)
      const responseAny = response as any;
      let filesArray: any[] = [];

      if (Array.isArray(responseAny?.chunked_files)) {
        console.log(
          "?? chunked_files entries:",
          responseAny.chunked_files.length,
        );

        // Find matching profile entry
        const matchingProfile = responseAny.chunked_files.find(
          (entry: any) => entry.chunking_profile === selectedChunking.name,
        );

        if (matchingProfile && Array.isArray(matchingProfile.files)) {
          filesArray = matchingProfile.files;
          console.log(
            "? Found files for profile:",
            matchingProfile.chunking_profile,
            "count:",
            filesArray.length,
          );
        } else {
          // Fallback: collect all files from all profiles
          for (const entry of responseAny.chunked_files) {
            if (Array.isArray(entry.files)) {
              filesArray = filesArray.concat(entry.files);
            }
          }
          console.log(
            "?? Using all chunked_files entries, total files:",
            filesArray.length,
          );
        }
      }

      if (
        filesArray.length === 0 &&
        Array.isArray(responseAny?.chunked_files)
      ) {
        const directFiles = responseAny.chunked_files.filter(
          (item: any) =>
            item?.file_id ||
            item?.test_file_id ||
            item?.file_name ||
            item?.name,
        );
        if (directFiles.length > 0) {
          filesArray = directFiles;
          console.log(
            "?? Using direct chunked_files list, count:",
            filesArray.length,
          );
        }
      }

      if (filesArray.length === 0) {
        filesArray =
          (Array.isArray(responseAny?.chunking_files) &&
            responseAny.chunking_files) ||
          (Array.isArray(responseAny?.files) && responseAny.files) ||
          (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
          (Array.isArray(response) && response) ||
          [];
      }

      // Debug: Log the complete API response and file structure
      console.log(
        "?? Complete API response:",
        JSON.stringify(responseAny, null, 2),
      );
      console.log("?? Files array length:", filesArray.length);
      console.log(
        "?? Files array structure:",
        filesArray.length > 0
          ? JSON.stringify(filesArray[0], null, 2)
          : "No files",
      );

      if (filesArray.length > 0) {
        filesArray.forEach((item: any, index: number) => {
          console.log(
            `?? File ${index} complete structure:`,
            JSON.stringify(item, null, 2),
          );
        });
      }

      // Temporarily show all files to debug the issue
      const mappedFiles = filesArray.map((item: any) => ({
        file_id: item.file_id || item.test_file_id || item.id || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail:
          item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
      }));

      console.log(
        "? Loaded chunked files with output:",
        mappedFiles.length,
        "/",
        filesArray.length,
      );
      setChunkedFiles(mappedFiles);
    } catch (error) {
      console.error("Error loading chunked files:", error);
      setChunkedFiles([]);
    } finally {
      setIsLoadingChunkedFiles(false);
    }
  };

  // Fetch chunking profiles
  const {
    data: profiles = [],
    isLoading,
    error,
  } = useQuery<ChunkingProfile[]>({
    queryKey: ["chunking-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST}?type=Chunking`,
      );
      console.log("📍 Fetching chunking profiles from:", url);

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      const data = await response.json();
      console.log("✅ Raw API response:", JSON.stringify(data, null, 2));

      // Handle response that may have a profiles wrapper
      let profilesList = data;
      if (data && data.profiles && Array.isArray(data.profiles)) {
        profilesList = data.profiles;
      }

      if (!Array.isArray(profilesList)) {
        console.warn("⚠️ API did not return an array:", data);
        return [];
      }

      console.log("📋 Processing profiles:", profilesList);

      // Since the API doesn't include config in list response, fetch each profile's config
      const profilesWithConfig = await Promise.all(
        profilesList.map(async (profile: any) => {
          try {
            const configUrl = buildApiUrl(
              `${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profile.name)}&type=Chunking`,
            );
            console.log(`🔄 Fetching config for ${profile.name}`);

            const configResponse = await fetch(configUrl, {
              method: "GET",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
            });

            if (!configResponse.ok) {
              console.warn(`⚠️ Failed to fetch config for ${profile.name}`);
              return {
                ...profile,
                id: profile.id || profile.name,
                name: profile.name,
                type: profile.type || "",
                chunkSize: 0,
                chunkOverlap: 0,
                chunkType: "character" as const,
                status: "active" as const,
              };
            }

            const configData = await configResponse.json();
            console.log(`✅ Config for ${profile.name}:`, configData);

            const config = configData.config || ({} as any);
            // Shape/casing handling lives in ./headless/chunkingConfigMapping.ts
            // so the legacy spellings can be deleted from one place.
            const raw = unwrapChunkingConfig(config);
            // Fallback of 0 matches the previous behaviour exactly: an absent
            // value used to reach `Number(undefined ?? 0)`, i.e. 0.
            const norm = {
              strategy: readChunkingString(raw, "ChunkingStrategy") || undefined,
              size: readChunkingNumber(raw, "ChunkSize", 0),
              overlap: readChunkingNumber(raw, "ChunkOverlap", 0),
            };
            // Map strategy to our UI chunkType
            const toChunkType = (
              s: any,
            ): "token" | "character" | "sentence" | "paragraph" => {
              const v = String(s || "").toLowerCase();
              if (v.includes("token")) return "token";
              if (v.includes("sentence")) return "sentence";
              if (v.includes("paragraph")) return "paragraph";
              return "character";
            };

            return {
              ...profile,
              id: profile.id || profile.name,
              name: profile.name,
              type: profile.type || "",
              chunkSize: Number(norm.size ?? 0),
              chunkOverlap: Number(norm.overlap ?? 0),
              chunkType: toChunkType(norm.strategy),
              status: (profile.status || "active") as
                | "active"
                | "inactive"
                | "error",
              description: profile.description || "",
              createdAt: profile.created_at,
              updatedAt: profile.updated_at,
            };
          } catch (error) {
            console.error(
              `❌ Error fetching config for ${profile.name}:`,
              error,
            );
            return {
              ...profile,
              id: profile.id || profile.name,
              name: profile.name,
              type: profile.type || "",
              chunkSize: 0,
              chunkOverlap: 0,
              chunkType: "character" as const,
              status: "active" as const,
              description: profile.description || "",
              createdAt: profile.created_at,
              updatedAt: profile.updated_at,
            };
          }
        }),
      );

      console.log("✅ Final profiles with config:", profilesWithConfig);
      return profilesWithConfig;
    },
    refetchInterval: 30000,
  });

  
  const hasProfiles=Array.isArray(profiles) && profiles.length > 0;

  // Helper function to check if profile name exists
  const checkChunkingProfileExists = async (name: string): Promise<boolean> => {
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.EXISTS}?name=${encodeURIComponent(name)}&type=Chunking`,
      );
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });
      if (!response.ok) return false;
      const result = await response.json();
      return result.exists === true;
    } catch (error) {
      console.error("Error checking if chunking profile exists:", error);
      return false;
    }
  };

  // Load profile configuration for editing
  const loadProfileConfig = async (profileName: string) => {
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profileName)}&type=Chunking`,
      );
      console.log("🔧 Loading chunking config from:", url);
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Failed to load config: ${response.status}`);
      }
      const result = await response.json();
      console.log("✅ Chunking config loaded:", result);
      traceHttp({ method: 'GET', url, status: response.status, ok: true, response: result });
      return result;
    } catch (error) {
      console.error("❌ Error loading chunking config:", error);
      throw error;
    }
  };

  const handleEvaluateProfile = (profile: ChunkingProfile) => {
    setLocation(`/profileevaluation?chunkingProfileId=${encodeURIComponent(profile.id || profile.name)}`);
  };

  // Handle open profile (for editing)
  const handleOpenProfile = async (profile: ChunkingProfile) => {
    try {
      console.log("🔧 Opening chunking profile for editing:", profile.name);
      const apiResponse = await loadProfileConfig(profile.name);
      console.log("✅ Loaded chunking config API response:", apiResponse);

      const configFromApi = apiResponse?.config || {};
      // Shape/casing handling lives in ./headless/chunkingConfigMapping.ts.
      const chunkingConfig = unwrapChunkingConfig(configFromApi);

      // Resolve the saved strategy against the options the backend actually serves,
      // so `chunkingTypeValue` holds an option's exact `value`. The picker and the
      // enriched-details lookup both compare with `===`, so a near-miss spelling
      // silently deselects the strategy and blanks SelectedChunkingDetails on save.
      //
      // Matching is normalized, which also repairs profiles already stored with the
      // old corrupt `fixedcharacters`: they resolve to `fixed_characters` and are
      // written back correctly on the next save. Falls back to the stored string if
      // the options have not loaded or the strategy is no longer offered, so an
      // unknown strategy is still shown rather than silently swapped for another.
      const savedStrategy =
        readChunkingString(chunkingConfig, "ChunkingStrategy") || "";
      const matchedOption = chunkingCreateOptions.find(
        (option) =>
          normalizeChunkingKey(option.value) === normalizeChunkingKey(savedStrategy),
      );
      const selectedOptionValue = matchedOption?.value ?? savedStrategy;

      setIsEditing(true);
      setEditingProfileId(profile.id);
      setOriginalProfileName(profile.name);
      setSelectedProfileForAnalysis(profile.name); // Load saved profile in dropdown

      const formData = {
        name: profile.name,
        description: configFromApi.description || profile.description || "",
        chunkSize: readChunkingNumber(chunkingConfig, "ChunkSize", 500),
        chunkOverlap: readChunkingNumber(chunkingConfig, "ChunkOverlap", 50),
        chunkType: chunkingOptionToUiType(selectedOptionValue),
        chunkingTypeValue: selectedOptionValue,
        embeddingProvider: readChunkingString(configFromApi, "EmbeddingProvider"),
        embeddingModel: readChunkingString(configFromApi, "EmbeddingModel"),
        connectionProfile: readChunkingString(configFromApi, "ConnectionProfileName"),
      } as {
        name: string;
        description: string;
        chunkSize: number;
        chunkOverlap: number;
        chunkType:
          | "token"
          | "character"
          | "sentence"
          | "paragraph";
        chunkingTypeValue: string;
        embeddingProvider: string;
        embeddingModel: string;
        connectionProfile: string;
      };

      // Hydrate the schema-declared extras for this strategy. Anything the saved
      // config carries that the hand-built form does not own rides here, so it
      // round-trips instead of being dropped on the next save.
      setStrategyExtras(() => {
        const HAND_BUILT = new Set([
          "ChunkSize", "ChunkOverlap", "ConnectionProfileName", "EmbeddingProvider",
          "EmbeddingModel", "description", "name", "folder_id", "ChunkingStrategy",
          "SelectedChunkingDetails",
        ]);
        const extras: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(chunkingConfig || {})) {
          if (!HAND_BUILT.has(key)) extras[key] = value;
        }
        return extras;
      });

      console.log("📝 Setting form data:", formData);
      console.log(formData.embeddingProvider, formData.embeddingModel, formData.connectionProfile);
      setFormData(formData);
      setIsCreating(true);
      setNameError("");

      // toast({
      //   title: "Profile Loaded",
      //   description: `Loaded configuration for "${profile.name}"`,
      //   duration: 3000,
      // });
    } catch (error: any) {
      console.error("❌ Error opening chunking profile:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to load profile configuration",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  const handleCreateProfile = () => {
    const emptyData = {
      name: "",
      description: "",
      chunkSize: 500,
      chunkOverlap: 50,
      chunkType: "character" as
        | "token"
        | "character"
        | "sentence"
        | "paragraph",
      chunkingTypeValue: "",
      embeddingProvider: "",
      embeddingModel: "",
      connectionProfile: "",
    };
    setOriginalFormData(emptyData);
    setIsCreating(true);
    setIsEditing(false);
    setEditingProfileId(null);
    setOriginalProfileName("");
    setFormData(emptyData);
    setStrategyExtras({});
    saveErrors.clear();
    setNameError("");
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

    // Drop the previous attempt's backend messages so a corrected input never
    // keeps showing a stale error.
    saveErrors.clear();

    if (!formData.name.trim()) {
      toast({
        title: "Error",
        description: "Profile name is required",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (!formData.chunkingTypeValue) {
      toast({
        title: "Error",
        description: "Chunking type is required",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    const isFixedCharacters =
      normalizeChunkingKey(formData.chunkingTypeValue) === "fixedcharacters";

    if (isFixedCharacters && formData.chunkSize <= 0) {
      toast({
        title: "Validation Error",
        description: "Chunk size must be greater than 0 for Fixed Characters chunking",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (isFixedCharacters && formData.chunkOverlap < 0) {
      toast({
        title: "Validation Error",
        description: "Chunk overlap cannot be negative",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Check for duplicate names (only for new profiles or if name changed)
    if (
      !isEditing ||
      (isEditing && originalProfileName !== formData.name.trim())
    ) {
      const exists = await checkChunkingProfileExists(formData.name);
      if (exists) {
        toast({
          title: "Validation Error",
          description:
            "This Profile name already exists. Please choose a different name.",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }
    }

    try {
      // Sent verbatim. This is the backend's own `queue_name`, taken straight from
      // /profiles/create-options when the user picked it — re-deriving it locally is
      // what corrupted `fixed_characters` into `fixedcharacters` before.
      const strategy = formData.chunkingTypeValue;
      const normalizedKey = normalizeChunkingKey(formData.chunkingTypeValue);
      const isSemanticOrSentence = ["semanticchunking", "sentencechunking"].includes(normalizedKey);

      // Build SelectedChunkingDetails object with enriched metadata
      const selectedChunkingDetails: Record<string, any> = {
        label: enrichedSelectedChunkingOption?.label || "",
        category: "Chunking",
        licensing: enrichedSelectedChunkingOption?.licensing || "",
        performance: enrichedSelectedChunkingOption?.speed || "",
        purpose: enrichedSelectedChunkingOption?.purpose || "",
        bestFor: enrichedSelectedChunkingOption?.bestFor || "",
        examples: enrichedSelectedChunkingOption?.examples || "",
        howItWorks: enrichedSelectedChunkingOption?.howItWorks || "",
      };

      const profileData: Record<string, any> = {
        name: formData.name.trim(),
        type: "Chunking",
        description: formData.description?.trim() || "",
        config: {
          // Schema-declared fields for the chosen strategy, merged first so the
          // explicit keys below always win.
          ...strategyExtras,
          ChunkingStrategy: strategy,
          SelectedChunkingDetails: selectedChunkingDetails,
          description: formData.description?.trim() || "",
        },
      };

      if (isFixedCharacters) {
        profileData.config.ChunkSize = String(formData.chunkSize);
        profileData.config.ChunkOverlap = String(formData.chunkOverlap);
      }

      // Add embedding configuration for Semantic and Sentence Chunking
      if (isSemanticOrSentence) {
        profileData.config.EmbeddingProvider = formData.embeddingProvider || "";
        profileData.config.EmbeddingModel = formData.embeddingModel || "";
        profileData.config.ConnectionProfileName = formData.connectionProfile || "";
      }

      // Use UPDATE endpoint if editing, ADD endpoint if creating
      const method = isEditing ? "PUT" : "POST";
      const url = isEditing
        ? buildApiUrl(API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.UPDATE)
        : buildApiUrl(API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.ADD);

      console.log(
        `${isEditing ? "🔄 Updating" : "➕ Creating"} chunking profile via:`,
        url,
      );

      const response = await fetch(url, {
        method: method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify(profileData),
      });

      // Check HTTP status first for better error handling
      if (!response.ok) {
        let errorMessage = `Failed to save chunking profile "${formData.name}"`;
        let detailMessage = "";

        try {
          const errorData = await response.json();

          // Field-addressed validation failures (FE-1). Each message is attached
          // to the input the backend named and shown verbatim — including the
          // overlap-vs-chunk-size rule, which is a backend rule, not ours.
          // Sets `errorMessage` rather than throwing: a throw here would be
          // caught by this block's own `catch (parseError)` below and replaced
          // with a generic HTTP message.
          const fieldErrors = parseFieldErrors(errorData);
          if (response.status === 422 && fieldErrors.length > 0) {
            saveErrors.set(fieldErrors);
            errorMessage =
              fieldErrors.length === 1
                ? fieldErrors[0].message
                : `${fieldErrors.length} fields need attention — see the highlighted inputs.`;
          }
          // Handle 409 Conflict (duplicate name)
          else if (response.status === 409) {
            errorMessage = "This Profile name already exists. Please choose a different name.";
            if (errorData.details) {
              try {
                const details = typeof errorData.details === "string" ? JSON.parse(errorData.details) : errorData.details;
                console.log("409 Error details:", details);
              } catch (e) {
                console.log("Could not parse 409 error details");
              }
            }
          } else if (response.status === 400) {
            detailMessage = errorData.details || errorData.message || "";
            if (detailMessage) {
              try {
                const details = typeof detailMessage === "string" ? JSON.parse(detailMessage) : detailMessage;
                errorMessage = `Invalid profile "${formData.name}": ${details.detail || details.message || detailMessage}`;
              } catch {
                errorMessage = `Invalid profile "${formData.name}": ${detailMessage}`;
              }
            } else {
              errorMessage = `Invalid profile data for "${formData.name}". Please check all required fields.`;
            }
          } else if (response.status === 401 || response.status === 403) {
            errorMessage = `You don't have permission to save profile "${formData.name}". Please contact your administrator.`;
          } else {
            // Generic error with details
            if (errorData.message) {
              errorMessage = `Error saving "${formData.name}": ${errorData.message}`;
            }
            if (errorData.detail) {
              detailMessage = errorData.detail;
            }
          }
        } catch (parseError) {
          errorMessage = `Failed to save chunking profile "${formData.name}". HTTP ${response.status}`;
        }

        console.error("API Error Response:", {
          status: response.status,
          profileName: formData.name,
          errorMessage,
        });

        throw new Error(errorMessage);
      }

      const result = await handleApiResponse(response);

      if (result.status === "error") {
        let errorMessage = `Failed to save chunking profile "${formData.name}"`;
        
        if (result.details) {
          try {
            const detailObj = typeof result.details === "string" ? JSON.parse(result.details) : result.details;
            errorMessage = `Chunking profile "${formData.name}": ${detailObj.detail || result.message || "Unknown error"}`;
          } catch {
            errorMessage = `Chunking profile "${formData.name}": ${result.details}`;
          }
        } else if (result.message) {
          errorMessage = `Chunking profile "${formData.name}": ${result.message}`;
        }
        
        throw new Error(errorMessage);
      }

      toast({
        title: "Success",
        description: isEditing
          ? `Chunking profile "${formData.name}" updated successfully`
          : `Chunking profile "${formData.name}" created successfully`,
        duration: 3000,
      });

      saveErrors.clear();
      setIsCreating(false);
      setIsEditing(false);
      setEditingProfileId(null);
      setOriginalProfileName("");
      setOriginalFormData(null);
      // Force immediate refresh of the profiles list
      queryClient.invalidateQueries({ queryKey: ["chunking-profiles"] });
    } catch (error: any) {
      console.error("Failed to save chunking profile:", error);
      console.error("Error context:", {
        profileName: formData.name,
        profileType: "Chunking",
        errorMessage: error.message,
      });
      toast({
        title: "Error",
        description: error.message || `Failed to save chunking profile "${formData.name}"`,
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  // Show delete confirmation
  const handleDeleteClick = (
    profileId: string,
    profileName: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    setProfileToDelete({ id: profileId, name: profileName });
    setDeleteConfirmOpen(true);
  };

  // Actual delete after confirmation
  const handleDeleteProfile = async () => {
    if (!profileToDelete) return;
    setDeleteConfirmOpen(false);
    const profileName = profileToDelete.name;
    try {
      // Use query param and include type=Chunking (matches external API via proxy)
      const deleteUrl = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.DELETE}?name=${encodeURIComponent(profileName)}&type=Chunking`,
      );
      const response = await fetch(deleteUrl, {
        method: "DELETE",
        credentials: "include",
      });

      // Guard parsing: some backends may return non-JSON
      let result: any = null;
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        result = await response.json();
        if (result?.status === "error") {
          throw new Error(
            result.message || "Failed to delete chunking profile",
          );
        }
      } else {
        const text = await response.text().catch(() => "");
        console.log("ℹ️ Chunking delete response (non-JSON):", text);
      }

      toast({
        title: "Success",
        description: `Chunking profile "${profileName}" deleted successfully`,
        duration: 3000,
      });

      setProfileToDelete(null);
      // Bug 11 fix: Remove from cache immediately and refetch to release name constraint
      queryClient.setQueryData(["chunking-profiles"], (old: any) =>
        Array.isArray(old) ? old.filter((p: any) => p.name !== profileName) : old
      );
      queryClient.invalidateQueries({ queryKey: ["chunking-profiles"] });
    } catch (error: any) {
      console.error("Failed to delete chunking profile:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete chunking profile",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  // Create chunking task using JSON API (runtime-chunk-json)
  const createChunkingTask = async (): Promise<string | null> => {
    console.log("=".repeat(80));
    console.log("?? [createChunkingTask] STARTING");
    console.log("  selectedProfileForAnalysis:", selectedProfileForAnalysis);
    console.log("  isTextProcessedFileSelected:", isTextProcessedFileSelected);
    console.log("  isParsedFileSelected:", isParsedFileSelected);
    console.log("  selectedDatasetFileId:", selectedDatasetFileId);
    console.log("  selectedDatasetFileName:", selectedDatasetFileName);
    console.log("  testDocument length:", testDocument?.length || 0);
    console.log("  testResults length:", testResults?.length || 0);
    console.log("=".repeat(80));

    if (!selectedProfileForAnalysis) {
      console.warn("?? [createChunkingTask] No profile selected, aborting");
      return null;
    }

    // For text processed files, use testResults (text processing output) as chunking input
    // For parsed files, use testDocument (parser output) as chunking input
    const chunkingInput = isTextProcessedFileSelected && testResults && testResults.trim()
      ? testResults
      : testDocument;

    console.log("?? [createChunkingTask] Input source:", isTextProcessedFileSelected ? "testResults (text processing output)" : "testDocument (parser output)");
    console.log("?? [createChunkingTask] Input length:", chunkingInput?.length || 0);
    console.log("?? [createChunkingTask] Input preview:", chunkingInput?.substring(0, 200) || "(empty)");

    if (!chunkingInput.trim()) {
      console.warn("?? [createChunkingTask] No text/input available, aborting");
      return null;
    }
    setIsCreatingTask(true);
    setProcessingStatus("");
    setTaskStatus(null);
    setTaskMessage(null);
    try {
      console.log("?? Starting createChunkingTask function (JSON API)");
      console.log("?? Input parameters:", {
        profile_name: selectedProfileForAnalysis,
        text_length: chunkingInput.length,
        source: isTextProcessedFileSelected ? "text_processed_output" : "parser_output",
        timestamp: new Date().toISOString(),
      });

      // Use the JSON API endpoint with chunking_profile and layout_json
      const payload = {
        chunking_profile: selectedProfileForAnalysis,
        layout_json: chunkingInput,
      };

      console.log("?? [runtime-chunk-json] Request payload:", {
        chunking_profile: payload.chunking_profile,
        layout_json_type: typeof payload.layout_json,
        layout_json_length: payload.layout_json.length,
        layout_json_preview: payload.layout_json.substring(0, 300) + "...",
      });

      const apiUrl = buildApiUrl(
        API_CONFIG.ENDPOINTS.CHUNKING_RUNTIME.RUNTIME_CHUNK_JSON,
      );
      console.log("?? [runtime-chunk-json] API URL:", apiUrl);
      console.log(
        "?? [runtime-chunk-json] Full payload being sent:",
        JSON.stringify(payload).substring(0, 500),
      );

      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        credentials: "include",
      });

      console.log(
        `📥 Response status: ${response.status} ${response.statusText}`,
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ API error response:", errorText);
        throw new Error(
          `Failed to create chunking task: ${response.status} ${response.statusText} - ${errorText}`,
        );
      }

      const data = await response.json();
      console.log("📦 API response data:", data);

      const newTaskId = data.task_id || data.id || data.taskId;
      if (!newTaskId) {
        console.error("❌ No task ID found in response:", data);
        throw new Error("No task ID returned from chunking API");
      }

      console.log("Task created successfully. Task ID:", newTaskId);
      setTaskId(newTaskId);
      setTaskStatus("submitted");
      setTaskMessage("Task created. Click 'View Results' to fetch.");
      setProcessingStatus("");

      // toast({
      //   title: 'Task Created',
      //   description: `Chunking task ID: ${newTaskId}`,
      //   duration: 3000,
      // });

      return newTaskId;
    } catch (e: any) {
      console.error("? Chunking task creation error:", e);
      // toast({ title: 'Task creation failed', description: e.message || 'Failed to create chunking task', variant: 'destructive', duration: 3000 });
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      return null;
    } finally {
      setIsCreatingTask(false);
    }
  };

  // Run analysis handler - single fetch like Parser page's runDocumentAnalysis (no polling)
  const runAnalysis = async () => {
    console.log("=".repeat(80));
    console.log("?? [runAnalysis] STARTING - Fetching chunking results");
    console.log("  taskId:", taskId);
    console.log("  taskStatus:", taskStatus);
    console.log("  isTextProcessedFileSelected:", isTextProcessedFileSelected);
    console.log("  isParsedFileSelected:", isParsedFileSelected);
    console.log("=".repeat(80));

    if (!taskId) {
      console.warn("?? [runAnalysis] No taskId, aborting");
      return;
    }

    setIsAnalyzing(true);
    setProcessingStatus("");
    setTestResults(JSON.stringify({ status: "fetching", message: `Fetching results for task ID: ${taskId}...` }));

    console.log('?? Fetching results for task ID:', taskId, 'with status:', taskStatus);

    try {
      // Single fetch to get current status (like Parser page - no polling)
      const statusUrl = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CHUNKING_RUNTIME.STATUS}/${taskId}`,
      );
      console.log(`?? Fetching results from: ${statusUrl}`);

      const statusResponse = await fetch(statusUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
      });

      console.log(`?? [runAnalysis] Response status: ${statusResponse.status} ${statusResponse.statusText}`);

      if (!statusResponse.ok) {
        console.error(`? [runAnalysis] HTTP error: ${statusResponse.status} ${statusResponse.statusText}`);
        throw new Error(
          `Failed to get analysis results: ${statusResponse.status} ${statusResponse.statusText}`,
        );
      }

      // Validate response - handle non-JSON responses gracefully
      let result: any;
      const responseText = await statusResponse.text();
      try {
        result = JSON.parse(responseText);
      } catch {
        console.error('❌ [runAnalysis] Runtime returned invalid JSON:', responseText.substring(0, 500));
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

      const normalizedStatus = result.status || result.task_status || result.state || "unknown";
      console.log('📋 [runAnalysis] Results received:', JSON.stringify(result).substring(0, 500));
      console.log('📋 [runAnalysis] Normalized status:', normalizedStatus, '| Result keys:', Object.keys(result));

      // Update task status from the result
      setTaskStatus(normalizedStatus);
      if (result.message) {
        setTaskMessage(result.message);
      }

      // Display results regardless of status (like Parser page)
      setTestResults(JSON.stringify(result, null, 2));
      setProcessingStatus("");

      // Show appropriate status update (toasts disabled)
      if (normalizedStatus === "completed" || normalizedStatus === "success") {
        // toast({ title: "Analysis completed", description: "Chunking completed successfully.", variant: "success", duration: 3000 });
      } else if (
        normalizedStatus === "failed" ||
        normalizedStatus === "failure" ||
        normalizedStatus === "error"
      ) {
        // toast({ title: "Analysis failed", description: result.error || "The chunking task failed.", variant: "destructive", duration: 3000 });
      } else if (normalizedStatus === "pending" || normalizedStatus === "submitted") {
        setTaskMessage("No result found yet.");
        // toast({ title: "Task status", description: `Task is currently: ${normalizedStatus}`, duration: 3000 });
      }

      console.log('✅ [runAnalysis] Results fetched and displayed successfully');
    } catch (error: any) {
      console.error('❌ [runAnalysis] ERROR caught:', error);
      let errorMessage = "Analysis failed. Please check your configuration.";

      if (error instanceof Error) {
        if (
          error.message.includes("fetch") ||
          error.message.includes("connection")
        ) {
          errorMessage = "Unable to connect to the chunking service.";
        } else if (error.message.includes("404")) {
          errorMessage =
            "Chunking task not found. Please process the text again.";
        } else if (error.message.includes("500")) {
          errorMessage =
            "Chunking service error. Please try again or contact support.";
        } else {
          errorMessage = error.message;
        }
      }

      console.error("Error getting analysis results:", error);
      setProcessingStatus("");
      setTaskStatus("failed");
      setTaskMessage(errorMessage);
      setTestResults(JSON.stringify({ status: "error", message: errorMessage }, null, 2));
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Helper functions for output preview, saving, and downloading
  const getOutputPreview = (resultsJson: string): string => {
    if (!resultsJson) return '';
    try {
      const parsed = JSON.parse(resultsJson);
      // Prioritize result/output/chunks fields - this is the main output we want to show
      const candidates = [
        parsed?.result,
        parsed?.output,
        parsed?.chunks,
        parsed?.fullApiResponse?.result,
        parsed?.fullApiResponse?.output,
      ];

      const value = candidates.find((v) => v !== undefined && v !== null);
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return value;
      return JSON.stringify(value, null, 2);
    } catch {
      return '';
    }
  };

  const saveChunkingOutput = async () => {
    if (!testResults || !selectedDatasetFileId) {
      // toast({
      //   title: "Cannot save",
      //   description: "No results or file ID available to save.",
      //   variant: "destructive",
      //   duration: 3000,
      // });
      return;
    }

    try {
      const selectedParser = parserProfiles.find(
        (p: any) => p.id === selectedParserProfile,
      );
      const selectedTextProc = textProcessingProfiles.find(
        (p: any) => p.id === selectedTextProcessingProfile,
      );
      const selectedChunking = profiles.find(
        (p: ChunkingProfile) => p.id === selectedChunkingProfile,
      );

      if (!selectedParser || !selectedTextProc || !selectedChunking) {
        throw new Error("Profile information missing");
      }

      // Extract chunks from the result - testResults contains the full status response
      const parsedResults = JSON.parse(testResults);
      // The chunks data could be in result.chunks, result, or directly in the response
      const outputJson = parsedResults.result || parsedResults;

      const chunkCount =
        (Array.isArray(outputJson.chunks) ? outputJson.chunks.length : 0) ||
        outputJson.num_chunks ||
        outputJson.chunk_count ||
        0;

      console.log("?? [save-chunking] Preparing save payload:", {
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        textprocessing_profile_name: selectedTextProc.name,
        chunking_profile_name: selectedChunking.name,
        output_json_keys: Object.keys(outputJson),
        has_chunks: !!outputJson.chunks,
        chunks_count: chunkCount,
      });

      const savePayload = {
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        textprocessing_profile_name: selectedTextProc.name,
        chunking_profile_name: selectedChunking.name,
        chunk_count: chunkCount,
        output_json: outputJson,
      };

      console.log(
        "?? [save-chunking] Full payload:",
        JSON.stringify(savePayload).substring(0, 500),
      );

      const saveUrl = buildApiUrl(
        API_CONFIG.ENDPOINTS.EVALUATION.SAVE_CHUNKING_OUTPUT,
      );
      const response = await fetch(saveUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(savePayload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          "?? [save-chunking] ? Error:",
          response.status,
          errorText,
        );
        throw new Error(`Failed to save: ${response.status}`);
      }

      console.log("?? [save-chunking] ? Saved successfully");
      // Clear task ID since results are now saved
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      setSaveMessage({ type: 'success', text: 'Results saved successfully.' });
      setTimeout(() => setSaveMessage(null), 4000);
    } catch (error) {
      console.error("Error saving results:", error);
      setSaveMessage({ type: 'error', text: 'Failed to save results. Please try again.' });
      setTimeout(() => setSaveMessage(null), 4000);
      throw error;
    }
  };

  const downloadResultsJson = () => {
    if (!testResults) return;
    const blob = new Blob([testResults], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chunking-results-${taskId || "unknown"}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const sortedProfiles = useMemo(() =>
    [...profiles].sort((a, b) => {
      let cmp = 0;
      if (chunkSortField === 'name') cmp = (a.name || '').localeCompare(b.name || '');
      else if (chunkSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (chunkSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (chunkSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (chunkSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (chunkSortField === 'created') cmp = new Date(a.created_at || a.createdAt || 0).getTime() - new Date(b.created_at || b.createdAt || 0).getTime();
      else cmp = new Date(a.updated_at || a.updatedAt || a.created_at || a.createdAt || 0).getTime() - new Date(b.updated_at || b.updatedAt || b.created_at || b.createdAt || 0).getTime();
      return chunkSortDir === 'asc' ? cmp : -cmp;
    })
  , [profiles, chunkSortField, chunkSortDir]);

  const filteredProfiles = useMemo(() =>
    applyDataTableFilters(sortedProfiles, chunkDt.state, CHUNK_COLUMNS, getChunkFieldValue)
  , [sortedProfiles, chunkDt.state]);

  const pagedChunkProfiles = useMemo(() =>
    paginateData(filteredProfiles, chunkDt.state.page, chunkDt.state.pageSize)
  , [filteredProfiles, chunkDt.state.page, chunkDt.state.pageSize]);

  const getChunkUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedProfiles.forEach((p) => { const v = getChunkFieldValue(p, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };

  return (
    <div className="p-4 space-y-4">
      {/* DB Error Banner */}
      {capabilitiesError && (
        <DatabaseErrorBanner
          error={capabilitiesError}
          onRetry={refetchCapabilities}
        />
      )}

      {activeTab === "manage" && !isCreating && !isEditing && (
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
            <p className="text-sm text-muted-foreground">
              Manage your chunking profile configurations
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <Button onClick={handleCreateProfile} className="px-6">
              <Plus className="w-4 h-4 mr-2" />
              Create Profile
            </Button>
            <div className="flex items-center border rounded-lg">
              <Button
                variant={viewMode === "cards" ? "default" : "ghost"}
                size="sm"
                onClick={() => setViewMode("cards")}
                className="rounded-r-none"
              >
                <Grid3X3 className="w-4 h-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "default" : "ghost"}
                size="sm"
                onClick={() => setViewMode("list")}
                className="rounded-l-none"
              >
                <List className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "manage" && (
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
                      <p className="text-muted-foreground">
                        Loading chunking profiles...
                      </p>
                    </div>
                  ) : error ? (
                    <div className="text-center py-12">
                      <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                        <X className="w-6 h-6 text-red-600" />
                      </div>
                      <p className="text-lg font-medium text-red-600 mb-2">
                        Failed to load profiles
                      </p>
                      <p className="text-sm text-muted-foreground mb-6">
                        Unable to connect to chunking service. Please try again.
                      </p>
                      <Button
                        onClick={() => window.location.reload()}
                        variant="outline"
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        Retry
                      </Button>
                    </div>
                  ) : !hasProfiles ? (
                    <div className="text-center py-12">
                      <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p className="text-lg font-medium text-muted-foreground mb-2">
                        No Chunking Profiles Configured
                      </p>
                      <p className="text-sm text-muted-foreground mb-6">
                        Configure your first chunking profile to enable document splitting
                      </p>
                        <Button onClick={handleCreateProfile}>
                          <Plus className="w-4 h-4 mr-2" />
                          Create First Profile
                        </Button>
                    </div>
                  ) : viewMode === "cards" ? (
                    <>
                    <DataTableToolbar
                      state={chunkDt.state}
                      columns={CHUNK_COLUMNS}
                      onGlobalSearchChange={chunkDt.setGlobalSearch}
                      onGlobalConditionChange={chunkDt.setGlobalCondition}
                      onColumnFilterChange={chunkDt.setColumnFilter}
                      onColumnFilterRemove={chunkDt.removeColumnFilter}
                      onClearAll={chunkDt.clearAllFilters}
                      getUniqueValues={getChunkUniqueValues}
                      totalFiltered={filteredProfiles.length}
                      totalAll={sortedProfiles.length}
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
                    <div className="grid grid-cols-1 md:grid-cols-2 pt-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {filteredProfiles.map((profile) => (
                        <Card
                          key={profile.id}
                          className="transition-all hover:shadow-md cursor-pointer" onClick={() => handleOpenProfile(profile)}
                        >
                          <CardHeader className="pb-3">
                            <div className="flex items-center space-x-3">
                              <div className="p-2 bg-muted rounded-lg">
                                <FileText className="w-5 h-5 text-muted-foreground" />
                              </div>
                              <div className="flex-1">
                                <CardTitle className="text-base">
                                  {profile.name}
                                </CardTitle>
                                <CardDescription>
                                  {profile.type}
                                </CardDescription>
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="pt-0">
                            <div className="flex items-center justify-between mb-4">
                              <Badge variant="secondary">
                                {profile.status}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {profile.createdAt || profile.created_at
                                  ? new Date(
                                      profile.createdAt || profile.created_at!,
                                    ).toLocaleDateString()
                                  : "-"}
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
                                  handleOpenProfile(profile);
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
                                onClick={(e) =>
                                  handleDeleteClick(profile.id, profile.name, e)
                                }
                              >
                                <Trash className="w-4 h-4" />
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
                      state={chunkDt.state}
                      columns={CHUNK_COLUMNS}
                      onGlobalSearchChange={chunkDt.setGlobalSearch}
                      onGlobalConditionChange={chunkDt.setGlobalCondition}
                      onColumnFilterChange={chunkDt.setColumnFilter}
                      onColumnFilterRemove={chunkDt.removeColumnFilter}
                      onClearAll={chunkDt.clearAllFilters}
                      getUniqueValues={getChunkUniqueValues}
                      totalFiltered={filteredProfiles.length}
                      totalAll={sortedProfiles.length}
                      searchPlaceholder="Search profiles..."
                    />
                    {pagedChunkProfiles.length === 0 ? (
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
                          {!chunkDt.state.hiddenColumns.includes('name') && <ResizableTableHead
                            width={columnWidths.name}
                            onResize={(width) => handleColumnResize("name", width)}
                            minWidth={150}
                            columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={chunkDt.state} columns={CHUNK_COLUMNS} onSort={handleColumnSort} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} getUniqueValues={getChunkUniqueValues} />}
                          >
                            <ChunkSortHeader label="Name" field="name" sortField={chunkSortField} sortDir={chunkSortDir} onSort={handleChunkSort} />
                          </ResizableTableHead>}
                          {!chunkDt.state.hiddenColumns.includes('description') && <ResizableTableHead
                            width={columnWidths.description}
                            onResize={(width) => handleColumnResize("description", width)}
                            minWidth={250}
                            columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={chunkDt.state} columns={CHUNK_COLUMNS} onSort={handleColumnSort} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} getUniqueValues={getChunkUniqueValues} />}
                          >
                            <ChunkSortHeader label="Description" field="description" sortField={chunkSortField} sortDir={chunkSortDir} onSort={handleChunkSort} />
                          </ResizableTableHead>}
                          {!chunkDt.state.hiddenColumns.includes('type') && <ResizableTableHead
                            width={columnWidths.type}
                            onResize={(width) => handleColumnResize("type", width)}
                            minWidth={200}
                            columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={chunkDt.state} columns={CHUNK_COLUMNS} onSort={handleColumnSort} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} getUniqueValues={getChunkUniqueValues} />}
                          >
                            <ChunkSortHeader label="Type" field="type" sortField={chunkSortField} sortDir={chunkSortDir} onSort={handleChunkSort} />
                          </ResizableTableHead>}
                          {!chunkDt.state.hiddenColumns.includes('created') && <ResizableTableHead
                            width={columnWidths.created}
                            onResize={(width) => handleColumnResize("created", width)}
                            minWidth={120}
                            columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={chunkDt.state} columns={CHUNK_COLUMNS} onSort={handleColumnSort} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} filterable={false} />}
                          >
                            <ChunkSortHeader label="Creation Date" field="created" sortField={chunkSortField} sortDir={chunkSortDir} onSort={handleChunkSort} />
                          </ResizableTableHead>}
                          <ActorAttributionHeader column="created_by_name" controls={{ state: chunkDt.state, columns: CHUNK_COLUMNS, onSort: handleColumnSort, onFilterChange: chunkDt.setColumnFilter, onFilterRemove: chunkDt.removeColumnFilter, onToggleHidden: chunkDt.toggleHiddenColumn, onShowAll: chunkDt.showAllColumns, getUniqueValues: getChunkUniqueValues }} />
                          {!chunkDt.state.hiddenColumns.includes('updated') && <ResizableTableHead
                            width={columnWidths.updated}
                            onResize={(width) => handleColumnResize("updated", width)}
                            minWidth={120}
                            columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={chunkDt.state} columns={CHUNK_COLUMNS} onSort={handleColumnSort} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} filterable={false} />}
                          >
                            <ChunkSortHeader label="Modified date" field="updated" sortField={chunkSortField} sortDir={chunkSortDir} onSort={handleChunkSort} />
                          </ResizableTableHead>}
                          <ActorAttributionHeader column="updated_by_name" controls={{ state: chunkDt.state, columns: CHUNK_COLUMNS, onSort: handleColumnSort, onFilterChange: chunkDt.setColumnFilter, onFilterRemove: chunkDt.removeColumnFilter, onToggleHidden: chunkDt.toggleHiddenColumn, onShowAll: chunkDt.showAllColumns, getUniqueValues: getChunkUniqueValues }} />
                          <ResizableTableHead
                            width={columnWidths.action}
                            onResize={(width) => handleColumnResize("action", width)}
                            minWidth={180}
                            columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={chunkDt.state} columns={CHUNK_COLUMNS} onFilterChange={chunkDt.setColumnFilter} onFilterRemove={chunkDt.removeColumnFilter} onToggleHidden={chunkDt.toggleHiddenColumn} onShowAll={chunkDt.showAllColumns} filterable={false} hideable={false} />}
                          >
                            Actions
                          </ResizableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedChunkProfiles.length === 0 ? (
                          <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No profiles match the current filters.</TableCell></TableRow>
                        ) : pagedChunkProfiles.map((profile) => (
                          <TableRow key={profile.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenProfile(profile)}>
                            {!chunkDt.state.hiddenColumns.includes('name') && <TableCell>
                              <div className="flex space-x-3">
                                <div className="p-1.5 bg-muted rounded"><FileText className="w-4 h-4 text-muted-foreground" /></div>
                                <div><p className="font-medium">{profile.name}</p></div>
                              </div>
                            </TableCell>}
                            {!chunkDt.state.hiddenColumns.includes('description') && <TableCell>
                              <p className="text-sm text-muted-foreground line-clamp-2">{profile.description || "-"}</p>
                            </TableCell>}
                            {!chunkDt.state.hiddenColumns.includes('type') && <TableCell>
                              <p className="text-sm">{profile.type || ""}</p>
                            </TableCell>}
                            {!chunkDt.state.hiddenColumns.includes('created') && <TableCell>
                              <span className="text-sm text-muted-foreground">
                                {profile.createdAt || profile.created_at ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : "-"}
                              </span>
                            </TableCell>}
                            <ActorAttributionCell column="created_by_name" actorId={profile.created_by} actorName={profile.created_by_name} hiddenColumns={chunkDt.state.hiddenColumns} />
                            {!chunkDt.state.hiddenColumns.includes('updated') && <TableCell>
                              <span className="text-sm text-muted-foreground">
                                {profile.updatedAt || profile.updated_at ? new Date(profile.updatedAt || profile.updated_at!).toLocaleDateString() : "-"}
                              </span>
                            </TableCell>}
                            <ActorAttributionCell column="updated_by_name" actorId={profile.updated_by} actorName={profile.updated_by_name} hiddenColumns={chunkDt.state.hiddenColumns} />
                            <TableCell>
                              <div className="flex space-x-2">
                                <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleOpenProfile(profile); }}>
                                  <FolderOpen className="w-4 h-4 mr-1" />Open
                                </Button>
                                <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleEvaluateProfile(profile); }}><Play className="w-4 h-4 mr-1" />Evaluate</Button>
                                <Button variant="destructive" size="sm" onClick={(e) => handleDeleteClick(profile.id, profile.name, e)}>
                                  <Trash className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </div>)}
                    <DataTablePagination
                      page={chunkDt.state.page}
                      pageSize={chunkDt.state.pageSize}
                      total={filteredProfiles.length}
                      onPageChange={chunkDt.setPage}
                      onPageSizeChange={chunkDt.setPageSize}
                      pageSizeOptions={[5, 10, 25]}
                    />
                    </div>
                  )}
                </CardContent>
              </Card>
              )}

              {/* Full Width Create/Edit Form - Two Column Layout */}
              {isCreating && (
                <div className="space-y-4">
                  {/* Header */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="group gap-2 pr-4 transition-all duration-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700"
                        onClick={() => {
                          if (originalFormData && JSON.stringify(formData) !== JSON.stringify(originalFormData)) {
                            setShowUnsavedDialog(true);
                          } else {
                            setIsCreating(false);
                            setIsEditing(false);
                            setEditingProfileId(null);
                            setOriginalProfileName("");
                            setOriginalFormData(null);
                          }
                        }}
                      >
                        <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
                        Back
                      </Button>
                      <div>
                        <h2 className={`text-lg font-semibold ${isEditing ? "text-orange-800" : "text-foreground"}`}>
                          {isEditing ? "Edit Chunking Profile" : "Configure Chunking Profile"}
                        </h2>
                        <p className="text-sm text-muted-foreground mt-1">
                          Select a chunking type and configure the required settings for document chunking
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Side-by-side layout: Form left, Chunking Details right */}
                  <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-6 items-start">
                    {/* Left Column - Form & Actions */}
                    <div className="space-y-4">
                      <Card>
                        <CardContent className="p-5 space-y-5">
                            {/* Backend validation messages not attached to a
                                specific field. Rendered verbatim. */}
                            {saveErrors.errors.formLevel.length > 0 && (
                              <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
                                {saveErrors.errors.formLevel.map((err, i) => (
                                  <p key={i} className="text-sm text-destructive">{err.message}</p>
                                ))}
                              </div>
                            )}
                            <div className="space-y-3">
                              <div className="flex items-center gap-1">
                                <Label htmlFor="profile-name" className="text-sm font-semibold">
                                  Profile Name *
                                </Label>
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
                                  className={isEditing ? "bg-muted cursor-not-allowed" : ""}
                                />
                              </FieldErrorPopover>
                              {errorsForField(saveErrors.errors, "name").map((err, i) => (
                                <p key={i} className="text-xs text-destructive">{err.message}</p>
                              ))}
                            </div>

                            <hr className="border-border" />

                            <div className="space-y-3">
                              <Label htmlFor="chunking-description" className="text-sm font-semibold">
                                Description
                              </Label>
                              <Textarea
                                id="chunking-description"
                                value={formData.description}
                                onChange={(e) =>
                                  setFormData({ ...formData, description: e.target.value })
                                }
                                placeholder="Enter chunking profile description"
                                rows={3}
                              />
                            </div>

                            <hr className="border-border" />

                            <div className="space-y-3">
                              <Label className="text-sm font-semibold">Chunking Type *</Label>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="w-full justify-between h-auto py-3"
                                  >
                                    {enrichedSelectedChunkingOption ? (
                                      <div className="flex items-center gap-2 text-left">
                                        <span className="text-lg">{enrichedSelectedChunkingOption.icon}</span>
                                        <span className="font-medium">{enrichedSelectedChunkingOption.label}</span>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">
                                        {isLoadingChunkingCreateOptions
                                          ? "Loading chunking types..."
                                          : "Select a chunking type"}
                                      </span>
                                    )}
                                    <ChevronDown className="w-4 h-4 ml-2 opacity-50" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  className="w-[520px] max-h-[420px] overflow-y-auto"
                                  align="start"
                                >
                                  <DropdownMenuLabel className="flex items-center gap-2">
                                    <FileText className="w-4 h-4" />
                                    Select Chunking Type
                                  </DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  {isLoadingChunkingCreateOptions ? (
                                    <div className="flex items-center justify-center py-6">
                                      <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                                      <span className="ml-2 text-sm text-muted-foreground">
                                        Loading chunking types...
                                      </span>
                                    </div>
                                  ) : availableChunkingOptions.length === 0 ? (
                                    <div className="text-center py-6 text-sm text-muted-foreground">
                                      No chunking types available
                                    </div>
                                  ) : (
                                    availableChunkingOptions.map((option) => {
                                      const enriched = getEnrichedChunkingOption(option);
                                      return (
                                        <DropdownMenuItem
                                          key={option.value}
                                          className={`flex flex-col items-start p-3 cursor-pointer border-l-4 ${
                                            formData.chunkingTypeValue === option.value
                                              ? "bg-blue-50 border-l-blue-500"
                                              : "border-l-transparent"
                                          }`}
                                          onClick={() => {
                                            const isFixed =
                                              normalizeChunkingKey(option.value) ===
                                              "fixedcharacters";
                                            setFormData((prev) => ({
                                              ...prev,
                                              chunkingTypeValue: option.value,
                                              chunkType: chunkingOptionToUiType(option.value),
                                              chunkSize: isFixed ? (prev.chunkSize || 500) : 0,
                                              chunkOverlap: isFixed ? (prev.chunkOverlap || 50) : 0,
                                            }));
                                          }}
                                        >
                                          <div className="flex items-start justify-between w-full gap-2">
                                            <div className="flex items-start gap-3 min-w-0">
                                              <span className="text-xl flex-shrink-0 mt-0.5">{enriched.icon}</span>
                                              <div className="min-w-0 flex-1">
                                                <div className="font-medium text-sm leading-tight">{option.label}</div>
                                                <div className="flex items-center gap-1 mt-0.5">
                                                  {option.licensing === "Licensed" ? (
                                                    <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                                                      <Lock className="w-3 h-3" />
                                                      Licensed
                                                    </span>
                                                  ) : (
                                                    <span className="inline-flex items-center gap-1 text-xs text-green-600">
                                                      <CheckCircle className="w-3 h-3" />
                                                      Open Source
                                                    </span>
                                                  )}
                                                </div>
                                                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{enriched.purpose}</p>
                                                <span
                                                  className={`inline-block text-xs font-medium px-2 py-0.5 rounded mt-1 ${
                                                    enriched.speed === "Very Fast"
                                                      ? "text-green-600 bg-green-50"
                                                      : enriched.speed === "Fast"
                                                        ? "text-blue-600 bg-blue-50"
                                                        : "text-yellow-600 bg-yellow-50"
                                                  }`}
                                                >
                                                  {enriched.speed}
                                                </span>
                                              </div>
                                            </div>
                                            {option.is_default && (
                                              <Badge variant="secondary" className="text-xs flex-shrink-0">
                                                Default
                                              </Badge>
                                            )}
                                          </div>
                                        </DropdownMenuItem>
                                      );
                                    })
                                  )}
                                  {/* Explain a shortened list rather than letting
                                      strategies vanish without a word. */}
                                  {withheldChunkingOptions.length > 0 && (
                                    <div className="px-3 py-2 text-xs text-muted-foreground border-t">
                                      {withheldChunkingOptions.length} chunking{" "}
                                      {withheldChunkingOptions.length === 1 ? "type is" : "types are"}{" "}
                                      not available in this deployment because no worker is installed
                                      for {withheldChunkingOptions.length === 1 ? "it" : "them"}.
                                    </div>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>

                            {/* Fields the chosen strategy declares that this page
                                does not hand-build — e.g. SentencesPerChunk for
                                sentence chunking, ExcludeFurniture for semantic.
                                Driven entirely by the backend schema. */}
                            <ChunkingSchemaFields
                              strategyValue={formData.chunkingTypeValue}
                              values={strategyExtras}
                              onChange={setStrategyExtras}
                              errors={saveErrors.errors}
                            />

                            {normalizeChunkingKey(formData.chunkingTypeValue) ===
                              "fixedcharacters" && (
                              <>
                                <hr className="border-border" />
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <div className="space-y-3">
                                    <Label htmlFor="chunk-size">Chunk Size (characters) *</Label>
                                    <Input
                                      id="chunk-size"
                                      type="number"
                                      min={1}
                                      value={formData.chunkSize}
                                      onChange={(e) =>
                                        setFormData({
                                          ...formData,
                                          chunkSize: parseInt(e.target.value, 10) || 0,
                                        })
                                      }
                                      placeholder="e.g., 500"
                                    />
                                    {errorsForField(saveErrors.errors, "ChunkSize").map((err, i) => (
                                      <p key={i} className="text-xs text-destructive">{err.message}</p>
                                    ))}
                                  </div>
                                  <div className="space-y-3">
                                    <Label htmlFor="chunk-overlap">Overlap (characters) *</Label>
                                    <Input
                                      id="chunk-overlap"
                                      type="number"
                                      min={0}
                                      value={formData.chunkOverlap}
                                      onChange={(e) =>
                                        setFormData({
                                          ...formData,
                                          chunkOverlap: parseInt(e.target.value, 10) || 0,
                                        })
                                      }
                                      placeholder="e.g., 50"
                                    />
                                    {/* "Overlap must be smaller than chunk size"
                                        is a BACKEND rule and arrives here as a
                                        422 — we never compute it ourselves. */}
                                    {errorsForField(saveErrors.errors, "ChunkOverlap").map((err, i) => (
                                      <p key={i} className="text-xs text-destructive">{err.message}</p>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )}

                            {["semanticchunking", "sentencechunking"].includes(
                              normalizeChunkingKey(formData.chunkingTypeValue),
                            ) && (
                              <>
                                <hr className="border-border" />
                                        
                                <div className="space-y-3">

                                  <div className="space-y-3">
                                          <Label className="text-sm font-semibold">Embedding Connection Profile *</Label>
                                          <Select
                                            value={formData.connectionProfile}
                                            onValueChange={(value) =>
                                              setFormData({ ...formData, connectionProfile: value, embeddingProvider: "", embeddingModel: "" })
                                            }
                                            disabled={isLoadingConnectionProfiles}
                                          >
                                            <SelectTrigger>
                                              <SelectValue
                                                placeholder={
                                                  isLoadingConnectionProfiles
                                                    ? "Loading profiles..."
                                                    : "Select a connection profile"
                                                }
                                              />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {connectionProfiles.length === 0 ? (
                                                <span className="text-muted-foreground">No connection profiles available</span>
                                              ) : (
                                                connectionProfiles.map((profile: any) => (
                                                  <SelectItem key={profile.id || profile.name} value={profile.name}>
                                                    {profile.name}
                                                  </SelectItem>
                                                ))
                                              )}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                  <div className="space-y-3">
                                    <Label className="text-sm font-semibold">Embedding Provider *</Label>
                                    <input
                                      className="flex h-9 w-full rounded-md border border-input bg-muted px-3 py-1 text-sm text-muted-foreground shadow-sm"
                                      value={formData.embeddingProvider}
                                      placeholder="Auto-populated from connection profile"
                                      readOnly
                                      disabled
                                    />
                                  </div>

                                  

                                  <div className="space-y-3">
                                    <Label className="text-sm font-semibold">Embedding Model *</Label>
                                    <Select
                                      value={formData.embeddingModel}
                                      onValueChange={(value) =>
                                        setFormData({ ...formData, embeddingModel: value })
                                      }
                                      disabled={isLoadingEmbeddingModels || !formData.connectionProfile}
                                    >
                                      <SelectTrigger>
                                        <SelectValue
                                          placeholder={
                                            !formData.connectionProfile
                                              ? "Select a connection profile first"
                                              : isLoadingEmbeddingModels
                                                ? "Loading models..."
                                                : "Select an embedding model"
                                          }
                                        />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {embeddingModels.length === 0 ? (
                                          <span className="text-muted-foreground">No models available</span>
                                        ) : (
                                          embeddingModels.map((model) => {
                                            const val = model.model_id || model.model_name || "";
                                            const label = model.display_name || model.model_id || model.model_name || "";
                                            return (
                                              <SelectItem key={val} value={val}>{label}</SelectItem>
                                            );
                                          })
                                        )}
                                      </SelectContent>
                                    </Select>
                                  </div>

                                </div>
                              </>
                            )}
                          </CardContent>
                      </Card>

                      <div className="flex justify-end gap-3 pt-4 border-t">
                        <Button
                          type="button"
                          onClick={() => {
                            if (originalFormData && JSON.stringify(formData) !== JSON.stringify(originalFormData)) {
                              setShowUnsavedDialog(true);
                            } else {
                              setIsCreating(false);
                              setIsEditing(false);
                              setEditingProfileId(null);
                              setOriginalProfileName("");
                              setOriginalFormData(null);
                            }
                          }}
                          variant="outline"
                          className="px-6"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleSaveProfile}
                          disabled={
                            !formData.name.trim() ||
                            !formData.chunkingTypeValue ||
                            (normalizeChunkingKey(formData.chunkingTypeValue) ===
                              "fixedcharacters" &&
                              (formData.chunkSize <= 0 || formData.chunkOverlap < 0))
                          }
                          className="px-6"
                        >
                          <Save className="w-4 h-4 mr-2" />
                          {isEditing ? "Update Profile" : "Save Chunking Profile"}
                        </Button>
                      </div>
                    </div>

                    {/* Right Column - Chunking Details Panel */}
                    <div className="min-w-0 lg:sticky lg:top-4">
                        {enrichedSelectedChunkingOption ? (
                          <Card>
                            <CardHeader className="py-3 px-4 border-b">
                              <CardTitle className="text-sm font-semibold text-foreground">
                                Chunking Details
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="p-0">
                              <Table className="w-full">
                                <TableBody>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground w-[40%]">
                                      Type Name
                                    </TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">
                                      <div className="flex items-center gap-2">
                                        <span>{enrichedSelectedChunkingOption.icon}</span>
                                        <span className="font-medium">{enrichedSelectedChunkingOption.label}</span>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Category</TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">Chunking</TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Performance</TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">{enrichedSelectedChunkingOption.speed || "�"}</TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Purpose</TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">{enrichedSelectedChunkingOption.purpose || "�"}</TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Best For</TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">{enrichedSelectedChunkingOption.bestFor || "�"}</TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Examples</TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">{enrichedSelectedChunkingOption.examples || "�"}</TableCell>
                                  </TableRow>
                                  <TableRow>
                                    <TableCell className="py-2.5 px-4 text-sm text-muted-foreground align-top">
                                      How It Works
                                    </TableCell>
                                    <TableCell className="py-2.5 px-4 text-sm">{enrichedSelectedChunkingOption.howItWorks || "�"}</TableCell>
                                  </TableRow>
                                </TableBody>
                              </Table>
                            </CardContent>
                          </Card>
                        ) : (
                          <Card className="h-full flex items-center justify-center bg-muted/20 border-dashed">
                            <CardContent className="text-center py-10">
                              <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                              <p className="text-sm text-muted-foreground">
                                Select a chunking type to view details
                              </p>
                            </CardContent>
                          </Card>
                        )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Delete Confirmation Dialog */}
            <DeleteConfirmationDialog
              open={deleteConfirmOpen}
              onOpenChange={setDeleteConfirmOpen}
              onConfirm={handleDeleteProfile}
              title="Delete Chunking Profile"
              description="Are you sure you want to delete this chunking profile? This action cannot be undone."
              itemName={profileToDelete?.name}
              itemLabel="Profile to be deleted:"
              buttonLabel="Delete Profile"
              isDeleting={false}
            />

            {/* Unsaved Changes Dialog */}
            <UnsavedChangesDialog
              open={showUnsavedDialog}
              onOpenChange={setShowUnsavedDialog}
              onDiscard={() => {
                setShowUnsavedDialog(false);
                setIsCreating(false);
                setIsEditing(false);
                setEditingProfileId(null);
                setOriginalProfileName("");
                setOriginalFormData(null);
              }}
              onSave={
                formData.name.trim()
                  ? async () => {
                      setShowUnsavedDialog(false);
                      await handleSaveProfile(new Event("submit") as any);
                    }
                  : undefined
              }
              changes={[
                ...(formData.name !== (originalFormData?.name || "")
                  ? ["Profile name"]
                  : []),
                ...(formData.description !== (originalFormData?.description || "")
                  ? ["Description"]
                  : []),
                ...(formData.chunkSize !== (originalFormData?.chunkSize || 500)
                  ? ["Chunk size"]
                  : []),
                ...(formData.chunkOverlap !==
                (originalFormData?.chunkOverlap || 50)
                  ? ["Chunk overlap"]
                  : []),
                ...(formData.chunkingTypeValue !==
                (originalFormData?.chunkingTypeValue || "")
                  ? ["Chunk type"]
                  : []),
              ]}
              isSaving={false}
              isUpdating={isEditing}
              isEditMode={isEditing}
            />
        </div>
      )}

      {/* Test Chunking Tab */}
      {false && (
          <div className="h-[calc(100vh-220px)]">
            <div className="grid grid-cols-[280px_1fr] gap-4 h-full">
              {/* Left Sidebar: Profile Selection Dropdowns */}
              <Collapsible
                open={!isDatasetSectionCollapsed}
                onOpenChange={(open) => setIsDatasetSectionCollapsed(!open)}
                className="flex flex-col gap-2.5 p-4 bg-card border border-border rounded-lg shadow-sm overflow-y-auto overflow-x-hidden min-w-0"
              >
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
                      }}
                      disabled={
                        isLoadingDatasets ||
                        datasets.length === 0
                      }
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue
                          placeholder={
                            isLoadingDatasets
                              ? "Loading datasets..."
                              : datasets.length === 0
                                ? "No datasets available"
                                : "Select a dataset"
                          }
                        />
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
                      }}
                      disabled={!selectedDataset || parserProfiles.length === 0}
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue
                          placeholder={
                            parserProfiles.length === 0
                              ? "No parsers available"
                              : "Select a parser"
                          }
                        />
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
                        setSelectedChunkingProfile("");
                        setSelectedDatasetFileId("");
                        setSelectedDatasetFileName("");
                      }}
                      disabled={!selectedDataset || !selectedParserProfile || textProcessingProfiles.length === 0}
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue
                          placeholder={
                            textProcessingProfiles.length === 0
                              ? "No profiles available"
                              : "Select a profile"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="max-w-[260px]">
                        {textProcessingProfiles.length === 0 ? (
                          <SelectItem value="none" disabled>
                            <div className="flex items-center space-x-2 text-muted-foreground">
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span>No Profile Available</span>
                            </div>
                          </SelectItem>
                        ) : (
                          textProcessingProfiles.map((profile: any) => (
                            <SelectItem key={profile.id} value={profile.id}>
                              <div className="flex items-center gap-2 w-full overflow-hidden">
                                <Settings className="w-4 h-4 flex-shrink-0" />
                                <span className="truncate">{profile.name}</span>
                              </div>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Select Chunking Profile */}
                  <div className="space-y-1.5 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                    <Label
                      htmlFor="chunking-profile-selection"
                      className="text-xs font-medium text-gray-700"
                    >
                      Select Chunking Profile
                    </Label>
                    <Select
                      value={selectedChunkingProfile}
                      onValueChange={(value) => {
                        setSelectedChunkingProfile(value);
                        // Find the profile and set its name for analysis
                        const selectedProfile = profiles.find(
                          (p: ChunkingProfile) =>
                            p.id === value || p.name === value,
                        );
                        if (selectedProfile) {
                          setSelectedProfileForAnalysis(selectedProfile.name);
                        }
                        setSelectedDatasetFileId("");
                        setSelectedDatasetFileName("");
                      }}
                      disabled={
                        !selectedDataset || !selectedParserProfile || !selectedTextProcessingProfile || profiles.length === 0
                      }
                    >
                      <SelectTrigger className="w-full h-9 overflow-hidden">
                        <SelectValue
                          placeholder={
                            profiles.length === 0
                              ? "No profiles available"
                              : "Select a profile"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="max-w-[260px]">
                        {profiles.length === 0 ? (
                          <SelectItem value="none" disabled>
                            <div className="flex items-center space-x-2 text-muted-foreground">
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span>No Profile Available</span>
                            </div>
                          </SelectItem>
                        ) : (
                          profiles.map((profile: ChunkingProfile) => (
                            <SelectItem
                              key={profile.id}
                              value={profile.id || profile.name}
                            >
                              <div className="flex items-center gap-2 w-full overflow-hidden">
                                <Settings className="w-4 h-4 flex-shrink-0" />
                                <span className="truncate">{profile.name}</span>
                              </div>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>


                  {/* Parsed Files - Collapsible Thumbnails */}
                  {selectedParserProfile &&
                    selectedDataset &&
                    parsedFiles.length > 0 && (
                      <Collapsible
                        open={!isParsedFilesSectionCollapsed}
                        onOpenChange={(open) =>
                          setIsParsedFilesSectionCollapsed(!open)
                        }
                        className="bg-white rounded border border-gray-200/40"
                      >
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full justify-between p-2.5"
                          >
                            <span className="text-xs font-medium text-gray-700">
                              Parsed Files ({parsedFiles.length})
                            </span>
                            {isParsedFilesSectionCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-2 space-y-2 max-h-[400px] overflow-y-auto">
                          {isLoadingParsedFiles ? (
                            <div className="flex items-center justify-center py-4">
                              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {parsedFiles.map((file) => (
                                <button
                                  key={file.file_id}
                                  className={`relative group aspect-square rounded border overflow-hidden transition-all ${
                                    selectedDatasetFileId === file.file_id &&
                                    isParsedFileSelected
                                      ? "ring-2 ring-blue-500/40 border-blue-300 bg-blue-50/30"
                                      : "border-gray-200 hover:shadow-sm hover:border-primary"
                                  }`}
                                  onClick={() => {
                                    setSelectedDatasetFileId(file.file_id);
                                    setSelectedDatasetFileName(file.file_name);
                                    setIsParsedFileSelected(true);
                                    setIsTextProcessedFileSelected(false);
                                    setIsChunkedFileSelected(false);
                                    loadParsedFilePreview(
                                      file.file_id,
                                      file.file_name,
                                      file.thumbnail,
                                    );
                                    setTestResults("");
                                    setTaskId(null);
                                    setTaskStatus(null);
                                    setTaskMessage(null);
                                    // Only expand parsed output, collapse others
                                    setIsParsedOutputExpanded(true);
                                    setIsProcessedOutputExpanded(false);
                                    setIsChunkingOutputExpanded(false);
                                  }}
                                >
                                  {file.thumbnail ? (
                                    <img
                                      src={
                                        file.thumbnail.startsWith("data:")
                                          ? file.thumbnail
                                          : file.thumbnail.startsWith("http")
                                            ? file.thumbnail
                                            : `data:image/png;base64,${file.thumbnail}`
                                      }
                                      alt={file.file_name}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                        const parent =
                                          e.currentTarget.parentElement;
                                        if (parent) {
                                          const fallback =
                                            parent.querySelector(
                                              ".fallback-icon",
                                            );
                                          if (fallback)
                                            fallback.classList.remove("hidden");
                                        }
                                      }}
                                    />
                                  ) : null}
                                  <div
                                    className={`w-full h-full flex items-center justify-center bg-gray-100 fallback-icon ${file.thumbnail ? "hidden" : ""}`}
                                  >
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

                  {/* Text Processed Files - Collapsible Thumbnails */}
                  {selectedParserProfile &&
                    selectedTextProcessingProfile &&
                    selectedDataset &&
                    textProcessedFiles.length > 0 && (
                      <Collapsible
                        open={!isTextProcessedFilesSectionCollapsed}
                        onOpenChange={(open) =>
                          setIsTextProcessedFilesSectionCollapsed(!open)
                        }
                        className="bg-white rounded border border-gray-200/40"
                      >
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full justify-between p-2.5"
                          >
                            <span className="text-xs font-medium text-gray-700">
                              Text Processed Files ({textProcessedFiles.length})
                            </span>
                            {isTextProcessedFilesSectionCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-2 space-y-2 max-h-[400px] overflow-y-auto">
                          {isLoadingTextProcessedFiles ? (
                            <div className="flex items-center justify-center py-4">
                              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {textProcessedFiles.map((file) => (
                                <button
                                  key={file.file_id}
                                  className={`relative group aspect-square rounded border overflow-hidden transition-all ${
                                    selectedDatasetFileId === file.file_id &&
                                    isTextProcessedFileSelected
                                      ? "ring-2 ring-blue-500/40 border-blue-300 bg-blue-50/30"
                                      : "border-gray-200 hover:shadow-sm hover:border-primary"
                                  }`}
                                  onClick={() => {
                                    setSelectedDatasetFileId(file.file_id);
                                    setSelectedDatasetFileName(file.file_name);
                                    setIsParsedFileSelected(false);
                                    setIsTextProcessedFileSelected(true);
                                    setIsChunkedFileSelected(false);
                                    loadTextProcessedFilePreview(
                                      file.file_id,
                                      file.file_name,
                                      file.thumbnail,
                                    );
                                    setTaskId(null);
                                    setTaskStatus(null);
                                    setTaskMessage(null);
                                    // Expand parsed output for reference, processed text for chunking input, collapse chunking output
                                    setIsParsedOutputExpanded(true);
                                    setIsProcessedOutputExpanded(true);
                                    setIsChunkingOutputExpanded(false);
                                  }}
                                >
                                  {file.thumbnail ? (
                                    <img
                                      src={
                                        file.thumbnail.startsWith("data:")
                                          ? file.thumbnail
                                          : file.thumbnail.startsWith("http")
                                            ? file.thumbnail
                                            : `data:image/png;base64,${file.thumbnail}`
                                      }
                                      alt={file.file_name}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                        const parent =
                                          e.currentTarget.parentElement;
                                        if (parent) {
                                          const fallback =
                                            parent.querySelector(
                                              ".fallback-icon",
                                            );
                                          if (fallback)
                                            fallback.classList.remove("hidden");
                                        }
                                      }}
                                    />
                                  ) : null}
                                  <div
                                    className={`w-full h-full flex items-center justify-center bg-gray-100 fallback-icon ${file.thumbnail ? "hidden" : ""}`}
                                  >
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

                  {/* Chunked Files - Collapsible Section */}
                  {selectedParserProfile &&
                    selectedTextProcessingProfile &&
                    selectedChunkingProfile &&
                    selectedDataset &&
                    chunkedFiles.length > 0 && (
                      <Collapsible
                        open={!isChunkedFilesSectionCollapsed}
                        onOpenChange={(open) =>
                          setIsChunkedFilesSectionCollapsed(!open)
                        }
                        className="bg-white rounded border border-green-200/60"
                      >
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full justify-between p-2.5"
                          >
                            <span className="text-xs font-medium text-green-700">
                              Chunked Files ({chunkedFiles.length})
                            </span>
                            {isChunkedFilesSectionCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-2 space-y-2 max-h-[400px] overflow-y-auto">
                          {isLoadingChunkedFiles ? (
                            <div className="flex items-center justify-center py-4">
                              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {chunkedFiles.map((file) => (
                                <button
                                  key={file.file_id}
                                  className={`relative group aspect-square rounded border overflow-hidden transition-all ${
                                    selectedDatasetFileId === file.file_id &&
                                    isChunkedFileSelected
                                      ? "ring-2 ring-green-500/40 border-green-400 bg-green-50/50"
                                      : "border-green-200 bg-green-50/30 hover:border-green-500 hover:shadow-sm"
                                  }`}
                                  onClick={() => {
                                    setSelectedDatasetFileId(file.file_id);
                                    setSelectedDatasetFileName(file.file_name);
                                    setIsParsedFileSelected(false);
                                    setIsTextProcessedFileSelected(false);
                                    setIsChunkedFileSelected(true);
                                    loadChunkedFilePreview(
                                      file.file_id,
                                      file.file_name,
                                      file.thumbnail,
                                    );
                                    setTaskId(null);
                                    setTaskStatus(null);
                                    setTaskMessage(null);
                                    // Expand parsed output for reference, chunking output for results, collapse processed text
                                    setIsParsedOutputExpanded(true);
                                    setIsProcessedOutputExpanded(false);
                                    setIsChunkingOutputExpanded(true);
                                  }}
                                >
                                  {file.thumbnail ? (
                                    <img
                                      src={
                                        file.thumbnail.startsWith("data:")
                                          ? file.thumbnail
                                          : file.thumbnail.startsWith("http")
                                            ? file.thumbnail
                                            : `data:image/png;base64,${file.thumbnail}`
                                      }
                                      alt={file.file_name}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                        const parent =
                                          e.currentTarget.parentElement;
                                        if (parent) {
                                          const fallback =
                                            parent.querySelector(
                                              ".fallback-icon",
                                            );
                                          if (fallback)
                                            fallback.classList.remove("hidden");
                                        }
                                      }}
                                    />
                                  ) : null}
                                  <div
                                    className={`w-full h-full flex items-center justify-center bg-green-100 fallback-icon ${file.thumbnail ? "hidden" : ""}`}
                                  >
                                    <FileText className="w-8 h-8 text-green-600" />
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
                </CollapsibleContent>
              </Collapsible>
              
              <div className="grid grid-cols-[1fr_320px] gap-4 h-full">
              {/* Center: Document Preview */}
              <Card className="flex flex-col h-full overflow-hidden">
                <CardHeader className="flex-shrink-0 pb-3">
                  <CardTitle className="text-base mb-2">
                    Document Preview
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    {taskId && (
                      <div className="text-xs text-green-700 px-2 py-1 bg-green-50 rounded border border-green-200">
                        <span className="font-medium">Task ID:</span>{" "}
                        <span className="font-mono">{taskId}</span>
                      </div>
                    )}
                    {(taskStatus || taskMessage) && (
                      <div className="text-xs text-amber-700 px-2 py-1 bg-amber-50 rounded border border-amber-200">
                        <span className="font-medium">Status:</span>{" "}
                        <span className="font-mono">
                          {taskStatus || "Unknown"}
                        </span>
                        {taskMessage ? ` - ${taskMessage}` : ""}
                      </div>
                    )}
                    {selectedDatasetFileName && (
                      <div className="text-xs text-blue-700 px-2 py-1 bg-blue-50 rounded border border-blue-200">
                        <span className="font-medium">File:</span>{" "}
                        <span className="font-mono truncate max-w-[200px]">
                          {selectedDatasetFileName}
                        </span>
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
                        <p className="text-lg font-medium mb-2">
                          No document selected
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Select a file from the Test File Load section
                        </p>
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
                    Execute chunking and view results
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 flex-1 overflow-y-auto overflow-x-hidden">
                  {/* Status/Progress Message */}
                  {processingStatus && (
                    <div
                      className={`p-3 rounded border ${
                        processingStatus.includes("Error") ||
                        processingStatus.includes("failed")
                          ? "bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800"
                          : processingStatus.includes("completed") ||
                              processingStatus.includes("success")
                            ? "bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800"
                            : "bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-800"
                      }`}
                    >
                      <p
                        className={`text-sm ${
                          processingStatus.includes("Error") ||
                          processingStatus.includes("failed")
                            ? "text-red-700 dark:text-red-300"
                            : processingStatus.includes("completed") ||
                                processingStatus.includes("success")
                              ? "text-green-700 dark:text-green-300"
                              : "text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {processingStatus}
                      </p>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex-shrink-0 space-y-2">
                    {(() => {
                      // Check if we have chunking processed output
                      let hasProcessedOutput = false;
                      try {
                        if (testResults && testResults.trim()) {
                          const parsed = JSON.parse(testResults);
                          // Check for actual content - empty arrays/null don't count
                          const hasResult = parsed.result && (Array.isArray(parsed.result) ? parsed.result.length > 0 : true);
                          const hasOutput = parsed.output && (Array.isArray(parsed.output) ? parsed.output.length > 0 : true);
                          const hasChunks = parsed.chunks && Array.isArray(parsed.chunks) && parsed.chunks.length > 0;
                          const hasChunkedOutput = parsed.chunked_output && (Array.isArray(parsed.chunked_output) ? parsed.chunked_output.length > 0 : true);
                          hasProcessedOutput = !!(
                            hasResult ||
                            hasOutput ||
                            hasChunks ||
                            hasChunkedOutput ||
                            parsed.status === "completed" ||
                            parsed.status === "success"
                          );
                        }
                      } catch {
                        hasProcessedOutput = false;
                      }

                      // For text processed files, only consider output as "processed" if we actually ran chunking (taskId exists)
                      // Otherwise testResults contains text processing output which is INPUT for chunking, not chunking results
                      const hasChunkingResults = isTextProcessedFileSelected
                        ? hasProcessedOutput && !!taskId
                        : hasProcessedOutput;

                      // Determine if we have a file/text ready for processing
                      const hasUnprocessedFile =
                        !!selectedDatasetFileId ||
                        (testDocument && testDocument.trim()) ||
                        (isTextProcessedFileSelected && testResults && testResults.trim());

                      // If a chunked file is selected, only show View Full Results button
                      if (isChunkedFileSelected) {
                        // Still loading the file data
                        if (isLoadingPreloadedFile) {
                          return (
                            <div className="text-center py-4 text-muted-foreground">
                              <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin" />
                              <p className="text-sm">
                                Loading chunking results...
                              </p>
                            </div>
                          );
                        }
                        // Loading done and results available
                        if (testResults && testResults.trim()) {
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
                        }
                        // Loading done but no results
                        return (
                          <div className="text-center py-4 text-muted-foreground">
                            <p className="text-sm">
                              No chunking results found for this file.
                            </p>
                          </div>
                        );
                      }

                      // Chunking results available - show View Full Results + Save (no Process button - matches parser pattern)
                      if (hasChunkingResults && !isAnalyzing && !isCreatingTask) {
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
                                    await saveChunkingOutput();
                                    await loadChunkedFiles();
                                    setIsChunkedFilesSectionCollapsed(false);
                                  } else {
                                    downloadResultsJson();
                                  }
                                } catch (err) {
                                  // save error handled silently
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
                      }

                      // Task created but no results yet - show View Results + disabled Save (matches parser pattern)
                      if (taskId && !hasChunkingResults && !isCreatingTask) {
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
                      }

                      // No task yet - show Process button (matches parser pattern)
                      // Enable when: file/text is available AND chunking profile is selected
                      const canProcess =
                        !!hasUnprocessedFile && !!selectedProfileForAnalysis;
                      return (
                        <Button
                          onClick={async () => {
                            console.log("?? [Chunking] Process button clicked");
                            console.log("  isTextProcessedFileSelected:", isTextProcessedFileSelected);
                            console.log("  isParsedFileSelected:", isParsedFileSelected);
                            console.log("  selectedProfileForAnalysis:", selectedProfileForAnalysis);
                            console.log("  selectedDatasetFileId:", selectedDatasetFileId);
                            console.log("  testDocument length:", testDocument?.length || 0);
                            console.log("  testResults length:", testResults?.length || 0);
                            const id = await createChunkingTask();
                            console.log("?? [Chunking] Task creation result:", id ? `Task ID: ${id}` : "FAILED");
                          }}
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

                  {/* Chunking Output - collapsible */}
                  {testResults && (
                    <Collapsible
                      open={isChunkingOutputExpanded}
                      onOpenChange={setIsChunkingOutputExpanded}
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
                            <span className="text-sm font-medium text-blue-600">Chunking Output</span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isChunkingOutputExpanded ? 'rotate-180' : ''}`}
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
                  {selectedDatasetFileId && !isChunkedFileSelected && (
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
                            <span className="text-sm font-medium text-green-600">
                              Parsed Output (parser_output)
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isParsedOutputExpanded ? "rotate-180" : ""}`}
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div
                          className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-3 max-h-[300px] overflow-auto cursor-pointer hover:bg-green-100 dark:hover:bg-green-900 transition-colors"
                          onClick={() => {
                            if (testDocument && testDocument.trim()) {
                              setOutputModalContent(testDocument);
                              setOutputModalTitle(
                                "Parsed Output (parser_output)",
                              );
                              setOutputModalOpen(true);
                            }
                          }}
                          title="Click to view in popup"
                        >
                          {testDocument && testDocument.trim() ? (
                            <>
                              <pre className="text-xs whitespace-pre-wrap break-words text-green-900 dark:text-green-100 font-mono">
                                {testDocument}
                              </pre>
                              <p className="text-xs text-green-600 dark:text-green-400 text-center mt-2 opacity-70">
                                Click to view in popup
                              </p>
                            </>
                          ) : (
                            <div className="text-center py-4 text-muted-foreground">
                              <p className="text-sm">
                                No parser_output found for this file.
                              </p>
                              <p className="text-xs mt-1">
                                Parse this file in the Test Parser page first.
                              </p>
                            </div>
                          )}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  )}

                  {!testResults && !taskId && (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                      <p>No results yet</p>
                      <p className="text-sm">
                        Load a file and run processing to see results
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
              </div>
            </div>
          </div>
      )}

      {/* Results Modal */}
      <Dialog
        open={resultModalOpen}
        onOpenChange={(open) => {
          setResultModalOpen(open);
          if (!open) setResultView("table");
        }}
      >
        <DialogContent className="max-w-7xl max-h-[90vh] w-[95vw] md:w-[90vw] lg:w-[85vw] p-0 gap-0 overflow-hidden [&>button]:hidden">
          <DialogHeader className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50 sticky top-0 z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                    <FileText className="w-4 h-4 text-blue-600" />
                  </div>
                  <DialogTitle className="text-lg font-semibold text-gray-900">
                    Chunking Results
                  </DialogTitle>
                </div>
                <Badge variant="secondary" className="text-xs shrink-0 hidden sm:inline-flex">
                  {selectedDatasetFileName ? `File: ${selectedDatasetFileName}` : 'Chunking Output'}
                </Badge>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-white rounded-lg p-1 border shadow-sm">
                  <Button
                    type="button"
                    size="sm"
                    variant={resultView === "table" ? "default" : "ghost"}
                    onClick={() => setResultView("table")}
                    className="h-7 px-3 text-xs"
                  >
                    Formatted
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={resultView === "json" ? "default" : "ghost"}
                    onClick={() => setResultView("json")}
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
                {selectedDatasetFileName ? `File: ${selectedDatasetFileName}` : 'Chunking Output'}
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-hidden bg-gray-50">
            <div className="h-[calc(90vh-140px)] overflow-auto p-6">
              {resultView === "table" ? (
                <div className="space-y-4">
                {(() => {
                  try {
                    const parsed = JSON.parse(testResults);
                    // Robust extraction: find chunks, parser_output, or any content array
                    const extractItems = (data: any): { items: any[]; type: 'chunks' | 'parser_output' | 'generic' } => {
                      if (!data || typeof data !== 'object') return { items: [], type: 'generic' };
                      if (Array.isArray(data)) return { items: data, type: 'generic' };

                      // Look for chunks first (deep traversal)
                      const findChunks = (d: any): any[] | null => {
                        if (!d || typeof d !== 'object') return null;
                        if (Array.isArray(d.chunks)) return d.chunks;
                        if (Array.isArray(d.chunks?.chunks)) return d.chunks.chunks;
                        if (d.result) { const r = findChunks(d.result); if (r) return r; }
                        if (d.output) {
                          const o = typeof d.output === 'string' ? (() => { try { return JSON.parse(d.output); } catch { return null; } })() : d.output;
                          const r = findChunks(o); if (r) return r;
                        }
                        if (d.output_json) {
                          const oj = typeof d.output_json === 'string' ? (() => { try { return JSON.parse(d.output_json); } catch { return null; } })() : d.output_json;
                          const r = findChunks(oj); if (r) return r;
                        }
                        if (d.chunking_output) { const r = findChunks(d.chunking_output); if (r) return r; }
                        if (d.chunked_output) { const r = findChunks(d.chunked_output); if (r) return r; }
                        if (d.data) { const r = findChunks(d.data); if (r) return r; }
                        return null;
                      };
                      const chunks = findChunks(data);
                      if (chunks && chunks.length > 0) return { items: chunks, type: 'chunks' };

                      // Fallback: look for parser_output / processed_text arrays (deep traversal)
                      const findContentArray = (d: any): any[] | null => {
                        if (!d || typeof d !== 'object') return null;
                        if (Array.isArray(d.parser_output)) return d.parser_output;
                        if (Array.isArray(d.processed_text)) return d.processed_text;
                        if (d.result) { const r = findContentArray(d.result); if (r) return r; }
                        if (d.output && typeof d.output === 'object' && !Array.isArray(d.output)) {
                          const r = findContentArray(d.output); if (r) return r;
                        }
                        if (d.output_json) {
                          const oj = typeof d.output_json === 'string' ? (() => { try { return JSON.parse(d.output_json); } catch { return null; } })() : d.output_json;
                          if (oj) { const r = findContentArray(oj); if (r) return r; }
                        }
                        return null;
                      };
                      const contentArr = findContentArray(data);
                      if (contentArr && contentArr.length > 0) return { items: contentArr, type: 'parser_output' };

                      return { items: [], type: 'generic' };
                    };
                    const { items, type: itemType } = extractItems(parsed);

                    if (Array.isArray(items) && items.length > 0) {
                      if (itemType === 'chunks') {
                        // Render as chunk table
                        return (
                          <div className="border rounded-lg overflow-hidden">
                            <Table>
                              <TableHeader>
                                <TableRow className="bg-gray-50">
                                  <TableHead className="font-semibold w-16">
                                    #
                                  </TableHead>
                                  <TableHead className="font-semibold">
                                    Chunk Text
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {items.map((chunk: any, idx: number) => {
                                  const chunkText =
                                    typeof chunk === "string"
                                      ? chunk
                                      : chunk.text || "";
                                  const chunkIndex = chunk.chunk_index ?? idx;
                                  return (
                                    <TableRow key={idx}>
                                      <TableCell className="font-mono text-xs text-center">
                                        {chunkIndex}
                                      </TableCell>
                                      <TableCell className="max-w-2xl">
                                        <div className="text-sm whitespace-pre-wrap break-words">
                                          {chunkText}
                                        </div>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        );
                      } else {
                        // Render as content table (parser_output / processed_text items)
                        return (
                          <div className="border rounded-lg overflow-hidden">
                            <Table>
                              <TableHeader>
                                <TableRow className="bg-gray-50">
                                  <TableHead className="font-semibold w-16">
                                    #
                                  </TableHead>
                                  <TableHead className="font-semibold">
                                    Content
                                  </TableHead>
                                  <TableHead className="font-semibold w-24">
                                    Type
                                  </TableHead>
                                  <TableHead className="font-semibold w-20">
                                    Page
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {items.map((item: any, idx: number) => (
                                  <TableRow key={idx}>
                                    <TableCell className="font-mono text-xs text-center">
                                      {idx + 1}
                                    </TableCell>
                                    <TableCell className="max-w-2xl">
                                      <div className="text-sm whitespace-pre-wrap break-words">
                                        {typeof item === "string"
                                          ? item
                                          : item.text ||
                                            item.content ||
                                            JSON.stringify(item, null, 2)}
                                      </div>
                                    </TableCell>
                                    <TableCell className="text-xs">
                                      {item.type || "-"}
                                    </TableCell>
                                    <TableCell className="font-mono text-xs">
                                      {item.page || "-"}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        );
                      }
                    } else {
                      // Fallback: show all key-value pairs like Text Processing
                      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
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
                                        {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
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
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <div className="text-sm text-gray-500 italic">Empty</div>
                        </div>
                      );
                    }
                  } catch (error) {
                    return (
                      <div className="bg-white rounded-lg shadow-sm border p-6">
                        <pre className="text-sm whitespace-pre-wrap font-mono text-red-800 break-words">{testResults}</pre>
                      </div>
                    );
                  }
                })()}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-lg p-4 border">
                <pre className="text-xs whitespace-pre-wrap break-words font-mono">
                  {testResults}
                </pre>
              </div>
            )}
            </div>
          </div>
          <DialogFooter className="px-6 py-4 border-t bg-gray-50 flex-shrink-0">
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-muted-foreground">
                {(() => {
                  try {
                    const parsed = JSON.parse(testResults);
                    // Use same robust extraction logic as table parsing
                    const findChunks = (d: any): any[] | null => {
                      if (!d || typeof d !== 'object') return null;
                      if (Array.isArray(d.chunks)) return d.chunks;
                      if (Array.isArray(d.chunks?.chunks)) return d.chunks.chunks;
                      if (d.result) { const r = findChunks(d.result); if (r) return r; }
                      if (d.output) { const o = typeof d.output === 'string' ? (() => { try { return JSON.parse(d.output); } catch { return null; } })() : d.output; const r = findChunks(o); if (r) return r; }
                      if (d.output_json) { const oj = typeof d.output_json === 'string' ? (() => { try { return JSON.parse(d.output_json); } catch { return null; } })() : d.output_json; const r = findChunks(oj); if (r) return r; }
                      if (d.chunking_output) { const r = findChunks(d.chunking_output); if (r) return r; }
                      if (d.chunked_output) { const r = findChunks(d.chunked_output); if (r) return r; }
                      if (d.data) { const r = findChunks(d.data); if (r) return r; }
                      return null;
                    };
                    const chunks = findChunks(parsed);
                    if (chunks && chunks.length > 0) return `${chunks.length} chunks`;
                    // Fallback: count parser_output or processed_text items
                    const findContent = (d: any): any[] | null => {
                      if (!d || typeof d !== 'object') return null;
                      if (Array.isArray(d.parser_output)) return d.parser_output;
                      if (Array.isArray(d.processed_text)) return d.processed_text;
                      if (d.result) { const r = findContent(d.result); if (r) return r; }
                      if (d.output && typeof d.output === 'object') { const r = findContent(d.output); if (r) return r; }
                      return null;
                    };
                    const content = findContent(parsed);
                    if (content && content.length > 0) return `${content.length} items`;
                    return "Results available";
                  } catch {
                    return "Results available";
                  }
                })()}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={downloadResultsJson}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download JSON
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => setResultModalOpen(false)}
                >
                  Close
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Output Viewing Modal - for parser_output and processed_text */}
      <Dialog
        open={outputModalOpen}
        onOpenChange={(open) => {
          setOutputModalOpen(open);
          if (!open) setOutputView("table");
        }}
      >
        <DialogContent className="max-w-7xl max-h-[90vh] w-[95vw] md:w-[90vw] lg:w-[85vw] p-0 gap-0 flex flex-col overflow-hidden [&>button]:hidden">
          <DialogHeader className="px-6 py-4 border-b bg-gradient-to-r from-green-50 to-emerald-50 flex-shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-green-600" />
                </div>
                <DialogTitle className="text-lg font-semibold text-gray-900 truncate">
                  {outputModalTitle}
                </DialogTitle>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-white rounded-lg p-1 border">
                  <Button
                    variant={outputView === "table" ? "default" : "ghost"}
                    size="sm"
                    onClick={() => setOutputView("table")}
                    className="h-7 px-3 text-xs"
                  >
                    <List className="w-3 h-3 mr-1" />
                    Table
                  </Button>
                  <Button
                    variant={outputView === "json" ? "default" : "ghost"}
                    size="sm"
                    onClick={() => setOutputView("json")}
                    className="h-7 px-3 text-xs"
                  >
                    <FileText className="w-3 h-3 mr-1" />
                    JSON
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
          <div
            className="flex-1 overflow-auto p-6"
            style={{ maxHeight: "calc(90vh - 140px)" }}
          >
            {outputView === "table" ? (
              <div className="space-y-4">
                {(() => {
                  try {
                    const parsed = JSON.parse(outputModalContent);
                    // Handle parser_output array
                    const items =
                      parsed.parser_output ||
                      parsed.processed_text ||
                      parsed.result ||
                      (Array.isArray(parsed) ? parsed : null);

                    if (Array.isArray(items) && items.length > 0) {
                      return (
                        <div className="border rounded-lg overflow-hidden">
                          <Table>
                            <TableHeader>
                              <TableRow className="bg-gray-50">
                                <TableHead className="font-semibold w-16">
                                  #
                                </TableHead>
                                <TableHead className="font-semibold">
                                  Content
                                </TableHead>
                                <TableHead className="font-semibold w-24">
                                  Type
                                </TableHead>
                                <TableHead className="font-semibold w-20">
                                  Page
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {items.map((item: any, idx: number) => (
                                <TableRow key={idx}>
                                  <TableCell className="font-mono text-xs">
                                    {idx + 1}
                                  </TableCell>
                                  <TableCell className="max-w-2xl">
                                    <div className="text-sm whitespace-pre-wrap break-words">
                                      {typeof item === "string"
                                        ? item
                                        : item.text ||
                                          item.content ||
                                          JSON.stringify(item, null, 2)}
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {item.type || "-"}
                                  </TableCell>
                                  <TableCell className="font-mono text-xs">
                                    {item.page || "-"}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      );
                    } else if (typeof items === "string") {
                      // Handle processed_text as plain text
                      return (
                        <div className="bg-gray-50 rounded-lg p-4 border">
                          <pre className="text-sm whitespace-pre-wrap break-words font-mono">
                            {items}
                          </pre>
                        </div>
                      );
                    } else {
                      // Fallback - show as formatted JSON in a styled container
                      return (
                        <div className="bg-gray-50 rounded-lg p-4 border">
                          <pre className="text-xs whitespace-pre-wrap break-words font-mono">
                            {JSON.stringify(parsed, null, 2)}
                          </pre>
                        </div>
                      );
                    }
                  } catch (error) {
                    return (
                      <div className="bg-gray-50 rounded-lg p-4 border">
                        <pre className="text-sm whitespace-pre-wrap break-words font-mono">
                          {outputModalContent}
                        </pre>
                      </div>
                    );
                  }
                })()}
              </div>
            ) : (
              <div className="bg-gray-50 rounded-lg p-4 border">
                <pre className="text-xs whitespace-pre-wrap break-words font-mono">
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
          <DialogFooter className="px-6 py-4 border-t bg-gray-50 flex-shrink-0">
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-muted-foreground">
                {(() => {
                  try {
                    const parsed = JSON.parse(outputModalContent);
                    const items =
                      parsed.parser_output ||
                      parsed.processed_text ||
                      parsed.result ||
                      (Array.isArray(parsed) ? parsed : null);
                    if (Array.isArray(items)) {
                      return `${items.length} items`;
                    }
                    return `${outputModalContent.length} characters`;
                  } catch {
                    return `${outputModalContent.length} characters`;
                  }
                })()}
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
                    const blob = new Blob([downloadContent], {
                      type: "application/json",
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${outputModalTitle.replace(/\s+/g, "_").toLowerCase()}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    // toast({ title: "Downloaded", description: "Output downloaded as JSON file.", variant: "success", duration: 3000 });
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
      </Dialog>
    </div>
  );
}
