import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { testFilesApi } from "@/services/testFilesApi";
import { DocumentViewer } from "@/components/DocumentViewer";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Loader2,
  FileText,
  Play,
  Cloud,
  Eye,
  Save,
  Circle,
  Copy,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  X,
  Bold,
  Folder,
} from "lucide-react";
import { IconReport, IconFolder, IconSettings, IconRefresh, IconChunk, IconProcess } from "@/lib/icons";

interface ChunkingProfile {
  id: string;
  name: string;
  type?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  created_at?: string;
  updated_at?: string;
}

interface ChunkedFileRecord {
  file_id: string;
  file_name: string;
  thumbnail?: string;
  textprocessing_profile?: string | null;
}

interface ChunkedFilesApiItem {
  file_id?: string;
  test_file_id?: string;
  file_name?: string;
  fileName?: string;
  name?: string;
  thumbnail?: string;
  thumbnail_base64?: string;
  thumbnailBase64?: string;
  textprocessing_profile?: string | null;
  text_processing_profile?: string | null;
  textProcessingProfile?: string | null;
  chunking_profile?: string;
  files?: ChunkedFilesApiItem[];
}

type RightPanelTabValue = "raw-document" | "parsed-text" | "enriched-text" | "chunks";

const normalizeChunkingKey = (value?: string | null): string =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const getPipelineFileKey = (file: any): string | null => {
  const fileId = String(file?.file_id ?? "").trim();
  if (fileId) return `id:${fileId}`;

  const fileName = String(file?.file_name ?? "").trim().toLowerCase();
  return fileName ? `name:${fileName}` : null;
};

const normalizePreviewUrl = (value?: string | null) => {
  if (!value) return null;
  if (value.startsWith("data:") || value.startsWith("http") || value.startsWith("blob:")) {
    return value;
  }
  return `data:image/png;base64,${value}`;
};

const inferMimeType = (name: string) => {
  const lowerName = name.toLowerCase();
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".gif")) return "image/gif";
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".bmp")) return "image/bmp";
  if (lowerName.endsWith(".txt")) return "text/plain";
  return null;
};

// const isLongOptionLabel = (value?: string | null, threshold = 35): boolean =>
//   typeof value === "string" && value.trim().length > threshold;

const isLongOptionLabel = (value: string | null): boolean => {
  if (!value) return false;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  // Use the same font as your SelectItem
  ctx.font = '500 14px "DM Sans"';

  // 350px dropdown - icon - padding - scrollbar
  const availableWidth = 350 - 32 - 8 - 16; // 294px

  return ctx.measureText(value.trim()).width > availableWidth;
};

const renderDropdownLabel = (label: string) => {
  const longLabel = isLongOptionLabel(label);
  return (
    <span className="select-dropdown-item-label" title={label}>
      {longLabel ? (
        <span className="select-dropdown-item-label-inner">{label}</span>
      ) : (
        label
      )}
    </span>
  );
};




const contentTypeFromDataUrl = (value?: string | null) => {
  if (!value || !value.startsWith("data:")) return null;
  const match = value.match(/^data:([^;]+);/i);
  return match?.[1] ?? null;
};

const decodeBase64ToBytes = (base64: string): Uint8Array => {
  const normalized = base64.includes(",") ? base64.split(",").pop() || "" : base64;
  const binaryString = atob(normalized);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

const createBlobFromContentString = (content: string, fallbackMimeType: string): Blob | null => {
  if (!content) return null;

  if (content.startsWith("data:")) {
    const commaIndex = content.indexOf(",");
    if (commaIndex < 0) return null;
    const metadata = content.slice(5, commaIndex);
    const payload = content.slice(commaIndex + 1);
    const isBase64 = metadata.toLowerCase().endsWith(";base64");
    try {
      const mimeType = metadata.split(";")[0] || fallbackMimeType;
      const bytes = isBase64 ? decodeBase64ToBytes(payload) : new TextEncoder().encode(decodeURIComponent(payload));
      const normalizedBytes = new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength);
      return new Blob([normalizedBytes], { type: mimeType || fallbackMimeType });
    } catch {
      return null;
    }
  }

  try {
    const bytes = decodeBase64ToBytes(content);
    const normalizedBytes = new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength);
    return new Blob([normalizedBytes], { type: fallbackMimeType });
  } catch {
    return new Blob([new TextEncoder().encode(content)], { type: fallbackMimeType });
  }
};

const createFileFromContentString = (content: string, fileName: string, mimeType: string): File | null => {
  const blob = createBlobFromContentString(content, mimeType);
  if (!blob) return null;
  return new File([blob], fileName, { type: mimeType });
};

const buildPreviewFromApiResult = (
  result: any,
  fileName: string,
  fallbackThumbnail?: string | null,
) => {
  const previewFromThumbnail = normalizePreviewUrl(result.thumbnail) || normalizePreviewUrl(fallbackThumbnail || null);
  const fileContentRaw =
    result.file_content ||
    result.fileContent ||
    result.content?.file_content ||
    result.content?.fileContent ||
    result.file?.content ||
    null;
  const fileContentString = typeof fileContentRaw === "string" ? fileContentRaw : null;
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

  let previewUrl: string | null = null;
  let previewFile: File | null = null;

  if (fileContentString) {
    const blob = createBlobFromContentString(fileContentString, resolvedContentType);
    if (blob) {
      previewUrl = URL.createObjectURL(blob);
      previewFile = createFileFromContentString(fileContentString, fileName, resolvedContentType);
    }
  }

  if (!previewUrl && previewFromThumbnail) {
    previewUrl = previewFromThumbnail;
  }

  if (!previewFile && previewFromThumbnail) {
    previewFile = new File([], fileName, { type: contentTypeFromDataUrl(previewFromThumbnail) || "image/png" });
  }

  return {
    previewUrl,
    previewFile,
    previewFromThumbnail,
    fileContentString,
    resolvedContentType,
  };
};

const stringifyJsonSafe = (value: any) => {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

const summarizeDebugValue = (value: unknown, maxLength = 1200): unknown => {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
  }
  if (value instanceof File) {
    return { name: value.name, size: value.size, type: value.type };
  }
  if (value instanceof FormData) {
    const formEntries: Record<string, unknown> = {};
    value.forEach((entry, key) => {
      if (entry instanceof File) {
        formEntries[key] = { name: entry.name, size: entry.size, type: entry.type };
      } else if (typeof entry === "string") {
        formEntries[key] = entry.length > maxLength ? `${entry.slice(0, maxLength)}...` : entry;
      } else {
        formEntries[key] = entry;
      }
    });
    return formEntries;
  }
  if (typeof value === "object") {
    try {
      const serialized = JSON.stringify(value, null, 2);
      return serialized.length > maxLength ? `${serialized.slice(0, maxLength)}...` : serialized;
    } catch {
      return Object.prototype.toString.call(value);
    }
  }
  return value;
};

const logDebugEvent = (label: string, details?: unknown) => {
  console.log(`[EvaluationSingleNew] ${label}`, summarizeDebugValue(details));
};

