import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import type { ParserProfile } from "@shared/schema";
import { DocumentViewer } from "@/components/DocumentViewer";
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
import { 
  ArrowLeft, 
  Play, 
  Upload, 
  FileText,
  Cloud,
  Cpu,
  Settings,
  Loader2,
  X
} from "lucide-react";

export default function DocumentAnalyzerPage() {
  const [, setLocation] = useLocation();
  const { toast: rawToast } = useToast();
  const toast = (_args: Parameters<typeof rawToast>[0]) => {
    void rawToast;
    return;
  };
  
  // File state
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  
  // Pre-loaded documents state
  const [sampleFiles, setSampleFiles] = useState<Array<{file_id: string, file_name: string, thumbnail: string}>>([]);
  const [selectedPreloadedFile, setSelectedPreloadedFile] = useState<{file_id: string, file_name: string, thumbnail: string} | null>(null);
  const [loadedFileContent, setLoadedFileContent] = useState<string | null>(null);
  const [isLoadingSampleFile, setIsLoadingSampleFile] = useState(false);
  
  // Parser and analysis state
  const [selectedParser, setSelectedParser] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<string | null>(null);
  const [testResults, setTestResults] = useState("");
  
  // Result display state
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultView, setResultView] = useState<'table' | 'json'>('table');

  // Fetch saved parser profiles
  const { data: savedParsers = [] } = useQuery<ParserProfile[]>({
    queryKey: ["external-parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`);
        const response = await fetch(url, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        });
        
        if (!response.ok) return [];
        
        const data = await response.json();
        const profilesArray = Array.isArray(data) ? data : (data.profiles || []);
        
        return profilesArray.map((item: any) => ({
          id: item.id || item.name,
          name: item.name,
          description: item.description || '',
          type: item.type,
          config: item.config || {},
          status: item.status || 'active',
          version: item.version || '1.0.0',
          supportedFormats: item.supportedFormats || ["pdf", "docx", "txt", "html", "json"],
          performanceMetrics: item.performanceMetrics || null,
          testResults: item.testResults || null,
          createdBy: item.createdBy || null,
          createdAt: item.createdAt ? new Date(item.createdAt) : new Date(),
          updatedAt: item.updatedAt ? new Date(item.updatedAt) : new Date(),
        }));
      } catch (error) {
        console.error('Error fetching parser profiles:', error);
        return [];
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (filePreview && filePreview.startsWith('blob:')) {
        URL.revokeObjectURL(filePreview);
      }
    };
  }, [filePreview]);

  // Fetch profile config with sample files
  const fetchProfileConfig = async (parserName: string) => {
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.GET_CONFIG}?name=${encodeURIComponent(parserName)}&type=parser`);
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
      
      if (!response.ok) {
        console.error('Failed to fetch profile config');
        return;
      }
      
      const data = await response.json();
      if (data.status === 'success' && data.sample_files) {
        setSampleFiles(data.sample_files);
      } else {
        setSampleFiles([]);
      }
    } catch (error) {
      console.error('Error fetching profile config:', error);
      setSampleFiles([]);
    }
  };

  // Helper to extract task ID from response
  const extractTaskId = (data: any): string | null => {
    try {
      if (!data) return null;
      if (typeof data === 'string') return data;
      return (
        data.task_id || data.taskId || data.id || data.TaskId || data.TaskID ||
        data?.data?.task_id || data?.data?.taskId || data?.data?.id ||
        data?.result?.task_id || data?.result?.taskId || data?.result?.id ||
        null
      );
    } catch {
      return null;
    }
  };

  // Create task from file upload
  const createTaskFromFileUpload = async (file: File): Promise<string | null> => {
    if (!selectedParser || !file) {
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
      const parser = savedParsers.find((p: ParserProfile) => p.id === selectedParser);
      if (!parser) {
        throw new Error('Selected parser not found.');
      }

      const formData = new FormData();
      formData.append('file', file);
      formData.append('parser_profile', parser.name);
      
      console.log('📤 Creating parse task:', { parser: parser.name, file: file.name });

      const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE), {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to create parse task: ${response.status} - ${errorText}`);
      }

      const taskData = await response.json();
      
      if (taskData?.error || taskData?.status === 'error') {
        throw new Error(taskData.error || taskData.message || 'Unknown error');
      }
      
      const newTaskId = extractTaskId(taskData);
      
      if (!newTaskId) {
        throw new Error('No task ID returned from parse API');
      }

      setTaskId(newTaskId);
      const status = taskData.status || 'submitted';
      setTaskStatus(status);
      
      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId} - Status: ${status}`,
        duration: 3000,
      });
      
      return newTaskId;

    } catch (error: any) {
      toast({
        title: "Task creation failed",
        description: error.message || "Failed to create parse task.",
        variant: "destructive",
        duration: 3000,
      });
      setTaskId(null);
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  // Handle file drop
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files[0]) {
      handleFileUpload(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  // Handle file upload
  const handleFileUpload = async (file: File) => {
    // Clean up previous file
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    
    setUploadedFile(file);
    setTestResults("");
    setTaskId(null);
    setTaskStatus(null);
    
    // Create preview
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setFilePreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    } else if (file.type === 'application/pdf') {
      const url = URL.createObjectURL(file);
      setFilePreview(url);
    } else {
      setFilePreview(null);
    }

    // Create task if parser is selected
    if (selectedParser) {
      await createTaskFromFileUpload(file);
    }
  };

  // Handle file input change
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
  };

  // Handle run analysis
  const handleRunAnalysis = async () => {
    if (!taskId) {
      toast({
        title: "No task available",
        description: "Please upload a document first.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    setIsAnalyzing(true);
    setTestResults(`Fetching results for task ID: ${taskId}...`);
    
    try {
      const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.PARSER.RUNTIME_STATUS}/${taskId}`);
      
      const statusResponse = await fetch(statusUrl, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      
      if (!statusResponse.ok) {
        throw new Error(`Failed to get analysis results: ${statusResponse.status}`);
      }

      const result = await statusResponse.json();
      
      if (result.status) {
        setTaskStatus(result.status);
      }
      
      setTestResults(JSON.stringify(result, null, 2));
      
      if (result.status === 'completed' || result.status === 'success') {
        toast({
          title: "Analysis completed",
          description: "Document analysis completed successfully.",
          duration: 3000,
        });
        setResultModalOpen(true);
      } else if (result.status === 'failed' || result.status === 'failure' || result.status === 'error') {
        toast({
          title: "Analysis failed",
          description: result.error || "The analysis task failed.",
          variant: "destructive",
          duration: 3000,
        });
      }
      
    } catch (error: any) {
      const errorMessage = error.message || "Analysis failed. Please check your configuration.";
      toast({
        title: "Analysis Failed",
        description: errorMessage,
        variant: "destructive",
        duration: 3000,
      });
      setTestResults(`Analysis failed: ${errorMessage}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // CQRS Query: Load sample file from API
  const loadSampleFileFromApi = async (fileId: string, fileName: string, parserName: string): Promise<{fileContent: string, parsedText: string, outputJson: any, profileConfig: any} | null> => {
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LOAD_SAMPLE_FILE}?file_id=${encodeURIComponent(fileId)}&name=${encodeURIComponent(parserName)}&type=Parser`);
      console.log('🔵 Fetching sample file from API:', { fileId, fileName, parserName, url });
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'accept': 'application/json' },
      });
      
      console.log('🔵 API Response Status:', response.status, response.statusText);
      
      if (!response.ok) {
        throw new Error(`Failed to load sample file: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('🔵 API Response Data:', JSON.stringify(data).substring(0, 500));
      
      // Check for error response
      if (data.status === 'error') {
        console.error('❌ API returned error status:', data);
        throw new Error(data.message || 'Failed to load sample file');
      }
      
      // Check for success response with file data
      if (data && data.status === 'success' && data.file && data.file.content_base64) {
        console.log('✅ Successfully parsed API response');
        console.log('📄 File ID:', data.file.file_id);
        console.log('📄 File Name:', data.file.file_name);
        console.log('📄 File content_base64 length:', data.file.content_base64?.length || 0);
        console.log('📄 Output JSON exists:', !!data.output_json);
        console.log('📄 Profile Config exists:', !!data.profile_config);
        
        // Create the result object with output_json and profile_config for display
        // These fields might not always be present in the response
        const resultData = {
          profile_config: data.profile_config || null,
          output_json: data.output_json || null,
          file_info: {
            file_id: data.file.file_id,
            file_name: data.file.file_name,
            mime_type: data.file.mime_type
          }
        };
        
        console.log('📄 Result data:', JSON.stringify(resultData).substring(0, 300));
        
        return {
          fileContent: data.file.content_base64,
          parsedText: JSON.stringify(resultData, null, 2),
          outputJson: data.output_json || null,
          profileConfig: data.profile_config || null
        };
      }
      
      console.error('❌ Invalid response format. Data structure:', {
        hasData: !!data,
        status: data?.status,
        hasFile: !!data?.file,
        hasContentBase64: !!data?.file?.content_base64,
        dataKeys: data ? Object.keys(data) : []
      });
      throw new Error('Invalid response format - missing file data');
    } catch (error: any) {
      console.error('❌ Error loading sample file:', error);
      throw error;
    }
  };

  // CQRS Command: Handle pre-loaded document click
  const handlePreloadedDocumentClick = async (file: {file_id: string, file_name: string, thumbnail: string}) => {
    console.log('🔷 Preloaded document clicked:', file);
    
    if (!selectedParser) {
      toast({
        title: "No parser selected",
        description: "Please select a parser first.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }
    
    const parser = savedParsers.find((p: ParserProfile) => p.id === selectedParser);
    if (!parser) {
      toast({
        title: "Parser not found",
        description: "Selected parser not found.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }
    
    // Clear uploaded file state
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    setUploadedFile(null);
    setTestResults("");
    setTaskId(null);
    setTaskStatus(null);
    
    // Set the pre-loaded document
    setSelectedPreloadedFile(file);
    
    // Start loading
    setIsLoadingSampleFile(true);
    console.log('⏳ Loading sample file...');
    
    try {
      // Load the actual file from API with new parameters
      const fileData = await loadSampleFileFromApi(file.file_id, file.file_name, parser.name);
      
      if (fileData) {
        console.log('📦 File data received, setting preview...');
        
        // Detect MIME type from file extension
        const mimeType = file.file_name.toLowerCase().endsWith('.pdf') 
          ? 'application/pdf' 
          : file.file_name.toLowerCase().match(/\.(jpe?g|png|gif|bmp|tiff)$/i)
          ? `image/${file.file_name.split('.').pop()?.toLowerCase() || 'png'}`
          : 'application/pdf';
        
        console.log('🎯 Detected MIME type:', mimeType);
        
        const previewUrl = `data:${mimeType};base64,${fileData.fileContent}`;
        setFilePreview(previewUrl);
        setLoadedFileContent(fileData.fileContent);
        
        console.log('✅ Preview URL set, length:', previewUrl.length);
        
        // Set the parsed result with output_json and profile_config
        setTestResults(fileData.parsedText);
        console.log('✅ Test results set, length:', fileData.parsedText.length);
        
        toast({
          title: "Document loaded",
          description: `Loaded and parsed: ${file.file_name}`,
          duration: 3000,
        });
      }
    } catch (error: any) {
      console.error('❌ Failed to load preloaded document:', error);
      toast({
        title: "Failed to load document",
        description: error.message || "Could not load the sample file.",
        variant: "destructive",
        duration: 3000,
      });
      // Fallback to thumbnail
      setFilePreview(`data:image/png;base64,${file.thumbnail}`);
      console.log('⚠️ Falling back to thumbnail preview');
    } finally {
      setIsLoadingSampleFile(false);
      console.log('🏁 Loading complete');
    }
  };

  // Clear document
  const handleClearDocument = () => {
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    setUploadedFile(null);
    setFilePreview(null);
    setSelectedPreloadedFile(null);
    setLoadedFileContent(null);
    setTestResults("");
    setTaskId(null);
    setTaskStatus(null);
    setIsAnalyzing(false);
    
    const fileInput = document.getElementById('file-upload-analyzer') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
    
    toast({
      title: "Cleared",
      description: "Document and results cleared.",
      duration: 3000,
    });
  };

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <div className="border-b bg-card">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center space-x-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation("/parsers")}
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Parsers
            </Button>
            <div className="h-6 w-px bg-border" />
            <h1 className="text-lg font-semibold">Document Analyzer</h1>
          </div>
          
          <div className="flex items-center space-x-2">
            <Button
              variant="default"
              onClick={handleRunAnalysis}
              disabled={!taskId || isAnalyzing || isUploadingFile}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-2" />
                  Run analysis
                </>
              )}
            </Button>
            <Button variant="outline" disabled>
              <Settings className="w-4 h-4 mr-2" />
              Analyze options
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left & Center - Upload, Pre-loaded, and Document Viewer */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Top Section - Upload and Pre-loaded Documents (Horizontal) */}
          <div className="flex border-b bg-card" style={{ height: '45%' }}>
            {/* Upload Section */}
            <div className="w-1/2 border-r p-4 overflow-y-auto overflow-x-hidden">
            <div className="space-y-4">
              {/* Parser Selection */}
              <div className="space-y-2">
                <Label htmlFor="parser-selection" className="text-sm font-medium">Select Parser</Label>
                <Select
                  value={selectedParser}
                  onValueChange={async (value) => {
                    setSelectedParser(value);
                    // Fetch profile config to get sample files
                    const parser = savedParsers.find((p: ParserProfile) => p.id === value);
                    if (parser) {
                      await fetchProfileConfig(parser.name);
                    }
                    // If file is already uploaded, create task with new parser
                    if (uploadedFile && value) {
                      await createTaskFromFileUpload(uploadedFile);
                    }
                  }}
                >
                  <SelectTrigger className="max-w-full overflow-hidden">
                    <SelectValue placeholder={savedParsers.length === 0 ? "No parsers configured" : "Choose a parser"} />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(50vw-4rem)]">
                    {savedParsers.length === 0 ? (
                      <SelectItem value="none" disabled>
                        <div className="flex items-center space-x-2 text-muted-foreground">
                          <FileText className="w-4 h-4" />
                          <span>No Parser Configured</span>
                        </div>
                      </SelectItem>
                    ) : (
                      savedParsers.map((parser: ParserProfile) => (
                        <SelectItem key={parser.id} value={parser.id}>
                          <div className="flex items-center space-x-2">
                            {['azure-document-ai', 'google-document-ai'].includes(parser.type) ? (
                              <Cloud className="w-4 h-4" />
                            ) : (
                              <Cpu className="w-4 h-4" />
                            )}
                            <span>{parser.name}</span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                {!selectedParser && (
                  <p className="text-xs text-amber-600">
                    Please select a parser before uploading
                  </p>
                )}
              </div>

              {/* Upload Area */}
              <div className="space-y-3">
                <Label className="text-sm font-medium">Upload Document</Label>
                <div
                  className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                    isDragging 
                      ? 'border-primary bg-primary/5' 
                      : 'border-border hover:border-primary/50'
                  }`}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                >
                  <Upload className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground mb-3">
                    Drag & drop file here or
                  </p>
                  <label htmlFor="file-upload-analyzer">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="w-full" 
                      asChild
                      disabled={!selectedParser || isUploadingFile}
                    >
                      <span>
                        <Upload className="w-4 h-4 mr-2" />
                        {isUploadingFile ? 'Uploading...' : 'Browse for files'}
                      </span>
                    </Button>
                  </label>
                  <input
                    id="file-upload-analyzer"
                    type="file"
                    className="hidden"
                    accept=".pdf,.png,.jpg,.jpeg,.tiff,.bmp,.gif"
                    onChange={handleFileInputChange}
                    disabled={!selectedParser || isUploadingFile}
                  />
                </div>

                {/* Current Document */}
                {uploadedFile && (
                  <Card className="p-3 bg-muted/50">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium">Current Document</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        onClick={handleClearDocument}
                        disabled={isUploadingFile || isAnalyzing}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                    <div className="flex items-center space-x-2 p-2 bg-background rounded">
                      <FileText className="w-4 h-4 text-primary flex-shrink-0" />
                      <span className="text-xs truncate">{uploadedFile.name}</span>
                    </div>
                  </Card>
                )}

                {/* Task Status */}
                {isUploadingFile && (
                  <div className="text-sm text-blue-600 p-2 bg-blue-50 rounded border border-blue-200">
                    Creating parse task...
                  </div>
                )}
                
                {taskId && !isUploadingFile && (
                  <div className="text-sm text-green-600 p-2 bg-green-100 rounded border border-green-200">
                    <div className="font-medium">Task ID: <span className="font-mono text-xs bg-green-200 px-1 py-0.5 rounded">{taskId}</span></div>
                    <div className="text-xs mt-1">Status: {taskStatus || 'Ready'}</div>
                  </div>
                )}
              </div>
            </div>
          </div>

            {/* Pre-loaded Documents Section */}
            <div className="w-1/2 p-4 overflow-y-auto overflow-x-hidden">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">Pre-loaded Documents</Label>
                  {isLoadingSampleFile && (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  )}
                </div>
                {sampleFiles.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 max-h-[calc(45vh-100px)] overflow-y-auto pr-2">
                    {sampleFiles.map((file) => (
                      <Card
                        key={file.file_id}
                        className={`cursor-pointer transition-all hover:shadow-md overflow-hidden ${
                          selectedPreloadedFile?.file_id === file.file_id 
                            ? 'ring-2 ring-primary' 
                            : ''
                        } ${isLoadingSampleFile ? 'opacity-50 pointer-events-none' : ''}`}
                        onClick={() => handlePreloadedDocumentClick(file)}
                      >
                        <div className="p-3">
                          <div className="aspect-square bg-muted rounded overflow-hidden mb-2 flex items-center justify-center">
                            <img
                              src={`data:image/png;base64,${file.thumbnail}`}
                              alt={file.file_name}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <p className="text-xs truncate font-medium text-center" title={file.file_name}>
                            {file.file_name}
                          </p>
                        </div>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <FileText className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-30" />
                    <p className="text-xs text-muted-foreground">
                      No pre-loaded documents available
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Section - Document Viewer */}
          <div className="flex-1 bg-muted/20 overflow-hidden">
            <DocumentViewer 
              file={uploadedFile} 
              filePreview={filePreview}
              preloadedFileName={selectedPreloadedFile?.file_name}
            />
          </div>
        </div>

        {/* Right Section - Analysis Results */}
        <div className="w-96 border-l bg-card flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Analysis Results</CardTitle>
            <CardDescription>View parsed document data</CardDescription>
          </CardHeader>
          
          <CardContent className="flex-1 flex flex-col space-y-3 overflow-hidden">
            {testResults ? (
              <>
                <div className="flex items-center justify-between">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTestResults("");
                      setTaskStatus(null);
                    }}
                  >
                    Clear
                  </Button>
                </div>
                
                <div 
                  className="flex-1 bg-muted/50 p-3 rounded-lg border overflow-y-auto cursor-pointer hover:bg-muted"
                  onClick={() => setResultModalOpen(true)}
                >
                  {(() => {
                    try {
                      const parsed = JSON.parse(testResults);
                      if (!parsed || typeof parsed !== 'object') {
                        return <pre className="text-xs whitespace-pre-wrap font-mono">{String(parsed)}</pre>;
                      }
                      
                      // Extract profile_config, output_json, and file_info from response
                      const profileConfig = parsed.profile_config || null;
                      const outputJson = parsed.output_json || null;
                      const fileInfo = parsed.file_info || null;
                      
                      return (
                        <div className="text-xs">
                          <div className="mb-3">
                            <table className="w-full border-collapse">
                              <thead className="bg-primary/5">
                                <tr>
                                  <th className="py-2 px-3 text-left border-b font-semibold text-blue-700 text-xs">Field</th>
                                  <th className="py-2 px-3 text-left border-b font-semibold text-blue-700 text-xs">Value</th>
                                </tr>
                              </thead>
                              <tbody>
                                {fileInfo && (
                                  <tr className="border-b hover:bg-muted/30">
                                    <td className="py-2 px-3 font-medium align-top">File_info</td>
                                    <td className="py-2 px-3 align-top">
                                      <div className="max-h-32 overflow-y-auto text-muted-foreground whitespace-pre-wrap break-words text-xs">
                                        {JSON.stringify(fileInfo, null, 2)}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                                <tr className="border-b hover:bg-muted/30">
                                  <td className="py-2 px-3 font-medium align-top">Profile_config</td>
                                  <td className="py-2 px-3 align-top">
                                    <div className="max-h-32 overflow-y-auto text-muted-foreground whitespace-pre-wrap break-words text-xs">
                                      {profileConfig ? JSON.stringify(profileConfig, null, 2) : 'null'}
                                    </div>
                                  </td>
                                </tr>
                                <tr className="border-b hover:bg-muted/30">
                                  <td className="py-2 px-3 font-medium align-top">Output_json</td>
                                  <td className="py-2 px-3 align-top">
                                    <div className="max-h-32 overflow-y-auto text-muted-foreground whitespace-pre-wrap break-words text-xs">
                                      {outputJson ? JSON.stringify(outputJson, null, 2) : 'null'}
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    } catch {
                      return <pre className="text-xs whitespace-pre-wrap font-mono">{testResults}</pre>;
                    }
                  })()}
                </div>
                <p className="text-xs text-muted-foreground text-center">
                  Click on results to view in modal with table/JSON format
                </p>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-center p-8">
                <div>
                  <FileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-30" />
                  <p className="text-sm text-muted-foreground mb-2">
                    No analysis results yet
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Upload a document and click "Run analysis"
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </div>
      </div>

      {/* Results Modal */}
      <Dialog open={resultModalOpen} onOpenChange={(open) => { setResultModalOpen(open); if (!open) setResultView('table'); }}>
        <DialogContent className="max-w-4xl [&>button[data-radix-dialog-close]]:hidden [&>button[aria-label='Close']]:hidden [&>button.absolute]:hidden">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle>Parser Analysis Results</DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={resultView === 'table' ? 'default' : 'outline'}
                  onClick={() => setResultView('table')}
                >
                  Table
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={resultView === 'json' ? 'default' : 'outline'}
                  onClick={() => setResultView('json')}
                >
                  Raw JSON
                </Button>
                <DialogClose asChild>
                  <Button type="button" size="icon" variant="ghost" aria-label="Close">
                    <X className="h-4 w-4" />
                  </Button>
                </DialogClose>
              </div>
            </div>
          </DialogHeader>

          <div className="bg-white p-4 rounded-md border max-h-[70vh] overflow-auto">
            {resultView === 'table' ? (
              (() => {
                try {
                  const parsed = JSON.parse(testResults || 'null');
                  if (!parsed || typeof parsed !== 'object') {
                    return (
                      <pre className="text-sm whitespace-pre-wrap font-mono text-gray-800 break-words">{String(parsed)}</pre>
                    );
                  }
                  
                  // Extract profile_config, output_json, and file_info from response
                  const profileConfig = parsed.profile_config || null;
                  const outputJson = parsed.output_json || null;
                  const fileInfo = parsed.file_info || null;
                  
                  return (
                    <div className="bg-white">
                      <table className="w-full table-fixed">
                        <thead className="bg-blue-50/30">
                          <tr>
                            <th className="py-4 px-6 text-left border-b border-blue-100 font-semibold text-blue-700 text-sm w-1/4">Field</th>
                            <th className="py-4 px-6 text-left border-b border-blue-100 font-semibold text-blue-700 text-sm">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {fileInfo && (
                            <tr className="border-b border-blue-50 hover:bg-blue-50/30 transition-colors">
                              <td className="py-4 px-6 font-semibold text-blue-700 align-top break-words">File_info</td>
                              <td className="py-4 px-6 align-top break-words overflow-hidden">
                                <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed break-words overflow-wrap-anywhere max-h-96 overflow-y-auto">
                                  {JSON.stringify(fileInfo, null, 2)}
                                </div>
                              </td>
                            </tr>
                          )}
                          <tr className="border-b border-blue-50 hover:bg-blue-50/30 transition-colors">
                            <td className="py-4 px-6 font-semibold text-blue-700 align-top break-words">Profile_config</td>
                            <td className="py-4 px-6 align-top break-words overflow-hidden">
                              <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed break-words overflow-wrap-anywhere max-h-96 overflow-y-auto">
                                {profileConfig ? JSON.stringify(profileConfig, null, 2) : 'null'}
                              </div>
                            </td>
                          </tr>
                          <tr className="border-b border-blue-50 hover:bg-blue-50/30 transition-colors">
                            <td className="py-4 px-6 font-semibold text-blue-700 align-top break-words">Output_json</td>
                            <td className="py-4 px-6 align-top break-words overflow-hidden">
                              <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed break-words overflow-wrap-anywhere max-h-96 overflow-y-auto">
                                {outputJson ? JSON.stringify(outputJson, null, 2) : 'null'}
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                } catch {
                  return (
                    <pre className="text-sm whitespace-pre-wrap font-mono text-gray-800 break-words overflow-wrap-anywhere">{testResults}</pre>
                  );
                }
              })()
            ) : (
              <pre className="text-sm whitespace-pre-wrap font-mono text-gray-800 leading-relaxed break-words overflow-wrap-anywhere">
                {testResults}
              </pre>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(testResults || '');
                  toast({ title: 'Copied', description: 'Results copied to clipboard.', duration: 3000 });
                } catch (err) {
                  toast({ title: 'Copy failed', description: 'Could not copy to clipboard.', variant: 'destructive', duration: 3000 });
                }
              }}
            >
              Copy Raw JSON
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
