import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Cloud, TestTube, Save } from "lucide-react";
import { Link } from "wouter";

export default function NewS3ConnectorPage() {
  const [, setLocation] = useLocation();
  const [isLoadedConnector, setIsLoadedConnector] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    bucketName: "",
    region: "",
    accessKeyId: "",
    secretAccessKey: "",
    prefix: "",
    includeSubfolders: true,
    fileTypes: [] as string[],
  });

  // Load non-secret connector fields from sessionStorage if available.
  // SAST-FE-10 (CWE-359/532/922): credentials are never read from browser storage
  // or written to the console; the user re-enters them (the server keeps the stored
  // values for masked fields via restoreMaskedSecrets).
  useEffect(() => {
    const loadedConnectorData = sessionStorage.getItem('loadedConnector');
    if (loadedConnectorData) {
      try {
        const connector = JSON.parse(loadedConnectorData);
        if (connector.type === 's3' && connector.config) {
          const newFormData = {
            name: connector.name || "",
            description: connector.description || "",
            bucketName: connector.config.bucket || connector.config.bucketName || "",
            region: connector.config.region || "",
            accessKeyId: "",
            secretAccessKey: "",
            prefix: connector.config.pathPrefix || connector.config.prefix || "",
            includeSubfolders: connector.config.includeSubfolders !== false,
            fileTypes: Array.isArray(connector.config.fileTypes) ? connector.config.fileTypes : [],
          };
          
          setFormData(newFormData);
          setIsLoadedConnector(true);
        }
        // Clear the loaded connector data
        sessionStorage.removeItem('loadedConnector');
      } catch (error) {
        console.error('Error loading connector data (details withheld: it may contain credentials)');
        sessionStorage.removeItem('loadedConnector');
      }
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // TODO: Implement connector creation
    setLocation("/import-connectors");
  };

  const handleFileTypeChange = (fileType: string, checked: boolean) => {
    if (checked) {
      setFormData({
        ...formData,
        fileTypes: [...formData.fileTypes, fileType],
      });
    } else {
      setFormData({
        ...formData,
        fileTypes: formData.fileTypes.filter((type) => type !== fileType),
      });
    }
  };

  const supportedFileTypes = [
    { id: "pdf", label: "PDF Documents" },
    { id: "docx", label: "Word Documents" },
    { id: "txt", label: "Text Files" },
    { id: "html", label: "HTML Files" },
    { id: "json", label: "JSON Files" },
    { id: "csv", label: "CSV Files" },
  ];

  return (
    <div className="p-4 space-y-4">
      {/* Back Navigation */}
      <div className="flex items-center justify-between">
        <Link href="/import-connectors">
          <Button variant="outline" size="sm" data-testid="button-back">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
        </Link>
        {isLoadedConnector && (
          <div className="flex items-center space-x-2 text-sm text-green-600 bg-green-50 px-3 py-1 rounded-full">
            <Save className="w-4 h-4" />
            <span>Configuration loaded from template</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Main Configuration */}
          <div className="lg:col-span-2 space-y-4">
            {/* Basic Information */}
            <Card>
              <CardHeader className="p-4">
                <CardTitle>Basic Information</CardTitle>
                <CardDescription>
                  Provide a name and description for this connector
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Connector Name *</Label>
                  <Input
                    id="name"
                    placeholder="e.g., Financial Documents S3"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    required
                    data-testid="input-connector-name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    placeholder="Optional description for this connector"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                    data-testid="input-connector-description"
                  />
                </div>
              </CardContent>
            </Card>

            {/* S3 Configuration */}
            <Card>
              <CardHeader className="p-4">
                <CardTitle>S3 Configuration</CardTitle>
                <CardDescription>
                  Configure your AWS S3 bucket access
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="bucketName">Bucket Name *</Label>
                    <Input
                      id="bucketName"
                      placeholder="my-documents-bucket"
                      value={formData.bucketName}
                      onChange={(e) =>
                        setFormData({ ...formData, bucketName: e.target.value })
                      }
                      required
                      data-testid="input-bucket-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="region">Region *</Label>
                    <Select
                      value={formData.region}
                      onValueChange={(value) =>
                        setFormData({ ...formData, region: value })
                      }
                    >
                      <SelectTrigger data-testid="select-region">
                        <SelectValue placeholder="Select AWS region" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="us-east-1">US East (N. Virginia)</SelectItem>
                        <SelectItem value="us-west-2">US West (Oregon)</SelectItem>
                        <SelectItem value="eu-west-1">Europe (Ireland)</SelectItem>
                        <SelectItem value="ap-southeast-1">Asia Pacific (Singapore)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="accessKeyId">Access Key ID *</Label>
                    <Input
                      id="accessKeyId"
                      type="password"
                      placeholder="Access key ID"
                      value={formData.accessKeyId}
                      onChange={(e) =>
                        setFormData({ ...formData, accessKeyId: e.target.value })
                      }
                      required
                      data-testid="input-access-key"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="secretAccessKey">Secret Access Key *</Label>
                    <Input
                      id="secretAccessKey"
                      type="password"
                      placeholder="Secret access key"
                      value={formData.secretAccessKey}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          secretAccessKey: e.target.value,
                        })
                      }
                      required
                      data-testid="input-secret-key"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prefix">Path Prefix (Optional)</Label>
                  <Input
                    id="prefix"
                    placeholder="documents/financial/"
                    value={formData.prefix}
                    onChange={(e) =>
                      setFormData({ ...formData, prefix: e.target.value })
                    }
                    data-testid="input-prefix"
                  />
                  <p className="text-xs text-muted-foreground">
                    Specify a folder path to limit import to specific directories
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* File Type Selection */}
            <Card>
              <CardHeader className="p-4">
                <CardTitle>Supported File Types</CardTitle>
                <CardDescription>
                  Select which file types to import from this connector
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {supportedFileTypes.map((fileType) => (
                    <div
                      key={fileType.id}
                      className="flex items-center space-x-2"
                    >
                      <Checkbox
                        id={fileType.id}
                        checked={formData.fileTypes.includes(fileType.id)}
                        onCheckedChange={(checked) =>
                          handleFileTypeChange(fileType.id, checked as boolean)
                        }
                        data-testid={`checkbox-${fileType.id}`}
                      />
                      <Label
                        htmlFor={fileType.id}
                        className="text-sm font-normal cursor-pointer"
                      >
                        {fileType.label}
                      </Label>
                    </div>
                  ))}
                </div>
                <div className="flex items-center space-x-2 mt-4">
                  <Checkbox
                    id="includeSubfolders"
                    checked={formData.includeSubfolders}
                    onCheckedChange={(checked) =>
                      setFormData({
                        ...formData,
                        includeSubfolders: checked as boolean,
                      })
                    }
                    data-testid="checkbox-include-subfolders"
                  />
                  <Label
                    htmlFor="includeSubfolders"
                    className="text-sm font-medium cursor-pointer"
                  >
                    Include subfolders in import
                  </Label>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Configuration Summary */}
          <div className="space-y-6">
            <Card>
              <CardHeader className="p-4">
                <CardTitle>Configuration Summary</CardTitle>
                <CardDescription>
                  Review your connector settings
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Name:</span>
                  <span className="text-foreground font-medium">
                    {formData.name || "Not specified"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Bucket:</span>
                  <span className="text-foreground font-medium">
                    {formData.bucketName || "Not specified"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Region:</span>
                  <span className="text-foreground font-medium">
                    {formData.region || "Not selected"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">File Types:</span>
                  <span className="text-foreground font-medium">
                    {formData.fileTypes.length || "None selected"}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="p-4">
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  data-testid="button-test-connection"
                >
                  <TestTube className="w-4 h-4 mr-2" />
                  Test Connection
                </Button>
                <Button
                  type="submit"
                  className="w-full"
                  data-testid="button-create-connector"
                >
                  <Save className="w-4 h-4 mr-2" />
                  Create Connector
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
