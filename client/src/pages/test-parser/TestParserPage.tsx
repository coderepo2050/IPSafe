import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import type { ParserProfile } from "@shared/schema";
import { Upload, X, Play, Loader2, FileText, TestTube, Download, Eye, Cpu } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DocumentViewer } from "@/components/DocumentViewer";
import { Textarea } from "@/components/ui/textarea";
import { testFilesApi } from "@/services/testFilesApi";

export default function TestParserPage() {
  const [selectedParserForAnalysis, setSelectedParserForAnalysis] = useState<string>("");
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  
  // New state for evaluation datasets and files
  const [selectedDataset, setSelectedDataset] = useState<string>("");
  const [datasets, setDatasets] = useState<any[]>([]);
  const [isLoadingDatasets, setIsLoadingDatasets] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [evaluationFiles, setEvaluationFiles] = useState<any[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [fileContent, setFileContent] = useState<any>(null);
  const [isLoadingFileContent, setIsLoadingFileContent] = useState(false);

  // Output modal state
  const [outputModalOpen, setOutputModalOpen] = useState(false);
  const [outputModalContent, setOutputModalContent] = useState<string>('');
  const [outputModalTitle, setOutputModalTitle] = useState<string>('Output');
  const [outputModalView, setOutputModalView] = useState<'formatted' | 'json'>('formatted');

  const { toast } = useToast();

  // Cleanup object URLs when component unmounts
  useEffect(() => {
    return () => {
      if (filePreview && filePreview.startsWith('blob:')) {
        URL.revokeObjectURL(filePreview);
      }
    };
  }, [filePreview]);

  // Load datasets on component mount
  useEffect(() => {
    loadDatasets();
  }, []);

  // Load datasets from evaluation API
  const loadDatasets = async () => {
    setIsLoadingDatasets(true);
    try {
      const response = await testFilesApi.listDatasets();
      
      // Handle response format - follow existing pattern from ParsersPage
      let datasetList: any[] = [];
      if (Array.isArray(response)) {
        // Direct array format
        datasetList = response.map((item: any) => ({
          id: item.id || item.name || '',
          name: item.name || '',
          description: item.description || '',
          created_at: item.created_at || ''
        }));
      } else if (response && response.datasets && Array.isArray(response.datasets)) {
        // Wrapped in datasets object
        datasetList = response.datasets.map((item: any) => ({
          id: item.id || item.name || '',
          name: item.name || '',
          description: item.description || '',
          created_at: item.created_at || ''
        }));
      }
      
      setDatasets(datasetList);

      if (datasetList.length === 0) {
        toast({
          title: "No datasets found",
          description: "Please create a dataset first.",
          duration: 3000,
        });
      }
    } catch (error) {
      console.error('Error loading datasets:', error);
      toast({
        title: "Failed to load datasets",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingDatasets(false);
    }
  };

  // Load files from selected dataset filtered by the chosen parser profile
  const loadFiles = async (datasetId: string, parserId?: string) => {
    setIsLoadingFiles(true);
    setSelectedFile("");
    setFileContent(null);
    setEvaluationFiles([]);

    try {
      const parserProfile = savedParsers.find((p) => p.id === (parserId || selectedParserForAnalysis));
      if (!parserProfile) {
        setIsLoadingFiles(false);
        return;
      }

      const response = await testFilesApi.listDatasetFiles({
        step: 'parser',
        parser_profile: parserProfile.name,
        dataset_name: datasetId
      });

      // Handle response format
      let fileList: any[] = [];
      const responseData = response as any; // Cast to any for flexible response handling
      
      if (responseData && Array.isArray(responseData.parsed_files) && responseData.parsed_files.length > 0) {
        fileList = responseData.parsed_files.map((item: any) => ({
          id: item.id || item.file_id || '',
          file_name: item.file_name || item.name || '',
          thumbnail: item.thumbnail || '',
          mime_type: item.mime_type || '',
          created_at: item.created_at || ''
        }));
      }

      setEvaluationFiles(fileList);

      if (fileList.length === 0) {
        toast({
          title: "No files found",
          description: "This dataset has no files.",
          duration: 3000,
        });
      }
    } catch (error) {
      console.error('Error loading files:', error);
      toast({
        title: "Failed to load files",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingFiles(false);
    }
  };

  // Load file content from evaluation API
  const loadFileContent = async (fileId: string) => {
    setIsLoadingFileContent(true);
    try {
      const result = await testFilesApi.readFile(fileId);
      
      // Extract parser_output from the output field if it exists
      if (result.output && typeof result.output === 'object') {
        // The output might be wrapped in a structure like {task_id, status, parser_output}
        // We only want to display the parser_output content
        const extractedOutput = result.output.parser_output || result.output;
        setFileContent({
          ...result,
          output: extractedOutput
        });
      } else {
        setFileContent(result);
      }

      toast({
        title: "File loaded",
        description: "File content loaded successfully.",
        duration: 3000,
      });
    } catch (error) {
      console.error('Error loading file:', error);
      toast({
        title: "Failed to load file",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingFileContent(false);
    }
  };

  // Handle file selection from evaluation files
  const handleSelectEvaluationFile = (fileId: string) => {
    setSelectedFile(fileId);
    loadFileContent(fileId);
  };

  // Fetch saved parser profiles
  const { data: savedParsers = [], isLoading } = useQuery<ParserProfile[]>({
    queryKey: ["external-parser-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`);
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        });
        
        if (!response.ok) {
          throw new Error(`Failed to fetch parser profiles: ${response.status}`);
        }
        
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

  // Load files when dataset and parser are selected (after parser list is available)
  useEffect(() => {
    if (selectedDataset && selectedParserForAnalysis) {
      loadFiles(selectedDataset, selectedParserForAnalysis);
    }
  }, [selectedDataset, selectedParserForAnalysis, savedParsers]);

  // Handle file input change
  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    
    if (!file) {
      return;
    }
    
    // Clean up any existing file preview
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    
    // Reset state
    setIsAnalyzing(false);
    setIsUploadingFile(false);
    setTestResults("");
    setTaskId(null);
    
    setUploadedFile(file);
    setTestDocument("");
    
    // Create preview for images, PDFs, and text files
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setFilePreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    } else if (file.type === 'application/pdf') {
      const url = URL.createObjectURL(file);
      setFilePreview(url);
    } else if (file.type.startsWith('text/') || file.name.match(/\.(txt|csv|log|md|json|xml|html|htm|yaml|yml)$/i)) {
      const url = URL.createObjectURL(file);
      setFilePreview(url);
    } else {
      setFilePreview(null);
    }

    // Check if a parser is selected
    if (!selectedParserForAnalysis) {
      toast({
        title: "Select a parser first",
        description: "Please select a parser profile before uploading a file.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Create task immediately
    const newTaskId = await createTaskFromFileUpload(file);
    if (newTaskId) {
      console.log('✅ Task ID generated on upload:', newTaskId);
    }
  };

  const removeFile = () => {
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    
    setUploadedFile(null);
    setFilePreview(null);
    setTaskId(null);
    setTestResults("");
    setIsAnalyzing(false);
    setIsUploadingFile(false);
    
    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
    
    toast({
      title: "File removed",
      description: "Document removed successfully.",
      duration: 3000,
    });
  };

  const runDocumentAnalysis = async () => {
    if (!taskId) {
      if (!uploadedFile && testDocument.trim()) {
        const newTaskId = await createTaskFromTextInput();
        if (!newTaskId) {
          return;
        }
        setTaskId(newTaskId);
      } else {
        toast({
          title: "No task available",
          description: "Please upload a document or provide sample text first.",
          variant: "destructive",
          duration: 3000,
        });
        return;
      }
    }

    setIsAnalyzing(true);
    setTestResults(`Getting results for task ID: ${taskId}...`);
    
    try {
      let attempts = 0;
      const maxAttempts = 30;
      
      while (attempts < maxAttempts) {
        attempts++;
        setTestResults(`Getting results for task ID: ${taskId}\nPolling... (attempt ${attempts}/${maxAttempts})`);
        
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        const statusUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.PARSER.RUNTIME_STATUS}/${taskId}`);
        
        const statusResponse = await fetch(statusUrl, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        });
        
        if (!statusResponse.ok) {
          if (statusResponse.status === 404) {
            continue;
          }
          throw new Error(`Failed to get analysis results: ${statusResponse.status}`);
        }

        const result = await statusResponse.json();
        
        if (result.status === 'completed' || result.status === 'success' || result.result) {
          setTestResults(JSON.stringify(result, null, 2));
          toast({
            title: "Analysis completed",
            description: "Document analysis completed successfully.",
            duration: 3000,
          });
          return;
        } else if (result.status === 'failed' || result.status === 'error') {
          throw new Error(`Analysis task failed: ${result.error || 'Unknown error'}`);
        }
      }
      
      throw new Error('Analysis timed out. Please try with a smaller file.');
      
    } catch (error) {
      let errorMessage = "Analysis failed.";
      
      if (error instanceof Error) {
        errorMessage = error.message;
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
    }
  };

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

  // Save parser output with comprehensive logging
  const saveParserOutput = async () => {
    console.log('='.repeat(80));
    console.log('💾 SAVE PARSER OUTPUT - Starting save process');
    console.log('='.repeat(80));

    // Validate required data
    if (!testResults || !selectedFile) {
      console.error('❌ Save validation failed:');
      console.error('  testResults:', testResults ? 'Present' : 'Missing');
      console.error('  selectedFile:', selectedFile ? selectedFile : 'Missing');
      
      toast({
        title: "Cannot save",
        description: "No results or file ID available to save.",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    console.log('✅ Initial validation passed');
    console.log('  testResults length:', testResults.length, 'characters');
    console.log('  selectedFile:', selectedFile);

    try {
      // Find selected parser profile
      const selectedParser = savedParsers.find((p: ParserProfile) => p.id === selectedParserForAnalysis);
      
      console.log('-'.repeat(80));
      console.log('🔍 Profile lookup:');
      console.log('  selectedParserForAnalysis ID:', selectedParserForAnalysis);
      console.log('  Available parsers count:', savedParsers.length);
      console.log('  Available parser IDs:', savedParsers.map(p => p.id).join(', '));
      
      if (!selectedParser) {
        console.error('❌ Parser profile not found!');
        throw new Error('Selected parser profile not found');
      }

      console.log('✅ Parser profile found:');
      console.log('  Parser ID:', selectedParser.id);
      console.log('  Parser Name:', selectedParser.name);
      console.log('  Parser Type:', selectedParser.type);
      console.log('  Parser Config:', JSON.stringify(selectedParser.config, null, 2));

      // Parse test results
      console.log('-'.repeat(80));
      console.log('📋 Parsing test results JSON...');
      let parsedResults;
      try {
        parsedResults = JSON.parse(testResults);
        console.log('✅ Results parsed successfully');
        console.log('  Result keys:', Object.keys(parsedResults).join(', '));
        console.log('  Result structure:', JSON.stringify(parsedResults, null, 2).substring(0, 500) + '...');
      } catch (parseError) {
        console.error('❌ Failed to parse results as JSON:', parseError);
        throw new Error('Results are not valid JSON');
      }

      // Extract only parser_output from the results
      const parserOutput = parsedResults.parser_output || parsedResults.result?.parser_output || parsedResults;
      console.log('📤 Extracted parser_output:', typeof parserOutput);
      console.log('  Parser output keys:', typeof parserOutput === 'object' ? Object.keys(parserOutput).join(', ') : 'N/A');

      // Construct save payload with only parser_output
      const savePayload = {
        test_file_id: selectedFile,
        parser_profile_name: selectedParser.name,
        output_json: parserOutput
      };

      console.log('-'.repeat(80));
      console.log('📦 Constructed save payload:');
      console.log('='.repeat(80));
      console.log('Parameter: test_file_id');
      console.log('  Value:', savePayload.test_file_id);
      console.log('  Type:', typeof savePayload.test_file_id);
      console.log('-'.repeat(80));
      console.log('Parameter: parser_profile_name');
      console.log('  Value:', savePayload.parser_profile_name);
      console.log('  Type:', typeof savePayload.parser_profile_name);
      console.log('-'.repeat(80));
      console.log('Parameter: output_json');
      console.log('  Type:', typeof savePayload.output_json);
      console.log('  Is Array:', Array.isArray(savePayload.output_json));
      console.log('  Top-level keys:', Object.keys(savePayload.output_json).join(', '));
      console.log('');
      console.log('  📄 COMPLETE output_json STRUCTURE:');
      console.log('  ' + '='.repeat(76));
      console.log(JSON.stringify(savePayload.output_json, null, 2));
      console.log('  ' + '='.repeat(76));
      console.log('');
      console.log('  📊 output_json BREAKDOWN:');
      
      // Log each top-level property in detail
      Object.keys(savePayload.output_json).forEach(key => {
        const value = savePayload.output_json[key];
        console.log(`  - ${key}:`);
        console.log(`      Type: ${typeof value}`);
        if (Array.isArray(value)) {
          console.log(`      Is Array: true`);
          console.log(`      Length: ${value.length}`);
          if (value.length > 0) {
            console.log(`      First item type: ${typeof value[0]}`);
            console.log(`      First item keys: ${typeof value[0] === 'object' && value[0] !== null ? Object.keys(value[0]).join(', ') : 'N/A'}`);
            console.log(`      First item preview: ${JSON.stringify(value[0], null, 2).substring(0, 200)}...`);
          }
        } else if (typeof value === 'object' && value !== null) {
          console.log(`      Keys: ${Object.keys(value).join(', ')}`);
          console.log(`      Value: ${JSON.stringify(value, null, 2).substring(0, 200)}...`);
        } else {
          console.log(`      Value: ${String(value).substring(0, 100)}`);
        }
      });
      console.log('='.repeat(80));

      // Build API URL
      const saveUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EVALUATION.PROFILE_PARSER_FILE_OUTPUT_SAVE);
      console.log('🌐 API Endpoint:', saveUrl);

      // Make API call
      console.log('📡 Making POST request to save parser output...');
      const response = await fetch(saveUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(savePayload),
      });

      console.log('📥 Response received:');
      console.log('  Status:', response.status);
      console.log('  Status Text:', response.statusText);
      console.log('  OK:', response.ok);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Save failed:');
        console.error('  Status:', response.status);
        console.error('  Error body:', errorText);
        throw new Error(`Failed to save: ${response.status} - ${errorText}`);
      }

      const result = await response.json();
      console.log('✅ Save successful!');
      console.log('  Response:', JSON.stringify(result, null, 2));
      console.log('='.repeat(80));

      toast({
        title: "Results Saved",
        description: "Parser results saved successfully.",
        variant: "success",
        duration: 3000,
      });
    } catch (error) {
      console.error('='.repeat(80));
      console.error('❌ SAVE PARSER OUTPUT ERROR:');
      console.error('  Error type:', typeof error);
      console.error('  Error name:', error instanceof Error ? error.name : 'Unknown');
      console.error('  Error message:', error instanceof Error ? error.message : String(error));
      console.error('  Error stack:', error instanceof Error ? error.stack : 'No stack');
      console.error('='.repeat(80));
      
      toast({
        title: "Save Failed",
        description: error instanceof Error ? error.message : "Failed to save results",
        variant: "destructive",
        duration: 3000,
      });
      throw error;
    }
  };

  const createTaskFromTextInput = async (): Promise<string | null> => {
    if (!selectedParserForAnalysis || !testDocument.trim()) {
      toast({
        title: "Missing requirements",
        description: "Please select a parser and provide sample text.",
        variant: "destructive",
        duration: 3000,
      });
      return null;
    }

    setIsUploadingFile(true);
    
    try {
      const selectedParser = savedParsers.find((p: ParserProfile) => p.id === selectedParserForAnalysis);
      if (!selectedParser) {
        throw new Error('Selected parser not found.');
      }

      const formData = new FormData();
      const textBlob = new Blob([testDocument], { type: 'text/plain' });
      formData.append('file', textBlob, 'text-input.txt');
      formData.append('parser_profile', selectedParser.name);

      const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE), {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`Failed to create parse task: ${response.status}`);
      }

      const taskData = await response.json();
      const newTaskId = extractTaskId(taskData);
      
      if (!newTaskId) {
        throw new Error('No task ID returned from parse API');
      }
      
      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId}`,
      });
      
      return newTaskId;

    } catch (error) {
      toast({
        title: "Task creation failed",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  const createTaskFromFileUpload = async (file: File): Promise<string | null> => {
    if (!selectedParserForAnalysis || !file) {
      return null;
    }

    setIsUploadingFile(true);
    
    try {
      const selectedParser = savedParsers.find((p: ParserProfile) => p.id === selectedParserForAnalysis);
      if (!selectedParser) {
        throw new Error('Selected parser not found.');
      }

      const formData = new FormData();
      formData.append('file', file);
      formData.append('parser_profile', selectedParser.name);

      const response = await fetch(buildApiUrl(API_CONFIG.ENDPOINTS.PARSER.RUNTIME_PARSE), {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`Failed to create parse task: ${response.status}`);
      }

      const taskData = await response.json();
      const newTaskId = extractTaskId(taskData);
      
      if (!newTaskId) {
        throw new Error('No task ID returned');
      }

      setTaskId(newTaskId);
      
      toast({
        title: "Task created",
        description: `Parse task ID: ${newTaskId}`,
        duration: 3000,
      });
      
      return newTaskId;

    } catch (error) {
      toast({
        title: "Task creation failed",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
        duration: 3000,
      });
      setTaskId(null);
      return null;
    } finally {
      setIsUploadingFile(false);
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <TestTube className="w-8 h-8" />
          Evaluation
        </h1>
        <p className="text-muted-foreground mt-2">
          Quick document parsing test - Upload a document and test with saved parser profiles
        </p>
      </div>

      {/* Evaluation Datasets Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="w-5 h-5" />
            Load from Evaluation Datasets
          </CardTitle>
          <CardDescription>
            Select a dataset and file to load for testing
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Dataset Selection */}
            <div className="space-y-2">
              <Label>Select Dataset</Label>
              <Select
                value={selectedDataset}
                onValueChange={setSelectedDataset}
                disabled={isLoadingDatasets}
              >
                <SelectTrigger>
                  <SelectValue placeholder={isLoadingDatasets ? "Loading datasets..." : "Choose a dataset..."} />
                </SelectTrigger>
                <SelectContent>
                  {datasets.map((dataset) => (
                    <SelectItem key={dataset.id || dataset.name} value={dataset.id || dataset.name}>
                      {dataset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Files Selection */}
            <div className="space-y-2">
              <Label>Select File</Label>
              {isLoadingFiles ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="ml-2">Loading files...</span>
                </div>
              ) : evaluationFiles.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p>No files found in this dataset</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 max-h-[300px] overflow-y-auto p-2 border rounded-lg">
                  {evaluationFiles.map((file) => (
                    <div
                      key={file.id}
                      onClick={() => handleSelectEvaluationFile(file.id)}
                      className={`cursor-pointer border rounded-lg p-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${
                        selectedFile === file.id ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950' : ''
                      }`}
                    >
                      <div className="aspect-square mb-2 bg-slate-100 dark:bg-slate-800 rounded border flex items-center justify-center overflow-hidden">
                        {file.thumbnail ? (
                          <img 
                            src={file.thumbnail} 
                            alt={file.file_name} 
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-8 h-8 text-muted-foreground" />
                        )}
                      </div>
                      <div className="text-xs text-center">
                        <p className="font-medium truncate" title={file.file_name}>
                          {file.file_name}
                        </p>
                        <p className="text-muted-foreground mt-1">
                          {file.mime_type?.split('/')[1]?.toUpperCase() || 'FILE'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Document Preview */}
          {fileContent && selectedFile && (
            <div className="space-y-2">
              <Label>Document Preview</Label>
              <div className="border rounded-lg overflow-hidden">
                {fileContent.thumbnail && (
                  <div className="bg-slate-50 dark:bg-slate-900 p-4 flex justify-center">
                    <img 
                      src={fileContent.thumbnail} 
                      alt="Document preview" 
                      className="max-w-full h-auto max-h-[400px] rounded border shadow-sm"
                    />
                  </div>
                )}
                {fileContent.content && (
                  <div className="p-4 max-h-[300px] overflow-auto bg-white dark:bg-slate-800">
                    <pre className="text-xs whitespace-pre-wrap break-words text-gray-800 dark:text-gray-200">
                      {typeof fileContent.content === 'string' 
                        ? fileContent.content 
                        : JSON.stringify(fileContent.content, null, 2)}
                    </pre>
                  </div>
                )}
                {!fileContent.thumbnail && !fileContent.content && (
                  <div className="p-8 text-center text-muted-foreground">
                    <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                    <p>No preview available</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[70%_30%] gap-6">
        {/* Left Panel: Upload & Test */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-5 h-5" />
              Document Upload & Testing
            </CardTitle>
            <CardDescription>
              Select a parser profile and upload or input text to test parsing
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Parser Selection */}
            <div className="space-y-2">
              <Label>Select Parser Profile</Label>
              <Select
                value={selectedParserForAnalysis}
                onValueChange={(value) => {
                  setSelectedParserForAnalysis(value);
                  // Reset page state to defaults while leaving dataset selection intact
                  setTestDocument("");
                  setTestResults("");
                  setUploadedFile(null);
                  setFilePreview(null);
                  setIsAnalyzing(false);
                  setTaskId(null);
                  setIsUploadingFile(false);
                  setSelectedFile("");
                  setEvaluationFiles([]);
                  setFileContent(null);
                  setIsLoadingFileContent(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a saved parser..." />
                </SelectTrigger>
                <SelectContent>
                  {savedParsers.map((parser) => (
                    <SelectItem key={parser.id} value={parser.id}>
                      <div className="flex items-center space-x-2">
                        <FileText className="w-4 h-4" />
                        <span>{parser.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* File Upload */}
            <div className="space-y-2">
              <Label>Upload Document</Label>
              <div className="border-2 border-dashed border-muted rounded-lg p-6 text-center">
                {!uploadedFile ? (
                  <div>
                    <Upload className="w-12 h-12 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground mb-4">
                      Click to upload or drag and drop
                    </p>
                    <Input
                      id="file-upload"
                      type="file"
                      onChange={handleFileInputChange}
                      className="max-w-xs mx-auto"
                      accept=".pdf,.docx,.txt,.html,.json,image/*"
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between bg-muted p-3 rounded">
                      <div className="flex items-center space-x-2">
                        <FileText className="w-5 h-5" />
                        <span className="text-sm font-medium">{uploadedFile.name}</span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={removeFile}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                    {filePreview && (
                      <DocumentViewer
                        file={uploadedFile}
                        filePreview={filePreview}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Text Input Alternative */}
            {!uploadedFile && (
              <div className="space-y-2">
                <Label>Or Enter Sample Text</Label>
                <Textarea
                  placeholder="Enter or paste text to parse..."
                  value={testDocument}
                  onChange={(e) => setTestDocument(e.target.value)}
                  rows={6}
                />
              </div>
            )}

            {/* Task ID Display */}
            {taskId && (
              <div className="p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded">
                <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                  Task ID: <code className="bg-blue-100 dark:bg-blue-900 px-2 py-1 rounded">{taskId}</code>
                </p>
              </div>
            )}

            {/* Run Analysis Button */}
            <Button
              onClick={runDocumentAnalysis}
              disabled={isAnalyzing || isUploadingFile || !selectedParserForAnalysis || (!uploadedFile && !testDocument.trim())}
              className="w-full"
              size="lg"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 mr-2" />
                  Run Analysis
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Right Panel: Results */}
        <Card>
          <CardHeader>
            <CardTitle>Analysis Results</CardTitle>
            <CardDescription>
              View parsed document results and analysis output
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Show parsed output from loaded file if available */}
            {fileContent && fileContent.output && (
              <div className="mb-6">
                <div className="flex items-center gap-2 mb-3">
                  <Eye className="w-4 h-4 text-green-600" />
                  <Label className="text-green-600 font-medium">Parser Output (From File)</Label>
                </div>
                <div 
                  className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-4 max-h-[400px] overflow-auto cursor-pointer hover:bg-green-100 dark:hover:bg-green-900 transition-colors"
                  onClick={() => {
                    const content = typeof fileContent.output === 'string' 
                      ? fileContent.output 
                      : JSON.stringify(fileContent.output, null, 2);
                    setOutputModalContent(content);
                    setOutputModalTitle('Parser Output (From File)');
                    setOutputModalOpen(true);
                  }}
                  title="Click to view in popup"
                >
                  <pre className="text-xs whitespace-pre-wrap break-words text-green-900 dark:text-green-100">
                    {typeof fileContent.output === 'string' 
                      ? fileContent.output 
                      : JSON.stringify(fileContent.output, null, 2)}
                  </pre>
                </div>
              </div>
            )}
            
            {/* Show test results from running analysis */}
            {testResults ? (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Play className="w-4 h-4 text-blue-600" />
                    <Label className="text-blue-600 font-medium">Parser Output (Live Analysis)</Label>
                  </div>
                  {selectedFile && (
                    <Button
                      onClick={async () => {
                        try {
                          await saveParserOutput();
                        } catch (error) {
                          console.error('Save button error:', error);
                        }
                      }}
                      size="sm"
                      variant="outline"
                      className="gap-2"
                    >
                      <Download className="w-4 h-4" />
                      Save Results
                    </Button>
                  )}
                </div>
                <div 
                  className="bg-slate-50 dark:bg-slate-900 p-4 rounded-lg overflow-auto max-h-[600px] text-xs border cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  onClick={() => {
                    setOutputModalContent(testResults);
                    setOutputModalTitle('Parser Output (Live Analysis)');
                    setOutputModalOpen(true);
                  }}
                  title="Click to view in popup"
                >
                  <pre className="whitespace-pre-wrap break-words">
                    {(() => {
                      try {
                        const parsed = JSON.parse(testResults);
                        const parserOutput = parsed.parser_output || parsed.result?.parser_output || parsed;
                        return typeof parserOutput === 'string' 
                          ? parserOutput 
                          : JSON.stringify(parserOutput, null, 2);
                      } catch {
                        return testResults;
                      }
                    })()}
                  </pre>
                </div>
              </div>
            ) : !fileContent?.output ? (
              <div className="text-center py-12 text-muted-foreground">
                <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p>No results yet</p>
                <p className="text-sm">Load a file from the dataset or run analysis to see results</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Output Viewing Modal */}
      <Dialog open={outputModalOpen} onOpenChange={(open) => { setOutputModalOpen(open); if (!open) setOutputModalView('formatted'); }}>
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
                      const items = parsed.parser_output || parsed.result?.parser_output || (Array.isArray(parsed) ? parsed : null);
                      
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
      </Dialog>
    </div>
  );
}
