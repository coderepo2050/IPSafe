import { useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Settings,
  Save,
  Loader2,
} from "lucide-react";

export default function CreateApiPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [isCreating, setIsCreating] = useState(false);
  const [formData, setFormData] = useState({
    apiName: "",
    databaseType: "",
    similarityMetric: "",
    topK: "10",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    
    try {
      console.log("Creating API:", formData);
      
      // Same-origin /backend proxy (server/index.ts): carries the HttpOnly session
      // cookie and passes the CSRF/Origin checks; no direct browser call to the
      // backend host and no hardcoded internal address in the bundle.
      const response = await fetch("/backend/search-api/generate", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: formData.apiName,
          collection: formData.databaseType,
          metric: formData.similarityMetric,
          top_k: parseInt(formData.topK),
          filters: {}
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      console.log("API creation result:", result);
      
      toast({
        title: "Success",
        description: "API created successfully!",
      });
      
      setLocation("/");
    } catch (error: any) {
      console.error("Failed to create API:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to create API. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="p-4 space-y-4 md:space-y-5">
      <form onSubmit={handleSubmit} className="max-w-md mx-auto space-y-4">
        {/* Basic Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Settings className="w-5 h-5 mr-2 text-primary" />
              Create API
            </CardTitle>
            <CardDescription>
              Configure your search API
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="apiName">API Name *</Label>
              <Input
                id="apiName"
                placeholder="e.g., Financial Search API"
                value={formData.apiName}
                onChange={(e) =>
                  setFormData({ ...formData, apiName: e.target.value })
                }
                required
                data-testid="input-api-name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="databaseType">Database Type *</Label>
              <Select
                value={formData.databaseType}
                onValueChange={(value) =>
                  setFormData({ ...formData, databaseType: value })
                }
              >
                <SelectTrigger data-testid="select-database-type">
                  <SelectValue placeholder="Select database type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pinecone">Pinecone</SelectItem>
                  <SelectItem value="weaviate">Weaviate</SelectItem>
                  <SelectItem value="qdrant">Qdrant</SelectItem>
                  <SelectItem value="chroma">Chroma</SelectItem>
                  <SelectItem value="milvus">Milvus</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="similarityMetric">Similarity Metric *</Label>
              <Select
                value={formData.similarityMetric}
                onValueChange={(value) =>
                  setFormData({ ...formData, similarityMetric: value })
                }
              >
                <SelectTrigger data-testid="select-similarity-metric">
                  <SelectValue placeholder="Select similarity metric" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cosine">Cosine</SelectItem>
                  <SelectItem value="euclidean">Euclidean</SelectItem>
                  <SelectItem value="dot_product">Dot Product</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="topK">Top K *</Label>
              <Input
                id="topK"
                type="number"
                min="1"
                max="100"
                placeholder="10"
                value={formData.topK}
                onChange={(e) =>
                  setFormData({ ...formData, topK: e.target.value })
                }
                required
                data-testid="input-top-k"
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={
                !formData.apiName || 
                !formData.databaseType || 
                !formData.similarityMetric || 
                !formData.topK ||
                isCreating
              }
              data-testid="button-create-api"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Creating API...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Create API
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
