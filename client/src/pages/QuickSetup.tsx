import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Database,
  FileText,
  Scissors,
  Brain,
  Download,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Zap,
  Plus,
  Save,
  PlayCircle,
  Loader2,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";

type SetupStep = "import" | "parser" | "textprocessing" | "chunking" | "embedding" | "export" | "review";

interface StepConfig {
  id: SetupStep;
  title: string;
  description: string;
  icon: typeof Database;
  endpoint: string;
  navigateTo: string;
}

const SETUP_STEPS: StepConfig[] = [
  {
    id: "import",
    title: "Import Profile",
    description: "Select data source import profile",
    icon: Database,
    endpoint: API_CONFIG.ENDPOINTS.IMPORT_PROFILES.LIST,
    navigateTo: "/import-connectors",
  },
  {
    id: "parser",
    title: "Parser Profile",
    description: "Select document parsing profile",
    icon: FileText,
    endpoint: API_CONFIG.ENDPOINTS.PROFILES.LIST,
    navigateTo: "/parsers",
  },
  {
    id: "textprocessing",
    title: "Text Processing Profile",
    description: "Select text cleaning profile",
    icon: Scissors,
    endpoint: API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST,
    navigateTo: "/textprocessing",
  },
  {
    id: "chunking",
    title: "Chunking Profile",
    description: "Select chunking strategy profile",
    icon: Scissors,
    endpoint: API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST,
    navigateTo: "/chunking",
  },
  {
    id: "embedding",
    title: "Embedding Profile",
    description: "Select vector embedding profile",
    icon: Brain,
    endpoint: API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.LIST,
    navigateTo: "/embedding",
  },
  {
    id: "export",
    title: "Export Profile",
    description: "Select data export profile",
    icon: Download,
    endpoint: API_CONFIG.ENDPOINTS.EXPORT_PROFILES.LIST,
    navigateTo: "/export",
  },
  {
    id: "review" as SetupStep,
    title: "Review & Build Process",
    description: "Review configuration and deploy the process",
    icon: CheckCircle2,
    endpoint: "",
    navigateTo: "",
  },
];

