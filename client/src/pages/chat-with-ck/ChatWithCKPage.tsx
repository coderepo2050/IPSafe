import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { useAuth } from "@/contexts/AuthContext";
import { chatFetch, isSignedOut, useChatMode, useChatSearchApis } from "@/hooks/useChatUser";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ChatMeDto } from "@shared/chatSchema";
import { DocumentViewer } from "@/components/DocumentViewer";
import { GuardrailSearchNotice } from "@/components/guardrails/GuardrailSearchNotice";
import { DegradedNotice, readDegraded, type DegradedEntry } from "@/components/search/DegradedNotice";
import { readGuardrailOutcome, guardrailOutcomeText, type GuardrailOutcome } from "@/lib/guardrailResponse";
import {
  Send,
  Bot,
  Sparkles,
  Loader2,
  Search,
  MessageSquare,
  BookOpen,
  RefreshCw,
  User,
  Copy,
  Check,
  CheckCircle,
  Clock,
  AlertCircle,
  Terminal,
  FileText,
  ChevronDown,
  Cpu,
  Timer,
  Eye,
  Settings2,
  Save,
  PanelLeftClose,
  X,
  PanelLeft,
  Plus,
  Trash2,
  History,
  Download,
  Info,
  Maximize2,
  Filter,
  SlidersHorizontal,
  Lock,
} from "lucide-react";
import { ChatUserChip, ChatUserGate } from "./ChatUserGate";

// =====================================================================
// Types
// =====================================================================

const DEFAULT_MODEL = "amazon.nova-pro-v1:0";

interface OllamaModel {
  name: string;
  size?: number;
  modified_at?: string;
  details?: any;
  family?: string;
  paramSize?: string;
  quantLevel?: string;
  type?: "embedding" | "chat";
  provider?: "ollama" | "bedrock";
  /** Display name for Bedrock models ("Claude Sonnet 4.6"); `name` stays the model ID sent to Bedrock. */
  label?: string;
}

/**
 * The search API's own ranking score for a result: the reranker confidence
 * (`rerank_score_normalized`, 0–1, the score its chunk-quality grader uses and
 * the order it returns results in). Falls back to the vector `score` for APIs
 * without a reranker. The vector score alone is misleading: a title block can
 * score 1.00 while the reranker rates it 0.24.
 */
function rankScore(r: any): number | undefined {
  if (typeof r?.rerank_score_normalized === "number") return r.rerank_score_normalized;
  if (typeof r?.relevance === "number") return r.relevance;
  if (typeof r?.score === "number") return r.score;
  return undefined;
}

// Same bands as the search API's chunk-quality grader: RELEVANT >= 0.50.
const RELEVANT_CONFIDENCE = 0.5;
// Never send fewer chunks than this when the API returned more (AMBIGUOUS ones top it up).
const MIN_CHUNKS_FOR_LLM = 3;

// Helper: check if a model is an AWS Bedrock model
function isBedrockModel(modelName: string, models: OllamaModel[]): boolean {
  const found = models.find((m) => m.name === modelName);
  return found?.provider === "bedrock";
}

interface ModelConfig {
  model: string;
  temperature: number;
  top_p: number;
  top_k: number;
  max_tokens: number;
  system_prompt: string;
  max_chunks: number;
  max_chunk_length: number;
  num_gpu: number;
  stream: boolean;
}

const DEFAULT_MODEL_CONFIG: ModelConfig = {
  model: DEFAULT_MODEL,
  temperature: 0.1,
  top_p: 0.9,
  top_k: 40,
  max_tokens: 2048,
  system_prompt: "",
  max_chunks: 8,
  max_chunk_length: 1500,
  num_gpu: 0,
  stream: true,
};

interface ApiItem {
  id: string;
  name: string;
  apiName: string;
  /** document_security_enforced — results are filtered by the user's groups (KA-7). */
  secured: boolean;
  /** Access profile (business name) that serves this API for the signed-in user. */
  roleLabel: string;
}

interface SearchResult {
  id: string;
  text: string;
  source: string;
  relevance: number;
  documentName?: string;
  metadata?: Record<string, any>;
  /**
   * Source confidence, 0–1 — "how much should I trust this" alongside
   * relevance's "how well does this match". Present only when the API's
   * confidence section is enabled, and never used for ordering.
   */
  confidence?: number;
  confidenceDetails?: Record<string, number>;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  // API response (shown immediately)
  statusCode?: number;
  responseTime?: number;
  rawResponse?: any;
  results?: SearchResult[];
  /** The chunks actually sent to the LLM, in [Source N] order. `results` stays the search API's full list. */
  answerSources?: SearchResult[];
  headers?: Record<string, string>;
  // Ollama refinement (arrives later)
  model?: string;
  ollamaDurationSec?: number;
  isSearching?: boolean;
  isRefining?: boolean;
  isStreaming?: boolean;
  ollamaError?: string;
  searchFailed?: boolean;
  /**
   * A guardrail decided this search (blocked / policy broken / service down).
   * `detail` is kept only for CB admins (GQ3).
   */
  guardrail?: GuardrailOutcome;
  /** The search softened something (`degraded` block); absent when healthy. */
  degraded?: DegradedEntry[];
  /** Answered from filters alone, with no query — results are unranked. */
  isBrowse?: boolean;
  // Prompt sent to model
  promptText?: string;
  systemPromptText?: string;
  // Chunk/Char usage tracking
  chunksSent?: number;
  totalChunksAvailable?: number;
  charsSent?: number;
  totalAvailableChars?: number;
  conversationHistoryChars?: number;
  tokensConsumed?: number;
}

interface ChatSession {
  id: string;
  title: string;
  /** When the conversation started (createdAt in the chat database). */
  timestamp: string;
  messages: ChatMessage[];
  /** Search API name; in v1 the knowledge base id is the API name too. */
  knowledgeBase?: string;
  knowledgeBaseId?: string;
  model?: string;
  roleLabel?: string | null;
}

