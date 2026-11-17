import { useState, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { Loader2, X, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RefreshCcw } from "lucide-react";
import {
  useRTGApps,
  useRegisterApp,
  useDeleteApp,
  useCreateSession,
  useSessionQA,
  useDestroySession,
  useRTGMetrics,
  useRTGTraces,
  useSessionChunks,
} from "@/hooks/useRTG";

const sanitizeAnswer = (text?: string | null): string => {
  if (!text) return "";
  let cleaned = text;
  const replacements: [RegExp, string][] = [
    [/â¢/g, "•"],
    [/â/g, "–"],
    [/â/g, "—"],
    [/â/g, "'"],
    [/â/g, '"'],
    [/â/g, '"'],
    [/â¦/g, "…"],
    [/Â·/g, "·"],
    [/Â /g, " "],
    [/Â/g, ""],
  ];
  replacements.forEach(([pattern, replacement]) => {
    cleaned = cleaned.replace(pattern, replacement);
  });
  // remove stray control characters
  cleaned = cleaned.replace(/[\u0000-\u001F\u007F]/g, "");
  return cleaned.trim();
};

export default function RTGPage() {
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [tracingEnabled, setTracingEnabled] = useState(true);
  const [selectedApp, setSelectedApp] = useState("");
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [selectedFileNames, setSelectedFileNames] = useState<string[]>([]);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [sortConfig, setSortConfig] = useState<{ field: "session" | "app" | "start" | "chunks" | "processing"; direction: "asc" | "desc" }>({
    field: "start",
    direction: "desc",
  });
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;
  const [chunkModalOpen, setChunkModalOpen] = useState(false);
  const [chunkSelection, setChunkSelection] = useState<{ appId: string; sessionId?: string; fileName?: string }>({ appId: "" });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    appId: "",
    name: "",
    mode: "standard",
    maxFileSizeMb: "10",
    ttlSeconds: "3600",
    chunkingStrategy: "page",
  });

  const { data: apps, isLoading: isLoadingApps, refetch: refetchApps } = useRTGApps();
  const registerAppMutation = useRegisterApp();
  const deleteAppMutation = useDeleteApp();
  const createSessionMutation = useCreateSession();
  const sessionQAMutation = useSessionQA();
  const { data: traces, refetch: refetchTraces } = useRTGTraces(tracingEnabled);

  const handleRegisterApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    
    await registerAppMutation.mutateAsync({
      app_id: formData.appId,
      name: formData.name,
      mode: formData.mode,
      max_file_size_mb: parseInt(formData.maxFileSizeMb),
      ttl_seconds: parseInt(formData.ttlSeconds),
      chunking_strategy: formData.chunkingStrategy,
      chunking_params: {},
    });
    
    setShowRegisterForm(false);
    setFormData({
      appId: "",
      name: "",
      mode: "standard",
      maxFileSizeMb: "10",
      ttlSeconds: "3600",
      chunkingStrategy: "page",
    });
  };

  const handleDeleteApp = async (appId: string) => {
    await deleteAppMutation.mutateAsync(appId);
  };

  const handleRefreshList = async () => {
    await refetchApps();
  };

  const handleRefreshTraces = async () => {
    await refetchTraces();
  };

  const handleUploadAndCreateSession = async () => {
    if (!selectedApp || !fileInputRef.current?.files?.length) {
      return;
    }

    const files = Array.from(fileInputRef.current.files);
    setUploadMessage(null);

    const result = await createSessionMutation.mutateAsync({
      appId: selectedApp,
      files,
    });

    if (result?.session_id) {
      setCurrentSessionId(result.session_id);
      setUploadMessage("File processed and session created");
    }
  };

  const handleAskQuestion = async () => {
    if (!currentSessionId || !question.trim() || !selectedApp) {
      return;
    }

    const result = await sessionQAMutation.mutateAsync({
      sessionId: currentSessionId,
      question: question.trim(),
      appId: selectedApp,
    });

    if (result?.answer) {
      setAnswer(result.answer);
    }
  };

  const formattedQuestion = sanitizeAnswer(question);
  const formattedAnswer = sanitizeAnswer(answer);
  const answerLines = formattedAnswer ? formattedAnswer.split(/\n+/).filter(Boolean) : [];

  const toggleTrace = (id: string) => {
    setExpandedTraceId((prev) => (prev === id ? null : id));
  };

  const totalPages = Math.ceil((traces?.length || 0) / rowsPerPage);
  const startIndex = (currentPage - 1) * rowsPerPage;
  const endIndex = startIndex + rowsPerPage;

  const allSortedTraces = (traces || []).slice().sort((a, b) => {
    const dir = sortConfig.direction === "asc" ? 1 : -1;
    const val = (trace: any) => {
      switch (sortConfig.field) {
        case "session":
          return trace.session_id || "";
        case "app":
          return trace.app_id || "";
        case "start":
          return typeof trace.start_time === "number" ? trace.start_time : 0;
        case "chunks":
          return typeof trace.total_chunks === "number" ? trace.total_chunks : 0;
        case "processing":
          return typeof trace.total_processing_time_ms === "number" ? trace.total_processing_time_ms : 0;
        default:
          return "";
      }
    };
    const aVal = val(a);
    const bVal = val(b);
    if (aVal < bVal) return -1 * dir;
    if (aVal > bVal) return 1 * dir;
    return 0;
  });

  const sortedTraces = allSortedTraces.slice(startIndex, endIndex);

  const handleSort = (field: typeof sortConfig.field) => {
    setSortConfig((prev) =>
      prev.field === field
        ? { field, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { field, direction: "asc" }
    );
  };

  const chunkQuery = useSessionChunks(chunkSelection.appId, chunkSelection.sessionId, chunkModalOpen && !!chunkSelection.appId);
  const chunkData = chunkQuery.data;
  const chunkList = Array.isArray(chunkData?.chunks) ? chunkData?.chunks : Array.isArray(chunkData) ? chunkData : [];

  const sortLabel = (label: string, field: typeof sortConfig.field) => {
    const active = sortConfig.field === field;
    const arrow = active ? (sortConfig.direction === "asc" ? "↑" : "↓") : "";
    return (
      <button
        type="button"
        className="flex items-center gap-1 font-semibold text-foreground hover:text-primary"
        onClick={() => handleSort(field)}
      >
        <span>{label}</span>
        <span className="text-xs">{arrow}</span>
      </button>
    );
  };

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Real Time Grounding Admin</h1>
          <p className="text-muted-foreground">
            Manage RTG applications, system tracing, and test service interface
          </p>
        </div>
      </div>

      <Tabs defaultValue="register" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="register">Register Application</TabsTrigger>
          <TabsTrigger value="tracing">System Tracing</TabsTrigger>
          <TabsTrigger value="test">Test Service Interface</TabsTrigger>
        </TabsList>

        <TabsContent value="register" className="space-y-6">
          {!showRegisterForm ? (
            <Card>
              <CardHeader>
                <CardTitle>Registered Applications</CardTitle>
                <CardDescription>View and manage registered applications</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Button onClick={() => setShowRegisterForm(true)}>
                    Register New Application
                  </Button>
                  <Button variant="outline" onClick={handleRefreshList} disabled={isLoadingApps}>
                    {isLoadingApps ? <RefreshCcw className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCcw className="w-4 h-4 mr-2" />}
                    Refresh List
                  </Button>
                </div>

                {isLoadingApps ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="h-8 w-8 animate-spin" />
                  </div>
                ) : (
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>ID</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Mode</TableHead>
                          <TableHead>Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {apps && apps.length > 0 ? (
                          apps.map((app) => (
                            <TableRow key={app.app_id}>
                              <TableCell>{app.app_id}</TableCell>
                              <TableCell>{app.name}</TableCell>
                              <TableCell>{app.mode}</TableCell>
                              <TableCell>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => handleDeleteApp(app.app_id)}
                                  disabled={deleteAppMutation.isPending}
                                >
                                  {deleteAppMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                  Delete
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                              No applications registered
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>1. Register New Application</CardTitle>
                <CardDescription>Fill in the details to register a new application</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRegisterApplication} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="appId">App ID (e.g., app-a)</Label>
                    <Input
                      id="appId"
                      placeholder="app-a"
                      value={formData.appId}
                      onChange={(e) => setFormData({ ...formData, appId: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="name">App Name</Label>
                    <Input
                      id="name"
                      placeholder="Application A"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="mode">Mode</Label>
                    <Select value={formData.mode} onValueChange={(value) => setFormData({ ...formData, mode: value })}>
                      <SelectTrigger id="mode">
                        <SelectValue placeholder="Select mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="standard">Standard (Text)</SelectItem>
                        <SelectItem value="vision">Vision</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="maxFileSizeMb">Max File Size (MB)</Label>
                    <Input
                      id="maxFileSizeMb"
                      type="number"
                      placeholder="10"
                      value={formData.maxFileSizeMb}
                      onChange={(e) => setFormData({ ...formData, maxFileSizeMb: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ttlSeconds">TTL (Seconds)</Label>
                    <Input
                      id="ttlSeconds"
                      type="number"
                      placeholder="3600"
                      value={formData.ttlSeconds}
                      onChange={(e) => setFormData({ ...formData, ttlSeconds: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="chunkingStrategy">Chunking Strategy</Label>
                    <Select value={formData.chunkingStrategy} onValueChange={(value) => setFormData({ ...formData, chunkingStrategy: value })}>
                      <SelectTrigger id="chunkingStrategy">
                        <SelectValue placeholder="Select chunking strategy" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="page">Page (Default)</SelectItem>
                        <SelectItem value="sentence">Sentence</SelectItem>
                        <SelectItem value="paragraph">Paragraph</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit" disabled={registerAppMutation.isPending}>
                      {registerAppMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Register Application
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowRegisterForm(false)}
                      disabled={registerAppMutation.isPending}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="tracing" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>System Tracing</CardTitle>
              <CardDescription>Monitor and trace system activities</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="tracingEnabled"
                    checked={tracingEnabled}
                    onCheckedChange={(checked) => setTracingEnabled(checked as boolean)}
                  />
                  <Label htmlFor="tracingEnabled" className="font-medium">
                    Tracing Enabled:
                  </Label>
                </div>
                <Button onClick={handleRefreshTraces}>
                  Refresh Traces
                </Button>
              </div>

              {tracingEnabled && createSessionMutation.isPending && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Waiting for traces...</span>
                </div>
              )}
              {sortedTraces && sortedTraces.length > 0 ? (
                <div className="border rounded-lg">
                  <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="cursor-pointer" onClick={() => handleSort("session")}>
                            <div className="flex items-center gap-1">
                              Session
                              {sortConfig.field === "session" && (
                                <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </TableHead>
                          <TableHead className="cursor-pointer" onClick={() => handleSort("app")}>
                            <div className="flex items-center gap-1">
                              App
                              {sortConfig.field === "app" && (
                                <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </TableHead>
                          <TableHead className="cursor-pointer" onClick={() => handleSort("start")}>
                            <div className="flex items-center gap-1">
                              Start Time
                              {sortConfig.field === "start" && (
                                <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </TableHead>
                          <TableHead className="cursor-pointer" onClick={() => handleSort("chunks")}>
                            <div className="flex items-center gap-1">
                              Total Chunks
                              {sortConfig.field === "chunks" && (
                                <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </TableHead>
                          <TableHead className="cursor-pointer" onClick={() => handleSort("processing")}>
                            <div className="flex items-center gap-1">
                              Total Processing
                              {sortConfig.field === "processing" && (
                                <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                              )}
                            </div>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedTraces.map((trace, index) => {
                          const id = trace.session_id || `trace-${index}`;
                          const expanded = expandedTraceId === id;
                          return (
                            <>
                              <TableRow
                                key={id}
                                className="cursor-pointer hover:bg-muted/50"
                                onClick={() => toggleTrace(id)}
                              >
                                <TableCell className="font-medium">{trace.session_id || "—"}</TableCell>
                                <TableCell>{trace.app_id || "—"}</TableCell>
                                <TableCell>
                                  {trace.start_time
                                    ? new Date(trace.start_time * 1000).toLocaleString()
                                    : "—"}
                                </TableCell>
                                <TableCell>{typeof trace.total_chunks === "number" ? trace.total_chunks : "—"}</TableCell>
                                <TableCell>
                                  {typeof trace.total_processing_time_ms === "number"
                                    ? `${Math.round(trace.total_processing_time_ms)} ms`
                                    : "—"}
                                </TableCell>
                              </TableRow>
                              {expanded && (
                                <TableRow key={`${id}-details`}>
                                  <TableCell colSpan={5} className="bg-muted/30 p-4">
                                    <div className="space-y-6">
                                      {/* Files Section */}
                                      {trace.files && trace.files.length > 0 ? (
                                        <div className="space-y-3">
                                          <div className="font-semibold text-sm">Files</div>
                                          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                            {trace.files.map((f, i) => (
                                              <div
                                                key={i}
                                                className="text-sm bg-background rounded-md p-3 border space-y-2"
                                              >
                                                <div className="font-semibold text-foreground break-words">
                                                  <span className="font-medium">Filename:</span> {f.filename}
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                                                  {typeof f.page_count === "number" && (
                                                    <div>
                                                      <span className="font-medium">Pages:</span> {f.page_count}
                                                    </div>
                                                  )}
                                                  {typeof f.size_bytes === "number" && (
                                                    <div>
                                                      <span className="font-medium">Size:</span> {f.size_bytes} bytes
                                                    </div>
                                                  )}
                                                  {typeof f.parse_time_ms === "number" && (
                                                    <div>
                                                      <span className="font-medium">Parse:</span> {Math.round(f.parse_time_ms)} ms
                                                    </div>
                                                  )}
                                                  {typeof f.chunk_count === "number" && (
                                                    <div>
                                                      <span className="font-medium">Chunks:</span> {f.chunk_count}
                                                    </div>
                                                  )}
                                                  {typeof (f as any).embedding_time_ms === "number" && (
                                                    <div>
                                                      <span className="font-medium">Embed:</span> {Math.round((f as any).embedding_time_ms)} ms
                                                    </div>
                                                  )}
                                                  {typeof (f as any).indexing_time_ms === "number" && (
                                                    <div>
                                                      <span className="font-medium">Index:</span> {Math.round((f as any).indexing_time_ms)} ms
                                                    </div>
                                                  )}
                                                </div>
                                                <Button
                                                  variant="outline"
                                                  size="sm"
                                                  className="w-full mt-2"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setChunkSelection({
                                                      appId: trace.app_id || selectedApp,
                                                      sessionId: trace.session_id,
                                                      fileName: f.filename,
                                                    });
                                                    setChunkModalOpen(true);
                                                  }}
                                                >
                                                  View chunks
                                                </Button>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="text-sm text-muted-foreground">No files available.</div>
                                      )}

                                      {/* Query Traces Section */}
                                      {trace.query_traces && trace.query_traces.length > 0 && (
                                        <div className="space-y-3">
                                          <div className="font-semibold text-sm">Query Traces ({trace.query_traces.length})</div>
                                          <div className="space-y-3">
                                            {trace.query_traces.map((qt: any, qIdx: number) => (
                                              <details key={qIdx} className="group">
                                                <summary className="cursor-pointer list-none">
                                                  <div className="text-sm bg-background rounded-md p-3 border hover:border-primary/50 transition-colors">
                                                    <div className="flex items-start justify-between gap-2">
                                                      <div className="flex-1 min-w-0">
                                                        <div className="font-medium text-foreground mb-1 flex items-center gap-2">
                                                          <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded">Query #{qIdx + 1}</span>
                                                          <span className="truncate">{qt.query || "—"}</span>
                                                        </div>
                                                        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                                                          {typeof qt.total_time_ms === "number" && (
                                                            <div>
                                                              <span className="font-medium">Total:</span> {Math.round(qt.total_time_ms)} ms
                                                            </div>
                                                          )}
                                                          {typeof qt.result_count === "number" && (
                                                            <div>
                                                              <span className="font-medium">Results:</span> {qt.result_count}
                                                            </div>
                                                          )}
                                                          {typeof qt.timestamp === "number" && (
                                                            <div>
                                                              <span className="font-medium">Time:</span> {new Date(qt.timestamp * 1000).toLocaleTimeString()}
                                                            </div>
                                                          )}
                                                        </div>
                                                      </div>
                                                      <ChevronRight className="h-4 w-4 text-muted-foreground group-open:rotate-90 transition-transform shrink-0 mt-1" />
                                                    </div>
                                                  </div>
                                                </summary>
                                                <div className="mt-2 ml-4 p-3 bg-background rounded-md border border-l-4 border-l-primary/30">
                                                  <div className="grid gap-3 text-xs">
                                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                                      {typeof qt.embedding_time_ms === "number" && (
                                                        <div className="p-2 bg-muted/50 rounded">
                                                          <span className="font-medium text-foreground">Embedding:</span>
                                                          <div className="text-muted-foreground">{Math.round(qt.embedding_time_ms)} ms</div>
                                                        </div>
                                                      )}
                                                      {typeof qt.search_time_ms === "number" && (
                                                        <div className="p-2 bg-muted/50 rounded">
                                                          <span className="font-medium text-foreground">Search:</span>
                                                          <div className="text-muted-foreground">{Math.round(qt.search_time_ms)} ms</div>
                                                        </div>
                                                      )}
                                                      {typeof qt.processing_time_ms === "number" && (
                                                        <div className="p-2 bg-muted/50 rounded">
                                                          <span className="font-medium text-foreground">Processing:</span>
                                                          <div className="text-muted-foreground">{Math.round(qt.processing_time_ms)} ms</div>
                                                        </div>
                                                      )}
                                                      {typeof qt.result_count === "number" && (
                                                        <div className="p-2 bg-muted/50 rounded">
                                                          <span className="font-medium text-foreground">Results:</span>
                                                          <div className="text-muted-foreground">{qt.result_count}</div>
                                                        </div>
                                                      )}
                                                    </div>
                                                    {qt.query && (
                                                      <div className="p-2 bg-muted/30 rounded">
                                                        <div className="font-medium text-foreground mb-1">Query:</div>
                                                        <div className="text-muted-foreground break-words">{qt.query}</div>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                              </details>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )}
                            </>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground p-4">No traces available.</div>
                )}
              {allSortedTraces.length > 0 && (
                <div className="flex items-center justify-between px-2 py-4">
                  <div className="text-sm text-muted-foreground">
                    Showing {startIndex + 1} to {Math.min(endIndex, allSortedTraces.length)} of {allSortedTraces.length} entries
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(1)}
                      disabled={currentPage === 1}
                    >
                      <ChevronsLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="flex items-center gap-1 text-sm">
                      <span>Page</span>
                      <span className="font-medium">{currentPage}</span>
                      <span>of</span>
                      <span className="font-medium">{totalPages}</span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={currentPage === totalPages}
                    >
                      <ChevronsRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Dialog open={chunkModalOpen} onOpenChange={setChunkModalOpen}>
            <DialogContent className="sm:max-w-4xl w-[90vw] max-h-[85vh] [&>button[data-radix-dialog-close]]:hidden [&>button[aria-label='Close']]:hidden [&>button.absolute]:hidden">
              <DialogHeader>
                <div className="flex items-center justify-between">
                  <DialogTitle>File Chunks</DialogTitle>
                  <DialogClose asChild>
                    <Button type="button" size="icon" variant="ghost" aria-label="Close">
                      <X className="h-4 w-4" />
                    </Button>
                  </DialogClose>
                </div>
                <div className="grid gap-1 text-sm text-muted-foreground">
                  <div className="flex flex-wrap gap-1">
                    <span className="font-medium text-foreground">Session:</span>
                    <span>{chunkSelection.sessionId || "—"}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="font-medium text-foreground">File:</span>
                    <span className="break-all">{chunkSelection.fileName || "—"}</span>
                  </div>
                </div>
              </DialogHeader>
              <div className="max-h-[55vh] overflow-y-auto space-y-3 text-sm px-6 pb-6">
                {chunkQuery.isLoading && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading chunks…</span>
                  </div>
                )}
                {chunkQuery.isError && (
                  <div className="text-destructive">
                    {(chunkQuery.error as Error)?.message || "Failed to load chunks"}
                  </div>
                )}
                {!chunkQuery.isLoading && !chunkQuery.isError && chunkList.length === 0 && (
                  <div className="text-muted-foreground">No chunks available.</div>
                )}
                {!chunkQuery.isLoading && !chunkQuery.isError && chunkList.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border border-border rounded-md">
                      <thead className="bg-muted/70">
                        <tr>
                          <th className="text-left px-3 py-2 font-semibold">#</th>
                          <th className="text-left px-3 py-2 font-semibold">ID</th>
                          <th className="text-left px-3 py-2 font-semibold">Size</th>
                          <th className="text-left px-3 py-2 font-semibold">Metadata</th>
                          <th className="text-left px-3 py-2 font-semibold">Text</th>
                        </tr>
                      </thead>
                      <tbody>
                        {chunkList.map((chunk: any, idx: number) => (
                          <tr key={idx} className="border-t">
                            <td className="px-3 py-2 align-top">{idx + 1}</td>
                            <td className="px-3 py-2 align-top">{chunk.id || "—"}</td>
                            <td className="px-3 py-2 align-top">{typeof chunk.size === "number" ? chunk.size : "—"}</td>
                            <td className="px-3 py-2 align-top text-xs text-muted-foreground break-words">
                              {chunk.metadata ? JSON.stringify(chunk.metadata) : "—"}
                            </td>
                            <td className="px-3 py-2 align-top">
                              {chunk.text ? (
                                <div className="bg-muted/70 rounded p-2 text-foreground whitespace-pre-wrap max-h-48 overflow-auto">
                                  {chunk.text}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </TabsContent>

        <TabsContent value="test" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Test Service Interface</CardTitle>
              <CardDescription>Test the service interface with your application</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="selectApp">Select Application</Label>
                <Select value={selectedApp} onValueChange={setSelectedApp}>
                  <SelectTrigger id="selectApp">
                    <SelectValue placeholder="-- Select App ID --" />
                  </SelectTrigger>
                  <SelectContent>
                    {apps && apps.map((app) => (
                      <SelectItem key={app.app_id} value={app.app_id}>
                        {app.app_id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {currentSessionId && (
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-sm font-medium">Active Session: {currentSessionId}</p>
                </div>
              )}

              <div className="space-y-3">
                <Label htmlFor="pdfUpload">Create Session (Upload PDF)</Label>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                      className="whitespace-nowrap"
                    >
                      Choose File
                    </Button>
                    <span className="text-sm text-muted-foreground truncate">
                      {selectedFileNames.length > 0 ? selectedFileNames.join(", ") : "No file chosen"}
                    </span>
                  </div>
                  <Input
                    ref={fileInputRef}
                    id="pdfUpload"
                    type="file"
                    accept=".pdf"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const chosen = e.target.files ? Array.from(e.target.files).map(f => f.name) : [];
                      setSelectedFileNames(chosen);
                    }}
                  />
                  <Button
                    onClick={handleUploadAndCreateSession}
                    disabled={!selectedApp || selectedFileNames.length === 0 || createSessionMutation.isPending}
                    className="whitespace-nowrap self-start"
                  >
                    {createSessionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Upload & Create Session
                  </Button>
                </div>
                {uploadMessage && (
                  <p className="text-sm text-emerald-600">{uploadMessage}</p>
                )}
              </div>

              {currentSessionId ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="question">Ask Question</Label>
                    <div className="flex flex-col gap-3">
                      <Textarea
                        id="question"
                        placeholder="Enter your question..."
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        disabled={sessionQAMutation.isPending}
                        className="min-h-[96px] resize-y"
                      />
                      <Button
                        onClick={handleAskQuestion}
                        disabled={!question.trim() || sessionQAMutation.isPending}
                        className="bg-blue-600 hover:bg-blue-700 text-white h-11 px-6 whitespace-nowrap self-start"
                      >
                        {sessionQAMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Ask
                      </Button>
                    </div>
                  </div>

                  {answer && (
                    <div className="space-y-2">
                      <Label>Answer</Label>
                      <div className="p-4 rounded-lg border bg-muted text-foreground space-y-3">
                        <p className="text-sm font-semibold">Question:</p>
                        <pre className="text-sm whitespace-pre-wrap leading-relaxed text-muted-foreground bg-background p-2 rounded border border-muted">
                          {formattedQuestion}
                        </pre>
                        <p className="text-sm font-semibold">Answer:</p>
                        <pre className="text-sm whitespace-pre-wrap leading-relaxed bg-background p-3 rounded border border-muted max-h-80 overflow-auto">
                          {formattedAnswer}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-md bg-muted text-muted-foreground text-sm">
                  Upload a file and create a session to ask questions.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