export default function QuickSetup() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<SetupStep[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<Record<SetupStep, any | null>>({
    import: null,
    parser: null,
    textprocessing: null,
    chunking: null,
    embedding: null,
    export: null,
    review: null,
  });
  const [processName, setProcessName] = useState("");
  const [pipelineName, setPipelineName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [hoveredProfile, setHoveredProfile] = useState<any>(null);
  const [draggedProfile, setDraggedProfile] = useState<any>(null);
  const [isPipelineSaved, setIsPipelineSaved] = useState(false);

  // Fetch profiles using existing APIs from Pipeline Designer
  const { data: importProfiles = [], isLoading: isLoadingImport } = useQuery<any[]>({
    queryKey: ["import-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.LIST}?type=import`);
      console.log('📋 Fetching import profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch import profiles");
      const data = await response.json();
      console.log('✅ Import profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  const { data: parserProfiles = [], isLoading: isLoadingParser } = useQuery<any[]>({
    queryKey: ["parser-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.PROFILES.LIST}?type=parser`);
      console.log('📋 Fetching parser profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch parser profiles");
      const data = await response.json();
      console.log('✅ Parser profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  const { data: textProcessingProfiles = [], isLoading: isLoadingTextProcessing } = useQuery<any[]>({
    queryKey: ["textprocessing-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.TEXTPROCESSING_PROFILES.LIST}?type=Textprocessing`);
      console.log('📋 Fetching text processing profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch text processing profiles");
      const data = await response.json();
      console.log('✅ Text processing profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  const { data: chunkingProfiles = [], isLoading: isLoadingChunking } = useQuery<any[]>({
    queryKey: ["chunking-profiles"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.CHUNKING_PROFILES.LIST}?type=Chunking`);
      console.log('📋 Fetching chunking profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch chunking profiles");
      const data = await response.json();
      console.log('✅ Chunking profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  const { data: embeddingProfiles = [], isLoading: isLoadingEmbedding } = useQuery<any[]>({
    queryKey: ["embedding-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.LIST}?type=Embedding`);
      console.log('📋 Fetching embedding profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch embedding profiles");
      const data = await response.json();
      console.log('✅ Embedding profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  const { data: exportProfiles = [], isLoading: isLoadingExport } = useQuery<any[]>({
    queryKey: ["export-profiles-external"],
    queryFn: async () => {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.LIST}?type=Export`);
      console.log('📋 Fetching export profiles from:', url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch export profiles");
      const data = await response.json();
      console.log('✅ Export profiles response:', data);
      return Array.isArray(data) ? data : (data.profiles || []);
    },
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });

  // Map data to steps
  const stepData: Record<SetupStep, any[]> = {
    import: importProfiles,
    parser: parserProfiles,
    textprocessing: textProcessingProfiles,
    chunking: chunkingProfiles,
    embedding: embeddingProfiles,
    export: exportProfiles,
    review: [],
  };

  const currentStep = SETUP_STEPS[currentStepIndex];
  const currentProfiles = stepData[currentStep.id] || [];
  const totalSteps = SETUP_STEPS.length;
  const progressPercentage = ((currentStepIndex + 1) / (totalSteps + 1)) * 100;
  const isLastStep = currentStepIndex === totalSteps - 1;
  
  // Check if current step is loading
  const isCurrentStepLoading = (
    (currentStep.id === 'import' && isLoadingImport) ||
    (currentStep.id === 'parser' && isLoadingParser) ||
    (currentStep.id === 'textprocessing' && isLoadingTextProcessing) ||
    (currentStep.id === 'chunking' && isLoadingChunking) ||
    (currentStep.id === 'embedding' && isLoadingEmbedding) ||
    (currentStep.id === 'export' && isLoadingExport)
  );
  
  // Check if all profile steps have selections (excluding review step)
  const allProfilesSelected = SETUP_STEPS.slice(0, -1).every(step => {
    return selectedProfiles[step.id as SetupStep] !== null;
  });
  
  // Check if at least one profile is selected
  const hasAnyProfileSelected = SETUP_STEPS.slice(0, -1).some(step => {
    return selectedProfiles[step.id as SetupStep] !== null;
  });

  const handleNext = () => {
    if (currentStepIndex < totalSteps - 1) {
      if (selectedProfiles[currentStep.id]) {
        setCompletedSteps([...completedSteps, currentStep.id]);
      }
      setCurrentStepIndex(currentStepIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex(currentStepIndex - 1);
    }
  };

  // Move profile to selected (>> button or drag)
  const handleSelectProfile = (profile: any) => {
    if (!profile) return;
    setSelectedProfiles({
      ...selectedProfiles,
      [currentStep.id]: profile, // Single selection only
    });
  };

  // Remove profile from selected (<< button or click on selected)
  const handleRemoveProfile = () => {
    setSelectedProfiles({
      ...selectedProfiles,
      [currentStep.id]: null,
    });
  };

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, profile: any) => {
    setDraggedProfile(profile);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggedProfile(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDropOnSelected = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedProfile) {
      handleSelectProfile(draggedProfile);
    }
    setDraggedProfile(null);
  };

  const handleDropOnAvailable = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedProfile && draggedProfile.id === selectedProfiles[currentStep.id]?.id) {
      handleRemoveProfile();
    }
    setDraggedProfile(null);
  };

  const handleSave = async () => {
    // Validate pipeline name
    if (!pipelineName.trim()) {
      toast({
        title: "Process name required",
        description: "Please enter a name for your process before saving.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);

    try {
      // Check if pipeline name already exists
      const checkUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.CHECK)}?pipeline_name=${encodeURIComponent(pipelineName)}`;
      console.log("🔍 Checking pipeline name at URL:", checkUrl);
      
      const checkResponse = await fetch(checkUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        }
      });
      
      if (!checkResponse.ok) {
        const errorText = await checkResponse.text();
        console.error("❌ Check error response:", errorText);
        toast({
          title: "Failed to check process name",
          description: `Error: ${checkResponse.status} ${checkResponse.statusText}`,
          variant: "destructive",
        });
        setIsSaving(false);
        return;
      }
      
      const checkData = await checkResponse.json();
      console.log("✅ Check response:", checkData);
      
      // Handle backend response format: {exists: "yes"/"no"}
      const pipelineExists = checkData.exists === "yes" || checkData.exists === true;
      
      if (pipelineExists) {
        toast({
          title: "Process name already exists",
          description: `A process with the name "${pipelineName}" already exists. Please choose a different name.`,
          variant: "destructive",
        });
        setIsSaving(false);
        return;
      }

      // Helper to convert profile to numeric ID
      const toId = (profile: any) => {
        if (!profile) return null;
        const id = Number(profile.id);
        return Number.isFinite(id) ? id : null;
      };

      // Prepare pipeline data - backend expects pipeline_name and *_profile_id fields
      const pipelineData = {
        pipeline_name: pipelineName.trim(),
        import_profile_id: toId(selectedProfiles.import),
        parsing_profile_id: toId(selectedProfiles.parser),
        text_processing_profile_id: toId(selectedProfiles.textprocessing),
        chunking_profile_id: toId(selectedProfiles.chunking),
        embedding_profile_id: toId(selectedProfiles.embedding),
        export_profile_id: toId(selectedProfiles.export),
      };

      console.log("🧩 Saving pipeline with data:", pipelineData);

      const saveUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.SAVE);
      const saveResponse = await fetch(saveUrl, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(pipelineData),
      });

      console.log("📡 Response status:", saveResponse.status, saveResponse.statusText);

      if (!saveResponse.ok) {
        const errorText = await saveResponse.text();
        console.error("❌ Error response:", errorText);
        toast({
          title: "Failed to save process",
          description: `Error: ${saveResponse.status} ${saveResponse.statusText}`,
          variant: "destructive",
        });
        setIsSaving(false);
        return;
      }

      const savedData = await saveResponse.json();
      console.log("✅ Successfully saved pipeline:", savedData);
      
      // Mark pipeline as saved to enable Build Process button
      setIsPipelineSaved(true);
      
      // Refresh pipeline list
      await queryClient.invalidateQueries({ queryKey: ["pipeline-list"] });
      
      toast({
        title: "Process saved successfully",
        description: `Process "${pipelineName}" has been saved with all selected profiles.`,
      });
    } catch (error: any) {
      console.error("Error saving pipeline:", error);
      toast({
        title: "Error saving process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBuildProcess = async () => {
    // Validate that pipeline has been saved first
    if (!isPipelineSaved) {
      toast({
        title: "Validation Error",
        description: "Please save the process first before building.",
        variant: "destructive",
      });
      return;
    }
    
    // Validate inputs
    if (!processName.trim()) {
      toast({
        title: "Process name required",
        description: "Please enter a process name for the build process.",
        variant: "destructive",
      });
      return;
    }

    if (!pipelineName.trim()) {
      toast({
        title: "Validation Error",
        description: "Pipeline name is required.",
        variant: "destructive",
      });
      return;
    }

    setIsBuilding(true);

    try {
      // Get current datetime in ISO format for start_date_time
      const now = new Date();
      const startDateTime = now.toISOString().slice(0, 16); // Format: YYYY-MM-DDTHH:mm

      // Prepare the request body according to Pipeline Designer specification
      const requestBody = {
        process_name: processName.trim(),
        pipeline_name: pipelineName.trim(),
        start_date_time: startDateTime,
        schedule: 0, // 0 for manual/immediate execution
      };

      console.log("🚀 Building process with data:", requestBody);

      const buildUrl = buildApiUrl(API_CONFIG.ENDPOINTS.TEMPLATE.BUILD_PIPELINE);
      console.log("🌐 Using build process URL:", buildUrl);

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
        console.error("❌ Build process error:", errorText);
        
        let errorMessage = `Error: ${response.status} ${response.statusText}`;
        
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.detail) {
            errorMessage = errorData.detail;
          }
        } catch (e) {
          // Use default error message
        }
        
        toast({
          title: "Build process failed",
          description: errorMessage,
          variant: "destructive",
        });
        setIsBuilding(false);
        return;
      }

      const result = await response.json();
      console.log("✅ Build process result:", result);

      toast({
        title: "Build process started successfully",
        description: `Process "${processName}" has been scheduled successfully. Please check the Process/Jobs page for more details.`,
      });

      // Redirect to dashboard
      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 2000);
    } catch (error: any) {
      console.error("Error building process:", error);
      toast({
        title: "Error building process",
        description: error instanceof Error ? error.message : "An unexpected error occurred",
        variant: "destructive",
      });
    } finally {
      setIsBuilding(false);
    }
  };

  const getStepStatus = (index: number): "complete" | "active" | "pending" => {
    if (index === currentStepIndex) return "active";
    if (index < currentStepIndex) return "complete";
    return "pending";
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="mb-6">
        <p className="text-sm text-muted-foreground mb-2">
          Follow these steps to configure your data processing pipeline
        </p>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-medium">
            Step {currentStepIndex + 1} of {totalSteps}
          </h2>
          <span className="text-sm font-medium text-primary">
            {Math.round(progressPercentage)}% Complete
          </span>
        </div>
        <Progress value={progressPercentage} className="h-2 [&>div]:bg-primary [&>div]:from-primary [&>div]:to-primary" />
      </div>

      {/* Step Indicator */}
      <div className="flex items-center justify-between mb-8">
        {SETUP_STEPS.map((step, index) => {
          const status = getStepStatus(index);
          const Icon = step.icon;
          const isLast = index === totalSteps - 1;

          return (
            <div key={step.id} className="flex items-center flex-1">
              <div className="flex flex-col items-center">
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center border-2 transition-all ${
                    status === "complete"
                      ? "bg-primary border-primary text-primary-foreground"
                      : status === "active"
                      ? "border-primary text-primary bg-background"
                      : "border-muted text-muted-foreground bg-background"
                  }`}
                >
                  {status === "complete" ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : status === "active" ? (
                    <span className="text-lg font-bold">{index + 1}</span>
                  ) : (
                    <Icon className="w-5 h-5" />
                  )}
                </div>
                <span
                  className={`text-xs mt-2 text-center max-w-[100px] ${
                    status === "active" ? "font-semibold" : "text-muted-foreground"
                  }`}
                >
                  {step.title}
                </span>
              </div>
              {!isLast && (
                <div
                  className={`flex-1 h-0.5 mx-2 ${
                    status === "complete" ? "bg-primary" : "bg-muted"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Current Step Content */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <currentStep.icon className="w-6 h-6 text-primary" />
            <div>
              <CardTitle>{currentStep.title}</CardTitle>
              <CardDescription>{currentStep.description}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {currentStep.id === "review" ? (
            <div className="space-y-6">
              <div className="text-center py-4">
                <h3 className="text-lg font-medium mb-2">Review Your Configuration</h3>
                <p className="text-sm text-muted-foreground">
                  Review your selected profiles and build your process
                </p>
              </div>
              
              {/* Pipeline Name Input */}
              <div className="space-y-2">
                <Label htmlFor="pipelineName">Process Name *</Label>
                <Input
                  id="pipelineName"
                  placeholder="Enter process name"
                  value={pipelineName}
                  onChange={(e) => {
                    setPipelineName(e.target.value);
                    setIsPipelineSaved(false); // Reset saved state if name changes
                  }}
                  required
                />
              </div>

              {/* Build Process Name Input */}
              <div className="space-y-2">
                <Label htmlFor="processName">Build Process Name *</Label>
                <Input
                  id="processName"
                  placeholder="Enter build process name"
                  value={processName}
                  onChange={(e) => setProcessName(e.target.value)}
                  required
                  disabled={!isPipelineSaved}
                />
                {!isPipelineSaved && (
                  <p className="text-xs text-muted-foreground">Save the process first to enable this field</p>
                )}
              </div>

              <Separator />
              
              {/* Validation Status */}
              {!allProfilesSelected && (
                <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900 flex items-center justify-center shrink-0 mt-0.5">
                      <span className="text-amber-600 dark:text-amber-400 text-sm font-bold">!</span>
                    </div>
                    <div>
                      <h4 className="font-semibold text-amber-900 dark:text-amber-100 mb-1">
                        Profile Selection Required
                      </h4>
                      <p className="text-sm text-amber-700 dark:text-amber-300">
                        Please select at least one profile from each step to enable the Save Process button.
                        Missing: {SETUP_STEPS.slice(0, -1).filter(s => !selectedProfiles[s.id as SetupStep]).map(s => s.title).join(', ')}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              
              {allProfilesSelected && !isPipelineSaved && (
                <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-semibold text-green-900 dark:text-green-100 mb-1">
                        Ready to Save
                      </h4>
                      <p className="text-sm text-green-700 dark:text-green-300">
                        All profiles have been selected. Click "Save Process" to continue.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              
              {isPipelineSaved && (
                <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-semibold text-blue-900 dark:text-blue-100 mb-1">
                        Process Saved Successfully
                      </h4>
                      <p className="text-sm text-blue-700 dark:text-blue-300">
                        Now enter the build process name and click "Build Process" to deploy.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              
              {SETUP_STEPS.slice(0, -1).map((step) => {
                const profile = selectedProfiles[step.id as SetupStep];
                const Icon = step.icon;
                return (
                  <div key={step.id} className="border rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Icon className="w-5 h-5 text-primary" />
                      <h4 className="font-medium">{step.title}</h4>
                      {profile ? (
                        <Badge variant="default" className="bg-green-500">
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Selected
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          Not Selected
                        </Badge>
                      )}
                    </div>
                    {profile ? (
                      <div className="text-sm p-2 bg-muted rounded">
                        {profile.name || profile.profileName || `Profile`}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No profile selected</p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : isCurrentStepLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <span className="ml-3 text-muted-foreground">Loading profiles...</span>
            </div>
          ) : currentProfiles.length === 0 ? (
            <div className="text-center py-12 space-y-4">
              <div className="text-muted-foreground">
                No profiles configured yet for {currentStep.title.toLowerCase()}
              </div>
              <p className="text-xs text-muted-foreground">
                You can skip this step and configure it later
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground mb-4">
                Select a profile from the available list. Only one profile can be selected per step.
              </p>
              
              {/* Modern Dual Listbox */}
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-6">
                {/* Available Profiles */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-base font-semibold">Available Profiles</Label>
                    <Badge variant="outline" className="text-xs">
                      {currentProfiles.filter(p => selectedProfiles[currentStep.id]?.id !== p.id).length} available
                    </Badge>
                  </div>
                  <div 
                    className="border-2 border-dashed rounded-xl p-4 h-[450px] overflow-y-auto bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-950 shadow-inner"
                    onDragOver={handleDragOver}
                    onDrop={handleDropOnAvailable}
                  >
                    {currentProfiles.length === 0 ? (
                      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                        <div className="text-center">
                          <Database className="w-12 h-12 mx-auto mb-3 opacity-30" />
                          <p>No profiles available</p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {currentProfiles.map((profile: any, index: number) => {
                          const isCurrentlySelected = selectedProfiles[currentStep.id]?.id === profile.id;
                          const isDragging = draggedProfile?.id === profile.id;
                          const isHovered = hoveredProfile?.id === profile.id;
                          
                          if (isCurrentlySelected) return null;
                          
                          return (
                            <div
                              key={profile.id || index}
                              draggable
                              onDragStart={(e) => handleDragStart(e, profile)}
                              onDragEnd={handleDragEnd}
                              onMouseEnter={() => setHoveredProfile(profile)}
                              onMouseLeave={() => setHoveredProfile(null)}
                              className={`group relative p-4 border-2 rounded-lg cursor-move transition-all duration-200 ${
                                isDragging
                                  ? "opacity-30 scale-95"
                                  : isHovered
                                  ? "border-primary bg-primary/5 shadow-lg scale-105"
                                  : "border-border bg-card hover:border-primary/50 hover:shadow-md"
                              }`}
                              onClick={() => handleSelectProfile(profile)}
                              title="Click or drag to select"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold text-sm truncate mb-1">
                                    {profile.name || profile.profileName || `Profile ${index + 1}`}
                                  </div>
                                  {profile.description && (
                                    <p className="text-xs text-muted-foreground line-clamp-2">
                                      {profile.description}
                                    </p>
                                  )}
                                </div>
                                {profile.type && (
                                  <Badge variant="secondary" className="text-xs shrink-0">
                                    {profile.type}
                                  </Badge>
                                )}
                              </div>
                              {isHovered && (
                                <div className="absolute inset-0 border-2 border-primary rounded-lg pointer-events-none" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Modern Transfer Buttons */}
                <div className="flex lg:flex-col flex-row items-center justify-center gap-4 lg:gap-6">
                  <Button
                    variant="default"
                    size="lg"
                    className="lg:w-14 lg:h-14 w-14 h-14 rounded-full shadow-lg hover:scale-110 transition-transform"
                    disabled={!hoveredProfile || selectedProfiles[currentStep.id]?.id === hoveredProfile?.id}
                    onClick={() => hoveredProfile && handleSelectProfile(hoveredProfile)}
                    title="Select profile"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </Button>
                  
                  <div className="hidden lg:block w-px h-8 bg-border" />
                  <div className="lg:hidden h-px w-8 bg-border" />
                  
                  <Button
                    variant="outline"
                    size="lg"
                    className="lg:w-14 lg:h-14 w-14 h-14 rounded-full shadow-lg hover:scale-110 transition-transform"
                    disabled={!selectedProfiles[currentStep.id]}
                    onClick={handleRemoveProfile}
                    title="Remove profile"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </Button>
                </div>

                {/* Selected Profile */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-base font-semibold">Selected Profile</Label>
                    <Badge variant={selectedProfiles[currentStep.id] ? "default" : "secondary"} className="text-xs">
                      {selectedProfiles[currentStep.id] ? "1 selected" : "None"}
                    </Badge>
                  </div>
                  <div 
                    className="border-2 border-dashed rounded-xl p-4 h-[450px] overflow-y-auto bg-gradient-to-br from-primary/5 to-primary/10 dark:from-primary/10 dark:to-primary/5 shadow-inner"
                    onDragOver={handleDragOver}
                    onDrop={handleDropOnSelected}
                  >
                    {selectedProfiles[currentStep.id] ? (
                      <div 
                        draggable
                        onDragStart={(e) => handleDragStart(e, selectedProfiles[currentStep.id])}
                        onDragEnd={handleDragEnd}
                        onClick={handleRemoveProfile}
                        className="group p-4 border-2 border-primary rounded-lg bg-card cursor-pointer hover:border-destructive hover:bg-destructive/5 transition-all duration-200 shadow-lg"
                        title="Click or drag to remove"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1">
                              <div className="font-semibold text-base mb-1">
                                {selectedProfiles[currentStep.id].name ||
                                  selectedProfiles[currentStep.id].profileName ||
                                  "Selected Profile"}
                              </div>
                              {selectedProfiles[currentStep.id].description && (
                                <p className="text-xs text-muted-foreground mt-2">
                                  {selectedProfiles[currentStep.id].description}
                                </p>
                              )}
                            </div>
                            {selectedProfiles[currentStep.id].type && (
                              <Badge variant="default" className="shrink-0">
                                {selectedProfiles[currentStep.id].type}
                              </Badge>
                            )}
                          </div>
                          <Separator />
                          <p className="text-xs text-muted-foreground italic flex items-center gap-2">
                            <ChevronLeft className="w-3 h-3" />
                            Click or drag to remove
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-full text-muted-foreground">
                        <div className="text-center space-y-3">
                          <div className="w-20 h-20 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
                            <Plus className="w-10 h-10 opacity-30" />
                          </div>
                          <div>
                            <p className="font-medium">No profile selected</p>
                            <p className="text-xs mt-1">Click or drag a profile here</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between pt-6 border-t">
        <Button
          variant="outline"
          onClick={handlePrevious}
          disabled={currentStepIndex === 0}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Previous
        </Button>

        <div className="flex gap-2">
          <Button
            variant="ghost"
            onClick={() => window.history.back()}
          >
            Cancel
          </Button>

          {isLastStep ? (
            <div className="flex gap-2">
              <Button 
                onClick={handleSave} 
                variant={isPipelineSaved ? "secondary" : "default"} 
                disabled={!allProfilesSelected || isSaving || isBuilding || isPipelineSaved}
                size="lg"
                className="px-6"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : isPipelineSaved ? (
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                ) : (
                  <Save className="w-4 h-4 mr-2" />
                )}
                {isPipelineSaved ? "Process Saved" : "Save Process"}
              </Button>
              <Button 
                onClick={handleBuildProcess} 
                size="lg" 
                className="px-8" 
                disabled={!isPipelineSaved || isBuilding || isSaving}
              >
                {isBuilding ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PlayCircle className="w-4 h-4 mr-2" />}
                Build Process
              </Button>
            </div>
          ) : (
            <Button onClick={handleNext}>
              Next
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
