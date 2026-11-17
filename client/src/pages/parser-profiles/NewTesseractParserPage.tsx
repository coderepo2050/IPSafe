import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Cpu, Save, Upload, FileText, Play, Loader2, X } from "lucide-react";
import { Link } from "wouter";
import { ParserConfigForm } from "@/components/ParserConfigForm";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { UnsavedChangesDialog } from "@/components/ConfirmationDialog";

export default function NewTesseractParserPage() {
  const [, setLocation] = useLocation();
  const [parserName, setParserName] = useState("");
  const [parserDescription, setParserDescription] = useState("");
  const [showTestDocumentView, setShowTestDocumentView] = useState(false);
  const [currentConfig, setCurrentConfig] = useState(null);
  const [testDocument, setTestDocument] = useState("");
  const [testResults, setTestResults] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [hasFormChanges, setHasFormChanges] = useState(false);
  const [configChanged, setConfigChanged] = useState(false);
  const { toast: rawToast } = useToast();
  const toast = (_args: Parameters<typeof rawToast>[0]) => {
    void rawToast;
    return;
  };
  const queryClient = useQueryClient();

  const createParserMutation = useMutation({
    mutationFn: async (data: { name: string; type: string; config: any; description?: string }) => {
      return apiRequest("POST", "/api/parser-profiles", data);
    },
    onSuccess: () => {
      toast({
        title: "Parser profile created",
        description: "Tesseract OCR parser has been configured successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/parser-profiles"] });
      setHasFormChanges(false);
      setConfigChanged(false);
      setLocation("/parsers");
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to create parser profile. Please try again.",
        variant: "destructive",
      });
    },
  });

  useEffect(() => {
    const hasChanges = parserName.trim() !== "" || parserDescription.trim() !== "" || configChanged;
    setHasFormChanges(hasChanges);
  }, [parserName, parserDescription, configChanged]);

  const handleBackClick = (e: React.MouseEvent) => {
    if (hasFormChanges) {
      e.preventDefault();
      setShowUnsavedDialog(true);
    } else {
      setLocation("/parsers");
    }
  };

  const handleDiscardChanges = () => {
    setShowUnsavedDialog(false);
    setLocation("/parsers");
  };

  const handleSaveFromDialog = () => {
    setShowUnsavedDialog(false);
    const saveButton = document.querySelector('[data-save-parser]') as HTMLButtonElement;
    if (saveButton) saveButton.click();
  };

  const handleSaveConfig = (config: any) => {
    if (!parserName.trim()) {
      toast({
        title: "Parser name required",
        description: "Please provide a name for this parser profile.",
        variant: "destructive",
      });
      return;
    }

    setConfigChanged(true);
    createParserMutation.mutate({
      name: parserName,
      type: "tesseract",
      config,
      description: parserDescription,
    });
  };

  const handleTestParser = () => {
    setShowTestDocumentView(true);
  };

  const handleBackToParserConfig = () => {
    setShowTestDocumentView(false);
    setTestDocument("");
    setTestResults("");
    setUploadedFile(null);
    setFilePreview(null);
    setIsAnalyzing(false);
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/tiff', 'image/bmp', 'image/gif'];
      if (!allowedTypes.includes(file.type)) {
        toast({ title: "Unsupported file type", description: "Please upload a PDF or image file", variant: "destructive", duration: 3000 });
        return;
      }
      setUploadedFile(file);
      setTestDocument("");
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => setFilePreview(e.target?.result as string);
        reader.readAsDataURL(file);
      } else { setFilePreview(null); }
    }
  };

  const removeFile = () => { setUploadedFile(null); setFilePreview(null); };

  const runDocumentAnalysis = async () => {
    if (!uploadedFile && !testDocument.trim()) {
      toast({ title: "No document provided", description: "Please upload a document or provide sample text to analyze.", variant: "destructive", duration: 3000 });
      return;
    }
    setIsAnalyzing(true);
    setTestResults("Analyzing document...");
    try {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const mockResults = {
        parser: parserName || "Tesseract OCR Parser",
        type: "tesseract",
        filename: uploadedFile?.name || "text-input",
        extractedText: uploadedFile ? "Sample OCR text..." : testDocument,
        confidence: 0.95,
        metadata: { processingTime: "2.1s", timestamp: new Date().toISOString(), apiProvider: "Tesseract OCR" }
      };
      setTestResults(JSON.stringify(mockResults, null, 2));
      toast({ title: "Document analyzed", description: "Analysis results are ready for review.", duration: 3000 });
    } catch (error) {
      toast({ title: "Analysis failed", description: "Failed to analyze document.", variant: "destructive", duration: 3000 });
      setTestResults("Analysis failed.");
    } finally { setIsAnalyzing(false); }
  };

  return (
    <div className="p-4 space-y-4">
      {/* Back Navigation */}
      <div className="flex items-center space-x-4">
        <Button 
          variant="outline" 
          size="sm" 
          onClick={handleBackClick}
          data-testid="button-back"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Main Configuration */}
          <div className="lg:col-span-2 space-y-3">
            {/* Basic Information */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <Cpu className="w-5 h-5 mr-2 text-primary" />
                  Tesseract OCR Parser
                </CardTitle>
                <CardDescription>
                  Configure Tesseract for open-source optical character recognition
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="parser-name">Parser Name *</Label>
                  <Input
                    id="parser-name"
                    placeholder="e.g., Scanned Documents OCR"
                    value={parserName}
                    onChange={(e) => setParserName(e.target.value)}
                    required
                    data-testid="input-parser-name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="parser-description">Description</Label>
                  <Textarea
                    id="parser-description"
                    placeholder="Optional description for this parser"
                    value={parserDescription}
                    onChange={(e) => setParserDescription(e.target.value)}
                    data-testid="input-parser-description"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Parser Configuration */}
            <Card>
              <CardHeader>
                <CardTitle>Parser Configuration</CardTitle>
                <CardDescription>
                  Configure your Tesseract OCR engine settings
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ParserConfigForm
                  parserType="tesseract"
                  onSave={handleSaveConfig}
                  onTestParser={handleTestParser}
                />
              </CardContent>
            </Card>
          </div>

          {/* Configuration Summary */}
          <div className="space-y-3">
            <Card>
              <CardHeader>
                <CardTitle>Configuration Summary</CardTitle>
                <CardDescription>
                  Review your parser settings
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Parser Type:</span>
                  <span className="text-foreground font-medium">Tesseract OCR</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Name:</span>
                  <span className="text-foreground font-medium">
                    {parserName || "Not specified"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Category:</span>
                  <span className="text-foreground font-medium">Local Parser</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Accuracy:</span>
                  <span className="font-medium text-success">95%</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Features</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center text-muted-foreground">
                  ✓ Open-source OCR engine
                </div>
                <div className="flex items-center text-muted-foreground">
                  ✓ Multi-language support
                </div>
                <div className="flex items-center text-muted-foreground">
                  ✓ Local processing
                </div>
                <div className="flex items-center text-muted-foreground">
                  ✓ Configurable accuracy
                </div>
                <div className="flex items-center text-muted-foreground">
                  ✓ Character filtering
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Test Document In-Page View */}
      {showTestDocumentView && (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="sm" onClick={handleBackToParserConfig}>
              <ArrowLeft className="h-4 w-4 mr-2" />Back to Parser Configuration
            </Button>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />Test Document - {parserName || "Tesseract OCR Parser"}
              </CardTitle>
              <CardDescription>Upload a document or provide sample text to test your parser configuration</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-4">
                <div className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-6 text-center space-y-4">
                  {uploadedFile ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                        <div className="flex items-center gap-3">
                          <FileText className="h-8 w-8 text-primary" />
                          <div className="text-left">
                            <p className="font-medium">{uploadedFile.name}</p>
                            <p className="text-sm text-muted-foreground">{(uploadedFile.size / 1024).toFixed(1)} KB</p>
                          </div>
                        </div>
                        <Button variant="ghost" size="sm" onClick={removeFile}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      {filePreview && (
                        <div className="max-w-md mx-auto">
                          <img src={filePreview} alt="Preview" className="max-w-full h-auto rounded-lg border" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <Upload className="h-12 w-12 text-muted-foreground mx-auto" />
                      <div>
                        <p className="text-lg font-medium">Upload a document</p>
                        <p className="text-muted-foreground">PDF, PNG, JPG, TIFF, BMP, or GIF files</p>
                      </div>
                      <Input type="file" accept=".pdf,.png,.jpg,.jpeg,.tiff,.bmp,.gif" onChange={handleFileInputChange} className="max-w-xs mx-auto" />
                    </div>
                  )}
                </div>
                <div className="relative">
                  <Label htmlFor="sample-text">Or provide sample text</Label>
                  <Textarea id="sample-text" placeholder="Paste or type sample text here..." value={testDocument} onChange={(e) => setTestDocument(e.target.value)} className="min-h-[100px] mt-2" />
                </div>
                <Button onClick={runDocumentAnalysis} disabled={isAnalyzing} className="w-full">
                  {isAnalyzing ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Analyzing...</> : <><Play className="h-4 w-4 mr-2" />Analyze Document</>}
                </Button>
              </div>
              {testResults && (
                <div className="space-y-4">
                  <Label>Analysis Results</Label>
                  <Textarea value={testResults} readOnly className="min-h-[200px] font-mono text-sm" />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Unsaved Changes Dialog */}
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onOpenChange={setShowUnsavedDialog}
        onDiscard={handleDiscardChanges}
        onSave={parserName.trim() ? handleSaveFromDialog : undefined}
        changes={[
          ...(parserName.trim() ? ["Parser name"] : []),
          ...(parserDescription.trim() ? ["Parser description"] : []),
          ...(configChanged ? ["Parser configuration"] : [])
        ]}
        isSaving={createParserMutation.isPending}
      />
    </div>
  );
}