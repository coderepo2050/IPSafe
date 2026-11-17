import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  Database,
  FileText,
  Scissors,
  Brain,
  Download,
  ArrowRight,
  CheckCircle2,
  Zap,
  Save,
  PlayCircle,
  Loader2,
  GripVertical,
  X,
  Lightbulb,
  Trash2,
} from "lucide-react";

type SetupStep = "import" | "parser" | "textprocessing" | "chunking" | "embedding" | "export";

interface StepConfig {
  id: SetupStep;
  title: string;
  icon: typeof Database;
  endpoint: string;
}

const SETUP_STEPS: StepConfig[] = [
  {
    id: "import",
    title: "Import Connectors",
    icon: Database,
    endpoint: "/api/import-connectors",
  },
  {
    id: "parser",
    title: "Parser Profiles",
    icon: FileText,
    endpoint: "/api/parsers",
  },
  {
    id: "textprocessing",
    title: "Text Processing",
    icon: Scissors,
    endpoint: "/api/text-processing-profiles",
  },
  {
    id: "chunking",
    title: "Chunking Strategies",
    icon: Scissors,
    endpoint: "/api/chunking-profiles",
  },
  {
    id: "embedding",
    title: "Embedding Models",
    icon: Brain,
    endpoint: "/api/embedding-profiles",
  },
  {
    id: "export",
    title: "Export Configurations",
    icon: Download,
    endpoint: "/api/export-configs",
  },
];

