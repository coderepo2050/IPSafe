import { useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ArrowLeft, Cpu, Cloud, Save, TestTube, Plus, Info, Zap, CheckCircle2, Lightbulb, Target, FileSearch, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";

export default function NewParserPage() {
  const [, setLocation] = useLocation();
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    parserType: "",
    category: "local",
    configuration: {
      language: "en",
      confidence: [85],
      enableImageProcessing: true,
      outputFormat: "text",
      customEndpoint: "",
      apiKey: "",
      region: "",
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // TODO: Implement parser creation
    setLocation("/parsers");
  };

  const parserTypes = {
    local: [
      {
        id: "tesseract",
        name: "Tesseract OCR",
        description: "Open-source optical character recognition engine",
        icon: Cpu,
        stats: {
          accuracy: 82,
          speed: 75,
          speedLabel: "Moderate",
          cost: "Free",
          tags: ["Legacy", "Offline"],
        },
        details: {
          purpose: "Open-source optical character recognition",
          howItWorks: "Uses traditional OCR algorithms to extract text from images and scanned documents",
          bestFor: "Simple documents with clear text, legacy systems",
          examples: "Scanned invoices, receipts, simple forms, printed documents",
        },
      },
      {
        id: "paddleocr",
        name: "PaddleOCR",
        description: "High-performance multilingual OCR toolkit",
        icon: Cpu,
        stats: {
          accuracy: 88,
          speed: 80,
          speedLabel: "Fast",
          cost: "Free",
          tags: ["Multilingual", "Fast"],
        },
        details: {
          purpose: "High-performance multilingual OCR toolkit",
          howItWorks: "Leverages deep learning models for text detection and recognition across 80+ languages",
          bestFor: "Multilingual documents, high-speed processing needs",
          examples: "International documents, business cards, street signs, product labels",
        },
      },
      {
        id: "deepseek-ocr",
        name: "DeepSeek OCR",
        description: "Advanced AI-powered optical character recognition",
        icon: Cpu,
        stats: {
          accuracy: 96,
          speed: 60,
          speedLabel: "Moderate",
          cost: "Free",
          tags: ["AI", "High Accuracy"],
        },
        details: {
          purpose: "Advanced AI-powered optical character recognition",
          howItWorks: "Uses state-of-the-art deep learning models to accurately recognize text even in complex layouts",
          bestFor: "Complex documents with mixed layouts, handwritten text",
          examples: "Medical records, handwritten notes, complex forms, mixed content documents",
        },
      },
      {
        id: "docling",
        name: "Docling",
        description: "High-performance document parsing and structure extraction",
        icon: Cpu,
        stats: {
          accuracy: 94,
          speed: 85,
          speedLabel: "Fast",
          cost: "Free",
          tags: ["Structure", "Fast"],
        },
        details: {
          purpose: "High-performance document parsing and structure extraction",
          howItWorks: "Extracts document structure including headings, paragraphs, tables, and maintains formatting hierarchy",
          bestFor: "Structured documents where layout preservation is critical",
          examples: "Research papers, technical documentation, reports, structured PDFs",
        },
      },
      {
        id: "mineru",
        name: "MinerU",
        description: "Comprehensive document analysis and extraction toolkit",
        icon: Cpu,
        stats: {
          accuracy: 92,
          speed: 70,
          speedLabel: "Moderate",
          cost: "Free",
          tags: ["Toolkit", "Analysis"],
        },
        details: {
          purpose: "Comprehensive document analysis and extraction toolkit",
          howItWorks: "Combines multiple extraction techniques for comprehensive document understanding and data mining",
          bestFor: "Documents requiring deep analysis and complex data extraction",
          examples: "Financial statements, legal contracts, scientific publications, data-heavy documents",
        },
      },
    ],
    cloud: [
      {
        id: "azure-ai",
        name: "Azure Document AI",
        description: "Microsoft's cloud document intelligence service",
        icon: Cloud,
        stats: {
          accuracy: 98,
          speed: 95,
          speedLabel: "Very Fast",
          cost: "Paid",
          tags: ["Enterprise", "Tables"],
        },
        details: {
          purpose: "Enterprise-grade cloud document intelligence",
          howItWorks: "Microsoft's AI service that processes documents with advanced table detection and form recognition",
          bestFor: "Enterprise applications, documents with complex tables and forms",
          examples: "Tax forms, insurance claims, enterprise invoices, structured business documents",
        },
      },
      {
        id: "google-ai",
        name: "Google Document AI",
        description: "Google's document processing service",
        icon: Cloud,
        stats: {
          accuracy: 97,
          speed: 92,
          speedLabel: "Very Fast",
          cost: "Paid",
          tags: ["Enterprise", "OCR"],
        },
        details: {
          purpose: "Cloud-powered document understanding and processing",
          howItWorks: "Google Cloud's AI service offering specialized processors for various document types",
          bestFor: "High-volume document processing, specialized document types",
          examples: "Bank statements, ID cards, procurement documents, shipping labels",
        },
      },
    ],
  };



  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="page-grid page-grid--split">
          {/* Main Configuration */}
          <div className="space-y-3">
            {/* Page Header + Basic Information */}
            <Card>
              <CardHeader className="space-y-3 pb-4">
                {/* Breadcrumb and Back Button */}
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Processing / Parsers
                  </p>
                  <Link href="/parsers">
                    <Button variant="outline" size="sm" data-testid="button-back">
                      <ArrowLeft className="w-4 h-4 mr-2" />
                      Back to Parsers
                    </Button>
                  </Link>
                </div>

                {/* Page Title */}
                <div>
                  <CardTitle className="text-2xl mb-2">Create New Parser</CardTitle>
                  <CardDescription className="text-sm">
                    Configure parser settings, preview configuration details, and validate the setup before saving.
                  </CardDescription>
                </div>

                {/* Divider */}
                <div className="border-t pt-3">
                  <h3 className="text-base font-semibold">Basic Information</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Provide a name and description for this parser
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="space-y-1">
                  <Label htmlFor="name">Parser Name *</Label>
                  <Input
                    id="name"
                    placeholder="e.g., Financial Document Parser"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    required
                    data-testid="input-parser-name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    placeholder="Optional description for this parser"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                    data-testid="input-parser-description"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Parser Type Selection */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Select Parser Type</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-8 w-8 p-0">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-80">
                      <DropdownMenuLabel className="flex items-center">
                        <Cpu className="w-4 h-4 mr-2" />
                        Local Parsers
                      </DropdownMenuLabel>
                      {parserTypes.local.map((parser) => {
                        const IconComponent = parser.icon;
                        return (
                          <HoverCard key={parser.id} openDelay={200}>
                            <HoverCardTrigger asChild>
                              <DropdownMenuItem
                                className="flex items-start space-x-3 p-3 cursor-pointer"
                                onClick={() => setFormData({ ...formData, category: "local", parserType: parser.id })}
                              >
                                <IconComponent className="w-5 h-5 text-primary mt-0.5" />
                                <div className="flex-1">
                                  <div className="font-medium">{parser.name}</div>
                                  <div className="text-sm text-muted-foreground">{parser.description}</div>
                                </div>
                                <Info className="w-4 h-4 text-muted-foreground opacity-50" />
                              </DropdownMenuItem>
                            </HoverCardTrigger>
                            <HoverCardContent side="right" align="start" className="w-96 p-5">
                              <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                  <h4 className="font-semibold text-base">{parser.name}</h4>
                                  <Badge variant={parser.stats.cost === "Free" ? "secondary" : "default"}>
                                    {parser.stats.cost}
                                  </Badge>
                                </div>
                                
                                {/* Purpose */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                                    <p className="text-xs font-semibold text-primary uppercase tracking-wide">Purpose</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.purpose}</p>
                                </div>

                                {/* How it works */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Lightbulb className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                    <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">How it works:</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.howItWorks}</p>
                                </div>

                                {/* Best for */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Target className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                                    <p className="text-xs font-semibold text-green-600 dark:text-green-400">Best for:</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.bestFor}</p>
                                </div>

                                {/* Examples */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <FileSearch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">Examples:</p>
                                  </div>
                                  <p className="text-sm text-muted-foreground italic leading-relaxed">{parser.details.examples}</p>
                                </div>

                                {/* Stats Section */}
                                <div className="pt-3 border-t space-y-3">
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                      <span className="text-muted-foreground">Accuracy</span>
                                      <span className="font-medium">{parser.stats.accuracy}%</span>
                                    </div>
                                    <Progress value={parser.stats.accuracy} className="h-1.5" />
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                      <span className="text-muted-foreground">Speed</span>
                                      <span className="font-medium">{parser.stats.speedLabel}</span>
                                    </div>
                                    <Progress value={parser.stats.speed} className="h-1.5" />
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {parser.stats.tags.map((tag) => (
                                      <Badge key={tag} variant="outline" className="text-xs font-normal">
                                        {tag}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        );
                      })}
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="flex items-center">
                        <Cloud className="w-4 h-4 mr-2" />
                        Cloud Parsers
                      </DropdownMenuLabel>
                      {parserTypes.cloud.map((parser) => {
                        const IconComponent = parser.icon;
                        return (
                          <HoverCard key={parser.id} openDelay={200}>
                            <HoverCardTrigger asChild>
                              <DropdownMenuItem
                                className="flex items-start space-x-3 p-3 cursor-pointer"
                                onClick={() => setFormData({ ...formData, category: "cloud", parserType: parser.id })}
                              >
                                <IconComponent className="w-5 h-5 text-primary mt-0.5" />
                                <div className="flex-1">
                                  <div className="font-medium">{parser.name}</div>
                                  <div className="text-sm text-muted-foreground">{parser.description}</div>
                                </div>
                                <Info className="w-4 h-4 text-muted-foreground opacity-50" />
                              </DropdownMenuItem>
                            </HoverCardTrigger>
                            <HoverCardContent side="right" align="start" className="w-96 p-5">
                              <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                  <h4 className="font-semibold text-base">{parser.name}</h4>
                                  <Badge variant={parser.stats.cost === "Free" ? "secondary" : "default"}>
                                    {parser.stats.cost}
                                  </Badge>
                                </div>
                                
                                {/* Purpose */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                                    <p className="text-xs font-semibold text-primary uppercase tracking-wide">Purpose</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.purpose}</p>
                                </div>

                                {/* How it works */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Lightbulb className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                    <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">How it works:</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.howItWorks}</p>
                                </div>

                                {/* Best for */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Target className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                                    <p className="text-xs font-semibold text-green-600 dark:text-green-400">Best for:</p>
                                  </div>
                                  <p className="text-sm text-foreground leading-relaxed">{parser.details.bestFor}</p>
                                </div>

                                {/* Examples */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <FileSearch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">Examples:</p>
                                  </div>
                                  <p className="text-sm text-muted-foreground italic leading-relaxed">{parser.details.examples}</p>
                                </div>

                                {/* Stats Section */}
                                <div className="pt-3 border-t space-y-3">
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                      <span className="text-muted-foreground">Accuracy</span>
                                      <span className="font-medium">{parser.stats.accuracy}%</span>
                                    </div>
                                    <Progress value={parser.stats.accuracy} className="h-1.5" />
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                      <span className="text-muted-foreground">Speed</span>
                                      <span className="font-medium">{parser.stats.speedLabel}</span>
                                    </div>
                                    <Progress value={parser.stats.speed} className="h-1.5" />
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {parser.stats.tags.map((tag) => (
                                      <Badge key={tag} variant="outline" className="text-xs font-normal">
                                        {tag}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </CardTitle>
                <CardDescription>
                  Click the + button to choose a parsing engine
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Show selected parser */}
                {formData.parserType && (
                  <div className="p-2 border rounded-lg bg-accent/20">
                    <div className="flex items-center space-x-2">
                      {(() => {
                        const selectedParser = [...parserTypes.local, ...parserTypes.cloud].find(p => p.id === formData.parserType);
                        if (!selectedParser) return null;
                        const IconComponent = selectedParser.icon;
                        return (
                          <>
                            <IconComponent className="w-4 h-4 text-primary" />
                            <div className="text-sm font-medium">{selectedParser.name}</div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {!formData.parserType && (
                  <div className="text-center py-3 text-muted-foreground">
                    <div className="text-lg mb-2">No parser selected</div>
                    <div className="text-sm">Click the + button above to select a parser type</div>
                  </div>
                )}

                {/* Selected Parser Performance Card */}
                {formData.parserType && (
                  <div className="mt-4 pt-4 border-t">
                    <h4 className="text-sm font-semibold mb-3 flex items-center">
                      <Zap className="w-4 h-4 mr-2 text-yellow-500" />
                      Performance Insights
                    </h4>
                    {(() => {
                      const selectedParser = [...parserTypes.local, ...parserTypes.cloud].find(p => p.id === formData.parserType);
                      if (!selectedParser) return null;
                      return (
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs text-muted-foreground">
                              <span>Accuracy Estimate</span>
                              <span>{selectedParser.stats.accuracy}%</span>
                            </div>
                            <Progress value={selectedParser.stats.accuracy} className="h-2" color="success" />
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs text-muted-foreground">
                              <span>Processing Speed</span>
                              <span>{selectedParser.stats.speedLabel}</span>
                            </div>
                            <Progress value={selectedParser.stats.speed} className="h-2" color="primary" />
                          </div>
                          <div className="col-span-2 flex gap-2 mt-1">
                            {selectedParser.stats.tags.map(tag => (
                              <Badge key={tag} variant="secondary" className="text-xs px-2 py-0.5 h-auto">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Configuration Options */}
            {formData.parserType && (
              <Card>
                <CardHeader>
                  <CardTitle>Configuration</CardTitle>
                  <CardDescription>
                    Configure parser-specific settings
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Common Settings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="language">Language</Label>
                      <Select
                        value={formData.configuration.language}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            configuration: { ...formData.configuration, language: value },
                          })
                        }
                      >
                        <SelectTrigger data-testid="select-language">
                          <SelectValue placeholder="Select language" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="es">Spanish</SelectItem>
                          <SelectItem value="fr">French</SelectItem>
                          <SelectItem value="de">German</SelectItem>
                          <SelectItem value="zh">Chinese</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="outputFormat">Output Format</Label>
                      <Select
                        value={formData.configuration.outputFormat}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            configuration: { ...formData.configuration, outputFormat: value },
                          })
                        }
                      >
                        <SelectTrigger data-testid="select-output-format">
                          <SelectValue placeholder="Select output format" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="text">Plain Text</SelectItem>
                          <SelectItem value="markdown">Markdown</SelectItem>
                          <SelectItem value="json">JSON</SelectItem>
                          <SelectItem value="html">HTML</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Confidence Threshold */}
                  <div className="space-y-3">
                    <Label>Confidence Threshold: {formData.configuration.confidence[0]}%</Label>
                    <Slider
                      value={formData.configuration.confidence}
                      onValueChange={(value) =>
                        setFormData({
                          ...formData,
                          configuration: { ...formData.configuration, confidence: value },
                        })
                      }
                      max={100}
                      min={50}
                      step={5}
                      className="w-full"
                    />
                    <p className="text-xs text-muted-foreground">
                      Minimum confidence level for accepting parsed text
                    </p>
                  </div>

                  {/* Image Processing */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Enable Image Processing</Label>
                      <p className="text-sm text-muted-foreground">
                        Process images and diagrams within documents
                      </p>
                    </div>
                    <Switch
                      checked={formData.configuration.enableImageProcessing}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          configuration: { ...formData.configuration, enableImageProcessing: checked },
                        })
                      }
                      data-testid="switch-image-processing"
                    />
                  </div>

                  {/* Cloud-specific settings */}
                  {formData.category === "cloud" && (
                    <div className="space-y-4 pt-3 border-t">
                      <h4 className="font-medium text-foreground">Cloud Configuration</h4>
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="apiKey">API Key *</Label>
                          <Input
                            id="apiKey"
                            type="password"
                            placeholder="Enter your API key"
                            value={formData.configuration.apiKey}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                configuration: { ...formData.configuration, apiKey: e.target.value },
                              })
                            }
                            data-testid="input-api-key"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="region">Region</Label>
                          <Input
                            id="region"
                            placeholder="e.g., us-east-1"
                            value={formData.configuration.region}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                configuration: { ...formData.configuration, region: e.target.value },
                              })
                            }
                            data-testid="input-region"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="customEndpoint">Custom Endpoint (Optional)</Label>
                          <Input
                            id="customEndpoint"
                            placeholder="https://your-custom-endpoint.com"
                            value={formData.configuration.customEndpoint}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                configuration: { ...formData.configuration, customEndpoint: e.target.value },
                              })
                            }
                            data-testid="input-custom-endpoint"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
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
                  <span className="text-muted-foreground">Name:</span>
                  <span className="text-foreground font-medium">
                    {formData.name || "Not specified"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Type:</span>
                  <span className="text-foreground font-medium capitalize">
                    {formData.category || "Not selected"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Engine:</span>
                  <span className="text-foreground font-medium">
                    {formData.parserType ?
                      [...parserTypes.local, ...parserTypes.cloud].find(p => p.id === formData.parserType)?.name || "Unknown"
                      : "Not selected"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Language:</span>
                  <span className="text-foreground font-medium uppercase">
                    {formData.configuration.language}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Confidence:</span>
                  <span className="text-foreground font-medium">
                    {formData.configuration.confidence[0]}%
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={!formData.parserType}
                  data-testid="button-test-parser"
                >
                  <TestTube className="w-4 h-4 mr-2" />
                  Evaluation
                </Button>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={!formData.name || !formData.parserType}
                  data-testid="button-create-parser"
                >
                  <Save className="w-4 h-4 mr-2" />
                  Create Parser
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
