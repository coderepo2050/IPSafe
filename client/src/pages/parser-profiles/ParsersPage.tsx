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
import { Link, useLocation } from "wouter";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActorAttributionCell, ActorAttributionHeader, type ActorAttributionFields } from "@/components/ActorAttributionColumns";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { featureFlags, isParserVisible } from "@/lib/featureFlags";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import {
  FeatureFlagTooltip,
  logFeatureFlagDebug,
} from "@/components/FeatureFlagDebug";
import type { ParserProfile, InsertParserProfile } from "@shared/schema";
import { testFilesApi } from "@/services/testFilesApi";
import { DeleteConfirmationDialog, UnsavedChangesDialog } from "@/components/ConfirmationDialog";
import { validateProfileName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
// Headless profile work lives in ./headless/ rather than in this already-long file.
import {
  useProfileSaveErrors,
  ConnectionProfileSelect,
  ModelSelect,
} from "@/components/profile-form";
import { errorsForField, parseFieldErrors } from "@/lib/profileErrors";
import { evaluateWhen } from "@/types/profileSchema";
import { ProfileNameHelpTooltip } from "@/components/ui/help-tooltip";
import { useCapabilities } from "@/contexts/CapabilitiesContext";
import {
  mapCapabilitiesToParserTypes,
  type ParserType,
  type ConfigField,
} from "@/utils/capabilityMapper";
import { DatabaseErrorBanner } from "@/components/DatabaseErrorBanner";
import {
  Plus,
  Search,
  FileText,
  Cpu,
  Cloud,
  Trash2,
  Upload,
  X,
  ArrowLeft,
  Play,
  Loader2,
  FolderOpen,
  Save,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Grid3X3,
  List,
  Settings,
  SlidersHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Info,
  Zap,
  Lightbulb,
  Target,
  FileSearch,
  Sparkles,
  Download,
  Copy,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  CheckCircle,
  Lock,
} from "lucide-react";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { DocumentViewer } from "@/components/DocumentViewer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  ResizableTableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ParserSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type ParserSortDir = 'asc' | 'desc';

const PARSER_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "created_by_name", label: "Created by", filterable: true, searchable: true },
  { key: "updated_by_name", label: "Modified by", filterable: true, searchable: true },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

function ParserSortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: ParserSortField;
  sortField: ParserSortField;
  sortDir: ParserSortDir;
  onSort: (field: ParserSortField) => void;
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