/** Row from GET /api/chat/sessions (chat_sessions, §9.4). */
interface StoredChatSession {
  id: string;
  title: string;
  searchApiName: string | null;
  roleLabel: string | null;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

function fromStoredSession(s: StoredChatSession): ChatSession {
  return {
    id: s.id,
    title: s.title,
    timestamp: s.createdAt,
    messages: Array.isArray(s.messages) ? s.messages : [],
    knowledgeBase: s.searchApiName ?? undefined,
    knowledgeBaseId: s.searchApiName ?? undefined,
    model: s.model ?? undefined,
    roleLabel: s.roleLabel,
  };
}

// =====================================================================
// Main Page Component
// =====================================================================

/**
 * CHAT_ACCESS_MODE=basic (default): the Knowledge Assistant opens straight away
 * under the CB login, with every active knowledge base.
 * CHAT_ACCESS_MODE=secured — KA-1: only for a signed-in demo user.
 */
export default function ChatWithCKPage() {
  const modeQuery = useChatMode();
  const { username } = useAuth();

  if (modeQuery.isLoading) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  // Fail closed, but say why (e.g. a server started before this route existed).
  if (modeQuery.error) {
    return (
      <div className="mx-auto max-w-md p-10">
        <Alert variant="destructive">
          <AlertDescription>Knowledge Assistant is unavailable: {modeQuery.error.message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (modeQuery.data === "basic") {
    const name = username || "operator";
    const basicUser: ChatMeDto = { id: `cb:${name}`, username: name, displayName: name, roles: [], groupCount: 0 };
    return <ChatWorkspace key={basicUser.id} chatUser={basicUser} basic onSwitchUser={() => {}} onSignedOut={() => {}} />;
  }

  // Secured mode, or the mode could not be read — the gate shows any error.
  return (
    <ChatUserGate>
      {({ me, switchUser, signedOut }) => (
        <ChatWorkspace chatUser={me} onSwitchUser={switchUser} onSignedOut={signedOut} />
      )}
    </ChatUserGate>
  );
}

interface ChatWorkspaceProps {
  chatUser: ChatMeDto;
  /** Basic Knowledge Assistant: no demo-user chip / Switch user. */
  basic?: boolean;
  onSwitchUser: () => void;
  onSignedOut: () => void;
}

function ChatWorkspace({ chatUser, basic = false, onSwitchUser, onSignedOut }: ChatWorkspaceProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [containerHeight, setContainerHeight] = useState<number>(0);
  const { role: cbRole } = useAuth();

  // Any chat call answering CHAT_SIGNED_OUT (idle expiry, user deactivated,
  // CB login changed) sends the operator back to the sign-in panel.
  const onSignedOutRef = useRef(onSignedOut);
  onSignedOutRef.current = onSignedOut;
  const handleChatError = useCallback((err: unknown) => {
    if (isSignedOut(err)) onSignedOutRef.current();
  }, []);

  const [selectedApi, setSelectedApi] = useState("");
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Session history state (local for now — API to persist later)
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `session-${Date.now()}`);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Document preview state (lifted to top level for source doc links)
  const [previewResult, setPreviewResult] = useState<SearchResult | null>(null);

  // Model selector state
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL);
  const [availableModels, setAvailableModels] = useState<OllamaModel[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  // Model configuration state
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  const [modelConfig, setModelConfig] = useState<ModelConfig>(DEFAULT_MODEL_CONFIG);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Scope / Runtime filter state
  const [scopeFilters, setScopeFilters] = useState<{ dimension: string; value: string; isLocked?: boolean }[]>([{ dimension: '', value: '' }]);
  const [runtimeFilters, setRuntimeFilters] = useState<{ dimension: string; value: string }[]>([{ dimension: '', value: '' }]);
  const [apiConfig, setApiConfig] = useState<any>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  // Browse mode: with no question typed, active filters alone are a valid
  // request — "show me everything in HR". Both empty stays blocked.
  const activeFilterSummary = useMemo(
    () =>
      [...scopeFilters, ...runtimeFilters]
        .filter((f) => f.dimension.trim() && f.value.trim())
        .map((f) => `${f.dimension.trim()} = ${f.value.trim()}`)
        .join(", "),
    [scopeFilters, runtimeFilters]
  );
  const hasActiveFilters = activeFilterSummary.length > 0;
  const [showFiltersModal, setShowFiltersModal] = useState(false);

  // Session-scoped chunk cache — reuse chunks for inline follow-up questions (skip KB API)
  const sessionChunksRef = useRef<{
    query: string;
    chunks: any[];
    rawResults: any[];
    parsedResults: SearchResult[];
    timestamp: number;
    usedChunkIndices: number[]; // 0-based indices of chunks cited in the last LLM answer
  } | null>(null);

  // KA-6: the user's roles' granted APIs ∩ active — decided by the server.
  const {
    data: searchApisResponse,
    isLoading: isLoadingApis,
    error: apisError,
  } = useChatSearchApis(chatUser.id);

  useEffect(() => {
    if (apisError) handleChatError(apisError);
  }, [apisError, handleChatError]);

  const availableApis: ApiItem[] = useMemo(
    () =>
      (searchApisResponse?.apis ?? []).map((api) => ({
        id: api.name,
        name: api.name,
        apiName: api.name,
        secured: api.secured,
        roleLabel: api.roleLabel,
      })),
    [searchApisResponse]
  );

  const selectedApiDetails = useMemo(
    () => availableApis.find((api) => api.id === selectedApi),
    [availableApis, selectedApi]
  );

  // KA-8 / KA-9: explain why chatting is not possible, or what the user will see.
  const noAccessMessage = useMemo(() => {
    if (isLoadingApis || apisError || !searchApisResponse) return null;
    if (!searchApisResponse.hasRoles) return "You have no access profile yet. Ask a Chat Admin to assign one.";
    if (availableApis.length === 0 && basic) return "No knowledge base is active right now. Activate a search API, then try again.";
    if (availableApis.length === 0) return "None of your roles has an active knowledge base right now. Ask a Chat Admin to check your roles.";
    return null;
  }, [isLoadingApis, apisError, searchApisResponse, availableApis.length, basic]);
  const publicOnlyNote =
    selectedApiDetails?.secured && (searchApisResponse?.groupCount ?? 0) === 0
      ? "You have no security groups, so only public documents will be returned."
      : null;

  useEffect(() => {
    const measure = () => {
      if (wrapperRef.current) {
        const top = wrapperRef.current.getBoundingClientRect().top;
        setContainerHeight(window.innerHeight - top);
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!isLoading) inputRef.current?.focus();
  }, [isLoading]);

  // Fetch available Ollama models on mount
  useEffect(() => {
    const fetchModels = async () => {
      setIsLoadingModels(true);
      try {
        const res = await fetch("/api/chat-with-ck/models");
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          console.warn("[ChatWithCK] Models endpoint returned non-JSON (server may need restart)");
          return;
        }
        const data = await res.json();
        if (data.models && Array.isArray(data.models)) {
          setAvailableModels(data.models);
        }
      } catch (err) {
        console.error("[ChatWithCK] Failed to fetch models:", err);
      } finally {
        setIsLoadingModels(false);
      }
    };
    fetchModels();
  }, []);

  // Load saved config on mount
  useEffect(() => {
    const loadConfig = async () => {
      try {
        const data = await chatFetch<Partial<ModelConfig>>("/api/chat/settings");
        if (data) {
          const savedModel = data.model || DEFAULT_MODEL;
          const mergedConfig: ModelConfig = {
            ...DEFAULT_MODEL_CONFIG,
            ...data,
            model: savedModel,
          };
          setModelConfig(mergedConfig);
          setSelectedModel(savedModel);
        }
      } catch (err) {
        handleChatError(err);
        console.error("[ChatWithCK] Failed to load config:", err);
      }
    };
    loadConfig();
  }, [handleChatError]);

  // Auto-recover: if selectedModel is not in availableModels, fall back to first chat model.
  // useEffect on both so it handles race between models-fetch and config-load completing in any order.
  useEffect(() => {
    if (!availableModels.length || isLoadingModels) return;
    const inList = availableModels.some((m) => m.name === selectedModel);
    if (!inList) {
      // Prefer Bedrock models; fall back to local Ollama if no Bedrock models exist
      const bedrockModels = availableModels.filter((m) => m.provider === "bedrock");
      const fallbackModels = bedrockModels.length > 0 ? bedrockModels : availableModels.filter((m) => m.type !== "embedding");
      if (fallbackModels.length > 0) {
        console.log(`[ChatWithCK] Model "${selectedModel}" not in available list — auto-selecting "${fallbackModels[0].name}"`);
        setSelectedModel(fallbackModels[0].name);
      }
    }
  }, [availableModels, selectedModel, isLoadingModels]);

  // KA-10: only this demo user's sessions (the server filters by the chat cookie).
  useEffect(() => {
    chatFetch<{ sessions: StoredChatSession[] }>("/api/chat/sessions")
      .then(({ sessions: rows }) => setSessions(rows.map(fromStoredSession)))
      .catch(handleChatError);
  }, [handleChatError]);

  const saveSessionToServer = useCallback(
    (session: ChatSession) =>
      chatFetch(`/api/chat/sessions/${encodeURIComponent(session.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          title: session.title,
          searchApiName: session.knowledgeBase ?? session.knowledgeBaseId ?? null,
          model: session.model,
          createdAt: session.timestamp,
          messages: session.messages,
        }),
      }).catch(handleChatError),
    [handleChatError]
  );

  // Auto-save current session to server whenever messages settle (debounced 1.5s).
  // Also updates sessions state so the sidebar reflects the current session immediately.
  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSessionId;
  const selectedModelRef = useRef(selectedModel);
  selectedModelRef.current = selectedModel;
  const selectedApiDetailsRef = useRef(selectedApiDetails);
  selectedApiDetailsRef.current = selectedApiDetails;
  const selectedApiRef = useRef(selectedApi);
  selectedApiRef.current = selectedApi;
  useEffect(() => {
    const hasCompletedMsg = messages.some((m) => m.content && !m.isSearching && !m.isRefining && !m.isStreaming && !m.ollamaError);
    if (!hasCompletedMsg) return;
    const timer = setTimeout(() => {
      const sid = activeSessionIdRef.current || `session-${Date.now()}`;
      const firstUserMsg = messages.find((m) => m.role === "user");
      const title = firstUserMsg ? firstUserMsg.content.substring(0, 50) + (firstUserMsg.content.length > 50 ? "..." : "") : "New Chat";
      const session: ChatSession = { id: sid, title, timestamp: messages[0]?.timestamp || new Date().toISOString(), messages: [...messages], knowledgeBase: selectedApiDetailsRef.current?.apiName, knowledgeBaseId: selectedApiRef.current, model: selectedModelRef.current };
      saveSessionToServer(session);
      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== sid);
        return [session, ...filtered];
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [messages, saveSessionToServer]);

  const persistSession = useCallback(async (session: ChatSession) => {
    await saveSessionToServer(session);
  }, [saveSessionToServer]);

  // KA-11: the server deletes only rows owned by this demo user.
  const deletePersistedSession = useCallback(async (id: string) => {
    await chatFetch(`/api/chat/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(handleChatError);
  }, [handleChatError]);

  // Fetch API config (scope dimensions) for the selected KB
  const fetchApiConfig = useCallback(async (apiName: string) => {
    setIsLoadingConfig(true);
    try {
      const res = await fetch(`/api/search-api/getconfig/${encodeURIComponent(apiName)}`);
      if (!res.ok) { setApiConfig(null); return; }
      const data = await res.json().catch(() => null);
      setApiConfig(data?.config || data);
    } catch {
      setApiConfig(null);
    } finally {
      setIsLoadingConfig(false);
    }
  }, []);

  // Fetch config + reset filters when KB selection changes
  useEffect(() => {
    if (selectedApiDetails?.name) {
      fetchApiConfig(selectedApiDetails.name);
    } else {
      setApiConfig(null);
    }
    setScopeFilters([{ dimension: '', value: '' }]);
    setRuntimeFilters([{ dimension: '', value: '' }]);
  }, [selectedApi, selectedApiDetails?.name, fetchApiConfig]);

  // Pre-populate required scope dimensions when apiConfig loads
  useEffect(() => {
    if (apiConfig?.scope?.dimensions && Array.isArray(apiConfig.scope.dimensions)) {
      const required = apiConfig.scope.dimensions
        .filter((d: any) => d?.binding === 'required')
        .map((d: any) => ({ dimension: d.name, value: '', isLocked: true }));
      if (required.length > 0) {
        setScopeFilters([...required, { dimension: '', value: '' }]);
      }
    }
  }, [apiConfig]);

  // Save model config handler. Only a CB admin saves it for everyone (PUT
  // /api/chat/settings); other operators apply it to this browser session only.
  const canSaveSharedConfig = cbRole === "admin";
  const saveModelConfig = useCallback(async (config: ModelConfig) => {
    setIsSavingConfig(true);
    try {
      if (canSaveSharedConfig) {
        await chatFetch("/api/chat/settings", { method: "PUT", body: JSON.stringify(config) });
      }
      setModelConfig(config);
      setSelectedModel(config.model);
      setShowConfigDialog(false);
    } catch (err) {
      console.error("[ChatWithCK] Failed to save config:", err);
    } finally {
      setIsSavingConfig(false);
    }
  }, [canSaveSharedConfig]);

  const copyText = useCallback((text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  // --- Session management ---
  const startNewSession = useCallback(() => {
    if (messages.length > 0) {
      const firstUserMsg = messages.find((m) => m.role === "user");
      const sessionTitle = firstUserMsg ? firstUserMsg.content.substring(0, 50) + (firstUserMsg.content.length > 50 ? "..." : "") : "New Chat";
      const currentSession: ChatSession = {
        id: activeSessionId || `session-${Date.now()}`,
        title: sessionTitle,
        timestamp: messages[0]?.timestamp || new Date().toISOString(),
        messages: [...messages],
        knowledgeBase: selectedApiDetails?.apiName,
        knowledgeBaseId: selectedApi,
        model: selectedModel,
      };
      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== currentSession.id);
        return [currentSession, ...filtered];
      });
      persistSession(currentSession);
    }
    setMessages([]);
    setActiveSessionId(`session-${Date.now()}`);
    sessionChunksRef.current = null;
  }, [messages, activeSessionId, selectedModel, selectedApiDetails, selectedApi, persistSession]);

  const loadSession = useCallback((session: ChatSession) => {
    if (messages.length > 0 && activeSessionId) {
      const firstUserMsg = messages.find((m) => m.role === "user");
      const sessionTitle = firstUserMsg ? firstUserMsg.content.substring(0, 50) + (firstUserMsg.content.length > 50 ? "..." : "") : "New Chat";
      const saved: ChatSession = { id: activeSessionId, title: sessionTitle, timestamp: messages[0]?.timestamp || new Date().toISOString(), messages: [...messages], knowledgeBase: selectedApiDetails?.apiName, knowledgeBaseId: selectedApi, model: selectedModel };
      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== activeSessionId);
        return [saved, ...filtered];
      });
      persistSession(saved);
    }
    setMessages(session.messages);
    setActiveSessionId(session.id);
    sessionChunksRef.current = null;
    // Restore KB and model from session
    const kbId = session.knowledgeBaseId || session.knowledgeBase || "";
    if (kbId) setSelectedApi(kbId);
    if (session.model) setSelectedModel(session.model);
  }, [messages, activeSessionId, selectedModel, selectedApiDetails, selectedApi, persistSession]);

  const deleteSession = useCallback((sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    deletePersistedSession(sessionId);
    if (activeSessionId === sessionId) {
      setMessages([]);
      setActiveSessionId(`session-${Date.now()}`);
    }
  }, [activeSessionId, deletePersistedSession]);

  // Shared result parser — used by both new-topic and follow-up paths
  const parseSearchResults = useCallback((searchResultsRaw: any[], apiName: string): SearchResult[] => {
    return searchResultsRaw.map((r: any, i: number) => {
      const relevance = rankScore(r) ?? 1;

      const allMeta = { ...(r.metadata || {}), ...(r.document_metadata || {}), ...(r.payload?.metadata || {}) };

      if (typeof allMeta.metadata_json === "string") {
        try {
          const parsedMetaJson = JSON.parse(allMeta.metadata_json);
          Object.assign(allMeta, { _parsed_metadata: parsedMetaJson, stored_path: parsedMetaJson.stored_path, original_filename: parsedMetaJson.original_filename || allMeta.original_filename });
        } catch { /* ignore */ }
      }

      const actualFilename =
        allMeta.filename || allMeta.file_name || allMeta.document_name ||
        allMeta.original_filename || allMeta.source_file || allMeta.name ||
        r.document_metadata?.filename || r.metadata?.filename ||
        r.metadata?.document_name || r.metadata?.file_name ||
        r.source_file || r.filename;

      const filePath =
        allMeta.stored_path || allMeta.file_path || allMeta.filepath || allMeta.source_path ||
        allMeta.path || allMeta.document_path || allMeta.full_path ||
        r.file_path || r.filepath || r.source_path;

      const docIdValue =
        allMeta.doc_id || allMeta.file_id || allMeta.document_id ||
        r.doc_id || r.file_id || r.document_id;

      return {
        id: r.id || r.chunk_id || docIdValue || `result-${i}`,
        text: r.text || r.chunk_text || r.payload?.text || JSON.stringify(r, null, 2),
        source: actualFilename || r.source || apiName,
        relevance,
        documentName: actualFilename || undefined,
        metadata: { ...allMeta, _doc_id: docIdValue, _file_path: filePath },
        // Absent unless the API has confidence scoring switched on.
        confidence: typeof r.confidence === "number" ? r.confidence : undefined,
        confidenceDetails: r.confidence_details,
      };
    });
  }, []);

  // --- Ollama refinement (called separately after search results are shown) ---
  const refineWithOllama = useCallback(
    async (msgId: string, searchQuery: string, searchResults: any[], conversationHistory?: { role: string; content: string }[]) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, isRefining: true, ollamaError: undefined } : m))
      );

      try {
        // Layer 2: Limit chunks sent to model
        // Keep raw result objects so source citations match the actual documents
        // Drop repeated chunks (the index holds exact and lower-cased copies of some
        // paragraphs) so every slot sent to the model carries different text. The
        // results panel still shows the search API's list unchanged.
        const seenChunks = new Set<string>();
        let filteredResults: any[] = searchResults.filter((r: any) => {
          const t = String(typeof r === "string" ? r : r.chunk_text ?? r.text ?? r.payload?.text ?? "")
            .toLowerCase().replace(/\s+/g, " ").trim();
          if (!t) return true;
          if (seenChunks.has(t)) return false;
          seenChunks.add(t);
          return true;
        });

        // Pick chunks by the search API's own confidence (reranker score), highest first —
        // the same order the Search API page lists them in. When the API sends that score,
        // RELEVANT chunks (>= 0.50) always go; AMBIGUOUS ones only top the set up to 3.
        if (filteredResults.some((r: any) => typeof r?.rerank_score_normalized === "number")) {
          const ranked = [...filteredResults].sort((a: any, b: any) => (rankScore(b) ?? 0) - (rankScore(a) ?? 0));
          const relevant = ranked.filter((r: any) => (rankScore(r) ?? 0) >= RELEVANT_CONFIDENCE);
          filteredResults = relevant.length >= MIN_CHUNKS_FOR_LLM ? relevant : ranked.slice(0, MIN_CHUNKS_FOR_LLM);
          console.log(
            `[ChatWithCK] Confidence filter: ${filteredResults.length} of ${ranked.length} chunks kept ` +
              `(${relevant.length} RELEVANT >= ${RELEVANT_CONFIDENCE}) →`,
            filteredResults.map((r: any) => (rankScore(r) ?? 0).toFixed(2)).join(", "),
          );
        }
        let chunkTexts = filteredResults.map((r: any) => r.chunk_text ?? r.text ?? r.payload?.text ?? "").filter(Boolean);

        // Apply max_chunks limit — each question queries KB fresh for relevant results
        const maxChunks = modelConfig.max_chunks || 8;
        if (filteredResults.length > maxChunks) {
          console.log(`[ChatWithCK] Trimming chunks from ${filteredResults.length} to ${maxChunks}`);
          filteredResults = filteredResults.slice(0, maxChunks);
          chunkTexts = filteredResults.map((r: any) => r.chunk_text ?? r.text ?? r.payload?.text ?? "").filter(Boolean);
        }

        // Apply max_chunk_length limit — to the result objects actually sent to the model
        const maxLen = modelConfig.max_chunk_length || 1500;
        const clip = (t: string) => (t.length > maxLen ? t.substring(0, maxLen) + "..." : t);
        filteredResults = filteredResults.map((r: any) => {
          if (typeof r === "string") return clip(r);
          const out = { ...r };
          if (typeof out.chunk_text === "string") out.chunk_text = clip(out.chunk_text);
          if (typeof out.text === "string") out.text = clip(out.text);
          if (typeof out.payload?.text === "string") out.payload = { ...out.payload, text: clip(out.payload.text) };
          return out;
        });
        chunkTexts = chunkTexts.map(clip);

        // Char count comparison: how much was available vs how much is being sent
        const totalAvailableChars = searchResults.map((r: any) => (r.chunk_text ?? r.text ?? r.payload?.text ?? "").length).reduce((a: number, b: number) => a + b, 0);
        const totalSendingChars = filteredResults.map((r: any) => (r.chunk_text ?? r.text ?? r.payload?.text ?? "").length).reduce((a: number, b: number) => a + b, 0);
        const convHistoryChars = (conversationHistory || []).reduce((a, m) => a + m.content.length, 0);
        const savedChars = totalAvailableChars - totalSendingChars;

        console.log("[ChatWithCK] === LLM REQUEST ===");
        console.log(`[ChatWithCK] Query: "${searchQuery}"`);
        console.log(`[ChatWithCK] Chunks sending: ${filteredResults.length} of ${searchResults.length} (maxChunks=${maxChunks}, maxLen=${maxLen})`);
        console.log(`[ChatWithCK] Chars — available: ${totalAvailableChars}, sending: ${totalSendingChars}, saved: ${savedChars} (${totalAvailableChars > 0 ? Math.round((savedChars / totalAvailableChars) * 100) : 0}% reduction)`);
        console.log(`[ChatWithCK] ConvHistory chars: ${convHistoryChars} (${(conversationHistory || []).length} entries)`);
        console.log(`[ChatWithCK] Model: ${selectedModel}`);
        chunkTexts.forEach((t, i) => console.log(`[ChatWithCK] Chunk[${i}] (${t.length} chars): "${t.substring(0, 200)}${t.length > 200 ? "..." : ""}"`));
        console.log(`[ChatWithCK] ConversationHistory:`, conversationHistory || []);

        // Parse filteredResults early so source links are correct from the start of streaming
        const filteredParsed = parseSearchResults(filteredResults, selectedApiDetails?.apiName || "");

        const useStreaming = modelConfig.stream !== false;
        const isBedrock = isBedrockModel(selectedModel, availableModels);

        if (useStreaming) {
          // Layer 3: Streaming mode — SSE (route to Bedrock or Ollama)
          const streamEndpoint = isBedrock ? "/api/chat-with-ck/bedrock/stream" : "/api/chat-with-ck/ollama/stream";
          const response = await fetch(streamEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: searchQuery,
              searchResults: filteredResults,
              model: selectedModel,
              temperature: modelConfig.temperature,
              top_p: modelConfig.top_p,
              top_k: modelConfig.top_k,
              max_tokens: modelConfig.max_tokens,
              system_prompt: modelConfig.system_prompt,
              num_gpu: modelConfig.num_gpu,
              conversationHistory: conversationHistory || [],
            }),
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || errorData.message || `Ollama returned ${response.status}`);
          }

          const reader = response.body?.getReader();
          const decoder = new TextDecoder();
          let fullAnswer = "";
          let modelName = selectedModel;
          let totalDuration: number | undefined;
          let promptTextFromServer = "";
          let systemPromptFromServer = "";

          if (reader) {
            // Show streaming state immediately with correct filtered results for source links
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msgId ? { ...m, isRefining: false, isStreaming: true, content: "", model: selectedModel, answerSources: filteredParsed } : m
              )
            );

            let buffer = "";
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });

              // Process SSE lines
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                if (line.startsWith("data: ")) {
                  const jsonStr = line.slice(6).trim();
                  if (jsonStr === "[DONE]") continue;
                  try {
                    const chunk = JSON.parse(jsonStr);
                    if (chunk.error) {
                      // Surface streaming errors to the user
                      console.error("[ChatWithCK] Stream error from server:", chunk.error);
                      fullAnswer = `Error: ${chunk.error}`;
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === msgId ? { ...m, content: fullAnswer, ollamaError: chunk.error } : m
                        )
                      );
                    }
                    if (chunk.token) {
                      fullAnswer += chunk.token;
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === msgId ? { ...m, content: fullAnswer } : m
                        )
                      );
                    }
                    if (chunk.done) {
                      modelName = chunk.model || modelName;
                      totalDuration = chunk.total_duration;
                      promptTextFromServer = chunk.promptText || "";
                      systemPromptFromServer = chunk.systemPromptText || "";
                    }
                  } catch {
                    // Skip malformed SSE chunks
                  }
                }
              }
            }
          }

          const durationSec = totalDuration
            ? Number.parseFloat((totalDuration / 1e9).toFixed(1))
            : undefined;

          console.log("[ChatWithCK] === LLM RESPONSE ===");
          console.log(`[ChatWithCK] Answer length: ${fullAnswer.length} chars`);
          console.log(`[ChatWithCK] Answer preview: "${fullAnswer.substring(0, 200)}${fullAnswer.length > 200 ? "..." : ""}"`);
          console.log(`[ChatWithCK] Model used: ${modelName}, Duration: ${durationSec ?? "N/A"}s`);

          // Extract cited source indices from the answer (e.g. [Source 1], [Source 3])
          const citedIndices: number[] = [];
          Array.from(fullAnswer.matchAll(/\[Source (\d+)\]/gi)).forEach((m) => {
            const idx = parseInt(m[1], 10) - 1; // convert 1-based to 0-based
            if (!citedIndices.includes(idx)) citedIndices.push(idx);
          });
          if (citedIndices.length > 0 && sessionChunksRef.current) {
            sessionChunksRef.current.usedChunkIndices = citedIndices;
            console.log(`[ChatWithCK] LLM cited chunk indices (0-based): [${citedIndices.join(", ")}] — stored in cache`);
          }

          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    isStreaming: false,
                    content: fullAnswer || "Couldn't generate a summary.",
                    model: modelName,
                    ollamaDurationSec: durationSec,
                    promptText: promptTextFromServer,
                    systemPromptText: systemPromptFromServer,
                    answerSources: filteredParsed,
                    chunksSent: filteredResults.length,
                    totalChunksAvailable: searchResults.length,
                    charsSent: totalSendingChars,
                    totalAvailableChars,
                    conversationHistoryChars: convHistoryChars,
                  }
                : m
            )
          );
        } else {
          // Non-streaming fallback (route to Bedrock or Ollama)
          const nonStreamEndpoint = isBedrock ? "/api/chat-with-ck/bedrock" : "/api/chat-with-ck/ollama";
          const response = await fetch(nonStreamEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: searchQuery,
              searchResults: filteredResults,
              model: selectedModel,
              temperature: modelConfig.temperature,
              top_p: modelConfig.top_p,
              top_k: modelConfig.top_k,
              max_tokens: modelConfig.max_tokens,
              system_prompt: modelConfig.system_prompt,
              num_gpu: modelConfig.num_gpu,
              conversationHistory: conversationHistory || [],
            }),
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || errorData.message || `Ollama returned ${response.status}`);
          }

          const data = await response.json();
          console.log("[ChatWithCK] === LLM RESPONSE ===");
          console.log(`[ChatWithCK] Answer length: ${(data.answer || "").length} chars`);
          console.log(`[ChatWithCK] Answer preview: "${(data.answer || "").substring(0, 200)}${(data.answer || "").length > 200 ? "..." : ""}"`);
          console.log(`[ChatWithCK] Model used: ${data.model || selectedModel}`);
          // Extract cited source indices for follow-up context
          const nonStreamCited: number[] = [];
          const nonStreamMatches = (data.answer || "").matchAll(/\[Source (\d+)\]/gi);
          for (const m of nonStreamMatches) {
            const idx = parseInt(m[1], 10) - 1;
            if (!nonStreamCited.includes(idx)) nonStreamCited.push(idx);
          }
          if (nonStreamCited.length > 0 && sessionChunksRef.current) {
            sessionChunksRef.current.usedChunkIndices = nonStreamCited;
            console.log(`[ChatWithCK] LLM cited chunk indices (0-based): [${nonStreamCited.join(", ")}] — stored in cache`);
          }

          const durationSec = data.total_duration
            ? Number.parseFloat((data.total_duration / 1e9).toFixed(1))
            : undefined;

          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    isRefining: false,
                    content: data.answer || "Couldn't generate a summary.",
                    model: data.model || selectedModel,
                    ollamaDurationSec: durationSec,
                    promptText: data.promptText,
                    systemPromptText: data.systemPromptText,
                    answerSources: filteredParsed,
                    chunksSent: filteredResults.length,
                    totalChunksAvailable: searchResults.length,
                    charsSent: totalSendingChars,
                    totalAvailableChars,
                    conversationHistoryChars: convHistoryChars,
                  }
                : m
            )
          );
        }
      } catch (error) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  isRefining: false,
                  isStreaming: false,
                  ollamaError: error instanceof Error ? error.message : "Ollama refinement failed",
                }
              : m
          )
        );
      }
    },
    [selectedModel, modelConfig, availableModels, selectedApiDetails]
  );

  // --- Scope / Runtime filter handlers ---
  const runtimeFilterOptions = ["folder_id", "document_name", "creator", "source_path", "source_type"];

  const handleScopeFilterChange = (index: number, field: 'dimension' | 'value', value: string) => {
    setScopeFilters((prev) => prev.map((f, i) => {
      if (i !== index) return f;
      if (field === 'dimension' && f.isLocked) return f;
      return { ...f, [field]: value };
    }));
  };

  const handleRuntimeFilterChange = (index: number, field: 'dimension' | 'value', value: string) => {
    setRuntimeFilters((prev) => prev.map((f, i) => i === index ? { ...f, [field]: value } : f));
  };

  const addScopeFilter = (dim = '') => {
    setScopeFilters((prev) => {
      if (dim.trim() && prev.some((f) => f.dimension.trim() === dim.trim())) return prev;
      return [...prev, { dimension: dim, value: '' }];
    });
  };

  const removeScopeFilter = (index: number) => {
    setScopeFilters((prev) => prev[index]?.isLocked ? prev : prev.filter((_, i) => i !== index));
  };

  const addRuntimeFilter = (dim = '') => {
    setRuntimeFilters((prev) => {
      if (dim.trim() && prev.some((f) => f.dimension.trim() === dim.trim())) return prev;
      return [...prev, { dimension: dim, value: '' }];
    });
  };

  const removeRuntimeFilter = (index: number) => {
    setRuntimeFilters((prev) => prev.filter((_, i) => i !== index));
  };

  // --- Main send handler ---
  const handleSend = useCallback(async () => {
    if (!selectedApi || isLoading) return;
    const typedQuery = query.trim();
    if (!typedQuery && !hasActiveFilters) return;

    // A browse still needs something to show in the user's bubble and to give the
    // model context; the request itself goes out with an empty search term.
    const isBrowse = typedQuery.length === 0;
    const searchQuery = isBrowse ? `Browse: ${activeFilterSummary}` : typedQuery;
    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `asst-${Date.now()}`;

    setQuery("");
    setIsLoading(true);

    const userMsg: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: searchQuery,
      timestamp: new Date().toISOString(),
    };

    // History for follow-up questions. Turns whose answer was a refusal, an error or a
    // guardrail block are left out: fed back to the model they make it repeat the refusal
    // on the next question even when the new search results contain the answer.
    const NO_ANSWER = /outside the scope of the available documents|^Blocked by a guardrail|^Error:|^fetch failed/i;
    const finished = messages.filter((m) => m.content && !m.isSearching && !m.isRefining && !m.isStreaming && !m.ollamaError);
    const conversationHistory: { role: string; content: string }[] = [];
    finished.forEach((m, i) => {
      const answer = m.role === "user" ? finished[i + 1] : m;
      if (answer?.role === "assistant" && NO_ANSWER.test(answer.content.trim())) return;
      conversationHistory.push({ role: m.role, content: m.content });
    });

    // ─── Always hit KB search API for fresh, relevant results per question ───
    const loadingMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: new Date().toISOString(),
      isSearching: true,
      isBrowse,
    };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);

    const apiData = availableApis.find((api) => api.id === selectedApi);
    if (!apiData) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, isSearching: false, content: "Knowledge base not found.", searchFailed: true }
            : m
        )
      );
      setIsLoading(false);
      return;
    }

    const startTime = Date.now();
    let searchResultsRaw: any[] = [];

    // Strip control characters (U+0000–U+001F except \t, and U+007F) that cause JSON parse errors on the backend API
    const sanitizedQuery = searchQuery.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
    // A browse deliberately sends an empty search term — the filters do the work,
    // and the backend answers with the filtered set, unranked.
    const requestPayload: Record<string, any> = { search_term: isBrowse ? "" : sanitizedQuery };

    // Attach active scope filters
    const scopePayload = scopeFilters.reduce<Record<string, string>>((acc, f) => {
      if (f.dimension.trim() && f.value.trim()) acc[f.dimension.trim()] = f.value;
      return acc;
    }, {});
    if (Object.keys(scopePayload).length > 0) requestPayload.scope = scopePayload;

    // Attach active runtime filters
    const filtersPayload = runtimeFilters.reduce<Record<string, string>>((acc, f) => {
      if (f.dimension.trim() && f.value.trim()) acc[f.dimension.trim()] = f.value;
      return acc;
    }, {});
    if (Object.keys(filtersPayload).length > 0) requestPayload.filters = filtersPayload;

    // The server picks the endpoint, the role's consumer token and the demo
    // user's security groups (user_context) — the browser only names the API.
    const requestBody = {
      apiName: apiData.apiName,
      searchTerm: requestPayload.search_term,
      scope: requestPayload.scope,
      filters: requestPayload.filters,
    };

    try {
      console.log("[ChatWithCK] ===== OUTGOING API REQUEST =====");
      console.log("[ChatWithCK] Knowledge base:", apiData.apiName, "via access profile", apiData.roleLabel);
      console.log("[ChatWithCK] Original Query:", searchQuery);
      if (sanitizedQuery !== searchQuery) console.warn("[ChatWithCK] ⚠️ Query was sanitized — control chars removed. Original length:", searchQuery.length, "→ Sanitized length:", sanitizedQuery.length);

      // Scope filters — detailed tracking
      const activeScopeFilters = scopeFilters.filter((f) => f.dimension.trim() && f.value.trim());
      console.log(`[ChatWithCK] Scope Filters (${activeScopeFilters.length} active of ${scopeFilters.length} rows):`);
      if (activeScopeFilters.length > 0) {
        activeScopeFilters.forEach((f, i) => console.log(`[ChatWithCK]   • scope[${i}] ${f.dimension.trim()} = "${f.value.trim()}"${f.isLocked ? " (locked)" : ""}`));
        console.log("[ChatWithCK] Scope Payload (sent):", JSON.stringify(scopePayload, null, 2));
      } else {
        console.log("[ChatWithCK]   • (none) — no scope filters sent with this request");
      }

      // Runtime filters — detailed tracking
      const activeRuntimeFilters = runtimeFilters.filter((f) => f.dimension.trim() && f.value.trim());
      console.log(`[ChatWithCK] Runtime Filters (${activeRuntimeFilters.length} active of ${runtimeFilters.length} rows):`);
      if (activeRuntimeFilters.length > 0) {
        activeRuntimeFilters.forEach((f, i) => console.log(`[ChatWithCK]   • filter[${i}] ${f.dimension.trim()} = "${f.value.trim()}"`));
        console.log("[ChatWithCK] Filters Payload (sent):", JSON.stringify(filtersPayload, null, 2));
      } else {
        console.log("[ChatWithCK]   • (none) — no runtime filters sent with this request");
      }

      console.log("[ChatWithCK] Request Payload:", JSON.stringify(requestPayload, null, 2));
      console.log("[ChatWithCK] Full Request Body:", JSON.stringify(requestBody, null, 2));
      console.log("[ChatWithCK] ===================================");

      const response = await fetch("/api/chat/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(requestBody),
      });

      const elapsed = Date.now() - startTime;
      const responseData = await response.json();
      const statusCode = responseData.status || response.status;
      if (responseData?.code === "CHAT_SIGNED_OUT") {
        onSignedOutRef.current();
        return;
      }

      console.log("[ChatWithCK] ===== FULL API RESPONSE =====");
      console.log("[ChatWithCK] Status Code:", statusCode);
      console.log("[ChatWithCK] Response Data:", JSON.stringify(responseData, null, 2));
      console.log("[ChatWithCK] =============================");

      const rawResponse = {
        status: statusCode,
        statusText: responseData.statusText || response.statusText,
        success: statusCode >= 200 && statusCode < 300,
        url: responseData.url,
        timestamp: responseData.timestamp,
        requestBody: responseData.requestBody,
        data: responseData.data,
      };

      const responseHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "X-API-Version": "1.0",
        "X-Response-Time": `${elapsed}ms`,
      };

      searchResultsRaw = responseData.data?.results || (Array.isArray(responseData.data) ? responseData.data : []);
      console.log("[ChatWithCK] Search Results Raw Count:", searchResultsRaw.length);

      const parsedResults = parseSearchResults(searchResultsRaw, apiData.name);

      // Cache results for follow-up questions
      if (statusCode >= 200 && statusCode < 300 && searchResultsRaw.length > 0) {
        sessionChunksRef.current = {
          query: searchQuery,
          chunks: searchResultsRaw.map((r: any) => r.chunk_text ?? r.text ?? r.payload?.text ?? "").filter(Boolean),
          rawResults: searchResultsRaw,
          parsedResults,
          timestamp: Date.now(),
          usedChunkIndices: [], // populated after first LLM answer
        };
        console.log(`[ChatWithCK] Cached ${searchResultsRaw.length} chunks for follow-up questions`);
      }

      // Guardrail outcomes get their own wording — never the generic failure text,
      // and an outage is never reported as "blocked" (GRD-30..33).
      const guardrailOutcome = readGuardrailOutcome(statusCode, responseData);
      const isCbAdmin = cbRole === "admin";
      const guardrail =
        guardrailOutcome.kind === "none"
          ? undefined
          : isCbAdmin
            ? guardrailOutcome
            : { kind: guardrailOutcome.kind };
      if (guardrail) console.warn("[ChatWithCK] Guardrail outcome:", guardrailOutcome);
      const degraded = readDegraded(responseData.data ?? responseData);

      // 7.3 step 7: show the refusal in plain words (revoked grant, 400 from the backend…).
      const searchOk = statusCode >= 200 && statusCode < 300;
      const failureText = guardrail
        ? guardrailOutcomeText(guardrail, isCbAdmin)
        : searchOk
          ? undefined
          : String(responseData.data?.message || responseData.message || `Search failed (${statusCode})`);

      // Show API response IMMEDIATELY — don't wait for LLM
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                isSearching: false,
                ...(failureText ? { searchFailed: true, content: failureText } : {}),
                ...(guardrail ? { guardrail } : {}),
                ...(degraded.length ? { degraded } : {}),
                statusCode,
                responseTime: elapsed,
                rawResponse,
                results: parsedResults,
                headers: responseHeaders,
                isRefining: statusCode >= 200 && statusCode < 300 && parsedResults.length > 0,
                model: selectedModel,
              }
            : m
        )
      );

      // Fire LLM refinement in background (non-blocking)
      if (statusCode >= 200 && statusCode < 300 && searchResultsRaw.length > 0) {
        setIsLoading(false);
        refineWithOllama(assistantMsgId, searchQuery, searchResultsRaw, conversationHistory);
        return;
      }
    } catch {
      const elapsed = Date.now() - startTime;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                isSearching: false,
                searchFailed: true,
                statusCode: 500,
                responseTime: elapsed,
                content: "Couldn't reach the search API. Please check your connection and try again.",
              }
            : m
        )
      );
    }

    setIsLoading(false);
  }, [selectedApi, query, isLoading, availableApis, refineWithOllama, selectedModel, messages, parseSearchResults, scopeFilters, runtimeFilters, hasActiveFilters, activeFilterSummary, cbRole]);

  const handleRetryOllama = useCallback(
    (msgId: string, userQuery: string, rawResults: any[]) => {
      refineWithOllama(msgId, userQuery, rawResults);
    },
    [refineWithOllama]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Download a specific session as .md file
  const handleDownloadSession = useCallback((session: ChatSession) => {
    const completed = session.messages.filter((m) => m.content && !m.isSearching && !m.isRefining && !m.isStreaming && !m.ollamaError);
    if (!completed.length) return;
    const kb = session.knowledgeBase ?? "unknown";
    const lines: string[] = [
      `# Chat History — ${kb}`,
      `> Model: ${session.model ?? "N/A"}  |  Exported: ${new Date().toLocaleString()}`,
      "",
    ];
    completed.forEach((m) => {
      const ts = m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : "";
      if (m.role === "user") {
        lines.push(`## Q [${ts}]`);
        lines.push(m.content);
      } else {
        lines.push(`### A [${ts}]`);
        lines.push(m.content);
      }
      lines.push("");
    });
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-${kb.replace(/\s+/g, "-")}-${session.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Download chat history as .md file
  const handleDownloadHistory = useCallback(() => {
    const completed = messages.filter((m) => m.content && !m.isSearching && !m.isRefining && !m.isStreaming && !m.ollamaError);
    if (!completed.length) return;
    const kb = selectedApi ? (availableApis.find((a) => a.id === selectedApi)?.name ?? selectedApi) : "unknown";
    const lines: string[] = [
      `# Chat History — ${kb}`,
      `> Model: ${selectedModel}  |  Exported: ${new Date().toLocaleString()}`,
      "",
    ];
    completed.forEach((m) => {
      const ts = m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : "";
      if (m.role === "user") {
        lines.push(`## Q [${ts}]`);
        lines.push(m.content);
      } else {
        lines.push(`### A [${ts}]`);
        lines.push(m.content);
      }
      lines.push("");
    });
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-history-${kb.replace(/\s+/g, "-")}-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, [messages, selectedApi, availableApis, selectedModel]);

  // Find original user query for a given assistant message
  const findUserQuery = (assistantMsgId: string): string => {
    const idx = messages.findIndex((m) => m.id === assistantMsgId);
    if (idx > 0) return messages[idx - 1].content;
    return "";
  };

  // =====================================================================
  // Computed filter values
  // =====================================================================

  const dimensionOptions: string[] = Array.isArray(apiConfig?.scope?.dimensions)
    ? apiConfig.scope.dimensions.filter((d: any) => d?.binding === 'optional').map((d: any) => d.name).filter(Boolean)
    : [];

  const runtimeFilterOptionSet = new Set(runtimeFilterOptions);
  const runtimeScopeDimensions: any[] = Array.isArray(apiConfig?.scope?.dimensions)
    ? apiConfig.scope.dimensions.filter((d: any) => Boolean(d?.name) && !runtimeFilterOptionSet.has(d.name))
    : [];

  const runtimeDimensionDropdownOptions: string[] = Array.from(new Set([
    ...runtimeFilterOptions,
    ...(Array.isArray(apiConfig?.scope?.dimensions) ? apiConfig.scope.dimensions.map((d: any) => d?.name).filter(Boolean) : []),
  ]));

  const activeScopeCount = scopeFilters.filter((f) => f.dimension.trim() && f.value.trim()).length;
  const activeRuntimeCount = runtimeFilters.filter((f) => f.dimension.trim() && f.value.trim()).length;
  const activeFilterCount = activeScopeCount + activeRuntimeCount;
  // `hasActiveFilters` is declared with the filter state above — the send handler
  // needs it, and a const declared here would be in its temporal dead zone.

  // =====================================================================
  // Render
  // =====================================================================

  return (
    <div
      ref={wrapperRef}
      style={containerHeight ? { height: containerHeight } : undefined}
      className="chat-shell-bg flex overflow-hidden"
    >
      <ResizablePanelGroup direction="horizontal" className="flex-1 overflow-hidden">
      {/* ==================== Left Sidebar: Session History ==================== */}
      <ResizablePanel
        defaultSize={18}
        minSize={0}
        maxSize={35}
        collapsible
        collapsedSize={0}
        onCollapse={() => setSidebarOpen(false)}
        onExpand={() => setSidebarOpen(true)}
        className={cn(!sidebarOpen && "hidden")}
      >
      <div
        className={cn(
          "glass-surface h-full border-r flex flex-col overflow-hidden",
        )}
      >
        {sidebarOpen && (
          <>
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 shrink-0">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10">
                  <History className="h-3.5 w-3.5 text-primary" />
                </span>
                <span className="text-xs font-semibold text-foreground">Chat History</span>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" className="h-7 w-7 p-0" title="New Chat" onClick={startNewSession}>
                  <Plus className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" className="h-7 w-7 p-0" title="Close sidebar" onClick={() => setSidebarOpen(false)}>
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {sessions.length === 0 ? (
                  <div className="text-center py-8 px-3">
                    <MessageSquare className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-[11px] text-muted-foreground">No previous chats yet</p>
                    <p className="text-[10px] text-muted-foreground/60 mt-0.5">Start a conversation to see history here</p>
                  </div>
                ) : (
                  sessions.map((session) => (
                    <div
                      key={session.id}
                      className={cn(
                        "group flex items-start gap-1.5 rounded-lg px-2 py-1.5 cursor-pointer transition-colors",
                        activeSessionId === session.id
                          ? "bg-primary/10 border border-primary/20"
                          : "hover:bg-muted/60"
                      )}
                      onClick={() => loadSession(session)}
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-medium text-foreground leading-snug whitespace-normal break-words">
                          {session.title}
                        </p>
                        <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                          {session.knowledgeBase && (
                            <span className="text-[9px] text-muted-foreground truncate max-w-[120px]">{session.knowledgeBase}</span>
                          )}
                          <span className="text-[9px] text-muted-foreground">
                            {new Date(session.timestamp).toLocaleDateString([], { month: "short", day: "numeric" })}
                          </span>
                        </div>
                        {/* Action icons — shown below text */}
                        <div className="mt-1 flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-5 w-5 p-0 shrink-0 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            title="Download session (.md)"
                            onClick={(e) => { e.stopPropagation(); handleDownloadSession(session); }}
                          >
                            <Download className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-5 w-5 p-0 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            title="Delete session"
                            onClick={(e) => { e.stopPropagation(); deleteSession(session.id); }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </>
        )}
      </div>
      </ResizablePanel>
      {sidebarOpen && <ResizableHandle withHandle />}

      {/* ==================== Main Chat Area ==================== */}
      <ResizablePanel defaultSize={previewResult ? 42 : 82} minSize={30} className="flex flex-col overflow-hidden min-w-0">
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full">
        {/* Header — Row 1: Title + Mode Toggle */}
        <div className="glass-surface border-b shrink-0">
          <div className="flex items-center gap-3 px-4 py-2.5">
            {!sidebarOpen && (
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0 shrink-0" title="Open sidebar" onClick={() => setSidebarOpen(true)}>
                <PanelLeft className="h-4 w-4" />
              </Button>
            )}
            <div className="glass-accent flex h-8 w-8 items-center justify-center rounded-xl text-white shrink-0">
              <MessageSquare className="h-4 w-4" />
            </div>
            <h1 className="text-sm font-semibold tracking-tight text-foreground whitespace-nowrap">Knowledge Assistant</h1>

            {/* KA-4: demo user, their roles, and "Switch user" */}
            {basic ? (
              <div className="mx-auto" />
            ) : (
              <ChatUserChip me={chatUser} onSwitchUser={onSwitchUser} />
            )}

            {/* Right-side action buttons */}
            <div className="flex items-center gap-1 shrink-0 ml-auto">
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0" title="New Chat" onClick={startNewSession}>
                <Plus className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 w-7 p-0 shrink-0"
                title="Model Configuration"
                onClick={() => setShowConfigDialog(true)}
              >
                <Settings2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Header — Row 2: Context-dependent controls */}
          <div className="flex items-center gap-3 px-4 py-2 bg-background/30 border-t border-border/40">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">Knowledge Base:</span>
                <Select value={selectedApi} onValueChange={setSelectedApi} disabled={isLoadingApis || messages.length > 0}>
                  <SelectTrigger className={cn("w-[200px] xl:w-[260px] text-xs h-7 border-border", messages.length > 0 ? "bg-muted/60 opacity-80 cursor-not-allowed" : "bg-background")}>
                    <SelectValue
                      placeholder={(() => {
                        if (isLoadingApis) return "Loading...";
                        if (availableApis.length === 0) return "No APIs";
                        return "Select Knowledge Base";
                      })()}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingApis && (
                      <div className="flex items-center justify-center p-2">
                        <LoadingSpinner size="sm" className="mr-2" />
                        <span className="text-sm text-muted-foreground">Loading...</span>
                      </div>
                    )}
                    {!isLoadingApis && availableApis.length === 0 && (
                      <div className="p-2 text-center text-sm text-muted-foreground">No knowledge bases available</div>
                    )}
                    {!isLoadingApis &&
                      availableApis.length > 0 &&
                      availableApis.map((api) => (
                        <SelectItem key={api.id} value={api.id}>
                          <span className="flex items-center gap-1.5">
                            <span className="font-medium">{api.name}</span>
                            {api.secured && (
                              <span title="Secured — results follow your security groups" className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                                <Lock className="h-3 w-3" />
                                Secured
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {messages.length > 0 && (
                  <span
                    className="flex items-center gap-1 text-[10px] text-muted-foreground select-none"
                    title="Knowledge Base is locked for this session. Start a new chat (+ button) to switch."
                  >
                    <Lock className="h-3 w-3 shrink-0" />
                    <span className="hidden sm:inline">Locked</span>
                  </span>
                )}
                {selectedApi && (
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-7 px-2 text-xs shrink-0 gap-1",
                      hasActiveFilters && "border-primary text-primary bg-primary/5"
                    )}
                    title="Configure scope / runtime filters"
                    onClick={() => setShowFiltersModal(true)}
                  >
                    <Filter className="h-3.5 w-3.5" />
                    {hasActiveFilters ? `Scope Filter (${activeFilterCount})` : "Scope Filter"}
                  </Button>
                )}
                {selectedApiDetails?.secured && (
                  <span
                    className="flex items-center gap-1 text-[10px] font-medium text-emerald-700 select-none"
                    title={`Secured: results follow your security groups. Served by the ${selectedApiDetails.roleLabel} access profile.`}
                  >
                    <Lock className="h-3 w-3 shrink-0" />
                    <span className="hidden lg:inline">Secured</span>
                  </span>
                )}
              </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">Model:</span>
              <Select value={selectedModel} onValueChange={(val) => { setSelectedModel(val); setModelConfig(prev => ({ ...prev, model: val })); }}>
                <SelectTrigger className="w-[180px] xl:w-[220px] text-xs h-7 bg-background border-border">
                  <SelectValue placeholder={isLoadingModels ? "Loading..." : "Select model"} />
                </SelectTrigger>
                <SelectContent>
                  {isLoadingModels && (
                    <div className="flex items-center justify-center p-2">
                      <LoadingSpinner size="sm" className="mr-2" />
                      <span className="text-sm text-muted-foreground">Loading models...</span>
                    </div>
                  )}
                  {!isLoadingModels && availableModels.length === 0 && (
                    <SelectItem value={DEFAULT_MODEL}>{DEFAULT_MODEL}</SelectItem>
                  )}
                  {!isLoadingModels && (() => {
                    const ollamaModels = availableModels.filter((m) => m.provider !== "bedrock");
                    const bedrockModels = availableModels.filter((m) => m.provider === "bedrock");
                    return (
                      <>
                        {ollamaModels.length > 0 && (
                          <>
                            <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Ollama (Local)</div>
                            {ollamaModels.map((m) => (
                              <SelectItem key={m.name} value={m.name}>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-medium">{m.name}</span>
                                  {m.paramSize && (
                                    <span className="text-muted-foreground text-[10px]">
                                      {m.paramSize}
                                    </span>
                                  )}
                                  {m.size && (
                                    <span className="text-muted-foreground text-[10px]">
                                      ({(m.size / 1e9).toFixed(1)}GB)
                                    </span>
                                  )}
                                </div>
                              </SelectItem>
                            ))}
                          </>
                        )}
                        {bedrockModels.length > 0 && (
                          <>
                            <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-t border-border mt-1 pt-1.5">AWS Bedrock (Cloud)</div>
                            {bedrockModels.map((m) => (
                              <SelectItem key={m.name} value={m.name}>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-medium">{m.label ?? m.name}</span>
                                  <span className="text-[9px] font-semibold px-1.5 py-0 rounded-full uppercase tracking-wide bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">
                                    bedrock
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                          </>
                        )}
                      </>
                    );
                  })()}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* ===== Scope / Runtime Filters Dialog ===== */}
        <Dialog open={showFiltersModal} onOpenChange={setShowFiltersModal}>
          <DialogContent className="glass-dialog max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-0 gap-0">
            {/* Fixed header */}
            <DialogHeader className="flex flex-row items-center justify-between px-5 py-3.5 border-b shrink-0">
              <DialogTitle className="text-sm font-semibold flex items-center gap-2 m-0">
                <SlidersHorizontal className="h-4 w-4 text-primary shrink-0" />
                Search Filters
                {selectedApiDetails && (
                  <span className="text-xs text-muted-foreground font-normal truncate max-w-[200px]">
                    — {selectedApiDetails.name}
                  </span>
                )}
                <span className="ml-1 inline-flex h-4 w-4 items-center justify-center shrink-0">
                  {isLoadingConfig ? <LoadingSpinner size="sm" /> : null}
                </span>
              </DialogTitle>
              <DialogClose asChild>
                <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </DialogHeader>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {/* ── Scope Filter ── */}
              <Accordion type="single" collapsible defaultValue="scope" className="w-full border-none">
                <AccordionItem value="scope" className="border border-border/60 rounded-xl bg-card/50 overflow-visible">
                  <AccordionTrigger className="hover:no-underline py-3 px-4 text-sm font-medium">
                    Scope Filter
                  </AccordionTrigger>
                  <AccordionContent className="border-t border-border/60 bg-transparent overflow-visible">
                    <div className="space-y-3 p-3">
                      {/* Declared dimensions info box */}
                      {apiConfig?.scope?.dimensions && Array.isArray(apiConfig.scope.dimensions) && apiConfig.scope.dimensions.length > 0 && (
                        <div className="rounded-xl border border-blue-200/70 bg-blue-50/70 dark:border-blue-800/50 dark:bg-blue-950/30 p-3 text-sm font-semibold text-blue-700 dark:text-blue-300">
                          DECLARED DIMENSIONS
                          <div className="space-y-2 mt-2">
                            {apiConfig.scope.dimensions.map((dim: any, idx: number) => (
                              <div key={idx} className="grid grid-cols-12 gap-1 p-1 text-sm items-center font-normal">
                                <div className="col-span-3 font-medium text-blue-800">{dim.name || '-'}</div>
                                <div className="col-span-6 text-foreground">
                                  {dim.metadata_key != null
                                    ? `${dim.source || '-'}.${dim.metadata_key || '-'}`
                                    : (dim.source || '-')}
                                </div>
                                <div className={cn("col-span-2 text-xs mx-3",
                                  dim.binding === "required" ? "text-red-600" :
                                  dim.binding === "fixed" ? "text-green-600" : "text-foreground"
                                )}>
                                  {dim.binding}
                                </div>
                                <div className="col-span-1 flex items-center justify-end">
                                  {dim.binding === "optional" && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => addScopeFilter(dim.name || '')}
                                      className="h-6 w-6 p-0"
                                    >
                                      <Plus className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Scope filter rows */}
                      <div className="space-y-2">
                        {scopeFilters.map((filter, index) => (
                          <div key={index} className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-5">
                              {filter.isLocked ? (
                                <Input
                                  value={filter.dimension}
                                  placeholder="dimension"
                                  className="h-8 text-xs bg-muted"
                                  disabled
                                  readOnly
                                />
                              ) : dimensionOptions.length > 0 ? (
                                <Select
                                  value={filter.dimension}
                                  onValueChange={(val) => handleScopeFilterChange(index, 'dimension', val)}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="dimension" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {dimensionOptions
                                      .filter((opt: string) => !scopeFilters.some((f, fi) => fi !== index && f.dimension.trim() === opt.trim()))
                                      .map((opt: string) => (
                                        <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Input
                                  value={filter.dimension}
                                  onChange={(e) => handleScopeFilterChange(index, 'dimension', e.target.value)}
                                  placeholder="dimension"
                                  className="h-8 text-xs"
                                />
                              )}
                            </div>
                            <div className="col-span-5">
                              <Input
                                value={filter.value}
                                onChange={(e) => handleScopeFilterChange(index, 'value', e.target.value)}
                                placeholder="value"
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="col-span-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full h-8 text-xs"
                                onClick={() => removeScopeFilter(index)}
                                disabled={filter.isLocked}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => addScopeFilter()} className="text-xs">
                        <Plus className="h-3.5 w-3.5 mr-1" />Add scope filter
                      </Button>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>

              {/* ── Runtime Filters ── */}
              <Accordion type="single" collapsible defaultValue="runtime" className="w-full border-none">
                <AccordionItem value="runtime" className="border border-border/60 rounded-xl bg-card/50 overflow-visible">
                  <AccordionTrigger className="hover:no-underline py-3 px-4 text-sm font-medium">
                    Runtime Filters
                  </AccordionTrigger>
                  <AccordionContent className="border-t border-border/60 bg-transparent overflow-visible">
                    <div className="space-y-3 p-3">
                      {/* Available filters info box */}
                      <div className="rounded-xl border border-blue-200/70 bg-blue-50/70 dark:border-blue-800/50 dark:bg-blue-950/30 p-3 text-sm font-semibold text-blue-700 dark:text-blue-300">
                        AVAILABLE FILTERS
                        <div className="space-y-2 mt-2">
                          {runtimeFilterOptions.map((name: string, idx: number) => (
                            <div key={idx} className="grid grid-cols-3 gap-3 p-1 text-sm items-center font-normal">
                              <div className="font-medium text-blue-800">{name}</div>
                              <div className="text-foreground">{name}</div>
                              <div className="flex items-center justify-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => addRuntimeFilter(name)}
                                  className="h-6 w-6 p-0"
                                >
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          ))}
                          {runtimeScopeDimensions.map((dim: any, idx: number) => (
                            <div key={`rdim-${idx}`} className="grid grid-cols-3 gap-3 p-1 text-sm items-center font-normal">
                              <div className="font-medium text-blue-800">{dim.name}</div>
                              <div className="text-foreground">
                                {dim.metadata_key != null
                                  ? `${dim.source}.${dim.metadata_key}`
                                  : (dim.source || '-')}
                              </div>
                              <div className="flex items-center justify-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => addRuntimeFilter(dim.name || '')}
                                  className="h-6 w-6 p-0"
                                >
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="text-xs text-muted-foreground font-normal mt-2">
                          Filters narrow results within the active scope. Built-in filters work even when the API has no declared scope dimensions.
                        </div>
                      </div>

                      {/* Runtime filter rows */}
                      <div className="space-y-2">
                        {runtimeFilters.map((filter, index) => (
                          <div key={index} className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-5">
                              {runtimeDimensionDropdownOptions.length > 0 ? (
                                <Select
                                  value={filter.dimension}
                                  onValueChange={(val) => handleRuntimeFilterChange(index, 'dimension', val)}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="dimension" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {runtimeDimensionDropdownOptions.map((opt: string) => (
                                      <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Input
                                  value={filter.dimension}
                                  onChange={(e) => handleRuntimeFilterChange(index, 'dimension', e.target.value)}
                                  placeholder="dimension"
                                  className="h-8 text-xs"
                                />
                              )}
                            </div>
                            <div className="col-span-5">
                              <Input
                                value={filter.value}
                                onChange={(e) => handleRuntimeFilterChange(index, 'value', e.target.value)}
                                placeholder="value"
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="col-span-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full h-8 text-xs"
                                onClick={() => removeRuntimeFilter(index)}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => addRuntimeFilter()} className="text-xs">
                        <Plus className="h-3.5 w-3.5 mr-1" />Add runtime filter
                      </Button>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>

            {/* Fixed footer */}
            <div className="flex items-center justify-between px-5 py-3 border-t shrink-0 bg-muted/20">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground hover:text-destructive"
                onClick={() => {
                  setScopeFilters([{ dimension: '', value: '' }]);
                  setRuntimeFilters([{ dimension: '', value: '' }]);
                }}
              >
                Clear all filters
              </Button>
              <Button size="sm" className="text-xs" onClick={() => setShowFiltersModal(false)}>
                Apply & Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Model Configuration Dialog */}
        <ModelConfigDialog
          open={showConfigDialog}
          onOpenChange={setShowConfigDialog}
          config={modelConfig}
          onSave={saveModelConfig}
          isSaving={isSavingConfig}
          availableModels={availableModels}
          sharedSave={canSaveSharedConfig}
        />

        {/* ===== Chat + Document Preview side-by-side ===== */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* Chat column — fills the ResizablePanel entirely */}
          <div className="flex flex-col overflow-hidden flex-1">
            {/* Chat area */}
            <ScrollArea className="flex-1 bg-transparent">
              {messages.length === 0 ? (
                <WelcomeScreen
                  hasApiSelected={!!selectedApi}
                  apiName={selectedApiDetails?.apiName}
                  apisError={apisError}
                  notice={noAccessMessage}
                />
              ) : (
                <div className="mx-auto px-4 sm:px-6 py-5 space-y-6" style={{ maxWidth: previewResult ? "none" : "1000px" }}>
                  {messages.map((msg) =>
                    msg.role === "user" ? (
                      <UserBubble key={msg.id} message={msg} />
                    ) : (
                      <AssistantBubble
                        key={msg.id}
                        message={msg}
                        onCopy={copyText}
                        copiedId={copiedId}
                        onPreviewDocument={setPreviewResult}
                        onRetryOllama={() =>
                          handleRetryOllama(
                            msg.id,
                            findUserQuery(msg.id),
                            msg.rawResponse?.data?.results || []
                          )
                        }
                      />
                    )
                  )}
                  <div ref={chatEndRef} />
                </div>
              )}
            </ScrollArea>

            {/* Input bar */}
            <div className="glass-surface border-t px-4 sm:px-6 py-3 shrink-0">
              <div className="mx-auto" style={{ maxWidth: previewResult ? "none" : "1000px" }}>
                {publicOnlyNote && (
                  <p className="mb-1.5 flex items-center justify-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                    <Info className="h-3 w-3 shrink-0" />
                    {publicOnlyNote}
                  </p>
                )}
                <div className="flex items-end gap-2">
                  {/* Download history */}
                  <Button
                    onClick={handleDownloadHistory}
                    disabled={!messages.some((m) => m.content && !m.isSearching && !m.isRefining && !m.isStreaming && !m.ollamaError)}
                    size="icon"
                    variant="outline"
                    title="Download chat history (.md)"
                    className="h-11 w-11 rounded-2xl bg-card/60 backdrop-blur shrink-0"
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                  <div className="flex-1 relative">
                    <textarea
                      ref={inputRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        noAccessMessage
                          ? "No knowledge base available for this user"
                          : !selectedApi
                          ? "Select a knowledge base to get started..."
                          : hasActiveFilters
                            ? "Ask a question, or send with no question to browse your filters..."
                            : "Ask a question about your documents..."
                      }
                      disabled={!selectedApi || isLoading}
                      className="w-full min-h-[44px] max-h-[120px] resize-none rounded-2xl border border-border/70 bg-background/70 py-3 px-4 text-sm text-foreground shadow-sm backdrop-blur transition-all focus:border-primary focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 placeholder:text-muted-foreground disabled:opacity-50"
                      rows={1}
                    />
                  </div>
                  <Button
                    onClick={handleSend}
                    disabled={(!query.trim() && !hasActiveFilters) || !selectedApi || isLoading}
                    title={!query.trim() && hasActiveFilters ? `Browse: ${activeFilterSummary}` : undefined}
                    size="icon"
                    className="glass-accent h-11 w-11 rounded-2xl border-0 text-white hover:opacity-95 shrink-0 disabled:opacity-40"
                  >
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground text-center mt-1">
                  Powered by {selectedModel}{isBedrockModel(selectedModel, availableModels) ? " (AWS Bedrock)" : " (Ollama)"} · Press Enter to send
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      </ResizablePanel>

      {/* ==================== Document Preview Panel ==================== */}
      {previewResult && (
        <>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={40} minSize={25} maxSize={60}>
            <DocumentPreviewPanel
              result={previewResult}
              onClose={() => setPreviewResult(null)}
            />
          </ResizablePanel>
        </>
      )}
      </ResizablePanelGroup>
    </div>
  );
}

// =====================================================================
// Welcome Screen
// =====================================================================

function WelcomeScreen({
  hasApiSelected,
  apiName,
  apisError,
  notice,
}: {
  readonly hasApiSelected: boolean;
  readonly apiName?: string;
  readonly apisError: Error | null;
  /** KA-8: why this user cannot chat yet. */
  readonly notice?: string | null;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center px-8 py-20">
      <div className="glass-accent flex h-16 w-16 items-center justify-center rounded-3xl text-white">
        <Sparkles className="h-8 w-8" />
      </div>
      <div className="space-y-2 max-w-md">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">Welcome to Knowledge Assistant</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {hasApiSelected
            ? `You're connected to "${apiName}". Ask any question and I'll search your documents and summarize the answer.`
            : "Select a knowledge base from the dropdown above, then ask any question to get started."}
        </p>
      </div>
      {apisError && (
        <p className="text-xs text-destructive">
          Couldn't load knowledge bases: {apisError instanceof Error ? apisError.message : "Unknown error"}
        </p>
      )}
      {notice && (
        <p className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {notice}
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2 w-full max-w-lg">
        {[
          { icon: BookOpen, title: "Select Knowledge Base", desc: "Choose which document collection to search" },
          { icon: Search, title: "Ask Your Question", desc: "Type a question in natural language" },
          { icon: Sparkles, title: "Get Smart Answers", desc: "AI reads results and gives a summary" },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="glass-card glass-hover flex flex-col items-center gap-2.5 rounded-2xl p-5 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
              <Icon className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-xs font-semibold text-foreground">{title}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =====================================================================
// User Bubble
// =====================================================================

function UserBubble({ message }: { readonly message: ChatMessage }) {
  return (
    <div className="flex justify-end">
      <div className="flex items-start gap-2.5 max-w-[60%]">
        <div className="glass-accent rounded-2xl rounded-br-md text-white px-5 py-3">
          <p className="text-[15px] leading-relaxed">{message.content}</p>
          <p className="text-[10px] opacity-70 mt-1.5 text-right">
            {new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 border border-primary/20 mt-0.5">
          <User className="h-4 w-4 text-primary" />
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// Usage Info Dialog
// =====================================================================

function UsageInfoDialog({ message }: { readonly message: ChatMessage }) {
  const [open, setOpen] = useState(false);

  const formatNumber = (n?: number) => n?.toLocaleString() ?? "-";

  // Calculate derived values
  const chunksSent = message.chunksSent ?? 0;
  const totalChunks = message.totalChunksAvailable ?? 0;
  const charsSent = message.charsSent ?? 0;
  const totalChars = message.totalAvailableChars ?? 0;
  const convHistoryChars = message.conversationHistoryChars ?? 0;

  // Calculate percentages
  const chunkPercent = totalChunks > 0 ? Math.round((chunksSent / totalChunks) * 100) : 0;
  const charPercent = totalChars > 0 ? Math.round((charsSent / totalChars) * 100) : 0;
  const savingsPercent = totalChars > 0 ? Math.round(((totalChars - charsSent) / totalChars) * 100) : 0;

  // Estimate tokens (roughly 1 token per 4 characters for English text)
  const estimatedInputTokens = Math.ceil((charsSent + convHistoryChars) / 4);
  const estimatedOutputTokens = message.content ? Math.ceil(message.content.length / 4) : 0;
  const estimatedTotalTokens = estimatedInputTokens + estimatedOutputTokens;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-primary transition-colors ml-1"
          title="View usage details"
        >
          <Info className="w-3 h-3" />
          <span>Details</span>
        </button>
      </DialogTrigger>
      <DialogContent className="glass-dialog sm:max-w-xl md:max-w-2xl lg:max-w-3xl w-[95vw] max-h-[90vh] p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b bg-muted/30 flex flex-row items-center justify-between">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Info className="w-5 h-5 text-primary" />
            Query Usage Details
          </DialogTitle>
          <DialogClose asChild>
            <button className="rounded-full p-2 hover:bg-muted transition-colors" aria-label="Close">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </DialogClose>
        </DialogHeader>

        <div className="overflow-y-auto px-6 py-5 space-y-6 max-h-[calc(90vh-80px)]">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-900/30 dark:to-blue-800/20 rounded-xl p-4 border border-blue-200 dark:border-blue-800/50">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 uppercase tracking-wider">Chunks</span>
                <span className="text-[11px] text-blue-600 dark:text-blue-400">{chunkPercent}%</span>
              </div>
              <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">{formatNumber(chunksSent)}</p>
              <p className="text-xs text-blue-600/70 dark:text-blue-400/70 mt-1">of {formatNumber(totalChunks)} available</p>
            </div>

            <div className="bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-900/30 dark:to-purple-800/20 rounded-xl p-4 border border-purple-200 dark:border-purple-800/50">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-purple-700 dark:text-purple-300 uppercase tracking-wider">Characters</span>
                <span className="text-[11px] text-purple-600 dark:text-purple-400">{charPercent}%</span>
              </div>
              <p className="text-2xl font-bold text-purple-700 dark:text-purple-300">{formatNumber(charsSent)}</p>
              <p className="text-xs text-purple-600/70 dark:text-purple-400/70 mt-1">of {formatNumber(totalChars)} available</p>
            </div>

            <div className="bg-gradient-to-br from-green-50 to-green-100 dark:from-green-900/30 dark:to-green-800/20 rounded-xl p-4 border border-green-200 dark:border-green-800/50">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-green-700 dark:text-green-300 uppercase tracking-wider">Est. Tokens</span>
                <span className="text-[11px] text-green-600 dark:text-green-400">Total</span>
              </div>
              <p className="text-2xl font-bold text-green-700 dark:text-green-300">{formatNumber(estimatedTotalTokens)}</p>
              <p className="text-xs text-green-600/70 dark:text-green-400/70 mt-1">{formatNumber(estimatedInputTokens)} in + {formatNumber(estimatedOutputTokens)} out</p>
            </div>
          </div>

          {/* Progress Bars Section */}
          <div className="space-y-4 bg-muted/20 rounded-xl p-4">
            {/* Chunks Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-foreground">Chunks Sent to LLM</span>
                <span className="text-muted-foreground">{chunksSent} / {totalChunks}</span>
              </div>
              <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-blue-600 rounded-full transition-all duration-500"
                  style={{ width: `${chunkPercent}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {chunkPercent}% of available chunks sent to the model · {totalChunks - chunksSent} chunks filtered out
              </p>
            </div>

            {/* Characters Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-foreground">Character Usage</span>
                <span className="text-muted-foreground">{formatNumber(charsSent)} / {formatNumber(totalChars)}</span>
              </div>
              <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-500 to-purple-600 rounded-full transition-all duration-500"
                  style={{ width: `${charPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{charPercent}% of characters utilized</span>
                <span className="text-green-600 dark:text-green-400 font-medium flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {savingsPercent}% saved by chunk optimization
                </span>
              </div>
            </div>
          </div>

          {/* Token Calculation Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-foreground">Token Usage Calculation</h4>
              <span className="text-[10px] px-2 py-0.5 bg-muted rounded-full text-muted-foreground">Estimated</span>
            </div>

            <div className="bg-muted/30 rounded-xl p-4 space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Tokens are estimated using the standard approximation of <span className="font-medium text-foreground">1 token ≈ 4 characters</span> for English text.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-background rounded-lg p-3 border">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500" />
                    <span className="text-xs font-medium text-muted-foreground">Input Tokens</span>
                  </div>
                  <p className="text-lg font-semibold text-foreground">{formatNumber(estimatedInputTokens)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    ({formatNumber(charsSent)} chunks + {formatNumber(convHistoryChars)} history) ÷ 4
                  </p>
                </div>

                <div className="bg-background rounded-lg p-3 border">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-green-500" />
                    <span className="text-xs font-medium text-muted-foreground">Output Tokens</span>
                  </div>
                  <p className="text-lg font-semibold text-foreground">{formatNumber(estimatedOutputTokens)}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {formatNumber(message.content?.length || 0)} response chars ÷ 4
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-dashed">
                <span className="text-xs font-medium text-foreground">Total Estimated Tokens</span>
                <span className="text-base font-bold text-primary">{formatNumber(estimatedTotalTokens)}</span>
              </div>
            </div>

            <p className="text-[10px] text-muted-foreground italic">
              Note: Actual token counts may vary based on the specific tokenizer used by {message.model || "the model"}.
            </p>
          </div>

          {/* Context Section */}
          {convHistoryChars > 0 && (
            <div className="flex items-center justify-between py-3 px-4 bg-muted/20 rounded-xl">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-amber-500" />
                <span className="text-sm font-medium text-foreground">Conversation History</span>
              </div>
              <span className="text-sm text-muted-foreground">{formatNumber(convHistoryChars)} characters included</span>
            </div>
          )}

          {/* Prompt Preview */}
          {message.promptText && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground">Prompt Preview</h4>
                <span className="text-[10px] text-muted-foreground">{formatNumber(message.promptText.length)} chars</span>
              </div>
              <div className="bg-muted/50 rounded-xl p-4 text-xs font-mono text-muted-foreground max-h-96 overflow-y-auto whitespace-pre-wrap break-words border border-border/50">
                {message.promptText}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Assistant Bubble
// =====================================================================

interface AssistantBubbleProps {
  readonly message: ChatMessage;
  readonly onCopy: (text: string, id: string) => void;
  readonly copiedId: string | null;
  readonly onPreviewDocument: (result: SearchResult) => void;
  readonly onRetryOllama: () => void;
}

function AssistantBubble({ message, onCopy, copiedId, onPreviewDocument, onRetryOllama }: AssistantBubbleProps) {
  // Searching state
  if (message.isSearching) {
    return (
      <div className="flex items-start gap-2.5">
        <BotAvatar />
        <div className="glass-card rounded-2xl rounded-bl-md px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="h-2 w-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="h-2 w-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
            <span className="text-sm text-muted-foreground">Searching your documents...</span>
          </div>
        </div>
      </div>
    );
  }

  const isSuccess = message.statusCode !== undefined && message.statusCode >= 200 && message.statusCode < 300;
  const hasResults = message.results && message.results.length > 0;

  return (
    <div className="flex items-start gap-2.5">
      <BotAvatar />
      <div className="flex-1 min-w-0 space-y-3">
        {/* Compact API status indicator */}
        {message.statusCode !== undefined && (
          <div className="flex items-center gap-2 flex-wrap">
            <Badge
              variant={isSuccess ? "default" : "destructive"}
              className={cn(
                "text-[10px] font-semibold px-2 py-0.5",
                isSuccess
                  ? "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300"
                  : "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300"
              )}
            >
              {isSuccess ? <CheckCircle className="w-3 h-3 mr-1" /> : <AlertCircle className="w-3 h-3 mr-1" />}
              {message.statusCode} {isSuccess ? "OK" : "Error"}
            </Badge>
            {message.responseTime !== undefined && (
              <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-medium">
                <Clock className="w-3 h-3" />
                {message.responseTime}ms
              </span>
            )}
            {hasResults ? (
              <span className="text-[10px] text-muted-foreground font-medium">
                {message.results!.length} results found
              </span>
            ) : isSuccess && message.statusCode !== undefined && !message.isRefining && !message.isSearching && !message.searchFailed ? (
              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                No matching documents found
              </span>
            ) : null}
            {message.chunksSent !== undefined && (
              <UsageInfoDialog message={message} />
            )}
          </div>
        )}

        {/* AI Refined Answer Card */}
        <OllamaAnswerCard
          message={message}
          onCopy={onCopy}
          copiedId={copiedId}
          onPreviewDocument={onPreviewDocument}
          onRetryOllama={onRetryOllama}
        />
      </div>
    </div>
  );
}

// =====================================================================
// Ollama Answer Card
// =====================================================================

function OllamaAnswerCard({
  message,
  onCopy,
  copiedId,
  onPreviewDocument,
  onRetryOllama,
}: {
  readonly message: ChatMessage;
  readonly onCopy: (text: string, id: string) => void;
  readonly copiedId: string | null;
  readonly onPreviewDocument: (result: SearchResult) => void;
  readonly onRetryOllama: () => void;
}) {
  const isSuccess = message.statusCode !== undefined && message.statusCode >= 200 && message.statusCode < 300;
  const hasResults = message.results && message.results.length > 0;

  // Refining — Ollama is processing
  if (message.isRefining) {
    return (
      <div className="glass-card rounded-2xl rounded-bl-md px-5 py-4">
        <div className="flex items-center gap-3">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">
            Reading through {message.results?.length || 0} documents and preparing your answer...
          </span>
        </div>
      </div>
    );
  }

  // Ollama error — show retry
  if (message.ollamaError) {
    return (
      <div className="rounded-2xl rounded-bl-md bg-card border border-amber-300 dark:border-amber-700 px-5 py-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="font-medium">AI summary failed:</span>
          <span>{message.ollamaError}</span>
        </div>
        <Button variant="outline" size="sm" onClick={onRetryOllama} className="text-xs h-7 gap-1.5 mt-3">
          <RefreshCw className="h-3 w-3" />
          Retry AI Summary
        </Button>
        <MessageFooter timestamp={message.timestamp} />
      </div>
    );
  }

  // A guardrail decided the outcome — its own notice, never "no documents" or a generic failure.
  if (message.guardrail && message.guardrail.kind !== "none") {
    return (
      <div className="rounded-2xl rounded-bl-md bg-card border px-5 py-4 shadow-sm">
        <GuardrailSearchNotice outcome={message.guardrail} showDetail className="border-0 bg-transparent p-0 dark:bg-transparent" />
        <MessageFooter timestamp={message.timestamp} />
      </div>
    );
  }

  // 200 OK but zero results — knowledge base has no matching documents for this query
  if (isSuccess && !hasResults && !message.isRefining && !message.isStreaming && !message.content && !message.ollamaError) {
    return (
      <div className="rounded-2xl rounded-bl-md bg-card border border-amber-200 dark:border-amber-800/50 px-5 py-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
            <Search className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">No matching documents found</p>
            <p className="mt-1 text-xs text-muted-foreground">
              The knowledge base was searched successfully but returned no results for your query. Try rephrasing your question, using different keywords, or check that the relevant documents have been ingested.
            </p>
          </div>
        </div>
        <MessageFooter timestamp={message.timestamp} />
      </div>
    );
  }

  // Search failed
  if (message.searchFailed) {
    return (
      <div className="rounded-2xl rounded-bl-md bg-card border border-destructive/40 px-5 py-4 shadow-sm">
        <p className="text-sm text-foreground">{message.content || "Search failed. Please try again."}</p>
        <MessageFooter timestamp={message.timestamp} />
      </div>
    );
  }

  // Streaming or successful answer
  if (message.content || message.isStreaming) {
    return (
      <div className="glass-card rounded-2xl rounded-bl-md px-5 py-4">
        {message.degraded && message.degraded.length > 0 && (
          <div className="mb-3"><DegradedNotice entries={message.degraded} /></div>
        )}
        {/* Model info + processing time at the top */}
        <div className="flex items-center gap-2.5 mb-4 flex-wrap">
          <Badge
            variant="secondary"
            className={cn(
              "text-xs px-2.5 py-1 font-semibold",
              message.isStreaming
                ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
                : "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300"
            )}
          >
            {message.isStreaming ? (
              <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />Streaming...</>
            ) : (
              <><Sparkles className="h-3.5 w-3.5 mr-1" />AI Answer</>
            )}
          </Badge>
          {message.model && (
            <Badge variant="outline" className="text-xs px-2.5 py-1 font-medium gap-1 text-foreground">
              <Cpu className="h-3.5 w-3.5" />
              {message.model}
            </Badge>
          )}
          {message.ollamaDurationSec !== undefined && (
            <Badge variant="outline" className="text-xs px-2.5 py-1 font-medium gap-1 text-foreground">
              <Timer className="h-3.5 w-3.5" />
              {message.ollamaDurationSec}s
            </Badge>
          )}
          {message.responseTime !== undefined && (
            <Badge variant="outline" className="text-xs px-2.5 py-1 font-medium gap-1 bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300">
              <Clock className="h-3.5 w-3.5" />
              Search: {message.responseTime}ms
            </Badge>
          )}
          {message.results && message.results.length > 0 && (
            <Badge variant="outline" className="text-xs px-2.5 py-1 font-medium text-foreground">
              {message.results.length} results
            </Badge>
          )}
          {message.isBrowse && (
            <Badge
              variant="outline"
              className="text-xs px-2.5 py-1 font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200"
              title="No question was asked — these are all documents matching the filters, unranked."
            >
              browse — showing all matching documents
            </Badge>
          )}
        </div>
        <div className="text-[15px] leading-relaxed whitespace-pre-wrap text-foreground">
          <SourceLinkedContent content={stripReferencesSection(message.content)} results={message.answerSources ?? message.results} onPreviewDocument={onPreviewDocument} />
          {message.isStreaming && <span className="inline-block w-2 h-5 bg-primary/60 animate-pulse ml-0.5 align-middle rounded-sm" />}
        </div>

        {/* Source Documents */}
        {message.results && message.results.length > 0 && !message.isStreaming && (
          <SourceDocumentsSection results={message.answerSources ?? message.results} onPreviewDocument={onPreviewDocument} />
        )}

        {/* Sent to Model section — hidden per requirement */}

        <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
          <MessageFooter timestamp={message.timestamp} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCopy(message.content, message.id)}
            className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1.5"
          >
            {copiedId === message.id ? (
              <>
                <Check className="h-3.5 w-3.5 text-green-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  // No content yet and not refining — shouldn't happen, but handle gracefully
  return null;
}

// =====================================================================
// Sent to Model - Collapsible section showing prompt text
// =====================================================================

function SentToModelSection({
  promptText,
  systemPromptText,
}: {
  readonly promptText: string;
  readonly systemPromptText?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-4">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="w-full flex items-center justify-between rounded-lg border border-border bg-muted/40 hover:bg-muted/60 transition-colors px-4 py-2.5 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <span className="text-xs font-semibold text-foreground">Sent to Model</span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium text-muted-foreground">
              Prompt
            </Badge>
          </div>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-1 rounded-lg border border-border bg-muted/30 overflow-hidden">
          {systemPromptText && (
            <div className="border-b border-border px-4 py-3">
              <div className="flex items-center gap-1.5 mb-2">
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300">
                  System Prompt
                </Badge>
              </div>
              <pre className="text-xs font-mono text-muted-foreground whitespace-pre-wrap leading-relaxed max-h-[150px] overflow-y-auto">
                {systemPromptText}
              </pre>
            </div>
          )}
          <div className="px-4 py-3">
            <div className="flex items-center gap-1.5 mb-2">
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                User Prompt
              </Badge>
            </div>
            <pre className="text-xs font-mono text-foreground whitespace-pre-wrap leading-relaxed max-h-[300px] overflow-y-auto">
              {promptText}
            </pre>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// =====================================================================
// Source Linked Content — replaces [Source N] with clickable file links
// =====================================================================

function SourceLinkedContent({
  content,
  results,
  onPreviewDocument,
}: {
  readonly content: string;
  readonly results?: SearchResult[];
  readonly onPreviewDocument: (result: SearchResult) => void;
}) {
  if (!content || !results || results.length === 0) {
    return <>{content}</>;
  }

  // Resolve display name for a result
  const resolveDocName = (r: SearchResult) =>
    r.documentName ||
    getMetaValue(r.metadata, "filename", "file_name", "document_name", "original_filename", "source_file", "name") ||
    r.source ||
    "Unknown";

  // Deduplicate results by filename to build a source index
  const uniqueDocs: { result: SearchResult; resolvedName: string }[] = [];
  const seenNames = new Set<string>();
  for (const r of results) {
    const name = resolveDocName(r);
    if (!seenNames.has(name)) {
      seenNames.add(name);
      uniqueDocs.push({ result: r, resolvedName: name });
    }
  }

  // Match [Source 1], [Sources 1-5] bracket format AND plain 'Source N:' text format
  const sourcePattern = /\[Sources?\s*(\d+)(?:\s*[-–]\s*(\d+))?\]|\bSource\s+(\d+):/gi;

  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = sourcePattern.exec(content)) !== null) {
    // Add text before the match
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }

    const numStr = match[1] ?? match[3];
    if (!numStr) { lastIndex = match.index + match[0].length; continue; }
    const startIdx = parseInt(numStr, 10) - 1; // Convert 1-based to 0-based
    const endIdx = match[2] ? parseInt(match[2], 10) - 1 : startIdx;

    // Create clickable links: [Source N] maps directly to results[N-1] (Nth chunk)
    const links: JSX.Element[] = [];
    for (let i = startIdx; i <= endIdx; i++) {
      if (i >= 0 && i < results.length) {
        const chunkResult = results[i];
        const displayName = resolveDocName(chunkResult);
        if (links.length > 0) links.push(<span key={`sep-${i}`}>, </span>);
        links.push(
          <button
            key={`source-${i}`}
            type="button"
            onClick={() => onPreviewDocument(chunkResult)}
            className="inline text-primary hover:text-primary/80 hover:underline font-medium cursor-pointer transition-colors align-baseline"
            title={`Preview: ${displayName}`}
          >
            <FileText className="inline h-3 w-3 align-text-bottom" />
            <span className="ml-0.5">{displayName}</span>
          </button>
        );
      } else {
        // Source index out of range — keep original text
        if (links.length > 0) links.push(<span key={`sep-${i}`}>, </span>);
        links.push(<span key={`source-${i}`}>[Source {i + 1}]</span>);
      }
    }

    const isPlainPattern = match[3] !== undefined;
    parts.push(<span key={`link-group-${match.index}`}>({links}){isPlainPattern ? ":" : ""}</span>);
    lastIndex = match.index + match[0].length;

    // Remove surrounding parentheses if the match was already wrapped in ()
    // Check if the character before match was '(' and after is ')'
    if (
      match.index > 0 &&
      content[match.index - 1] === "(" &&
      lastIndex < content.length &&
      content[lastIndex] === ")"
    ) {
      // Remove the leading '(' we already added to parts
      const prevPart = parts[parts.length - 2];
      if (typeof prevPart === "string" && prevPart.endsWith("(")) {
        parts[parts.length - 2] = prevPart.slice(0, -1);
      }
      lastIndex++; // skip the trailing ')'
    }
  }

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  // If no matches were found, return original content
  if (parts.length === 0) {
    return <>{content}</>;
  }

  return <>{parts}</>;
}

// =====================================================================
// Source Documents Section — shows source docs with preview links
// =====================================================================

function SourceDocumentsSection({
  results,
  onPreviewDocument,
}: {
  readonly results: SearchResult[];
  readonly onPreviewDocument: (result: SearchResult) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  // Resolve the display name for a result
  const resolveDocName = (r: SearchResult) =>
    r.documentName ||
    getMetaValue(r.metadata, "filename", "file_name", "document_name", "original_filename", "source_file", "name") ||
    r.source ||
    "Unknown";

  // Deduplicate by resolved filename
  const allUniqueDocs = results.reduce<{ result: SearchResult; count: number; bestScore: number; bestConfidence?: number; resolvedName: string }[]>((acc, r) => {
    const name = resolveDocName(r);
    const confidence = typeof r.confidence === "number" ? r.confidence : undefined;
    const existing = acc.find((d) => d.resolvedName === name);
    if (existing) {
      existing.count++;
      existing.bestScore = Math.max(existing.bestScore, r.relevance || 0);
      if (confidence !== undefined) {
        existing.bestConfidence = Math.max(existing.bestConfidence ?? 0, confidence);
      }
    } else {
      acc.push({ result: r, count: 1, bestScore: r.relevance || 0, bestConfidence: confidence, resolvedName: name });
    }
    return acc;
  }, []);

  // Show only the top 5 documents sorted by best relevance score
  const uniqueDocs = allUniqueDocs
    .sort((a, b) => b.bestScore - a.bestScore)
    .slice(0, 5);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-4">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="w-full flex items-center justify-between rounded-lg border border-border bg-muted/40 hover:bg-muted/60 transition-colors px-4 py-2.5 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-semibold text-foreground">Source Documents</span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium text-muted-foreground">
              Top {uniqueDocs.length} {uniqueDocs.length === 1 ? "file" : "files"}
            </Badge>
          </div>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-1 rounded-lg border border-border bg-card overflow-hidden divide-y divide-border">
          {uniqueDocs.map(({ result, count, bestScore, bestConfidence, resolvedName }, idx) => {
            const docName = resolvedName;
            const sourcePath = getMetaValue(result.metadata, "source_path", "file_path", "path") || "";
            const sourceType = getMetaValue(result.metadata, "source_type") || "";

            return (
              <div
                key={`${result.id}-${idx}`}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/30 transition-colors group"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800">
                  <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onPreviewDocument(result)}
                    className="text-sm font-medium text-primary hover:underline truncate block max-w-full text-left"
                    title={`Preview: ${docName}`}
                  >
                    {docName}
                  </button>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 font-semibold text-foreground"
                    title="Relevance — how well this source matches the question."
                  >
                    {bestScore.toFixed(2)}
                  </Badge>
                  {/* Source confidence — independent of relevance, never sorted on. */}
                  {bestConfidence !== undefined && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 font-semibold border-dashed text-amber-700 border-amber-300 dark:text-amber-300 dark:border-amber-700"
                      title="Source confidence — how much to trust this source. Does not affect ordering."
                    >
                      trust {bestConfidence.toFixed(2)}
                    </Badge>
                  )}
                  {count > 1 && (
                    <span className="text-[10px] text-muted-foreground">{count} chunks</span>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    title="Preview document"
                    onClick={() => onPreviewDocument(result)}
                  >
                    <Eye className="h-3.5 w-3.5 text-primary" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// =====================================================================
// Document Preview Dialog for search results
// =====================================================================

// Strip trailing "References" / "Reference" / "Source" sections from AI content to avoid duplication
function stripReferencesSection(content: string): string {
  if (!content) return content;
  let stripped = content;
  // Remove trailing "References:" or "Reference:" block (with per-file details)
  stripped = stripped.replace(/\n\s*References?:?\s*\n[\s\S]*$/i, "");
  // Remove trailing "Source: (file), Source: (file)..." paragraph
  stripped = stripped.replace(/\n\s*Sources?:\s*\(?[\s\S]*$/i, "");
  return stripped.trimEnd();
}

// Case-insensitive metadata key lookup helper
function getMetaValue(metadata: Record<string, any> | undefined, ...keys: string[]): string | undefined {
  if (!metadata) return undefined;
  for (const key of keys) {
    const lowerKey = key.toLowerCase();
    for (const [k, v] of Object.entries(metadata)) {
      if (k.toLowerCase() === lowerKey && v != null && String(v).trim() !== "") {
        return String(v);
      }
    }
  }
  return undefined;
}

// Shared hook: load a document file for preview
function useDocumentFile(result: SearchResult | null) {
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [viewerFile, setViewerFile] = useState<File | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fileName = result
    ? (result.documentName ||
       getMetaValue(result.metadata, "filename", "file_name", "document_name", "original_filename", "source_file", "name") ||
       result.source || "Document")
    : "Document";

  const docId = result
    ? (getMetaValue(result.metadata, "_doc_id", "doc_id", "file_id", "document_id", "id") || result.id)
    : undefined;

  const filePath = result
    ? (getMetaValue(result.metadata, "_file_path", "stored_path", "file_path", "filepath", "source_path", "path", "document_path", "full_path"))
    : undefined;

  useEffect(() => {
    if (!result) return;
    setIsLoadingFile(true);
    setLoadError(null);
    setFilePreview(null);
    setViewerFile(null);

    let cancelled = false;
    let blobUrl: string | null = null;

    const loadFile = async () => {
      // The browser only ever calls our own /api endpoints — it never touches a
      // UNC path. The server resolves the bytes: first by doc_id (if the backend
      // has the file under DataBackBone), then by reading the file directly from
      // the IP-mapped network share using the source_path. The UNC stays
      // strictly server-side and uses the reachable IP, not the hostname.
      const sourcePath = getMetaValue(result.metadata, "source_path");
      const cleanFileName =
        fileName && fileName !== "Document"
          ? fileName.replace(/\\/g, "/").split("/").pop() || fileName
          : fileName;

      const inferContentType = (ct: string | null, name?: string): string => {
        if (ct && ct !== "application/octet-stream") return ct;
        const ext = (name || "").toLowerCase().split(".").pop();
        switch (ext) {
          case "pdf": return "application/pdf";
          case "png": return "image/png";
          case "jpg":
          case "jpeg": return "image/jpeg";
          case "gif": return "image/gif";
          case "webp": return "image/webp";
          case "txt": return "text/plain";
          case "json": return "application/json";
          case "csv": return "text/csv";
          default: return ct || "application/octet-stream";
        }
      };

      const applyBlob = (blob: Blob, contentType: string) => {
        const file = new File([blob], cleanFileName || fileName, { type: contentType });
        setViewerFile(file);
        blobUrl = URL.createObjectURL(blob);
        if (contentType.startsWith("image/")) {
          const reader = new FileReader();
          reader.onload = (e) => { if (!cancelled) setFilePreview(e.target?.result as string); };
          reader.readAsDataURL(file);
        } else {
          setFilePreview(blobUrl);
        }
        setIsLoadingFile(false);
      };

      try {
        console.log("[DocumentPreview] Opening preview for:", {
          fileName: cleanFileName, docId, sourcePath,
          metadataKeys: Object.keys(result.metadata || {}),
        });

        if (!docId && !cleanFileName) {
          if (!cancelled) {
            setLoadError(`Cannot load document — no doc_id or filename available. The extracted text is shown below.`);
          }
          return;
        }

        // Use POST /search-api/retrievefile — simplified API accepts { folder_id }
        // which the backend resolves from DataBackBone by doc_id (folder_id = doc_id).
        // Response is JSON with base64-encoded file_content (same pattern as parser evaluate).
        // Fallback payloads use file_name+file_path for the network-share resolver.
        const fileNameToSend = cleanFileName || fileName;

        // Helper: decode a base64 JSON response into a Blob
        const tryDecodeJsonResponse = async (response: Response): Promise<boolean> => {
          const rawCt = response.headers.get("content-type") || "";
          if (!rawCt.includes("application/json")) return false;
          try {
            const data = await response.json();
            if (data.status === "error" || !data.file_content) return false;
            // Decode base64 → binary → Blob
            const binary = atob(data.file_content);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const ct = inferContentType(data.content_type || null, data.file_name || fileNameToSend);
            const blob = new Blob([bytes], { type: ct });
            if (cancelled) return false;
            console.log("[DocumentPreview] ✅ Loaded via folder_id JSON response, content-type:", ct);
            applyBlob(blob, ct);
            return true;
          } catch {
            return false;
          }
        };

        type RetrievePayload = { folder_id: string } | { file_name: string; file_path: string };
        const retrievePayloads: RetrievePayload[] = [];
        if (docId) {
          retrievePayloads.push({ folder_id: docId });
        }
        if (sourcePath) {
          retrievePayloads.push({ file_name: fileNameToSend, file_path: sourcePath });
        }
        retrievePayloads.push({ file_name: fileNameToSend, file_path: "" });

        let deniedMessage: string | null = null;
        for (const payload of retrievePayloads) {
          if (cancelled) return;
          console.log("[DocumentPreview] POST /api/chat/retrievefile:", JSON.stringify(payload));
          try {
            // SR-10: the chat route only opens documents this demo user was shown.
            const response = await fetch(`/api/chat/retrievefile`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify(payload),
            });
            if (response.status === 403) {
              const body = await response.json().catch(() => null);
              if (body?.message) deniedMessage = body.message;
              continue;
            }
            if (!response.ok) {
              console.warn("[DocumentPreview] ❌ retrievefile failed:", response.status, "for:", JSON.stringify(payload));
              continue;
            }
            const rawCt = response.headers.get("content-type") || "";
            // JSON response: decode base64 file_content (folder_id mode)
            if (rawCt.includes("application/json")) {
              const decoded = await tryDecodeJsonResponse(response);
              if (decoded) return;
              console.warn("[DocumentPreview] ❌ JSON response had no file_content for:", JSON.stringify(payload));
              continue;
            }
            // Binary response (legacy / file-share fallback)
            const ct = inferContentType(rawCt, fileNameToSend);
            const blob = await response.blob();
            if (cancelled) return;
            console.log("[DocumentPreview] ✅ Loaded binary via retrievefile, content-type:", ct);
            applyBlob(blob, ct);
            return;
          } catch (fetchErr) {
            console.error("[DocumentPreview] retrievefile network error:", fetchErr);
          }
        }

        // Nothing worked — show extracted text fallback.
        if (!cancelled && deniedMessage) {
          setLoadError(`${deniedMessage} The extracted text is shown below.`);
          return;
        }
        if (!cancelled) {
          setLoadError(`Could not load document "${cleanFileName || fileName}" (doc_id: ${docId}). The file may not be stored under DataBackBone on the server. The extracted text is shown below.`);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("[DocumentPreview] Error loading file:", err);
          setLoadError(err instanceof Error ? err.message : "Failed to load document preview.");
        }
      } finally {
        if (!cancelled) setIsLoadingFile(false);
      }
    };

    loadFile();
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result?.id, docId, fileName]);

  return { filePreview, viewerFile, isLoadingFile, loadError, fileName, docId };
}

// Inline side panel for document preview (side-by-side with chat)
function DocumentPreviewPanel({
  result,
  onClose,
}: {
  readonly result: SearchResult;
  readonly onClose: () => void;
}) {
  const { filePreview, viewerFile, isLoadingFile, loadError, fileName } = useDocumentFile(result);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExtractedTextOpen, setIsExtractedTextOpen] = useState(false);
  const [isExtractedTextMaximized, setIsExtractedTextMaximized] = useState(false);

  return (
    <>
      <div className="h-full w-full border-l border-border bg-card flex flex-col overflow-hidden">
        {/* Panel header */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/30 shrink-0">
          <FileText className="h-4 w-4 text-primary shrink-0" />
          <span className="text-xs font-semibold text-foreground truncate flex-1" title={fileName}>
            {fileName}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 shrink-0"
            title="Open full screen"
            onClick={() => setIsFullscreen(true)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 shrink-0 hover:bg-destructive/10 hover:text-destructive"
            title="Close preview"
            onClick={onClose}
          >
            <span className="text-sm leading-none">&times;</span>
          </Button>
        </div>
        {/* Panel body */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {isLoadingFile ? (
            <div className="flex flex-col items-center justify-center h-full gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-xs text-muted-foreground">Loading preview...</span>
            </div>
          ) : loadError ? (
            <div className="flex flex-col h-full overflow-auto p-4">
              <div className="flex flex-col items-center text-center mb-3 pb-3 border-b border-border">
                <FileText className="h-8 w-8 text-muted-foreground mb-1" />
                <p className="text-xs font-medium text-foreground mb-0.5">Preview not available</p>
                <p className="text-[10px] text-muted-foreground max-w-[280px]">{loadError}</p>
              </div>
              {result.text && (
                <div className="flex-1 min-h-0">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Extracted Text</p>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center h-5 w-5 rounded hover:bg-muted/60 transition-colors"
                      title="Expand extracted text"
                      onClick={() => setIsExtractedTextMaximized(true)}
                    >
                      <Maximize2 className="h-3 w-3 text-muted-foreground" />
                    </button>
                  </div>
                  <div className="text-xs text-foreground leading-relaxed whitespace-pre-wrap bg-muted/30 rounded-md p-3 max-h-[60vh] overflow-auto">
                    {result.text}
                  </div>
                </div>
              )}
            </div>
          ) : viewerFile && filePreview ? (
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 min-h-0">
                <DocumentViewer
                  file={viewerFile}
                  filePreview={filePreview}
                  preloadedFileName={fileName}
                />
              </div>
              {result.text && (
                <Collapsible
                  open={isExtractedTextOpen}
                  onOpenChange={setIsExtractedTextOpen}
                  className="shrink-0 border-t border-border"
                >
                  <CollapsibleTrigger asChild>
                    <button className="flex items-center justify-between w-full px-3 py-2 bg-muted/30 hover:bg-muted/50 transition-colors text-left">
                      <div className="flex items-center gap-1.5">
                        <FileText className="h-3 w-3 text-muted-foreground" />
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Extracted Text</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span
                          role="button"
                          tabIndex={0}
                          className="inline-flex items-center justify-center h-5 w-5 rounded hover:bg-muted/60 transition-colors"
                          title="Expand extracted text"
                          onClick={(e) => { e.stopPropagation(); setIsExtractedTextMaximized(true); }}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setIsExtractedTextMaximized(true); } }}
                        >
                          <Maximize2 className="h-3 w-3 text-muted-foreground" />
                        </span>
                        <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-200", isExtractedTextOpen && "rotate-180")} />
                      </div>
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="text-xs text-foreground leading-relaxed whitespace-pre-wrap bg-muted/20 p-3 max-h-[200px] overflow-auto">
                      {result.text}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center">
              <FileText className="h-10 w-10 text-muted-foreground mb-2" />
              <p className="text-xs font-medium text-foreground">No preview available</p>
            </div>
          )}
        </div>
      </div>

      {/* Extracted text maximize dialog */}
      {isExtractedTextMaximized && result.text && (
        <Dialog open={isExtractedTextMaximized} onOpenChange={setIsExtractedTextMaximized}>
          <DialogContent className="glass-dialog max-w-3xl w-[90vw] max-h-[80vh] flex flex-col gap-0 p-0">
            <DialogHeader className="px-4 py-3 border-b bg-card shrink-0">
              <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <FileText className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate">Extracted Text — {fileName}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-auto p-4">
              <pre className="text-xs text-foreground leading-relaxed whitespace-pre-wrap font-mono">{result.text}</pre>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Full-screen dialog (opened from panel) */}
      {isFullscreen && viewerFile && filePreview && (
        <Dialog open={isFullscreen} onOpenChange={setIsFullscreen}>
          <DialogContent className="glass-dialog max-w-[95vw] max-h-[95vh] w-[95vw] h-[90vh] p-0 gap-0 flex flex-col">
            <DialogHeader className="px-4 py-3 border-b bg-card shrink-0">
              <div className="flex items-center justify-between w-full">
                <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <FileText className="h-4 w-4 text-primary" />
                  <span className="truncate">{fileName}</span>
                </DialogTitle>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsFullscreen(false)}
                  className="h-8 w-8 p-0 shrink-0 rounded-md hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40"
                >
                  <span className="text-lg leading-none">&times;</span>
                </Button>
              </div>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-hidden">
              <DocumentViewer
                file={viewerFile}
                filePreview={filePreview}
                preloadedFileName={fileName}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

// =====================================================================
// Model Configuration Dialog
// =====================================================================

function ModelConfigDialog({
  open,
  onOpenChange,
  config,
  onSave,
  isSaving,
  availableModels,
  sharedSave,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly config: ModelConfig;
  readonly onSave: (config: ModelConfig) => void;
  readonly isSaving: boolean;
  readonly availableModels: OllamaModel[];
  /** CB admin: saved for everyone. Others: applied to this browser session only. */
  readonly sharedSave: boolean;
}) {
  const [draft, setDraft] = useState<ModelConfig>(config);

  useEffect(() => {
    if (open) setDraft(config);
  }, [open, config]);

  // Detect if selected model is Bedrock (cloud) — some settings only apply to Ollama (local)
  const isBedrock = isBedrockModel(draft.model, availableModels);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-dialog max-w-lg p-0 gap-0">
        <DialogHeader className="px-5 py-4 border-b bg-card">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Settings2 className="h-5 w-5 text-primary" />
            Model Configuration
            {isBedrock && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">Bedrock</span>}
            {!isBedrock && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">Ollama</span>}
          </DialogTitle>
        </DialogHeader>
        <div className="px-5 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* Model */}
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">Model</Label>
            <Select value={draft.model} onValueChange={(val) => setDraft((d) => ({ ...d, model: val }))}>
              <SelectTrigger className="h-9 text-sm bg-background">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                {availableModels.length === 0 && (
                  <SelectItem value={DEFAULT_MODEL}>{DEFAULT_MODEL}</SelectItem>
                )}
                {(() => {
                  const ollamaModels = availableModels.filter((m) => m.provider !== "bedrock");
                  const bedrockModels = availableModels.filter((m) => m.provider === "bedrock");
                  return (
                    <>
                      {ollamaModels.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Ollama (Local)</div>
                          {ollamaModels.map((m) => (
                            <SelectItem key={m.name} value={m.name}>
                              <div className="flex items-center gap-1.5">
                                <span>{m.name}</span>
                                {m.size && <span className="text-muted-foreground text-[10px]">({(m.size / 1e9).toFixed(1)}GB)</span>}
                              </div>
                            </SelectItem>
                          ))}
                        </>
                      )}
                      {bedrockModels.length > 0 && (
                        <>
                          <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-t border-border mt-1 pt-1.5">AWS Bedrock (Cloud)</div>
                          {bedrockModels.map((m) => (
                            <SelectItem key={m.name} value={m.name}>
                              <div className="flex items-center gap-1.5">
                                <span>{m.label ?? m.name}</span>
                                <span className="text-[9px] font-semibold px-1.5 py-0 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">bedrock</span>
                              </div>
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </>
                  );
                })()}
              </SelectContent>
            </Select>
          </div>

          {/* Temperature */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-foreground">Temperature</Label>
              <span className="text-sm font-mono text-muted-foreground">{draft.temperature.toFixed(2)}</span>
            </div>
            <Slider
              value={[draft.temperature]}
              onValueChange={([val]) => setDraft((d) => ({ ...d, temperature: val }))}
              min={0}
              max={2}
              step={0.05}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">Lower = more focused, higher = more creative</p>
          </div>

          {/* Top P */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-foreground">Top P</Label>
              <span className="text-sm font-mono text-muted-foreground">{draft.top_p.toFixed(2)}</span>
            </div>
            <Slider
              value={[draft.top_p]}
              onValueChange={([val]) => setDraft((d) => ({ ...d, top_p: val }))}
              min={0}
              max={1}
              step={0.05}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">Nucleus sampling threshold</p>
          </div>

          {/* Top K — Ollama only */}
          {!isBedrock && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium text-foreground">Top K</Label>
                <span className="text-sm font-mono text-muted-foreground">{draft.top_k}</span>
              </div>
              <Slider
                value={[draft.top_k]}
                onValueChange={([val]) => setDraft((d) => ({ ...d, top_k: val }))}
                min={1}
                max={100}
                step={1}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">Number of top tokens to consider (Ollama only)</p>
            </div>
          )}

          {/* Max Tokens */}
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">Max Tokens</Label>
            <Input
              type="number"
              value={draft.max_tokens}
              onChange={(e) => setDraft((d) => ({ ...d, max_tokens: parseInt(e.target.value) || 2048 }))}
              min={128}
              max={32768}
              className="h-9 text-sm"
            />
            <p className="text-xs text-muted-foreground">Maximum number of tokens to generate</p>
          </div>

          {/* System Prompt */}
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">System Prompt (optional)</Label>
            <textarea
              value={draft.system_prompt}
              onChange={(e) => setDraft((d) => ({ ...d, system_prompt: e.target.value }))}
              placeholder="Override the default system prompt. Leave blank to use the default RAG prompt."
              className="w-full min-h-[80px] max-h-[150px] resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              rows={3}
            />
          </div>

          {/* Performance Section Divider */}
          <div className="pt-2 border-t border-border">
            <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-3">Performance &amp; Optimization</p>
          </div>

          {/* Max Chunks */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-foreground">Max Chunks to Send</Label>
              <span className="text-sm font-mono text-muted-foreground">{draft.max_chunks}</span>
            </div>
            <Slider
              value={[draft.max_chunks]}
              onValueChange={([val]) => setDraft((d) => ({ ...d, max_chunks: val }))}
              min={1}
              max={10}
              step={1}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">Fewer chunks = faster generation. Top 3 is usually sufficient for most queries.</p>
          </div>

          {/* Max Chunk Length */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-foreground">Max Chunk Length (chars)</Label>
              <span className="text-sm font-mono text-muted-foreground">{draft.max_chunk_length}</span>
            </div>
            <Slider
              value={[draft.max_chunk_length]}
              onValueChange={([val]) => setDraft((d) => ({ ...d, max_chunk_length: val }))}
              min={128}
              max={2048}
              step={64}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">Truncate long chunks. 256-512 is optimal for dense structured documents.</p>
          </div>

          {/* GPU Layers — Ollama only */}
          {!isBedrock && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium text-foreground">GPU Layers (num_gpu)</Label>
                <span className="text-sm font-mono text-muted-foreground">{draft.num_gpu}</span>
              </div>
              <Slider
                value={[draft.num_gpu]}
                onValueChange={([val]) => setDraft((d) => ({ ...d, num_gpu: val }))}
                min={0}
                max={99}
                step={1}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">0 = CPU only. Set higher to offload layers to GPU for 5-10x speed gain. (Ollama only)</p>
            </div>
          )}

          {/* Streaming Toggle */}
          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
            <div>
              <Label className="text-sm font-medium text-foreground">Enable Streaming</Label>
              <p className="text-xs text-muted-foreground mt-0.5">Show tokens as they arrive — best UX for long responses</p>
            </div>
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, stream: !d.stream }))}
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                draft.stream ? "bg-primary" : "bg-muted-foreground/30"
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-sm",
                  draft.stream ? "translate-x-6" : "translate-x-1"
                )}
              />
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t bg-muted/30">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="text-sm">
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => onSave(draft)}
            disabled={isSaving}
            className="text-sm gap-1.5"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {sharedSave ? "Save Configuration" : "Apply for this session"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Shared Sub-components
// =====================================================================

function BotAvatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 border border-primary/20 mt-0.5">
      <Bot className="h-4 w-4 text-primary" />
    </div>
  );
}

function MessageFooter({ timestamp }: { readonly timestamp: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-1">
      <span>{new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </div>
  );
}
