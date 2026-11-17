import { useEffect, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FileText, Loader2, Trash2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { testFilesApi, type TestDataFile } from "@/services/testFilesApi";
import { DocumentViewer } from "@/components/DocumentViewer";
import { useToast } from "@/hooks/use-toast";

export default function TestFileViewPage() {
  const [, params] = useRoute("/test-dataset/file/:fileId");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<TestDataFile | null>(null);

  const fileId = params?.fileId || "";

  const { data: filesData, isLoading } = useQuery({
    queryKey: ['test-files'],
    queryFn: async () => {
      const response = await testFilesApi.listFiles();
      return response.files || [];
    },
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (filesData && fileId) {
      const file = filesData.find((f) => f.id === fileId);
      if (file) {
        setCurrentFile(file);
        // Use view endpoint that was working in the modal
        setFilePreview(`/api/test-files/view/${fileId}`);
      }
    }
  }, [filesData, fileId]);

  const handleBack = () => {
    setLocation("/test-dataset");
  };

  const deleteMutation = useMutation({
    mutationFn: (fileId: string) => testFilesApi.deleteFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-files'] });
      toast({
        title: "File deleted",
        description: "The file has been successfully deleted.",
        duration: 3000,
      });
      // Navigate back to test dataset page after successful deletion
      setLocation("/test-dataset");
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
        duration: 5000,
      });
    },
  });

  const handleDelete = () => {
    if (!currentFile) return;
    
    // Show confirmation dialog
    if (window.confirm(`Are you sure you want to delete "${currentFile.file_name}"? This action cannot be undone.`)) {
      deleteMutation.mutate(currentFile.id);
    }
  };

  const formatDate = (dateStr: string): string => {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    } catch {
      return dateStr;
    }
  };

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-muted-foreground" />
          <p className="text-lg font-medium text-muted-foreground">Loading file...</p>
        </div>
      </div>
    );
  }

  if (!currentFile) {
    return (
      <div className="h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <FileText className="w-12 h-12 mx-auto text-muted-foreground" />
          <div>
            <p className="text-lg font-medium text-muted-foreground">File not found</p>
            <p className="text-sm text-muted-foreground mb-4">The requested file could not be found.</p>
            <Button onClick={handleBack} variant="outline">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Evaluation
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <div className="border-b bg-card">
        <div className="p-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="sm" onClick={handleBack}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
            <div>
              <h1 className="text-xl font-semibold">{currentFile.file_name}</h1>
              <p className="text-sm text-muted-foreground">
                {currentFile.mime_type} • {formatDate(currentFile.created_at)}
              </p>
            </div>
          </div>
          <Button 
            variant="destructive" 
            size="sm" 
            onClick={handleDelete}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4 mr-2" />
            )}
            {deleteMutation.isPending ? "Deleting..." : "Delete"}
          </Button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
          {/* Left: Document Preview */}
          <div className="lg:col-span-2">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5" />
                  Document Preview
                </CardTitle>
                <CardDescription>View the test file content</CardDescription>
              </CardHeader>
              <CardContent className="p-0 h-[calc(100%-5rem)]">
                {filePreview && currentFile ? (
                  <DocumentViewer
                    file={new File([], currentFile.file_name, { type: currentFile.mime_type })}
                    filePreview={filePreview}
                    preloadedFileName={currentFile.file_name}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center">
                    <div className="text-center space-y-3">
                      <FileText className="w-12 h-12 mx-auto text-muted-foreground" />
                      <p className="text-base font-medium text-muted-foreground">Loading preview...</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right: File Information */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>File Information</CardTitle>
                <CardDescription>Details about this test file</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-muted-foreground">File ID</label>
                  <p className="text-sm mt-1 break-all">{currentFile.id}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">File Name</label>
                  <p className="text-sm mt-1 break-words">{currentFile.file_name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">MIME Type</label>
                  <p className="text-sm mt-1">{currentFile.mime_type}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Created At</label>
                  <p className="text-sm mt-1">{formatDate(currentFile.created_at)}</p>
                </div>
                {currentFile.thumbnail_path && (
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Thumbnail Path</label>
                    <p className="text-xs mt-1 break-all text-muted-foreground">{currentFile.thumbnail_path}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