export default function QuickSetup2() {
  const { toast } = useToast();
  const [selectedProfiles, setSelectedProfiles] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [draggedItem, setDraggedItem] = useState<any>(null);
  const [showSampleData, setShowSampleData] = useState(false);

  // Fetch all profiles data
  const { data: importConnectors } = useQuery({
    queryKey: ["/api/import-connectors"],
  });

  const { data: parsers } = useQuery({
    queryKey: ["/api/parsers"],
  });

  const { data: textProcessing } = useQuery({
    queryKey: ["/api/text-processing-profiles"],
  });

  const { data: chunking } = useQuery({
    queryKey: ["/api/chunking-profiles"],
  });

  const { data: embedding } = useQuery({
    queryKey: ["/api/embedding-profiles"],
  });

  const { data: exportConfigs } = useQuery({
    queryKey: ["/api/export-configs"],
  });

  // Sample data for demonstration
  const sampleData: Record<SetupStep, any[]> = {
    import: [
      { id: "sample-1", name: "CSV File Import", type: "CSV", description: "Import data from CSV files", stepId: "import" },
      { id: "sample-2", name: "JSON File Import", type: "JSON", description: "Import data from JSON files", stepId: "import" },
      { id: "sample-3", name: "Database Connector", type: "SQL", description: "Connect to SQL databases", stepId: "import" },
    ],
    parser: [
      { id: "sample-4", name: "PDF Parser", type: "PDF", description: "Extract text from PDF documents", stepId: "parser" },
      { id: "sample-5", name: "HTML Parser", type: "HTML", description: "Parse HTML content", stepId: "parser" },
      { id: "sample-6", name: "Markdown Parser", type: "Markdown", description: "Parse markdown files", stepId: "parser" },
    ],
    textprocessing: [
      { id: "sample-7", name: "Remove Stopwords", type: "Filter", description: "Remove common stopwords from text", stepId: "textprocessing" },
      { id: "sample-8", name: "Lowercase Normalization", type: "Normalize", description: "Convert text to lowercase", stepId: "textprocessing" },
      { id: "sample-9", name: "Whitespace Cleanup", type: "Clean", description: "Remove extra whitespace", stepId: "textprocessing" },
    ],
    chunking: [
      { id: "sample-10", name: "Fixed Size Chunking", type: "Fixed", description: "Split text into fixed-size chunks", stepId: "chunking" },
      { id: "sample-11", name: "Sentence-based Chunking", type: "Sentence", description: "Split by sentences", stepId: "chunking" },
      { id: "sample-12", name: "Semantic Chunking", type: "Semantic", description: "Split by semantic meaning", stepId: "chunking" },
    ],
    embedding: [
      { id: "sample-13", name: "OpenAI Embeddings", model: "text-embedding-ada-002", description: "Use OpenAI embedding model", stepId: "embedding" },
      { id: "sample-14", name: "Sentence Transformers", model: "all-MiniLM-L6-v2", description: "Use local embedding model", stepId: "embedding" },
    ],
    export: [
      { id: "sample-15", name: "Vector DB Export", type: "VectorDB", description: "Export to vector database", stepId: "export" },
      { id: "sample-16", name: "JSON Export", type: "JSON", description: "Export as JSON file", stepId: "export" },
    ],
  };

  // Map data to steps - use sample data if enabled, otherwise use real data
  const stepData: Record<SetupStep, any[]> = showSampleData ? sampleData : {
    import: Array.isArray(importConnectors) ? importConnectors : [],
    parser: Array.isArray(parsers) ? parsers : [],
    textprocessing: Array.isArray(textProcessing) ? textProcessing : [],
    chunking: Array.isArray(chunking) ? chunking : [],
    embedding: Array.isArray(embedding) ? embedding : [],
    export: Array.isArray(exportConfigs) ? exportConfigs : [],
  };

  const handleDragStart = (e: React.DragEvent, profile: any, stepId: SetupStep) => {
    setDraggedItem({ ...profile, stepId });
    e.dataTransfer.effectAllowed = "copy";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedItem) {
      const isAlreadySelected = selectedProfiles.some(
        (p) => (p.id || p.name) === (draggedItem.id || draggedItem.name)
      );
      
      if (!isAlreadySelected) {
        setSelectedProfiles([...selectedProfiles, draggedItem]);
        toast({
          title: "Profile Added",
          description: `${draggedItem.name || draggedItem.profileName || "Profile"} added to pipeline`,
          duration: 3000,
        });
      }
      setDraggedItem(null);
    }
  };

  const handleRemoveProfile = (profile: any) => {
    setSelectedProfiles(selectedProfiles.filter(
      (p) => (p.id || p.name) !== (profile.id || profile.name)
    ));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const config = {
        selectedProfiles,
        timestamp: new Date().toISOString(),
      };
      localStorage.setItem("quick-setup-2-config", JSON.stringify(config));
      
      toast({
        title: "Configuration Saved",
        description: `${selectedProfiles.length} profiles saved to your pipeline.`,
        duration: 3000,
      });
    } catch (error) {
      toast({
        title: "Save Failed",
        description: "Failed to save configuration.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBuildProcess = () => {
    handleSave();
    toast({
      title: "Building Pipeline",
      description: "Redirecting to Pipeline Designer...",
      duration: 3000,
    });
    setTimeout(() => {
      window.location.href = "/pipeline-designer";
    }, 1000);
  };

  const handleTrySampleData = () => {
    setShowSampleData(true);
    // Add some sample profiles to the pipeline
    const samplePipeline = [
      sampleData.import[0],
      sampleData.parser[0],
      sampleData.textprocessing[0],
      sampleData.chunking[0],
      sampleData.embedding[0],
      sampleData.export[0],
    ];
    setSelectedProfiles(samplePipeline);
    toast({
      title: "Sample Data Loaded",
      description: "Try dragging and dropping profiles to customize your pipeline!",
      duration: 3000,
    });
  };

  const handleClear = () => {
    setSelectedProfiles([]);
    setShowSampleData(false);
    toast({
      title: "Cleared",
      description: "Pipeline and sample data cleared.",
      duration: 3000,
    });
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Zap className="w-8 h-8 text-primary" />
            Quick Setup - Drag & Drop
          </h1>
          <p className="text-muted-foreground mt-1">
            Drag profiles from the left to build your pipeline on the right
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={handleTrySampleData}
            className="gap-2"
          >
            <Lightbulb className="w-4 h-4" />
            Try Sample
          </Button>
          <Button
            variant="outline"
            onClick={handleClear}
            className="gap-2"
            disabled={selectedProfiles.length === 0 && !showSampleData}
          >
            <Trash2 className="w-4 h-4" />
            Clear
          </Button>
        </div>
      </div>

      <Separator />

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Side - Available Profiles */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Available Profiles</CardTitle>
            <CardDescription>
              Drag profiles to the pipeline builder to configure your workflow
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 overflow-auto space-y-4" style={{ maxHeight: "calc(100vh - 300px)" }}>
            {SETUP_STEPS.map((step) => {
              const profiles = stepData[step.id];
              const Icon = step.icon;
              
              if (profiles.length === 0) return null;

              return (
                <div key={step.id} className="space-y-2">
                  <div className="flex items-center gap-2 sticky top-0 bg-background py-2">
                    <Icon className="w-4 h-4 text-primary" />
                    <h3 className="font-medium text-sm">{step.title}</h3>
                    <Badge variant="secondary" className="text-xs">{profiles.length}</Badge>
                  </div>
                  
                  <div className="space-y-2">
                    {profiles.map((profile: any, index: number) => {
                      const isSelected = selectedProfiles.some(
                        (p) => (p.id || p.name) === (profile.id || profile.name)
                      );
                      
                      return (
                        <div
                          key={index}
                          draggable={!isSelected}
                          onDragStart={(e) => handleDragStart(e, profile, step.id)}
                          className={`group border rounded-lg p-3 transition-all ${
                            isSelected
                              ? "opacity-50 cursor-not-allowed bg-muted"
                              : "cursor-grab active:cursor-grabbing hover:border-primary hover:shadow-sm"
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {!isSelected && (
                              <GripVertical className="w-4 h-4 text-muted-foreground group-hover:text-primary mt-0.5" />
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="font-medium text-sm truncate">
                                  {profile.name || profile.profileName || profile.connectorName || `Profile ${index + 1}`}
                                </div>
                                <Badge variant="outline" className="text-xs shrink-0">
                                  {profile.type || profile.connectorType || profile.model || "Active"}
                                </Badge>
                              </div>
                              {profile.description && (
                                <p className="text-xs text-muted-foreground line-clamp-1 mt-1">
                                  {profile.description}
                                </p>
                              )}
                              {isSelected && (
                                <div className="flex items-center gap-1 mt-1">
                                  <CheckCircle2 className="w-3 h-3 text-primary" />
                                  <span className="text-xs text-primary">Added to pipeline</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Right Side - Pipeline Builder */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Pipeline Builder</CardTitle>
            <CardDescription>
              Your selected profiles ({selectedProfiles.length})
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-lg p-4 transition-colors ${
                draggedItem
                  ? "border-primary bg-primary/5"
                  : "border-muted-foreground/25"
              }`}
              style={{ minHeight: "calc(100vh - 400px)" }}
            >
              {selectedProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <Database className="w-12 h-12 text-muted-foreground mb-4" />
                  <h3 className="font-medium text-lg mb-2">No Profiles Selected</h3>
                  <p className="text-sm text-muted-foreground max-w-sm">
                    Drag and drop profiles from the left panel to build your processing pipeline
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedProfiles.map((profile: any, index: number) => {
                    const step = SETUP_STEPS.find((s) => s.id === profile.stepId);
                    const Icon = step?.icon || Database;
                    
                    return (
                      <div
                        key={index}
                        className="group relative border rounded-lg p-4 bg-card hover:shadow-sm transition-all"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 shrink-0">
                            <span className="text-sm font-medium text-primary">{index + 1}</span>
                          </div>
                          
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <div>
                                <div className="font-medium text-sm">
                                  {profile.name || profile.profileName || profile.connectorName || `Profile ${index + 1}`}
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  <Icon className="w-3 h-3 text-muted-foreground" />
                                  <span className="text-xs text-muted-foreground">{step?.title}</span>
                                </div>
                              </div>
                              <Badge variant="outline" className="text-xs shrink-0">
                                {profile.type || profile.connectorType || profile.model || "Active"}
                              </Badge>
                            </div>
                            {profile.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2 mt-2">
                                {profile.description}
                              </p>
                            )}
                          </div>

                          <Button
                            variant="ghost"
                            size="sm"
                            className="opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleRemoveProfile(profile)}
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-between pt-6 border-t">
        <Button
          variant="outline"
          onClick={() => window.history.back()}
        >
          Cancel
        </Button>

        <div className="flex gap-2">
          <Button 
            onClick={handleSave} 
            variant="outline" 
            disabled={isSaving || selectedProfiles.length === 0}
          >
            {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save Pipeline
          </Button>
          <Button 
            onClick={handleBuildProcess} 
            size="lg" 
            disabled={isSaving || selectedProfiles.length === 0}
          >
            <PlayCircle className="w-4 h-4 mr-2" />
            Build Process
          </Button>
        </div>
      </div>
    </div>
  );
}