export default function EvaluationSingleNew() {
  const [selectedParserProfile, setSelectedParserProfile] = useState<string>("");
  const [selectedTextProcessingProfile, setSelectedTextProcessingProfile] = useState<string>("");
  const [selectedChunkingProfile, setSelectedChunkingProfile] = useState<string>("");
  const [selectedChunkSource, setSelectedChunkSource] = useState<"enriched text" | "parsed text">("enriched text");
  const [selectedProfileForAnalysis, setSelectedProfileForAnalysis] = useState<string>("");
  const [selectedDataset, setSelectedDataset] = useState<string>("");
  const [selectedDatasetFileId, setSelectedDatasetFileId] = useState<string>("");
  const [selectedDatasetFileName, setSelectedDatasetFileName] = useState<string>("");
  const [datasetTestFiles, setDatasetTestFiles] = useState<Array<{ file_id: string; file_name: string; thumbnail?: string }>>([]);
  const [selectedDatasetTestFile, setSelectedDatasetTestFile] = useState<string>("");
  const [isLoadingDatasetTestFiles, setIsLoadingDatasetTestFiles] = useState(false);
  const [parsedFiles, setParsedFiles] = useState<any[]>([]);
  const [textProcessedFiles, setTextProcessedFiles] = useState<any[]>([]);
  const [chunkedFiles, setChunkedFiles] = useState<any[]>([]);
  const [isLoadingParsedFiles, setIsLoadingParsedFiles] = useState(false);
  const [isLoadingTextProcessedFiles, setIsLoadingTextProcessedFiles] = useState(false);
  const [isLoadingChunkedFiles, setIsLoadingChunkedFiles] = useState(false);
  const [isLoadingPreloadedFile, setIsLoadingPreloadedFile] = useState(false);
  const [preloadedFile, setPreloadedFile] = useState<File | null>(null);
  const [preloadedFilePreview, setPreloadedFilePreview] = useState<string | null>(null);
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [chunkOutput, setChunkOutput] = useState("");
  const [textProcessingOutput, setTextProcessingOutput] = useState("");
  const [isParsedOutputExpanded, setIsParsedOutputExpanded] = useState(false);
  const [isProcessedOutputExpanded, setIsProcessedOutputExpanded] = useState(false);
  const [isChunkingOutputExpanded, setIsChunkingOutputExpanded] = useState(false);
  const [isFilesPanelCollapsed, setIsFilesPanelCollapsed] = useState(false);
  const [isConfigurationPanelCollapsed, setIsConfigurationPanelCollapsed] = useState(false);
  const [isParsedFileSelected, setIsParsedFileSelected] = useState(false);
  const [isTextProcessedFileSelected, setIsTextProcessedFileSelected] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);
  const [taskMessage, setTaskMessage] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<string>("");
  const [isParserOutputVisible, setIsParserOutputVisible] = useState(false);
  const [activeRightPanelTab, setActiveRightPanelTab] = useState<RightPanelTabValue>("raw-document");
  const [resultView, setResultView] = useState<"table" | "json">("table");
  const [isProcessingParse, setIsProcessingParse] = useState(false);
  const [parseProcessStatus, setParseProcessStatus] = useState<"idle" | "processing" | "processed" | "error">("idle");
  const [hasParserAttempted, setHasParserAttempted] = useState(false);
  const [processErrorMessage, setProcessErrorMessage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isCopyingRawJson, setIsCopyingRawJson] = useState(false);
  const [isSavingParserOutput, setIsSavingParserOutput] = useState(false);
  const [isParserOutputSaved, setIsParserOutputSaved] = useState(false);
  const [isProcessingText, setIsProcessingText] = useState(false);
  const [textProcessingProcessStatus, setTextProcessingProcessStatus] = useState<"idle" | "processing" | "submitted" | "success" | "error">("idle");
  const [textProcessingTaskId, setTextProcessingTaskId] = useState<string | null>(null);
  const [textProcessingTaskStatus, setTextProcessingTaskStatus] = useState<string | null>(null);
  const [textProcessingTaskMessage, setTextProcessingTaskMessage] = useState<string | null>(null);
  const [textProcessingErrorMessage, setTextProcessingErrorMessage] = useState<string | null>(null);
  const [chunkingTaskId, setChunkingTaskId] = useState<string | null>(null);
  const [chunkingTaskStatus, setChunkingTaskStatus] = useState<string | null>(null);
  const [chunkingTaskMessage, setChunkingTaskMessage] = useState<string | null>(null);
  const [isSavingTextProcessingOutput, setIsSavingTextProcessingOutput] = useState(false);
  const [isTextProcessingOutputSaved, setIsTextProcessingOutputSaved] = useState(false);
  const [isSavingChunkingOutput, setIsSavingChunkingOutput] = useState(false);
  const [isChunkingOutputSaved, setIsChunkingOutputSaved] = useState(false);
  const [hasChunkingRun, setHasChunkingRun] = useState(false);
  const [hasChunkingReprocessOutput, setHasChunkingReprocessOutput] = useState(false);
  const [hasFetchedTextProcessingOutput, setHasFetchedTextProcessingOutput] = useState(false);
  const parserStatusAbortControllerRef = useRef<AbortController | null>(null)
  const textProcessingAbortControllerRef = useRef<AbortController | null>(null);
  const chunkingAbortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(false);

  const abortParserPolling = () => {
    if (parserStatusAbortControllerRef.current) {
      console.log("[EvaluationSingleNew] abortParserPolling - aborting parser status poll");
      parserStatusAbortControllerRef.current.abort();
      parserStatusAbortControllerRef.current = null;
    } else {
      console.log("[EvaluationSingleNew] abortParserPolling - no parser abort controller available");
    }
  };

  const abortTextProcessingPolling = () => {
    if (textProcessingAbortControllerRef.current) {
      console.log("[EvaluationSingleNew] abortTextProcessingPolling - aborting text processing status poll");
      textProcessingAbortControllerRef.current.abort();
      textProcessingAbortControllerRef.current = null;
    } else {
      console.log("[EvaluationSingleNew] abortTextProcessingPolling - no text processing abort controller available");
    }
  };

  const abortChunkingPolling = () => {
    if (chunkingAbortControllerRef.current) {
      console.log("[EvaluationSingleNew] abortChunkingPolling - aborting chunking status poll");
      chunkingAbortControllerRef.current.abort();
      chunkingAbortControllerRef.current = null;
    } else {
      console.log("[EvaluationSingleNew] abortChunkingPolling - no chunking abort controller available");
    }
  };

  const cancelActiveChunkingTask = () => {
    console.log("[EvaluationSingleNew] cancelActiveChunkingTask - cancelling active chunking task", {
      isCreatingTask,
      isAnalyzing,
      chunkingTaskStatus,
      selectedDatasetFileId,
      selectedChunkingProfile,
      selectedChunkSource,
    });
    abortChunkingPolling();
    setIsAnalyzing(false);
    setIsCreatingTask(false);
    setChunkingTaskStatus(null);
    setChunkingTaskMessage(null);
    setChunkingTaskId(null);
    setChunkOutput("");
    setHasChunkingRun(false);
    setHasChunkingReprocessOutput(false);
    setIsChunkingOutputSaved(false);
  };

  const cancelActiveParserTask = () => {
    console.log("[EvaluationSingleNew] cancelActiveParserTask - cancelling active parser task", {
      isProcessingParse,
      parseProcessStatus,
      selectedDatasetFileId,
      selectedParserProfile,
    });
    abortParserPolling();
    if (isProcessingParse || parseProcessStatus === "processing") {
      setIsProcessingParse(false);
      setParseProcessStatus("idle");
      setProcessErrorMessage("Parser task cancelled due to file change.");
    }
  };

  const cancelActiveTextProcessingTask = () => {
    console.log("[EvaluationSingleNew] cancelActiveTextProcessingTask - cancelling active text processing task", {
      isProcessingText,
      textProcessingProcessStatus,
      selectedDatasetFileId,
      selectedTextProcessingProfile,
    });
    abortTextProcessingPolling();
    if (isProcessingText || textProcessingProcessStatus === "processing" || textProcessingProcessStatus === "submitted") {
      setIsProcessingText(false);
    }
  };

  const clearActiveTaskState = () => {
    cancelActiveParserTask();
    cancelActiveTextProcessingTask();
    cancelActiveChunkingTask();
    setTaskId(null);
    setTaskStatus(null);
    setTaskMessage(null);
    setChunkingTaskId(null);
    setChunkingTaskStatus(null);
    setChunkingTaskMessage(null);
    setTextProcessingTaskId(null);
    setTextProcessingTaskStatus(null);
    setTextProcessingTaskMessage(null);
    setTextProcessingProcessStatus("idle");
    setProcessingStatus("");
    setIsProcessingText(false);
    setIsProcessingParse(false);
    setIsCreatingTask(false);
    setIsAnalyzing(false);
    setChunkOutput("");
    setHasChunkingRun(false);
    setHasChunkingReprocessOutput(false);
    setIsChunkingOutputSaved(false);
  };

  const cancelActiveTabTask = clearActiveTaskState;

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      abortParserPolling();
      abortTextProcessingPolling();
      abortChunkingPolling();
    };
  }, []);

  const [savedTextProcessingFileIds, setSavedTextProcessingFileIds] = useState<string[]>([]);
  const [hasClickedTextProcessingReprocess, setHasClickedTextProcessingReprocess] = useState(false);

  const { toast } = useToast();

  // Helper to safely log response bodies (uses clone() to avoid consuming original stream)
  const logResponseBody = async (label: string, response: Response) => {
    try {
      const ct = response.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const json = await response.clone().json();
        console.log(label, { status: response.status, ok: response.ok, jsonSample: typeof json === 'object' ? JSON.stringify(json).slice(0, 1000) : String(json).slice(0, 1000) });
      } else {
        const text = await response.clone().text();
        console.log(label, { status: response.status, ok: response.ok, textSample: text?.slice?.(0, 1000) });
      }
    } catch (err) {
      console.log(label, "(unable to read response body)", err);
    }
  };

  const { data: parserProfiles = [] } = useQuery<any[]>({
    queryKey: ["parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=Parser`);
        console.log("[EvaluationSingleNew] fetch parser profiles", { url });
        const response = await fetch(url, { credentials: "include" });
        await logResponseBody("[EvaluationSingleNew] parser profiles response", response);
        if (!response.ok) throw new Error(`Failed to fetch parser profiles: ${response.status}`);
        const data = await response.json();
        return Array.isArray(data) ? data : [];
      } catch (error) {
        console.error("Error fetching parser profiles:", error);
        return [];
      }
    },
  });

  // The parser profiles page passes the profile being evaluated in the URL.
  // Wait until the profile list is available so the Select receives a valid value.
  const requestedParserProfileId = useMemo(
    () => new URLSearchParams(window.location.search).get("parserProfileId"),
    [],
  );

  useEffect(() => {
    if (!requestedParserProfileId || parserProfiles.length === 0) return;

    const requestedProfile = parserProfiles.find(
      (profile: any) => String(profile.id) === requestedParserProfileId,
    );

    if (requestedProfile) {
      setSelectedParserProfile(requestedProfile.id);
    }
  }, [parserProfiles, requestedParserProfileId]);

  const { data: textProcessingProfiles = [] } = useQuery<any[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`);
        console.log("[EvaluationSingleNew] fetch text processing profiles", { url });
        const response = await fetch(url, { credentials: "include" });
        await logResponseBody("[EvaluationSingleNew] textprocessing profiles response", response);
        if (!response.ok) throw new Error(`Failed to fetch text processing profiles: ${response.status}`);
        const data = await response.json();
        let profilesArray = data;
        if (data && typeof data === "object" && !Array.isArray(data) && data.profiles) {
          profilesArray = data.profiles;
        }
        return Array.isArray(profilesArray) ? profilesArray : [];
      } catch (error) {
        console.error("Error fetching text processing profiles:", error);
        return [];
      }
    },
  });

  // The text-processing profiles page passes the profile being evaluated in the URL.
  // Wait until the profile list is available so the Select receives a valid value.
  const requestedTextProcessingProfileId = useMemo(
    () => new URLSearchParams(window.location.search).get("textProcessingProfileId"),
    [],
  );

  useEffect(() => {
    if (!requestedTextProcessingProfileId || textProcessingProfiles.length === 0) return;

    const requestedProfile = textProcessingProfiles.find(
      (profile: any) => String(profile.id) === requestedTextProcessingProfileId || profile.name === requestedTextProcessingProfileId,
    );

    if (requestedProfile) {
      setSelectedTextProcessingProfile(requestedProfile.id ?? requestedProfile.name);
    }
  }, [textProcessingProfiles, requestedTextProcessingProfileId]);

  const { data: profiles = [], isLoading: isLoadingChunkingProfiles } = useQuery<ChunkingProfile[]>({
    queryKey: ["chunking-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST}?type=Chunking`);
      console.log("[EvaluationSingleNew] fetch chunking profiles", { url });
      const response = await fetch(url, { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include" });
      await logResponseBody("[EvaluationSingleNew] chunking profiles response", response);
      if (!response.ok) throw new Error(`Failed to fetch chunking profiles: ${response.status}`);
      const data = await response.json();
      let profilesList = data;
      if (data && data.profiles && Array.isArray(data.profiles)) {
        profilesList = data.profiles;
      }
      if (!Array.isArray(profilesList)) {
        return [];
      }
      const profilesWithConfig = await Promise.all(
        profilesList.map(async (profile: any) => {
          // A chunking profile's config lives on the CHUNKING endpoint. Asking the
          // parser endpoint for it returns 404 for every profile, and the fallback
          // below swallows that — so the config silently never arrives.
          const configUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profile.name)}&type=Chunking`);
          try {
              const configResponse = await fetch(configUrl, { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include" });
              await logResponseBody("[EvaluationSingleNew] chunking profile config response", configResponse);
              if (!configResponse.ok) return { ...profile };
              const configData = await configResponse.json();
            return { ...profile, ...configData };
          } catch {
            return { ...profile };
          }
        }),
      );
      return profilesWithConfig;
    },
    refetchInterval: 30000,
  });

  // The chunking profiles page passes the profile being evaluated in the URL.
  // Wait until the profile list is available so the Select receives a valid value.
  const requestedChunkingProfileId = useMemo(
    () => new URLSearchParams(window.location.search).get("chunkingProfileId"),
    [],
  );

  useEffect(() => {
    if (!requestedChunkingProfileId || profiles.length === 0) return;

    const requestedProfile = profiles.find(
      (profile) => String(profile.id) === requestedChunkingProfileId || profile.name === requestedChunkingProfileId,
    );

    if (requestedProfile) {
      setSelectedChunkingProfile(requestedProfile.id || requestedProfile.name);
      setSelectedProfileForAnalysis(requestedProfile.name);
    }
  }, [profiles, requestedChunkingProfileId]);
  const { data: datasets = [], isLoading: isLoadingDatasets } = useQuery<Array<{ id: string; name: string; description: string }>>({
    queryKey: ["test-datasets"],
    queryFn: async () => {
      try {
        console.log("[EvaluationSingleNew] fetch datasets");
        const response = await testFilesApi.listDatasets();
        if (Array.isArray(response)) {
          return response.map((item: any) => ({ id: item.id || item.name || "", name: item.name || "", description: item.description || "" }));
        } else if (response && response.datasets && Array.isArray(response.datasets)) {
          return response.datasets.map((item: any) => ({ id: item.id || item.name || "", name: item.name || "", description: item.description || "" }));
        }
        return [];
      } catch (error) {
        console.error("Error fetching datasets:", error);
        return [];
      }
    },
    refetchInterval: false,
  });

  const loadDatasetTestFiles = async () => {
    if (!selectedDataset) {
      setDatasetTestFiles([]);
      setSelectedDatasetTestFile("");
      return;
    }

    setIsLoadingDatasetTestFiles(true);
    try {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILES_LIST}?step=${encodeURIComponent("parser")}&dataset_name=${encodeURIComponent(selectedDataset)}`,
      );
      logDebugEvent("loadDatasetTestFiles request", { url, selectedDataset });
      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "include",
      });

      await logResponseBody("[EvaluationSingleNew] dataset test files response", response);

      if (!response.ok) {
        throw new Error(`Failed to fetch files: ${response.status}`);
      }

      const data = await response.json();
      const responseAny = data as any;
      const filesArray =
        (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
        (Array.isArray(responseAny?.parsed_files) && responseAny.parsed_files) ||
        (Array.isArray(responseAny?.files) && responseAny.files) ||
        (Array.isArray(response) && response) ||
        [];

      const mappedFiles = filesArray.map((item: any) => ({
        file_id: item.file_id || item.test_file_id || item.testFileId || item.fileId || item.fileID || item.id || item.uuid || item.file_uuid || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || item.thumb || "",
      }));

      logDebugEvent("loadDatasetTestFiles response", {
        selectedDataset,
        fileCount: mappedFiles.length,
        files: mappedFiles.slice(0, 8),
      });
      setDatasetTestFiles(mappedFiles);
      setSelectedDatasetTestFile((currentValue) => (currentValue && mappedFiles.some((file: { file_id: string; file_name: string; thumbnail?: string }) => file.file_id === currentValue) ? currentValue : ""));
    } catch (error) {
      console.error("Error loading dataset files:", error);
      setDatasetTestFiles([]);
      setSelectedDatasetTestFile("");
    } finally {
      setIsLoadingDatasetTestFiles(false);
    }
  };

  useEffect(() => {
    if (!selectedDataset) {
      setDatasetTestFiles([]);
      setSelectedDatasetTestFile("");
      return;
    }

    loadDatasetTestFiles();
  }, [selectedDataset]);

  const chunkedFileKeys = useMemo(
    () =>
      new Set(
        chunkedFiles
          .map(getPipelineFileKey)
          .filter((key): key is string => key !== null),
      ),
    [chunkedFiles],
  );

  const displayedTextProcessedFiles = useMemo(
    () =>
      textProcessedFiles.filter((file) => {
        const key = getPipelineFileKey(file);
        return !key || !chunkedFileKeys.has(key);
      }),
    [textProcessedFiles, chunkedFileKeys],
  );

  const displayedParsedFiles = useMemo(() => {
    const completedFileKeys = new Set(chunkedFileKeys);
    displayedTextProcessedFiles.forEach((file) => {
      const key = getPipelineFileKey(file);
      if (key) completedFileKeys.add(key);
    });
    return parsedFiles.filter((file) => {
      const key = getPipelineFileKey(file);
      return !key || !completedFileKeys.has(key);
    });
  }, [parsedFiles, displayedTextProcessedFiles, chunkedFileKeys]);

  const parsedFileIds = useMemo(
    () => new Set(parsedFiles.map((file) => String(file.file_id))),
    [parsedFiles],
  );

  const textProcessedFileIds = useMemo(
    () => new Set(textProcessedFiles.map((file) => String(file.file_id))),
    [textProcessedFiles],
  );

  const chunkedFileIds = useMemo(
    () => new Set(chunkedFiles.map((file) => String(file.file_id))),
    [chunkedFiles],
  );

  const selectedFileIsParsed = useMemo(
    () => !!selectedDatasetFileId && parsedFileIds.has(String(selectedDatasetFileId)),
    [parsedFileIds, selectedDatasetFileId],
  );

  const selectedFileIsTextProcessed = useMemo(
    () =>
      !!selectedDatasetFileId &&
      !!selectedTextProcessingProfile &&
      (textProcessedFileIds.has(String(selectedDatasetFileId)) || savedTextProcessingFileIds.includes(String(selectedDatasetFileId))),
    [savedTextProcessingFileIds, selectedDatasetFileId, selectedTextProcessingProfile, textProcessedFileIds],
  );

  const selectedFileIsChunked = useMemo(
    () => !!selectedDatasetFileId && chunkedFileIds.has(String(selectedDatasetFileId)),
    [chunkedFileIds, selectedDatasetFileId],
  );

  const isParserSavePending = useMemo(() => {
    const hasParsedOutput = !!(testResults?.trim() || testDocument?.trim() || parseProcessStatus === "processed");
    const buttonLabel = selectedFileIsParsed || hasParsedOutput ? "Reprocess" : "Process";
    const shouldShowParserSave = hasParserAttempted && buttonLabel === "Reprocess";
    return shouldShowParserSave && !isParserOutputSaved;
  }, [hasParserAttempted, isParserOutputSaved, selectedFileIsParsed, testDocument, testResults, parseProcessStatus]);

  const isTextProcessingSavePending = useMemo(() => {
    const hasTextOutput = !!textProcessingOutput?.trim() || textProcessingProcessStatus === "success";
    const disableSaveBecauseAlreadyProcessed = selectedFileIsTextProcessed && !hasClickedTextProcessingReprocess;
    const showSaveButton = hasTextOutput && !disableSaveBecauseAlreadyProcessed;
    const isSavedForCurrentFile = isTextProcessingOutputSaved && hasTextOutput && textProcessingProcessStatus === "success";
    const shouldShowTextProcessingSave = showSaveButton && !isSavedForCurrentFile && (!isProcessingText || textProcessingProcessStatus === "success");
    return shouldShowTextProcessingSave;
  }, [hasClickedTextProcessingReprocess, isProcessingText, isTextProcessingOutputSaved, selectedFileIsTextProcessed, textProcessingOutput, textProcessingProcessStatus]);

  const hasAvailableParserOutput = !!(testResults?.trim() || testDocument?.trim());
  const hasAvailableTextProcessingOutput = !!textProcessingOutput?.trim() || textProcessingProcessStatus === "success";
  const isChunkSaveDisabledBecauseParserNotSaved = selectedChunkSource === "parsed text" && !selectedFileIsParsed && !isParserOutputSaved;
  const isChunkSaveDisabledBecauseTextProcessingNotSaved = selectedChunkSource === "enriched text" && !selectedFileIsTextProcessed && !isTextProcessingOutputSaved;

  const isChunkingInProgress = useMemo(
    () => isCreatingTask || isAnalyzing || chunkingTaskStatus === "submitted" || chunkingTaskStatus === "processing",
    [isCreatingTask, isAnalyzing, chunkingTaskStatus],
  );

  const availableRightPanelTabs = useMemo<RightPanelTabValue[]>(() => {
    const tabs: RightPanelTabValue[] = ["raw-document"];

    if (selectedParserProfile) {
      tabs.push("parsed-text");
    }
    if (selectedTextProcessingProfile) {
      tabs.push("enriched-text");
    }
    if (selectedChunkingProfile) {
      tabs.push("chunks");
    }

    return tabs;
  }, [selectedChunkingProfile, selectedParserProfile, selectedTextProcessingProfile]);

  const loadParsedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    setTextProcessingOutput("");
    setTaskId(null);
    setTaskStatus(null);
    setTaskMessage(null);

    console.log("=".repeat(80));
    console.log("📂 LOAD PARSED FILE - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("  selectedParserProfile:", selectedParserProfile);
    console.log("  selectedDataset:", selectedDataset);
    console.log("=".repeat(80));

    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const encodedFileId = encodeURIComponent(fileId);
      const encodedProfileName = selectedParser ? encodeURIComponent(selectedParser.name) : "";
      const encodedDatasetName = encodeURIComponent(selectedDataset || "");
      const url = selectedParser
        ? buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=parser&profile_name=${encodedProfileName}&parser_profile=${encodedProfileName}&dataset_name=${encodedDatasetName}&include_output=true`)
        : buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${fileId}`);

      console.log("[EvaluationSingleNew] fetch parsed file preview", { url, fileId, fileName, selectedParserProfile, selectedDataset });
      const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      await logResponseBody("[EvaluationSingleNew] ensureParserOutput response", response);
      await logResponseBody("[EvaluationSingleNew] parsed file preview response", response);
      if (!response.ok) throw new Error(`Failed to load file: ${response.status}`);
      const result = await response.json();

      const previewInfo = buildPreviewFromApiResult(result, fileName, fileThumbnail);
      setPreloadedFilePreview(previewInfo.previewUrl);
      setPreloadedFile(previewInfo.previewFile);

      let parserOutputArray: any[] | null = null;
      const outputJsonParsed = typeof result.output_json === "string" ? (() => {
        try {
          return JSON.parse(result.output_json);
        } catch {
          return null;
        }
      })() : result.output_json;

      if (!parserOutputArray && result.output?.parser_output) parserOutputArray = result.output.parser_output;
      if (!parserOutputArray && result.output?.output?.parser_output) parserOutputArray = result.output.output.parser_output;
      if (!parserOutputArray && outputJsonParsed?.parser_output) parserOutputArray = outputJsonParsed.parser_output;
      if (!parserOutputArray && outputJsonParsed?.output?.parser_output) parserOutputArray = outputJsonParsed.output.parser_output;
      if (!parserOutputArray && outputJsonParsed?.output?.output?.parser_output) parserOutputArray = outputJsonParsed.output.output.parser_output;
      if (!parserOutputArray && result.parser_output) parserOutputArray = result.parser_output;
      if (!parserOutputArray && Array.isArray(result.output)) parserOutputArray = result.output;
      if (!parserOutputArray && Array.isArray(outputJsonParsed)) parserOutputArray = outputJsonParsed;

      if (parserOutputArray) {
        if (!Array.isArray(parserOutputArray)) parserOutputArray = [parserOutputArray];
        const formattedOutput = stringifyJsonSafe({ parser_output: parserOutputArray });
        setTestDocument(formattedOutput);
        setTestResults(formattedOutput);
      } else {
        setTestDocument("");
        setTestResults("");
      }
    } catch (error) {
      console.error("Error loading parsed file preview:", error);
      setPreloadedFile(null);
      setPreloadedFilePreview(null);
      setTestDocument("");
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  const fetchDatasetFileAsFile = async (
    fileId: string,
    fileName: string,
  ): Promise<File | null> => {
    console.log("=".repeat(80));
    console.log("📂 FETCH DATASET FILE AS File - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("=".repeat(80));

    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EVALUATION.READ_FILE}/${encodeURIComponent(fileId)}`);
      console.log("[EvaluationSingleNew] fetch dataset file as File", { url, fileId, fileName });
      const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      await logResponseBody("[EvaluationSingleNew] fetch dataset file as File response", response);
      if (!response.ok) {
        throw new Error(`Failed to load file for processing: ${response.status}`);
      }
      const result = await response.json();
      const fileContentRaw =
        result.file_content ||
        result.fileContent ||
        result.content?.file_content ||
        result.content?.fileContent ||
        result.file?.content ||
        null;
      const fileContentString = typeof fileContentRaw === "string" ? fileContentRaw : null;
      if (!fileContentString) return null;

      const contentType =
        contentTypeFromDataUrl(fileContentString) || inferMimeType(fileName) || "application/octet-stream";
      return createFileFromContentString(fileContentString, fileName || "file", contentType);
    } catch (error) {
      console.error("Error fetching dataset file as File:", error);
      return null;
    }
  };

  const processSelectedFile = async () => {
    console.log("=".repeat(80));
    console.log("▶️ processSelectedFile - Starting");
    console.log({ selectedDatasetFileId, selectedParserProfile, selectedDatasetFileName });
    console.log("=".repeat(80));

    if (!selectedDatasetFileId || !selectedParserProfile) {
      console.log("[EvaluationSingleNew] processSelectedFile aborted: missing file or parser selection");
      return;
    }
    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    if (!selectedParser) return;

    setTextProcessingOutput("");
    setTextProcessingTaskId(null);
    setTextProcessingTaskStatus(null);
    setTextProcessingTaskMessage(null);
    setTextProcessingProcessStatus("idle");
    setTextProcessingErrorMessage(null);
    setIsTextProcessingOutputSaved(false);
    setHasFetchedTextProcessingOutput(false);

    const hasParsedOutput = !!(testResults?.trim() || testDocument?.trim() || parseProcessStatus === "processed");
    const isReprocessAction = activeRightPanelTab === "parsed-text" && (selectedFileIsParsed || hasParsedOutput);

    setIsProcessingParse(true);
    setParseProcessStatus("processing");
    // Mark parser as attempted for both process and reprocess actions so save is available
    // after active parsing completes and output is displayed.
    setHasParserAttempted(true);
    setProcessErrorMessage(null);
    setIsParserOutputSaved(false);

    if (selectedChunkSource === "parsed text" && !selectedFileIsParsed) {
      cancelActiveChunkingTask();
      setChunkOutput("");
      setHasChunkingRun(false);
      setHasChunkingReprocessOutput(false);
      setIsChunkingOutputSaved(false);
      setTestResults("");
      setTestDocument("");
    }

    try {
      let fileToSend = preloadedFile;
      if (!fileToSend) {
        fileToSend = await fetchDatasetFileAsFile(selectedDatasetFileId, selectedDatasetFileName || "file");
      }
      if (!fileToSend) {
        throw new Error("Unable to load file for processing.");
      }

      const formData = new FormData();
      formData.append("file", fileToSend);
      formData.append("parser_profile", selectedParser.name);

      // Log FormData payload summary (do not attempt to stringify File binary)
      try {
        const fdSummary: any = {};
        formData.forEach((value, key) => {
          if (value instanceof File) {
            fdSummary[key] = { fileName: value.name, size: value.size, type: value.type };
          } else if (typeof value === "string") {
            fdSummary[key] = value.length > 200 ? `${value.slice(0, 200)}... (len=${value.length})` : value;
          } else {
            fdSummary[key] = String(value);
          }
        });
        console.log("[EvaluationSingleNew] Parser request payload summary", fdSummary);
      } catch (e) {
        console.log("[EvaluationSingleNew] Failed to summarize parser FormData payload", e);
      }

      const parseUrl = buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE);
      logDebugEvent("processSelectedFile parser request", { url: parseUrl, parserProfile: selectedParser.name, fileName: fileToSend.name, payloadSummary: formData });
      const response = await fetch(parseUrl, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const result = await response.json();
      await logResponseBody("[EvaluationSingleNew] Parser runtime parse response body", response);
      logDebugEvent("processSelectedFile parser response", { status: response.status, ok: response.ok, result });
      console.log("[EvaluationSingleNew] Parser runtime parse state", {
        parseProcessStatus,
        isProcessingParse,
        selectedDatasetFileId,
        selectedParserProfile,
      });

      const status = typeof result.status === "string" ? result.status.toLowerCase() : undefined;
      const errorMessage = result.error || result.message || null;

      if (!response.ok || status === "error") {
        setParseProcessStatus("error");
        setProcessErrorMessage(errorMessage || `Parser runtime returned ${response.status}`);
        // show destructive toast
        toast({ title: "Parser Error", description: String(errorMessage || `Parser runtime returned ${response.status}`), variant: "destructive" });
        return;
      }

      if (status === "submitted" || status === "processed") {
        // mark as processing and keep task info
        setParseProcessStatus("processing");
        if (result.task_id) setTaskId(result.task_id);
        if (result.status) setTaskStatus(result.status);
        setTaskMessage(result.message || null);

        // show success toast for submitted
        if (status === "submitted") {
          const idText = result.task_id ? String(result.task_id) : "unknown";
          toast({ title: `Task ${idText} submitted`, description: "Parser task submitted successfully.", variant: "success" });
        }

        // immediately poll runtime status and update UI
        if (result.task_id && isMountedRef.current) {
          abortParserPolling();
          const controller = new AbortController();
          parserStatusAbortControllerRef.current = controller;
          const signal = controller.signal;

          void (async function pollParserStatus(taskIdToPoll: string) {
            try {
              // poll until success or error
              for (;;) {
                if (signal.aborted) {
                  console.log("[EvaluationSingleNew] Parser status polling aborted before request");
                  break;
                }

                // call status endpoint
                const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.PARSER.RUNTIME_STATUS}/${encodeURIComponent(taskIdToPoll)}`);
                console.log("[EvaluationSingleNew] Polling parser status", { taskId: taskIdToPoll, statusUrl });
                const statusResp = await fetch(statusUrl, { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include", signal });
                await logResponseBody("[EvaluationSingleNew] parser status poll response", statusResp);
                let statusJson: any = null;
                try {
                  statusJson = statusResp.ok ? await statusResp.json() : null;
                } catch (e: any) {
                  if (e.name === "AbortError") {
                    console.log("[EvaluationSingleNew] Parser status polling aborted during fetch");
                    break;
                  }
                  console.log("[EvaluationSingleNew] Failed to parse parser status JSON", e);
                  statusJson = null;
                }
                console.log("[EvaluationSingleNew] Parser status response", { status: statusResp.status, ok: statusResp.ok, statusJson });

                const normalizedStatus = (statusJson && (statusJson.status || statusJson.task_status || statusJson.state)) || (statusResp && statusResp.statusText) || null;
                const normalizedStatusLower = typeof normalizedStatus === "string" ? String(normalizedStatus).toLowerCase() : null;
                setTaskStatus(normalizedStatusLower || null);
                setTaskMessage(statusJson?.message ?? null);

                // if failed
                if (normalizedStatusLower && ["error", "failed", "cancelled"].includes(normalizedStatusLower)) {
                  setParseProcessStatus("error");
                  setProcessErrorMessage(statusJson?.message || "Parser runtime reported an error.");
                  toast({ title: "Parser Error", description: String(statusJson?.message || "Parser runtime reported an error."), variant: "destructive" });
                  break;
                }

                // if success/completed
                if (normalizedStatusLower && ["success", "completed", "processed", "succeeded"].includes(normalizedStatusLower)) {
                  try {
                    const r = statusJson || {};
                    const parserOutput =
                      r.parser_output ||
                      r.output?.parser_output ||
                      r.result?.parser_output ||
                      r.output?.output?.parser_output ||
                      r.result?.output?.parser_output ||
                      r.output?.result?.parser_output ||
                      r.result?.output?.output?.parser_output ||
                      null;

                    if (parserOutput !== null && parserOutput !== undefined) {
                      const parserArray = Array.isArray(parserOutput) ? parserOutput : [parserOutput];
                      const formatted = JSON.stringify({ parser_output: parserArray }, null, 2);
                      setTestResults(formatted);
                      setTestDocument(formatted);
                    }
                  } catch {
                    // intentionally silent; do not display raw metadata in UI
                  }

                  setParseProcessStatus("processed");
                  try { await loadParsedFiles(); } catch {}
                  toast({ title: "Parser Completed", description: "Parser finished successfully.", variant: "success" });
                  break;
                }

                await new Promise((res) => setTimeout(res, 1500));
              }
            } catch (e: any) {
              if (e.name === "AbortError") {
                console.log("[EvaluationSingleNew] Parser status polling aborted", e);
              } else {
                console.error("[EvaluationSingleNew] Error polling parser status:", e);
              }
            } finally {
              if (parserStatusAbortControllerRef.current === controller) {
                parserStatusAbortControllerRef.current = null;
              }
            }
          })(String(result.task_id));
        }

        return;
      }

      setParseProcessStatus("error");
      setProcessErrorMessage(errorMessage || "Unexpected response from parser runtime.");
      toast({ title: "Parser Error", description: String(errorMessage || "Unexpected response from parser runtime."), variant: "destructive" });
    } catch (error: any) {
      setParseProcessStatus("error");
      setProcessErrorMessage(error.message || "Processing failed.");
    } finally {
      setIsProcessingParse(false);
    }
  };

  const normalizeTextProcessingTaskId = (value: any): string | null => {
    if (!value) return null;
    const id =
      value.task_id ??
      value.taskId ??
      value.id ??
      value.data?.task_id ??
      value.data?.taskId ??
      value.data?.id ??
      value.data?.data?.task_id ??
      value.data?.data?.taskId ??
      value.data?.data?.id ??
      null;
    return id != null ? String(id) : null;
  };

  const getTextProcessingOutputPayload = (value: any): any => {
    const extractPayload = (obj: any): any => {
      if (obj === null || obj === undefined) return null;
      if (typeof obj !== "object") return obj;

      const directPayload =
        obj.processed_json ??
        obj.Processed_json ??
        obj.processed_text ??
        obj.Processed_text ??
        obj.result ??
        obj.output ??
        obj.content ??
        null;

      if (directPayload !== null && directPayload !== undefined) {
        return directPayload;
      }

      if (typeof obj.data === "object" && obj.data !== null) {
        return extractPayload(obj.data);
      }

      return null;
    };

    return extractPayload(value);
  };

  const ensureParserOutputForTextProcessing = async (): Promise<string> => {
    const existingParserContent = (testDocument || testResults || "").trim();
    if (existingParserContent) {
      return existingParserContent;
    }

    if (!selectedDatasetFileId || !selectedParserProfile) {
      return "";
    }

    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    if (!selectedParser) {
      return "";
    }

    try {
      const encodedFileId = encodeURIComponent(selectedDatasetFileId);
      const encodedProfileName = encodeURIComponent(selectedParser.name);
      const encodedDatasetName = encodeURIComponent(selectedDataset || "");
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=parser&profile_name=${encodedProfileName}&parser_profile=${encodedProfileName}&dataset_name=${encodedDatasetName}&include_output=true`,
      );

      const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });

      if (!response.ok) {
        return "";
      }

      const result = await response.json();
      const outputJsonParsed = typeof result.output_json === "string"
        ? (() => {
            try {
              return JSON.parse(result.output_json);
            } catch {
              return null;
            }
          })()
        : result.output_json;

      const parserOutputArray = [
        result.output?.parser_output,
        result.output?.output?.parser_output,
        outputJsonParsed?.parser_output,
        outputJsonParsed?.output?.parser_output,
        outputJsonParsed?.output?.output?.parser_output,
        result.parser_output,
        Array.isArray(result.output) ? result.output : null,
        Array.isArray(outputJsonParsed) ? outputJsonParsed : null,
      ].find((value) => Array.isArray(value));

      if (parserOutputArray) {
        const formattedOutput = JSON.stringify({ parser_output: parserOutputArray }, null, 2);
        setTestDocument(formattedOutput);
        setTestResults(formattedOutput);
        return formattedOutput;
      }
    } catch (error) {
      console.error("Error ensuring parser output for text processing:", error);
    }

    return "";
  };

  const buildTextProcessingFormData = (parserOutputContent?: string): FormData => {
    const rawParserOutput = (parserOutputContent ?? (testDocument || testResults || "")).trim();
    let layoutJsonToProcess = "";

    if (rawParserOutput) {
      try {
        const parsed = JSON.parse(rawParserOutput);
        if (parsed?.parser_output && Array.isArray(parsed.parser_output)) {
          layoutJsonToProcess = JSON.stringify({ parser_output: parsed.parser_output }, null, 2);
        } else if (Array.isArray(parsed)) {
          layoutJsonToProcess = JSON.stringify({ parser_output: parsed }, null, 2);
        } else if (typeof parsed === "object" && parsed !== null) {
          const parserOutputCandidate =
            parsed?.parser_output ??
            parsed?.output?.parser_output ??
            parsed?.result?.parser_output ??
            parsed?.output ??
            parsed?.result ??
            parsed?.parsed_results ??
            parsed;

          if (Array.isArray(parserOutputCandidate)) {
            layoutJsonToProcess = JSON.stringify({ parser_output: parserOutputCandidate }, null, 2);
          } else if (parserOutputCandidate && typeof parserOutputCandidate === "object") {
            layoutJsonToProcess = JSON.stringify(parserOutputCandidate, null, 2);
          } else {
            layoutJsonToProcess = JSON.stringify({ parser_output: rawParserOutput }, null, 2);
          }
        } else {
          layoutJsonToProcess = JSON.stringify({ parser_output: rawParserOutput }, null, 2);
        }
      } catch {
        layoutJsonToProcess = JSON.stringify({ parser_output: rawParserOutput }, null, 2);
      }
    }

    const selectedTextProc = textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile);
    const formData = new FormData();
    formData.append("layout_json", layoutJsonToProcess);
    console.log("layout_json:", layoutJsonToProcess);
    // backend expects the textprocessing profile under the key 'textprocessing_profile' (as requested)
    formData.append("textprocessing_profile", selectedTextProc?.name || "");
    console.log("[EvaluationSingleNew] buildTextProcessingFormData", {
      selectedDatasetFileId,
      selectedParserProfile,
      selectedTextProcessingProfile,
      layoutJsonLength: (layoutJsonToProcess || "").length,
      textprocessing_profile: selectedTextProc?.name || null,
    });
    return formData;
  };

  const handleTextProcessingSuccess = (output: any, statusMessage: string | null) => {
    const formattedOutput = typeof output === "string" ? output : JSON.stringify(output, null, 2);
    setTextProcessingOutput(formattedOutput);
    setTextProcessingProcessStatus("success");
    setTextProcessingTaskStatus("success");
    setTextProcessingTaskMessage(statusMessage);
    setHasFetchedTextProcessingOutput(true);
    setIsProcessingText(false);
    toast({ title: "Text processing completed", description: "Text processing finished successfully.", variant: "success" });
  };

  const pollTextProcessingStatus = async (taskId: string): Promise<void> => {
    abortTextProcessingPolling();
    const controller = new AbortController();
    textProcessingAbortControllerRef.current = controller;
    const signal = controller.signal;
    const maxAttempts = 300;

    try {
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));

        try {
          if (signal.aborted) {
            console.log("[EvaluationSingleNew] Text processing polling aborted before request");
            return;
          }

          console.log(`[EvaluationSingleNew] pollTextProcessingStatus attempt=${attempt + 1} taskId=${taskId}`);
          const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING.RUNTIME_STATUS}/${encodeURIComponent(taskId)}`);
          const statusResp = await fetch(statusUrl, {
            method: "GET",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            signal,
          });
          await logResponseBody("[EvaluationSingleNew] textprocessing status poll response", statusResp);

          if (!statusResp.ok) {
            if (statusResp.status === 404) {
              continue;
            }
            const errorText = await statusResp.text();
            throw new Error(`Textprocessing status request failed: ${statusResp.status} ${statusResp.statusText} - ${errorText}`);
          }

          const statusText = await statusResp.text();
          let statusJson: any = null;
          try {
            statusJson = statusText ? JSON.parse(statusText) : null;
          } catch {
            console.log("[EvaluationSingleNew] pollTextProcessingStatus invalid JSON, continuing", { statusText: statusText?.slice?.(0, 200) });
            continue;
          }

          const normalizedStatus =
            typeof statusJson?.status === "string"
              ? String(statusJson.status).toLowerCase()
              : typeof statusJson?.task_status === "string"
              ? String(statusJson.task_status).toLowerCase()
              : typeof statusJson?.state === "string"
              ? String(statusJson.state).toLowerCase()
              : null;

          setTextProcessingTaskStatus(normalizedStatus);
          setTextProcessingTaskMessage(statusJson?.message || null);
          console.log("[EvaluationSingleNew] pollTextProcessingStatus status", { attempt: attempt + 1, normalizedStatus, message: statusJson?.message, statusJsonSample: JSON.stringify(statusJson).slice(0, 500) });

          const outputPayload = getTextProcessingOutputPayload(statusJson);

          if (normalizedStatus && ["error", "failed", "cancelled"].includes(normalizedStatus)) {
            const errorMessage = statusJson?.message || "Text processing runtime reported an error.";
            setTextProcessingProcessStatus("error");
            setTextProcessingErrorMessage(errorMessage);
            setIsProcessingText(false);
            toast({ title: "Textprocessing Error", description: String(errorMessage), variant: "destructive" });
            return;
          }

          if (
            normalizedStatus &&
            ["success", "completed", "processed", "succeeded"].includes(normalizedStatus)
          ) {
            handleTextProcessingSuccess(outputPayload, statusJson?.message || null);
            return;
          }

          if (outputPayload !== null && outputPayload !== undefined && !(typeof outputPayload === "object" && Object.keys(outputPayload).length === 0)) {
            console.log("[EvaluationSingleNew] pollTextProcessingStatus received outputPayload", { attempt: attempt + 1 });
            handleTextProcessingSuccess(outputPayload, statusJson?.message || null);
            return;
          }
        } catch (error: any) {
          if (error.name === "AbortError") {
            console.log("[EvaluationSingleNew] Textprocessing polling aborted", error);
            return;
          }
          if (attempt === maxAttempts - 1) {
            setTextProcessingProcessStatus("error");
            setTextProcessingErrorMessage(error?.message || "Text processing status polling failed.");
            setIsProcessingText(false);
            toast({ title: "Textprocessing Error", description: String(error?.message || "Status polling failed."), variant: "destructive" });
            return;
          }
        }
      }

      setTextProcessingProcessStatus("error");
      setTextProcessingErrorMessage("Text processing timed out. Please try again.");
      setIsProcessingText(false);
      toast({ title: "Textprocessing Timeout", description: "Text processing timed out. Please try again.", variant: "destructive" });
    } finally {
      if (textProcessingAbortControllerRef.current === controller) {
        textProcessingAbortControllerRef.current = null;
      }
    }
  };

  const handleTextProcessing = async () => {
    if (!selectedDatasetFileId || !selectedParserProfile || !selectedTextProcessingProfile) return;

    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    const selectedTextProc = textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile);
    if (!selectedParser || !selectedTextProc) return;

    console.log("=".repeat(80));
    console.log("🔧 handleTextProcessing - Starting");
    console.log({ selectedDatasetFileId, selectedParserProfile, selectedTextProcessingProfile });
    console.log("=".repeat(80));
    setHasFetchedTextProcessingOutput(false);
    setTextProcessingErrorMessage(null);
    setIsProcessingText(true);
    setTextProcessingProcessStatus("processing");
    setTextProcessingTaskId(null);
    setTextProcessingTaskStatus(null);
    setTextProcessingTaskMessage(null);
    setTextProcessingErrorMessage(null);
    setTextProcessingOutput("");
    setIsTextProcessingOutputSaved(false);
    setHasFetchedTextProcessingOutput(false);
    setHasClickedTextProcessingReprocess(true);

    if (selectedChunkSource === "enriched text" && !selectedFileIsTextProcessed) {
      cancelActiveChunkingTask();
      setChunkOutput("");
      setHasChunkingRun(false);
      setHasChunkingReprocessOutput(false);
      setIsChunkingOutputSaved(false);
    }

    try {
      const runtimeUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEXTPROCESSING.RUNTIME_TEXTPROCESS);
      await ensureParserOutputForTextProcessing();
      const parserOutputContent = (testDocument || testResults || "").trim();
      if (!parserOutputContent) {
        setTextProcessingProcessStatus("error");
        setTextProcessingErrorMessage("No parser output is available for text processing.");
        setIsProcessingText(false);
        toast({ title: "Textprocessing Error", description: "No parser output is available for text processing.", variant: "destructive" });
        return;
      }
      const formData = buildTextProcessingFormData(parserOutputContent);
      const textProcessingPayload = String(formData.get("layout_json") || "").trim();
      if (!textProcessingPayload) {
        setTextProcessingProcessStatus("error");
        setTextProcessingErrorMessage("No parser output is available for text processing.");
        setIsProcessingText(false);
        toast({ title: "Textprocessing Error", description: "No parser output is available for text processing.", variant: "destructive" });
        return;
      }

      const fdSummary: Record<string, unknown> = {};
      // Summarize FormData for logging
      try {
        formData.forEach((value, key) => {
          if (value instanceof File) {
            fdSummary[key] = { fileName: value.name, size: value.size, type: value.type };
          } else if (typeof value === "string") {
            fdSummary[key] = value.length > 200 ? `${value.slice(0, 200)}... (len=${value.length})` : value;
          } else {
            fdSummary[key] = String(value);
          }
        });
        console.log("[EvaluationSingleNew] calling textprocessing runtime", { runtimeUrl, payloadSummary: fdSummary });
      } catch (e) {
        console.log("[EvaluationSingleNew] calling textprocessing runtime", { runtimeUrl });
      }
      logDebugEvent("handleTextProcessing request", { url: runtimeUrl, payloadSummary: fdSummary });
      const response = await fetch(runtimeUrl, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      // console.log("Response",response);

      const result = await response.json().catch(() => null);
      await logResponseBody("[EvaluationSingleNew] textprocessing runtime response body", response);
      logDebugEvent("handleTextProcessing response", { status: response.status, ok: response.ok, resultSample: result ? (typeof result === 'string' ? result.slice(0,200) : JSON.stringify(result).slice(0,500)) : null });
      const status = typeof result?.status === "string" ? result.status.toLowerCase() : undefined;
      const errorMessage = result?.error || result?.message || null;
      const textTaskId = normalizeTextProcessingTaskId(result);

      setTextProcessingTaskId(textTaskId);
      setTextProcessingTaskStatus(status || null);
      setTextProcessingTaskMessage(result?.message || null);

      if (!response.ok || status === "error") {
        setTextProcessingProcessStatus("error");
        setTextProcessingErrorMessage(errorMessage || `Textprocessing runtime returned ${response.status}`);
        setIsProcessingText(false);
        toast({ title: "Textprocessing Error", description: String(errorMessage || `Textprocessing runtime returned ${response.status}`), variant: "destructive" });
        return;
      }

      if (status === "submitted" || status === "processing") {
        setTextProcessingProcessStatus("submitted");
        toast({ title: `Task ${textTaskId || "submitted"} submitted`, description: "Text processing task submitted successfully.", variant: "success" });
        if (textTaskId && isMountedRef.current) {
          void pollTextProcessingStatus(textTaskId);
        }
        return;
      }

      const outputPayload = getTextProcessingOutputPayload(result);

      if (outputPayload !== null && outputPayload !== undefined) {
        handleTextProcessingSuccess(outputPayload, result?.message || null);
        return;
      }

      if (textTaskId && isMountedRef.current) {
        setTextProcessingProcessStatus("submitted");
        toast({ title: `Task ${textTaskId} submitted`, description: "Text processing task submitted successfully.", variant: "success" });
        void pollTextProcessingStatus(textTaskId);
        return;
      }

      setTextProcessingProcessStatus("error");
      setTextProcessingErrorMessage("Text processing request did not return a valid response.");
      setIsProcessingText(false);
      toast({ title: "Textprocessing Error", description: "Text processing request did not return a valid response.", variant: "destructive" });
    } catch (error: any) {
      setTextProcessingProcessStatus("error");
      setTextProcessingErrorMessage(error.message || "Textprocessing failed.");
      setIsProcessingText(false);
      toast({ title: "Textprocessing Error", description: String(error.message || "Textprocessing failed."), variant: "destructive" });
    }
  };

  const saveTextProcessingOutput = async () => {
    if (!textProcessingOutput?.trim() || !selectedDatasetFileId || !selectedParserProfile || !selectedTextProcessingProfile) return;
    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    const selectedTextProc = textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile);
    if (!selectedParser || !selectedTextProc) return;

    let outputJson: any;
    try {
      outputJson = JSON.parse(textProcessingOutput);
    } catch {
      toast({ title: "Save failed", description: "Processed output is not valid JSON.", variant: "destructive" });
      return;
    }

    logDebugEvent("saveTextProcessingOutput request", {
      testFileId: selectedDatasetFileId,
      parserProfileName: selectedParser.name,
      textProcessingProfileName: selectedTextProc.name,
      payload: {
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        textprocessing_profile_name: selectedTextProc.name,
        output_json: outputJson,
      },
    });
    setIsSavingTextProcessingOutput(true);
    try {
      await testFilesApi.saveTextProcessingOutput({
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        textprocessing_profile_name: selectedTextProc.name,
        output_json: outputJson,
      });

      setIsTextProcessingOutputSaved(true);
      setSavedTextProcessingFileIds((current) =>
        current.includes(String(selectedDatasetFileId)) ? current : [...current, String(selectedDatasetFileId)],
      );
      toast({ title: "Save successful", description: "Text processing output was saved successfully.", variant: "success" });
    } catch (error: any) {
      console.error("Error saving text processing output:", error);
      const detail = error?.detail || error?.message || "Unable to save text processing output.";
      toast({ title: "Save failed", description: String(detail), variant: "destructive" });
    } finally {
      setIsSavingTextProcessingOutput(false);
    }
  };

  const renderTextProcessingButton = (className = "") => {
    if (!selectedDatasetFileId || !selectedParserProfile || !selectedTextProcessingProfile || isProcessingText) {
      return null;
    }

    const hasTextOutput = !!textProcessingOutput?.trim() || textProcessingProcessStatus === "success";
    const hasParserOutput = selectedFileIsParsed || !!(testResults?.trim() || testDocument?.trim());
    const buttonLabel = hasTextOutput ? "Reprocess" : "Process";
    const hasFreshTextProcessingOutput = !!textProcessingOutput?.trim();
    const shouldRenderSaveButton = hasFreshTextProcessingOutput && !isTextProcessingOutputSaved && (!selectedFileIsTextProcessed || hasClickedTextProcessingReprocess);
    const shouldRenderSavedState = isTextProcessingOutputSaved && hasFreshTextProcessingOutput;

    if (!hasParserOutput && !hasTextOutput) {
      return null;
    }

    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <Button
          type="button"
          size="lg"
          onClick={handleTextProcessing}
          disabled={isProcessingText}
          className="rounded-lg px-4 text-sm shadow-sm"
        >
          <IconSettings className="mr-2 h-4 w-4" />
          {buttonLabel}
        </Button>
        {shouldRenderSaveButton ? (
          <Button
            type="button"
            size="lg"
            onClick={() => {
              void saveTextProcessingOutput();
            }}
            disabled={isSavingTextProcessingOutput || !hasParserOutput}
            title={!hasParserOutput ? "Save parser output first before saving text processing output." : undefined}
            className={`text-sm px-4 py-2 rounded-lg border transition-colors ${!hasParserOutput ? "bg-slate-100 border-slate-300 text-slate-400 cursor-not-allowed" : "bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200"}`}
          >
            <Save className="mr-2 h-4 w-4" />
            {isSavingTextProcessingOutput ? "Saving..." : "Save"}
          </Button>
        ) : null}
        {shouldRenderSavedState ? (
          <Button
            type="button"
            size="lg"
            disabled
            className="text-sm px-4 py-2 rounded-lg border bg-emerald-600 border-emerald-600 text-white cursor-default"
          >
            <Save className="mr-2 h-4 w-4" />
            Saved
          </Button>
        ) : null}
      </div>
    );
  };

  const isParsePending = isProcessingParse || parseProcessStatus === "processing";

  const getParserOutputPayload = (content: string) => {
    if (!content?.trim()) return null;

    try {
      const parsed = JSON.parse(content);
      const candidates = [
        parsed?.parser_output,
        parsed?.parsed_results?.parser_output,
        parsed?.output?.parser_output,
        parsed?.result?.parser_output,
        parsed?.output?.output?.parser_output,
        parsed?.result?.output?.parser_output,
        parsed?.result?.output?.output?.parser_output,
        parsed?.output,
        parsed?.result?.output,
        parsed?.parsed_results,
        parsed,
      ];

      const outputCandidate = candidates.find((value) => value !== undefined && value !== null);
      if (outputCandidate === undefined || outputCandidate === null) return null;

      if (typeof outputCandidate === "string") {
        try {
          return JSON.parse(outputCandidate);
        } catch {
          return outputCandidate;
        }
      }

      return outputCandidate;
    } catch {
      return null;
    }
  };

  const normalizeParserOutputForSave = (value: any) => {
    if (Array.isArray(value)) {
      return { parser_output: value };
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (Object.prototype.hasOwnProperty.call(value, "parser_output")) {
        return value;
      }
      return { parser_output: value };
    }

    return { parser_output: value };
  };

  const saveParserOutput = async () => {
    console.log("[EvaluationSingleNew] saveParserOutput started", {
      selectedDatasetFileId,
      selectedParserProfile,
      hasTestResults: !!testResults?.trim(),
      hasTestDocument: !!testDocument?.trim(),
    });

    if (!selectedDatasetFileId || !selectedParserProfile) {
      console.log("[EvaluationSingleNew] saveParserOutput aborted: missing file or parser selection");
      return;
    }

    const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
    if (!selectedParser) {
      console.log("[EvaluationSingleNew] saveParserOutput aborted: parser not found", { selectedParserProfile });
      return;
    }

    const outputContent = (testResults?.trim() ? testResults : testDocument?.trim() ? testDocument : "").trim();
    if (!outputContent) {
      console.log("[EvaluationSingleNew] saveParserOutput aborted: no output content available");
      return;
    }

    const outputJson = getParserOutputPayload(outputContent);
    const outputJsonForSave = normalizeParserOutputForSave(outputJson);
    console.log("[EvaluationSingleNew] saveParserOutput payload extraction", {
      outputContentLength: outputContent.length,
      outputJsonType: typeof outputJson,
      outputJsonPreview: typeof outputJson === "object" ? JSON.stringify(outputJson).slice(0, 500) : String(outputJson),
      outputJsonForSavePreview: JSON.stringify(outputJsonForSave).slice(0, 500),
    });

    if (outputJson === null || outputJson === undefined) {
      console.log("[EvaluationSingleNew] saveParserOutput aborted: payload extraction returned null");
      toast({ title: "No parser output", description: "No parser output is available to save yet.", variant: "destructive" });
      return;
    }

    setIsSavingParserOutput(true);
    try {
      const payload = {
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        output_json: outputJsonForSave,
      };
      console.log("[EvaluationSingleNew] saveParserOutput request payload", payload);

      logDebugEvent("saveParserOutput request", {
        testFileId: selectedDatasetFileId,
        parserProfileName: selectedParser.name,
        payload,
      });
      const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_PARSER_FILE_OUTPUT_SAVE), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      await logResponseBody("[EvaluationSingleNew] saveParserOutput response body", response);
      logDebugEvent("saveParserOutput response", { status: response.status, ok: response.ok });

      if (!response.ok) {
        const errorText = await response.text();
        console.log("[EvaluationSingleNew] saveParserOutput failed response body", errorText);
        throw new Error(`Failed to save parser output: ${response.status} ${errorText}`);
      }

      setIsParserOutputSaved(true);
      setIsParsedFileSelected(true);
      setParsedFiles((currentFiles) => {
        if (!selectedDatasetFileId) return currentFiles;
        const existing = currentFiles.some((file) => String(file.file_id) === String(selectedDatasetFileId));
        if (existing) return currentFiles;
        return [
          ...currentFiles,
          {
            file_id: selectedDatasetFileId,
            file_name: selectedDatasetFileName || "",
            thumbnail: "",
          },
        ];
      });
      console.log("[EvaluationSingleNew] saveParserOutput completed successfully");
      toast({ title: "Parser output saved", description: "The parsed output was saved successfully.", variant: "success" });
    } catch (error: any) {
      console.error("[EvaluationSingleNew] Error saving parser output:", error);
      toast({ title: "Save failed", description: error.message || "Unable to save parser output.", variant: "destructive" });
    } finally {
      console.log("[EvaluationSingleNew] saveParserOutput finished", { isSavingParserOutput: false, isParserOutputSaved });
      setIsSavingParserOutput(false);
    }
  };

  const renderParseButton = (className = "") => {
    if (!selectedDatasetFileName || !selectedParserProfile || isParsePending) return null;

    const hasParsedOutput = !!(testResults?.trim() || testDocument?.trim() || parseProcessStatus === "processed");
    const buttonLabel = selectedFileIsParsed || hasParsedOutput ? "Reprocess" : "Process";
    const shouldShowSaveButton = activeRightPanelTab === "parsed-text" && hasParserAttempted && buttonLabel === "Reprocess";

    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <Button
          type="button"
          size="lg"
          onClick={processSelectedFile}
          disabled={isProcessingParse}
          className="rounded-lg px-4 text-sm shadow-sm"
        >
          <IconSettings className="mr-2 h-4 w-4" />
          {buttonLabel}
        </Button>
        {shouldShowSaveButton ? (
          <Button
            type="button"
            size="lg"
            onClick={() => {
              void saveParserOutput();
            }}
            disabled={isSavingParserOutput || isParserOutputSaved}
            className={`text-sm px-4 py-2 rounded-lg border transition-colors ${isParserOutputSaved ? "bg-emerald-600 border-emerald-600 text-white cursor-default hover:bg-emerald-600" : "bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200"}`}
          >
            <Save className="mr-2 h-4 w-4" />
            {isSavingParserOutput ? "Saving..." : isParserOutputSaved ? "Saved" : "Save"}
          </Button>
        ) : null}
      </div>
    );
  };

  useEffect(() => {
    setSavedTextProcessingFileIds([]);
  }, [selectedDataset, selectedParserProfile, selectedTextProcessingProfile]);

  useEffect(() => {
    setTextProcessingOutput("");
    setTextProcessingTaskId(null);
    setTextProcessingTaskStatus(null);
    setTextProcessingTaskMessage(null);
    setTextProcessingProcessStatus("idle");
    setTextProcessingErrorMessage(null);
    setIsTextProcessingOutputSaved(false);
    setHasFetchedTextProcessingOutput(false);
    setHasClickedTextProcessingReprocess(false);
  }, [selectedTextProcessingProfile, selectedDatasetFileId]);

  useEffect(() => {
    if (!selectedDatasetFileId) {
      setIsParsedFileSelected(false);
      return;
    }

    const fileMatch = parsedFiles.some((file) => String(file.file_id) === String(selectedDatasetFileId));
    setIsParsedFileSelected(fileMatch);
  }, [parsedFiles, selectedDatasetFileId]);

  useEffect(() => {
    if (!availableRightPanelTabs.includes(activeRightPanelTab)) {
      setActiveRightPanelTab("raw-document");
    }
  }, [activeRightPanelTab, availableRightPanelTabs]);

  useEffect(() => {
    if (
      activeRightPanelTab !== "enriched-text"
      || !selectedDatasetFileId
      || !selectedDataset
      || !selectedParserProfile
      || !selectedTextProcessingProfile
      || !selectedFileIsTextProcessed
    ) {
      return;
    }

    const selectedFile = datasetTestFiles.find((file) => String(file.file_id) === String(selectedDatasetFileId));
    void loadTextProcessedFilePreview(
      selectedDatasetFileId,
      selectedDatasetFileName || selectedFile?.file_name || "",
      selectedFile?.thumbnail,
    );
  }, [
    activeRightPanelTab,
    datasetTestFiles,
    selectedDataset,
    selectedDatasetFileId,
    selectedDatasetFileName,
    selectedFileIsTextProcessed,
    selectedParserProfile,
    selectedTextProcessingProfile,
  ]);

  useEffect(() => {
    if (
      activeRightPanelTab !== "parsed-text"
      || !selectedDatasetFileId
      || !selectedParserProfile
      || !selectedFileIsParsed
      || testResults?.trim()
      || testDocument?.trim()
    ) {
      return;
    }

    const selectedFile = datasetTestFiles.find((file) => String(file.file_id) === String(selectedDatasetFileId));
    void loadParsedFilePreview(
      selectedDatasetFileId,
      selectedDatasetFileName || selectedFile?.file_name || "",
      selectedFile?.thumbnail,
    );
  }, [
    activeRightPanelTab,
    datasetTestFiles,
    selectedDatasetFileId,
    selectedDatasetFileName,
    selectedFileIsParsed,
    selectedParserProfile,
    testResults,
    testDocument,
  ]);

  const extractTextProcessingOutput = (value: any): string => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";

    if (Object.prototype.hasOwnProperty.call(value, "output")) {
      return extractTextProcessingOutput((value as any).output);
    }

    if (Object.prototype.hasOwnProperty.call(value, "content")) {
      return extractTextProcessingOutput((value as any).content);
    }

    return JSON.stringify(value, null, 2);
  };

  const loadTextProcessedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    // If the user already has a fresh text processing output (unsaved), preserve it
    // so that leaving and returning to the tab does not hide the enabled Save button.
    const preservedParserOutput = (testDocument || testResults || "").trim();
    if (!preservedParserOutput) {
      setTestResults("");
      setTestDocument("");
    }
    const hadFreshTextProcessingOutput = !!textProcessingOutput?.trim();
    if (!hadFreshTextProcessingOutput) {
      setTextProcessingOutput("");
      setHasFetchedTextProcessingOutput(false);
      setHasClickedTextProcessingReprocess(false);
    }

    console.log("=".repeat(80));
    console.log("📂 LOAD TEXT PROCESSED FILE - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("  selectedParserProfile:", selectedParserProfile);
    console.log("  selectedTextProcessingProfile:", selectedTextProcessingProfile);
    console.log("  selectedDataset:", selectedDataset);
    console.log("=".repeat(80));

    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const selectedTextProc = textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile);
      if (!selectedParser || !selectedTextProc) throw new Error("Parser and text processing profiles must be selected");

      const encodedFileId = encodeURIComponent(fileId);
      const encodedParserName = encodeURIComponent(selectedParser.name);
      const encodedTextProcName = encodeURIComponent(selectedTextProc.name);
      const encodedDatasetName = encodeURIComponent(selectedDataset || "");
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=textprocessing&parser_profile=${encodedParserName}&textprocessing_profile=${encodedTextProcName}&profile_name=${encodedTextProcName}&dataset_name=${encodedDatasetName}&include_output=true`,
      );
      console.log("[EvaluationSingleNew] fetch text processed file preview", { url, fileId, fileName, selectedParserProfile, selectedTextProcessingProfile, selectedDataset });
      const response = await fetch(url, { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include" });
      await logResponseBody("[EvaluationSingleNew] text processed file preview response", response);
      if (!response.ok) throw new Error(`Failed to load text processed file: ${response.status}`);
      const result = await response.json();

      const previewInfo = buildPreviewFromApiResult(result, fileName, fileThumbnail);
      setPreloadedFilePreview(previewInfo.previewUrl);
      setPreloadedFile(previewInfo.previewFile);

      const parserOutputString = extractTextProcessingOutput(result.output ?? result);
      if (!hadFreshTextProcessingOutput) {
        setTextProcessingOutput(parserOutputString);
        setTestResults("");
      }
    } catch (error) {
      console.error("Error loading text processed file preview:", error);
      setPreloadedFile(null);
      setPreloadedFilePreview(null);
      setTextProcessingOutput("");
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  const loadChunkedFilePreview = async (
    fileId: string,
    fileName: string,
    fileThumbnail?: string | null,
  ) => {
    setIsLoadingPreloadedFile(true);
    setChunkOutput("");
    setHasChunkingRun(false);
    setIsChunkingOutputSaved(false);

    console.log("=".repeat(80));
    console.log("📂 LOAD CHUNKED FILE - Starting");
    console.log("  fileId:", fileId);
    console.log("  fileName:", fileName);
    console.log("  selectedParserProfile:", selectedParserProfile);
    console.log("  selectedChunkingProfile:", selectedChunkingProfile);
    console.log("  selectedTextProcessingProfile:", selectedTextProcessingProfile);
    console.log("  selectedDataset:", selectedDataset);
    console.log("=".repeat(80));

    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const selectedTextProc = selectedTextProcessingProfile
        ? textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile)
        : null;
      const selectedChunk = profiles.find((p: ChunkingProfile) => p.id === selectedChunkingProfile);
      if (!selectedParser || !selectedChunk) throw new Error("Parser and chunking profiles must be selected");

      const encodedFileId = encodeURIComponent(fileId);
      const chunkingQuery = selectedChunkSource === "enriched text" && selectedTextProc
        ? `&textprocessing_profile=${encodeURIComponent(selectedTextProc.name)}`
        : "";
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_FILE_DATA}/${encodedFileId}?step=chunking&profile_name=${encodeURIComponent(selectedChunk.name)}&parser_profile=${encodeURIComponent(selectedParser.name)}${chunkingQuery}&dataset_name=${encodeURIComponent(selectedDataset)}&include_output=true`,
      );
      const response = await fetch(url, { method: "GET", headers: { "Content-Type": "application/json" }, credentials: "include" });
        await logResponseBody("[EvaluationSingleNew] chunked file preview response", response);
      if (!response.ok) throw new Error(`Failed to load chunked file: ${response.status}`);
      const result = await response.json();

      const previewInfo = buildPreviewFromApiResult(result, fileName, fileThumbnail);
      setPreloadedFilePreview(previewInfo.previewUrl);
      setPreloadedFile(previewInfo.previewFile);

      const chunkOutputString = typeof result.output === "string"
        ? result.output
        : result.output
          ? JSON.stringify(result.output, null, 2)
          : "";
      setChunkOutput(chunkOutputString);
    } catch (error) {
      console.error("Error loading chunked file preview:", error);
      setPreloadedFile(null);
      setPreloadedFilePreview(null);
      setTestResults("");
    } finally {
      setIsLoadingPreloadedFile(false);
    }
  };

  useEffect(() => {
    clearActiveTaskState();
    if (selectedDataset && selectedParserProfile) {
      loadParsedFiles();
    } else {
      setParsedFiles([]);
    }
  }, [selectedDataset, selectedParserProfile]);

  // When a parsed file is selected or the parser profile changes, reload its preview
  useEffect(() => {
    if (!selectedDatasetTestFile || !selectedParserProfile) return;
    const file = datasetTestFiles.find((f) => f.file_id === selectedDatasetTestFile);
    if (!file) return;
    // load preview for the selected parsed file so parsed output is available in the modal
    void loadParsedFilePreview(file.file_id, file.file_name, file.thumbnail);
  }, [selectedParserProfile, selectedDatasetTestFile, selectedDataset, datasetTestFiles]);

  useEffect(() => {
    if (selectedDataset && selectedParserProfile && selectedTextProcessingProfile) {
      loadTextProcessedFiles();
    } else {
      setTextProcessedFiles([]);
    }
  }, [selectedDataset, selectedParserProfile, selectedTextProcessingProfile]);

  useEffect(() => {
    if (!selectedTextProcessingProfile && selectedChunkSource !== "parsed text") {
      setSelectedChunkSource("parsed text");
    }
  }, [selectedTextProcessingProfile, selectedChunkSource]);

  useEffect(() => {
    if (selectedDataset && selectedParserProfile && selectedChunkingProfile) {
      loadChunkedFiles();
    } else {
      setChunkedFiles([]);
    }
  }, [selectedDataset, selectedParserProfile, selectedTextProcessingProfile, selectedChunkSource, selectedChunkingProfile]);

  useEffect(() => {
    if (
      !selectedDatasetFileId
      || !selectedDataset
      || !selectedParserProfile
      || !selectedChunkingProfile
    ) {
      if (!hasChunkingRun) {
        setChunkOutput("");
      }
      return;
    }

    if (!selectedFileIsChunked) {
      if (hasChunkingRun && chunkOutput?.trim()) {
        return;
      }
      if (activeRightPanelTab === "chunks") {
        setChunkOutput("");
      }
      return;
    }

    if (activeRightPanelTab !== "chunks" || chunkOutput?.trim()) {
      return;
    }

    const selectedFile = datasetTestFiles.find((file) => String(file.file_id) === String(selectedDatasetFileId));
    void loadChunkedFilePreview(
      selectedDatasetFileId,
      selectedDatasetFileName || selectedFile?.file_name || "",
      selectedFile?.thumbnail,
    );
  }, [
    activeRightPanelTab,
    chunkOutput,
    datasetTestFiles,
    selectedChunkSource,
    selectedChunkingProfile,
    selectedDataset,
    selectedDatasetFileId,
    selectedDatasetFileName,
    selectedFileIsChunked,
    selectedParserProfile,
    selectedTextProcessingProfile,
    hasChunkingRun,
  ]);

  useEffect(() => {
    if (testResults && testResults.trim()) {
      setIsProcessedOutputExpanded(true);
    } else {
      setIsProcessedOutputExpanded(false);
    }
  }, [testResults]);

  useEffect(() => {
    if (
      activeRightPanelTab !== "chunks"
      || !selectedDatasetFileId
      || !selectedDataset
      || !selectedParserProfile
      || !selectedTextProcessingProfile
      || selectedChunkSource !== "enriched text"
      || textProcessingOutput?.trim()
    ) {
      return;
    }

    if (!selectedFileIsTextProcessed) {
      setChunkOutput("");
      setChunkingTaskId(null);
      setChunkingTaskStatus(null);
      setChunkingTaskMessage(null);
      setHasChunkingRun(false);
      setHasChunkingReprocessOutput(false);
      setIsChunkingOutputSaved(false);
      return;
    }

    const selectedFile = datasetTestFiles.find((file) => String(file.file_id) === String(selectedDatasetFileId));
    void loadTextProcessedFilePreview(
      selectedDatasetFileId,
      selectedDatasetFileName || selectedFile?.file_name || "",
      selectedFile?.thumbnail,
    );
  }, [
    activeRightPanelTab,
    datasetTestFiles,
    selectedChunkSource,
    selectedDataset,
    selectedDatasetFileId,
    selectedDatasetFileName,
    selectedFileIsTextProcessed,
    selectedParserProfile,
    selectedTextProcessingProfile,
    textProcessingOutput,
  ]);

  useEffect(() => {
    if (testDocument && testDocument.trim()) {
      setIsParsedOutputExpanded(true);
    } else {
      setIsParsedOutputExpanded(false);
    }
  }, [testDocument]);

  const loadParsedFiles = async () => {
    if (!selectedDataset || !selectedParserProfile) {
      setParsedFiles([]);
      return;
    }
    setIsLoadingParsedFiles(true);
    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      if (!selectedParser) {
        setParsedFiles([]);
        return;
      }
      logDebugEvent("loadParsedFiles request", {
        dataset: selectedDataset,
        parserProfile: selectedParser.name,
        payload: {
          step: "parser",
          parser_profile: selectedParser.name,
          dataset_name: selectedDataset,
        },
      });
      const response = await testFilesApi.listDatasetFiles({
        step: "parser",
        parser_profile: selectedParser.name,
        dataset_name: selectedDataset,
      });
      const responseAny = response as any;
      const filesArray =
        (Array.isArray(responseAny?.parsed_files) && responseAny.parsed_files) ||
        (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
        (Array.isArray(responseAny?.files) && responseAny.files) ||
        (Array.isArray(response) && response) ||
        [];
      const mappedFiles = filesArray.map((item: any) => ({
        file_id: item.file_id || item.test_file_id || item.id || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
      }));
      logDebugEvent("loadParsedFiles response", { dataset: selectedDataset, parserProfile: selectedParser.name, fileCount: mappedFiles.length, files: mappedFiles.slice(0, 8) });
      setParsedFiles(mappedFiles);
    } catch (error) {
      console.error("Error loading parsed files:", error);
      setParsedFiles([]);
    } finally {
      setIsLoadingParsedFiles(false);
    }
  };

  const loadTextProcessedFiles = async () => {
    if (!selectedDataset || !selectedParserProfile || !selectedTextProcessingProfile) {
      setTextProcessedFiles([]);
      return;
    }
    setIsLoadingTextProcessedFiles(true);
    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const selectedTextProc = textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile);
      if (!selectedParser || !selectedTextProc) {
        setTextProcessedFiles([]);
        return;
      }
      logDebugEvent("loadTextProcessedFiles request", {
        dataset: selectedDataset,
        parserProfile: selectedParser.name,
        textProcessingProfile: selectedTextProc.name,
        payload: {
          step: "textprocessing",
          parser_profile: selectedParser.name,
          textprocessing_profile: selectedTextProc.name,
          dataset_name: selectedDataset,
        },
      });
      const response = await testFilesApi.listDatasetFiles({
        step: "textprocessing",
        parser_profile: selectedParser.name,
        textprocessing_profile: selectedTextProc.name,
        dataset_name: selectedDataset,
      });
      const responseAny = response as any;
      let filesArray: any[] = [];
      if (Array.isArray(responseAny?.text_processed_files)) {
        const matchingProfile = responseAny.text_processed_files.find((entry: any) => entry.textprocessing_profile === selectedTextProc.name);
        if (matchingProfile && Array.isArray(matchingProfile.files)) {
          filesArray = matchingProfile.files;
        }
      }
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
        file_id: item.file_id || item.test_file_id || item.id || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
      }));
      logDebugEvent("loadTextProcessedFiles response", { dataset: selectedDataset, parserProfile: selectedParser.name, textProcessingProfile: selectedTextProc.name, fileCount: mappedFiles.length, files: mappedFiles.slice(0, 8) });
      setTextProcessedFiles(mappedFiles);
    } catch (error) {
      console.error("Error loading text processed files:", error);
      setTextProcessedFiles([]);
    } finally {
      setIsLoadingTextProcessedFiles(false);
    }
  };

  const loadChunkedFiles = async () => {
    if (!selectedDataset || !selectedParserProfile || !selectedChunkingProfile) {
      setChunkedFiles([]);
      return;
    }
    setIsLoadingChunkedFiles(true);
    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const selectedTextProc = selectedTextProcessingProfile
        ? textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile)
        : null;
      const selectedChunk = profiles.find((p: ChunkingProfile) => p.id === selectedChunkingProfile);
      if (!selectedParser || !selectedChunk) {
        setChunkedFiles([]);
        return;
      }

      const isEnrichedTextSource = !!selectedTextProcessingProfile && selectedChunkSource === "enriched text";
      const isParsedTextSource = !selectedTextProcessingProfile || (selectedTextProcessingProfile && selectedChunkSource === "parsed text");

      logDebugEvent("loadChunkedFiles request", {
        dataset: selectedDataset,
        parserProfile: selectedParser.name,
        chunkingProfile: selectedChunk.name,
        textProcessingProfile: selectedTextProc?.name ?? null,
        chunkSource: selectedChunkSource,
        payload: {
          step: "chunking",
          parser_profile: selectedParser.name,
          chunking_profile: selectedChunk.name,
          textprocessing_profile: selectedTextProc?.name ?? null,
          dataset_name: selectedDataset,
        },
      });

      const payload: {
        step: "chunking";
        parser_profile: string;
        chunking_profile: string;
        dataset_name: string;
        textprocessing_profile?: string;
      } = {
        step: "chunking",
        parser_profile: selectedParser.name,
        chunking_profile: selectedChunk.name,
        dataset_name: selectedDataset,
      };

      if (isEnrichedTextSource && selectedTextProc) {
        payload.textprocessing_profile = selectedTextProc.name;
      }

      const response = await testFilesApi.listDatasetFiles(payload);
      const responseAny = response as unknown as Record<string, unknown> & {
        chunked_files?: ChunkedFilesApiItem[];
        chunking_files?: ChunkedFilesApiItem[];
        files?: ChunkedFilesApiItem[];
        test_files?: ChunkedFilesApiItem[];
      };
      let filesArray: ChunkedFilesApiItem[] = [];

      if (Array.isArray(responseAny?.chunked_files)) {
        const matchingProfile = responseAny.chunked_files.find(
          (entry: ChunkedFilesApiItem) => entry.chunking_profile === selectedChunk.name,
        );
        if (matchingProfile && Array.isArray(matchingProfile.files)) {
          filesArray = matchingProfile.files;
        } else {
          for (const entry of responseAny.chunked_files) {
            if (Array.isArray(entry.files)) {
              filesArray = filesArray.concat(entry.files);
            }
          }
        }
      }

      if (filesArray.length === 0 && Array.isArray(responseAny?.chunked_files)) {
        const directFiles = responseAny.chunked_files.filter(
          (item: ChunkedFilesApiItem) => item?.file_id || item?.test_file_id || item?.file_name || item?.name,
        );
        if (directFiles.length > 0) filesArray = directFiles;
      }

      if (filesArray.length === 0) {
        filesArray =
          (Array.isArray(responseAny?.chunking_files) && responseAny.chunking_files) ||
          (Array.isArray(responseAny?.files) && responseAny.files) ||
          (Array.isArray(responseAny?.test_files) && responseAny.test_files) ||
          (Array.isArray(response) && (response as unknown as ChunkedFilesApiItem[])) ||
          [];
      }

      const normalizedFiles: ChunkedFileRecord[] = filesArray.map((item: ChunkedFilesApiItem) => ({
        file_id: item.file_id || item.test_file_id || "",
        file_name: item.file_name || item.fileName || item.name || "",
        thumbnail: item.thumbnail || item.thumbnail_base64 || item.thumbnailBase64 || "",
        textprocessing_profile: item.textprocessing_profile ?? item.text_processing_profile ?? item.textProcessingProfile ?? null,
      }));

      const filteredFiles = isParsedTextSource
        ? normalizedFiles.filter((item) => item.textprocessing_profile == null)
        : normalizedFiles;

      const mappedFiles = filteredFiles.map((item) => ({
        file_id: item.file_id,
        file_name: item.file_name,
        thumbnail: item.thumbnail,
      }));

      logDebugEvent("loadChunkedFiles response", { dataset: selectedDataset, parserProfile: selectedParser.name, chunkingProfile: selectedChunk.name, fileCount: mappedFiles.length, files: mappedFiles.slice(0, 8) });
      setChunkedFiles(mappedFiles);
    } catch (error) {
      console.error("Error loading chunked files:", error);
      setChunkedFiles([]);
    } finally {
      setIsLoadingChunkedFiles(false);
    }
  };

  const getChunkingInputForSelectedSource = () => {
    const effectiveChunkSource = selectedTextProcessingProfile ? selectedChunkSource : "parsed text";

    if (effectiveChunkSource === "enriched text") {
      return (textProcessingOutput || "").trim();
    }

    return (testDocument || testResults || "").trim();
  };

  const pollChunkingStatus = async (taskIdToFetch: string): Promise<any> => {
    abortChunkingPolling();
    const controller = new AbortController();
    chunkingAbortControllerRef.current = controller;
    const signal = controller.signal;
    const maxAttempts = 120;
    const pollInterval = 1500;
    let latestResponse: any = null;

    console.log("[EvaluationSingleNew] pollChunkingStatus - starting", { taskIdToFetch, maxAttempts, pollInterval });

    try {
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (signal.aborted) {
          const abortedError = new Error("Chunking polling cancelled.");
          console.warn("[EvaluationSingleNew] pollChunkingStatus - aborted", { taskIdToFetch, attempt });
          throw abortedError;
        }

        const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_RUNTIME.STATUS}/${encodeURIComponent(taskIdToFetch)}`);
        const statusResponse = await fetch(statusUrl, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal,
        });
        await logResponseBody("[EvaluationSingleNew] pollChunkingStatus response", statusResponse);
        if (!statusResponse.ok) {
          const errorText = await statusResponse.text();
          console.error("[EvaluationSingleNew] pollChunkingStatus - HTTP error", { taskIdToFetch, attempt, status: statusResponse.status, statusText: statusResponse.statusText, errorText });
          throw new Error(`Failed to poll chunking status: ${statusResponse.status} ${statusResponse.statusText} - ${errorText}`);
        }

        const statusJson = await statusResponse.json().catch(() => null);
        if (!statusJson) {
          console.error("[EvaluationSingleNew] pollChunkingStatus - invalid JSON response", { taskIdToFetch, attempt });
          throw new Error("Invalid chunking status response.");
        }

        const normalizedStatus = (statusJson.status || statusJson.task_status || statusJson.state || "").toString().toLowerCase();
        setChunkingTaskStatus(normalizedStatus || "submitted");
        setChunkingTaskMessage(statusJson.message || statusJson.status_message || null);
        setChunkingTaskId(taskIdToFetch);
        latestResponse = statusJson;

        console.log("[EvaluationSingleNew] pollChunkingStatus - attempt result", {
          taskIdToFetch,
          attempt,
          normalizedStatus,
          message: statusJson.message || statusJson.status_message,
        });

        if (normalizedStatus === "success" || normalizedStatus === "completed") {
          return statusJson;
        }

        if (normalizedStatus === "error" || normalizedStatus === "failed") {
          console.error("[EvaluationSingleNew] pollChunkingStatus - task failed", { taskIdToFetch, attempt, normalizedStatus, statusJson });
          throw new Error(statusJson.message || statusJson.error || "Chunking task failed.");
        }

        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(resolve, pollInterval);
          signal.addEventListener(
            "abort",
            () => {
              window.clearTimeout(timer);
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        });
      }

      console.error("[EvaluationSingleNew] pollChunkingStatus - timed out", { taskIdToFetch, maxAttempts });
      throw new Error("Chunking status polling timed out.");
    } catch (error: any) {
      console.error("[EvaluationSingleNew] pollChunkingStatus - error", { taskIdToFetch, error: error?.message, latestResponse });
      throw error;
    } finally {
      if (chunkingAbortControllerRef.current === controller) {
        chunkingAbortControllerRef.current = null;
      }
    }
  };

  const createChunkingTask = async (): Promise<string | null> => {
    const chunkingProfileName = selectedProfileForAnalysis || selectedChunkingProfile;
    if (!chunkingProfileName) {
      return null;
    }

    const effectiveChunkSource = selectedTextProcessingProfile ? selectedChunkSource : "parsed text";
    // If the chunk source is enriched text but we don't yet have the enriched output,
    // fetch it on-demand so a user can jump directly to the Chunks tab and reprocess.
    if (effectiveChunkSource === "enriched text" && !textProcessingOutput?.trim()) {
      try {
        const selectedFile = datasetTestFiles.find((f) => String(f.file_id) === String(selectedDatasetFileId));
        await loadTextProcessedFilePreview(
          selectedDatasetFileId,
          selectedDatasetFileName || selectedFile?.file_name || "",
          selectedFile?.thumbnail,
        );
      } catch (err) {
        console.warn("Failed to preload enriched text before chunking", err);
      }
    }

    const chunkingInput = getChunkingInputForSelectedSource();
    if (!chunkingInput) {
      const description = effectiveChunkSource === "enriched text"
        ? "No enriched text is available for chunking."
        : "No parser output is available for chunking.";
      toast({ title: "Chunking Failed", description, variant: "destructive" });
      return null;
    }

    setIsCreatingTask(true);
    setProcessingStatus("");
    // setTaskStatus(null);
    // setTaskMessage(null);

    console.log("=".repeat(80));
    console.log("🧩 createChunkingTask - Starting");
    console.log({ selectedProfileForAnalysis, inputLength: chunkingInput.length });
    console.log("=".repeat(80));

    try {
      abortChunkingPolling();
      const payload = {
        chunking_profile: chunkingProfileName,
        layout_json: chunkingInput,
      };
      logDebugEvent("createChunkingTask request", { chunkingProfile: chunkingProfileName, layoutLength: chunkingInput.length, chunkSource: selectedChunkSource, payload });
      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.CHUNKING_RUNTIME.RUNTIME_CHUNK_JSON);
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
      });
      await logResponseBody("[EvaluationSingleNew] createChunkingTask response body", response);

      if (!response.ok) {
        const errorText = await response.text();
        const message = `Failed to submit chunking task: ${response.status} ${response.statusText}`;
        toast({ title: "Chunking Error", description: `${message}. ${errorText}`.trim(), variant: "destructive" });
        throw new Error(message);
      }

      const data = await response.json();
      const normalizedStatus = typeof data.status === "string" ? data.status.toLowerCase() : "";
      const newTaskId = data.task_id || data.id || data.taskId;

      if (normalizedStatus === "error") {
        toast({ title: "Chunking Error", description: data.message || data.error || "Chunking submission failed.", variant: "destructive" });
        return null;
      }

      if (!newTaskId) {
        const message = "No task ID returned from chunking API.";
        toast({ title: "Chunking Error", description: message, variant: "destructive" });
        throw new Error(message);
      }

      setChunkingTaskId(newTaskId);
      setChunkingTaskStatus(normalizedStatus || "submitted");
      setChunkingTaskMessage(data.message || null);

      if (normalizedStatus === "submitted" || normalizedStatus === "processing") {
        toast({ title: "Chunking Submitted", description: `Chunking task ${newTaskId} submitted successfully.`, variant: "success" });
      }

      return newTaskId;
    } catch (error: any) {
      console.error("Chunking task creation error:", error);
      if (!chunkingTaskStatus) {
        setChunkingTaskStatus("error");
      }
      setChunkingTaskMessage(error?.message ?? "Chunking request failed.");
      return null;
    } finally {
      setIsCreatingTask(false);
    }
  };

  const handleChunkingProcess = async () => {
    console.log("[EvaluationSingleNew] handleChunkingProcess - starting", {
      selectedDatasetFileId,
      selectedParserProfile,
      selectedTextProcessingProfile,
      selectedChunkingProfile,
      selectedChunkSource,
    });
    const newTaskId = await createChunkingTask();
    if (!newTaskId) {
      console.warn("[EvaluationSingleNew] handleChunkingProcess - no chunking task id returned");
      return;
    }

    setHasChunkingRun(true);
    setHasChunkingReprocessOutput(false);
    setIsChunkingOutputSaved(false);
    setIsAnalyzing(true);

    try {
      const finalResult = await pollChunkingStatus(newTaskId);
      console.log("[EvaluationSingleNew] handleChunkingProcess - chunking final result", finalResult);
      const outputText = finalResult ? JSON.stringify(finalResult, null, 2) : "";
      setChunkOutput(outputText);
      setChunkingTaskStatus("success");
      setChunkingTaskMessage(finalResult?.message);
      setHasChunkingReprocessOutput(true);
      toast({ title: "Chunking Completed", description: "Chunking finished successfully.", variant: "success" });
    } catch (error: any) {
      const isAborted = error?.name === "AbortError" || String(error?.message).toLowerCase().includes("cancelled");
      const errorMessage = error?.message || "Chunking failed while polling status.";
      console.error("[EvaluationSingleNew] handleChunkingProcess - error", { newTaskId, errorMessage, isAborted, error });
      if (isAborted) {
        setChunkingTaskStatus(null);
        setChunkingTaskMessage(null);
      } else {
        setChunkingTaskStatus("error");
        setChunkingTaskMessage(errorMessage);
        toast({ title: "Chunking Error", description: errorMessage, variant: "destructive" });
      }
    } finally {
      console.log("[EvaluationSingleNew] handleChunkingProcess - finished", { newTaskId, isAnalyzing: false });
      setIsAnalyzing(false);
    }
  };

  const getOutputPreview = (resultsJson: string): string => {
    if (!resultsJson) return "";
    try {
      const parsed = JSON.parse(resultsJson);
      const candidates = [
        parsed?.result,
        parsed?.output,
        parsed?.chunks,
        parsed?.fullApiResponse?.result,
        parsed?.fullApiResponse?.output,
        parsed?.parser_output ? parsed : null,
        Array.isArray(parsed) ? parsed : null,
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
  if (value === null || value === undefined) return String(value);

  if (typeof value === "string") {
    return (
      <span className="whitespace-pre-wrap break-words">
        {value.replace(/\\n/g, "\n")}
      </span>
    );
  }

  if (typeof value === "object") {
    return (
      <pre className="text-xs whitespace-pre-wrap break-words font-mono">
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }

  return String(value);
};


  const getParserOutputItems = (output: any): any[] | null => {
    const candidates = [
      output?.parser_output,
      output?.output?.parser_output,
      output?.result?.parser_output,
      output?.result?.output?.parser_output,
      output?.output?.output?.parser_output,
      Array.isArray(output) ? output : null,
    ];
    const parserOutput = candidates.find((value) => Array.isArray(value));
    return Array.isArray(parserOutput) ? parserOutput : null;
  };

  const getChunkOutputItems = (output: any): any[] | null => {
    const candidates = [
      output?.chunks,
      output?.result?.chunks,
      output?.output?.chunks,
      output?.result,
      output?.output,
      Array.isArray(output) ? output : null,
    ];
    const chunks = candidates.find((value) => Array.isArray(value));
    return Array.isArray(chunks) ? chunks : null;
  };

  const getTextProcessingItems = (output: any): any[] | null => {
    const parseIfJson = (value: any) => {
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    };

    const parsedOutput = parseIfJson(output);
    const candidates = [
      parsedOutput,
      parsedOutput?.Processed_json,
      parsedOutput?.processed_json,
      parsedOutput?.processed_text,
      parsedOutput?.Processed_text,
      parsedOutput?.result,
      parsedOutput?.output,
      parsedOutput?.content,
      parsedOutput?.result?.output,
      parsedOutput?.output?.result,
    ].map(parseIfJson);

    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== "object") continue;

      const pages = Array.isArray(candidate.pages) ? candidate.pages : null;
      if (pages) {
        const elements = pages.flatMap((page: any, pageIndex: number) =>
          Array.isArray(page?.elements)
            ? page.elements.map((element: any) =>
                element && typeof element === "object"
                  ? {
                      ...element,
                      page:
                        element.page ??
                        page.page ??
                        page.page_number ??
                        pageIndex + 1,
                    }
                  : element,
              )
            : [],
        );
        return elements;
      }

      if (Array.isArray(candidate.elements)) return candidate.elements;
      if (Array.isArray(candidate)) return candidate;
    }

    return null;
  };

  const copyRawJson = async (content: string = testResults || "") => {
    if (!content) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        throw new Error("Clipboard API unavailable");
      }
      setIsCopyingRawJson(true);
      window.setTimeout(() => setIsCopyingRawJson(false), 500);
    } catch (error) {
      const fallback = document.createElement("textarea");
      fallback.value = content;
      fallback.setAttribute("readonly", "");
      fallback.style.position = "fixed";
      fallback.style.left = "-9999px";
      document.body.appendChild(fallback);
      fallback.select();

      try {
        if (!document.execCommand("copy")) {
          throw new Error("Browser copy command failed");
        }
        setIsCopyingRawJson(true);
        window.setTimeout(() => setIsCopyingRawJson(false), 500);
      } catch (fallbackError) {
        console.error("Failed to copy raw JSON:", error, fallbackError);
        toast({ title: "Copy failed", description: "Your browser could not copy the JSON to the clipboard.", variant: "destructive" });
      } finally {
        document.body.removeChild(fallback);
      }
    }
  };

  const renderParserOutput = (
    content: string = testResults || "",
    isTextProcessingOutput = false,
    outputPrefix = isTextProcessingOutput ? "textprocessing-output" : "parser-output",
    isChunkingOutput = false,
  ) => (
    <div className="flex h-full min-h-0 flex-col pt-2">
      <div className="min-h-0 flex-1 relative">
        <div className="absolute top-4 right-8 z-50">
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-border/60 bg-background/80 p-1 shadow-sm backdrop-blur-sm">
              <Button type="button" size="sm" variant={resultView === "table" ? "default" : "ghost"} onClick={() => setResultView("table")} className="h-8 min-h-8 text-[11px] leading-none">Formatted</Button>
              <Button type="button" size="sm" variant={resultView === "json" ? "default" : "ghost"} onClick={() => setResultView("json")} className="h-8 min-h-8 text-[11px] leading-none">Raw JSON</Button>
            </div>
          </div>
        </div>
        <div className="h-full overflow-auto">
        {resultView === "json" ? (
          <div>
            <div className="rounded-xl border bg-gray-900 p-5 shadow-sm">
              <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-green-400">{(() => {
                try {
                  const parsed = JSON.parse(content || "{}");

                  if (isChunkingOutput) {
                    const outputJson = parsed?.result || parsed;
                    const inferredChunks =
                      outputJson?.chunks ||
                      outputJson?.result?.chunks ||
                      outputJson?.output?.chunks ||
                      (Array.isArray(outputJson?.result) ? outputJson.result : null) ||
                      (Array.isArray(outputJson?.output) ? outputJson.output : null) ||
                      (Array.isArray(outputJson) ? outputJson : null) ||
                      null;

                    if (inferredChunks) {
                      return JSON.stringify(inferredChunks, null, 2);
                    }
                  }

                  return JSON.stringify(parsed, null, 2);
                } catch {
                  return content;
                }
              })()}</pre>
            </div>
          </div>
        ) : (() => {
          try {
            const outputPreview = getOutputPreview(content);
            const outputParsed = JSON.parse(outputPreview || content || "{}");
            const items = isChunkingOutput
              ? getChunkOutputItems(outputParsed)
              : isTextProcessingOutput
                ? getTextProcessingItems(outputParsed)
                : getParserOutputItems(outputParsed);

            if (Array.isArray(items) && items.length > 0) {
              return (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
                  <table className="w-full min-w-[680px] border-collapse text-sm">
                    <thead>
                      <tr className="bg-muted/60 text-slate-700">
                        <th className="w-1/3 border border-slate-300 px-4 py-2 text-left text-xs font-semibold">Key</th>
                        <th className="border border-slate-300 px-4 py-2 text-left text-xs font-semibold">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td colSpan={2} className="border border-slate-300 bg-emerald-100 px-4 py-2 text-xs font-semibold text-emerald-800">
                          <FileText className="mr-2 inline h-3.5 w-3.5" />
                          Output Details
                        </td>
                      </tr>
                    </tbody>
                    {items.map((item: any, index: number) => (
                      <tbody key={index}>
                        <tr>
                          <td colSpan={2} className="border border-slate-300 bg-muted px-4 py-2 text-xs font-semibold text-slate-600">
                            <FileText className="mr-2 inline h-3.5 w-3.5" />
                            {isChunkingOutput ? "Chunk Item" : isTextProcessingOutput ? "Text Processing Item" : "Parsed Item"} {index + 1}
                          </td>
                        </tr>
                        {Object.entries(item).map(([key, value]) => (
                          <tr key={key} className="hover:bg-slate-50">
                            <td className="w-1/3 border border-slate-300 bg-slate-50 px-4 py-2 align-top font-medium text-slate-600">{key}</td>
                            <td className="border border-slate-300 px-4 py-2 align-top text-slate-900 break-words">{renderResultValue(value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    ))}
                  </table>
                </div>
              );
            }
            
          } catch {}

          return <pre className="rounded-lg border bg-white p-4 text-xs whitespace-pre-wrap break-words">{content || "No parser output found."}</pre>;
        })()}
         </div>
        {content?.trim() ? (
          <div className="absolute bottom-4 right-8 z-40 flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant={isCopyingRawJson ? "default" : "outline"}
              onClick={() => { void copyRawJson(content); }}
              className={`h-8 min-h-8 rounded-md px-3 text-[11px] font-medium shadow-sm transition-colors ${isCopyingRawJson ? "border-emerald-600 bg-emerald-600 text-white hover:border-emerald-700 hover:bg-emerald-700" : "border-border/60 bg-background hover:bg-accent hover:text-accent-foreground"}`}
            >
              <Copy className="h-3.5 w-3.5" />
              {isCopyingRawJson ? "Copied" : "Copy Raw JSON"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => downloadResultsJson(content, outputPrefix, selectedDatasetFileName)}
              className="h-8 min-h-8 rounded-md border-border/60 bg-background px-3 text-[11px] font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              Download JSON
            </Button>
          </div>
        ) : null}

      </div>
    </div>
  );

  const saveChunkingOutput = async () => {
    const chunkingOutput = (chunkOutput?.trim() || testResults?.trim() || "").trim();
    if (!chunkingOutput || !selectedDatasetFileId) return;
    setIsSavingChunkingOutput(true);
    setIsChunkingOutputSaved(false);
    console.log("[EvaluationSingleNew] saveChunkingOutput - starting", {
      selectedDatasetFileId,
      selectedChunkSource,
      selectedTextProcessingProfile,
      selectedChunkingProfile,
      selectedParserProfile,
    });
    try {
      const selectedParser = parserProfiles.find((p: any) => p.id === selectedParserProfile);
      const selectedTextProc = selectedTextProcessingProfile
        ? textProcessingProfiles.find((p: any) => p.id === selectedTextProcessingProfile)
        : undefined;
      const selectedChunking = profiles.find((p: ChunkingProfile) => p.id === selectedChunkingProfile);
      if (!selectedParser || !selectedChunking) throw new Error("Profile information missing");
      if (selectedTextProcessingProfile && !selectedTextProc) throw new Error("Text processing profile information missing");
      const parsedResults = JSON.parse(chunkingOutput);
      const outputJson = parsedResults.result || parsedResults;
      const inferredChunks =
        Array.isArray(outputJson?.chunks) ? outputJson.chunks :
        Array.isArray(outputJson?.result?.chunks) ? outputJson.result.chunks :
        Array.isArray(outputJson?.output?.chunks) ? outputJson.output.chunks :
        Array.isArray(outputJson?.result) ? outputJson.result :
        Array.isArray(outputJson?.output) ? outputJson.output :
        Array.isArray(outputJson) ? outputJson :
        null;
      const chunkCount = inferredChunks?.length ?? outputJson?.num_chunks ?? outputJson?.chunk_count ?? 0;
      const savePayload: Record<string, unknown> = {
        test_file_id: selectedDatasetFileId,
        parser_profile_name: selectedParser.name,
        chunking_profile_name: selectedChunking.name,
        chunk_count: chunkCount,
        output_json: outputJson,
      };
      if (selectedTextProc && selectedChunkSource === "enriched text") {
        savePayload.textprocessing_profile_name = selectedTextProc.name;
      }
      const saveUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.SAVE_CHUNKING_OUTPUT);
      logDebugEvent("saveChunkingOutput request", {
        url: saveUrl,
        payload: savePayload,
      });
      const response = await fetch(saveUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(savePayload),
      });
      logDebugEvent("saveChunkingOutput response", { url: saveUrl, ok: response.ok, status: response.status });
      await logResponseBody("[EvaluationSingleNew] saveChunkingOutput response body", response);
      if (!response.ok) {
        const errorText = await response.text();
        console.error("[EvaluationSingleNew] saveChunkingOutput - non-ok response", { status: response.status, errorText });
        throw new Error(`Failed to save: ${response.status} ${errorText}`);
      }
      const responseBody = await response.json();
      if (String(responseBody?.status).toLowerCase() !== "success") {
        throw new Error(`Save response status not successful: ${JSON.stringify(responseBody)}`);
      }
      setIsChunkingOutputSaved(true);
      setChunkedFiles((prev) => {
        const normalizedId = String(selectedDatasetFileId);
        if (prev.some((file) => String(file.file_id) === normalizedId)) {
          return prev;
        }
        return [
          ...prev,
          {
            file_id: normalizedId,
            file_name: selectedDatasetFileName || "",
          },
        ];
      });
      setSaveMessage({ type: "success", text: "Results saved successfully." });
      setTimeout(() => setSaveMessage(null), 4000);
    } catch (error) {
      console.error("Error saving results:", error);
      setSaveMessage({ type: "error", text: "Failed to save results. Please try again." });
      setTimeout(() => setSaveMessage(null), 4000);
      throw error;
    } finally {
      setIsSavingChunkingOutput(false);
    }
  };

  const getDownloadFilename = (prefix: string, fileName: string | undefined, extension = "json") => {
    const sanitizedFileName = String(fileName || "unknown-file")
      .trim()
      .toLowerCase()
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/[-_]{2,}/g, "-")
      .replace(/^-+|-+$/g, "");
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    return `${prefix}-${sanitizedFileName}-${timestamp}.${extension}`;
  };

  const downloadResultsJson = (
    content: string = testResults || "",
    prefix: string = "chunking-results",
    fileName: string | undefined = selectedDatasetFileName,
  ) => {
    if (!content) return;
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = getDownloadFilename(prefix, fileName);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };




  const renderTabPlaceholder = (title: string, description: string) => (
    <div className="flex h-full items-center justify-center text-center p-8">
      <div>
        <FileText className="w-16 h-16 mx-auto mb-4 text-gray-400 opacity-50" />
        <p className="text-lg font-medium mb-2">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );

  const renderFormattedJson = (value: string, emptyMessage: string) => {
    if (!value?.trim()) {
      return renderTabPlaceholder("No content available", emptyMessage);
    }

    try {
      const parsed = JSON.parse(value);
      return (
        <div className="h-full overflow-auto rounded-lg border bg-gray-900 p-4">
          <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-green-400">{JSON.stringify(parsed, null, 2)}</pre>
        </div>
      );
    } catch {
      return (
        <div className="h-full overflow-auto rounded-lg border bg-white p-4">
          <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">{value}</pre>
        </div>
      );
    }
  };
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-3 p-3 md:p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
          <IconReport className="h-4 w-4 text-primary" />
          Profile Evaluation
        </h1>
        <p className="text-xs text-muted-foreground">
          Select a dataset and profiles, then step through parsing, enrichment and chunking to evaluate your pipeline.
        </p>
      </div>

      <Card className="rounded-xl border-border/60 bg-white shadow-sm">
        <CardHeader className="border-b border-border/60 px-4 py-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <IconSettings className="h-4 w-4 text-muted-foreground" />
            Pipeline Configuration
          </CardTitle>
          <CardDescription className="text-xs">
            Choose a dataset and the profiles to evaluate at each stage of the pipeline.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-3 md:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <div className="space-y-1.5 min-w-0">
          <Label className="flex items-center gap-2 text-xs font-medium text-gray-700 pb-1">
              Select Dataset
              </Label>
            <Select
              value={selectedDataset}
              onValueChange={(value) => {
                clearActiveTaskState();
                setSelectedDataset(value);
                setActiveRightPanelTab("raw-document");
                setSelectedDatasetFileId("");
                setSelectedDatasetFileName("");
                setPreloadedFile(null);
                setPreloadedFilePreview(null);
                setDatasetTestFiles([]);
                setSelectedDatasetTestFile("");
                setTestDocument("");
                setTestResults("");
                setTextProcessingOutput("");
                setIsParsedFileSelected(false);
                setIsTextProcessedFileSelected(false);
                setIsParserOutputVisible(false);
                setIsParsedOutputExpanded(false);
                setIsProcessedOutputExpanded(false);
                setIsChunkingOutputExpanded(false);
              }}
              disabled={isLoadingDatasets || datasets.length === 0}
            >
              <SelectTrigger className="w-full h-8 min-w-0 overflow-hidden text-xs">
                <SelectValue className="w-full max-w-full truncate" placeholder={isLoadingDatasets ? "Loading datasets..." : datasets.length === 0 ? "No datasets available" : "Select a dataset"} />
              </SelectTrigger>
              <SelectContent className="max-w-[350px]">
                {datasets.length === 0 ? (
                  <SelectItem value="none" disabled>
                    No Dataset Available
                  </SelectItem>
                ) : (
                  datasets.map((dataset) => (
                    <SelectItem key={dataset.id} value={dataset.name}>
                      <div className="flex items-center gap-2 min-w-0">
                        <IconFolder className="w-4 h-4 flex-shrink-0" />
                        {renderDropdownLabel(dataset.name)}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label className="text-xs font-medium text-gray-700 flex items-center gap-2 pb-1">
              <Circle className={`h-3 w-3 ${selectedParserProfile ? "fill-emerald-500 text-emerald-500" : "text-gray-300"}`} />
              Select Parser Profile
            </Label>
            <Select
              value={selectedParserProfile}
              onValueChange={(value) => {
                if (selectedChunkingProfile && activeRightPanelTab === "chunks") {
                  cancelActiveChunkingTask();
                }
                setSelectedParserProfile(value);
                setTestDocument("");
                setTestResults("");
                setTextProcessingOutput("");
                setProcessingStatus("");
                setTaskStatus(null);
                setTaskMessage(null);
                setTaskId(null);
                setIsParserOutputVisible(false);
                setHasParserAttempted(false);
                setIsParserOutputSaved(false);
              }}
              disabled={!selectedDataset || parserProfiles.length === 0}
            >
              <SelectTrigger className="w-full h-8 min-w-0 overflow-hidden text-xs">
                <SelectValue className="w-full max-w-full truncate" placeholder={parserProfiles.length === 0 ? "No profiles available" : "Select a parser"} />
              </SelectTrigger>
              <SelectContent className="max-w-[350px]">
                {parserProfiles.length === 0 ? (
                  <SelectItem value="none" disabled>No Profile available</SelectItem>
                ) : (
                  parserProfiles.map((parser: any) => (
                    <SelectItem key={parser.id} value={parser.id}>
                      <div className="flex items-center gap-2 min-w-0">
                        { ["azure-document-ai","google-document-ai"].includes(parser.type) ? <Cloud className="w-4 h-4 flex-shrink-0" /> : <IconProcess className="w-4 h-4 flex-shrink-0" /> }
                        {renderDropdownLabel(parser.name)}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label className="text-xs font-medium text-gray-700 flex items-center gap-2 pb-1">
              <Circle className={`h-3 w-3 ${selectedTextProcessingProfile ? "fill-blue-500 text-blue-500" : "text-gray-300"}`} />
              Select Text Processing Profile
            </Label>
            <Select
              value={selectedTextProcessingProfile}
              onValueChange={(value) => {
                const preserveParserOutput = activeRightPanelTab === "parsed-text" || (activeRightPanelTab === "enriched-text" && selectedFileIsParsed);
                const stopCurrentTextProcessing = activeRightPanelTab === "enriched-text";
                if (stopCurrentTextProcessing) {
                  cancelActiveTextProcessingTask();
                }
                if (selectedChunkingProfile && activeRightPanelTab === "chunks" && selectedChunkSource === "enriched text") {
                  cancelActiveChunkingTask();
                }
                if (selectedChunkingProfile && !selectedTextProcessingProfile) {
                  cancelActiveChunkingTask();
                  setSelectedChunkSource("parsed text");
                }
                setSelectedTextProcessingProfile(value);
                if (!preserveParserOutput) {
                  setTestDocument("");
                  setTestResults("");
                  setTaskStatus(null);
                  setTaskMessage(null);
                  setTaskId(null);
                  setIsParserOutputVisible(false);
                }
                setTextProcessingOutput("");
                setProcessingStatus("");
                setTextProcessingTaskId(null);
                setTextProcessingTaskStatus(null);
                setTextProcessingTaskMessage(null);
                setTextProcessingProcessStatus("idle");
                setTextProcessingErrorMessage(null);
                setIsProcessingText(false);
                setIsTextProcessingOutputSaved(false);
                setIsSavingTextProcessingOutput(false);
              }}
              disabled={!selectedDataset || !selectedParserProfile || textProcessingProfiles.length === 0}
            >
              <SelectTrigger className="w-full h-8 min-w-0 overflow-hidden text-xs">
                <SelectValue className="w-full max-w-full truncate" placeholder={textProcessingProfiles.length === 0 ? 
                  "No profiles available" : "Select a profile"} />
              </SelectTrigger>
              <SelectContent className="max-w-[350px]">
                {textProcessingProfiles.length === 0 ? (
                  <SelectItem value="none" disabled>No Profile Available</SelectItem>
                ) : (
                  textProcessingProfiles.map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      <div className="flex items-center gap-2 min-w-0">
                        <IconRefresh className="w-4 h-4 flex-shrink-0" />
                        {renderDropdownLabel(profile.name)}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label className="text-xs font-medium text-gray-700 flex items-center gap-2 pb-1">
              <Circle className={`h-3 w-3 ${selectedChunkingProfile ? "fill-violet-500 text-violet-500" : "text-gray-300"}`} />
              Select Chunking Profile
            </Label>
            <Select
              value={selectedChunkingProfile}
              onValueChange={(value) => {
                cancelActiveChunkingTask();
                setSelectedChunkingProfile(value);
                const selectedProfile = profiles.find((p) => p.id === value || p.name === value);
                if (selectedProfile) {
                  setSelectedProfileForAnalysis(selectedProfile.name);
                }
                if (selectedTextProcessingProfile) {
                  setSelectedChunkSource("enriched text");
                }
                setProcessingStatus("");
              }}
              disabled={!selectedDataset || !selectedParserProfile || profiles.length === 0}
            >
              <SelectTrigger className="w-full h-8 min-w-0 overflow-hidden text-xs">
                <SelectValue className="w-full max-w-full truncate" placeholder={profiles.length === 0 ? "No profiles available" : "Select a profile"} />
              </SelectTrigger>
              <SelectContent className="max-w-[350px]">
                {profiles.length === 0 ? (
                  <SelectItem value="none" disabled>No Profile Available</SelectItem>
                ) : (
                  profiles.map((profile: ChunkingProfile) => (
                    <SelectItem key={profile.id} value={profile.id || profile.name}>
                      <div className="flex items-center gap-2 min-w-0">
                        <IconChunk className="w-4 h-4 flex-shrink-0" />
                        {renderDropdownLabel(profile.name)}
                      </div>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {selectedChunkingProfile ? (
            <div className="space-y-1.5 min-w-0">
              <Label className="text-xs font-medium text-gray-700 flex items-center gap-2 pb-1">
                <Circle className="h-3 w-3 fill-violet-500 text-violet-500" />
                Select Chunking Source
              </Label>
              <Select
                value={selectedTextProcessingProfile ? selectedChunkSource : "parsed text"}
                onValueChange={(value) => {
                  if (selectedTextProcessingProfile) {
                    if (value !== selectedChunkSource) {
                      cancelActiveChunkingTask();
                    }
                    setSelectedChunkSource(value as "enriched text" | "parsed text");
                  }
                }}
                disabled={!selectedTextProcessingProfile}
              >
                <SelectTrigger className="w-full h-8 min-w-0 overflow-hidden text-xs">
                  <SelectValue className="w-full max-w-full truncate" placeholder="Select a chunking source" />
                </SelectTrigger>
                <SelectContent className="max-w-[350px]">
                  {selectedTextProcessingProfile ? (
                    <>
                      <SelectItem value="enriched text">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconRefresh className="w-4 h-4 flex-shrink-0" />
                          {renderDropdownLabel("Enriched Text")}
                        </div>
                      </SelectItem>
                      <SelectItem value="parsed text">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconProcess className="w-4 h-4 flex-shrink-0" />
                          {renderDropdownLabel("Parsed Text")}
                        </div>
                      </SelectItem>
                    </>
                  ) : (
                    <SelectItem value="parsed text">
                      <div className="flex items-center gap-2 min-w-0">
                        <IconProcess className="w-4 h-4 flex-shrink-0" />
                        {renderDropdownLabel("Parsed Text")}
                      </div>
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        </CardContent>
      </Card>

      <div className={`grid grid-cols-1 gap-4 ${isFilesPanelCollapsed ? "lg:grid-cols-[48px_minmax(0,1fr)]" : "lg:grid-cols-[320px_minmax(0,1fr)]"} lg:h-[calc(100vh-215px)] lg:min-h-[480px] lg:overflow-hidden`}>
        <div className="flex flex-col min-h-0 min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm max-h-[340px] lg:max-h-none lg:h-full">
          <div className={`flex items-center border-b border-border/60 bg-muted/30 py-2.5 ${isFilesPanelCollapsed ? "justify-center px-1" : "justify-between px-3"}`}>
            {!isFilesPanelCollapsed && <span className="text-xs font-medium text-gray-700">Files ({datasetTestFiles.length})</span>}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              onClick={() => setIsFilesPanelCollapsed((collapsed) => !collapsed)}
              aria-label={isFilesPanelCollapsed ? "Expand files panel" : "Collapse files panel"}
              title={isFilesPanelCollapsed ? "Expand files panel" : "Collapse files panel"}
            >
              {isFilesPanelCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </Button>
          </div>
          {!isFilesPanelCollapsed && <div className="flex-1 overflow-y-auto overflow-x-hidden p-2.5 scrollbar-thin scrollbar-thumb-gray-300/50 scrollbar-track-transparent">
            {!selectedDataset ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-muted-foreground">
<div>
                      <FileText className="w-14 h-14 mx-auto mb-4 text-gray-400 opacity-50" />
                      <p className="text-lg font-medium mb-2">No dataset selected</p>
                      <p className="text-sm text-muted-foreground">Select a dataset to view all the available files.</p>
                    </div>              </div>
            ) : isLoadingDatasetTestFiles ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : datasetTestFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-muted-foreground">
                No files available for this dataset.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-3">
                {datasetTestFiles.map((file) => {
                  const isParsedBadgeVisible = parsedFileIds.has(String(file.file_id));
                  const isTextProcessedBadgeVisible =
                    !!selectedTextProcessingProfile &&
                    (textProcessedFileIds.has(String(file.file_id)) || savedTextProcessingFileIds.includes(String(file.file_id)));
                  const isChunkedBadgeVisible = chunkedFileIds.has(String(file.file_id));
                  const isSelectedFile = selectedDatasetFileId === file.file_id;
                  return (
                    <button
                      key={file.file_id}
                      type="button"
                      disabled={isSelectedFile}
                      className={`relative group aspect-square rounded-xl border overflow-hidden transition-all shadow-sm ${isSelectedFile ? "ring-2 ring-blue-500/70 border-blue-500 bg-blue-50 shadow-blue-100 cursor-not-allowed" : "border-gray-10 hover:shadow-md hover:border-blue-300 hover:bg-slate-50"}`}
                      onClick={() => {
                        if (isSelectedFile) return;
                        clearActiveTaskState();
                        if (
                          activeRightPanelTab === "parsed-text" ||
                          activeRightPanelTab === "enriched-text" ||
                          activeRightPanelTab === "chunks"
                        ) {
                          setActiveRightPanelTab("raw-document");
                        }
                        setSelectedDatasetTestFile(file.file_id);
                        setSelectedDatasetFileId(file.file_id);
                        setSelectedDatasetFileName(file.file_name);
                        setHasParserAttempted(false);
                        setIsParserOutputSaved(false);
                        setIsParsedFileSelected(parsedFileIds.has(String(file.file_id)));
                        setIsTextProcessedFileSelected(false);
                        setTaskId(null);
                        setTaskStatus(null);
                        setTaskMessage(null);
                        setIsParserOutputVisible(false);
                        setIsParsedOutputExpanded(true);
                        setIsProcessedOutputExpanded(false);
                        setIsChunkingOutputExpanded(false);
                        setTestDocument("");
                        setTestResults("");
                        setParseProcessStatus("idle");
                        setProcessErrorMessage(null);
                        setTextProcessingOutput("");
                        setTextProcessingTaskId(null);
                        setTextProcessingTaskStatus(null);
                        setTextProcessingTaskMessage(null);
                        setTextProcessingProcessStatus("idle");
                        setTextProcessingErrorMessage(null);
                        setIsProcessingText(false);
                        setIsSavingTextProcessingOutput(false);
                        setIsTextProcessingOutputSaved(false);
                        setIsCreatingTask(false);
                        setIsAnalyzing(false);
                        setChunkOutput("");
                        setHasChunkingRun(false);
                        loadParsedFilePreview(file.file_id, file.file_name, file.thumbnail);
                      }}
                    >
                      {file.thumbnail ? (
                        <img src={file.thumbnail.startsWith("data:") ? file.thumbnail : file.thumbnail.startsWith("http") ? file.thumbnail : `data:image/png;base64,${file.thumbnail}`} alt={file.file_name} className="w-full h-full object-cover border border-gray-400 object-top" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gray-100">
                          <FileText className="w-8 h-8 text-gray-400" />
                        </div>
                      )}
                      {isParsedBadgeVisible && isTextProcessedBadgeVisible && isChunkedBadgeVisible && (
                        <>
                          <Circle className="absolute top-2 right-12 h-3 w-3 fill-emerald-500 text-emerald-500" aria-label="Parsed file" />
                          <Circle className="absolute top-2 right-7 h-3 w-3 fill-blue-500 text-blue-500" aria-label="Text processed file" />
                          <Circle className="absolute top-2 right-2 h-3 w-3 fill-violet-500 text-violet-500" aria-label="Chunked file" />
                        </>
                      )}
                      {isParsedBadgeVisible && !isTextProcessedBadgeVisible && isChunkedBadgeVisible && (
                        <>
                          <Circle className="absolute top-2 right-7 h-3 w-3 fill-emerald-500 text-emerald-500" aria-label="Parsed file" />
                          <Circle className="absolute top-2 right-2 h-3 w-3 fill-violet-500 text-violet-500" aria-label="Chunked file" />
                        </>
                      )}
                      {isParsedBadgeVisible && isTextProcessedBadgeVisible && !isChunkedBadgeVisible && (
                        <>
                          <Circle className="absolute top-2 right-7 h-3 w-3 fill-emerald-500 text-emerald-500" aria-label="Parsed file" />
                          <Circle className="absolute top-2 right-2 h-3 w-3 fill-blue-500 text-blue-500" aria-label="Text processed file" />
                        </>
                      )}
                      {!isTextProcessedBadgeVisible && !isChunkedBadgeVisible && isParsedBadgeVisible && (
                        <Circle className="absolute top-2 right-2 h-3 w-3 fill-emerald-500 text-emerald-500" aria-label="Parsed file" />
                      )}
                      
                      
                      <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-[10px] p-1 truncate">{file.file_name}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>}
        </div>

        <div className="h-[70vh] min-h-[480px] min-w-0 overflow-hidden lg:h-full lg:min-h-0">
          <Card className="flex flex-col h-full min-h-0 overflow-hidden rounded-xl border-border/60 p-0">
            <CardHeader className="flex-shrink-0 p-0">
              <Tabs value={activeRightPanelTab} onValueChange={(value) => setActiveRightPanelTab(value as RightPanelTabValue)} className="w-full">
                <TabsList className="flex w-full flex-wrap gap-1 rounded-none border-b border-border/60 bg-muted/40 px-2 py-1">
                  <TabsTrigger value="raw-document" className="flex-1 min-w-[130px] rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm">
                    <div className="flex items-center justify-center gap-2">
                      <FileText className="h-4 w-4" />
                      Raw Document
                    </div>
                  </TabsTrigger>
                  {selectedParserProfile ? (
                    <TabsTrigger value="parsed-text" className="flex-1 min-w-[130px] rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm">
                      <div className="flex items-center justify-center gap-2">
                        <IconProcess className="h-4 w-4" />
                        Parsed Text
                      </div>
                    </TabsTrigger>
                  ) : null}
                  {selectedTextProcessingProfile ? (
                    <TabsTrigger value="enriched-text" className="flex-1 min-w-[130px] rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm">
                      <div className="flex items-center justify-center gap-2">
                        <IconRefresh className="h-4 w-4" />
                        Enriched Text
                      </div>
                    </TabsTrigger>
                  ) : null}
                  {selectedChunkingProfile ? (
                    <TabsTrigger value="chunks" className="flex-1 min-w-[130px] rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm">
                      <div className="flex items-center justify-center gap-2">
                        <IconChunk className="h-4 w-4" />
                        Chunks
                      </div>
                    </TabsTrigger>
                  ) : null}
                </TabsList>
              </Tabs>
              <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                {selectedDatasetFileName && (
                  <>
                    <div
                      className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      title="Selected file"
                    >
                      <span className="font-medium">File:</span>{" "}
                      <span className="font-mono max-w-[200px] truncate">{selectedDatasetFileName}</span>
                    </div>
                    {activeRightPanelTab === "raw-document" && selectedFileIsParsed && (
                      <Badge
                        variant="secondary"
                        className="text-[12px] px-1.5 py-0.5 bg-emerald-100 text-emerald-700 border-emerald-200"
                      >
                        <Circle className="mr-1 h-2 w-2 fill-emerald-500 text-emerald-500" aria-label="Parsed file" />
                        <span className="font-medium">Parsed</span>
                      </Badge>
                    )}
                    {activeRightPanelTab === "raw-document" && selectedFileIsTextProcessed && (
                      <Badge
                        variant="secondary"
                        className="text-[12px] px-1.5 py-0.5 bg-blue-100 text-blue-700 border-blue-200"
                      >
                        <Circle className="mr-1 h-2 w-2 fill-blue-500 text-blue-500" aria-label="Text processed file" />
                        <span className="font-medium">Text Processed</span>
                      </Badge>
                    )}
                    {activeRightPanelTab === "raw-document" && selectedFileIsChunked && (
                      <Badge
                        variant="secondary"
                        className="text-[12px] px-1.5 py-0.5 bg-violet-100 text-violet-700 border-violet-200"
                      >
                        <Circle className="mr-1 h-2 w-2 fill-violet-500 text-violet-500" aria-label="Chunked file" />
                        <span className="font-medium">Chunked</span>
                      </Badge>
                    )}
                    {parseProcessStatus === "error" && processErrorMessage && (
                      <div className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-red-700">
                        {processErrorMessage}
                      </div>
                    )}
                  </>
                )}
                {activeRightPanelTab === "parsed-text" && taskId && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs text-green-700">
                    <span className="font-medium">Task ID:</span> <span className="font-mono">{taskId}</span>
                  </div>
                )}
                {activeRightPanelTab === "parsed-text" && (taskStatus || taskMessage) && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-700">
                    <span className="font-medium">Status:</span> <span className="font-mono">{taskStatus || "Unknown"}</span>
                    {taskMessage ? ` - ${taskMessage}` : ""}
                  </div>
                )}
                {activeRightPanelTab === "parsed-text" && !isParsePending && (selectedFileIsParsed || testResults?.trim() || testDocument?.trim()) && renderParseButton("ml-auto")}
                {activeRightPanelTab === "enriched-text" && textProcessingTaskId && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs text-green-700">
                    <span className="font-medium">Task ID:</span> <span className="font-mono">{textProcessingTaskId}</span>
                  </div>
                )}
                {activeRightPanelTab === "enriched-text" && (textProcessingTaskStatus || textProcessingTaskMessage) && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-700">
                    <span className="font-medium">Status:</span> <span className="font-mono">{textProcessingTaskStatus || "Unknown"}</span>
                    {textProcessingTaskMessage ? ` - ${textProcessingTaskMessage}` : ""}
                  </div>
                )}
                {activeRightPanelTab === "enriched-text" && !isProcessingText && textProcessingOutput?.trim() && renderTextProcessingButton("ml-auto")}
                {activeRightPanelTab === "chunks" && selectedDatasetFileName && chunkingTaskId && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs text-green-700">
                    <span className="font-medium">Task ID:</span> <span className="font-mono">{chunkingTaskId}</span>
                  </div>
                )}
                {activeRightPanelTab === "chunks" && (chunkingTaskStatus || chunkingTaskMessage) && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-700">
                    <span className="font-medium">Status:</span> <span className="font-mono">{chunkingTaskStatus || "Unknown"}</span>
                    {chunkingTaskMessage ? ` - ${chunkingTaskMessage}` : ""}
                  </div>
                )}
                {activeRightPanelTab === "chunks" && chunkOutput?.trim() && !isChunkingInProgress && (
                  <div className="ml-auto flex items-center gap-2">
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => { void handleChunkingProcess(); }}
                      disabled={isCreatingTask || isAnalyzing}
                      className="rounded-lg px-4 text-sm shadow-sm"
                    >
                      <IconSettings className="mr-2 h-4 w-4" />
                      Reprocess
                    </Button>
                    {hasChunkingReprocessOutput && (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => { void saveChunkingOutput(); }}
                        disabled={isSavingChunkingOutput || isChunkingOutputSaved || isChunkSaveDisabledBecauseParserNotSaved || isChunkSaveDisabledBecauseTextProcessingNotSaved}
                        title={isChunkSaveDisabledBecauseParserNotSaved ? "Save parsed output first in the Parsed Text tab." : isChunkSaveDisabledBecauseTextProcessingNotSaved ? "Save enriched text output first in the Enriched Text tab." : undefined}
                        className={`text-sm px-4 py-2 rounded-lg border transition-colors ${isChunkingOutputSaved ? "bg-emerald-600 border-emerald-600 text-white cursor-default hover:bg-emerald-600" : "bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200"}`}
                      >
                        <Save className="mr-2 h-4 w-4" />
                        {isSavingChunkingOutput ? "Saving..." : isChunkingOutputSaved ? "Saved" : "Save"}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="flex-1 px-4 min-h-0 overflow-auto scrollbar-thin scrollbar-thumb-gray-300/50 scrollbar-track-transparent">
              {activeRightPanelTab === "raw-document" && (
                isLoadingPreloadedFile ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                    <span className="ml-3">Loading file preview...</span>
                  </div>
                ) : preloadedFilePreview ? (
                  <DocumentViewer file={preloadedFile} filePreview={preloadedFilePreview} preloadedFileName={selectedDatasetFileName} />
                ) : (
                  renderTabPlaceholder("No document selected", "Select a file from the file list to preview.")
                )
              )}
              {activeRightPanelTab === "parsed-text" && (
                <div className="relative h-full min-h-0">
                  {isParsePending ? (
                    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                      <Loader2 className="w-10 h-10 animate-spin text-slate-500" />
                      <p className="mt-4 text-lg font-semibold text-slate-900">Processing...</p>
                    </div>
                  ) : (testResults?.trim() || testDocument?.trim()) ? (
                    <div className="h-full min-h-0">
                      {renderParserOutput(testResults?.trim() ? testResults : testDocument)}
                    </div>
                  ) : (
                    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                      <FileText className="h-12 w-12 text-slate-400" />
                      <div>
                        <p className="text-lg font-semibold text-slate-900">No parsed text</p>
                        <p className="mt-1 text-sm text-slate-600">Select a file and press Process button to create parsed output.</p>
                      </div>
                      {renderParseButton()}
                    </div>
                  )}
                </div>
              )}
              {activeRightPanelTab === "enriched-text" && (
                isProcessingText ? (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                    <Loader2 className="w-10 h-10 animate-spin text-slate-500" />
                    <p className="mt-4 text-lg font-semibold text-slate-900">Processing...</p>
                  </div>
                ) : textProcessingOutput?.trim() ? (
                  <div className="relative h-full min-h-0">
                    {renderParserOutput(textProcessingOutput, true)}
                  </div>
                ) : (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                    <FileText className="h-12 w-12 text-slate-400" />
                    <div>
                      <p className="text-lg font-semibold text-slate-900">No enriched text</p>
                      <p className="mt-1 text-sm text-slate-600">Parse the file and press Process button to create text processing output.</p>
                    </div>
                    {renderTextProcessingButton()}
                  </div>
                )
              )}
              {activeRightPanelTab === "chunks" && (
                isLoadingPreloadedFile ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    <span className="ml-3">Loading chunk output...</span>
                  </div>
                ) : isCreatingTask || isAnalyzing ? (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                    <Loader2 className="w-10 h-10 animate-spin text-slate-500" />
                    <p className="mt-4 text-lg font-semibold text-slate-900">Processing...</p>
                  </div>
                ) : chunkOutput?.trim() ? (
                  <div className="relative h-full min-h-0">
                    {renderParserOutput(chunkOutput, false, "chunking-output", true)}
                  </div>
                ) : (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                    <FileText className="h-12 w-12 text-slate-400" />
                    <div>
                      <p className="text-lg font-semibold text-slate-900">No chunks</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {selectedTextProcessingProfile && selectedChunkSource === "enriched text"
                          ? "Perform text processing and press Process button to create chunking output."
                          : "Parse the file and press Process button to create chunking output."}
                      </p>
                    </div>
                    {selectedTextProcessingProfile
                      && selectedChunkSource === "enriched text"
                      && !selectedFileIsChunked
                      && (selectedFileIsTextProcessed || hasAvailableTextProcessingOutput) ? (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => { void handleChunkingProcess(); }}
                        disabled={isCreatingTask || isAnalyzing}
                        className="rounded-lg px-4 text-sm shadow-sm"
                      >
                        {isCreatingTask || isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <IconSettings className="mr-2 h-4 w-4" />}
                        Process
                      </Button>
                    ) : null}
                    {selectedTextProcessingProfile
                      && selectedChunkSource === "parsed text"
                      && (selectedFileIsParsed || hasAvailableParserOutput)
                      && !selectedFileIsChunked ? (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => { void handleChunkingProcess(); }}
                        disabled={isCreatingTask || isAnalyzing}
                        className="rounded-lg px-4 text-sm shadow-sm"
                      >
                        {isCreatingTask || isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <IconSettings className="mr-2 h-4 w-4" />}
                        Process
                      </Button>
                    ) : null}
                    {!selectedTextProcessingProfile
                      && (selectedFileIsParsed || hasAvailableParserOutput)
                      && !selectedFileIsChunked ? (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => { void handleChunkingProcess(); }}
                        disabled={isCreatingTask || isAnalyzing}
                        className="rounded-lg px-4 text-sm shadow-sm"
                      >
                        {isCreatingTask || isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <IconSettings className="mr-2 h-4 w-4" />}
                        Process
                      </Button>
                    ) : null}
                  </div>
                )
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      
    </div>
  );
}
