import { ActorAttributionCell, ActorAttributionHeader } from '@/components/ActorAttributionColumns';
import { useState, useEffect, useMemo, useCallback } from "react";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import { ConnectionProfileSelect, ModelSelect } from "@/components/profile-form";
import { traceHttp } from "@/lib/headlessTrace";
import {
  distributeErrors,
  errorsForField,
  parseFieldErrors,
  EMPTY_DISTRIBUTED_ERRORS,
  type DistributedErrors,
} from "@/lib/profileErrors";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  ResizableTableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowLeft,
  Settings,
  Save,
  Trash2,
  Plus,
  Search,
  CheckCircle,
  AlertCircle,
  FileText,
  Brain,
  Loader2,
  Edit,
  FolderOpen,
  Grid3X3,
  List,
  AlertTriangle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { DeleteConfirmationDialog, UnsavedChangesDialog } from "@/components/ConfirmationDialog";
import { validateProfileName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
import { ProfileNameHelpTooltip } from "@/components/ui/help-tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface EmbeddingProfile {
  id: string | number;
  name: string;
  type: "Embedding";
  config?: {
    embeddingprovider?: string;
    embeddingmodel: string;
    embeddingdimensions: number;
  };
  status?: "active" | "inactive" | "error";
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

interface EmbeddingConnectionProfile {
  connection_id: string;
  name: string;
  connection_type: string;
  category: string;
  metadata: {
    model?: string;
    base_url?: string;
    [key: string]: any;
  };
  secret_set: boolean;
  model_config: any[];
}

interface ProviderModelOption {
  id: number;
  option_key: string;
  display_name: string;
  parent_option_id: number | null;
  metadata: {
    dimensions?: number;
    [key: string]: any;
  };
  sort_order: number;
}

interface ProviderOptionsResponse {
  models: ProviderModelOption[];
}

type EmbedSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type EmbedSortDir = 'asc' | 'desc';

const EMBED_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "created_by_name", label: "Created by", filterable: true, searchable: true },
  { key: "updated_by_name", label: "Modified by", filterable: true, searchable: true },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

function EmbedSortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: EmbedSortField;
  sortField: EmbedSortField;
  sortDir: EmbedSortDir;
  onSort: (field: EmbedSortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
    >
      {label}
      {active
        ? sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
        : <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      }
    </button>
  );
}