export default function ParsersPage() {
  const [, setLocation] = useLocation();
  const activeTab = "manage" as const;
  const [currentView, setCurrentView] = useState<"landing" | "new">("landing");
  const [viewMode, setViewMode] = useState<"cards" | "list">("list");
  const [selectedParsers, setSelectedParsers] = useState<string[]>([]);
  const [selectedParserType, setSelectedParserType] = useState<string>("");
  const [selectedParserForAnalysis, setSelectedParserForAnalysis] =
    useState<string>("");
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [isUploadedFileResult, setIsUploadedFileResult] = useState(false); // Track if result is from uploaded file vs sample document
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null); // Track task status: submitted/pending/failure
  const [taskMessage, setTaskMessage] = useState<string | null>(null);
  const [isManuallyCleared, setIsManuallyCleared] = useState(false); // Track if user manually cleared
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isCreating, setIsCreating] = useState(false); // Track if we're creating a new parser
  const [isEditing, setIsEditing] = useState(false); // Track if we're editing an existing parser
  const [editingParserId, setEditingParserId] = useState<string | null>(null); // Track which parser we're editing
  const [sidePanelWidth, setSidePanelWidth] = useState(570); // Side panel width in pixels (Name: 250px + Description: 300px + padding: 20px)
  const [isResizing, setIsResizing] = useState(false); // Track if user is resizing
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false); // Track if advanced settings are visible
  const [originalParserName, setOriginalParserName] = useState<string | null>(
    null,
  ); // Track original parser name for updates
  const [originalParserFormData, setOriginalParserFormData] = useState<any>(null);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false); // Control results modal
  const [resultView, setResultView] = useState<"table" | "json">("table"); // Control results view format
  const [isParserSectionCollapsed, setIsParserSectionCollapsed] =
    useState(true); // Track collapse state of parser section - default collapsed
  const [isResultSectionCollapsed, setIsResultSectionCollapsed] =
    useState(false); // Track collapse state of result section - default expanded
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string>(""); // Upload validation message
  const [selectedConnectionProfile, setSelectedConnectionProfile] = useState<string | null>(null); // Connection profile for paid parsers

  // Validation error states
  const [nameError, setNameError] = useState("");

  // Backend validation messages (FE-1), rendered verbatim next to the field the
  // backend named. See components/profile-form/useProfileSaveErrors.ts.
  const saveErrors = useProfileSaveErrors();

  // Pre-loaded documents state
  const [sampleFiles, setSampleFiles] = useState<
    Array<{ file_id: string; file_name: string; thumbnail: string }>
  >([]);
  const [selectedPreloadedFile, setSelectedPreloadedFile] = useState<{
    file_id: string;
    file_name: string;
    thumbnail: string;
  } | null>(null);
  const [selectedPreloadedFileSource, setSelectedPreloadedFileSource] =
    useState<"test" | "parsed" | null>(null);
  const [isLoadingSampleFile, setIsLoadingSampleFile] = useState(false);
  const [loadedFileContent, setLoadedFileContent] = useState<string | null>(
    null,
  );
  const [abortController, setAbortController] =
    useState<AbortController | null>(null);

  // Dataset selection state
  const [selectedDataset, setSelectedDataset] = useState<string>("");
  const [isDatasetSectionCollapsed, setIsDatasetSectionCollapsed] =
    useState(false);
  const [isFilesSectionCollapsed, setIsFilesSectionCollapsed] = useState(false);
  const [isParsedFilesSectionCollapsed, setIsParsedFilesSectionCollapsed] =
    useState(false);

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 100,
    description: 85,
    type: 45,
    created: 55,
    updated: 55,
    action: 120,
  });

  const handleColumnResize = useCallback(
    (column: keyof typeof columnWidths, width: number) => {
      setColumnWidths((prev) => ({ ...prev, [column]: width }));
    },
    [],
  );

  const [parserSortField, setParserSortField] = useState<ParserSortField>('updated');
  const [parserSortDir, setParserSortDir] = useState<ParserSortDir>('desc');

  const handleParserSort = useCallback((field: ParserSortField) => {
    if (parserSortField === field) setParserSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setParserSortField(field); setParserSortDir('desc'); }
  }, [parserSortField]);

  // Handle side panel resize
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const container = document.getElementById("resizable-container-parsers");
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const newWidth = containerRect.right - e.clientX;
      if (newWidth >= 300 && newWidth <= 800) {
        setSidePanelWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "ew-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing]);

  // Parser configuration form state
  const [parserFormData, setParserFormData] = useState<InsertParserProfile>({
    name: "",
    description: "",
    type: "",
    config: {},
    status: "inactive",
    version: "1.0.0",
    supportedFormats: ["pdf", "docx", "txt", "html", "json"],
    performanceMetrics: null,
    testResults: null,
    createdBy: null,
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const selectedPreloadedFileName = selectedPreloadedFile?.file_name ?? "document";

  const getOutputPreview = (raw: string | null | undefined): string => {
    if (!raw) return "";
    try {
      const parsed = JSON.parse(raw);
      // Prioritize parser_output - this is the main output we want to show
      const candidates = [
        parsed?.parser_output,
        parsed?.result?.parser_output,
        parsed?.Output,
        parsed?.output,
        parsed?.fullApiResponse?.Output,
        parsed?.fullApiResponse?.output,
        parsed?.parsed_results?.Output,
        parsed?.parsed_results?.output,
        parsed?.parsed_results?.Output?.Output,
        parsed?.parsed_results?.output?.output,
      ];

      const value = candidates.find((v) => v !== undefined && v !== null);
      if (value === undefined || value === null) return "";
      if (typeof value === "string") return value;
      return JSON.stringify(value, null, 2);
    } catch {
      return "";
    }
  };

  const renderResultValue = (value: any) => {
    if (value === null || value === undefined) {
      return <span className="text-gray-500 italic">Empty</span>;
    }

    if (typeof value === "string") {
      if (!value.trim()) {
        return <span className="text-gray-500 italic">Empty</span>;
      }

      const isMultiline = value.includes("\n");
      if (isMultiline) {
        const firstLine = value.split("\n")[0] || "";
        const preview =
          firstLine.length > 120 ? `${firstLine.slice(0, 120)}...` : firstLine;
        return (
          <details className="text-sm">
            <summary className="cursor-pointer text-blue-600 hover:text-blue-800">
              {preview || "Show full content"}
            </summary>
            <div className="mt-2 p-2 bg-gray-50 rounded border max-h-96 overflow-y-auto">
              <pre className="text-xs font-mono whitespace-pre-wrap">
                {value}
              </pre>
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

    if (typeof value === "object") {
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

  const saveTestFileOutputToApi = async (): Promise<void> => {
    console.log("=".repeat(80));
    console.log("💾 SAVE PARSER OUTPUT - Starting save process");
    console.log("=".repeat(80));

    console.log("📋 Initial State:");
    console.log("  selectedPreloadedFileSource:", selectedPreloadedFileSource);
    console.log("  selectedPreloadedFile:", selectedPreloadedFile);
    console.log("  selectedParserForAnalysis:", selectedParserForAnalysis);
    console.log("  testResults length:", testResults?.length || 0);

    if (selectedPreloadedFileSource !== "test") {
      console.error(
        "❌ Not a Test File runtime result, source is:",
        selectedPreloadedFileSource,
      );
      throw new Error("Not a Test File runtime result");
    }

    if (!selectedPreloadedFile?.file_id) {
      console.error("❌ Missing test_file_id");
      throw new Error("Missing test_file_id");
    }
    console.log("✅ test_file_id:", selectedPreloadedFile.file_id);

    const selectedParser = (
      Array.isArray(savedParsers) ? savedParsers : []
    ).find((p: ParserProfile) => p.id === selectedParserForAnalysis);
    if (!selectedParser) {
      console.error("❌ Parser not found for ID:", selectedParserForAnalysis);
      console.error(
        "  Available parsers:",
        savedParsers.map((p: ParserProfile) => ({ id: p.id, name: p.name })),
      );
      throw new Error("Missing parser_profile_name");
    }
    console.log("✅ Parser found:", {
      id: selectedParser.id,
      name: selectedParser.name,
    });

    if (!testResults || !testResults.trim()) {
      console.error("❌ No results to save");
      throw new Error("No results to save");
    }
    console.log("✅ testResults available, length:", testResults.length);

    let parsed: any;
    try {
      parsed = JSON.parse(testResults);
      console.log("✅ testResults parsed successfully");
      console.log("  Parsed keys:", Object.keys(parsed));
    } catch (e) {
      console.error("❌ Results are not valid JSON:", e);
      throw new Error("Results are not valid JSON");
    }

    const normalizeOutputJson = (value: any): any => {
      let v = value;
      if (typeof v === "string") {
        try {
          v = JSON.parse(v);
        } catch {
          return v; // Return as-is if not valid JSON
        }
      }
      // Return the value as-is - no wrapping, no modification
      return v;
    };

    console.log("-".repeat(80));
    console.log("🔍 Searching for parser_output in parsed results...");

    // Priority order: parser_output first (from API response)
    console.log(
      "  Checking parsed?.parser_output:",
      parsed?.parser_output ? "FOUND" : "null",
    );
    console.log(
      "  Checking parsed?.parsed_results?.parser_output:",
      parsed?.parsed_results?.parser_output ? "FOUND" : "null",
    );
    console.log(
      "  Checking parsed?.output:",
      parsed?.output ? "FOUND" : "null",
    );
    console.log(
      "  Checking parsed?.parsed_results?.output:",
      parsed?.parsed_results?.output ? "FOUND" : "null",
    );

    // Extract parser_output - prioritize parser_output key
    let outputJsonRaw =
      parsed?.parser_output ??
      parsed?.parsed_results?.parser_output ??
      parsed?.output ??
      parsed?.parsed_results?.output ??
      parsed?.parsed_results ??
      null;

    // If it's a string, try to parse it
    if (typeof outputJsonRaw === "string") {
      try {
        outputJsonRaw = JSON.parse(outputJsonRaw);
      } catch {
        // Keep as string if not valid JSON
      }
    }

    if (outputJsonRaw === null || outputJsonRaw === undefined) {
      console.error("❌ No parser_output found to save");
      console.error(
        "  Full parsed object:",
        JSON.stringify(parsed, null, 2).substring(0, 1000),
      );
      throw new Error("No parser_output found to save");
    }

    console.log("✅ parser_output found:");
    console.log("  Type:", typeof outputJsonRaw);
    console.log("  Is Array:", Array.isArray(outputJsonRaw));
    if (Array.isArray(outputJsonRaw)) {
      console.log("  Array length:", outputJsonRaw.length);
    } else if (typeof outputJsonRaw === "object") {
      console.log("  Keys:", Object.keys(outputJsonRaw));
    }

    // API requires output_json to be an object {}, not an array []
    // If parser_output is an array, wrap it in { parser_output: [...] }
    const outputJson = Array.isArray(outputJsonRaw)
      ? { parser_output: outputJsonRaw }
      : typeof outputJsonRaw === "object" && outputJsonRaw !== null
        ? outputJsonRaw
        : { parser_output: outputJsonRaw };

    console.log("✅ Final output_json (wrapped for API):");
    console.log("  Type:", typeof outputJson);
    console.log("  Keys:", Object.keys(outputJson));
    console.log(
      "  Preview:",
      JSON.stringify(outputJson, null, 2).substring(0, 300) + "...",
    );

    const payload = {
      test_file_id: selectedPreloadedFile.file_id,
      parser_profile_name: selectedParser.name,
      output_json: outputJson,
    };

    console.log("-".repeat(80));
    console.log("📦 SAVE PAYLOAD:");
    console.log("=".repeat(80));
    console.log("  test_file_id:", payload.test_file_id);
    console.log("  parser_profile_name:", payload.parser_profile_name);
    console.log("  output_json type:", typeof payload.output_json);
    console.log("  output_json keys:", Object.keys(payload.output_json));
    console.log(
      "  output_json preview:",
      JSON.stringify(payload.output_json, null, 2).substring(0, 500) + "...",
    );
    console.log("=".repeat(80));

    const apiUrl = buildApiUrl(
      API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_PARSER_FILE_OUTPUT_SAVE,
    );
    console.log("🌐 API Endpoint:", apiUrl);
    console.log("📡 Making POST request...");

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
      },
      credentials: "include",
      body: JSON.stringify(payload),
    });

    console.log("📥 Response received:");
    console.log("  Status:", response.status);
    console.log("  Status Text:", response.statusText);
    console.log("  OK:", response.ok);

    if (!response.ok) {
      const errorText = await response.text();
      console.error("❌ Save failed:");
      console.error("  Status:", response.status);
      console.error("  Error:", errorText);
      throw new Error(
        `Save failed: ${response.status} ${response.statusText} - ${errorText}`,
      );
    }

    const result = await handleApiResponse(response);
    console.log("✅ Save successful!");
    console.log("  Response:", result);

    // Invalidate queries to refresh the parsed files list
    // This will move the file from Test Files to Parsed Files section
    console.log("🔄 Invalidating queries to refresh parsed files list...");
    queryClient.invalidateQueries({ queryKey: ["parsed-files"] });
    queryClient.invalidateQueries({ queryKey: ["evaluation-files"] });
    console.log("✅ Queries invalidated - parsed files list will refresh");
    console.log("=".repeat(80));
  };

  const downloadResultsJson = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = selectedPreloadedFile
      ? `parser-results-${selectedPreloadedFile.file_name}-${timestamp}.json`
      : `parser-results-${timestamp}.json`;

    // Extract only parser_output from the results
    let outputToSave = testResults || "";
    try {
      const parsed = JSON.parse(testResults || "{}");
      const parserOutput =
        parsed.parser_output || parsed.result?.parser_output || parsed;
      outputToSave = JSON.stringify(parserOutput, null, 2);
    } catch {
      // If parsing fails, use original testResults
    }

    const blob = new Blob([outputToSave], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast({
      title: "Results Saved",
      description: `Results saved as ${filename}`,
      variant: "success",
      duration: 3000,
    });
  };

  // Load capabilities from context
  const {
    parserCapabilities,
    isLoading: capabilitiesLoading,
    error: capabilitiesError,
    refetch: refetchCapabilities,
  } = useCapabilities();

  // Log feature flag debug info
  useEffect(() => {
    logFeatureFlagDebug();
  }, []);

  // Cleanup object URLs when component unmounts
  useEffect(() => {
    return () => {
      if (filePreview && filePreview.startsWith("blob:")) {
        URL.revokeObjectURL(filePreview);
      }
    };
  }, [filePreview]);

  // Debug: Log state changes for file preview
  useEffect(() => {
    if (filePreview) {
      console.log("🖼️ filePreview changed:", {
        type: filePreview.startsWith("data:")
          ? "data-uri"
          : filePreview.startsWith("blob:")
            ? "blob"
            : "url",
        length: filePreview.length,
        prefix: filePreview.substring(0, 50),
      });
    } else {
      console.log("🖼️ filePreview cleared");
    }
  }, [filePreview]);

  useEffect(() => {
    if (selectedPreloadedFile) {
      console.log("📄 selectedPreloadedFile changed:", {
        file_id: selectedPreloadedFile.file_id,
        file_name: selectedPreloadedFile.file_name,
      });
    } else {
      console.log("📄 selectedPreloadedFile cleared");
    }
  }, [selectedPreloadedFile]);

  // Fetch saved parser profiles via direct backend call
  const {
    data: savedParsers = [],
    isLoading,
    error,
  } = useQuery<Array<ParserProfile & ActorAttributionFields>>({
    queryKey: ["external-parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`,
        );
        console.log("📋 Fetching parser profiles from:", url); // Debug log

        const response = await fetch(url, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        });

        console.log("Response status:", response.status, response.statusText); // Debug log
        console.log("Response headers:", response.headers.get("content-type")); // Debug content type

        if (!response.ok) {
          const errorText = await response.text();
          console.error("❌ Response error text:", errorText);
          throw new Error(
            `Failed to fetch parser profiles: ${response.status} ${response.statusText}`,
          );
        }

        const contentType = response.headers.get("content-type");
        if (!contentType || !contentType.includes("application/json")) {
          const responseText = await response.text();
          console.error(
            "❌ Expected JSON but got:",
            contentType,
            "Response:",
            responseText.substring(0, 200),
          );
          throw new Error(`Expected JSON response but got ${contentType}`);
        }

        const data = await response.json();
        console.log("API Response:", data); // Debug log

        // Handle both array and {profiles: [...]} response formats
        const profilesArray = Array.isArray(data) ? data : data.profiles || [];

        if (!Array.isArray(profilesArray)) {
          console.warn("Could not extract profiles array:", data);
          return [];
        }

        // Transform external API response to match our interface
        return profilesArray.map((item: any) => ({
          ...item,
          id: item.id || item.name, // Use name as fallback for id
          name: item.name,
          description: item.description || "",
          type: item.type, // This will be "Parser" from the API
          config: item.config || {},
          status: item.status || "active",
          version: item.version || "1.0.0",
          supportedFormats: item.supportedFormats || [
            "pdf",
            "docx",
            "txt",
            "html",
            "json",
          ],
          performanceMetrics: item.performanceMetrics || null,
          testResults: item.testResults || null,
          createdBy: item.createdBy || null,
          createdAt: item.created_at ? new Date(item.created_at) : new Date(),
          updatedAt: item.updated_at ? new Date(item.updated_at) : new Date(),
        }));
      } catch (error) {
        console.error("Error fetching parser profiles:", error);
        return []; // Return empty array on error
      }
    },
    retry: false, // Don't retry on failure for now
    refetchOnWindowFocus: false,
  });

  // Handle API errors
  useEffect(() => {
    if (error) {
      toast({
        title: "No Parser Configured",
        description:
          "Unable to connect to parser service. Please check if the parser service is running and try again.",
        variant: "destructive",
        duration: 3000,
      });
    }
  }, [error, toast]);

  // Parser types configuration - dynamically loaded from capabilities API
  const allParserTypes: ParserType[] =
    mapCapabilitiesToParserTypes(parserCapabilities);

  // Filter parser types based on feature flags
  const parserTypes = allParserTypes.filter((parser) =>
    isParserVisible(parser.id),
  );

  // ── Create-options API: fetch available parser types for the dropdown ──
  interface ParserCreateOption {
    value: string;
    label: string;
    description: Record<string, any>;
    queue_name: string;
    licensing: "Open Source" | "Licensed";
    is_default: boolean;
  }

  // ── Connection Profiles API ──
  interface ConnectionProfile {
    connection_id: string;
    name: string;
    type: string;
    connection_type: string;
    metadata: Record<string, any>;
    secret_set: boolean;
  }

  const {
    data: connectionProfiles = [],
    isLoading: isLoadingConnectionProfiles,
  } = useQuery<ConnectionProfile[]>({
    queryKey: ["connection-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.RBAC.LIST_CONNECTION_PROFILES}?category=document_parser`);
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      return data.items || [];
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Static enrichment data for parser options (UI-rich details not in API)
  const PARSER_ENRICHMENT: Record<string, {
    icon: string;
    tags: string[];
    speed: string;
    accuracy: string;
    purpose: string;
    bestFor: string;
    examples: string;
    howItWorks: string;
  }> = {
    tesseract: {
      icon: "📄",
      tags: ["Legacy", "Simple"],
      speed: "Moderate",
      accuracy: "Good",
      purpose: "Open-source optical character recognition",
      bestFor: "Simple documents with clear text, legacy systems",
      examples: "Scanned invoices, receipts, simple forms, printed documents",
      howItWorks: "Uses traditional OCR algorithms to extract text from images and scanned documents",
    },
    paddle: {
      icon: "🌐",
      tags: ["Multilingual", "Layout"],
      speed: "Fast",
      accuracy: "96%",
      purpose: "High-performance multilingual OCR toolkit",
      bestFor: "Multilingual documents, high-speed processing needs",
      examples: "International documents, business cards, street signs, product labels",
      howItWorks: "Leverages deep learning models for text detection and recognition across 80+ languages",
    },
    azuredocument_intelligence: {
      icon: "☁️",
      tags: ["Enterprise", "Tables"],
      speed: "Very Fast",
      accuracy: "98%",
      purpose: "Enterprise-grade cloud document intelligence",
      bestFor: "Enterprise applications, documents with complex tables and forms",
      examples: "Tax forms, insurance claims, enterprise invoices, structured business documents",
      howItWorks: "Microsoft's AI service that processes documents with advanced table detection and form recognition",
    },
    unstructured: {
      icon: "🤖",
      tags: ["AI", "High Accuracy"],
      speed: "Moderate",
      accuracy: "96%",
      purpose: "Advanced AI-powered optical character recognition",
      bestFor: "Complex documents with mixed layouts, handwritten text",
      examples: "Medical records, handwritten notes, complex forms, mixed content documents",
      howItWorks: "Uses state-of-the-art deep learning models to accurately recognize text even in complex layouts",
    },
    llamaparser: {
      icon: "⚡",
      tags: ["Structure", "Fast"],
      speed: "Fast",
      accuracy: "94%",
      purpose: "High-performance document parsing and structure extraction",
      bestFor: "Structured documents where layout preservation is critical",
      examples: "Research papers, technical documentation, reports, structured PDFs",
      howItWorks: "Extracts document structure including headings, paragraphs, tables, and maintains formatting hierarchy",
    },
    mineru: {
      icon: "⛏️",
      tags: ["Open Source", "Local"],
      speed: "Moderate",
      accuracy: "92%",
      purpose: "Local open-source OCR using MinerU models",
      bestFor: "Offline OCR on local systems without API access",
      examples: "Local document processing, desktop OCR applications",
      howItWorks: "Runs MinerU OCR models locally for text extraction without external dependencies",
    },
  };

  const {
    data: parserCreateOptions = [],
    isLoading: isLoadingCreateOptions,
  } = useQuery<ParserCreateOption[]>({
    queryKey: ["parser-create-options"],
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.PROFILES.CREATE_OPTIONS) + "?profile_type=parser";
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      return data.options || [];
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Build enriched parser option for display
  // Prefers API description fields, falls back to static enrichment for icon/tags
  const getEnrichedOption = (option: ParserCreateOption) => {
    const enrichment = PARSER_ENRICHMENT[option.value];
    const desc = option.description || {};
    return {
      ...option,
      // Icon and tags only from static enrichment (not in API)
      icon: enrichment?.icon || "📄",
      tags: enrichment?.tags || [],
      // Prefer API description values, fall back to enrichment
      speed: desc.Speed || enrichment?.speed || "—",
      accuracy: desc.Accuracy || enrichment?.accuracy || "—",
      purpose: desc.Purpose || enrichment?.purpose || "—",
      bestFor: desc.Best_for || enrichment?.bestFor || "—",
      examples: desc.Examples || enrichment?.examples || "—",
      howItWorks: desc.How_it_works || enrichment?.howItWorks || "—",
      model: desc.Model || "—",
    };
  };

  // Find the enriched option for the currently selected parser (from create-options API)
  const selectedCreateOption = parserCreateOptions.find(
    (o) => o.value === selectedParserType,
  );
  const enrichedSelectedOption = selectedCreateOption
    ? getEnrichedOption(selectedCreateOption)
    : null;

  const selectedParserMeta = parserTypes.find(
    (parser) => parser.id === selectedParserType,
  );
  const SelectedParserIcon = selectedParserMeta?.icon;

  const parserDt = useDataTable(10);
  const hasSearch = parserDt.state.globalSearch.trim().length > 0;

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleParserSort(key as ParserSortField);
    parserDt.setSort(key, dir);
  }, [handleParserSort, parserDt.setSort]);

  const getParserFieldValue = (item: ParserProfile & ActorAttributionFields, key: string): string => {
    switch (key) {
      case "name": return item.name ?? "";
      case "description": return item.description ?? "";
      case "type": return item.type ?? "";
      case "created_by_name": return item.created_by_name ?? "";
      case "updated_by_name": return item.updated_by_name ?? "";
      default: return "";
    }
  };

  const sortedParsers = useMemo(() => {
    const arr = (Array.isArray(savedParsers) ? [...savedParsers] : []) as Array<ParserProfile & ActorAttributionFields>;
    return arr.sort((a, b) => {
      let cmp = 0;
      if (parserSortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (parserSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (parserSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (parserSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (parserSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (parserSortField === 'created') cmp = new Date((a.createdAt) as any || 0).getTime() - new Date((b.createdAt) as any || 0).getTime();
      else cmp = new Date((a.updatedAt || a.createdAt) as any || 0).getTime() - new Date((b.updatedAt || b.createdAt) as any || 0).getTime();
      return parserSortDir === 'asc' ? cmp : -cmp;
    });
  }, [savedParsers, parserSortField, parserSortDir]);

  // Filter parsers based on search term - ensure savedParsers is an array
  const filteredParsers = useMemo(() =>
    applyDataTableFilters(sortedParsers, parserDt.state, PARSER_COLUMNS, getParserFieldValue)
  , [sortedParsers, parserDt.state]);

  const pagedParsers = useMemo(() =>
    paginateData(filteredParsers, parserDt.state.page, parserDt.state.pageSize)
  , [filteredParsers, parserDt.state.page, parserDt.state.pageSize]);

  const hasParsers = Array.isArray(savedParsers) && savedParsers.length > 0;
  
  const getParserUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedParsers.forEach((p) => { const v = getParserFieldValue(p, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };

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
          // Direct array format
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
          // Wrapped in datasets object
          return response.datasets.map((item: any) => ({
            id: item.id || item.name || "",
            name: item.name || "",
            description: item.description || "",
            created_at: item.created_at || "",
          }));
        } else {
          // Single object or other format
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

  // Fetch dataset files using useQuery pattern with testFilesApi
  const { data: datasetFiles = [], isLoading: isLoadingDatasetFiles } =
    useQuery<Array<{ file_id: string; file_name: string; thumbnail: string; thumbnail_error?: string | null }>>({
      queryKey: ["dataset-files", selectedParserForAnalysis, selectedDataset],
      queryFn: async () => {
        if (!selectedParserForAnalysis || !selectedDataset) {
          return [];
        }

        const selectedParser = savedParsers.find(
          (p: ParserProfile) => p.id === selectedParserForAnalysis,
        );
        if (!selectedParser) {
          return [];
        }

        try {
          console.log("🔍 Fetching dataset files:", {
            selectedParserForAnalysis,
            selectedDataset,
            parserName: selectedParser.name,
          });

          const response = await testFilesApi.listDatasetFiles({
            step: "parser",
            parser_profile: selectedParser.name,
            dataset_name: selectedDataset,
          });

          console.log("📦 Dataset files response:", response);

          // Handle response format - follow existing pattern
          const responseData = response as any; // Cast for flexible response handling

          // Return test_files from the API response - don't require parsed output to exist
          if (responseData && Array.isArray(responseData.test_files)) {
            console.log(
              "✅ Found test_files array with",
              responseData.test_files.length,
              "files",
            );
            return responseData.test_files.map((item: any) => ({
              file_id: item.id || item.file_id || "",
              file_name: item.file_name || item.name || "",
              // null when missing/unreadable — never a faked placeholder; the
              // reason ("thumbnail file not found", …) is in thumbnail_error.
              thumbnail: item.thumbnail || "",
              thumbnail_error: item.thumbnail_error ?? null,
            }));
          }

          console.log("❌ No test files found in response:", responseData);
          return [];
        } catch (error) {
          console.error("❌ Error fetching dataset files:", error);
          return [];
        }
      },
      enabled: !!selectedParserForAnalysis && !!selectedDataset,
      refetchInterval: false,
    });

  const { data: parsedFiles = [], isLoading: isLoadingParsedFiles } = useQuery<
    Array<{
      file_id: string;
      file_name: string;
      thumbnail: string;
      file_content?: string;
    }>
  >({
    queryKey: ["parsed-files", selectedParserForAnalysis, selectedDataset],
    queryFn: async () => {
      if (!selectedParserForAnalysis || !selectedDataset) {
        return [];
      }

      const selectedParser = savedParsers.find(
        (p: ParserProfile) => p.id === selectedParserForAnalysis,
      );
      if (!selectedParser) {
        return [];
      }

      try {
        const url = buildApiUrl(
          `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILES_LIST}?step=${encodeURIComponent("parser")}&parser_profile=${encodeURIComponent(selectedParser.name)}&dataset_name=${encodeURIComponent(selectedDataset)}`,
        );
        const response = await fetch(url, {
          method: "GET",
          headers: {
            accept: "application/json",
          },
          credentials: "include",
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(
            "❌ Error fetching parsed files:",
            response.status,
            errorText,
          );
          return [];
        }

        const data = await response.json();
        const responseData = data as any;

        const filesArray =
          (Array.isArray(responseData?.parsed_files) &&
            responseData.parsed_files) ||
          (Array.isArray(responseData?.files) && responseData.files) ||
          (Array.isArray(responseData?.test_files) &&
            responseData.test_files) ||
          (Array.isArray(responseData) && responseData) ||
          [];

        return filesArray.map((item: any) => ({
          file_id:
            item.file_id ||
            item.test_file_id ||
            item.testFileId ||
            item.fileId ||
            item.fileID ||
            item.id ||
            item.uuid ||
            item.file_uuid ||
            "",
          file_name: item.file_name || item.fileName || item.name || "",
          thumbnail:
            item.thumbnail ||
            item.thumbnail_base64 ||
            item.thumbnailBase64 ||
            item.thumb ||
            "",
          file_content:
            item.file_content ||
            item.fileContent ||
            item.content_base64 ||
            item.file_stream ||
            item.file_stream_base64 ||
            undefined,
        }));
      } catch (error) {
        console.error("❌ Error fetching parsed files:", error);
        return [];
      }
    },
    enabled: !!selectedParserForAnalysis && !!selectedDataset,
    refetchInterval: false,
  });

  // Fetch profile config with sample files
  const fetchProfileConfigWithSamples = async (parserName: string) => {
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.PROFILES.GET_CONFIG}?name=${encodeURIComponent(parserName)}&type=Parser`,
      );
      console.log("🔵 Fetching profile config with samples:", {
        parserName,
        url,
      });
      const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        console.error(
          "Failed to fetch profile config with samples, status:",
          response.status,
        );
        return;
      }

      const data = await response.json();
      console.log("🔵 Profile config response:", data);

      if (data.status === "success" && data.sample_files) {
        console.log(
          "✅ Setting sample files:",
          data.sample_files.length,
          "files",
        );
        setSampleFiles(data.sample_files);
      } else {
        console.log("⚠️ No sample files found in response");
        setSampleFiles([]);
      }
    } catch (error) {
      console.error("Error fetching profile config with samples:", error);
      setSampleFiles([]);
    }
  };

  // Handle new parser button click
  const handleNewParser = () => {
    setIsCreating(true);
    setNameError("");
    // Don't auto-select any parser type - let user choose
    setSelectedParserType("");
    setSelectedConnectionProfile(null);
    setIsEditing(false);
    setEditingParserId(null);
    setOriginalParserName(null);
    setSampleFiles([]);
    setSelectedPreloadedFile(null);
    setSelectedPreloadedFileSource(null);
    const emptyFormData = {
      name: "",
      description: "",
      type: "",
      config: {},
      status: "inactive",
      version: "1.0.0",
      supportedFormats: ["pdf", "docx", "txt", "html", "json"],
      performanceMetrics: null,
      testResults: null,
      createdBy: null,
    };
    setParserFormData(emptyFormData);
    setOriginalParserFormData({ formData: emptyFormData, parserType: "", connectionProfile: null });
    setTestDocument("");
    setTestResults("");
    setIsUploadedFileResult(false);
    setUploadedFile(null);
    setFilePreview(null);
    setLoadedFileContent(null);
    setIsLoadingSampleFile(false);
    setTaskId(null);
    setTaskStatus(null);
    setTaskMessage(null);
  };

  // Handle open parser (for editing)
  const handleOpenParser = async (parser: ParserProfile) => {
    try {
      console.log("🔧 Opening parser for editing:", parser.name);

      // Clear all upload/result session data when opening a different parser
      if (filePreview && filePreview.startsWith("blob:")) {
        URL.revokeObjectURL(filePreview);
      }
      setUploadedFile(null);
      setFilePreview(null);
      setSelectedPreloadedFile(null);
      setLoadedFileContent(null);
      setIsLoadingSampleFile(false);
      setTestResults("");
      setIsUploadedFileResult(false);
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      setTestDocument("");
      setIsAnalyzing(false);
      setIsUploadingFile(false);
      setUploadErrorMessage("");
      setSelectedPreloadedFileSource(null);

      // Reset the file input element
      const fileInput = document.getElementById(
        "file-upload",
      ) as HTMLInputElement;
      if (fileInput) {
        fileInput.value = "";
      }

      // Load the complete configuration from API
      const apiResponse = await loadParserConfig(parser.name);
      console.log("✅ Loaded parser config API response:", apiResponse);

      // Extract the actual config data from the API response
      // API returns: {status: "success", config: {ParserName, ConnectionProfileName, description, SelectedParserDetails}}
      const configFromApi = apiResponse?.config || {};

      // Find the parser type from ParserName in the config (e.g. "llamaparser", "tesseract")
      const parserNameFromConfig = configFromApi.ParserName || "";
      // Match against create-options by value, or fall back to capabilities by type
      const matchedCreateOption = parserCreateOptions.find(
        (o) => o.value === parserNameFromConfig || o.queue_name === parserNameFromConfig,
      );
      const parserTypeId = matchedCreateOption?.value || parserNameFromConfig;

      console.log("🔍 Parser type mapping:", {
        parserNameFromConfig,
        matchedCreateOption: matchedCreateOption?.value,
        parserTypeId,
      });

      setSelectedParserType(parserTypeId);
      setSelectedParserForAnalysis(parser.id); // Load saved parser in dropdown
      saveErrors.clear(); // never carry a previous profile's errors into this one
      setIsEditing(true);
      setEditingParserId(parser.id);
      setOriginalParserName(parser.name); // Store the original name for updates
      setIsParserSectionCollapsed(true); // Auto-collapse when opening saved parser

      // Populate connection profile from config
      const savedConnectionName = configFromApi.ConnectionProfileName || "";
      if (savedConnectionName) {
        const matchedProfile = connectionProfiles.find(
          (p) => p.name === savedConnectionName,
        );
        setSelectedConnectionProfile(matchedProfile?.connection_id || null);
      } else {
        setSelectedConnectionProfile(null);
      }

      const formData = {
        name: parser.name, // Use the parser name from the list
        description: configFromApi.description || parser.description || "",
        type: parserNameFromConfig,
        config: configFromApi, // Preserve the full config including SelectedParserDetails
        status: parser.status,
        version: parser.version,
        supportedFormats: parser.supportedFormats,
        performanceMetrics: parser.performanceMetrics || null,
        testResults: parser.testResults || null,
        createdBy: parser.createdBy,
      };

      console.log("📝 Setting form data:", formData);
      setParserFormData(formData);
      setOriginalParserFormData({ formData, parserType: parserTypeId, connectionProfile: selectedConnectionProfile });
      setIsCreating(true);
      setNameError("");

      // Fetch sample files for this parser
      await fetchProfileConfigWithSamples(parser.name);
    } catch (error) {
      toast({
        title: "Configuration Load Failed",
        description:
          "No Parser Configured. Unable to load parser configuration.",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  // Delete confirmation state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [parserToDelete, setParserToDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const handleEvaluateProfile = (parser: ParserProfile) => {
    setLocation(`/profileevaluation?parserProfileId=${encodeURIComponent(parser.id)}`);
  };

  // Handle delete button click - show confirmation
  const handleDeleteClick = (parserId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    const parser = (Array.isArray(savedParsers) ? savedParsers : []).find(
      (p: ParserProfile) => p.id === parserId,
    );
    if (parser) {
      setParserToDelete({ id: parserId, name: parser.name });
      setDeleteConfirmOpen(true);
    }
  };

  // Handle actual delete after confirmation
  const handleDeleteParser = async () => {
    if (!parserToDelete) return;

    setIsDeleting(parserToDelete.id);

    try {
      // Call delete via proxy using URL parameter (not query parameter)
      console.log(
        "🗑️ Deleting parser via proxy, parser name:",
        parserToDelete.name,
      );
      setDeleteConfirmOpen(false);

      const deleteUrl = `${API_CONFIG.ENDPOINTS.PROFILES.DELETE}/${encodeURIComponent(parserToDelete.name)}`;
      console.log("🌐 Delete URL:", deleteUrl);

      const response = await fetch(buildApiUrl(deleteUrl), {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      });

      console.log(
        "📥 Delete response status:",
        response.status,
        response.statusText,
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ Delete error response:", errorText);
        throw new Error(
          `HTTP ${response.status}: ${response.statusText} - ${errorText}`,
        );
      }

      const responseData = await response.json();
      console.log("📦 Delete response data:", responseData);

      if (responseData.status === "success") {
        console.log("✅ Parser deleted successfully");
        toast({
          title: "Success",
          description: `Parser "${parserToDelete.name}" deleted successfully`,
          variant: "success",
          duration: 3000,
        });
        // Bug 11 fix: Remove from cache immediately to release name constraint
        queryClient.setQueryData(["external-parser-profiles"], (old: any) =>
          Array.isArray(old) ? old.filter((p: any) => p.name !== parserToDelete.name) : old
        );
        queryClient.invalidateQueries({
          queryKey: ["external-parser-profiles"],
        });
      } else {
        throw new Error(
          responseData.message || "Failed to delete parser configuration",
        );
      }
    } catch (error: any) {
      console.error("❌ Error deleting parser:", error);
      toast({
        title: "Error",
        description: "Failed to delete parser",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsDeleting(null);
      setParserToDelete(null);
    }
  };

  // Handle bulk delete
  const handleBulkDelete = async () => {
    if (selectedParsers.length === 0) return;

    try {
      for (const parserId of selectedParsers) {
        setIsDeleting(parserId);
        const parser = (Array.isArray(savedParsers) ? savedParsers : []).find(
          (p: ParserProfile) => p.id === parserId,
        );
        if (parser?.name) {
          console.log("🗑️ Bulk deleting parser via proxy:", parser.name);

          const response = await fetch(
            buildApiUrl(
              `${API_CONFIG.ENDPOINTS.PROFILES.DELETE}/${encodeURIComponent(parser.name)}`,
            ),
            {
              method: "DELETE",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
            },
          );
          if (!response.ok) {
            throw new Error(`Failed to delete ${parser.name}`);
          }
        }
      }

      queryClient.invalidateQueries({ queryKey: ["external-parser-profiles"] });
      setSelectedParsers([]);

      toast({
        title: "Success",
        description: `Successfully deleted ${selectedParsers.length} parser(s).`,
        variant: "success",
        duration: 3000,
      });
    } catch (error: any) {
      console.error("❌ Error deleting parsers:", error);
      toast({
        title: "Error",
        description: "Failed to delete parsers",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsDeleting(null);
    }
  };

  // Handle parser type selection
  const handleParserTypeSelect = (typeId: string) => {
    const parserType = parserTypes.find((p) => p.id === typeId);
    if (parserType) {
      setSelectedParserType(typeId);
      setParserFormData((prev) => ({
        ...prev,
        type: parserType.type,
        name: prev.name || `${parserType.name} Configuration`,
        description:
          prev.description || `Configuration for ${parserType.name} parser`,
        config: parserType.configFields.reduce((acc, field) => {
          if (field.default !== undefined) {
            acc[field.name] = field.default;
          }
          return acc;
        }, {} as any),
      }));
    }
  };

  // Check if parser name exists
  const checkParserExists = async (name: string): Promise<boolean> => {
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.PROFILES.EXISTS}?name=${encodeURIComponent(name)}&type=parser`,
      );
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });
      const result = await response.json();
      return result.exists === true;
    } catch (error) {
      console.error("Error checking parser existence:", error);
      return false;
    }
  };

  // Load parser configuration for editing
  const loadParserConfig = async (parserName: string) => {
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.PROFILES.GET_CONFIG}?name=${encodeURIComponent(parserName)}&type=parser`,
      );
      console.log("🔧 Loading parser config from:", url);
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });
      console.log("📡 Response status:", response.status, response.statusText);
      if (!response.ok) {
        throw new Error(`Failed to load config: ${response.status}`);
      }
      const result = await response.json();
      console.log("✅ Parser config loaded:", result);
      return result;
    } catch (error) {
      console.error("❌ Error loading parser config:", error);
      throw error;
    }
  };

  // Handle configuration field changes
  const handleConfigChange = (fieldName: string, value: any) => {
    setParserFormData((prev) => ({
      ...prev,
      config: {
        ...((prev.config as any) || {}),
        [fieldName]: value,
      },
    }));
  };

  // Handle parser save (create or update)
  const handleSaveParser = async () => {
    // Name format is checked on save/blur, not per keystroke. Existing profiles
    // keep their stored name, so only a new or renamed profile is checked.
    if (!isEditing || parserFormData.name !== originalParserName) {
      const formatError = validateProfileName(parserFormData.name);
      if (formatError) {
        setNameError(formatError);
        revealFieldErrors();
        return;
      }
    }
    try {
      setIsSaving(true);

      // Drop the previous attempt's backend messages so a corrected input never
      // keeps showing a stale error.
      saveErrors.clear();

      // Validate required fields
      if (!parserFormData.name || parserFormData.name.trim() === "") {
        toast({
          title: "Validation Error",
          description: "Parser name is required and cannot be empty",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }

      if (!selectedParserType) {
        toast({
          title: "Validation Error",
          description: "Please select a parser type",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }

      // Check if parser name exists (only for new parsers, not when editing)
      if (!isEditing) {
        const exists = await checkParserExists(parserFormData.name.trim());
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

      // Get the correct parser type from the selected parser (capabilities or create-options)
      const selectedParser = parserTypes.find(
        (p) => p.id === selectedParserType,
      );
      const createOption = parserCreateOptions.find(
        (o) => o.value === selectedParserType,
      );
      if (!selectedParser && !createOption) {
        toast({
          title: "Validation Error",
          description: "Invalid parser type selected",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }

      // Ensure we have at least some configuration
      const configData: any = parserFormData.config || {};

      // Add default values for required fields if they're missing (only if capabilities parser found)
      if (selectedParser) {
        selectedParser.configFields.forEach((field) => {
          if (
            field.required &&
            !configData[field.name] &&
            field.default !== undefined
          ) {
            configData[field.name] = field.default;
          }
        });

        // Validate required config fields
        const missingFields = selectedParser.configFields.filter(
          (field) =>
            field.required &&
            !configData[field.name] &&
            configData[field.name] !== false &&
            configData[field.name] !== 0,
        );

        if (missingFields.length > 0) {
          toast({
            title: "Validation Error",
            description: `Please fill in required fields: ${missingFields.map((f) => f.label).join(", ")}`,
            variant: "destructive",
          });
          return;
        }
      }

      // Prepare the data in the format expected by /profiles/add API
      const selectedQueueName = parserCreateOptions.find(
        (o) => o.value === selectedParserType,
      )?.queue_name || selectedParser?.type || createOption?.value || selectedParserType;
      // Build SelectedParserDetails from the enriched option, or preserve from existing config on edit
      const currentEnriched = enrichedSelectedOption;
      let selectedParserDetails: any;
      if (currentEnriched) {
        selectedParserDetails = {
          label: currentEnriched.label || "",
          value: currentEnriched.value || "",
          model: currentEnriched.model || "",
          licensing: currentEnriched.licensing || "",
          queue_name: currentEnriched.queue_name || "",
          tags: currentEnriched.tags || [],
          speed: currentEnriched.speed || "",
          accuracy: currentEnriched.accuracy || "",
          purpose: currentEnriched.purpose || "",
          bestFor: currentEnriched.bestFor || "",
          examples: currentEnriched.examples || "",
          howItWorks: currentEnriched.howItWorks || "",
        };
      } else if (isEditing && (parserFormData.config as any)?.SelectedParserDetails) {
        // Preserve existing SelectedParserDetails from the loaded config during edit
        selectedParserDetails = (parserFormData.config as any).SelectedParserDetails;
      } else {
        selectedParserDetails = {};
      }

      // Only resolve ConnectionProfileName if parser requires it (Licensed)
      const isLicensedParser = selectedCreateOption?.licensing === "Licensed" ||
        (isEditing && (parserFormData.config as any)?.SelectedParserDetails?.licensing === "Licensed");
      const resolvedConnectionProfileName = isLicensedParser && selectedConnectionProfile
        ? (connectionProfiles.find((p) => p.connection_id === selectedConnectionProfile)?.name || "")
        : "";

      const saveData: any = {
        name: parserFormData.name.trim(),
        type: "Parser",
        config: {
          ParserName: selectedQueueName,
          ConnectionProfileName: resolvedConnectionProfileName,
          SelectedParserDetails: selectedParserDetails,
          description: parserFormData.description?.trim() || "",
        },
        description: parserFormData.description?.trim() || "",
      };

      // For updates, we need to include the original name if it's different
      if (
        isEditing &&
        originalParserName &&
        originalParserName !== parserFormData.name.trim()
      ) {
        saveData.originalName = originalParserName;
      }

      console.log("💾 Saving parser with data:", saveData);

      let response;

      if (isEditing) {
        // Update existing parser using proxy
        console.log("🔄 Updating parser via proxy");
        response = await fetch(
          buildApiUrl(API_CONFIG.ENDPOINTS.PROFILES.UPDATE),
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify(saveData),
          },
        );
      } else {
        // Create new parser using proxy
        console.log("➕ Creating parser via proxy");
        response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.PROFILES.ADD), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(saveData),
        });
      }

      console.log(
        "📥 Save response status:",
        response.status,
        response.statusText,
      );

      let responseData: any;
      if (!response.ok) {
        // Try to parse error body as JSON
        try {
          responseData = await response.json();
        } catch {
          const errorText = await response.text();
          console.error("❌ Save error response:", errorText);
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        // Field-addressed validation failures (FE-1): attach each message to the
        // input the backend named and show it verbatim. We add no rules here.
        const fieldErrors = parseFieldErrors(responseData);
        if (fieldErrors.length > 0) {
          saveErrors.set(fieldErrors);
          throw new Error(
            fieldErrors.length === 1
              ? fieldErrors[0].message
              : `${fieldErrors.length} fields need attention — see the highlighted inputs.`,
          );
        }
      } else {
        responseData = await response.json();
      }
      console.log("📦 Save response data:", responseData);

      // Handle response based on status key
      if (responseData.status === "success") {
        saveErrors.clear();
        // Refresh the parser profiles list
        queryClient.invalidateQueries({
          queryKey: ["external-parser-profiles"],
        });

        toast({
          title: "Success",
          description: isEditing
            ? `Parser profile "${parserFormData.name.trim()}" updated successfully`
            : `Parser profile "${parserFormData.name.trim()}" created successfully`,
          duration: 3000,
        });

        // Go back to the landing view after successful save
        setCurrentView("landing");
        setIsCreating(false);
        setIsEditing(false);
        setEditingParserId(null);
        setOriginalParserName(null);
        setOriginalParserFormData(null);
      } else if (responseData.status === "error") {
        // Check for 409 Conflict / duplicate profile
        const msg = responseData.message || "";
        if (msg.includes("409") || msg.toLowerCase().includes("conflict")) {
          toast({
            title: "Error",
            description: "This Profile name already exists. Please choose a different name.",
            variant: "destructive",
            duration: 4000,
          });
        } else {
          toast({
            title: "Error",
            description: msg || "Failed to save parser profile",
            variant: "destructive",
            duration: 3000,
          });
        }
      } else {
        // Unknown status – show whatever message the API returned
        toast({
          title: responseData.status || "Error",
          description: responseData.message || "Unexpected response from server",
          variant: "destructive",
          duration: 3000,
        });
      }
    } catch (error: any) {
      let errorMessage =
        "Failed to save parser configuration. Please try again.";

      if (error.name === "TypeError" && error.message.includes("fetch")) {
        errorMessage =
          "Unable to connect to the parser service. Please check if the service is running.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Handle file input change - now generates task ID immediately
  const handleFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];

    // If no file selected (e.g., user cancelled), just return
    if (!file) {
      return;
    }

    // Clean up any existing file preview before setting new one
    if (filePreview && filePreview.startsWith("blob:")) {
      URL.revokeObjectURL(filePreview);
    }

    setUploadedFile(file);
    setSelectedPreloadedFileSource(null);
    setTestDocument(""); // Clear text input when file is uploaded

    // Create preview for images, PDFs, and text files
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setFilePreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    } else if (file.type === "application/pdf") {
      // Create object URL for PDF
      const url = URL.createObjectURL(file);
      setFilePreview(url);
    } else if (file.type.startsWith("text/") || file.name.match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)) {
      // Create object URL for text files so DocumentViewer can fetch and display them
      const url = URL.createObjectURL(file);
      setFilePreview(url);
    } else {
      setFilePreview(null);
    }

    // Check if a parser is selected before creating task
    if (!selectedParserForAnalysis) {
      setUploadErrorMessage(
        "Please select a parser first before uploading a document",
      );
      return;
    }

    // Clear error message
    setUploadErrorMessage("");

    // Auto-collapse parser section when file is uploaded
    setIsParserSectionCollapsed(true);

    // Create task immediately
    const newTaskId = await createTaskFromFileUpload(file);
    if (newTaskId) {
      console.log("✅ Task ID generated on upload:", newTaskId);
    }
  };

  // CQRS Query: Load sample file from evaluation API
  const loadSampleFileFromApi = async (
    fileId: string,
    fileName: string,
    parserName: string,
  ): Promise<{
    fileContent: string | null;
    parsedText: string;
    outputJson: any;
    profileConfig: any;
    fullApiResponse?: any;
  } | null> => {
    try {
      // Use the evaluation API endpoint that actually works
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${encodeURIComponent(fileId)}`,
      );
      console.log("🔵 Fetching file from evaluation API:", {
        fileId,
        fileName,
        url,
      });

      const response = await fetch(url, {
        method: "GET",
        headers: {
          accept: "application/json",
        },
        credentials: "include",
      });

      console.log(
        "🔵 API Response Status:",
        response.status,
        response.statusText,
      );
      console.log(
        "🔵 API Response Content-Type:",
        response.headers.get("content-type"),
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          "❌ API Error Response (Status " + response.status + "):",
          errorText.substring(0, 500),
        );
        return null;
      }

      // The proxy now always returns JSON, so we can parse it
      const data = await response.json();
      console.log("🔵 Evaluation API Response Data:", data);

      // Handle different response formats from the proxy
      let fileContent = null;
      let outputJson = null;

      if (data.status === "error") {
        console.error("❌ API returned error:", data.message);
        return null;
      }

      // Check if we have file_content (binary converted to base64 by proxy)
      if (data.file_content) {
        fileContent = data.file_content;
        console.log(
          "📄 Binary file content received, size:",
          data.size || "unknown",
        );
      }
      // Or check for thumbnail (JSON response with base64 content)
      else if (data.thumbnail) {
        fileContent = data.thumbnail;
        console.log("📄 Thumbnail content received");
      }

      // Extract output/parsed data
      if (data.output) {
        outputJson = data.output;
      }

      return {
        fileContent: fileContent,
        parsedText: outputJson
          ? JSON.stringify(outputJson, null, 2)
          : JSON.stringify(
              {
                file_id: fileId,
                file_name: fileName,
                note: "File loaded successfully from evaluation API",
                ...data,
              },
              null,
              2,
            ),
        outputJson: outputJson,
        profileConfig: null,
        fullApiResponse: data,
      };
    } catch (error: any) {
      console.error(
        "❌ Error loading file from evaluation API:",
        error.message,
      );
      return null;
    }
  };

  // CQRS Command: Handle pre-loaded document click
  const handlePreloadedDocumentClick = async (file: {
    file_id: string;
    file_name: string;
    thumbnail: string;
  }) => {
    console.log("🔷 Preloaded document clicked:", file);

    if (!selectedParserForAnalysis) {
      toast({
        title: "No parser selected",
        description: "Please select a parser first.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    const parser = savedParsers.find(
      (p: ParserProfile) => p.id === selectedParserForAnalysis,
    );
    if (!parser) {
      toast({
        title: "Parser not found",
        description: "Selected parser not found.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Set loading state immediately to prevent UI jitter
    setIsLoadingSampleFile(true);
    setSelectedPreloadedFile(file);
    setSelectedPreloadedFileSource("test");

    // Clear uploaded file state
    if (filePreview && filePreview.startsWith("blob:")) {
      URL.revokeObjectURL(filePreview);
    }
    setUploadedFile(null);
    setTestResults("");
    setIsUploadedFileResult(false);
    setTaskId(null);
    setTaskStatus(null);
    setTaskMessage(null);

    console.log("⏳ Loading sample file...", {
      fileId: file.file_id,
      fileName: file.file_name,
      parserName: parser.name,
    });

    try {
      // First, set the thumbnail as fallback preview
      console.log("🖼️ Setting thumbnail as fallback preview");
      // Only when there is one — a null thumbnail would render a broken image.
      if (file.thumbnail) {
        setFilePreview(
          file.thumbnail.startsWith("data:") || file.thumbnail.startsWith("http")
            ? file.thumbnail
            : `data:image/png;base64,${file.thumbnail}`,
        );
      }

      // Load the actual file from API with new parameters
      const fileData = await loadSampleFileFromApi(
        file.file_id,
        file.file_name,
        parser.name,
      );

      if (fileData) {
        console.log("📦 File data received from API");
        console.log("📦 Has file content:", !!fileData.fileContent);
        console.log(
          "📦 File content length:",
          fileData.fileContent?.length || 0,
        );

        // If we have actual file content (not just thumbnail), update preview
        if (fileData.fileContent && fileData.fileContent.length > 100) {
          const mimeType = file.file_name.toLowerCase().endsWith(".pdf")
            ? "application/pdf"
            : file.file_name.toLowerCase().match(/\.(jpe?g|png|gif|bmp|tiff)$/i)
              ? `image/${file.file_name.split(".").pop()?.toLowerCase() || "png"}`
              : file.file_name.toLowerCase().match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)
                ? "text/plain"
                : "application/octet-stream";

          console.log("🎯 Detected MIME type:", mimeType);
          const previewUrl = `data:${mimeType};base64,${fileData.fileContent}`;
          setFilePreview(previewUrl);
          setLoadedFileContent(fileData.fileContent);
          console.log(
            "✅ Document preview URL set with actual file content, length:",
            previewUrl.length,
          );
        } else {
          console.log(
            "⚠️ No substantial file content in response, keeping thumbnail",
          );
        }

        // Always set the test results with API response data
        if (fileData.parsedText) {
          setTestResults(fileData.parsedText);
          console.log("✅ Analysis results set from API response");
        }

        setIsUploadedFileResult(false); // This is a sample document, not an uploaded file
        console.log("✅ Has profile config:", !!fileData.profileConfig);
        console.log("✅ Has output json:", !!fileData.outputJson);

        // Fetch parsed document results if available
        console.log(
          "📥 Fetching parsed document results for file:",
          file.file_id,
        );
        const parsedData = await fetchParsedDocumentData(
          file.file_id,
          "parser",
          parser.name,
          false,
        );

        if (parsedData) {
          console.log("📊 Parsed data received, formatting results...");

          // If we have both file data and parsed data, show both
          if (fileData && parsedData) {
            const combined = {
              file_metadata: fileData.fullApiResponse || fileData,
              parsed_results: parsedData,
              timestamp: new Date().toISOString(),
            };
            setTestResults(JSON.stringify(combined, null, 2));
            console.log("✅ Combined results set");
          }
        } else {
          console.log("⚠️ No parsed data returned, using file metadata only");
        }
      } else {
        // fileData is null - API may have failed or returned error
        console.log("⚠️ No file data returned from API");

        // Keep the thumbnail and show a message
        const analysisResult = {
          status: "info",
          file_info: {
            file_id: file.file_id,
            file_name: file.file_name,
          },
          note: "File loaded successfully but content not available in this format. Showing thumbnail preview.",
          parser_config: parser.config,
          timestamp: new Date().toISOString(),
        };

        setTestResults(JSON.stringify(analysisResult, null, 2));
        console.log("ℹ️ Using thumbnail fallback");
      }
    } catch (error: any) {
      console.error("❌ Failed to load preloaded document:", error);

      // Keep thumbnail preview and show error info
      console.log("⚠️ Keeping thumbnail preview after error");

      // Show the error in analysis results
      const analysisResult = {
        status: "error",
        file_info: {
          file_id: file.file_id,
          file_name: file.file_name,
        },
        error: error.message || "Failed to load file",
        note: "Showing thumbnail preview. Full document may not be available.",
        parser_config: selectedParserForAnalysis
          ? savedParsers.find(
              (p: ParserProfile) => p.id === selectedParserForAnalysis,
            )?.config
          : null,
        timestamp: new Date().toISOString(),
      };

      setTestResults(JSON.stringify(analysisResult, null, 2));

      toast({
        title: "Note",
        description:
          "Showing thumbnail preview. Full document may not be available.",
        variant: "default",
        duration: 3000,
      });
    } finally {
      setIsLoadingSampleFile(false);
      console.log("🏁 Loading complete");
    }
  };

  const handleParsedFileClick = async (file: {
    file_id: string;
    file_name: string;
    thumbnail: string;
    file_content?: string;
  }) => {
    console.log("=".repeat(80));
    console.log("📂 LOAD PARSED FILE - Starting load process");
    console.log("=".repeat(80));
    console.log("📋 File info:");
    console.log("  file_id:", file.file_id);
    console.log("  file_name:", file.file_name);
    console.log("  has thumbnail:", !!file.thumbnail);
    console.log("  has file_content:", !!file.file_content);

    if (!selectedParserForAnalysis) {
      console.error("❌ No parser selected");
      toast({
        title: "No parser selected",
        description: "Please select a parser first.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    const parser = savedParsers.find(
      (p: ParserProfile) => p.id === selectedParserForAnalysis,
    );
    if (!parser) {
      console.error("❌ Parser not found for ID:", selectedParserForAnalysis);
      toast({
        title: "Parser not found",
        description: "Selected parser not found.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }
    console.log("✅ Parser found:", { id: parser.id, name: parser.name });

    setIsLoadingSampleFile(true);
    const resolvedFileId = file.file_id;
    if (!resolvedFileId) {
      console.error("❌ Could not determine file id");
      toast({
        title: "Invalid file",
        description: "Could not determine file id for this parsed file.",
        variant: "destructive",
        duration: 3000,
      });
      setIsLoadingSampleFile(false);
      return;
    }

    console.log("📌 Setting selectedPreloadedFile:", {
      file_id: resolvedFileId,
      file_name: file.file_name,
    });
    setSelectedPreloadedFile({
      file_id: resolvedFileId,
      file_name: file.file_name,
      thumbnail: file.thumbnail,
    });

    if (filePreview && filePreview.startsWith("blob:")) {
      URL.revokeObjectURL(filePreview);
    }
    setUploadedFile(null);
    setTestResults("");
    setIsUploadedFileResult(false);
    setTaskId(null);
    setTaskStatus(null);

    try {
      let hasSetContentPreview = false;

      if (file.thumbnail) {
        const thumbPreview =
          file.thumbnail.startsWith("data:") ||
          file.thumbnail.startsWith("http")
            ? file.thumbnail
            : `data:image/png;base64,${file.thumbnail}`;
        setFilePreview(thumbPreview);
        console.log("🖼️ Thumbnail preview set");
      } else {
        setFilePreview(null);
      }

      if (file.file_content && file.file_content.length > 100) {
        console.log(
          "📄 Using embedded file_content, length:",
          file.file_content.length,
        );
        const content = file.file_content;
        const preview = content.startsWith("data:")
          ? content
          : (() => {
              const mimeType = file.file_name.toLowerCase().endsWith(".pdf")
                ? "application/pdf"
                : file.file_name
                      .toLowerCase()
                      .match(/\.(jpe?g|png|gif|bmp|tiff)$/i)
                  ? `image/${file.file_name.split(".").pop()?.toLowerCase() || "png"}`
                  : file.file_name
                        .toLowerCase()
                        .match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)
                    ? "text/plain"
                    : "application/octet-stream";
              return `data:${mimeType};base64,${content}`;
            })();
        setFilePreview(preview);
        setLoadedFileContent(content);
        hasSetContentPreview = true;
      } else {
        try {
          const fileData = await loadSampleFileFromApi(
            resolvedFileId,
            file.file_name,
            parser.name,
          );
          if (fileData?.fileContent && fileData.fileContent.length > 100) {
            const mimeType = file.file_name.toLowerCase().endsWith(".pdf")
              ? "application/pdf"
              : file.file_name
                    .toLowerCase()
                    .match(/\.(jpe?g|png|gif|bmp|tiff)$/i)
                ? `image/${file.file_name.split(".").pop()?.toLowerCase() || "png"}`
                : file.file_name
                      .toLowerCase()
                      .match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)
                  ? "text/plain"
                  : "application/octet-stream";

            const previewUrl = `data:${mimeType};base64,${fileData.fileContent}`;
            setFilePreview(previewUrl);
            setLoadedFileContent(fileData.fileContent);
            hasSetContentPreview = true;
          }
        } catch (err) {
          console.warn(
            "⚠️ Failed to fetch file content via evaluation read-file endpoint, continuing...",
            err,
          );
        }
      }

      console.log("-".repeat(60));
      console.log("📥 LOAD PARSED FILE - Calling fetchParsedDocumentData");
      console.log("  resolvedFileId:", resolvedFileId);
      console.log("  step:", "parser");
      console.log("  profileName:", parser.name);
      console.log("-".repeat(60));

      const parsedData = await fetchParsedDocumentData(
        resolvedFileId,
        "parser",
        parser.name,
        true,
      );

      console.log("-".repeat(60));
      console.log("📤 LOAD PARSED FILE - fetchParsedDocumentData returned");
      console.log("  parsedData exists:", !!parsedData);
      console.log("  parsedData type:", typeof parsedData);
      if (parsedData) {
        console.log("  parsedData keys:", Object.keys(parsedData));
        console.log(
          "  parsedData (preview):",
          JSON.stringify(parsedData, null, 2).substring(0, 1000) + "...",
        );
      }
      console.log("-".repeat(60));

      if (parsedData) {
        if (!hasSetContentPreview) {
          const possibleContent =
            parsedData?.file_content ||
            parsedData?.fileContent ||
            parsedData?.content_base64 ||
            parsedData?.file_stream ||
            parsedData?.file_stream_base64;

          console.log("  📄 Checking for file content in parsedData...");
          console.log("    file_content exists:", !!parsedData?.file_content);
          console.log("    fileContent exists:", !!parsedData?.fileContent);
          console.log(
            "    content_base64 exists:",
            !!parsedData?.content_base64,
          );
          console.log("    file_stream exists:", !!parsedData?.file_stream);
          console.log(
            "    file_stream_base64 exists:",
            !!parsedData?.file_stream_base64,
          );
          console.log(
            "    possibleContent length:",
            possibleContent?.length || 0,
          );

          if (
            typeof possibleContent === "string" &&
            possibleContent.length > 100
          ) {
            const preview = possibleContent.startsWith("data:")
              ? possibleContent
              : (() => {
                  const mimeType = file.file_name.toLowerCase().endsWith(".pdf")
                    ? "application/pdf"
                    : file.file_name
                          .toLowerCase()
                          .match(/\.(jpe?g|png|gif|bmp|tiff)$/i)
                      ? `image/${file.file_name.split(".").pop()?.toLowerCase() || "png"}`
                      : file.file_name
                            .toLowerCase()
                            .match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)
                        ? "text/plain"
                        : "application/octet-stream";
                  return `data:${mimeType};base64,${possibleContent}`;
                })();
            console.log("    ✅ Setting file preview from parsedData content");
            setFilePreview(preview);
            setLoadedFileContent(possibleContent);
          }
        }

        const outputPayload =
          parsedData?.output?.output ??
          parsedData?.output ??
          (parsedData?.parser_output
            ? { parser_output: parsedData.parser_output }
            : null);

        const combined = {
          output: outputPayload,
          timestamp: new Date().toISOString(),
        };

        console.log("-".repeat(60));
        console.log("📊 LOAD PARSED FILE - Setting test results");
        console.log("  combined object keys:", Object.keys(combined));
        console.log("  output keys:", Object.keys(combined.output || {}));
        console.log("  timestamp:", combined.timestamp);
        console.log(
          "  Final testResults (first 500 chars):",
          JSON.stringify(combined, null, 2).substring(0, 500),
        );
        console.log("-".repeat(60));

        setTestResults(JSON.stringify(combined, null, 2));
      } else {
        console.log(
          "⚠️ LOAD PARSED FILE - No parsedData returned, setting Output: null",
        );
        setTestResults(JSON.stringify({ Output: null }, null, 2));
      }

      setIsUploadedFileResult(false);
      setSelectedPreloadedFileSource("parsed");

      console.log("=".repeat(80));
      console.log("✅ LOAD PARSED FILE - Complete");
      console.log("=".repeat(80));
    } catch (error: any) {
      console.error("=".repeat(80));
      console.error("❌ LOAD PARSED FILE - FAILED");
      console.error("  Error:", error);
      console.error("  Error message:", error?.message);
      console.error("=".repeat(80));
      setTestResults(JSON.stringify({ Output: null }, null, 2));
    } finally {
      setIsLoadingSampleFile(false);
    }
  };

  // Fetch parsed document data from the profile data endpoint
  const fetchParsedDocumentData = async (
    fileId: string,
    step: string,
    profileName: string,
    includeOutput: boolean = true,
  ): Promise<any> => {
    try {
      // Build the API endpoint for fetching parsed document data
      const encodedFileId = encodeURIComponent(fileId);
      const encodedStep = encodeURIComponent(step);
      const encodedProfileName = encodeURIComponent(profileName);
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=${encodedStep}&profile_name=${encodedProfileName}&parser_profile=${encodedProfileName}&dataset_name=${encodeURIComponent(selectedDataset || "")}&include_output=${includeOutput}`,
      );

      console.log("🔵 Fetching parsed document data from:", url);
      console.log("🔵 Parsed data request params:", {
        fileId,
        step,
        profileName,
        includeOutput,
      });

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        credentials: "include",
      });

      console.log(
        "🔵 Parsed data response status:",
        response.status,
        response.statusText,
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          `❌ Failed to fetch parsed data: ${response.status} ${response.statusText}`,
          errorText.substring(0, 500),
        );
        return null;
      }

      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        console.warn(
          "⚠️ Parsed data response is not JSON, skipping:",
          contentType,
        );
        return null;
      }

      const data = await response.json();
      console.log("✅ Parsed document data received (FULL):", data);
      console.log("✅ Parsed data keys:", Object.keys(data || {}));
      return data;
    } catch (error: any) {
      console.error("❌ Error fetching parsed document data:", error.message);
      return null;
    }
  };

  const decodeBase64ToBytes = (base64: string): Uint8Array => {
    const normalized = base64.includes(",")
      ? base64.split(",").pop() || ""
      : base64;
    const binaryString = atob(normalized);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  };

  const getMimeTypeFromFileName = (fileName: string): string => {
    const lower = (fileName || "").toLowerCase();
    if (lower.endsWith(".pdf")) return "application/pdf";
    if (lower.match(/\.(jpe?g)$/i)) return "image/jpeg";
    if (lower.match(/\.(png)$/i)) return "image/png";
    if (lower.match(/\.(gif)$/i)) return "image/gif";
    if (lower.match(/\.(bmp)$/i)) return "image/bmp";
    if (lower.match(/\.(tiff)$/i)) return "image/tiff";
    return "application/octet-stream";
  };

  const createTaskFromPreloadedFile = async (): Promise<string | null> => {
    if (!selectedPreloadedFile || selectedPreloadedFileSource !== "test") {
      toast({
        title: "No test file selected",
        description: "Please select a Test File first.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    if (!selectedParserForAnalysis) {
      toast({
        title: "No parser selected",
        description: "Please select a parser first.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    const selectedParser = (
      Array.isArray(savedParsers) ? savedParsers : []
    ).find((p: ParserProfile) => p.id === selectedParserForAnalysis);
    if (!selectedParser) {
      toast({
        title: "Parser not found",
        description: "Selected parser not found.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    if (!loadedFileContent || loadedFileContent.length < 10) {
      toast({
        title: "File not ready",
        description:
          "File content is not available yet. Please wait for the preview to load, then try again.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    setIsUploadingFile(true);
    setIsAnalyzing(false);
    setTaskId(null);
    setTaskStatus(null);
    setTaskMessage(null);
    setTestResults("");
    setIsUploadedFileResult(false);

    try {
      const mimeType = getMimeTypeFromFileName(selectedPreloadedFile.file_name);
      const bytes = decodeBase64ToBytes(loadedFileContent);
      const arrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const file = new File(
        [arrayBuffer],
        selectedPreloadedFile.file_name || "test-file",
        { type: mimeType },
      );

      const formData = new FormData();
      formData.append("file", file);
      formData.append("parser_profile", selectedParser.name);

      const response = await fetch(
        buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE),
        {
          method: "POST",
          body: formData,
          credentials: "include",
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `Failed to create parse task: ${response.status} ${response.statusText} - ${errorText}`,
        );
      }

      const taskData = await response.json();
      if (taskData && (taskData.error || taskData.status === "error")) {
        const errorMsg =
          taskData.error || taskData.message || "Unknown error from parser API";
        throw new Error(errorMsg);
      }

      const newTaskId = extractTaskId(taskData);
      if (!newTaskId) {
        throw new Error("No task ID returned from parse API");
      }

      const status = taskData.status || "submitted";
      setTaskId(newTaskId);
      setTaskStatus(status);
      setTaskMessage(taskData.message || null);
      setTestResults(JSON.stringify(taskData, null, 2));

      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId} - Status: ${status}`,
        duration: 3000,
      });

      return newTaskId;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Failed to create parse task.";
      toast({
        title: "Task creation failed",
        description: errorMessage,
        variant: "destructive",
        duration: 3000,
      });
      setTaskId(null);
      setTaskStatus(null);
      setTaskMessage(null);
      setTestResults("");
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  const removeFile = () => {
    // Clean up object URL if it exists
    if (filePreview && filePreview.startsWith("blob:")) {
      URL.revokeObjectURL(filePreview);
    }

    // Reset all file-related state
    setUploadedFile(null);
    setFilePreview(null);
    setSelectedPreloadedFile(null);
    setLoadedFileContent(null);
    setTaskId(null); // Reset task ID when file is removed
    setTaskStatus(null); // Reset task status when file is removed
    setTaskMessage(null);
    setTestResults(""); // Clear previous results
    setIsUploadedFileResult(false); // Reset result type flag
    setIsAnalyzing(false); // Stop any ongoing analysis
    setIsUploadingFile(false); // Reset upload state
    setSelectedPreloadedFileSource(null);

    // Reset the file input element to allow re-uploading the same file
    const fileInput = document.getElementById(
      "file-upload",
    ) as HTMLInputElement;
    if (fileInput) {
      fileInput.value = "";
    }

    console.log("🗑️ File removed and component state reset");

    toast({
      title: "File removed",
      description: "Document removed successfully. You can upload a new file.",
      variant: "success",
      duration: 3000,
    });
  };

  const runDocumentAnalysis = async () => {
    // Check if we have a task ID
    if (!taskId) {
      // For text input, create task on-demand if no task exists
      if (!uploadedFile && testDocument.trim()) {
        const newTaskId = await createTaskFromTextInput();
        if (!newTaskId) {
          return; // Task creation failed
        }
        // Continue with the newly created task ID
        setTaskId(newTaskId);
      } else {
        toast({
          title: "No task available",
          description:
            "Please upload a document or provide sample text to generate a task ID first.",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }
    }

    // Create new abort controller for this request
    const controller = new AbortController();
    setAbortController(controller);

    setIsAnalyzing(true);
    setIsManuallyCleared(false); // Reset manually cleared flag when starting new analysis
    setTestResults(`Fetching results for task ID: ${taskId}...`);

    console.log(
      "🔍 Fetching results for task ID:",
      taskId,
      "with status:",
      taskStatus,
    );

    try {
      // Fetch results immediately based on status
      const statusUrl = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.PARSER.RUNTIME_STATUS}/${taskId}`,
      );
      console.log(`🌐 Fetching results from: ${statusUrl}`);

      const statusResponse = await fetch(statusUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        signal: controller.signal,
      });

      if (!statusResponse.ok) {
        throw new Error(
          `Failed to get analysis results: ${statusResponse.status} ${statusResponse.statusText}`,
        );
      }

      const result = await statusResponse.json();
      console.log("📦 Results received:", result);

      // Check if request was aborted before updating state
      if (controller.signal.aborted) {
        console.log("🛑 Request was aborted, not updating state");
        return;
      }

      // Update task status from the result
      if (result.status) {
        setTaskStatus(result.status);
      }

      if (result.message) {
        setTaskMessage(result.message);
      }

      // Display results regardless of status
      setTestResults(JSON.stringify(result, null, 2));
      setIsUploadedFileResult(true); // This is from an uploaded file

      // Show appropriate toast based on status
      if (result.status === "completed" || result.status === "success") {
        toast({
          title: "Analysis completed",
          description: "Document analysis completed successfully.",
          variant: "success",
          duration: 3000,
        });
      } else if (
        result.status === "failed" ||
        result.status === "failure" ||
        result.status === "error"
      ) {
        toast({
          title: "Analysis failed",
          description: result.error || "The analysis task failed.",
          variant: "destructive",
          duration: 3000,
        });
      } else if (result.status === "pending" || result.status === "submitted") {
        toast({
          title: "Task status",
          description: `Task is currently: ${result.status}`,
          duration: 3000,
        });
      }

      console.log(`✅ Results fetched successfully`);
    } catch (error) {
      // Check if request was aborted
      if (error instanceof Error && error.name === "AbortError") {
        console.log("🛑 Analysis request was cancelled");
        setTestResults("");
        return;
      }

      let errorMessage = "Analysis failed. Please check your configuration.";

      if (error instanceof Error) {
        if (
          error.message.includes("timeout") ||
          error.message.includes("timed out")
        ) {
          errorMessage =
            "Analysis took too long. Try with a smaller or simpler document.";
        } else if (
          error.message.includes("fetch") ||
          error.message.includes("connection")
        ) {
          errorMessage = "Unable to connect to the parser service.";
        } else if (error.message.includes("404")) {
          errorMessage =
            "Analysis task not found. Please upload the file again.";
        } else if (error.message.includes("400")) {
          errorMessage =
            "Invalid task or parser configuration. Please check your settings.";
        } else if (error.message.includes("500")) {
          errorMessage =
            "Parser service error. Please try again or contact support.";
        } else {
          errorMessage = error.message;
        }
      }

      toast({
        title: "Analysis Failed",
        description: errorMessage,
        variant: "destructive",
        duration: 3000,
      });
      setTestResults(`Analysis failed: ${errorMessage}`);
    } finally {
      setIsAnalyzing(false);
      setAbortController(null);
    }
  };

  // Helper to robustly extract a task ID from various backend response shapes
  const extractTaskId = (data: any): string | null => {
    try {
      if (!data) return null;
      if (typeof data === "string") return data;
      // Common keys and a few nested fallbacks
      return (
        data.task_id ||
        data.taskId ||
        data.id ||
        data.TaskId ||
        data.TaskID ||
        data.taskID ||
        data?.data?.task_id ||
        data?.data?.taskId ||
        data?.data?.id ||
        data?.data?.TaskId ||
        data?.data?.TaskID ||
        data?.result?.task_id ||
        data?.result?.taskId ||
        data?.result?.id ||
        data?.result?.TaskId ||
        data?.result?.TaskID ||
        data?.task?.task_id ||
        data?.task?.taskId ||
        data?.task?.id ||
        data?.task?.TaskId ||
        data?.task?.TaskID ||
        null
      );
    } catch {
      return null;
    }
  };

  const createTaskFromTextInput = async (): Promise<string | null> => {
    if (!selectedParserForAnalysis || !testDocument.trim()) {
      toast({
        title: "Missing requirements",
        description: "Please select a parser and provide sample text.",
        variant: "destructive",
      });
      return null;
    }

    setIsUploadingFile(true);

    try {
      // Get the selected parser configuration
      const selectedParser = (
        Array.isArray(savedParsers) ? savedParsers : []
      ).find((p: ParserProfile) => p.id === selectedParserForAnalysis);
      if (!selectedParser) {
        throw new Error(
          "Selected parser not found. Please select a valid parser configuration.",
        );
      }

      // Create FormData for text input
      const formData = new FormData();
      const textBlob = new Blob([testDocument], { type: "text/plain" });
      formData.append("file", textBlob, "text-input.txt");
      formData.append("parser_profile", selectedParser.name); // Backend expects 'parser_profile', not 'parser_name'

      console.log("📤 Creating parse task from text input:", {
        parser_profile: selectedParser.name,
      });

      const response = await fetch(
        buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE),
        {
          method: "POST",
          body: formData,
          credentials: "include",
        },
      );

      console.log("📥 Response status:", response.status, response.statusText);

      if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ Response error body:", errorText);
        throw new Error(
          `Failed to create parse task: ${response.status} ${response.statusText} - ${errorText}`,
        );
      }

      const taskData = await response.json();
      console.log("📦 Task data received:", taskData);

      // Check if response contains an error even with 200 status
      if (taskData && (taskData.error || taskData.status === "error")) {
        const errorMsg =
          taskData.error || taskData.message || "Unknown error from parser API";
        console.error("❌ API returned error in 200 response:", errorMsg);
        throw new Error(errorMsg);
      }

      const newTaskId = extractTaskId(taskData);

      if (!newTaskId) {
        console.error("❌ No task ID in response:", taskData);
        throw new Error("No task ID returned from parse API");
      }

      // Capture and store task status from response
      const status = taskData.status || "submitted";
      setTaskStatus(status);
      setTaskMessage(taskData.message || null);
      console.log(
        "✅ Parse task created from text. Task ID:",
        newTaskId,
        "Status:",
        status,
      );

      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId} - Status: ${status}`,
      });

      return newTaskId;
    } catch (error) {
      let errorMessage = "Failed to create parse task from text input.";

      if (error instanceof Error) {
        errorMessage = error.message;
      }

      toast({
        title: "Task creation failed",
        description: errorMessage,
        variant: "destructive",
      });

      console.error("❌ Text task creation error:", error);
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  const createTaskFromFileUpload = async (
    file: File,
  ): Promise<string | null> => {
    if (!selectedParserForAnalysis || !file) {
      toast({
        title: "Missing requirements",
        description: "Please select a parser before uploading a file.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    setIsUploadingFile(true);

    try {
      // Get the selected parser configuration
      const selectedParser = (
        Array.isArray(savedParsers) ? savedParsers : []
      ).find((p: ParserProfile) => p.id === selectedParserForAnalysis);
      if (!selectedParser) {
        throw new Error(
          "Selected parser not found. Please select a valid parser configuration.",
        );
      }

      // Create FormData for file upload - use profile name as backend expects
      const formData = new FormData();
      formData.append("file", file);
      formData.append("parser_profile", selectedParser.name); // Backend expects 'parser_profile', not 'parser_name'

      console.log("📤 Creating parse task from uploaded file:", {
        parser_profile: selectedParser.name,
        file_name: file.name,
        file_size: file.size,
        file_type: file.type,
      });

      const response = await fetch(
        buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE),
        {
          method: "POST",
          body: formData,
          credentials: "include",
        },
      );

      console.log("📥 Response status:", response.status, response.statusText);

      if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ Response error body:", errorText);
        throw new Error(
          `Failed to create parse task: ${response.status} ${response.statusText} - ${errorText}`,
        );
      }

      const taskData = await response.json();
      console.log("📦 Task data received:", taskData);

      // Check if response contains an error even with 200 status
      if (taskData && (taskData.error || taskData.status === "error")) {
        const errorMsg =
          taskData.error || taskData.message || "Unknown error from parser API";
        console.error("❌ API returned error in 200 response:", errorMsg);
        throw new Error(errorMsg);
      }

      const newTaskId = extractTaskId(taskData);

      if (!newTaskId) {
        console.error("❌ No task ID in response:", taskData);
        throw new Error("No task ID returned from parse API");
      }

      setTaskId(newTaskId);

      // Capture and store task status from response
      const status = taskData.status || "submitted";
      setTaskStatus(status);
      setTaskMessage(taskData.message || null);
      console.log(
        "✅ Parse task created from file. Task ID:",
        newTaskId,
        "Status:",
        status,
      );

      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId} - Status: ${status}`,
        duration: 3000,
      });

      return newTaskId;
    } catch (error) {
      let errorMessage = "Failed to create parse task from uploaded file.";

      if (error instanceof Error) {
        errorMessage = error.message;
      }

      toast({
        title: "Task creation failed",
        description: errorMessage,
        variant: "destructive",
        duration: 3000,
      });

      console.error("❌ File task creation error:", error);
      setTaskId(null);
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  // Render configuration form for selected parser type
  const renderConfigurationForm = () => {
    if (!selectedParserType) return null;

    const parserType = parserTypes.find((p) => p.id === selectedParserType);
    if (!parserType) return null;

    return (
      <div className="space-y-4">
        {/* Backend validation messages not attached to a specific field.
            Rendered verbatim — the frontend writes no validation copy. */}
        {saveErrors.errors.formLevel.length > 0 && (
          <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
            {saveErrors.errors.formLevel.map((err, i) => (
              <p key={i} className="text-sm text-destructive">{err.message}</p>
            ))}
          </div>
        )}

        {/* Basic Information */}
        <div className="space-y-3">
        <div className="space-y-3">
          <div className="flex items-center gap-1">
            <Label htmlFor="parser-name">Parser Name *</Label>
            <ProfileNameHelpTooltip />
          </div>
          <FieldErrorPopover error={nameError}>
            <Input
              id="parser-name"
              placeholder="Enter parser name"
              value={parserFormData.name}
              onChange={(e) => {
                const val = e.target.value;
                setParserFormData((prev) => ({ ...prev, name: val }));
                setNameError("");
              }}
              onBlur={(e) => setNameError(validateProfileName(e.target.value))}
            />
          </FieldErrorPopover>
          {errorsForField(saveErrors.errors, "name").map((err, i) => (
            <p key={i} className="text-xs text-destructive">{err.message}</p>
          ))}
        </div>
        </div>

        {renderParserConfigFields()}
      </div>
    );
  };

  /**
   * The parser-specific configuration fields for the selected parser type.
   *
   * Split out of `renderConfigurationForm` so BOTH create surfaces can render it.
   * The form users actually reach (the `isCreating` block further down) never
   * called the original function, so no dynamic field ever appeared there — the
   * "dynamic fields are not loading" defect. Only the legacy full-screen view
   * rendered them.
   *
   * Fields come from the backend capability schema; see
   * ./headless/parserConfigFields.ts.
   */
  const renderParserConfigFields = () => {
    const parserType = parserTypes.find((p) => p.id === selectedParserType);

    if (!selectedParserType) return null;

    if (!parserType) {
      // The selector and the capability list disagree on the id. Say so rather
      // than rendering nothing, which is indistinguishable from "no fields".
      return (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-muted-foreground border-b pb-2">
            Configuration
          </h4>
          <p className="text-xs text-muted-foreground">
            No configuration schema found for "{selectedParserType}". Check the
            <code className="mx-1">[Headless]</code> console traces for the parser
            capability list.
          </p>
        </div>
      );
    }

    if (parserType.configFields.length === 0) {
      return (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-muted-foreground border-b pb-2">
            Configuration
          </h4>
          <p className="text-xs text-muted-foreground">
            This parser declares no configurable fields.
          </p>
        </div>
      );
    }

    return (
        <div className="space-y-4">
          <h4 className="text-sm font-medium text-muted-foreground border-b pb-2">
            Configuration
          </h4>
          {parserType.configFields
            // A field carrying a `when` condition is shown only while that
            // condition holds. This is how Docling's picture-description
            // connection appears only when its toggle is on. Fields with no
            // condition always render, so behaviour is unchanged for them.
            .filter((field) =>
              evaluateWhen(
                (field as any).when,
                (parserFormData.config as Record<string, unknown>) || {},
              ),
            )
            .map((field) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>
                {field.label} {field.required && "*"}
              </Label>

              {(field.type === "text" || field.type === "password") && (
                <Input
                  id={field.name}
                  type={field.type}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  onChange={(e) =>
                    handleConfigChange(field.name, e.target.value)
                  }
                />
              )}

              {field.type === "number" && (
                <Input
                  id={field.name}
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  onChange={(e) =>
                    handleConfigChange(
                      field.name,
                      parseFloat(e.target.value) || "",
                    )
                  }
                />
              )}

              {field.type === "textarea" && (
                <Textarea
                  id={field.name}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  rows={3}
                  onChange={(e) =>
                    handleConfigChange(field.name, e.target.value)
                  }
                />
              )}

              {field.type === "select" && field.options && (
                <Select
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  onValueChange={(value) =>
                    handleConfigChange(field.name, value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={`Select ${field.label.toLowerCase()}`}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {field.type === "switch" && (
                <div className="flex items-center space-x-2">
                  <Switch
                    id={field.name}
                    checked={
                      (parserFormData.config as any)?.[field.name] ??
                      field.default ??
                      false
                    }
                    onCheckedChange={(checked) =>
                      handleConfigChange(field.name, checked)
                    }
                  />
                  {/* No second <Label> here — the field's label is already
                      rendered above this block. Repeating it printed every
                      toggle's name twice. */}
                </div>
              )}

              {field.type === "slider" && field.step !== undefined && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {field.min}
                    </span>
                    <span className="text-sm font-medium">
                      {(parserFormData.config as any)?.[field.name] ??
                        field.default}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {field.max}
                    </span>
                  </div>
                  <Slider
                    id={field.name}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={[
                      (parserFormData.config as any)?.[field.name] ??
                        field.default ??
                        0,
                    ]}
                    onValueChange={(value) =>
                      handleConfigChange(field.name, value[0])
                    }
                    className="w-full"
                  />
                </div>
              )}

              {/* Connection profile — the one shared picker (FE-3), filtered by
                  the category the schema declares. Previously this was a
                  free-text box the user had to type a profile name into. */}
              {field.type === "connection_profile" && (
                <ConnectionProfileSelect
                  id={field.name}
                  category={(field as any).connectionCategory}
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  onChange={(value) => handleConfigChange(field.name, value)}
                  invalid={errorsForField(saveErrors.errors, field.name).length > 0}
                />
              )}

              {/* Model — depends on the sibling connection field. */}
              {field.type === "model" && (
                <ModelSelect
                  id={field.name}
                  connection={
                    (parserFormData.config as any)?.[
                      (field as any).connectionField || "ConnectionProfile"
                    ] || undefined
                  }
                  value={(parserFormData.config as any)?.[field.name] || ""}
                  onChange={(value) => handleConfigChange(field.name, value)}
                  invalid={errorsForField(saveErrors.errors, field.name).length > 0}
                />
              )}

              {/* Helper text the backend supplied for this field. */}
              {(field as any).description && (
                <p className="text-xs text-muted-foreground">
                  {(field as any).description}
                </p>
              )}

              {/* Backend validation message for this field, shown verbatim. */}
              {errorsForField(saveErrors.errors, field.name).map((err, i) => (
                <p key={i} className="text-xs text-destructive">{err.message}</p>
              ))}
            </div>
          ))}
        </div>
    );
  };

  // Show New Parser Creation Page (three-panel layout) - FULL SCREEN MODE
  if (currentView === "new") {
    return (
      <div className="fixed inset-0 z-50 bg-background overflow-hidden">
        <div className="h-full w-full px-3 pt-2 pb-2 flex flex-col gap-2">
          {/* DB Error Banner */}
          {capabilitiesError && (
            <DatabaseErrorBanner
              error={capabilitiesError}
              onRetry={refetchCapabilities}
            />
          )}

          {/* Header with Back Button */}
          <div className="flex items-center gap-3 pb-2 border-b">
            <Button
              variant="outline"
              size="sm"
              className="group gap-2 pr-4 flex-shrink-0 transition-all duration-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700"
              onClick={() => {
                const hasChanges = originalParserFormData && (
                  JSON.stringify(parserFormData) !== JSON.stringify(originalParserFormData.formData) ||
                  selectedParserType !== originalParserFormData.parserType ||
                  selectedConnectionProfile !== originalParserFormData.connectionProfile
                );
                if (hasChanges) {
                  setShowUnsavedDialog(true);
                } else {
                  setCurrentView("landing");
                  setIsCreating(false);
                  setIsEditing(false);
                  setEditingParserId(null);
                  setOriginalParserName(null);
                  setOriginalParserFormData(null);
                }
              }}
              data-testid="button-back-to-parsers"
            >
              <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
              Back
            </Button>

            <div>
              <h2 className={`text-xl font-semibold ${isEditing ? "text-orange-800" : "text-foreground"}`}>
                {isEditing ? "Edit Parser Profile" : "Configure Parser Profile"}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isEditing
                  ? "Modify your parser configuration and settings"
                  : "Configure your document parser settings and test its functionality"}
              </p>
            </div>

            {(uploadedFile || testResults || testDocument) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (filePreview && filePreview.startsWith("blob:")) {
                    URL.revokeObjectURL(filePreview);
                  }
                  setTestDocument("");
                  setTestResults("");
                  setIsUploadedFileResult(false);
                  setUploadedFile(null);
                  setFilePreview(null);
                  setSelectedPreloadedFile(null);
                  setTaskId(null);
                  setTaskStatus(null);
                  setIsManuallyCleared(true);
                  setIsAnalyzing(false);
                  setIsUploadingFile(false);
                  setUploadErrorMessage("");
                  setSelectedParserForAnalysis("");
                  const fileInput = document.getElementById(
                    "file-upload",
                  ) as HTMLInputElement;
                  if (fileInput) fileInput.value = "";
                  toast({
                    title: "Cleared",
                    description: "All upload data and results cleared.",
                    duration: 3000,
                  });
                }}
                className="text-red-600 hover:text-red-700 ml-auto"
                disabled={
                  isUploadingFile ||
                  isAnalyzing ||
                  (!uploadedFile && !testResults && !selectedPreloadedFile)
                }
              >
                <X className="w-4 h-4 mr-1" />
                Clear All
              </Button>
            )}
          </div>

          {/* Three Column Layout: Selected Parser | Document Upload | Result Analysis */}
          <div
            className={`grid gap-3 items-stretch flex-1 overflow-hidden transition-all duration-200 ease-in-out ${
              // Grid columns based on collapse states
              isParserSectionCollapsed && isResultSectionCollapsed
                ? "grid-cols-[60px_minmax(0,1fr)_60px]" // Both collapsed
                : isParserSectionCollapsed && !isResultSectionCollapsed
                  ? "grid-cols-[60px_minmax(0,60fr)_minmax(200px,15fr)]" // Parser collapsed, Result expanded
                  : !isParserSectionCollapsed && isResultSectionCollapsed
                    ? "grid-cols-[minmax(280px,25fr)_minmax(0,60fr)_60px]" // Parser expanded, Result collapsed
                    : "grid-cols-[minmax(280px,25fr)_minmax(0,60fr)_minmax(200px,15fr)]" // Both expanded
            }`}
          >
            {/* Column 1: Selected Parser */}
            <Card className="flex flex-col h-full overflow-hidden transition-all duration-200 ease-in-out">
              {isParserSectionCollapsed ? (
                // Collapsed state: Show only chevron button at TOP
                <div className="flex items-start justify-center pt-4 h-full">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsParserSectionCollapsed(false)}
                    className="h-9 w-9 text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
                    title="Expand Selected Parser"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              ) : (
                // Expanded state: Show full header and content
                <>
                  <CardHeader className="pb-3 flex-shrink-0">
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-base flex items-center">
                          <Settings className="w-4 h-4 mr-2" />
                          Selected Parser
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Choose and configure your parsing engine
                        </CardDescription>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsParserSectionCollapsed(true)}
                        className="h-8 w-8 text-muted-foreground flex-shrink-0"
                        title="Collapse Selected Parser"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto">
                    {/* Selected Parser (collapsible) */}
                    <div className="rounded-lg border bg-white shadow-sm">
                      <div className="flex items-center justify-between gap-3 p-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-md bg-primary/10 text-primary">
                            {SelectedParserIcon ? (
                              <SelectedParserIcon className="w-4 h-4" />
                            ) : (
                              <Cpu className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-semibold">
                              Selected Parser
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {selectedParserType
                                ? selectedParserMeta?.name
                                : "Click the + button to choose a parsing engine"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 w-8 p-0"
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-80">
                              <DropdownMenuLabel className="flex items-center">
                                <Cpu className="w-4 h-4 mr-2" />
                                Local Parsers
                              </DropdownMenuLabel>
                              {parserTypes
                                .filter(
                                  (type) => type.category === "Local Parser",
                                )
                                .map((type) => {
                                  const IconComponent = type.icon;
                                  return (
                                    <HoverCard key={type.id} openDelay={200}>
                                      <HoverCardTrigger asChild>
                                        <DropdownMenuItem
                                          className="flex items-start space-x-3 p-3 cursor-pointer"
                                          onClick={() =>
                                            handleParserTypeSelect(type.id)
                                          }
                                        >
                                          <IconComponent className="w-5 h-5 text-primary mt-0.5" />
                                          <div className="flex-1">
                                            <div className="font-medium">
                                              {type.name}
                                            </div>
                                            <div className="text-sm text-muted-foreground">
                                              {type.description}
                                            </div>
                                          </div>
                                          <Info className="w-4 h-4 text-muted-foreground opacity-50" />
                                        </DropdownMenuItem>
                                      </HoverCardTrigger>
                                      <HoverCardContent
                                        side="right"
                                        align="start"
                                        className="w-96 p-5"
                                      >
                                        <div className="space-y-4">
                                          <div className="flex items-center justify-between">
                                            <h4 className="font-semibold text-base">
                                              {type.name}
                                            </h4>
                                            <Badge
                                              variant={
                                                type.stats?.cost === "Free"
                                                  ? "secondary"
                                                  : "default"
                                              }
                                            >
                                              {type.stats?.cost}
                                            </Badge>
                                          </div>

                                          {type.details && (
                                            <>
                                              {/* Purpose */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                                                  <p className="text-xs font-semibold text-primary uppercase tracking-wide">
                                                    Purpose
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.purpose}
                                                </p>
                                              </div>

                                              {/* How it works */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Lightbulb className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                                                    How it works:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.howItWorks}
                                                </p>
                                              </div>

                                              {/* Best for */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Target className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                                                  <p className="text-xs font-semibold text-green-600 dark:text-green-400">
                                                    Best for:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.bestFor}
                                                </p>
                                              </div>

                                              {/* Examples */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <FileSearch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                                                    Examples:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-muted-foreground italic leading-relaxed">
                                                  {type.details.examples}
                                                </p>
                                              </div>
                                            </>
                                          )}

                                          {/* Stats Section */}
                                          <div className="pt-3 border-t space-y-3">
                                            <div className="space-y-1">
                                              <div className="flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                  Accuracy
                                                </span>
                                                <span className="font-medium">
                                                  {type.stats?.accuracy}%
                                                </span>
                                              </div>
                                              <Progress
                                                value={type.stats?.accuracy}
                                                className="h-1.5"
                                              />
                                            </div>
                                            <div className="space-y-1">
                                              <div className="flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                  Speed
                                                </span>
                                                <span className="font-medium">
                                                  {type.stats?.speedLabel}
                                                </span>
                                              </div>
                                              <Progress
                                                value={type.stats?.speed}
                                                className="h-1.5"
                                              />
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                              {type.stats?.tags.map(
                                                (tag: string) => (
                                                  <Badge
                                                    key={tag}
                                                    variant="outline"
                                                    className="text-xs font-normal"
                                                  >
                                                    {tag}
                                                  </Badge>
                                                ),
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      </HoverCardContent>
                                    </HoverCard>
                                  );
                                })}
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel className="flex items-center">
                                <Cloud className="w-4 h-4 mr-2" />
                                Cloud Parsers
                              </DropdownMenuLabel>
                              {parserTypes
                                .filter(
                                  (type) => type.category === "Cloud Parser",
                                )
                                .map((type) => {
                                  const IconComponent = type.icon;
                                  return (
                                    <HoverCard key={type.id} openDelay={200}>
                                      <HoverCardTrigger asChild>
                                        <DropdownMenuItem
                                          className="flex items-start space-x-3 p-3 cursor-pointer"
                                          onClick={() =>
                                            handleParserTypeSelect(type.id)
                                          }
                                        >
                                          <IconComponent className="w-5 h-5 text-primary mt-0.5" />
                                          <div className="flex-1">
                                            <div className="font-medium">
                                              {type.name}
                                            </div>
                                            <div className="text-sm text-muted-foreground">
                                              {type.description}
                                            </div>
                                          </div>
                                          <Info className="w-4 h-4 text-muted-foreground opacity-50" />
                                        </DropdownMenuItem>
                                      </HoverCardTrigger>
                                      <HoverCardContent
                                        side="right"
                                        align="start"
                                        className="w-96 p-5"
                                      >
                                        <div className="space-y-4">
                                          <div className="flex items-center justify-between">
                                            <h4 className="font-semibold text-base">
                                              {type.name}
                                            </h4>
                                            <Badge
                                              variant={
                                                type.stats?.cost === "Free"
                                                  ? "secondary"
                                                  : "default"
                                              }
                                            >
                                              {type.stats?.cost}
                                            </Badge>
                                          </div>

                                          {type.details && (
                                            <>
                                              {/* Purpose */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                                                  <p className="text-xs font-semibold text-primary uppercase tracking-wide">
                                                    Purpose
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.purpose}
                                                </p>
                                              </div>

                                              {/* How it works */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Lightbulb className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                                                    How it works:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.howItWorks}
                                                </p>
                                              </div>

                                              {/* Best for */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <Target className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                                                  <p className="text-xs font-semibold text-green-600 dark:text-green-400">
                                                    Best for:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-foreground leading-relaxed">
                                                  {type.details.bestFor}
                                                </p>
                                              </div>

                                              {/* Examples */}
                                              <div className="space-y-1.5">
                                                <div className="flex items-center gap-1.5">
                                                  <FileSearch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                                                    Examples:
                                                  </p>
                                                </div>
                                                <p className="text-sm text-muted-foreground italic leading-relaxed">
                                                  {type.details.examples}
                                                </p>
                                              </div>
                                            </>
                                          )}

                                          {/* Stats Section */}
                                          <div className="pt-3 border-t space-y-3">
                                            <div className="space-y-1">
                                              <div className="flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                  Accuracy
                                                </span>
                                                <span className="font-medium">
                                                  {type.stats?.accuracy}%
                                                </span>
                                              </div>
                                              <Progress
                                                value={type.stats?.accuracy}
                                                className="h-1.5"
                                              />
                                            </div>
                                            <div className="space-y-1">
                                              <div className="flex justify-between text-xs">
                                                <span className="text-muted-foreground">
                                                  Speed
                                                </span>
                                                <span className="font-medium">
                                                  {type.stats?.speedLabel}
                                                </span>
                                              </div>
                                              <Progress
                                                value={type.stats?.speed}
                                                className="h-1.5"
                                              />
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                              {type.stats?.tags.map(
                                                (tag: string) => (
                                                  <Badge
                                                    key={tag}
                                                    variant="outline"
                                                    className="text-xs font-normal"
                                                  >
                                                    {tag}
                                                  </Badge>
                                                ),
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      </HoverCardContent>
                                    </HoverCard>
                                  );
                                })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      {!isParserSectionCollapsed && (
                        <div className="border-t p-4 space-y-4 bg-muted/10">
                          {!selectedParserType ? (
                            <div className="text-center py-8 text-muted-foreground">
                              <div className="text-lg mb-2">
                                No parser selected
                              </div>
                              <div className="text-sm">
                                Click the + button above to select a parser type
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between p-3 bg-primary/5 rounded-lg border">
                                <div className="flex items-center space-x-3">
                                  {SelectedParserIcon && (
                                    <SelectedParserIcon className="w-5 h-5 text-primary" />
                                  )}
                                  <div>
                                    <p className="font-medium text-sm">
                                      {selectedParserMeta?.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                      {selectedParserMeta?.category}
                                    </p>
                                  </div>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedParserType("");
                                    if (isEditing) {
                                      const currentName = parserFormData.name;
                                      const currentDescription =
                                        parserFormData.description;
                                      setParserFormData((prev) => ({
                                        ...prev,
                                        type: "",
                                        config: {},
                                        name: currentName,
                                        description: currentDescription,
                                      }));
                                    } else {
                                      setParserFormData((prev) => ({
                                        ...prev,
                                        name: "",
                                        description: "",
                                        type: "",
                                        config: {},
                                      }));
                                    }
                                  }}
                                >
                                  Change
                                </Button>
                              </div>

                              {/* Performance Insights */}
                              <div className="p-3 border rounded-lg bg-accent/10 space-y-3">
                                <h4 className="text-xs font-semibold flex items-center gap-1.5">
                                  <Zap className="w-3.5 h-3.5 text-yellow-500" />
                                  Performance Insights
                                </h4>
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-[10px] text-muted-foreground">
                                      <span>Accuracy</span>
                                      <span>
                                        {selectedParserMeta?.stats?.accuracy}%
                                      </span>
                                    </div>
                                    <Progress
                                      value={
                                        selectedParserMeta?.stats?.accuracy
                                      }
                                      className="h-1.5"
                                      color="success"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-[10px] text-muted-foreground">
                                      <span>Speed</span>
                                      <span>
                                        {selectedParserMeta?.stats?.speedLabel}
                                      </span>
                                    </div>
                                    <Progress
                                      value={selectedParserMeta?.stats?.speed}
                                      className="h-1.5"
                                      color="primary"
                                    />
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {selectedParserMeta?.stats?.tags.map(
                                    (tag: string) => (
                                      <Badge
                                        key={tag}
                                        variant="secondary"
                                        className="text-[10px] px-1.5 py-0 h-5 font-normal"
                                      >
                                        {tag}
                                      </Badge>
                                    ),
                                  )}
                                </div>
                              </div>

                              {renderConfigurationForm()}

                              <div className="pt-4 border-t">
                                <Button
                                  onClick={handleSaveParser}
                                  disabled={
                                    !parserFormData.name ||
                                    !selectedParserType ||
                                    isSaving
                                  }
                                  className="w-full"
                                >
                                  {isSaving ? (
                                    <>
                                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                      {isEditing ? "Updating..." : "Saving..."}
                                    </>
                                  ) : (
                                    <>
                                      <Save className="w-4 h-4 mr-2" />
                                      {isEditing
                                        ? "Update Parser"
                                        : "Save Parser"}
                                    </>
                                  )}
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </>
              )}
            </Card>

            {/* Column 2: Document Upload & Preview */}
            <Card className="flex flex-col h-full overflow-hidden transition-all duration-200 ease-in-out">
              {/* Status Messages - Only show container when messages are active */}
              {(isUploadingFile ||
                (uploadedFile &&
                  !taskId &&
                  !isUploadingFile &&
                  !selectedParserForAnalysis)) && (
                <div className="px-6 pt-2 pb-1 space-y-1.5 flex-shrink-0">
                  {isUploadingFile && (
                    <div className="text-sm text-blue-600 p-2 bg-blue-50 rounded">
                      Creating parse task... Please wait.
                    </div>
                  )}

                  {uploadedFile &&
                    !taskId &&
                    !isUploadingFile &&
                    !selectedParserForAnalysis && (
                      <div className="text-sm text-amber-600 p-2 bg-amber-50 rounded">
                        Please select a parser first to generate a task ID.
                      </div>
                    )}
                </div>
              )}

              <CardContent className="flex flex-col flex-1 min-h-0 overflow-hidden relative">
                <div className="grid gap-2 absolute inset-0 bg-white rounded-lg border border-gray-200/60 shadow-sm overflow-hidden lg:grid-cols-[minmax(260px,0.45fr)_minmax(0,1fr)]">
                  {/* Left: Upload Section with Preloaded Documents below */}
                  <div className="flex flex-col gap-2.5 p-2.5 bg-gray-50/50 lg:border-r border-gray-200/60 min-h-0 h-full">
                    {/* Upload Controls */}
                    <div className="space-y-2 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                      {/* Select Parser Dropdown */}
                      <div className="space-y-1.5 w-full">
                        <Label
                          htmlFor="parser-selection"
                          className="text-xs font-medium text-gray-700"
                        >
                          Select Parser
                        </Label>
                        <Select
                          value={selectedParserForAnalysis}
                          onValueChange={async (value) => {
                            setSelectedParserForAnalysis(value);

                            // Clear upload error message when parser is selected
                            setUploadErrorMessage("");

                            // If there's an uploaded file but no task ID, and we now have a parser selected, create the task
                            if (uploadedFile && !taskId && value) {
                              console.log(
                                "🔄 Parser selected, creating task for existing file...",
                              );
                              // Clear any previous error messages
                              setUploadErrorMessage("");
                              const newTaskId =
                                await createTaskFromFileUpload(uploadedFile);
                              if (newTaskId) {
                                console.log(
                                  "✅ Task ID generated after parser selection:",
                                  newTaskId,
                                );
                              }
                            }

                            // If changing parser and we already have a task, clear it so user knows to re-upload
                            if (taskId && value !== selectedParserForAnalysis) {
                              setTaskId(null);
                              setTestResults("");
                              setIsUploadedFileResult(false);
                              setTaskStatus(null);
                              setTaskMessage(null);
                              setSelectedPreloadedFileSource(null);
                              toast({
                                title: "Parser changed",
                                description:
                                  "Please re-upload your file to generate a new task with the selected parser.",
                                variant: "default",
                                duration: 3000,
                              });
                            }
                          }}
                        >
                          <SelectTrigger className="w-full overflow-hidden text-left h-9">
                            <SelectValue
                              placeholder={
                                (Array.isArray(savedParsers)
                                  ? savedParsers
                                  : []
                                ).length === 0
                                  ? "No parsers configured"
                                  : "Choose a saved parser"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {(Array.isArray(savedParsers) ? savedParsers : [])
                              .length === 0 ? (
                              <SelectItem value="none" disabled>
                                <div className="flex items-center space-x-2 text-muted-foreground">
                                  <FileText className="w-4 h-4 flex-shrink-0" />
                                  <span>No Parser Configured</span>
                                </div>
                              </SelectItem>
                            ) : (
                              (Array.isArray(savedParsers)
                                ? savedParsers
                                : []
                              ).map((parser: ParserProfile) => (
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
                                    <span className="truncate max-w-[120px]">
                                      {parser.name}
                                    </span>
                                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                                      ({parser.type})
                                    </span>
                                  </div>
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Drag & Drop Upload Zone */}
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-gray-700">
                          Upload File
                        </Label>
                        <div
                          className={`border-2 border-dashed rounded-lg p-4 text-center transition-colors ${
                            isUploadingFile || !selectedParserForAnalysis
                              ? "border-gray-200 bg-gray-50 cursor-not-allowed"
                              : "border-blue-300 bg-blue-50/30 hover:bg-blue-50/50 cursor-pointer"
                          }`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (!isUploadingFile && selectedParserForAnalysis) {
                              e.currentTarget.classList.add(
                                "border-blue-500",
                                "bg-blue-100/50",
                              );
                            }
                          }}
                          onDragLeave={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.remove(
                              "border-blue-500",
                              "bg-blue-100/50",
                            );
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.remove(
                              "border-blue-500",
                              "bg-blue-100/50",
                            );
                            if (!isUploadingFile && selectedParserForAnalysis) {
                              const files = e.dataTransfer.files;
                              if (files.length > 0) {
                                const file = files[0];
                                const acceptedTypes = [
                                  ".pdf",
                                  ".png",
                                  ".jpg",
                                  ".jpeg",
                                  ".tiff",
                                  ".bmp",
                                  ".gif",
                                ];
                                const fileExt =
                                  "." +
                                  file.name.split(".").pop()?.toLowerCase();
                                if (acceptedTypes.includes(fileExt)) {
                                  // Simulate file input change
                                  const dataTransfer = new DataTransfer();
                                  dataTransfer.items.add(file);
                                  const fileInput = document.getElementById(
                                    "file-upload",
                                  ) as HTMLInputElement;
                                  if (fileInput) {
                                    fileInput.files = dataTransfer.files;
                                    fileInput.dispatchEvent(
                                      new Event("change", { bubbles: true }),
                                    );
                                  }
                                } else {
                                  toast({
                                    title: "Invalid file type",
                                    description:
                                      "Please upload PDF or image files only.",
                                    variant: "destructive",
                                    duration: 3000,
                                  });
                                }
                              }
                            }
                          }}
                          onClick={() => {
                            if (!isUploadingFile && selectedParserForAnalysis) {
                              document.getElementById("file-upload")?.click();
                            }
                          }}
                        >
                          <Upload className="w-5 h-5 mx-auto mb-2 text-blue-500" />
                          <p className="text-xs text-gray-600 mb-1">
                            {isUploadingFile
                              ? "Creating task..."
                              : "Drag & drop or click to upload"}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-3 text-xs mt-1"
                            disabled={
                              isUploadingFile || !selectedParserForAnalysis
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              document.getElementById("file-upload")?.click();
                            }}
                          >
                            Upload
                          </Button>
                        </div>
                      </div>

                      {/* Uploaded File Display */}
                      {uploadedFile && (
                        <div className="flex items-center justify-between bg-gray-100 px-2 py-1.5 rounded text-xs">
                          <span className="font-medium truncate text-gray-700">
                            {uploadedFile.name}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={removeFile}
                            className="text-red-500 hover:text-red-700 h-6 px-2 text-xs"
                            disabled={isUploadingFile}
                          >
                            <X className="w-3 h-3 mr-0.5" />
                            Remove
                          </Button>
                        </div>
                      )}

                      {/* Messages */}
                      {!selectedParserForAnalysis && (
                        <p className="text-xs text-amber-600">
                          Please select a parser before uploading a document
                        </p>
                      )}

                      {/* Upload error message */}
                      {uploadErrorMessage && (
                        <div className="text-sm text-red-600 p-2 bg-red-50 rounded border border-red-200">
                          {uploadErrorMessage}
                        </div>
                      )}
                    </div>

                    {/* Sample Documents Section - Below Upload Controls */}
                    <div className="flex flex-col gap-2 bg-white rounded border border-gray-200/40 p-2.5 flex-1 min-h-0">
                      <Label className="text-xs font-medium text-gray-700 flex-shrink-0">
                        Sample Documents
                      </Label>
                      {isEditing && sampleFiles.length > 0 ? (
                        <div className="grid grid-cols-2 gap-2 flex-1 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-gray-300/50 scrollbar-track-transparent">
                          {sampleFiles.map((file) => (
                            <div
                              key={file.file_id}
                              className={`cursor-pointer transition-all duration-200 hover:opacity-90 hover:scale-[1.02] rounded-lg border ${
                                selectedPreloadedFile?.file_id === file.file_id
                                  ? "ring-2 ring-blue-500/40 border-blue-300 shadow-md bg-blue-50/30"
                                  : "border-gray-200/60 hover:border-blue-300/60 hover:shadow-sm bg-white"
                              } ${isLoadingSampleFile && selectedPreloadedFile?.file_id === file.file_id ? "opacity-50 cursor-wait" : ""}`}
                              onClick={() =>
                                !isLoadingSampleFile &&
                                handlePreloadedDocumentClick(file)
                              }
                              title={file.file_name}
                            >
                              <div className="relative w-full aspect-[3/4] bg-gradient-to-br from-gray-50 to-gray-100 rounded-t-lg overflow-hidden">
                                {file.thumbnail ? (
                                  <img
                                    src={
                                      file.thumbnail.startsWith("data:") || file.thumbnail.startsWith("http")
                                        ? file.thumbnail
                                        : `data:image/png;base64,${file.thumbnail}`
                                    }
                                    alt={file.file_name}
                                    className="w-full h-full object-cover transition-transform duration-200"
                                  />
                                ) : (
                                  // No thumbnail (non-PDF/image files, or missing/unreadable): a file icon.
                                  <div
                                    className="w-full h-full flex items-center justify-center bg-gray-100"
                                    title={(file as { thumbnail_error?: string | null }).thumbnail_error || "No preview available"}
                                  >
                                    <FileText className="w-8 h-8 text-gray-400" />
                                  </div>
                                )}
                                {isLoadingSampleFile &&
                                  selectedPreloadedFile?.file_id ===
                                    file.file_id && (
                                    <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center">
                                      <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                    </div>
                                  )}
                              </div>
                              <div className="text-xs text-center truncate px-2 py-1.5 text-gray-600 bg-gray-50/50">
                                {file.file_name}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="border-2 border-dashed border-gray-200/60 rounded-lg bg-gradient-to-br from-gray-50/50 to-gray-100/30 flex-1 flex flex-col items-center justify-center">
                          <FileText className="w-6 h-6 mb-2 text-gray-400" />
                          <p className="text-xs text-gray-500 text-center">
                            {isEditing
                              ? "No pre-loaded documents"
                              : "Open a saved parser"}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Document Viewer Section */}
                  <div className="flex flex-col min-h-0 h-full p-2.5 bg-white">
                    <div className="flex items-center justify-between mb-1.5 flex-shrink-0 gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <Label className="text-xs font-medium text-gray-700 flex-shrink-0">
                          Document Preview
                        </Label>
                        {taskId && !isUploadingFile && (
                          <div className="text-xs text-green-700 px-1.5 py-0.5 bg-green-50 rounded border border-green-200 flex-shrink-0">
                            <span className="font-medium">Task ID:</span>{" "}
                            <span className="font-mono text-xs text-green-800">
                              {taskId}
                            </span>
                          </div>
                        )}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          console.log("🧹 Clear All button clicked");

                          // Abort any ongoing fetch operations
                          if (abortController) {
                            console.log("🛑 Aborting ongoing operations...");
                            abortController.abort();
                            setAbortController(null);
                          }

                          // Clean up object URL if it exists
                          if (filePreview && filePreview.startsWith("blob:")) {
                            URL.revokeObjectURL(filePreview);
                          }

                          // Reset all state except selected parser
                          setTestDocument("");
                          setTestResults("");
                          setIsUploadedFileResult(false);
                          setUploadedFile(null);
                          setFilePreview(null);
                          setSelectedPreloadedFile(null);
                          setSelectedPreloadedFileSource(null);
                          setLoadedFileContent(null);
                          setTaskId(null);
                          setTaskStatus(null);
                          setTaskMessage(null);
                          setIsManuallyCleared(true);
                          setIsAnalyzing(false);
                          setIsUploadingFile(false);
                          setIsLoadingSampleFile(false);
                          setUploadErrorMessage("");
                          // Note: selectedParserForAnalysis is NOT reset

                          console.log(
                            "🧹 All data cleared except selected parser",
                          );

                          // Reset file input
                          const fileInput = document.getElementById(
                            "file-upload",
                          ) as HTMLInputElement;
                          if (fileInput) {
                            fileInput.value = "";
                          }

                          toast({
                            title: "Cleared",
                            description:
                              "All upload data and results cleared. Parser selection preserved.",
                            variant: "success",
                            duration: 3000,
                          });
                        }}
                        className="h-7 px-3 text-xs"
                        disabled={
                          isUploadingFile ||
                          isAnalyzing ||
                          (!uploadedFile &&
                            !testResults &&
                            !selectedPreloadedFile)
                        }
                      >
                        <X className="w-3 h-3 mr-1" />
                        Clear All
                      </Button>
                    </div>
                    <div className="flex-1 min-h-0 border border-gray-200/60 rounded-lg shadow-sm overflow-hidden bg-white">
                      <DocumentViewer
                        file={uploadedFile}
                        filePreview={filePreview}
                      />
                    </div>
                  </div>
                </div>

                <input
                  id="file-upload"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.tiff,.bmp,.gif"
                  onChange={handleFileInputChange}
                  className="hidden"
                  disabled={isUploadingFile}
                  key={
                    uploadedFile
                      ? uploadedFile.name + uploadedFile.size
                      : "no-file"
                  }
                />
              </CardContent>
            </Card>

            {/* Column 3: Result Analysis */}
            <Card className="h-full flex flex-col overflow-hidden transition-all duration-200 ease-in-out">
              {isResultSectionCollapsed ? (
                // Collapsed state: Show only chevron button at TOP
                <div className="flex items-start justify-center pt-4 h-full">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsResultSectionCollapsed(false)}
                    className="h-9 w-9 text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
                    title="Expand Result Analysis"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                </div>
              ) : (
                // Expanded state: Show full content
                <>
                  <CardHeader className="pb-3 flex-shrink-0">
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-base flex items-center">
                          <Play className="w-4 h-4 mr-2" />
                          Result Analysis
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Execute parser and view results
                        </CardDescription>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsResultSectionCollapsed(true)}
                        className="h-8 w-8 text-muted-foreground flex-shrink-0"
                        title="Collapse Result Analysis"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 flex-1 overflow-y-auto overflow-x-hidden">
                    {/* Process File/Save Results/View Results Button */}
                    <div className="flex-shrink-0">
                      {(() => {
                        // Check if we have processed output
                        let hasProcessedOutput = false;
                        let hasUnprocessedFile = !!(
                          selectedPreloadedFile ||
                          filePreview ||
                          testDocument.trim()
                        );
                        const isTestFileRuntimeMode =
                          selectedPreloadedFileSource === "test";
                        const isParsedFileMode =
                          selectedPreloadedFileSource === "parsed";

                        try {
                          if (testResults && testResults.trim()) {
                            const parsed = JSON.parse(testResults);
                            // Check for various indicators of processed output
                            if (isTestFileRuntimeMode) {
                              hasProcessedOutput = !!(
                                parsed.outputJson ||
                                parsed.output ||
                                parsed.fullApiResponse?.output ||
                                (Array.isArray(parsed.parser_output)
                                  ? parsed.parser_output.length > 0
                                  : !!parsed.parser_output)
                              );
                            } else {
                              hasProcessedOutput = !!(
                                parsed.outputJson ||
                                parsed.output ||
                                parsed.fullApiResponse?.output ||
                                (Array.isArray(parsed.parser_output) &&
                                  parsed.parser_output.length > 0 &&
                                  (parsed.status === "success" ||
                                    parsed.status === "completed")) ||
                                (parsed.file_content &&
                                  parsed.status === "success") ||
                                (parsed.fullApiResponse &&
                                  parsed.fullApiResponse.file_content) ||
                                (parsed.status === "success" &&
                                  (parsed.file_id || parsed.file_name))
                              );
                            }
                          }
                        } catch {
                          hasProcessedOutput = false;
                        }

                        if (isParsedFileMode) {
                          return (
                            <Button
                              onClick={() => setResultModalOpen(true)}
                              disabled={!testResults || isLoadingSampleFile}
                              className="w-full"
                              size="lg"
                            >
                              <FileText className="w-4 h-4 mr-2" />
                              View Results
                            </Button>
                          );
                        }

                        if (hasProcessedOutput && !isAnalyzing) {
                          // Results available - show View Full Results and Save Results buttons
                          return (
                            <div className="space-y-2">
                              <Button
                                onClick={() => setResultModalOpen(true)}
                                className="w-full"
                                size="lg"
                              >
                                <FileText className="w-4 h-4 mr-2" />
                                View Full Results
                              </Button>
                              <Button
                                onClick={() => {
                                  (async () => {
                                    try {
                                      if (
                                        selectedPreloadedFileSource === "test"
                                      ) {
                                        await saveTestFileOutputToApi();
                                        toast({
                                          title: "Results Saved",
                                          description:
                                            "Results saved successfully.",
                                          variant: "success",
                                          duration: 3000,
                                        });
                                      } else {
                                        downloadResultsJson();
                                      }
                                    } catch (err) {
                                      toast({
                                        title: "Save failed",
                                        description:
                                          err instanceof Error
                                            ? err.message
                                            : "Could not save results.",
                                        variant: "destructive",
                                        duration: 3000,
                                      });
                                    }
                                  })();
                                }}
                                variant="outline"
                                className="w-full"
                                size="lg"
                              >
                                <Save className="w-4 h-4 mr-2" />
                                Save Results
                              </Button>
                            </div>
                          );
                        } else if (hasUnprocessedFile && !hasProcessedOutput) {
                          // File needs processing or just finished processing
                          if (isTestFileRuntimeMode) {
                            if (taskId) {
                              return (
                                <div className="space-y-2">
                                  <Button
                                    onClick={runDocumentAnalysis}
                                    disabled={
                                      !taskId ||
                                      !selectedParserForAnalysis ||
                                      isAnalyzing
                                    }
                                    className="w-full"
                                    size="lg"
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
                                    onClick={() => {
                                      (async () => {
                                        try {
                                          if (
                                            selectedPreloadedFileSource ===
                                            "test"
                                          ) {
                                            await saveTestFileOutputToApi();
                                            toast({
                                              title: "Results Saved",
                                              description:
                                                "Results saved successfully.",
                                              variant: "success",
                                              duration: 3000,
                                            });
                                          } else {
                                            downloadResultsJson();
                                          }
                                        } catch (err) {
                                          toast({
                                            title: "Save failed",
                                            description:
                                              err instanceof Error
                                                ? err.message
                                                : "Could not save results.",
                                            variant: "destructive",
                                            duration: 3000,
                                          });
                                        }
                                      })();
                                    }}
                                    variant="outline"
                                    className="w-full"
                                    size="lg"
                                    disabled={!hasProcessedOutput}
                                  >
                                    <Save className="w-4 h-4 mr-2" />
                                    Save Results
                                  </Button>
                                </div>
                              );
                            }

                            return (
                              <Button
                                onClick={createTaskFromPreloadedFile}
                                disabled={
                                  !selectedParserForAnalysis ||
                                  isUploadingFile ||
                                  isAnalyzing ||
                                  isLoadingSampleFile ||
                                  !loadedFileContent
                                }
                                className="w-full"
                                size="lg"
                              >
                                {isUploadingFile ? (
                                  <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Creating Task...
                                  </>
                                ) : (
                                  <>
                                    <Cpu className="w-4 h-4 mr-2" />
                                    Process File
                                  </>
                                )}
                              </Button>
                            );
                          }

                          return (
                            <Button
                              onClick={runDocumentAnalysis}
                              disabled={
                                (!taskId && !testDocument.trim()) ||
                                !selectedParserForAnalysis ||
                                isUploadingFile ||
                                isAnalyzing
                              }
                              className="w-full"
                              size="lg"
                            >
                              {isUploadingFile ? (
                                <>
                                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  Creating Task...
                                </>
                              ) : isAnalyzing ? (
                                <>
                                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  Processing...
                                </>
                              ) : (
                                <>
                                  <Cpu className="w-4 h-4 mr-2" />
                                  Process File
                                </>
                              )}
                            </Button>
                          );
                        } else {
                          // No file selected
                          return (
                            <Button
                              disabled={true}
                              className="w-full"
                              size="lg"
                              variant="outline"
                            >
                              <Upload className="w-4 h-4 mr-2" />
                              Select File to Process
                            </Button>
                          );
                        }
                      })()}
                    </div>

                    {/* Help text - with smooth transitions */}
                    <div style={{ minHeight: "24px" }} className="relative">
                      <p
                        className={`text-xs text-muted-foreground text-center absolute inset-x-0 transition-opacity duration-300 ease-in-out ${
                          !taskId && !testDocument.trim() && !isAnalyzing
                            ? "opacity-100"
                            : "opacity-0 pointer-events-none"
                        }`}
                      >
                        Upload a document or provide sample text to enable
                        analysis
                      </p>

                      <p
                        className={`text-xs text-green-600 text-center absolute inset-x-0 transition-opacity duration-300 ease-in-out ${
                          taskId && !isAnalyzing
                            ? "opacity-100"
                            : "opacity-0 pointer-events-none"
                        }`}
                      >
                        Task ready. Status: {taskStatus || "Unknown"}
                        {taskMessage ? ` - ${taskMessage}` : ""}
                      </p>
                    </div>

                    {/* Results - with smooth transitions */}
                    <div
                      className={`space-y-2 transition-opacity duration-300 ease-in-out flex-1 min-h-0 flex flex-col ${
                        testResults
                          ? "opacity-100"
                          : "opacity-0 pointer-events-none"
                      }`}
                    >
                      {testResults && (
                        <>
                          <div className="flex items-center justify-between flex-shrink-0">
                            <div className="flex items-center gap-2">
                              <label className="text-sm font-medium">
                                Results Preview
                              </label>
                              <Badge variant="outline" className="text-xs">
                                {selectedPreloadedFile
                                  ? "Evaluation Data"
                                  : "Analysis Data"}
                              </Badge>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                console.log(
                                  "🧹 Clear button clicked, current taskStatus:",
                                  taskStatus,
                                );

                                // Abort any ongoing fetch operations
                                if (abortController) {
                                  console.log(
                                    "🛑 Aborting ongoing operations...",
                                  );
                                  abortController.abort();
                                  setAbortController(null);
                                }

                                // Clean up object URL if it exists
                                if (
                                  filePreview &&
                                  filePreview.startsWith("blob:")
                                ) {
                                  URL.revokeObjectURL(filePreview);
                                }

                                // Reset all state
                                setTestDocument("");
                                setTestResults("");
                                setIsUploadedFileResult(false);
                                setUploadedFile(null);
                                setFilePreview(null);
                                setSelectedPreloadedFile(null);
                                setSelectedPreloadedFileSource(null);
                                setLoadedFileContent(null);
                                setTaskId(null);
                                setTaskStatus(null);
                                setTaskMessage(null);
                                setIsManuallyCleared(true); // Mark as manually cleared
                                setIsAnalyzing(false);
                                setIsUploadingFile(false);
                                setIsLoadingSampleFile(false);
                                setUploadErrorMessage("");

                                console.log(
                                  "🧹 All state reset, taskStatus should now be null, isManuallyCleared set to true",
                                );

                                // Reset file input
                                const fileInput = document.getElementById(
                                  "file-upload",
                                ) as HTMLInputElement;
                                if (fileInput) {
                                  fileInput.value = "";
                                }

                                console.log(
                                  "🧹 All data cleared and component reset",
                                );

                                toast({
                                  title: "Cleared",
                                  description:
                                    "All operations cancelled and data cleared.",
                                  variant: "success",
                                });
                              }}
                            >
                              Clear
                            </Button>
                          </div>
                          <div
                            className="bg-white p-3 rounded-lg border flex-1 min-h-0 overflow-auto cursor-pointer hover:bg-gray-50 transition-colors relative group"
                            onClick={(e) => {
                              e.stopPropagation();
                              setResultModalOpen(true);
                            }}
                            role="button"
                            tabIndex={0}
                            title="Click to view in popup"
                          >
                            <div className="absolute inset-0 bg-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg pointer-events-none z-10" />
                            <pre
                              className="text-xs whitespace-pre-wrap font-mono text-gray-800 break-words w-full pointer-events-none select-none"
                              style={{
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                              }}
                            >
                              {getOutputPreview(testResults)}
                            </pre>
                          </div>
                          <p className="text-xs text-muted-foreground text-center flex-shrink-0">
                            Click to open detailed results modal with table view
                            and download options
                          </p>
                        </>
                      )}
                    </div>
                  </CardContent>
                </>
              )}
            </Card>
          </div>
        </div>

        {/* Results Modal - must be inside this return block so it renders when currentView === 'new' */}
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
                      Parser Analysis Results
                    </DialogTitle>
                  </div>
                  <Badge
                    variant="secondary"
                    className="text-xs shrink-0 hidden sm:inline-flex"
                  >
                    {selectedPreloadedFile
                      ? `File: ${selectedPreloadedFile.file_name}`
                      : "Analysis Output"}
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
              <Badge
                variant="secondary"
                className="text-xs sm:hidden self-start"
              >
                {selectedPreloadedFile
                  ? `File: ${selectedPreloadedFile.file_name}`
                  : "Analysis Output"}
              </Badge>
            </DialogHeader>

            <div className="flex-1 overflow-hidden bg-gray-50">
              <div className="h-[calc(90vh-140px)] overflow-auto p-6">
                {resultView === "table" ? (
                  (() => {
                    try {
                      const parsed = JSON.parse(testResults || "{}");
                      if (
                        !parsed ||
                        typeof parsed !== "object" ||
                        Object.keys(parsed).length === 0
                      ) {
                        return (
                          <div className="bg-white rounded-lg shadow-sm border p-6">
                            <pre className="text-sm whitespace-pre-wrap break-words font-mono">
                              {testResults || "No results"}
                            </pre>
                          </div>
                        );
                      }

                      const outputPreview = getOutputPreview(testResults);
                      let outputParsed: any = null;
                      try {
                        outputParsed = JSON.parse(outputPreview);
                      } catch {}

                      const items =
                        outputParsed?.parser_output ||
                        outputParsed?.result?.parser_output ||
                        (Array.isArray(outputParsed) ? outputParsed : null);

                      if (Array.isArray(items) && items.length > 0) {
                        return (
                          <div className="space-y-4">
                            {items.map((item: any, index: number) => (
                              <div
                                key={index}
                                className="bg-white rounded-lg shadow-sm border p-4"
                              >
                                <div className="font-medium text-sm text-gray-500 mb-2">
                                  Item {index + 1}
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full border-collapse text-sm">
                                    <tbody>
                                      {Object.entries(item).map(
                                        ([key, value]) => (
                                          <tr
                                            key={key}
                                            className="hover:bg-gray-50"
                                          >
                                            <td className="border border-gray-200 px-3 py-2 font-medium text-gray-600 bg-gray-50 w-1/4">
                                              {key}
                                            </td>
                                            <td className="border border-gray-200 px-3 py-2 text-gray-900 break-words">
                                              {typeof value === "object" ? (
                                                <pre className="text-xs whitespace-pre-wrap font-mono">
                                                  {JSON.stringify(
                                                    value,
                                                    null,
                                                    2,
                                                  )}
                                                </pre>
                                              ) : (
                                                renderResultValue(value)
                                              )}
                                            </td>
                                          </tr>
                                        ),
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (
                        typeof outputParsed === "object" &&
                        outputParsed !== null
                      ) {
                        return (
                          <div className="bg-white rounded-lg shadow-sm border p-4">
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-sm">
                                <thead>
                                  <tr className="bg-gradient-to-r from-blue-50 to-indigo-50">
                                    <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700 w-1/3">
                                      Key
                                    </th>
                                    <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700">
                                      Value
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {Object.entries(outputParsed).map(
                                    ([key, value]) => (
                                      <tr
                                        key={key}
                                        className="hover:bg-gray-50"
                                      >
                                        <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600 bg-gray-50">
                                          {key}
                                        </td>
                                        <td className="border border-gray-300 px-4 py-2 text-gray-900 break-words">
                                          {typeof value === "object" ? (
                                            <pre className="text-xs whitespace-pre-wrap font-mono">
                                              {JSON.stringify(value, null, 2)}
                                            </pre>
                                          ) : (
                                            renderResultValue(value)
                                          )}
                                        </td>
                                      </tr>
                                    ),
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <pre className="text-sm whitespace-pre-wrap break-words font-mono">
                            {outputPreview || testResults}
                          </pre>
                        </div>
                      );
                    } catch {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <pre className="text-sm whitespace-pre-wrap break-words font-mono">
                            {testResults}
                          </pre>
                        </div>
                      );
                    }
                  })()
                ) : (
                  <div className="bg-gray-900 rounded-xl p-5 border shadow-sm">
                    <pre className="text-xs font-mono text-green-400 whitespace-pre-wrap leading-relaxed break-words">
                      {(() => {
                        try {
                          const parsed = JSON.parse(testResults || "{}");
                          return JSON.stringify(parsed, null, 2);
                        } catch {
                          return testResults;
                        }
                      })()}
                    </pre>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter className="px-6 py-4 border-t bg-white sticky bottom-0 z-10">
              <div className="flex items-center justify-between w-full flex-wrap gap-3">
                <div className="text-xs text-muted-foreground">
                  {(testResults || "").length} characters
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      try {
                        downloadResultsJson();
                      } catch (err) {
                        toast({
                          title: "Download failed",
                          description: "Could not download results.",
                          variant: "destructive",
                          duration: 3000,
                        });
                      }
                    }}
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

        {/* Unsaved Changes Dialog - must be inside this return block to render when currentView === 'new' */}
        <UnsavedChangesDialog
          open={showUnsavedDialog}
          onOpenChange={setShowUnsavedDialog}
          onDiscard={() => {
            setShowUnsavedDialog(false);
            setCurrentView("landing");
            setIsCreating(false);
            setIsEditing(false);
            setEditingParserId(null);
            setOriginalParserName(null);
            setOriginalParserFormData(null);
          }}
          onSave={
            parserFormData.name?.trim() && selectedParserType
              ? async () => {
                  setShowUnsavedDialog(false);
                  await handleSaveParser();
                }
              : undefined
          }
          changes={[
            ...(parserFormData.name !== (originalParserFormData?.formData?.name || "") ? ["Parser name"] : []),
            ...(parserFormData.description !== (originalParserFormData?.formData?.description || "") ? ["Description"] : []),
            ...(selectedParserType !== (originalParserFormData?.parserType || "") ? ["Parser type"] : []),
            ...(selectedConnectionProfile !== (originalParserFormData?.connectionProfile || null) ? ["Connection profile"] : []),
          ]}
          isSaving={isSaving}
          isUpdating={isEditing}
          isEditMode={isEditing}
        />
      </div>
    );
  }

  // Landing Page - Saved Parsers Grid with Action Buttons
  return (
    <div className="p-4 space-y-4">
      {/* DB Error Banner */}
      {capabilitiesError && (
        <DatabaseErrorBanner
          error={capabilitiesError}
          onRetry={refetchCapabilities}
        />
      )}

      {activeTab === "manage" && !isCreating && (
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
            <p className="text-sm text-muted-foreground">
              Manage your parser profile configurations
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <Button onClick={handleNewParser} className="px-6">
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
            {/* Main Content: Grid + Side Panel Layout */}
            <div
              id="resizable-container-parsers"
              className="relative"
              style={{
                display: "grid",
                gridTemplateColumns: isCreating ? "1fr" : "1fr",
                gap: "1rem",
              }}
            >
              {/* Saved Parsers Grid */}
              {!isCreating && (
                <Card>
                  <CardContent className="p-6 overflow-y-auto h-full">
                    {isLoading ? (
                      <div className="text-center py-12">
                        <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
                        <p className="text-muted-foreground">
                          Loading parser profiles...
                        </p>
                      </div>
                    ) : error ? (
                      <div className="text-center py-12">
                        <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                          <X className="w-6 h-6 text-red-600" />
                        </div>
                        <p className="text-lg font-medium text-red-600 mb-2">
                          No Parser Configured
                        </p>
                        <p className="text-sm text-muted-foreground mb-6">
                          Unable to connect to parser service. Please check if
                          the parser service is running at {API_CONFIG.BASE_URL}
                          .
                        </p>
                        <Button
                          onClick={() => window.location.reload()}
                          variant="outline"
                        >
                          <ArrowLeft className="w-4 h-4 mr-2" />
                          Retry
                        </Button>
                      </div>
                    ) : !hasParsers ? (
                      <div className="text-center py-12">
                        <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                        <p className="text-lg font-medium text-muted-foreground mb-2">
                          No Parser Configured
                        </p>
                        <p className="text-sm text-muted-foreground mb-6">
                          Configure your first parser profile to enable document
                          processing and OCR analysis
                        </p>
                        <Button onClick={handleNewParser}>
                          <Plus className="w-4 h-4 mr-2" />
                          Create First Parser
                        </Button>
                      </div>
                    ) : viewMode === "cards" ? (
                      <>
                      <DataTableToolbar
                        state={parserDt.state}
                        columns={PARSER_COLUMNS}
                        onGlobalSearchChange={parserDt.setGlobalSearch}
                        onGlobalConditionChange={parserDt.setGlobalCondition}
                        onColumnFilterChange={parserDt.setColumnFilter}
                        onColumnFilterRemove={parserDt.removeColumnFilter}
                        onClearAll={parserDt.clearAllFilters}
                        getUniqueValues={getParserUniqueValues}
                        totalFiltered={filteredParsers.length}
                        totalAll={sortedParsers.length}
                        searchPlaceholder="Search profiles..."
                      />
                      {filteredParsers.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                          <Search className="w-12 h-12 mb-4 opacity-50" />
                          <p className="text-lg font-medium mb-2">
                            No profiles match your filters.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 pt-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                          {filteredParsers.map((parser) => (
                            <Card
                              key={parser.id}
                              className="transition-all hover:shadow-md cursor-pointer" onClick={() => handleOpenParser(parser)}
                            >
                            <CardHeader className="pb-3">
                              <div className="flex items-center space-x-3">
                                <div className="p-2 bg-muted rounded-lg">
                                  {[
                                    "azure-document-ai",
                                    "google-document-ai",
                                  ].includes(parser.type) ? (
                                    <Cloud className="w-5 h-5 text-muted-foreground" />
                                  ) : (
                                    <Cpu className="w-5 h-5 text-muted-foreground" />
                                  )}
                                </div>
                                <div className="flex-1">
                                  <CardTitle className="text-base">
                                    {parser.name}
                                    
                                  </CardTitle>
                                  <CardDescription className="capitalize">
                                    {parser.type.replace("-", " ")}
                                  </CardDescription>
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent className="pt-0">
                              <div className="flex items-center justify-between mb-4">
                                  <Badge variant="secondary">
                                    {parser.status || "Active"}
                                  </Badge>
                                  <span className="text-xs text-muted-foreground">
                                    {new Date(
                                        parser.createdAt,
                                      ).toLocaleDateString()}
                                  </span>
                                </div>
                              <div>
                                <p className="text-sm text-muted-foreground break-words mb-2">
                                  {parser.description || "No description"}
                                </p>
                              </div>
                              

                              {/* Action Buttons */}
                              <div className="flex space-x-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="flex-1"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenParser(parser);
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
                                    handleEvaluateProfile(parser);
                                  }}
                                >
                                  <Play className="w-4 h-4 mr-1" />
                                  Evaluate
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={(e) =>
                                    handleDeleteClick(parser.id, e)
                                  }
                                  disabled={isDeleting === parser.id}
                                >
                                  {isDeleting === parser.id ? (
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
                      )}
                      </>
                    ) : (
                      <div className="flex flex-col gap-2">
                      <DataTableToolbar
                        state={parserDt.state}
                        columns={PARSER_COLUMNS}
                        onGlobalSearchChange={parserDt.setGlobalSearch}
                        onGlobalConditionChange={parserDt.setGlobalCondition}
                        onColumnFilterChange={parserDt.setColumnFilter}
                        onColumnFilterRemove={parserDt.removeColumnFilter}
                        onClearAll={parserDt.clearAllFilters}
                        getUniqueValues={getParserUniqueValues}
                        totalFiltered={filteredParsers.length}
                        totalAll={sortedParsers.length}
                        searchPlaceholder="Search profiles..."
                      />
                      <div className="w-full min-w-0 overflow-hidden">
                      <Table className="w-full table-fixed" containerClassName="overflow-hidden">
                        <TableHeader>
                          <TableRow>
                            {!parserDt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize("name", w)} minWidth={65} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={parserDt.state} columns={PARSER_COLUMNS} onSort={handleColumnSort} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} getUniqueValues={getParserUniqueValues} />}><ParserSortHeader label="Name" field="name" sortField={parserSortField} sortDir={parserSortDir} onSort={handleParserSort} /></ResizableTableHead>}
                            {!parserDt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.description} onResize={(w) => handleColumnResize("description", w)} minWidth={70} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={parserDt.state} columns={PARSER_COLUMNS} onSort={handleColumnSort} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} getUniqueValues={getParserUniqueValues} />}><ParserSortHeader label="Description" field="description" sortField={parserSortField} sortDir={parserSortDir} onSort={handleParserSort} /></ResizableTableHead>}
                            {!parserDt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize("type", w)} minWidth={55} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={parserDt.state} columns={PARSER_COLUMNS} onSort={handleColumnSort} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} getUniqueValues={getParserUniqueValues} />}><ParserSortHeader label="Type" field="type" sortField={parserSortField} sortDir={parserSortDir} onSort={handleParserSort} /></ResizableTableHead>}
                            {!parserDt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize("created", w)} minWidth={60} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={parserDt.state} columns={PARSER_COLUMNS} onSort={handleColumnSort} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} filterable={false} />}><ParserSortHeader label="Creation Date" field="created" sortField={parserSortField} sortDir={parserSortDir} onSort={handleParserSort} /></ResizableTableHead>}
                            <ActorAttributionHeader column="created_by_name" initialWidth={60} minWidth={50} controls={{ state: parserDt.state, columns: PARSER_COLUMNS, onSort: handleColumnSort, onFilterChange: parserDt.setColumnFilter, onFilterRemove: parserDt.removeColumnFilter, onToggleHidden: parserDt.toggleHiddenColumn, onShowAll: parserDt.showAllColumns, getUniqueValues: getParserUniqueValues }} />
                            {!parserDt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(w) => handleColumnResize("updated", w)} minWidth={60} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={parserDt.state} columns={PARSER_COLUMNS} onSort={handleColumnSort} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} filterable={false} />}><ParserSortHeader label="Modified date" field="updated" sortField={parserSortField} sortDir={parserSortDir} onSort={handleParserSort} /></ResizableTableHead>}
                            <ActorAttributionHeader column="updated_by_name" initialWidth={60} minWidth={50} controls={{ state: parserDt.state, columns: PARSER_COLUMNS, onSort: handleColumnSort, onFilterChange: parserDt.setColumnFilter, onFilterRemove: parserDt.removeColumnFilter, onToggleHidden: parserDt.toggleHiddenColumn, onShowAll: parserDt.showAllColumns, getUniqueValues: getParserUniqueValues }} />
                            <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize("action", w)} minWidth={100} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={parserDt.state} columns={PARSER_COLUMNS} onFilterChange={parserDt.setColumnFilter} onFilterRemove={parserDt.removeColumnFilter} onToggleHidden={parserDt.toggleHiddenColumn} onShowAll={parserDt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedParsers.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                                <div className="flex flex-col items-center justify-center gap-2">
                                  <Search className="w-8 h-8 mx-auto opacity-50" />
                                  <p className="text-sm font-medium">No Profiles match your filters.</p>
                                  
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : pagedParsers.map((parser) => (
                            <TableRow key={parser.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenParser(parser)}>
                              {!parserDt.state.hiddenColumns.includes('name') && <TableCell><div className="flex min-w-0 items-center space-x-2"><div className="shrink-0 rounded bg-muted p-1.5">{["azure-document-ai","google-document-ai"].includes(parser.type) ? <Cloud className="h-4 w-4 text-muted-foreground" /> : <Cpu className="h-4 w-4 text-muted-foreground" />}</div><p className="min-w-0 truncate font-medium" title={parser.name}>{parser.name}</p></div></TableCell>}
                              {!parserDt.state.hiddenColumns.includes('description') && <TableCell><p className="truncate text-sm text-muted-foreground" title={parser.description || "-"}>{parser.description || "-"}</p></TableCell>}
                              {!parserDt.state.hiddenColumns.includes('type') && <TableCell><p className="truncate text-sm" title={parser.type || "-"}>{parser.type || "-"}</p></TableCell>}
                              {!parserDt.state.hiddenColumns.includes('created') && <TableCell><span className="whitespace-nowrap text-xs text-muted-foreground">{new Date(parser.createdAt).toLocaleDateString()}</span></TableCell>}
                              <ActorAttributionCell column="created_by_name" actorId={parser.created_by} actorName={parser.created_by_name} hiddenColumns={parserDt.state.hiddenColumns} />
                              {!parserDt.state.hiddenColumns.includes('updated') && <TableCell><span className="whitespace-nowrap text-xs text-muted-foreground">{new Date(parser.updatedAt).toLocaleDateString()}</span></TableCell>}
                              <ActorAttributionCell column="updated_by_name" actorId={parser.updated_by} actorName={parser.updated_by_name} hiddenColumns={parserDt.state.hiddenColumns} />
                              <TableCell>
                                <div className="flex items-center space-x-2">
                                  <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleOpenParser(parser); }}><FolderOpen className="w-4 h-4 mr-1" />Open</Button>
                                  <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleEvaluateProfile(parser); }}><Play className="w-4 h-4 mr-1" />Evaluate</Button>
                                  <Button variant="destructive" size="sm" onClick={(e) => handleDeleteClick(parser.id, e)} disabled={isDeleting === parser.id}>
                                    {isDeleting === parser.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      </div>
                      <DataTablePagination
                        page={parserDt.state.page}
                        pageSize={parserDt.state.pageSize}
                        total={filteredParsers.length}
                        onPageChange={parserDt.setPage}
                        onPageSizeChange={parserDt.setPageSize}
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
                            setIsCreating(false);
                            setIsEditing(false);
                            setSelectedParserType("");
                            setSelectedConnectionProfile(null);
                          }}
                        >
                          <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
                          Back
                        </Button>
                        <div>
                          <h2 className={`text-lg font-semibold ${isEditing ? "text-orange-800" : "text-foreground"}`}>
                            {isEditing ? "Edit Parser Profile" : "Configure Parser Profile"}
                          </h2>
                          <p className="text-sm text-muted-foreground mt-1">
                            Select a parser type and configure the required settings for document processing
                          </p>
                        </div>
                      </div>
                    </div>

                  {/* Side-by-side layout: Form left, Parser Details right */}
                  <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-6 items-start">
                    {/* Left Column - Form & Actions */}
                    <div className="space-y-4">
                    {/* Profile Configuration */}
                    <Card>
                      <CardContent className="p-5 space-y-5">
                        {/* Profile Name */}
                        <div className="space-y-3">
                          <div className="flex items-center gap-1">
                            <Label htmlFor="parser-name" className="text-sm font-semibold">
                              Profile Name *
                            </Label>
                            <ProfileNameHelpTooltip />
                          </div>
                          <FieldErrorPopover error={nameError}>
                            <Input
                              id="parser-name"
                              value={parserFormData.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setParserFormData({
                                  ...parserFormData,
                                  name: val,
                                });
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

                        {/* Description */}
                        <div className="space-y-3">
                          <Label htmlFor="parser-description" className="text-sm font-semibold">
                            Description
                          </Label>
                          <Textarea
                            id="parser-description"
                            value={parserFormData.description ?? ""}
                            onChange={(e) =>
                              setParserFormData({
                                ...parserFormData,
                                description: e.target.value,
                              })
                            }
                            placeholder="Enter parser description"
                            rows={3}
                          />
                        </div>

                        <hr className="border-border" />

                        {/* Parser Type Selection - Rich Dropdown (from create-options API) */}
                        <div className="space-y-3">
                          <Label className="text-sm font-semibold">Parser Type *</Label>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild disabled={isEditing}>
                              <Button
                                variant="outline"
                                className="w-full justify-between h-auto py-3"
                                 disabled={isEditing}
                              >
                                {enrichedSelectedOption ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-lg">{enrichedSelectedOption.icon}</span>
                                    <span className="font-medium">{enrichedSelectedOption.label}</span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground">
                                    {isLoadingCreateOptions ? "Loading parsers..." : "Select a parser type"}
                                  </span>
                                )}
                                <ChevronDown className="w-4 h-4 ml-2 opacity-50" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              className="w-[460px] max-h-[400px] overflow-y-auto"
                              align="start"
                            >
                              <DropdownMenuLabel className="flex items-center gap-2">
                                <FileText className="w-4 h-4" />
                                Select Parser Type
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {isLoadingCreateOptions ? (
                                <div className="flex items-center justify-center py-6">
                                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                                  <span className="ml-2 text-sm text-muted-foreground">Loading parsers...</span>
                                </div>
                              ) : parserCreateOptions.length === 0 ? (
                                <div className="text-center py-6 text-sm text-muted-foreground">
                                  No parser types available
                                </div>
                              ) : (
                                parserCreateOptions.map((option) => {
                                  const enriched = getEnrichedOption(option);
                                  return (
                                    <DropdownMenuItem
                                      key={option.value}
                                      className={`flex flex-col items-start p-3 cursor-pointer border-l-4 ${
                                        selectedParserType === option.value
                                          ? "bg-blue-50 border-l-blue-500"
                                          : "border-l-transparent"
                                      }`}
                                      onClick={() => setSelectedParserType(option.value)}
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
                                                  Paid Service
                                                </span>
                                              ) : (
                                                <span className="inline-flex items-center gap-1 text-xs text-green-600">
                                                  <CheckCircle className="w-3 h-3" />
                                                  Open Source
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{enriched.purpose}</p>
                                            <div className="flex items-center gap-3 mt-1">
                                              <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded ${
                                                enriched.speed === "Very Fast" ? "text-green-600 bg-green-50" :
                                                enriched.speed === "Fast" ? "text-blue-600 bg-blue-50" :
                                                "text-yellow-600 bg-yellow-50"
                                              }`}>
                                                {enriched.speed}
                                              </span>
                                              {enriched.accuracy && (
                                                <span className="text-xs font-bold text-muted-foreground">{enriched.accuracy}</span>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                        {option.is_default && (
                                          <Badge variant="secondary" className="text-xs flex-shrink-0">Default</Badge>
                                        )}
                                      </div>
                                    </DropdownMenuItem>
                                  );
                                })
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>


                        </div>

                        {/* Connection Profile Section - Only for Licensed parsers */}
                        {((selectedCreateOption && selectedCreateOption.licensing === "Licensed") ||
                          (isEditing && (parserFormData.config as any)?.SelectedParserDetails?.licensing === "Licensed")) && (
                          <>
                            <hr className="border-border" />
                            <div className="space-y-3">
                              <Label className="text-sm font-semibold">Connection Profile *</Label>
                              <Select
                                value={selectedConnectionProfile || ""}
                                onValueChange={(value) => setSelectedConnectionProfile(value || null)}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder={isLoadingConnectionProfiles ? "Loading profiles..." : "Select a connection profile"} />
                                </SelectTrigger>
                                <SelectContent>
                                  {isLoadingConnectionProfiles ? (
                                    <SelectItem value="loading" disabled>
                                      <span className="text-muted-foreground">Loading profiles...</span>
                                    </SelectItem>
                                  ) : connectionProfiles.length === 0 ? (
                                    <SelectItem value="none" disabled>
                                      <span className="text-muted-foreground">No connection profiles available</span>
                                    </SelectItem>
                                  ) : (
                                    connectionProfiles.map((profile) => (
                                      <SelectItem key={profile.connection_id} value={profile.connection_id}>
                                        <div className="flex items-center gap-2">
                                          <span className="font-medium">{profile.name}</span>
                                          {profile.type && <span className="text-xs text-muted-foreground">({profile.type})</span>}
                                        </div>
                                      </SelectItem>
                                    ))
                                  )}
                                </SelectContent>
                              </Select>
                            </div>
                          </>
                        )}

                        {/* Parser-specific configuration, driven by the selected
                            parser's backend capability schema. This is what makes
                            selecting Docling reveal its 15 real fields. */}
                        {selectedParserType && (
                          <div className="pt-4 mt-4 border-t">
                            {renderParserConfigFields()}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Action Buttons */}
                    <div className="flex justify-end gap-3 pt-4 border-t">
                      <Button
                        type="button"
                        onClick={() => {
                          const hasChanges = originalParserFormData && (
                            JSON.stringify(parserFormData) !== JSON.stringify(originalParserFormData.formData) ||
                            selectedParserType !== originalParserFormData.parserType ||
                            selectedConnectionProfile !== originalParserFormData.connectionProfile
                          );
                          if (hasChanges) {
                            setShowUnsavedDialog(true);
                          } else {
                            setCurrentView("landing");
                            setIsCreating(false);
                            setIsEditing(false);
                            setEditingParserId(null);
                            setOriginalParserName(null);
                            setOriginalParserFormData(null);
                          }
                        }}
                        variant="outline"
                        className="px-6"
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={handleSaveParser}
                        disabled={
                          !parserFormData.name ||
                          !selectedParserType ||
                          isSaving ||
                          // Require connection profile when parser is Licensed
                          (
                            (selectedCreateOption?.licensing === "Licensed" ||
                              (isEditing && (parserFormData.config as any)?.SelectedParserDetails?.licensing === "Licensed"))
                            && !selectedConnectionProfile
                          )
                        }
                        className="px-6"
                      >
                        {isSaving ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <Save className="w-4 h-4 mr-2" />
                            {isEditing ? "Update Profile" : "Save Parser Profile"}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Right Column - Parser Details Panel */}
                  <div className="min-w-0 lg:sticky lg:top-4">
                    {(() => {
                      // Use enrichedSelectedOption from create-options, or fall back to saved SelectedParserDetails from config
                      const detailsSource = enrichedSelectedOption
                        || (isEditing && (parserFormData.config as any)?.SelectedParserDetails
                          ? (parserFormData.config as any).SelectedParserDetails
                          : null);

                      if (!detailsSource) {
                        return (
                          <Card className="h-full flex items-center justify-center bg-muted/20 border-dashed">
                            <CardContent className="text-center py-10">
                              <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                              <p className="text-sm text-muted-foreground">
                                Select a parser type to view details
                              </p>
                            </CardContent>
                          </Card>
                        );
                      }

                      return (
                        <Card>
                          <CardHeader className="py-3 px-4 border-b">
                            <CardTitle className="text-sm font-semibold text-foreground">
                              Parser Details
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="p-0">
                            <Table className="w-full">
                              <TableBody>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground w-[40%]">Parser Name</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">
                                    <div className="flex items-center gap-2">
                                      {detailsSource.icon && <span>{detailsSource.icon}</span>}
                                      <span className="font-medium">{detailsSource.label || "—"}</span>
                                    </div>
                                  </TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Model / Licensing</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">
                                    {detailsSource.model || "—"} / {detailsSource.licensing || "—"}
                                  </TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Speed</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">{detailsSource.speed || "—"}</TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Accuracy</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm font-medium">{detailsSource.accuracy || "—"}</TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Purpose</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">{detailsSource.purpose || "—"}</TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Best For</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">{detailsSource.bestFor || "—"}</TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground">Examples</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">{detailsSource.examples || "—"}</TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell className="py-2.5 px-4 text-sm text-muted-foreground align-top">How It Works</TableCell>
                                  <TableCell className="py-2.5 px-4 text-sm">{detailsSource.howItWorks || "—"}</TableCell>
                                </TableRow>
                              </TableBody>
                            </Table>
                          </CardContent>
                        </Card>
                      );
                    })()}
                  </div>
                  </div>
                </div>
              )}
            </div>

            {/* Delete Confirmation Dialog */}
            <DeleteConfirmationDialog
              open={deleteConfirmOpen}
              onOpenChange={setDeleteConfirmOpen}
              onConfirm={handleDeleteParser}
              title="Delete Parser Profile"
              description="Are you sure you want to delete this parser profile? This action cannot be undone."
              itemName={parserToDelete?.name}
              itemLabel="Profile to be deleted:"
              buttonLabel="Delete Profile"
              isDeleting={isDeleting !== null}
            />

            {/* Unsaved Changes Dialog */}
            <UnsavedChangesDialog
              open={showUnsavedDialog}
              onOpenChange={setShowUnsavedDialog}
              onDiscard={() => {
                setShowUnsavedDialog(false);
                setCurrentView("landing");
                setIsCreating(false);
                setIsEditing(false);
                setEditingParserId(null);
                setOriginalParserName(null);
                setOriginalParserFormData(null);
              }}
              onSave={
                parserFormData.name?.trim() && selectedParserType
                  ? async () => {
                      setShowUnsavedDialog(false);
                      await handleSaveParser();
                    }
                  : undefined
              }
              changes={[
                ...(parserFormData.name !== (originalParserFormData?.formData?.name || "") ? ["Parser name"] : []),
                ...(parserFormData.description !== (originalParserFormData?.formData?.description || "") ? ["Description"] : []),
                ...(selectedParserType !== (originalParserFormData?.parserType || "") ? ["Parser type"] : []),
                ...(selectedConnectionProfile !== (originalParserFormData?.connectionProfile || null) ? ["Connection profile"] : []),
              ]}
              isSaving={isSaving}
              isUpdating={isEditing}
              isEditMode={isEditing}
            />
          </div>
      )}

      {/* Test Parser Tab */}
      {false && (
          <div className="h-[calc(100vh-220px)] pt-4">
            <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_340px] gap-3 h-full">
              {/* Left Sidebar: Profile Selection Dropdowns */}
              <Collapsible
                open={!isDatasetSectionCollapsed}
                onOpenChange={(open) => setIsDatasetSectionCollapsed(!open)}
                className="flex flex-col gap-2 p-4 bg-card border border-border rounded-lg lg:rounded-l-lg lg:rounded-r-none overflow-y-auto shadow-sm"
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
                      onValueChange={setSelectedDataset}
                      disabled={
                        isLoadingDatasets ||
                        datasets.length === 0
                      }
                    >
                      <SelectTrigger className="w-full h-9">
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
                      <SelectContent>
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

                  {/* Select Parser */}

                  <div className="space-y-1.5 bg-white rounded border border-gray-200/40 p-2.5 flex-shrink-0">
                    <Label
                      htmlFor="parser-selection"
                      className="text-xs font-medium text-gray-700"
                    >
                      Select Parser Profile
                    </Label>
                    <Select
                      value={selectedParserForAnalysis}
                      onValueChange={(value) => {
                        setSelectedParserForAnalysis(value);

                        // Reset document preview/result analysis state while leaving dataset choice as-is
                        setSelectedPreloadedFile(null);
                        setSelectedPreloadedFileSource(null);
                        setUploadedFile(null);
                        setFilePreview(null);
                        setTestDocument("");
                        setTestResults("");
                        setTaskId(null);
                        setTaskStatus(null);
                        setTaskMessage(null);
                        setIsUploadedFileResult(false);
                        setIsAnalyzing(false);
                        setIsManuallyCleared(false);
                      }}
                      disabled={!selectedDataset}
                    >
                      <SelectTrigger className="w-full h-9">
                        <SelectValue
                          placeholder={
                            (Array.isArray(savedParsers) ? savedParsers : [])
                              .length === 0
                              ? "No parsers available"
                              : "Select a parser"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(Array.isArray(savedParsers) ? savedParsers : [])
                          .length === 0 ? (
                          <SelectItem value="none" disabled>
                            <div className="flex items-center space-x-2 text-muted-foreground">
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span>No Parser Available</span>
                            </div>
                          </SelectItem>
                        ) : (
                          (Array.isArray(savedParsers) ? savedParsers : []).map(
                            (parser: ParserProfile) => (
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
                                  <span className="truncate">
                                    {parser.name}
                                  </span>
                                </div>
                              </SelectItem>
                            ),
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>

            

                  {selectedParserForAnalysis &&
                    selectedDataset &&
                    datasetFiles.length > 0 && (
                      <Collapsible
                        open={!isFilesSectionCollapsed}
                        onOpenChange={(open) =>
                          setIsFilesSectionCollapsed(!open)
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
                              Test Files ({datasetFiles.length})
                            </span>
                            {isFilesSectionCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="p-2 space-y-2">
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
                                    selectedPreloadedFile?.file_id ===
                                    file.file_id
                                      ? "ring-2 ring-blue-500/40 border-blue-300 bg-blue-50/30"
                                      : "border-gray-200 hover:shadow-sm"
                                  }`}
                                  onClick={() =>
                                    handlePreloadedDocumentClick(file)
                                  }
                                  title={file.file_name}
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
                                      className="w-full h-full object-cover transition-transform duration-200"
                                      onError={(e) => {
                                        // If image fails to load, show file icon instead
                                        e.currentTarget.style.display = "none";
                                        e.currentTarget.nextElementSibling?.classList.remove(
                                          "hidden",
                                        );
                                      }}
                                    />
                                  ) : null}
                                  <div
                                    className={`w-full h-full flex items-center justify-center bg-gray-100 ${file.thumbnail ? "hidden" : ""}`}
                                  >
                                    <FileText className="w-8 h-8 text-gray-400" />
                                  </div>
                                  {isLoadingSampleFile &&
                                    selectedPreloadedFile?.file_id ===
                                      file.file_id && (
                                      <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center">
                                        <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                      </div>
                                    )}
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

                  {selectedParserForAnalysis &&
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
                        <CollapsibleContent className="p-2 space-y-2">
                          {isLoadingParsedFiles ? (
                            <div className="flex items-center justify-center py-4">
                              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              {parsedFiles.map((file) => (
                                <button
                                  key={file.file_id || file.file_name}
                                  className={`relative group aspect-square rounded border overflow-hidden hover:border-primary transition-all ${
                                    selectedPreloadedFile?.file_id ===
                                    file.file_id
                                      ? "ring-2 ring-blue-500/40 border-blue-300 bg-blue-50/30"
                                      : "border-gray-200 hover:shadow-sm"
                                  }`}
                                  onClick={() => handleParsedFileClick(file)}
                                  title={file.file_name}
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
                                      className="w-full h-full object-cover transition-transform duration-200"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                        e.currentTarget.nextElementSibling?.classList.remove(
                                          "hidden",
                                        );
                                      }}
                                    />
                                  ) : null}
                                  <div
                                    className={`w-full h-full flex items-center justify-center bg-gray-100 ${file.thumbnail ? "hidden" : ""}`}
                                  >
                                    <FileText className="w-8 h-8 text-gray-400" />
                                  </div>
                                  {isLoadingSampleFile &&
                                    selectedPreloadedFile?.file_id ===
                                      file.file_id && (
                                      <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center">
                                        <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                      </div>
                                    )}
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
                </CollapsibleContent>
              </Collapsible>

              {/* Center: Document Preview */}
              <Card className="flex flex-col lg:h-full overflow-hidden">
                <CardHeader className="flex-shrink-0 pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">
                      Document Preview
                    </CardTitle>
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
                    {selectedPreloadedFile && (
                      <div className="text-xs text-blue-700 px-2 py-1 bg-blue-50 rounded border border-blue-200">
                        <span className="font-medium">File:</span>{" "}
                        <span className="font-mono truncate max-w-[200px]">
                          {selectedPreloadedFileName}
                        </span>
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="flex-1 min-h-0 p-0">
                  <DocumentViewer
                    file={null}
                    filePreview={filePreview}
                    preloadedFileName={selectedPreloadedFileName}
                  />
                </CardContent>
              </Card>

              {/* Right Panel: Result Analysis */}
              <Card className="flex flex-col lg:h-full overflow-hidden">
                <CardHeader className="flex-shrink-0 pb-3">
                  <CardTitle className="flex items-center text-base">
                    <Play className="w-4 h-4 mr-2 text-primary" />
                    Result Analysis
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Execute parser and view results
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 flex-1 overflow-y-auto overflow-x-hidden">
                  {/* Action Buttons */}
                  <div className="flex-shrink-0 space-y-2">
                    {(() => {
                      // Check if we have processed output
                      let hasProcessedOutput = false;
                      let hasUnprocessedFile = !!(
                        selectedPreloadedFile || filePreview
                      );
                      const isTestFileRuntimeMode =
                        selectedPreloadedFileSource === "test";
                      const isParsedFileMode =
                        selectedPreloadedFileSource === "parsed";

                      try {
                        if (testResults && testResults.trim()) {
                          const parsed = JSON.parse(testResults);
                          // Check for various indicators of processed output
                          if (isTestFileRuntimeMode) {
                            hasProcessedOutput = !!(
                              parsed.outputJson ||
                              parsed.output ||
                              parsed.fullApiResponse?.output ||
                              (Array.isArray(parsed.parser_output)
                                ? parsed.parser_output.length > 0
                                : !!parsed.parser_output)
                            );
                          } else {
                            hasProcessedOutput = !!(
                              parsed.outputJson ||
                              parsed.output ||
                              parsed.fullApiResponse?.output ||
                              (Array.isArray(parsed.parser_output) &&
                                parsed.parser_output.length > 0 &&
                                (parsed.status === "success" ||
                                  parsed.status === "completed")) ||
                              (parsed.file_content &&
                                parsed.status === "success") ||
                              (parsed.fullApiResponse &&
                                parsed.fullApiResponse.file_content) ||
                              (parsed.status === "success" &&
                                (parsed.file_id || parsed.file_name))
                            );
                          }
                        }
                      } catch {
                        hasProcessedOutput = false;
                      }

                      if (isParsedFileMode) {
                        return (
                          <Button
                            onClick={() => setResultModalOpen(true)}
                            disabled={!testResults || isLoadingSampleFile}
                            className="w-full"
                            size="default"
                          >
                            <FileText className="w-4 h-4 mr-2" />
                            View Results
                          </Button>
                        );
                      }

                      if (hasProcessedOutput && !isAnalyzing) {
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
                              onClick={() => {
                                (async () => {
                                  try {
                                    if (
                                      selectedPreloadedFileSource === "test"
                                    ) {
                                      await saveTestFileOutputToApi();
                                      toast({
                                        title: "Results Saved",
                                        description:
                                          "Results saved successfully.",
                                        variant: "success",
                                        duration: 3000,
                                      });
                                    } else {
                                      downloadResultsJson();
                                    }
                                  } catch (err) {
                                    toast({
                                      title: "Save failed",
                                      description:
                                        err instanceof Error
                                          ? err.message
                                          : "Could not save results.",
                                      variant: "destructive",
                                      duration: 3000,
                                    });
                                  }
                                })();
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
                      } else if (hasUnprocessedFile && !hasProcessedOutput) {
                        // File needs processing
                        if (isTestFileRuntimeMode) {
                          if (taskId) {
                            return (
                              <div className="space-y-2">
                                <Button
                                  onClick={runDocumentAnalysis}
                                  disabled={
                                    !taskId ||
                                    !selectedParserForAnalysis ||
                                    isAnalyzing
                                  }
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

                          return (
                            <Button
                              onClick={createTaskFromPreloadedFile}
                              disabled={
                                (!selectedPreloadedFile && !filePreview) ||
                                !selectedParserForAnalysis ||
                                isUploadingFile ||
                                isAnalyzing ||
                                isLoadingSampleFile ||
                                !loadedFileContent
                              }
                              className="w-full"
                              size="default"
                            >
                              {isUploadingFile ? (
                                <>
                                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  Creating Task...
                                </>
                              ) : (
                                <>
                                  <Cpu className="w-4 h-4 mr-2" />
                                  Process File
                                </>
                              )}
                            </Button>
                          );
                        }

                        return (
                          <Button
                            onClick={runDocumentAnalysis}
                            disabled={
                              (!selectedPreloadedFile && !filePreview) ||
                              !selectedParserForAnalysis ||
                              isAnalyzing ||
                              isLoadingSampleFile
                            }
                            className="w-full"
                            size="default"
                          >
                            {isLoadingSampleFile ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Loading...
                              </>
                            ) : isAnalyzing ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Processing...
                              </>
                            ) : (
                              <>
                                <Cpu className="w-4 h-4 mr-2" />
                                Process File
                              </>
                            )}
                          </Button>
                        );
                      } else {
                        // No file selected
                        return (
                          <Button
                            disabled={true}
                            className="w-full"
                            size="default"
                            variant="outline"
                          >
                            <Upload className="w-4 h-4 mr-2" />
                            Select File to Process
                          </Button>
                        );
                      }
                    })()}
                  </div>

                  {!selectedPreloadedFile && !filePreview && (
                    <p className="text-xs text-muted-foreground text-center">
                      Select a document to enable analysis
                    </p>
                  )}

                  {/* Results Preview */}
                  {testResults && (
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">
                        Results Preview
                      </Label>
                      <div
                        className="bg-gray-50 p-3 rounded-lg border max-h-96 overflow-y-auto cursor-pointer hover:bg-gray-100 transition-colors"
                        onClick={() => {
                          setResultModalOpen(true);
                        }}
                        title="Click to view in popup"
                      >
                        <pre className="text-xs whitespace-pre-wrap font-mono">
                          {getOutputPreview(testResults) || '[]'}
                        </pre>
                      </div>
                      <p className="text-xs text-muted-foreground text-center">
                        Click to open detailed results modal with table view and
                        download options
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
      )}

      {/* Results Modal - Modernized and Responsive */}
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
                    Parser Analysis Results
                  </DialogTitle>
                </div>
                <Badge
                  variant="secondary"
                  className="text-xs shrink-0 hidden sm:inline-flex"
                >
                  {selectedPreloadedFile
                    ? `File: ${selectedPreloadedFile.file_name}`
                    : "Analysis Output"}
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
            {/* Mobile Badge */}
            <Badge variant="secondary" className="text-xs sm:hidden self-start">
              {selectedPreloadedFile
                ? `File: ${selectedPreloadedFile.file_name}`
                : "Analysis Output"}
            </Badge>
          </DialogHeader>

          <div className="flex-1 overflow-hidden bg-gray-50">
            <div className="h-[calc(90vh-140px)] overflow-auto p-6">
              {resultView === "table" ? (
                (() => {
                  try {
                    const parsed = JSON.parse(testResults || "{}");
                    if (!parsed || typeof parsed !== "object") {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse">
                              <thead>
                                <tr className="bg-gray-50">
                                  <th className="border border-gray-300 px-4 py-2 text-left font-semibold text-blue-700">
                                    Key
                                  </th>
                                  <th className="border border-gray-300 px-4 py-2 text-left font-semibold text-blue-700">
                                    Value
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600">
                                    Raw Value
                                  </td>
                                  <td className="border border-gray-300 px-4 py-2 text-gray-900 break-words">
                                    {renderResultValue(parsed)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    }

                    if (Object.keys(parsed).length === 0) {
                      return (
                        <div className="bg-white rounded-lg shadow-sm border p-6">
                          <div className="text-sm text-gray-500 italic">
                            Empty
                          </div>
                        </div>
                      );
                    }

                    // Create table rows focusing on basic details and output key-values
                    const renderTableRows = (data: any) => {
                      const rows: JSX.Element[] = [];

                      // Helper function to add a simple row
                      const addSimpleRow = (
                        key: string,
                        value: any,
                        isBasic = false,
                      ) => {
                        const rowKey = `${key}-${rows.length}`;
                        rows.push(
                          <tr key={rowKey} className="hover:bg-gray-50">
                            <td
                              className={`border border-gray-300 px-4 py-2 font-medium text-gray-600 ${isBasic ? "bg-blue-50" : "bg-gray-50"}`}
                            >
                              {key}
                            </td>
                            <td className="border border-gray-300 px-4 py-2 text-gray-900 break-words">
                              {renderResultValue(value)}
                            </td>
                          </tr>,
                        );
                      };

                      // Helper function to add output rows with clean display
                      const addOutputRows = (outputData: any) => {
                        let v: any = outputData;

                        if (typeof v === "string") {
                          try {
                            v = JSON.parse(v);
                          } catch {
                            addSimpleRow("output", v);
                            return;
                          }
                        }

                        const findItemsContainer = (
                          obj: any,
                          depth = 0,
                        ): any => {
                          if (depth > 5 || obj === null || obj === undefined)
                            return null;

                          if (typeof obj === "string") {
                            try {
                              const parsedObj = JSON.parse(obj);
                              return findItemsContainer(parsedObj, depth + 1);
                            } catch {
                              return null;
                            }
                          }

                          if (Array.isArray(obj)) {
                            // Treat the array itself as items
                            return { items: obj };
                          }

                          if (typeof obj !== "object") return null;

                          if (Array.isArray((obj as any).items)) return obj;

                          // Common wrappers
                          const wrapperKeys = [
                            "output",
                            "parsed_results",
                            "parsedResults",
                            "parser_output",
                            "output_json",
                            "outputJson",
                            "Output",
                          ];

                          for (const k of wrapperKeys) {
                            if ((obj as any)[k] !== undefined) {
                              const res = findItemsContainer(
                                (obj as any)[k],
                                depth + 1,
                              );
                              if (res) return res;
                            }
                          }

                          // Generic scan (skip huge / irrelevant keys and file metadata)
                          const skipKeys = [
                            "file_content",
                            "thumbnail",
                            "file_id",
                            "file_name",
                            "mime_type",
                            "content_base64",
                            "file_stream",
                            "file_stream_base64",
                          ];
                          for (const [k, val] of Object.entries(obj)) {
                            if (skipKeys.includes(k)) continue;
                            if (val && typeof val === "object") {
                              const res = findItemsContainer(val, depth + 1);
                              if (res) return res;
                            }
                          }

                          return null;
                        };

                        const container = findItemsContainer(v);

                        if (
                          container &&
                          Array.isArray((container as any).items)
                        ) {
                          const items = (container as any).items as any[];

                          if (items.length === 0) {
                            addSimpleRow("items", "No items found");
                            return;
                          }

                          items.forEach((item: any, index: number) => {
                            if (items.length > 1) {
                              rows.push(
                                <tr
                                  key={`output-item-${index}-separator`}
                                  className="bg-gray-100"
                                >
                                  <td
                                    className="border border-gray-300 px-4 py-2 font-semibold text-gray-700 bg-gray-200"
                                    colSpan={2}
                                  >
                                    📝 Parsed Item {index + 1}
                                  </td>
                                </tr>,
                              );
                            }

                            if (
                              item &&
                              typeof item === "object" &&
                              !Array.isArray(item)
                            ) {
                              const skipKeys = [
                                "file_content",
                                "thumbnail",
                                "file_id",
                                "file_name",
                                "mime_type",
                                "content_base64",
                                "file_stream",
                                "file_stream_base64",
                              ];
                              Object.entries(item).forEach(([k, val]) => {
                                if (skipKeys.includes(k)) return;
                                addSimpleRow(k, val);
                              });
                            } else {
                              addSimpleRow("value", item);
                            }
                          });

                          return;
                        }

                        // Unwrap common wrappers so we don't render a row like `output: [object Object]`
                        if (v && typeof v === "object" && !Array.isArray(v)) {
                          if (
                            (v as any).parsed_results &&
                            typeof (v as any).parsed_results === "object"
                          ) {
                            v = (v as any).parsed_results;
                          }
                          if (
                            (v as any).output &&
                            typeof (v as any).output === "object" &&
                            !(v as any).items
                          ) {
                            v = (v as any).output;
                          }
                        }

                        // If this is an output container with items, render item fields as rows
                        if (
                          v &&
                          typeof v === "object" &&
                          !Array.isArray(v) &&
                          Array.isArray((v as any).items)
                        ) {
                          const { items, ...rest } = v as any;

                          // Render non-items fields first
                          Object.entries(rest).forEach(([k, val]) => {
                            addSimpleRow(k, val);
                          });

                          items.forEach((item: any, index: number) => {
                            if (items.length > 1) {
                              rows.push(
                                <tr
                                  key={`output-item-${index}-separator`}
                                  className="bg-gray-100"
                                >
                                  <td
                                    className="border border-gray-300 px-4 py-2 font-semibold text-gray-700 bg-gray-200"
                                    colSpan={2}
                                  >
                                    📝 Parsed Item {index + 1}
                                  </td>
                                </tr>,
                              );
                            }

                            if (
                              item &&
                              typeof item === "object" &&
                              !Array.isArray(item)
                            ) {
                              const skipKeys = [
                                "file_content",
                                "thumbnail",
                                "file_id",
                                "file_name",
                                "mime_type",
                                "content_base64",
                                "file_stream",
                                "file_stream_base64",
                              ];
                              Object.entries(item).forEach(([k, val]) => {
                                if (skipKeys.includes(k)) return;
                                addSimpleRow(k, val);
                              });
                            } else {
                              addSimpleRow("value", item);
                            }
                          });
                          return;
                        }

                        // If we got an array directly, treat it like items
                        if (Array.isArray(v)) {
                          v.forEach((item, index) => {
                            if (v.length > 1) {
                              rows.push(
                                <tr
                                  key={`output-array-${index}-separator`}
                                  className="bg-gray-100"
                                >
                                  <td
                                    className="border border-gray-300 px-4 py-2 font-semibold text-gray-700 bg-gray-200"
                                    colSpan={2}
                                  >
                                    📝 Parsed Item {index + 1}
                                  </td>
                                </tr>,
                              );
                            }
                            if (
                              item &&
                              typeof item === "object" &&
                              !Array.isArray(item)
                            ) {
                              const skipKeys = [
                                "file_content",
                                "thumbnail",
                                "file_id",
                                "file_name",
                                "mime_type",
                                "content_base64",
                                "file_stream",
                                "file_stream_base64",
                              ];
                              Object.entries(item).forEach(([k, val]) => {
                                if (skipKeys.includes(k)) return;
                                addSimpleRow(k, val);
                              });
                            } else {
                              addSimpleRow("value", item);
                            }
                          });
                          return;
                        }

                        // Fallback: render object fields or primitive (skip file metadata)
                        if (v && typeof v === "object") {
                          const skipKeys = [
                            "file_content",
                            "thumbnail",
                            "file_id",
                            "file_name",
                            "mime_type",
                            "content_base64",
                            "file_stream",
                            "file_stream_base64",
                          ];
                          Object.entries(v).forEach(([k, val]) => {
                            if (skipKeys.includes(k)) return;
                            addSimpleRow(k, val);
                          });
                          return;
                        }

                        addSimpleRow("output", v);
                      };

                      // Add basic details (keep minimal, and allow nested locations)
                      const parsedResults =
                        data?.parsed_results &&
                        typeof data.parsed_results === "object"
                          ? data.parsed_results
                          : null;

                      const timestamp =
                        data?.timestamp ?? parsedResults?.timestamp;
                      // For parsed results, don't show file_id as test_file_id (it's file metadata)
                      // Only show test_file_id if it's explicitly in the output structure
                      const testFileId =
                        data?.test_file_id ??
                        parsedResults?.output?.test_file_id ??
                        data?.file_id;
                      const parserProfile =
                        data?.parser_profile ??
                        parsedResults?.output?.parser_profile ??
                        parsedResults?.parser_profile ??
                        data?.parser_profile_name ??
                        parsedResults?.parser_profile_name;

                      if (timestamp) addSimpleRow("timestamp", timestamp, true);
                      if (testFileId)
                        addSimpleRow("test_file_id", testFileId, true);
                      if (parserProfile)
                        addSimpleRow("parser_profile", parserProfile, true);

                      // Add output details
                      // For parsed files: show parsed_results.output (contains test_file_id, parser_profile, output)
                      // For test results: show parser_output directly
                      const outputSource =
                        data?.parser_output ??
                        data?.output?.parser_output ??
                        data?.output ??
                        parsedResults?.output ??
                        null;

                      // Check if outputSource has actual content (not empty array)
                      const hasActualOutput = outputSource && 
                        !(Array.isArray(outputSource) && outputSource.length === 0);

                      if (hasActualOutput) {
                        // Add separator row for output section
                        rows.push(
                          <tr key="output-separator" className="bg-green-100">
                            <td
                              className="border border-gray-300 px-4 py-2 font-bold text-green-800 bg-green-200"
                              colSpan={2}
                            >
                              📄 Output Details
                            </td>
                          </tr>,
                        );
                        addOutputRows(outputSource);
                      } else if (!timestamp && !testFileId && !parserProfile) {
                        // No basic details and no output - show all key-value pairs directly (like Text Processing)
                        Object.entries(data).forEach(([k, val]) => {
                          addSimpleRow(k, val);
                        });
                      } else {
                        rows.push(
                          <tr key="no-output" className="hover:bg-gray-50">
                            <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600 bg-gray-50">
                              output
                            </td>
                            <td className="border border-gray-300 px-4 py-2 text-gray-500 italic">
                              No output data available
                            </td>
                          </tr>,
                        );
                      }

                      return rows;
                    };

                    return (
                      <div className="bg-white rounded-lg shadow-sm border p-6">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="bg-gradient-to-r from-blue-50 to-indigo-50">
                                <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700 w-1/3">
                                  Key
                                </th>
                                <th className="border border-gray-300 px-4 py-3 text-left font-semibold text-blue-700">
                                  Value
                                </th>
                              </tr>
                            </thead>
                            <tbody>{renderTableRows(parsed)}</tbody>
                          </table>
                        </div>
                      </div>
                    );
                  } catch {
                    return (
                      <div className="bg-white rounded-lg shadow-sm border p-6">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="bg-gray-50">
                                <th className="border border-gray-300 px-4 py-2 text-left font-semibold text-blue-700">
                                  Key
                                </th>
                                <th className="border border-gray-300 px-4 py-2 text-left font-semibold text-blue-700">
                                  Value
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td className="border border-gray-300 px-4 py-2 font-medium text-gray-600 bg-red-50">
                                  Raw Content
                                </td>
                                <td className="border border-gray-300 px-4 py-2 text-red-800 break-words font-mono text-sm">
                                  {testResults}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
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
                    await navigator.clipboard.writeText(testResults || "");
                    toast({
                      title: "Copied",
                      description: "Results copied to clipboard.",
                      variant: "success",
                      duration: 3000,
                    });
                  } catch (err) {
                    toast({
                      title: "Copy failed",
                      description: "Could not copy to clipboard.",
                      variant: "destructive",
                      duration: 3000,
                    });
                  }
                }}
                className="flex items-center gap-2 justify-center sm:w-auto"
              >
                <Copy className="w-4 h-4" />
                Copy Raw JSON
              </Button>
              <Button
                type="button"
                variant="default"
                onClick={() => {
                  try {
                    const timestamp = new Date()
                      .toISOString()
                      .replace(/[:.]/g, "-");
                    const filename = selectedPreloadedFile
                      ? `parser-results-${selectedPreloadedFile.file_name}-${timestamp}.json`
                      : `parser-results-${timestamp}.json`;

                    // Extract only parser_output from the results
                    let outputToSave = testResults || "";
                    try {
                      const parsed = JSON.parse(testResults || "{}");
                      const parserOutput =
                        parsed.parser_output ||
                        parsed.result?.parser_output ||
                        parsed;
                      outputToSave = JSON.stringify(parserOutput, null, 2);
                    } catch {
                      // If parsing fails, use original testResults
                    }

                    const blob = new Blob([outputToSave], {
                      type: "application/json",
                    });
                    const url = URL.createObjectURL(blob);

                    const a = document.createElement("a");
                    a.href = url;
                    a.download = filename;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);

                    toast({
                      title: "Downloaded",
                      description: `Results saved as ${filename}`,
                      variant: "success",
                      duration: 3000,
                    });
                  } catch (err) {
                    toast({
                      title: "Download failed",
                      description: "Could not download results.",
                      variant: "destructive",
                      duration: 3000,
                    });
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
      </Dialog>
    </div>
  );
}
