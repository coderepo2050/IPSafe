import { useState, useCallback, useRef, DragEvent, createContext, useContext } from "react";
import { useLocation } from "wouter";
import ReactFlow, {
  Node,
  Edge,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  Controls,
  Background,
  Handle,
  Position,
  ReactFlowProvider,
  MiniMap,
  NodeProps,
  useReactFlow,
} from "reactflow";
import "reactflow/dist/style.css";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Save,
  Play,
  Search,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  ArrowLeft,
  MoreHorizontal,
  Trash2,
  Copy,
  Download,
  Minimize2,
  FileText,
  Type,
  Layers,
  Share2,
} from "lucide-react";

// Context for profile data
interface ProfileContextType {
  importProfiles: any[];
  parserProfiles: any[];
  textProcessingProfiles: any[];
  chunkingProfiles: any[];
  embeddingProfiles: any[];
  exportProfiles: any[];
  updateNodeData: (nodeId: string, data: any) => void;
}

interface UnstructuredFlowContextType {
  updateUnstructuredNodeData: (nodeId: string, newData: any) => void;
  toggleUnstructuredNodeDisabled: (nodeId: string) => void;
  deleteUnstructuredNode: (nodeId: string) => void;
}

type UnstructuredProfileType = "import" | "parser" | "Textprocessing" | "Chunking" | "Embedding" | "Export";

type UnstructuredProfile = {
  id: string;
  name: string;
  description?: string;
  type: UnstructuredProfileType;
  config?: Record<string, any>;
};

type UnstructuredNodeData = {
  label: string;
  stepType: UnstructuredProfileType;
  profileId?: string;
  profileName?: string;
  accent?: string;
  subTitle?: string;
  isDisabled?: boolean;
  agentMode?: boolean;
};

const getDefaultCreateConfig = (type: UnstructuredProfileType): Record<string, any> => {
  switch (type) {
    case "import":
      return { source: "local", path: "C:/docs/sample.pdf", recursive: false };
    case "parser":
      return {
        parserType: "unstructured",
        apiKey: "",
        apiUrl: "https://api.unstructured.io",
        strategy: "auto",
        chunking: false,
        chunkSize: 1000,
        enableHiRes: false,
        enablePdf: true,
      };
    case "Textprocessing":
      return { language: "en", operations: "normalize, trim", removeEmptyLines: true };
    case "Chunking":
      return { chunkSize: 1000, overlap: 200, strategy: "fixed" };
    case "Embedding":
      return { model: "text-embedding-3-small", dimensions: 1536, batchSize: 64 };
    case "Export":
      return { destination: "pinecone", index: "context-craft", namespace: "default" };
    default:
      return {};
  }
};

const getMockProfileConfig = (type: UnstructuredProfileType, profileId: string): Record<string, any> => {
  const cfg = getDefaultCreateConfig(type);
  if (type === "import") {
    if (profileId.includes("s3")) return { ...cfg, source: "s3", bucket: "demo-bucket", prefix: "inbox/" };
    if (profileId.includes("azure")) return { ...cfg, source: "azure-blob", container: "documents", prefix: "" };
    return cfg;
  }
  if (type === "parser") {
    if (profileId.includes("azure")) {
      return {
        parserType: "azure-ai",
        endpoint: "https://demo-resource.cognitiveservices.azure.com/",
        apiKey: "********",
        modelType: "prebuilt-document",
        enableTables: true,
        enableForms: true,
        confidence: 0.8,
      };
    }
    if (profileId.includes("tesseract")) {
      return {
        parserType: "tesseract",
        language: "eng",
        oem: 3,
        psm: 6,
        confidence: 0.6,
        whitelist: "",
        blacklist: "",
      };
    }
    return {
      parserType: "unstructured",
      apiKey: "",
      apiUrl: "https://api.unstructured.io",
      strategy: "auto",
      chunking: false,
      chunkSize: 1000,
      enableHiRes: false,
      enablePdf: true,
    };
  }
  if (type === "Export") {
    if (profileId.includes("qdrant")) return { ...cfg, destination: "qdrant", collection: "documents" };
    if (profileId.includes("chroma")) return { ...cfg, destination: "chroma", collection: "embeddings" };
    return cfg;
  }
  return cfg;
};

const coerceProfile = (type: UnstructuredProfileType, p: any): UnstructuredProfile => {
  const id = (p?.id ?? "").toString();
  const name = p?.name || p?.profile_name || "";
  const description = p?.description || "";
  return {
    id,
    name,
    description,
    type,
    config: p?.config,
  };
};

const unstructuredStepMeta: Record<UnstructuredProfileType, { bg: string; border: string; iconColor: string; edge: string; icon: any }> = {
  import: {
    bg: "bg-amber-50/70 dark:bg-amber-900/10",
    border: "border-amber-200 dark:border-amber-800",
    iconColor: "text-amber-600 dark:text-amber-400",
    edge: "#f59e0b",
    icon: FolderOpen,
  },
  parser: {
    bg: "bg-indigo-50/70 dark:bg-indigo-900/10",
    border: "border-indigo-200 dark:border-indigo-800",
    iconColor: "text-indigo-600 dark:text-indigo-400",
    edge: "#6366f1",
    icon: FileText,
  },
  Textprocessing: {
    bg: "bg-fuchsia-50/70 dark:bg-fuchsia-900/10",
    border: "border-fuchsia-200 dark:border-fuchsia-800",
    iconColor: "text-fuchsia-600 dark:text-fuchsia-400",
    edge: "#a855f7",
    icon: Type,
  },
  Chunking: {
    bg: "bg-emerald-50/70 dark:bg-emerald-900/10",
    border: "border-emerald-200 dark:border-emerald-800",
    iconColor: "text-emerald-600 dark:text-emerald-400",
    edge: "#10b981",
    icon: Layers,
  },
  Embedding: {
    bg: "bg-orange-50/70 dark:bg-orange-900/10",
    border: "border-orange-200 dark:border-orange-800",
    iconColor: "text-orange-600 dark:text-orange-400",
    edge: "#f97316",
    icon: Share2,
  },
  Export: {
    bg: "bg-teal-50/70 dark:bg-teal-900/10",
    border: "border-teal-200 dark:border-teal-800",
    iconColor: "text-teal-600 dark:text-teal-400",
    edge: "#14b8a6",
    icon: Download,
  },
};

const unstructuredMockProfiles: Record<UnstructuredProfileType, UnstructuredProfile[]> = {
  import: [
    { id: "mock-import-local", name: "Local File Import", description: "Upload or select a local file", type: "import" },
    { id: "mock-import-s3", name: "S3 Bucket Import", description: "Read PDFs from an S3 bucket", type: "import" },
    { id: "mock-import-azure", name: "Azure Blob Import", description: "Fetch documents from Azure Blob", type: "import" },
  ],
  parser: [
    { id: "mock-parser-unstructured", name: "Unstructured Parser", description: "Partition + extract to markdown", type: "parser" },
    { id: "mock-parser-azure", name: "Azure AI Document Intelligence", description: "High fidelity OCR + layout", type: "parser" },
    { id: "mock-parser-tesseract", name: "Tesseract OCR", description: "Local OCR for images", type: "parser" },
  ],
  Textprocessing: [
    { id: "mock-tp-1", name: "Normalize + Clean", description: "Trim, normalize whitespace, remove noise", type: "Textprocessing" },
    { id: "mock-tp-2", name: "PII Redaction", description: "Mask emails, phones, identifiers", type: "Textprocessing" },
    { id: "mock-tp-3", name: "Language Cleanup", description: "Fix common OCR errors", type: "Textprocessing" },
  ],
  Chunking: [
    { id: "mock-chunk-1", name: "Standard 1000 Tokens", description: "1000 tokens, 200 overlap", type: "Chunking" },
    { id: "mock-chunk-2", name: "Semantic Chunking", description: "Chunk by headings and semantics", type: "Chunking" },
    { id: "mock-chunk-3", name: "Small Chunks 512", description: "512 tokens, 100 overlap", type: "Chunking" },
  ],
  Embedding: [
    { id: "mock-emb-1", name: "OpenAI text-embedding-3-small", description: "Fast general embedding", type: "Embedding" },
    { id: "mock-emb-2", name: "OpenAI text-embedding-3-large", description: "High quality embedding", type: "Embedding" },
    { id: "mock-emb-3", name: "Azure OpenAI Embeddings", description: "Enterprise deployment", type: "Embedding" },
  ],
  Export: [
    { id: "mock-exp-1", name: "Pinecone Vector Store", description: "Write vectors to Pinecone", type: "Export" },
    { id: "mock-exp-qdrant", name: "Qdrant Export", description: "Persist embeddings to Qdrant", type: "Export" },
    { id: "mock-exp-chroma", name: "ChromaDB Export", description: "Local dev vector store", type: "Export" },
  ],
};