export default function EmbeddingPage() {
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  const [currentView, setCurrentView] = useState<'landing' | 'new'>('landing');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    embeddingprovider: "",
    embeddingmodel: "",
    embeddingdimensions: "",
    ConnectionProfile: "",
  });
  const [originalFormData, setOriginalFormData] = useState<any>(null);

  // Connection profiles and models are now fetched by the shared
  // <ConnectionProfileSelect> / <ModelSelect> widgets (FE-3), so this page no
  // longer keeps its own copies of that state or those effects.

  // Field-addressed validation errors returned by the backend on save (FE-1).
  const [saveErrors, setSaveErrors] = useState<DistributedErrors>(EMPTY_DISTRIBUTED_ERRORS);

  // Confirmation dialog states
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [profileToDelete, setProfileToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);

  // Validation error states
  const [nameError, setNameError] = useState("");

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 200,
    description: 250,
    type: 150,
    created: 120,
    updated: 120,
    action: 180,
  });

  const handleColumnResize = useCallback((column: keyof typeof columnWidths, width: number) => {
    setColumnWidths(prev => ({ ...prev, [column]: width }));
  }, []);

  const [embedSortField, setEmbedSortField] = useState<EmbedSortField>('updated');
  const [embedSortDir, setEmbedSortDir] = useState<EmbedSortDir>('desc');

  const handleEmbedSort = useCallback((field: EmbedSortField) => {
    if (embedSortField === field) setEmbedSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setEmbedSortField(field); setEmbedSortDir('desc'); }
  }, [embedSortField]);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Clear the dependent model / dimensions fields when the connection is cleared.
  // The model list itself is owned by <ModelSelect> (FE-3).
  useEffect(() => {
    if (!formData.ConnectionProfile) {
      setFormData(prev =>
        prev.embeddingmodel || prev.embeddingdimensions
          ? { ...prev, embeddingmodel: "", embeddingdimensions: "" }
          : prev
      );
    }
  }, [formData.ConnectionProfile]);

  // Fetch embedding profiles via API
  const { data: savedProfiles = [], isLoading, error } = useQuery<EmbeddingProfile[]>({
    queryKey: ["/api/embedding-profiles/list"],
    queryFn: async () => {
      try {
        console.log('🔄 Fetching embedding profiles...');
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.LIST}?type=Embedding`);
        console.log('📋 API URL:', url);
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        });

        console.log('📡 API Response Status:', response.status);
        
        if (!response.ok) {
          throw new Error(`Failed to fetch embedding profiles: ${response.status} ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('✅ Raw API Response:', data);
        
        // Handle both array and {profiles: [...]} response formats  
        let profilesArray = Array.isArray(data) ? data : (data.profiles || []);
        
        console.log('📊 Final profiles array:', profilesArray);
        return profilesArray;
      } catch (error) {
        console.error('❌ Error fetching embedding profiles:', error);
        toast({
          title: "Error",
          description: "Failed to load embedding profiles",
          variant: "destructive",
          duration: 3000,
        });
        return [];
      }
    },
    refetchInterval: 30000,
  });

  const hasProfiles = Array.isArray(savedProfiles) && savedProfiles.length > 0;

  const handleCreateProfile = () => {
    const emptyData = {
      name: "",
      description: "",
      embeddingprovider: "",
      embeddingmodel: "",
      embeddingdimensions: "",
      ConnectionProfile: "",
    };
    setOriginalFormData(emptyData);
    setCurrentView('new');
    setIsEditing(false);
    setFormData(emptyData);
    // The model list is owned by <ModelSelect> and follows the (now empty)
    // connection, so there is no page-local list to reset here.
    setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
    setNameError("");
  };

  const handleOpenProfile = async (profile: EmbeddingProfile) => {
    try {
      console.log('🔄 Loading embedding profile config for:', profile.name);
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profile.name)}&type=Embedding`);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      if (response.ok) {
        const profileConfig = await response.json();
        traceHttp({ method: 'GET', url, status: response.status, ok: true, response: profileConfig });
        console.log('✅ Profile config loaded:', profileConfig);
        
        const loadedData = {
          name: profile.name,
          description: profileConfig.description || profileConfig.config?.description || "",
          embeddingprovider: profileConfig.config?.embeddingprovider || "",
          embeddingmodel: profileConfig.config?.embeddingmodel || "",
          embeddingdimensions: profileConfig.config?.embeddingdimensions?.toString() || "",
          ConnectionProfile: profileConfig.config?.ConnectionProfileName || profileConfig.config?.ConnectionProfile || "",
        };
        setFormData(loadedData);
        setOriginalFormData(loadedData);
        setIsEditing(true);
        setCurrentView('new');
        setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
        setNameError("");
      } else {
        throw new Error(`Failed to load profile config: ${response.status}`);
      }
    } catch (error) {
      console.error('❌ Error loading profile config:', error);
      toast({
        title: "Error",
        description: "Failed to load profile configuration",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  // Show delete confirmation
  const handleDeleteClick = (profileId: string, profileName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setProfileToDelete({ id: profileId, name: profileName });
    setDeleteConfirmOpen(true);
  };

  // Actual delete after confirmation
  const handleDeleteProfile = async () => {
    if (!profileToDelete) return;
    setDeleteConfirmOpen(false);
    const profileId = profileToDelete.id;
    const profileName = profileToDelete.name;
    
    setIsDeleting(profileId);
    
    try {
      console.log('🗑️ Deleting embedding profile:', profileName);
      // Include type=Embedding to match external API via proxy
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.DELETE}?name=${encodeURIComponent(profileName)}&type=Embedding`);
      const response = await fetch(deleteUrl, { method: "DELETE", credentials: 'include' });

      // Guard non-JSON responses
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await response.json();
        if (!response.ok || data?.status === 'error') {
          throw new Error(data?.message || `Failed to delete profile: ${response.status} ${response.statusText}`);
        }
      } else if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(text || `Failed to delete profile: ${response.status} ${response.statusText}`);
      }

      console.log('✅ Embedding profile deleted successfully');
      toast({ title: "Success", description: "Embedding profile deleted successfully", duration: 3000 });
      setProfileToDelete(null);
      queryClient.invalidateQueries({ queryKey: ["/api/embedding-profiles/list"] });
    } catch (error) {
      console.error('❌ Error deleting embedding profile:', error);
      const errorMessage = error instanceof Error ? error.message : "Failed to delete embedding profile";
      setDeleteErrorMessage(errorMessage);
    } finally {
      setIsDeleting(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    // Name format is checked on save/blur, not per keystroke. The name is
    // locked while editing, so only a new profile is checked.
    if (!isEditing) {
      const formatError = validateProfileName(formData.name);
      if (formatError) {
        setNameError(formatError);
        revealFieldErrors();
        return;
      }
    }

    // Drop the previous attempt's backend messages so a corrected input never
    // keeps showing a stale error.
    setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);

    if (!formData.name.trim()) {
      toast({
        title: "Validation Error",
        description: "Profile name is required",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    setIsSaving(true);

    try {
      // Check if profile exists (only for new profiles)
      if (!isEditing) {
        const checkUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.EXISTS}?name=${encodeURIComponent(formData.name)}&type=Embedding`);
        const checkResponse = await fetch(checkUrl, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        });

        if (checkResponse.ok) {
          const existsData = await checkResponse.json();
          // API may return true, {exists: true}, or {status: "success", exists: true}
          const profileExists = existsData === true || existsData?.exists === true;
          if (profileExists) {
            toast({
              title: "Profile Exists",
              description: "This profile name already exists. Please choose a different name.",
              variant: "destructive",
              duration: 3000,
            });
            setIsSaving(false);
            return;
          }
        }
      }

      const profileData = {
        name: formData.name,
        type: "Embedding" as const,
        description: formData.description?.trim() || "",
        config: {
          embeddingprovider: formData.embeddingprovider,
          embeddingmodel: formData.embeddingmodel,
          embeddingdimensions: parseInt(formData.embeddingdimensions) || 0,
          ConnectionProfileName: formData.ConnectionProfile || "",
          description: formData.description?.trim() || "",
        }
      };

      console.log(`${isEditing ? '🔄 Updating' : '➕ Creating'} embedding profile:`, profileData);

      let response;
      if (isEditing) {
        const updateUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.UPDATE);
        console.log('🔄 Updating embedding profile via:', updateUrl);
        response = await fetch(updateUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(profileData),
        });
      } else {
        const addUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EMBEDDING_PROFILES.ADD);
        console.log('➕ Creating embedding profile via:', addUrl);
        response = await fetch(addUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(profileData),
        });
      }

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ API Error:', response.status, errorText);
        // Surface the backend's field-addressed validation messages (HTTP 422)
        // next to the inputs that caused them, worded exactly as the backend
        // sent them. Nothing is validated or reworded on this side.
        let parsedBody: unknown = errorText;
        try { parsedBody = JSON.parse(errorText); } catch { /* not JSON */ }
        const fieldErrors = parseFieldErrors(parsedBody);
        setSaveErrors(distributeErrors(fieldErrors));
        throw new Error(
          fieldErrors.length === 1
            ? fieldErrors[0].message
            : fieldErrors.length > 1
              ? `${fieldErrors.length} fields need attention — see the highlighted inputs.`
              : `Failed to ${isEditing ? 'update' : 'save'} embedding profile: ${response.status}`
        );
      }

      // Guard JSON parse — backend may return non-JSON on success
      let result;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        result = await response.json();
      } else {
        result = await response.text();
      }
      console.log('✅ Embedding profile saved successfully:', result);

      setSaveErrors(EMPTY_DISTRIBUTED_ERRORS);
      toast({
        title: "Success",
        description: `Embedding profile ${isEditing ? 'updated' : 'saved'} successfully`,
        duration: 3000,
      });
      
      setOriginalFormData(null);
      setCurrentView('landing');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ["/api/embedding-profiles/list"] });
    } catch (error) {
      console.error('❌ Error saving embedding profile:', error);
      toast({
        title: "Error",
        description:
          error instanceof Error && error.message
            ? error.message
            : `Failed to ${isEditing ? 'update' : 'save'} embedding profile`,
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const embedDt = useDataTable(10);
  const hasSearch = embedDt.state.globalSearch.trim().length > 0;

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleEmbedSort(key as EmbedSortField);
    embedDt.setSort(key, dir);
  }, [handleEmbedSort, embedDt.setSort]);


  const getEmbedFieldValue = (item: EmbeddingProfile, key: string): string => {
    switch (key) {
      case "name": return item.name ?? "";
      case "description": return item.description ?? "";
      case "type": return item.type ?? "";
      case "created_by_name": return item.created_by_name ?? "";
      case "updated_by_name": return item.updated_by_name ?? "";
      default: return "";
    }
  };

  const sortedEmbedProfiles = useMemo(() =>
    [...savedProfiles].sort((a, b) => {
      let cmp = 0;
      if (embedSortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (embedSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (embedSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (embedSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (embedSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (embedSortField === 'created') cmp = new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime();
      else cmp = new Date(a.updatedAt || a.updated_at || a.createdAt || a.created_at || 0).getTime() - new Date(b.updatedAt || b.updated_at || b.createdAt || b.created_at || 0).getTime();
      return embedSortDir === 'asc' ? cmp : -cmp;
    })
  , [savedProfiles, embedSortField, embedSortDir]);

  const filteredProfiles = useMemo(() =>
    applyDataTableFilters(sortedEmbedProfiles, embedDt.state, EMBED_COLUMNS, getEmbedFieldValue)
  , [sortedEmbedProfiles, embedDt.state]);

  const pagedEmbedProfiles = useMemo(() =>
    paginateData(filteredProfiles, embedDt.state.page, embedDt.state.pageSize)
  , [filteredProfiles, embedDt.state.page, embedDt.state.pageSize]);

  const getEmbedUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedEmbedProfiles.forEach((p) => { const v = getEmbedFieldValue(p, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge variant="default" className="bg-green-100 text-green-800"><CheckCircle className="w-3 h-3 mr-1" />Active</Badge>;
      case "inactive":
        return <Badge variant="secondary">Inactive</Badge>;
      case "error":
        return <Badge variant="destructive"><AlertCircle className="w-3 h-3 mr-1" />Error</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // New Profile Form View
  if (currentView === 'new') {
    return (
      <div className="p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center space-x-4">
          <Button 
            variant="outline" 
            onClick={() => {
              if (originalFormData && JSON.stringify(formData) !== JSON.stringify(originalFormData)) {
                setShowUnsavedDialog(true);
              } else {
                setCurrentView('landing');
                setIsEditing(false);
                setOriginalFormData(null);
              }
            }}
            data-testid="button-back-to-embedding"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Embedding Profiles
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {isEditing ? "Edit Embedding Profile" : "Create Embedding Profile"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEditing ? "Modify your embedding configuration and settings" : "Configure your embedding model settings and parameters"}
            </p>
          </div>
        </div>

        {/* Full Width Form Container */}
        <div className="w-full">
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Brain className="h-5 w-5" />
                    Embedding & Model Configuration
                  </CardTitle>
                  <CardDescription>Set up your embedding parameters</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  {/* Backend validation messages not attached to a specific
                      field. Rendered verbatim. */}
                  {saveErrors.formLevel.length > 0 && (
                    <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
                      {saveErrors.formLevel.map((err, i) => (
                        <p key={i} className="text-sm text-destructive">{err.message}</p>
                      ))}
                    </div>
                  )}

                  {/* 1. Name */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-1">
                      <Label htmlFor="embeddingProfileName">Name</Label>
                      <ProfileNameHelpTooltip />
                    </div>
                    <FieldErrorPopover error={nameError}>
                      <Input
                        id="embeddingProfileName"
                        value={formData.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({ ...formData, name: val });
                          setNameError("");
                        }}
                        onBlur={(e) => setNameError(validateProfileName(e.target.value))}
                        placeholder="Enter embedding profile name"
                        required
                        disabled={isEditing}
                      />
                    </FieldErrorPopover>
                  </div>

                  {/* 2. Description */}
                  <div className="space-y-3">
                    <Label htmlFor="description">Description</Label>
                    <textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Enter profile description"
                      className="w-full px-3 py-2 border border-input bg-background rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                      rows={3}
                    />
                  </div>

                  {/* 3. Connection Profile (category: embedding)
                      Uses the one shared picker (FE-3) instead of a page-local
                      copy of the listConnectionProfiles fetch + dropdown. */}
                  <div className="space-y-3">
                    <Label htmlFor="ConnectionProfile">Connection Profile</Label>
                    <ConnectionProfileSelect
                      id="ConnectionProfile"
                      category="embedding"
                      value={formData.ConnectionProfile || ""}
                      onChange={(value) => {
                        setFormData((prev) => ({
                          ...prev,
                          ConnectionProfile: value,
                          embeddingmodel: "",
                          embeddingdimensions: "",
                        }));
                      }}
                      onProfileSelected={(profile) => {
                        // Auto-populate provider from the selected connection profile's connection_type
                        setFormData((prev) => ({
                          ...prev,
                          embeddingprovider: profile?.connection_type || "",
                        }));
                      }}
                      placeholder="Select connection profile"
                      invalid={errorsForField(saveErrors, 'ConnectionProfileName').length > 0}
                    />
                    {errorsForField(saveErrors, 'ConnectionProfileName').map((err, i) => (
                      <p key={i} className="text-xs text-destructive">{err.message}</p>
                    ))}
                  </div>

                  {/* 4. Embedding Provider (auto-populated from Connection Profile, read-only) */}
                  <div className="space-y-3">
                    <Label htmlFor="embeddingprovider">Embedding Provider</Label>
                    <Input
                      id="embeddingprovider"
                      value={formData.embeddingprovider}
                      placeholder="Auto-populated from connection profile"
                      readOnly
                      disabled
                      className="bg-muted"
                    />
                  </div>

                  {/* 5. Embedding Model (user to select)
                      Uses the one shared picker (FE-3); dimensions still follow
                      the selected model, reported back by the widget. */}
                  <div className="space-y-3">
                    <Label htmlFor="embeddingmodel">Embedding Model</Label>
                    <ModelSelect
                      id="embeddingmodel"
                      connection={formData.ConnectionProfile || undefined}
                      value={formData.embeddingmodel}
                      onChange={(value) => {
                        setFormData((prev) => ({ ...prev, embeddingmodel: value }));
                      }}
                      onDimensionChange={(dimensions) => {
                        setFormData((prev) => ({
                          ...prev,
                          embeddingdimensions: dimensions != null ? String(dimensions) : "",
                        }));
                      }}
                      placeholder="Select embedding model"
                      invalid={errorsForField(saveErrors, 'embeddingmodel').length > 0}
                    />
                    {errorsForField(saveErrors, 'embeddingmodel').map((err, i) => (
                      <p key={i} className="text-xs text-destructive">{err.message}</p>
                    ))}
                  </div>

                  {/* 6. Dimensions (auto-populated from model, read-only) */}
                  <div className="space-y-3">
                    <Label htmlFor="embeddingdimensions">Dimensions</Label>
                    <Input
                      id="embeddingdimensions"
                      type="number"
                      value={formData.embeddingdimensions}
                      placeholder="Auto-populated from selected model"
                      readOnly
                      disabled
                      className="bg-muted"
                    />
                  </div>
                </CardContent>
              </Card>

              <div className="flex justify-end space-x-4">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => {
                    if (originalFormData && JSON.stringify(formData) !== JSON.stringify(originalFormData)) {
                      setShowUnsavedDialog(true);
                    } else {
                      setCurrentView('landing');
                      setIsEditing(false);
                      setOriginalFormData(null);
                    }
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSaving ||!formData.name.trim() || !formData.ConnectionProfile.trim() || !formData.embeddingmodel.trim() || !formData.embeddingdimensions.trim() || !formData.embeddingprovider.trim()}>
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4 mr-2" />
                  )}
                  {isEditing ? "Update Profile" : "Save Profile"}
                </Button>
              </div>
            </form>
        </div>

        {/* Unsaved Changes Dialog - must be inside this return block to render when currentView === 'new' */}
        <UnsavedChangesDialog
          open={showUnsavedDialog}
          onOpenChange={setShowUnsavedDialog}
          onDiscard={() => {
            setShowUnsavedDialog(false);
            setCurrentView('landing');
            setIsEditing(false);
            setOriginalFormData(null);
          }}
          onSave={formData.name.trim() ? async () => {
            setShowUnsavedDialog(false);
            await handleSaveProfile(new Event('submit') as any);
          } : undefined}
          changes={[
            ...(formData.name !== (originalFormData?.name || "") ? ["Profile name"] : []),
            ...(formData.description !== (originalFormData?.description || "") ? ["Description"] : []),
            ...(formData.embeddingprovider !== (originalFormData?.embeddingprovider || "") ? ["Embedding provider"] : []),
            ...(formData.embeddingmodel !== (originalFormData?.embeddingmodel || "") ? ["Embedding model"] : []),
            ...(formData.embeddingdimensions !== (originalFormData?.embeddingdimensions || 768) ? ["Embedding dimensions"] : []),
            ...(formData.ConnectionProfile !== (originalFormData?.ConnectionProfile || "") ? ["Connection profile"] : [])
          ]}
          isSaving={isSaving}
          isUpdating={isEditing}
          isEditMode={isEditing}
        />
      </div>
    );
  }

  // Show error state
  if (error) {
    console.error('Error fetching embedding profiles:', error);
    return (
      <div className="p-4">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertCircle className="w-12 h-12 text-destructive mb-4" />
            <p className="text-lg font-medium mb-2">Failed to load embedding profiles</p>
            <p className="text-muted-foreground mb-4 text-center">
              Unable to connect to embedding service. Please check if the embedding service is running at {API_CONFIG.BASE_URL}.
            </p>
            <Button onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/embedding-profiles/list"] })}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Landing Page View
  return (
    <div className="p-4 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
          <p className="text-sm text-muted-foreground">
            Manage your embedding model configurations
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <Button
            onClick={handleCreateProfile}
            className="px-6"
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Profile
          </Button>
          <div className="flex items-center border rounded-lg">
            <Button
              variant={viewMode === 'cards' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('cards')}
              className="rounded-r-none"
            >
              <Grid3X3 className="w-4 h-4" />
            </Button>
            <Button
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('list')}
              className="rounded-l-none"
            >
              <List className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content Card */}
      <Card>
        <CardContent className="p-6">

          {isLoading ? (
            <div className="text-center py-12">
              <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
              <p className="text-muted-foreground">Loading embedding profiles...</p>
            </div>
          ) : error ? (
            <div className="text-center py-12">
              <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-red-600" />
              </div>
              <p className="text-lg font-medium text-red-600 mb-2">Failed to load profiles</p>
              <p className="text-sm text-muted-foreground mb-6">
                Unable to connect to embedding service. Please try again.
              </p>
              <Button onClick={() => window.location.reload()} variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Retry
              </Button>
            </div>
          ) : !hasProfiles? (
            <div className="text-center py-12">
              <Brain className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium text-muted-foreground mb-2">
                No Embedding Profiles Configured
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Configure your first embedding profile to enable vector generation
              </p>
                <Button onClick={handleCreateProfile}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Profile
                </Button>
            </div>
          ) : viewMode === 'cards' ? (
            <>
            <DataTableToolbar
              state={embedDt.state}
              columns={EMBED_COLUMNS}
              onGlobalSearchChange={embedDt.setGlobalSearch}
              onGlobalConditionChange={embedDt.setGlobalCondition}
              onColumnFilterChange={embedDt.setColumnFilter}
              onColumnFilterRemove={embedDt.removeColumnFilter}
              onClearAll={embedDt.clearAllFilters}
              getUniqueValues={getEmbedUniqueValues}
              totalFiltered={filteredProfiles.length}
              totalAll={sortedEmbedProfiles.length}
              searchPlaceholder="Search profiles..."
            />
            {filteredProfiles.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                                      <Search className="w-12 h-12 mb-4 opacity-50" />
                                      <p className="text-lg font-medium mb-2">
                                        No profiles match your filters.
                                      </p>
                            </div>
                          ) : (
            <div className="grid grid-cols-1 pt-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredProfiles.map((profile) => (
                <Card key={profile.id} className="transition-all hover:shadow-md cursor-pointer" onClick={() => handleOpenProfile(profile)}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 bg-muted rounded-lg">
                        <Brain className="w-5 h-5 text-muted-foreground" />
                      </div>
                      <div className="flex-1">
                        <CardTitle className="text-base">{profile.name}</CardTitle>
                        <CardDescription>
                          {profile.type}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <div className="flex items-center justify-between mb-4">
                      <Badge variant="secondary">
                        {profile.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {(profile.createdAt || profile.created_at) ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : '-'}
                      </span>
                    </div>
                    
                    {profile.config && (
                      <div className="space-y-2 mb-4 text-sm text-muted-foreground">
                        {profile.config.embeddingprovider && <div>Provider: {profile.config.embeddingprovider}</div>}
                        <div>Model: {profile.config.embeddingmodel}</div>
                        <div>Dimensions: {profile.config.embeddingdimensions}</div>
                      </div>
                    )}
                    
                      <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                        {profile.description || "No description"}
                      </p>
                    
                    {/* Action Buttons */}
                    <div className="flex space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenProfile(profile);
                        }}
                      >
                        <FolderOpen className="w-4 h-4 mr-1" />
                        Open
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={(e) => handleDeleteClick(String(profile.id), profile.name, e)}
                        disabled={isDeleting === String(profile.id)}
                      >
                        {isDeleting === String(profile.id) ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>)}
            </>
          ) : (
            <div className="flex flex-col gap-2">
            <DataTableToolbar
              state={embedDt.state}
              columns={EMBED_COLUMNS}
              onGlobalSearchChange={embedDt.setGlobalSearch}
              onGlobalConditionChange={embedDt.setGlobalCondition}
              onColumnFilterChange={embedDt.setColumnFilter}
              onColumnFilterRemove={embedDt.removeColumnFilter}
              onClearAll={embedDt.clearAllFilters}
              getUniqueValues={getEmbedUniqueValues}
              totalFiltered={filteredProfiles.length}
              totalAll={sortedEmbedProfiles.length}
              searchPlaceholder="Search profiles..."
            />
            {pagedEmbedProfiles.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                                      <Search className="w-12 h-12 mb-4 opacity-50" />
                                      <p className="text-lg font-medium mb-2">
                                        No profiles match your filters.
                                      </p>
                            </div>
                          ) : (
            <div className="overflow-x-auto">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  {!embedDt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(width) => handleColumnResize('name', width)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={embedDt.state} columns={EMBED_COLUMNS} onSort={handleColumnSort} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} getUniqueValues={getEmbedUniqueValues} />}><EmbedSortHeader label="Name" field="name" sortField={embedSortField} sortDir={embedSortDir} onSort={handleEmbedSort} /></ResizableTableHead>}
                  {!embedDt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.description} onResize={(width) => handleColumnResize('description', width)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={embedDt.state} columns={EMBED_COLUMNS} onSort={handleColumnSort} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} getUniqueValues={getEmbedUniqueValues} />}><EmbedSortHeader label="Description" field="description" sortField={embedSortField} sortDir={embedSortDir} onSort={handleEmbedSort} /></ResizableTableHead>}
                  {!embedDt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(width) => handleColumnResize('type', width)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={embedDt.state} columns={EMBED_COLUMNS} onSort={handleColumnSort} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} getUniqueValues={getEmbedUniqueValues} />}><EmbedSortHeader label="Type" field="type" sortField={embedSortField} sortDir={embedSortDir} onSort={handleEmbedSort} /></ResizableTableHead>}
                  {!embedDt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(width) => handleColumnResize('created', width)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={embedDt.state} columns={EMBED_COLUMNS} onSort={handleColumnSort} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} filterable={false} />}><EmbedSortHeader label="Creation Date" field="created" sortField={embedSortField} sortDir={embedSortDir} onSort={handleEmbedSort} /></ResizableTableHead>}
                  <ActorAttributionHeader column="created_by_name" controls={{ state: embedDt.state, columns: EMBED_COLUMNS, onSort: handleColumnSort, onFilterChange: embedDt.setColumnFilter, onFilterRemove: embedDt.removeColumnFilter, onToggleHidden: embedDt.toggleHiddenColumn, onShowAll: embedDt.showAllColumns, getUniqueValues: getEmbedUniqueValues }} />
                  {!embedDt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(width) => handleColumnResize('updated', width)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={embedDt.state} columns={EMBED_COLUMNS} onSort={handleColumnSort} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} filterable={false} />}><EmbedSortHeader label="Modified date" field="updated" sortField={embedSortField} sortDir={embedSortDir} onSort={handleEmbedSort} /></ResizableTableHead>}
                  <ActorAttributionHeader column="updated_by_name" controls={{ state: embedDt.state, columns: EMBED_COLUMNS, onSort: handleColumnSort, onFilterChange: embedDt.setColumnFilter, onFilterRemove: embedDt.removeColumnFilter, onToggleHidden: embedDt.toggleHiddenColumn, onShowAll: embedDt.showAllColumns, getUniqueValues: getEmbedUniqueValues }} />
                  <ResizableTableHead width={columnWidths.action} onResize={(width) => handleColumnResize('action', width)} minWidth={180} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={embedDt.state} columns={EMBED_COLUMNS} onFilterChange={embedDt.setColumnFilter} onFilterRemove={embedDt.removeColumnFilter} onToggleHidden={embedDt.toggleHiddenColumn} onShowAll={embedDt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedEmbedProfiles.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No profiles match the current filters.</TableCell></TableRow>
                ) : pagedEmbedProfiles.map((profile) => (
                  <TableRow key={profile.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenProfile(profile)}>
                    {!embedDt.state.hiddenColumns.includes('name') && <TableCell><div className="flex space-x-3"><div className="p-1.5 bg-muted rounded"><Brain className="w-4 h-4 text-muted-foreground" /></div><div><p className="font-medium">{profile.name}</p></div></div></TableCell>}
                    {!embedDt.state.hiddenColumns.includes('description') && <TableCell><p className="text-sm text-muted-foreground break-words line-clamp-2">{profile.description || '-'}</p></TableCell>}
                    {!embedDt.state.hiddenColumns.includes('type') && <TableCell><p className="text-sm">{profile.type || ''}</p></TableCell>}
                    {!embedDt.state.hiddenColumns.includes('created') && <TableCell><span className="text-sm text-muted-foreground">{(profile.createdAt || profile.created_at) ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="created_by_name" actorId={profile.created_by} actorName={profile.created_by_name} hiddenColumns={embedDt.state.hiddenColumns} />
                    {!embedDt.state.hiddenColumns.includes('updated') && <TableCell><span className="text-sm text-muted-foreground">{(profile.updatedAt || profile.updated_at) ? new Date(profile.updatedAt || profile.updated_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="updated_by_name" actorId={profile.updated_by} actorName={profile.updated_by_name} hiddenColumns={embedDt.state.hiddenColumns} />
                    <TableCell>
                      <div className="flex space-x-2">
                        <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleOpenProfile(profile); }}><FolderOpen className="w-4 h-4 mr-1" />Open</Button>
                        <Button variant="destructive" size="sm" onClick={(e) => handleDeleteClick(String(profile.id), profile.name, e)} disabled={isDeleting === String(profile.id)}>
                          {isDeleting === String(profile.id) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>)}
            <DataTablePagination
              page={embedDt.state.page}
              pageSize={embedDt.state.pageSize}
              total={filteredProfiles.length}
              onPageChange={embedDt.setPage}
              onPageSizeChange={embedDt.setPageSize}
              pageSizeOptions={[5, 10, 25]}
            />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        onConfirm={handleDeleteProfile}
        title="Delete Embedding Profile"
        description="Are you sure you want to delete this embedding profile? This action cannot be undone."
        itemName={profileToDelete?.name}
        itemLabel="Profile to be deleted:"
        buttonLabel="Delete Profile"
        isDeleting={isDeleting !== null}
      />

      {/* Delete Error Alert Dialog */}
      <Dialog open={!!deleteErrorMessage} onOpenChange={(open) => { if (!open) setDeleteErrorMessage(null); }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Cannot Delete Profile
            </DialogTitle>
            <DialogDescription>
              {deleteErrorMessage}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setDeleteErrorMessage(null)}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Dialog */}
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onOpenChange={setShowUnsavedDialog}
        onDiscard={() => {
          setShowUnsavedDialog(false);
          setCurrentView('landing');
          setIsEditing(false);
          setOriginalFormData(null);
        }}
        onSave={formData.name.trim() ? async () => {
          setShowUnsavedDialog(false);
          await handleSaveProfile(new Event('submit') as any);
        } : undefined}
        changes={[
          ...(formData.name !== (originalFormData?.name || "") ? ["Profile name"] : []),
          ...(formData.description !== (originalFormData?.description || "") ? ["Description"] : []),
          ...(formData.embeddingprovider !== (originalFormData?.embeddingprovider || "") ? ["Embedding provider"] : []),
          ...(formData.embeddingmodel !== (originalFormData?.embeddingmodel || "") ? ["Embedding model"] : []),
          ...(formData.embeddingdimensions !== (originalFormData?.embeddingdimensions || 768) ? ["Embedding dimensions"] : []),
          ...(formData.ConnectionProfile !== (originalFormData?.ConnectionProfile || "") ? ["Connection profile"] : [])
        ]}
        isSaving={isSaving}
        isUpdating={isEditing}
        isEditMode={isEditing}
      />
    </div>
  );
}