const normalizeProfilesResponse = (data: any): any[] => {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object" && Array.isArray((data as any).profiles)) return (data as any).profiles;
  return [];
};

const ProfileContext = createContext<ProfileContextType | null>(null);
const UnstructuredFlowContext = createContext<UnstructuredFlowContextType | null>(null);

// Context Craft Node Component with inline collapsible properties
const ContextCraftNode = ({ data, selected, id }: NodeProps) => {
  const [isExpanded, setIsExpanded] = useState(data.isExpanded ?? true);
  const { toast } = useToast();
  const reactFlowInstance = useReactFlow();
  const profileContext = useContext(ProfileContext);
  
  if (!profileContext) {
    return null;
  }
  
  const {
    importProfiles,
    parserProfiles,
    textProcessingProfiles,
    chunkingProfiles,
    embeddingProfiles,
    exportProfiles,
    updateNodeData,
  } = profileContext;

  const handleDeleteNode = () => {
    const nodes = reactFlowInstance.getNodes();
    const edges = reactFlowInstance.getEdges();
    
    reactFlowInstance.setNodes(nodes.filter((node) => node.id !== id));
    reactFlowInstance.setEdges(edges.filter((edge) => edge.source !== id && edge.target !== id));
    
    toast({
      title: "Node deleted",
      description: `${data.label} has been removed from the pipeline`,
    });
  };

  const handleDuplicateNode = () => {
    const nodes = reactFlowInstance.getNodes();
    const currentNode = nodes.find((node) => node.id === id);
    
    if (currentNode) {
      const newNode = {
        ...currentNode,
        id: `${currentNode.id}-copy-${Date.now()}`,
        position: {
          x: currentNode.position.x + 50,
          y: currentNode.position.y + 50,
        },
        data: { ...currentNode.data },
      };
      
      reactFlowInstance.setNodes([...nodes, newNode]);
      
      toast({
        title: "Node duplicated",
        description: `${data.label} has been duplicated`,
      });
    }
  };

  const handleMinimize = () => {
    setIsExpanded(!isExpanded);
  };
  
  const getNodeIcon = (type: string) => {
    const icons: Record<string, string> = {
      import: "📁",
      parser: "📄",
      textProcessing: "✏️",
      chunking: "📚",
      embedding: "🔗",
      export: "💾",
    };
    return icons[type] || "⚙️";
  };

  const getNodeGradient = (type: string) => {
    const gradients: Record<string, string> = {
      import: "from-amber-500 to-orange-500",
      parser: "from-blue-500 to-indigo-500",
      textProcessing: "from-purple-500 to-pink-500",
      chunking: "from-green-500 to-emerald-500",
      embedding: "from-orange-500 to-red-500",
      export: "from-emerald-500 to-teal-500",
    };
    return gradients[type] || "from-gray-500 to-slate-500";
  };

  const renderNodeContent = () => {
    switch (data.type) {
      case "import":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Import Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select import profile" />
                </SelectTrigger>
                <SelectContent>
                  {(importProfiles.length > 0 ? importProfiles : [
                    { id: 1, name: "Production S3 Import", type: "S3", status: "Active" },
                    { id: 2, name: "Development S3", type: "S3", status: "Active" },
                    { id: 3, name: "Azure Blob Import", type: "Azure", status: "Active" },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Source Type</Label>
              <Input
                value={data.configuration?.sourceType || "S3"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Status</Label>
              <Badge variant="secondary" className="text-xs">
                {data.configuration?.status || "Active"}
              </Badge>
            </div>
            <div className="mt-3 pt-3 border-t flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Data Output</span>
              <div className="w-2 h-2 rounded-full bg-green-500" />
            </div>
          </>
        );
      
      case "parser":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Parser Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select parser profile" />
                </SelectTrigger>
                <SelectContent>
                  {(parserProfiles.length > 0 ? parserProfiles : [
                    { id: 1, name: "Azure AI Document Intelligence", type: "Azure AI", outputFormat: "markdown" },
                    { id: 2, name: "Google Vision OCR", type: "Google Vision", outputFormat: "json" },
                    { id: 3, name: "Unstructured.io Parser", type: "Unstructured", outputFormat: "markdown" },
                    { id: 4, name: "Tesseract OCR", type: "Tesseract", outputFormat: "text" },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Parser Type</Label>
              <Input
                value={data.configuration?.parserType || "Azure AI"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Output Format</Label>
              <Select defaultValue={data.configuration?.outputFormat || "markdown"}>
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="markdown">Markdown</SelectItem>
                  <SelectItem value="json">JSON</SelectItem>
                  <SelectItem value="text">Plain Text</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="mt-3 pt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Input Data</span>
                <div className="w-2 h-2 rounded-full bg-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Parsed Output</span>
                <div className="w-2 h-2 rounded-full bg-green-500" />
              </div>
            </div>
          </>
        );
      
      case "textProcessing":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Text Processing Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select profile" />
                </SelectTrigger>
                <SelectContent>
                  {(textProcessingProfiles.length > 0 ? textProcessingProfiles : [
                    { id: 1, name: "Standard Text Cleaner", operations: ["Normalize", "Remove Special Chars", "Trim"] },
                    { id: 2, name: "Advanced NLP Pipeline", operations: ["Tokenize", "Lemmatize", "Remove Stopwords"] },
                    { id: 3, name: "Custom Preprocessor", operations: ["Custom Rules", "Regex Cleanup"] },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Operations</Label>
              <div className="flex flex-wrap gap-1">
                <Badge variant="secondary" className="text-xs">Normalize</Badge>
                <Badge variant="secondary" className="text-xs">Remove Special Chars</Badge>
                <Badge variant="secondary" className="text-xs">Trim</Badge>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Input Text</span>
                <div className="w-2 h-2 rounded-full bg-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Processed Text</span>
                <div className="w-2 h-2 rounded-full bg-green-500" />
              </div>
            </div>
          </>
        );
      
      case "chunking":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Chunking Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select chunking profile" />
                </SelectTrigger>
                <SelectContent>
                  {(chunkingProfiles.length > 0 ? chunkingProfiles : [
                    { id: 1, name: "Standard 1000 Token Chunks", chunkSize: "1000 tokens", overlap: "200 tokens" },
                    { id: 2, name: "Semantic Chunking", chunkSize: "Variable", overlap: "Semantic" },
                    { id: 3, name: "Fixed Size Chunks", chunkSize: "512 tokens", overlap: "100 tokens" },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Chunk Size</Label>
              <Input
                value={data.configuration?.chunkSize || "1000 tokens"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Overlap</Label>
              <Input
                value={data.configuration?.overlap || "200 tokens"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="mt-3 pt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Input Text</span>
                <div className="w-2 h-2 rounded-full bg-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Text Chunks</span>
                <div className="w-2 h-2 rounded-full bg-green-500" />
              </div>
            </div>
          </>
        );
      
      case "embedding":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Embedding Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select embedding profile" />
                </SelectTrigger>
                <SelectContent>
                  {(embeddingProfiles.length > 0 ? embeddingProfiles : [
                    { id: 1, name: "OpenAI text-embedding-3-small", model: "text-embedding-3-small", dimensions: 1536 },
                    { id: 2, name: "OpenAI text-embedding-3-large", model: "text-embedding-3-large", dimensions: 3072 },
                    { id: 3, name: "Azure OpenAI Embeddings", model: "text-embedding-ada-002", dimensions: 1536 },
                    { id: 4, name: "Cohere Embeddings", model: "embed-english-v3.0", dimensions: 1024 },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Embedding Model</Label>
              <Input
                value={data.configuration?.model || "text-embedding-3-small"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Dimensions</Label>
              <Input
                value={data.configuration?.dimensions || "1536"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="mt-3 pt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Input Chunks</span>
                <div className="w-2 h-2 rounded-full bg-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Vector Embeddings</span>
                <div className="w-2 h-2 rounded-full bg-green-500" />
              </div>
            </div>
          </>
        );
      
      case "export":
        return (
          <>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Export Profile</Label>
              <Select 
                value={data.profileId || ""}
                onValueChange={(value) => updateNodeData(id, { ...data, profileId: value })}
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select export profile" />
                </SelectTrigger>
                <SelectContent>
                  {(exportProfiles.length > 0 ? exportProfiles : [
                    { id: 1, name: "Pinecone Vector Store", vectorDb: "Pinecone", indexName: "production-index" },
                    { id: 2, name: "Weaviate Export", vectorDb: "Weaviate", indexName: "context-craft" },
                    { id: 3, name: "Qdrant Vector DB", vectorDb: "Qdrant", indexName: "documents" },
                    { id: 4, name: "Chroma DB Export", vectorDb: "ChromaDB", indexName: "embeddings" },
                  ]).map((profile: any) => (
                    <SelectItem key={profile.id} value={profile.id.toString()}>
                      {profile.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Vector Database</Label>
              <Input
                value={data.configuration?.vectorDb || "Pinecone"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="space-y-2 mt-3">
              <Label className="text-xs font-medium">Index Name</Label>
              <Input
                value={data.configuration?.indexName || "production-index"}
                disabled
                className="h-8 text-sm bg-muted"
              />
            </div>
            <div className="mt-3 pt-3 border-t space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Input Embeddings</span>
                <div className="w-2 h-2 rounded-full bg-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Export Complete</span>
                <div className="w-2 h-2 rounded-full bg-green-500" />
              </div>
            </div>
          </>
        );

      default:
        return (
          <div className="space-y-2">
            <Label className="text-xs font-medium">Configuration</Label>
            <Input placeholder="Configure settings" className="h-8 text-sm" />
          </div>
        );
    }
  };

  return (
    <div
      className={`bg-card rounded-lg border shadow-sm transition-all ${
        selected ? "ring-2 ring-primary shadow-lg" : "hover:shadow-md"
      }`}
      style={{ minWidth: "280px", maxWidth: "320px" }}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="w-3 h-3 !bg-primary border-2 border-background"
      />
      
      {/* Node Header */}
      <div
        className={`px-3 py-2 rounded-t-lg bg-gradient-to-r ${getNodeGradient(
          data.type
        )} flex items-center justify-between`}
      >
        <div className="flex items-center gap-2">
          <span className="text-lg">{getNodeIcon(data.type)}</span>
          <span className="font-semibold text-sm text-white">{data.label}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-white hover:bg-white/20"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0 text-white hover:bg-white/20"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={handleDuplicateNode}>
                <Copy className="w-4 h-4 mr-2" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleMinimize}>
                <Minimize2 className="w-4 h-4 mr-2" />
                {isExpanded ? "Minimize" : "Expand"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleDeleteNode} className="text-red-600">
                <Trash2 className="w-4 h-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Node Body - Collapsible */}
      {isExpanded && (
        <div className="p-3 space-y-3">
          {renderNodeContent()}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="w-3 h-3 !bg-primary border-2 border-background"
      />
    </div>
  );
};

const nodeTypes = {
  contextcraft: ContextCraftNode,
};

const unstructuredNodeTypes = {
  unstructured: ({ data, selected, id }: NodeProps) => {
    const { toast } = useToast();
    const unstructuredFlow = useContext(UnstructuredFlowContext);

    if (!unstructuredFlow) {
      return null;
    }

    const {
      updateUnstructuredNodeData,
      toggleUnstructuredNodeDisabled,
      deleteUnstructuredNode,
    } = unstructuredFlow;

    const handleDeleteNode = () => {
      deleteUnstructuredNode(id);

      toast({
        title: "Node deleted",
        description: `${data.label} has been removed from the workflow`,
      });
    };

    const stepType = (data.stepType || "parser") as UnstructuredProfileType;
    const meta = unstructuredStepMeta[stepType] || unstructuredStepMeta.parser;
    const Icon = meta.icon;
    const title = data.label || "Step";
    const subtitle = data.profileName || data.profileId || data.subTitle || "Configure";
    const showAgentMode = stepType !== "import" && stepType !== "Export";
    const agentModeValue = (data as any)?.agentMode ?? false;

    return (
      <div
        className={`px-6 py-5 rounded-xl border-2 shadow-sm transition-all min-w-[220px] ${meta.bg} ${meta.border} ${
          selected ? "ring-2 ring-primary shadow-lg" : "hover:shadow-md"
        } ${data.isDisabled ? "opacity-60" : ""}`}
      >
        <Handle
          type="target"
          position={Position.Left}
          style={{ background: "#6b7280", width: "12px", height: "12px" }}
        />
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center justify-between w-full gap-2">
            <div className="flex items-center gap-2 flex-1">
              <div className={`p-2 rounded-lg bg-white/60 dark:bg-black/20 border ${meta.border}`}>
                <Icon className={`w-5 h-5 ${meta.iconColor}`} />
              </div>
              <div className="min-w-0">
                <div className="text-base font-semibold leading-tight truncate">{title}</div>
                <div className="text-[11px] text-muted-foreground leading-tight truncate">{subtitle}</div>
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem
                  onClick={() => {
                    toggleUnstructuredNodeDisabled(id);
                    toast({
                      title: data.isDisabled ? "Node enabled" : "Node disabled",
                      description: `${title} has been ${data.isDisabled ? "enabled" : "disabled"}`,
                    });
                  }}
                >
                  {data.isDisabled ? "Enable" : "Disable"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleDeleteNode} className="text-red-600">
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {showAgentMode && (
            <div className="mt-2 w-full flex items-center justify-between gap-3">
              <Label htmlFor={`unstructured-agent-mode-${id}`} className="text-xs text-muted-foreground cursor-pointer">
                Agent Mode
              </Label>
              <div className="relative inline-flex items-center">
                <input
                  type="checkbox"
                  id={`unstructured-agent-mode-${id}`}
                  checked={agentModeValue}
                  disabled={!!(data as any)?.isDisabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    updateUnstructuredNodeData(id, { ...(data as any), agentMode: enabled });
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/20 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary peer-disabled:opacity-60" />
              </div>
            </div>
          )}
        </div>
        <Handle
          type="source"
          position={Position.Right}
          style={{ background: "#6b7280", width: "12px", height: "12px" }}
        />
      </div>
    );
  },
};

// Context Craft node categories for toolbox
const nodeCategories = [
  {
    id: "import",
    label: "Import",
    nodes: [
      { id: "import", label: "Import Profile", type: "import" },
    ],
  },
  {
    id: "processing",
    label: "Processing",
    nodes: [
      { id: "parser", label: "Parser Profile", type: "parser" },
      { id: "textProcessing", label: "Text Processing", type: "textProcessing" },
      { id: "chunking", label: "Chunking Profile", type: "chunking" },
      { id: "embedding", label: "Embedding Profile", type: "embedding" },
    ],
  },
  {
    id: "export",
    label: "Export",
    nodes: [
      { id: "export", label: "Export Profile", type: "export" },
    ],
  },
];

// Mock Context Craft pipeline nodes with data
const mockInitialNodes: Node[] = [
  {
    id: "1",
    type: "contextcraft",
    position: { x: 100, y: 200 },
    data: {
      label: "Import Profile",
      type: "import",
      profileId: "1",
      configuration: { sourceType: "S3", status: "Active" },
      isExpanded: true,
    },
  },
  {
    id: "2",
    type: "contextcraft",
    position: { x: 450, y: 200 },
    data: {
      label: "Parser",
      type: "parser",
      profileId: "1",
      configuration: { parserType: "Azure AI", outputFormat: "markdown" },
      isExpanded: true,
    },
  },
  {
    id: "3",
    type: "contextcraft",
    position: { x: 800, y: 80 },
    data: {
      label: "Text Processing",
      type: "textProcessing",
      profileId: "1",
      configuration: {},
      isExpanded: true,
    },
  },
  {
    id: "4",
    type: "contextcraft",
    position: { x: 800, y: 280 },
    data: {
      label: "Chunking",
      type: "chunking",
      profileId: "1",
      configuration: { chunkSize: "1000 tokens", overlap: "200 tokens" },
      isExpanded: true,
    },
  },
  {
    id: "5",
    type: "contextcraft",
    position: { x: 1150, y: 200 },
    data: {
      label: "Embedding",
      type: "embedding",
      profileId: "1",
      configuration: { model: "text-embedding-3-small", dimensions: "1536" },
      isExpanded: true,
    },
  },
  {
    id: "6",
    type: "contextcraft",
    position: { x: 1500, y: 200 },
    data: {
      label: "Export",
      type: "export",
      profileId: "1",
      configuration: { vectorDb: "Pinecone", indexName: "production-index" },
      isExpanded: true,
    },
  },
];

const mockInitialEdges: Edge[] = [
  { 
    id: "e1-2", 
    source: "1", 
    target: "2", 
    animated: true,
    style: { stroke: '#6366f1', strokeWidth: 3 },
    type: 'smoothstep',
  },
  { 
    id: "e2-3", 
    source: "2", 
    target: "3", 
    animated: true,
    style: { stroke: '#a855f7', strokeWidth: 3 },
    type: 'smoothstep',
  },
  { 
    id: "e2-4", 
    source: "2", 
    target: "4", 
    animated: true,
    style: { stroke: '#10b981', strokeWidth: 3 },
    type: 'smoothstep',
  },
  { 
    id: "e3-5", 
    source: "3", 
    target: "5", 
    animated: true,
    style: { stroke: '#f97316', strokeWidth: 3 },
    type: 'smoothstep',
  },
  { 
    id: "e4-5", 
    source: "4", 
    target: "5", 
    animated: true,
    style: { stroke: '#f97316', strokeWidth: 3 },
    type: 'smoothstep',
  },
  { 
    id: "e5-6", 
    source: "5", 
    target: "6", 
    animated: true,
    style: { stroke: '#14b8a6', strokeWidth: 3 },
    type: 'smoothstep',
  },
];

function NewProcessDesignerContent() {
  const [nodes, setNodes, onNodesChange] = useNodesState(mockInitialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(mockInitialEdges);
  const [pipelineName, setPipelineName] = useState("Document Processing Pipeline");
  const [agentMode, setAgentMode] = useState(false);
  const [activeView, setActiveView] = useState<"langchain" | "unstructured">("langchain");
  const [expandedCategories, setExpandedCategories] = useState<string[]>([
    "import",
    "processing",
    "export",
  ]);
  const [searchTerm, setSearchTerm] = useState("");
  const [, setLocation] = useLocation();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { project } = useReactFlow();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  let nodeId = useRef(100);

  // Fetch Import profiles
  const { data: importProfiles = [] } = useQuery<any[]>({
    queryKey: ["import-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.LIST}?type=import`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch import profiles");
      return response.json();
    },
  });

  // Fetch Parser profiles
  const { data: parserProfiles = [] } = useQuery<any[]>({
    queryKey: ["parser-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch parser profiles");
      return response.json();
    },
  });

  // Fetch Text Processing profiles
  const { data: textProcessingProfiles = [] } = useQuery<any[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch text processing profiles");
      return response.json();
    },
  });

  // Fetch Chunking profiles
  const { data: chunkingProfiles = [] } = useQuery<any[]>({
    queryKey: ["chunking-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST}?type=Chunking`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch chunking profiles");
      return response.json();
    },
  });

  // Fetch Embedding profiles
  const { data: embeddingProfiles = [] } = useQuery<any[]>({
    queryKey: ["embedding-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.LIST}?type=Embedding`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch embedding profiles");
      return response.json();
    },
  });

  // Fetch Export profiles
  const { data: exportProfiles = [] } = useQuery<any[]>({
    queryKey: ["export-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.LIST}?type=Export`);
      const response = await fetch(url, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch export profiles");
      return response.json();
    },
  });

  // Update node data helper
  const updateNodeData = useCallback((nodeId: string, newData: any) => {
    setNodes((nds) =>
      nds.map((node) => (node.id === nodeId ? { ...node, data: newData } : node))
    );
  }, [setNodes]);

  const [unstructuredNodes, setUnstructuredNodes, onUnstructuredNodesChange] = useNodesState<UnstructuredNodeData>([
    {
      id: "source",
      type: "unstructured",
      position: { x: 60, y: 260 },
      data: { label: "Source", stepType: "import" },
    },
    {
      id: "parser",
      type: "unstructured",
      position: { x: 330, y: 260 },
      data: { label: "Parser", stepType: "parser", agentMode: false },
    },
    {
      id: "textProcessing",
      type: "unstructured",
      position: { x: 600, y: 260 },
      data: { label: "Text Processing", stepType: "Textprocessing", agentMode: false },
    },
    {
      id: "chunking",
      type: "unstructured",
      position: { x: 870, y: 260 },
      data: { label: "Chunking", stepType: "Chunking", agentMode: false },
    },
    {
      id: "embedding",
      type: "unstructured",
      position: { x: 1140, y: 260 },
      data: { label: "Embedding", stepType: "Embedding", agentMode: false },
    },
    {
      id: "export",
      type: "unstructured",
      position: { x: 1410, y: 260 },
      data: { label: "Destination", stepType: "Export" },
    },
  ]);
  const [unstructuredEdges, setUnstructuredEdges, onUnstructuredEdgesChange] = useEdgesState<Edge[]>([
    { id: "e-source-parser", source: "source", target: "parser", animated: true, type: "smoothstep", style: { stroke: unstructuredStepMeta.import.edge, strokeWidth: 3 } },
    { id: "e-parser-textProcessing", source: "parser", target: "textProcessing", animated: true, type: "smoothstep", style: { stroke: unstructuredStepMeta.parser.edge, strokeWidth: 3 } },
    { id: "e-textProcessing-chunking", source: "textProcessing", target: "chunking", animated: true, type: "smoothstep", style: { stroke: unstructuredStepMeta.Textprocessing.edge, strokeWidth: 3 } },
    { id: "e-chunking-embedding", source: "chunking", target: "embedding", animated: true, type: "smoothstep", style: { stroke: unstructuredStepMeta.Chunking.edge, strokeWidth: 3 } },
    { id: "e-embedding-export", source: "embedding", target: "export", animated: true, type: "smoothstep", style: { stroke: unstructuredStepMeta.Embedding.edge, strokeWidth: 3 } },
  ]);
  const [selectedProfileType, setSelectedProfileType] = useState<UnstructuredProfileType>("import");
  const [unstructuredProfilesTab, setUnstructuredProfilesTab] = useState<"saved" | "create">("saved");
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [selectedProfileName, setSelectedProfileName] = useState<string | null>(null);
  const [selectedProfileDetails, setSelectedProfileDetails] = useState<UnstructuredProfile | null>(null);
  const [createProfileName, setCreateProfileName] = useState<string>("");
  const [createProfileDescription, setCreateProfileDescription] = useState<string>("");
  const [createProfileConfig, setCreateProfileConfig] = useState<Record<string, any>>(() => getDefaultCreateConfig("import"));
  const [createdProfiles, setCreatedProfiles] = useState<Record<UnstructuredProfileType, UnstructuredProfile[]>>({
    import: [],
    parser: [],
    Textprocessing: [],
    Chunking: [],
    Embedding: [],
    Export: [],
  });
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const updateUnstructuredNodeData = useCallback((nodeId: string, newData: any) => {
    setUnstructuredNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: newData } : n)));
  }, [setUnstructuredNodes]);

  const toggleUnstructuredNodeDisabled = useCallback((nodeId: string) => {
    setUnstructuredNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? { ...n, data: { ...(n.data as any), isDisabled: !(n.data as any)?.isDisabled } }
          : n
      )
    );
  }, [setUnstructuredNodes]);

  const deleteUnstructuredNode = useCallback((nodeId: string) => {
    setUnstructuredNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setUnstructuredEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
  }, [setUnstructuredEdges, setUnstructuredNodes]);

  // Save pipeline mutation
  const savePipelineMutation = useMutation({
    mutationFn: async (pipelineData: any) => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.SAVE);
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(pipelineData),
      });
      if (!response.ok) throw new Error("Failed to save pipeline");
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Pipeline saved",
        description: `Pipeline "${pipelineName}" has been saved successfully`,
      });
      queryClient.invalidateQueries({ queryKey: ["pipeline-list"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error saving pipeline",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const onConnect = useCallback(
    (params: Connection) => {
      const newEdge = {
        ...params,
        animated: true,
        style: { stroke: '#6366f1', strokeWidth: 3 },
        type: 'smoothstep',
      };
      setEdges((eds) => addEdge(newEdge, eds));
    },
    [setEdges]
  );

  const onDragStart = (event: DragEvent, nodeType: string, label: string) => {
    event.dataTransfer.setData("application/reactflow", nodeType);
    event.dataTransfer.setData("label", label);
    event.dataTransfer.effectAllowed = "move";
  };

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData("application/reactflow");
      const label = event.dataTransfer.getData("label");

      if (typeof type === "undefined" || !type || !reactFlowWrapper.current) {
        return;
      }

      const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = project({
        x: event.clientX - reactFlowBounds.left,
        y: event.clientY - reactFlowBounds.top,
      });

      const newNode: Node = {
        id: `${type}-${nodeId.current++}`,
        type: "contextcraft",
        position,
        data: { label, type, configuration: {}, isExpanded: true },
      };

      setNodes((nds) => nds.concat(newNode));
    },
    [project, setNodes]
  );

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategories((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  const handleAgentModeToggle = (enabled: boolean) => {
    setAgentMode(enabled);
    
    if (enabled) {
      // Auto-configure pipeline with intelligent defaults
      toast({
        title: "Agent Mode Enabled",
        description: "AI will intelligently configure your pipeline based on best practices",
      });
      
      // Apply intelligent profile selections
      setNodes((nds) =>
        nds.map((node) => {
          const updatedData = { ...node.data };
          
          // Auto-select recommended profiles based on node type
          switch (node.data.type) {
            case "import":
              updatedData.profileId = "1"; // Production S3
              updatedData.configuration = { sourceType: "S3", status: "Active" };
              break;
            case "parser":
              updatedData.profileId = "1"; // Azure AI Document Intelligence
              updatedData.configuration = { parserType: "Azure AI", outputFormat: "markdown" };
              break;
            case "textProcessing":
              updatedData.profileId = "1"; // Standard Text Cleaner
              updatedData.configuration = { operations: ["Normalize", "Remove Special Chars", "Trim"] };
              break;
            case "chunking":
              updatedData.profileId = "1"; // Standard 1000 Token Chunks
              updatedData.configuration = { chunkSize: "1000 tokens", overlap: "200 tokens" };
              break;
            case "embedding":
              updatedData.profileId = "1"; // OpenAI text-embedding-3-small
              updatedData.configuration = { model: "text-embedding-3-small", dimensions: "1536" };
              break;
            case "export":
              updatedData.profileId = "1"; // Pinecone Vector Store
              updatedData.configuration = { vectorDb: "Pinecone", indexName: "production-index" };
              break;
          }
          
          return { ...node, data: updatedData };
        })
      );
    } else {
      toast({
        title: "Agent Mode Disabled",
        description: "Manual configuration mode activated",
      });
    }
  };

  const handleSave = async () => {
    const isUnstructured = activeView === "unstructured";
    const nodesToSave: any[] = isUnstructured ? (unstructuredNodes as any[]) : (nodes as any[]);
    const edgesToSave: any[] = isUnstructured ? (unstructuredEdges as any[]) : (edges as any[]);

    const profileSelections: any = {};

    nodesToSave.forEach((node) => {
      if (!node?.data?.profileId) return;

      if (isUnstructured) {
        const stepType = node?.data?.stepType as UnstructuredProfileType | undefined;
        switch (stepType) {
          case "import":
            profileSelections.importProfileId = node.data.profileId;
            break;
          case "parser":
            profileSelections.parserProfileId = node.data.profileId;
            break;
          case "Textprocessing":
            profileSelections.textProcessingProfileId = node.data.profileId;
            break;
          case "Chunking":
            profileSelections.chunkingProfileId = node.data.profileId;
            break;
          case "Embedding":
            profileSelections.embeddingProfileId = node.data.profileId;
            break;
          case "Export":
            profileSelections.exportProfileId = node.data.profileId;
            break;
        }
      } else if (node?.data?.type) {
        switch (node.data.type) {
          case "import":
            profileSelections.importProfileId = node.data.profileId;
            break;
          case "parser":
            profileSelections.parserProfileId = node.data.profileId;
            break;
          case "textProcessing":
            profileSelections.textProcessingProfileId = node.data.profileId;
            break;
          case "chunking":
            profileSelections.chunkingProfileId = node.data.profileId;
            break;
          case "embedding":
            profileSelections.embeddingProfileId = node.data.profileId;
            break;
          case "export":
            profileSelections.exportProfileId = node.data.profileId;
            break;
        }
      }
    });

    const pipelineData = {
      name: pipelineName,
      nodes: nodesToSave.map((node) => ({
        id: node.id,
        type: node.type,
        position: node.position,
        data: node.data,
      })),
      edges: edgesToSave.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
      })),
      ...profileSelections,
    };

    savePipelineMutation.mutate(pipelineData);
  };

  const handleBack = () => {
    setLocation("/pipeline-designer");
  };

  const applySelectedProfileToWorkflow = () => {
    if (!selectedProfileId || !selectedProfileName) {
      toast({
        title: "Select a profile",
        description: "Choose a profile from the list to apply to the workflow",
        variant: "destructive",
      });
      return;
    }

    const targetNodeId =
      selectedProfileType === "import"
        ? "source"
        : selectedProfileType === "parser"
          ? "parser"
          : selectedProfileType === "Textprocessing"
            ? "textProcessing"
            : selectedProfileType === "Chunking"
              ? "chunking"
              : selectedProfileType === "Embedding"
                ? "embedding"
                : "export";

    setUnstructuredNodes((nds) =>
      nds.map((n) =>
        n.id === targetNodeId
          ? {
              ...n,
              data: {
                ...n.data,
                profileId: selectedProfileId,
                profileName: selectedProfileName,
              },
            }
          : n
      )
    );

    toast({
      title: "Profile applied",
      description: `${selectedProfileName} assigned to ${targetNodeId}`,
    });
  };

  const handleCreateProfile = () => {
    const routes: Record<string, string> = {
      import: "/import-connectors",
      parser: "/parsers",
      Textprocessing: "/textprocessing",
      Chunking: "/chunking",
      Embedding: "/embedding",
      Export: "/export",
    };
    const route = routes[selectedProfileType];
    if (route) {
      setLocation(route);
    }
  };

  const handleQuickCreateLocalProfile = () => {
    const name = createProfileName.trim();
    if (!name) {
      toast({
        title: "Profile name required",
        description: "Enter a profile name to create",
        variant: "destructive",
      });
      return;
    }

    const newProfile: UnstructuredProfile = {
      id: `local-${selectedProfileType}-${Date.now()}`,
      name,
      description: createProfileDescription.trim(),
      type: selectedProfileType,
      config: { ...createProfileConfig },
    };

    setCreatedProfiles((prev) => ({
      ...prev,
      [selectedProfileType]: [newProfile, ...(prev[selectedProfileType] || [])],
    }));

    setSelectedProfileId(newProfile.id);
    setSelectedProfileName(newProfile.name);
    setSelectedProfileDetails(newProfile);
    setUnstructuredProfilesTab("saved");
    setCreateProfileName("");
    setCreateProfileDescription("");

    toast({
      title: "Profile created",
      description: `${newProfile.name} added to Saved profiles`,
    });
  };

  const getSelectedProfileConfig = (profile: UnstructuredProfile | null) => {
    if (!profile) return null;
    if (profile.config && Object.keys(profile.config).length > 0) return profile.config;
    if (profile.id.startsWith("mock-")) return getMockProfileConfig(profile.type, profile.id);
    return {
      ...getDefaultCreateConfig(profile.type),
      note: "Config not loaded from API; showing defaults.",
    };
  };

  const selectedProfileConfig = getSelectedProfileConfig(selectedProfileDetails);

  const renderSelectedProfileProperties = () => {
    if (!selectedProfileDetails || !selectedProfileConfig) {
      return (
        <div className="rounded-md border bg-muted/20 p-3">
          <div className="text-sm font-semibold">Properties</div>
          <div className="text-xs text-muted-foreground mt-1">
            Select a profile to view its properties.
          </div>
        </div>
      );
    }

    const cfg = selectedProfileConfig;
    const type = selectedProfileDetails.type;
    const meta = unstructuredStepMeta[type];
    const Icon = meta.icon;

    const row = (label: string, value: any) => (
      <div className="min-w-0">
        <div className="text-[11px] text-muted-foreground truncate">{label}</div>
        <div className="text-xs font-medium truncate">
          {value === undefined || value === null
            ? "-"
            : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
              ? String(value)
              : JSON.stringify(value)}
        </div>
      </div>
    );

    return (
      <div className="rounded-md border bg-muted/20 p-3 max-h-64 overflow-auto">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-md bg-muted border ${meta.border}`}>
            <Icon className={`w-4 h-4 ${meta.iconColor}`} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">Properties</div>
            <div className="text-xs text-muted-foreground truncate">{selectedProfileDetails.name}</div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
          {type === "import" && (
            <>
              {row("Source", cfg.source)}
              {row("Recursive", cfg.recursive)}
              {row("Path", cfg.path)}
              {row("Prefix", cfg.prefix)}
              {row("Bucket", cfg.bucket)}
              {row("Container", cfg.container)}
            </>
          )}

          {type === "parser" && (
            <>
              {row("Parser Type", cfg.parserType)}
              {cfg.parserType === "azure-ai" && (
                <>
                  {row("Endpoint", cfg.endpoint)}
                  {row("Model", cfg.modelType)}
                  {row("Tables", cfg.enableTables)}
                  {row("Forms", cfg.enableForms)}
                  {row("Confidence", cfg.confidence)}
                </>
              )}
              {cfg.parserType === "unstructured" && (
                <>
                  {row("API URL", cfg.apiUrl)}
                  {row("Strategy", cfg.strategy)}
                  {row("Chunking", cfg.chunking)}
                  {row("Chunk size", cfg.chunkSize)}
                  {row("Hi-res", cfg.enableHiRes)}
                  {row("Enable PDF", cfg.enablePdf)}
                </>
              )}
              {cfg.parserType === "tesseract" && (
                <>
                  {row("Language", cfg.language)}
                  {row("OEM", cfg.oem)}
                  {row("PSM", cfg.psm)}
                  {row("Confidence", cfg.confidence)}
                </>
              )}
            </>
          )}

          {type === "Textprocessing" && (
            <>
              {row("Language", cfg.language)}
              {row("Operations", cfg.operations)}
              {row("Remove empty lines", cfg.removeEmptyLines)}
            </>
          )}

          {type === "Chunking" && (
            <>
              {row("Strategy", cfg.strategy)}
              {row("Chunk size", cfg.chunkSize)}
              {row("Overlap", cfg.overlap)}
            </>
          )}

          {type === "Embedding" && (
            <>
              {row("Model", cfg.model)}
              {row("Dimensions", cfg.dimensions)}
              {row("Batch size", cfg.batchSize)}
            </>
          )}

          {type === "Export" && (
            <>
              {row("Destination", cfg.destination)}
              {row("Index", cfg.index)}
              {row("Namespace", cfg.namespace)}
              {row("Collection", cfg.collection)}
            </>
          )}
        </div>

        {cfg.note && <div className="mt-2 text-[11px] text-muted-foreground">{cfg.note}</div>}
      </div>
    );
  };

  const updateSelectedLink = (updater: (edge: Edge) => Edge) => {
    if (!selectedEdgeId) return;
    setUnstructuredEdges((eds) => eds.map((e) => (e.id === selectedEdgeId ? updater(e) : e)));
  };

  const deleteSelectedLink = () => {
    if (!selectedEdgeId) return;
    setUnstructuredEdges((eds) => eds.filter((e) => e.id !== selectedEdgeId));
    setSelectedEdgeId(null);
    toast({
      title: "Link deleted",
      description: "The selected link has been removed",
    });
  };

  const filteredCategories = nodeCategories
    .map((category) => ({
      ...category,
      nodes: category.nodes.filter((node) =>
        node.label.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    }))
    .filter((category) => category.nodes.length > 0);

  return (
    <ProfileContext.Provider
      value={{
        importProfiles,
        parserProfiles,
        textProcessingProfiles,
        chunkingProfiles,
        embeddingProfiles,
        exportProfiles,
        updateNodeData,
      }}
    >
      <div className="h-screen w-screen flex flex-col bg-background overflow-hidden">
      {/* Top Bar */}
      <div className="border-b bg-card px-4 py-3 flex flex-wrap items-center justify-between shadow-sm gap-2">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={handleBack}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <div className="h-6 w-px bg-border" />
          <h1 className="text-lg font-semibold">New Process Designer</h1>
          <Tabs value={activeView} onValueChange={(v) => setActiveView(v as any)}>
            <TabsList className="h-9">
              <TabsTrigger value="langchain" className="h-7">Langchain view</TabsTrigger>
              <TabsTrigger value="unstructured" className="h-7">UnstructuredIO view</TabsTrigger>
            </TabsList>
          </Tabs>
          <Input
            placeholder="Pipeline name..."
            value={pipelineName}
            onChange={(e) => setPipelineName(e.target.value)}
            className="w-64 h-9"
          />
        </div>
        <div className="flex items-center gap-3">
          {/* Agent Mode Toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/50 rounded-lg">
            <Label htmlFor="agent-mode" className="text-sm cursor-pointer">
              Agent Mode
            </Label>
            <div className="relative inline-flex items-center">
              <input
                type="checkbox"
                id="agent-mode"
                checked={agentMode}
                onChange={(e) => handleAgentModeToggle(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/20 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
            </div>
            {agentMode && (
              <Badge variant="secondary" className="text-xs ml-1">
                AI Auto-Config
              </Badge>
            )}
          </div>
          <div className="h-6 w-px bg-border" />
          <Button variant="outline" size="sm" onClick={handleSave}>
            <Save className="w-4 h-4 mr-2" />
            Save
          </Button>
          <Button size="sm">
            <Play className="w-4 h-4 mr-2" />
            Build Process
          </Button>
        </div>
      </div>

      {/* Main Content */}
      <Tabs value={activeView} className="flex-1 overflow-hidden">
        <TabsContent value="langchain" className="h-full m-0">
          <div className="flex-1 flex overflow-hidden h-full">
            <div className="w-64 lg:w-64 md:w-56 sm:w-48 border-r bg-card overflow-hidden flex flex-col shadow-sm">
              <div className="p-3 border-b">
                <h2 className="font-semibold text-sm mb-2">Components</h2>
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8 text-sm"
                  />
                </div>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-2">
                  {filteredCategories.map((category) => {
                    const isExpanded = expandedCategories.includes(category.id);

                    return (
                      <div key={category.id} className="mb-1">
                        <button
                          onClick={() => toggleCategory(category.id)}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-accent transition-colors text-sm"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span className="font-medium">{category.label}</span>
                        </button>
                        {isExpanded && (
                          <div className="ml-5 mt-1 space-y-0.5">
                            {category.nodes.map((node) => (
                              <div
                                key={node.id}
                                draggable
                                onDragStart={(e) => onDragStart(e, node.type, node.label)}
                                className="px-2 py-1.5 rounded-md bg-muted/50 hover:bg-muted cursor-move transition-colors text-xs flex items-center gap-2"
                              >
                                <FolderOpen className="w-3 h-3" />
                                {node.label}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>

            <div className="flex-1 relative bg-muted/20" ref={reactFlowWrapper}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onDrop={onDrop}
                onDragOver={onDragOver}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{
                  padding: 0.2,
                  minZoom: 0.5,
                  maxZoom: 1.5,
                }}
                minZoom={0.3}
                maxZoom={2}
                defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
                className="bg-muted/10"
                defaultEdgeOptions={{
                  animated: true,
                  style: { strokeWidth: 3, stroke: "#6366f1" },
                  type: "smoothstep",
                }}
                connectionLineStyle={{ strokeWidth: 3, stroke: "#6366f1" }}
              >
                <Controls showInteractive={false} />
                <MiniMap
                  nodeColor={(node) => {
                    switch (node.data.type) {
                      case "import":
                        return "#f59e0b";
                      case "parser":
                        return "#6366f1";
                      case "textProcessing":
                        return "#a855f7";
                      case "chunking":
                        return "#10b981";
                      case "embedding":
                        return "#f97316";
                      case "export":
                        return "#14b8a6";
                      default:
                        return "#6b7280";
                    }
                  }}
                  maskColor="rgba(0, 0, 0, 0.1)"
                />
                <Background gap={16} size={1} color="#e5e7eb" />
              </ReactFlow>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="unstructured" className="h-full m-0 min-h-0">
          <div className="flex-1 flex overflow-hidden h-full min-h-0">
            <div className="w-96 border-r bg-card overflow-hidden flex flex-col shadow-sm min-h-0">
              <div className="p-3 border-b">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold text-sm">Profiles</h2>
                  <Select
                    value={selectedProfileType}
                    onValueChange={(v) => {
                      const next = v as UnstructuredProfileType;
                      setSelectedProfileType(next);
                      setSelectedProfileId(null);
                      setSelectedProfileName(null);
                      setSelectedProfileDetails(null);
                      setCreateProfileConfig(getDefaultCreateConfig(next));
                    }}
                  >
                    <SelectTrigger className="h-8 w-44 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="import">Import</SelectItem>
                      <SelectItem value="parser">Parser</SelectItem>
                      <SelectItem value="Textprocessing">Text Processing</SelectItem>
                      <SelectItem value="Chunking">Chunking</SelectItem>
                      <SelectItem value="Embedding">Embedding</SelectItem>
                      <SelectItem value="Export">Export</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="text-xs text-muted-foreground mt-1">Select a profile and apply it to the workflow</div>
              </div>

              <Tabs
                value={unstructuredProfilesTab}
                onValueChange={(v) => setUnstructuredProfilesTab(v as any)}
                className="flex-1 min-h-0 flex flex-col"
              >
                <div className="p-3 border-b">
                  <TabsList className="h-9 w-full grid grid-cols-2">
                    <TabsTrigger value="saved" className="h-7">Saved</TabsTrigger>
                    <TabsTrigger value="create" className="h-7">Create</TabsTrigger>
                  </TabsList>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                  <TabsContent value="saved" className="flex-1 min-h-0 m-0 mt-0">
                    <div className="flex-1 min-h-0 overflow-auto">
                      <div className="p-2 grid grid-cols-1 gap-2">
                        {(() => {
                          const apiProfiles =
                            selectedProfileType === "import"
                              ? normalizeProfilesResponse(importProfiles)
                              : selectedProfileType === "parser"
                                ? normalizeProfilesResponse(parserProfiles)
                                : selectedProfileType === "Textprocessing"
                                  ? normalizeProfilesResponse(textProcessingProfiles)
                                  : selectedProfileType === "Chunking"
                                    ? normalizeProfilesResponse(chunkingProfiles)
                                    : selectedProfileType === "Embedding"
                                      ? normalizeProfilesResponse(embeddingProfiles)
                                      : normalizeProfilesResponse(exportProfiles);

                          const merged: UnstructuredProfile[] = [
                            ...(createdProfiles[selectedProfileType] || []),
                            ...apiProfiles.map((x: any) => coerceProfile(selectedProfileType, x)),
                          ];
                          const list: UnstructuredProfile[] = merged.length > 0 ? merged : unstructuredMockProfiles[selectedProfileType];

                          return list.map((p: any) => {
                            const prof: UnstructuredProfile = coerceProfile(selectedProfileType, p);
                            const id = prof.id;
                            const name = prof.name;
                            const description = prof.description || "";
                            const meta = unstructuredStepMeta[selectedProfileType];
                            const Icon = meta.icon;
                            return (
                              <button
                                key={id}
                                className={`text-left px-3 py-2 rounded-md border hover:bg-accent transition-colors ${
                                  selectedProfileId === id ? "border-primary bg-primary/5" : "border-border"
                                }`}
                                onClick={() => {
                                  setSelectedProfileId(id);
                                  setSelectedProfileName(name);
                                  setSelectedProfileDetails(prof);
                                }}
                              >
                                <div className="flex items-start gap-2">
                                  <div className={`mt-0.5 p-1.5 rounded-md bg-muted border ${meta.border}`}>
                                    <Icon className={`w-4 h-4 ${meta.iconColor}`} />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium text-sm truncate">{name}</div>
                                    <div className="text-xs text-muted-foreground truncate">{description}</div>
                                  </div>
                                </div>
                              </button>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="create" className="flex-1 min-h-0 m-0 mt-0">
                    <div className="flex-1 min-h-0 overflow-auto">
                      <div className="p-3 space-y-3">
                        <div className="space-y-2">
                          <Label className="text-xs font-medium">Profile Name</Label>
                          <Input value={createProfileName} onChange={(e) => setCreateProfileName(e.target.value)} className="h-9" />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs font-medium">Description</Label>
                          <Textarea
                            value={createProfileDescription}
                            onChange={(e) => setCreateProfileDescription(e.target.value)}
                            className="min-h-[100px]"
                          />
                        </div>

                        {selectedProfileType === "import" && (
                          <div className="space-y-2">
                            <Label className="text-xs font-medium">Source</Label>
                            <Select
                              value={createProfileConfig.source || "local"}
                              onValueChange={(v) => setCreateProfileConfig((prev) => ({ ...prev, source: v }))}
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="local">Local</SelectItem>
                                <SelectItem value="s3">S3</SelectItem>
                                <SelectItem value="azure-blob">Azure Blob</SelectItem>
                              </SelectContent>
                            </Select>
                            <Label className="text-xs font-medium mt-2">Path / Prefix</Label>
                            <Input
                              value={createProfileConfig.path || ""}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, path: e.target.value }))}
                              className="h-9"
                            />
                          </div>
                        )}

                        {selectedProfileType === "parser" && (
                          <div className="space-y-2">
                            <Label className="text-xs font-medium">Parser</Label>
                            <Select
                              value={createProfileConfig.parserType || "unstructured"}
                              onValueChange={(v) => setCreateProfileConfig((prev) => ({ ...prev, parserType: v }))}
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unstructured">Unstructured</SelectItem>
                                <SelectItem value="azure-ai">Azure AI</SelectItem>
                                <SelectItem value="tesseract">Tesseract</SelectItem>
                              </SelectContent>
                            </Select>

                            {createProfileConfig.parserType === "azure-ai" && (
                              <>
                                <Label className="text-xs font-medium mt-2">Endpoint</Label>
                                <Input
                                  value={createProfileConfig.endpoint || ""}
                                  onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, endpoint: e.target.value }))}
                                  className="h-9"
                                  placeholder="https://your-resource.cognitiveservices.azure.com/"
                                />
                                <Label className="text-xs font-medium mt-2">Confidence</Label>
                                <Input
                                  value={String(createProfileConfig.confidence ?? 0.8)}
                                  onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, confidence: Number(e.target.value || 0) }))}
                                  className="h-9"
                                />
                              </>
                            )}

                            {createProfileConfig.parserType === "unstructured" && (
                              <>
                                <Label className="text-xs font-medium mt-2">API URL</Label>
                                <Input
                                  value={createProfileConfig.apiUrl || "https://api.unstructured.io"}
                                  onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, apiUrl: e.target.value }))}
                                  className="h-9"
                                />
                                <Label className="text-xs font-medium mt-2">Strategy</Label>
                                <Select
                                  value={createProfileConfig.strategy || "auto"}
                                  onValueChange={(v) => setCreateProfileConfig((prev) => ({ ...prev, strategy: v }))}
                                >
                                  <SelectTrigger className="h-9">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="auto">auto</SelectItem>
                                    <SelectItem value="fast">fast</SelectItem>
                                    <SelectItem value="hi_res">hi_res</SelectItem>
                                  </SelectContent>
                                </Select>
                              </>
                            )}

                            {createProfileConfig.parserType === "tesseract" && (
                              <>
                                <Label className="text-xs font-medium mt-2">Language</Label>
                                <Input
                                  value={createProfileConfig.language || "eng"}
                                  onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, language: e.target.value }))}
                                  className="h-9"
                                />
                                <Label className="text-xs font-medium mt-2">PSM</Label>
                                <Input
                                  value={String(createProfileConfig.psm ?? 6)}
                                  onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, psm: Number(e.target.value || 0) }))}
                                  className="h-9"
                                />
                              </>
                            )}
                          </div>
                        )}

                        {selectedProfileType === "Textprocessing" && (
                          <div className="space-y-2">
                            <Label className="text-xs font-medium">Language</Label>
                            <Input
                              value={createProfileConfig.language || "en"}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, language: e.target.value }))}
                              className="h-9"
                            />
                            <Label className="text-xs font-medium mt-2">Operations</Label>
                            <Input
                              value={createProfileConfig.operations || ""}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, operations: e.target.value }))}
                              className="h-9"
                              placeholder="normalize, trim, remove noise"
                            />
                          </div>
                        )}

                        {selectedProfileType === "Chunking" && (
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label className="text-xs font-medium">Chunk Size</Label>
                              <Input
                                value={String(createProfileConfig.chunkSize ?? 1000)}
                                onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, chunkSize: Number(e.target.value || 0) }))}
                                className="h-9"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs font-medium">Overlap</Label>
                              <Input
                                value={String(createProfileConfig.overlap ?? 200)}
                                onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, overlap: Number(e.target.value || 0) }))}
                                className="h-9"
                              />
                            </div>
                          </div>
                        )}

                        {selectedProfileType === "Embedding" && (
                          <div className="space-y-2">
                            <Label className="text-xs font-medium">Model</Label>
                            <Input
                              value={createProfileConfig.model || "text-embedding-3-small"}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, model: e.target.value }))}
                              className="h-9"
                            />
                            <Label className="text-xs font-medium mt-2">Dimensions</Label>
                            <Input
                              value={String(createProfileConfig.dimensions ?? 1536)}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, dimensions: Number(e.target.value || 0) }))}
                              className="h-9"
                            />
                          </div>
                        )}

                        {selectedProfileType === "Export" && (
                          <div className="space-y-2">
                            <Label className="text-xs font-medium">Destination</Label>
                            <Select
                              value={createProfileConfig.destination || "pinecone"}
                              onValueChange={(v) => setCreateProfileConfig((prev) => ({ ...prev, destination: v }))}
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="pinecone">Pinecone</SelectItem>
                                <SelectItem value="qdrant">Qdrant</SelectItem>
                                <SelectItem value="chroma">Chroma</SelectItem>
                              </SelectContent>
                            </Select>
                            <Label className="text-xs font-medium mt-2">Index / Collection</Label>
                            <Input
                              value={createProfileConfig.index || createProfileConfig.collection || "context-craft"}
                              onChange={(e) => setCreateProfileConfig((prev) => ({ ...prev, index: e.target.value, collection: e.target.value }))}
                              className="h-9"
                            />
                          </div>
                        )}

                        <div className="rounded-md border bg-muted/20 p-3">
                          <div className="text-sm font-semibold">Properties Preview</div>
                          <div className="mt-2 text-xs font-mono whitespace-pre-wrap break-words">
                            {JSON.stringify(createProfileConfig, null, 2)}
                          </div>
                        </div>
                      </div>
                    </div>
                </TabsContent>

                </div>

                <div className="border-t p-3 space-y-2 bg-card">
                  {unstructuredProfilesTab === "saved" ? (
                    <>
                      {renderSelectedProfileProperties()}
                      <div className="flex gap-2">
                        <Button
                          className="flex-1"
                          variant="outline"
                          onClick={applySelectedProfileToWorkflow}
                          disabled={!selectedProfileId}
                        >
                          Use in Workflow
                        </Button>
                        <Button className="flex-1" onClick={handleCreateProfile}>
                          Open Profile Home
                        </Button>
                      </div>
                      {selectedProfileName && (
                        <div className="text-xs text-muted-foreground">Selected: {selectedProfileName}</div>
                      )}
                    </>
                  ) : (
                    <>
                      <Button className="w-full" onClick={handleQuickCreateLocalProfile}>
                        Create (Quick)
                      </Button>
                      <Button className="w-full" variant="outline" onClick={handleCreateProfile}>
                        Open Profile Home
                      </Button>
                      <div className="text-xs text-muted-foreground">
                        Quick create stores a mock profile in this view only.
                      </div>
                    </>
                  )}
                </div>
              </Tabs>
            </div>

            <div className="flex-1 relative bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900">
              <UnstructuredFlowContext.Provider
                value={{
                  updateUnstructuredNodeData,
                  toggleUnstructuredNodeDisabled,
                  deleteUnstructuredNode,
                }}
              >
                <ReactFlow
                  nodes={unstructuredNodes}
                  edges={unstructuredEdges}
                  onNodesChange={onUnstructuredNodesChange}
                  onEdgesChange={onUnstructuredEdgesChange}
                  nodeTypes={unstructuredNodeTypes}
                  fitView
                  fitViewOptions={{ padding: 0.25, minZoom: 0.5, maxZoom: 1.5 }}
                  defaultViewport={{ x: 0, y: 0, zoom: 0.9 }}
                  className="bg-transparent"
                  onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)}
                  onPaneClick={() => setSelectedEdgeId(null)}
                >
                  <Controls showInteractive={false} />
                  <Background gap={18} size={1} color="#cbd5e1" />
                </ReactFlow>
              </UnstructuredFlowContext.Provider>

              {selectedEdgeId && (
                <div className="absolute right-4 top-4 bg-card border rounded-lg shadow-md p-3 w-56">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm">Link options</div>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setSelectedEdgeId(null)}>
                      <ChevronDown className="w-4 h-4" />
                    </Button>
                  </div>
                  <div className="text-xs text-muted-foreground mt-1 break-words">{selectedEdgeId}</div>
                  <div className="mt-3">
                    <div className="grid grid-cols-1 gap-2">
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          updateSelectedLink((e) => ({ ...e, animated: !e.animated }));
                        }}
                      >
                        Toggle animation
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          const colors = ["#6b7280", "#6366f1", "#10b981", "#f97316", "#a855f7"];
                          updateSelectedLink((e) => {
                            const current = (e.style as any)?.stroke || "#6b7280";
                            const idx = Math.max(0, colors.indexOf(current));
                            const next = colors[(idx + 1) % colors.length];
                            return { ...e, style: { ...(e.style || {}), stroke: next, strokeWidth: (e.style as any)?.strokeWidth || 2 } };
                          });
                        }}
                      >
                        Change color
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          updateSelectedLink((e) => {
                            const w = ((e.style as any)?.strokeWidth || 2) as number;
                            const next = w >= 4 ? 2 : w + 1;
                            return { ...e, style: { ...(e.style || {}), strokeWidth: next } };
                          });
                        }}
                      >
                        Change thickness
                      </Button>
                      <Button variant="destructive" className="w-full" onClick={deleteSelectedLink}>
                        Delete link
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
    </ProfileContext.Provider>
  );
}

export default function NewProcessDesigner() {
  return (
    <ReactFlowProvider>
      <NewProcessDesignerContent />
    </ReactFlowProvider>
  );
}
