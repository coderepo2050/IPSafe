import { useState, useEffect, useMemo, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { validateDbName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DbNameHelpTooltip } from "@/components/ui/help-tooltip";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ResizableTableHead, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Plus,
  Database,
  Trash2,
  Edit,
  Eye,
  EyeOff,
  Search,
  ChevronDown,
  ChevronUp,
  X,
  Save,
  Loader2,
  FileText,
  FolderOpen,
  ArrowLeft,
  Settings,
  Grid3X3,
  List,
} from "lucide-react";
import { set } from "date-fns";
import { DeleteConfirmationDialog } from "@/components/ConfirmationDialog";

interface Connection {
  connection_id: string;
  name: string;
  type: string;
  connection_type: string;
  category: string;
  metadata?: {
    auth?: {
      method?: string;
      username?: string | null;
    };
  };
  created_at?: string;
  status?: "active" | "inactive";
}

interface ConnectionsResponse {
  items: Connection[];
}

interface ConnectionType {
  type: string;
  display_name: string;
  description?: string;
  aliases?: string[];
  fields?: Field[];
  supported_categories?: string[];
}
interface ConnectionCategory {
  key: string;
  label: string;
  description?: string;
}

type Field={
  name: string;
  label: string;
  field_type: string;
  secret?: boolean;
  required?: boolean;
  placeholder?: string;
  help_text?: string | null;
}

interface ConnectionTypesResponse {
  items: ConnectionType[];
}
interface ConnectionCategoriesResponse {
  items: ConnectionCategory[];
}

const CONN_COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'category', label: 'Capability', filterable: true, searchable: true },
  { key: 'type', label: 'Type', filterable: true, searchable: true },
  { key: 'action', label: 'Actions', filterable: false, searchable: false, hideable: false },
];

export default function ConnectorsPage() {
  const { toast } = useToast();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [nameError, setNameError] = useState("");
  const [isLoadingConnections, setIsLoadingConnections] = useState(true);
  const [connectionTypes, setConnectionTypes] = useState<ConnectionType[]>([]);
  const [isLoadingConnectionTypes, setIsLoadingConnectionTypes] = useState(true);
  const [connectionCategories, setConnectionCategories] = useState<ConnectionCategory[]>([]);
  const [isLoadingConnectionCategories, setIsLoadingConnectionCategories] = useState(true);
  const [isCreateOrUpdateCoonectionsProfiles, setIsCreateOrUpdateCoonectionsProfiles] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState<Connection | null>(null);
  const [isEditingConnection, setIsEditingConnection] = useState(false);
  const [editConnectionData, setEditConnectionData] = useState<any>({});
  const [currentView, setCurrentView] = useState<'landing' | 'new'>('landing');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  const [searchTerm, setSearchTerm] = useState("");
  const [showStandardFields, setShowStandardFields] = useState(true);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [secretVisibility, setSecretVisibility] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingConnection, setEditingConnection] = useState<Connection | null>(null);
  const [profileToDelete, setProfileToDelete] = useState<{
      name: string;
    } | null>(null);
  
  const handleColumnResize = useCallback((column: keyof typeof columnWidths, width: number) => {
    setColumnWidths(prev => ({ ...prev, [column]: width }));
  }, []);

  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    category: 300,
    type: 150,
    action: 200,
  });

  // Helper function to get user-friendly error messages based on HTTP status
  const getStatusSpecificErrorMessage = (status: number, defaultMessage: string): string => {
    const statusMessages: Record<number, string> = {
      400: "Invalid request. Please check your input and try again.",
      401: "Authentication failed. Please log in again.",
      403: "You don't have permission to perform this action.",
      404: "The requested resource was not found.",
      409: "This Profile name already exists. Please choose a different name.",
      422: "Validation error. Please check your input.",
      429: "Too many requests. Please wait a moment and try again.",
      500: "Server error. Please try again later.",
      502: "Bad gateway. The server is temporarily unavailable.",
      503: "Service unavailable. Please try again later.",
      504: "Request timeout. Please try again.",
    };
    return statusMessages[status] || defaultMessage;
  };

  // Load connections and connection types on component mount
  useEffect(() => {
    loadConnections();
    loadConnectionCategories();
  }, []);

  const loadConnectionTypes = async (category: string) => {
    try {
      setIsLoadingConnectionTypes(true);
      setConnectionTypes([]);
      const url =`${ buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.CONNECTION_TYPES)}?category=${encodeURIComponent(category)}`;
      console.log("Loading connection types from URL:", url);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to load connection types (${response.status})`);
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        throw error;
      }

      const data: ConnectionTypesResponse = await response.json();
      setConnectionTypes(data.items || []);
      console.log("Loaded connection types:", data.items);
    } catch (error: any) {
      console.error("Failed to load connection types:", error);
      toast({
        title: "Error",
        description: error?.statusMessage || error?.message || "Failed to load connection types.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingConnectionTypes(false);
    }
  };

  const loadConnectionCategories = async () => {
    try {
      setIsLoadingConnectionCategories(true);
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.CAPABILITY);
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to load connection capabilities (${response.status})`);
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        throw error;
      }

      const data: ConnectionCategoriesResponse = await response.json();
      setConnectionCategories(data.items || []);
      console.log("Loaded connection capabilities:", data.items);
    } catch (error: any) {
      console.error("Failed to load connection capabilities:", error);
      toast({
        title: "Error",
        description: error?.statusMessage || error?.message || "Failed to load connection capabilities.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingConnectionCategories(false);
    }
  };

  const loadConnections = async () => {
    try {
      setIsLoadingConnections(true);
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.LIST_CONNECTION_PROFILES);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to load connections (${response.status})`);
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        throw error;
      }

      const data: ConnectionsResponse = await response.json();
      setConnections(data.items || []);
    } catch (error: any) {
      console.error('Failed to load connections:', error);
      toast({
        title: "Error",
        description: error?.statusMessage || error?.message || "Failed to load connections. Please refresh the page.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsLoadingConnections(false);
    }
  };

  const hasConnections=Array.isArray(connections) && connections.length > 0;

  const [newConnection, setNewConnection] = useState({
    connectionId: "",
    connectionType: "",
    description: "",
    clientId: "",
    secret: "",
    connections: {} as Record<string, any>,
    category: "",
  });

  const handleCategoryChange = (value: string) => {
    setNewConnection(prev => ({
      ...prev,
      category: value,
    }));

    setFieldErrors(prev => {
      const next = { ...prev };
      delete next.category;
      delete next.connectionType;
      return next;
    });
  };

  useEffect(() => {
    if (!newConnection.category) {
      setConnectionTypes([]);
      return;
    }

    loadConnectionTypes(newConnection.category);

    if (!isEditMode) {
      setNewConnection(prev => ({
        ...prev,
        connectionType: "",
        connections: {},
      }));
    }
  }, [newConnection.category, isEditMode]);

  const handleDeleteClick = (
    connectorName: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    setProfileToDelete({ name: connectorName });
    setDeleteConfirmOpen(true);
  };

  // Update connections object when connection type changes
  useEffect(() => {
    if (newConnection.connectionType) {
      const selectedType = connectionTypes.find(type => type.type === newConnection.connectionType);
      const initialValues: Record<string, any> = {};

      if (selectedType?.fields) {
        selectedType.fields.forEach(field => {
          initialValues[field.name] = "";
        });
      }

      const supportedCategories = selectedType?.supported_categories || [];
      
      // Determine the category to use
      let categoryToSet = newConnection.category;
      
      // Only auto-set category if it's not already set
      if (!categoryToSet && supportedCategories.length === 1) {
        categoryToSet = supportedCategories[0];
      }
      
      // Only reset connections if not in edit mode (preserve existing data when editing)
      if (!isEditMode) {
        setNewConnection(prev => ({
          ...prev,
          connections: initialValues,
          category: categoryToSet,
        }));
      } else {
        // In edit mode, preserve the category selection
        setNewConnection(prev => ({
          ...prev,
          category: categoryToSet || prev.category,
        }));
      }
    }
  }, [newConnection.connectionType, connectionTypes, isEditMode]);

  const validateRequiredFields = (): boolean => {
    const selectedType = connectionTypes.find(type => type.type === newConnection.connectionType);
    const fields = selectedType?.fields || [];
    const errors: Record<string, string> = {};

    if(!newConnection.connectionId) {
      errors["connectionId"] = "Profile Name is required";
    }

    if(!newConnection.connectionType) {
      errors["connectionType"] = "Profile Type is required";
    }

    if(!newConnection.category) {
      errors["category"] = "Capability is required";
    }
    
    fields.forEach(field => {
      if (field.required && !newConnection.connections[field.name]) {
        errors[field.name] = `${field.label} is required`;
      }
    });
    
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleAddConnection = async (e: React.FormEvent) => {
    e.preventDefault();

    // Name format is checked on save/blur, not per keystroke.
    const formatError = validateDbName(newConnection.connectionId ?? "");
    if (formatError) {
      setNameError(formatError);
      revealFieldErrors();
      return;
    }

    // if (!newConnection.connectionId || !newConnection.connectionType) {
    //   toast({
    //     title: "Error",
    //     description: "Profile Name and Profile Type are required.",
    //     variant: "destructive",
    //   });
    //   return;
    // }

    if (!validateRequiredFields()) {
      // toast({
      //   title: "Validation Error",
      //   description: "Please fill in all required fields.",
      //   variant: "destructive",
      // });
      return;
    }

    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.CREATE_CONNECTION_PROFILE);

    // Build payload to match required API format
    const payload = {
      profile_name: newConnection.connectionId,
      connection_type: newConnection.connectionType,
      category: newConnection.category,
      parameters: newConnection.connections,
    };
    console.log("createConnectionProfile payload:", payload);

    try {
      setIsSaving(true);
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to save connection (${response.status})`);
        let apiErrorDetail: string | null = null;
        
        try {
          const errorBody = await response.json();
          apiErrorDetail = errorBody.detail || errorBody.message || null;
        } catch {
          try {
            apiErrorDetail = await response.text();
          } catch {}
        }
        
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        (error as any).apiDetail = apiErrorDetail;
        throw error;
      }

      // Reload connections after successful creation
      await loadConnections();
      
      setNewConnection({
        connectionId: "",
        connectionType: "",
        description: "",
        clientId: "",
        secret: "",
        connections: {} as Record<string, any>,
        category: "",
      });
      setIsCreateOrUpdateCoonectionsProfiles(false);

      toast({
        title: "Success",
        description: "Connection saved successfully.",
        duration: 3000,
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.statusMessage || e?.message || "Failed to save connection.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateConnection = async (e: React.FormEvent, connection: Connection) => {
    e.preventDefault();

    // if (!newConnection.connectionId || !newConnection.connectionType) {
    //   toast({
    //     title: "Error",
    //     description: "Profile Name and Profile Type are required.",
    //     variant: "destructive",
    //   });
    //   return;
    // }

    if (!validateRequiredFields()) {
      // toast({
      //   title: "Validation Error",
      //   description: "Please fill in all required fields.",
      //   variant: "destructive",
      // });
      return;
    }

    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.UPDATE_CONNECTION_PROFILE);

    // Build payload to match required API format
    const payload = {
      profile_name: newConnection.connectionId,
      connection_type: newConnection.connectionType,
      category: newConnection.category,
      parameters: newConnection.connections,
    };
    console.log("updateConnectionProfile payload:", payload);

    try {
      setIsSaving(true);
      const response = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to update connection (${response.status})`);
        let apiErrorDetail: string | null = null;
        
        try {
          const errorBody = await response.json();
          apiErrorDetail = errorBody.detail || errorBody.message || null;
        } catch {
          try {
            apiErrorDetail = await response.text();
          } catch {}
        }
        
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        (error as any).apiDetail = apiErrorDetail;
        throw error;
      }

      // Reload connections after successful update
      await loadConnections();
      
      setNewConnection({
        connectionId: "",
        connectionType: "",
        description: "",
        clientId: "",
        secret: "",
        connections: {} as Record<string, any>,
        category: "",
      });
      setIsCreateOrUpdateCoonectionsProfiles(false);
      setIsEditMode(false);
      setEditingConnection(null);

      toast({
        title: "Success",
        description: "Connection updated successfully.",
        duration: 3000,
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.statusMessage || e?.message || "Failed to update connection.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConnection = async () => {
    // For now, just remove from local state since delete API endpoint not specified
    if (!profileToDelete) return;
    setDeleteConfirmOpen(false);

    const url = buildApiUrl(API_CONFIG.ENDPOINTS.RBAC.DELETE_CONNECTION_PROFILE);

    // Build payload to match required API format
    const payload = {
      profile_name: profileToDelete.name,
    };
    console.log("deleteConnectionProfile payload:", payload);

    try {
      setIsDeleting(true);
      const response = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const statusMessage = getStatusSpecificErrorMessage(response.status, `Failed to delete connection (${response.status})`);
        let apiErrorDetail: string | null = null;
        
        try {
          const errorBody = await response.json();
          apiErrorDetail = errorBody.detail || errorBody.message || null;
        } catch {
          try {
            apiErrorDetail = await response.text();
          } catch {}
        }
        
        const error = new Error(statusMessage);
        (error as any).statusMessage = statusMessage;
        (error as any).apiDetail = apiErrorDetail;
        throw error;
      }

      toast({
        title: "Success",
        description: "Connection deleted successfully.",
        duration: 3000,
      });

      // Refresh connections after deletion so the UI matches the backend state.
      await loadConnections();
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.statusMessage || e?.message || "Failed to delete connection.",
        variant: "destructive",
        duration: 3000,

      });
    } finally {
      setIsDeleting(false);
    }
  };

  const dt = useDataTable(10);
  const hasActiveConnFilter = dt.state.globalSearch || dt.state.columnFilters.length > 0;

  const getConnFieldValue = (item: Connection, key: string): string => {
    switch (key) {
      case 'name': return item.name ?? '';
      case 'category': return item.category ?? '';
      case 'type': return item.connection_type ?? '';
      default: return '';
    }
  };

  const filteredConnections = useMemo(() =>
    applyDataTableFilters(connections, dt.state, CONN_COLUMNS, getConnFieldValue)
  , [connections, dt.state]);

  const pagedConnections = useMemo(() =>
    paginateData(filteredConnections, dt.state.page, dt.state.pageSize)
  , [filteredConnections, dt.state.page, dt.state.pageSize]);

  const getConnUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    connections.forEach((c) => {
      const v = getConnFieldValue(c, col);
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  const getConnectionTypeLabel = (type: string) => {
    return connectionTypes.find((t) => t.type === type)?.display_name || type;
  };


  const maskSensitiveValue = (key: string, value: any): string => {
    if (typeof value !== 'string') return String(value || '');
    
    const sensitiveFields = ['password', 'secret', 'api_key', 'apikey', 'token', 'auth_token', 'access_token'];
    const isPasswordField = sensitiveFields.some(field => 
      key.toLowerCase().includes(field.toLowerCase())
    );
    
    return isPasswordField ? '••••••••' : value;
  };

  const renderConnectionDetails = (connection: Connection) => {
    if (!connection.metadata) return null;
    
    const details: Array<{key: string, value: any}> = [];
    
    // Flatten the metadata object to show all fields
    const flattenObject = (obj: any, prefix = '') => {
      Object.keys(obj).forEach(key => {
        const value = obj[key];
        const fullKey = prefix ? `${prefix}.${key}` : key;
        
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          flattenObject(value, fullKey);
        } else {
          details.push({ key: fullKey, value });
        }
      });
    };
    
    flattenObject(connection.metadata);
    
    return details.map(({ key, value }) => (
      <div key={key} className="grid grid-cols-1 md:grid-cols-3 gap-4 py-4 border-b last:border-b-0">
        <div className="md:col-span-1">
          <Label className="text-sm font-medium text-muted-foreground capitalize">
            {key.replace(/[._]/g, ' ')}
          </Label>
        </div>
        <div className="md:col-span-2">
          {isEditingConnection ? (
            <Input
              value={getNestedValue(editConnectionData.metadata, key) || value || ''}
              onChange={(e) => setNestedValue(key, e.target.value)}
              className="text-sm font-mono w-full"
              type={isSensitiveField(key) ? "password" : "text"}
              placeholder={`Enter ${key.replace(/[._]/g, ' ')}`}
            />
          ) : (
            <div className="text-sm font-mono bg-muted px-3 py-2 rounded min-h-[38px] flex items-center break-all">
              {maskSensitiveValue(key, value)}
            </div>
          )}
        </div>
      </div>
    ));
  };

  const isSensitiveField = (key: string): boolean => {
    const sensitiveFields = ['password', 'secret', 'api_key', 'apikey', 'token', 'auth_token', 'access_token'];
    return sensitiveFields.some(field => 
      key.toLowerCase().includes(field.toLowerCase())
    );
  };

  const getNestedValue = (obj: any, path: string): any => {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  };

  const validateField = (field: Field, value: string) => {
    if (field.required && !value) {
      return `${field.label} is required`;
    }

    switch (field.field_type) {
      case "number":
        if (value && isNaN(Number(value))) {
          return "Only numbers are allowed";
        }
        break;

      case "url":
        try {
          if (value) new URL(value);
        } catch {
          return "Enter a valid URL";
        }
        break;

      case "text":
        // optional: restrict special chars if needed
        break;

      case "password":
        // if (value && value.length < 6) {
        //   return "Password must be at least 6 characters";
        // }
        break;

      default:
        break;
    }

    return "";
  };

  const setNestedValue = (path: string, value: string) => {
    const keys = path.split('.');
    const newMetadata = { ...editConnectionData.metadata };
    
    let current = newMetadata;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) current[keys[i]] = {};
      current = current[keys[i]];
    }
    current[keys[keys.length - 1]] = value;
    
    setEditConnectionData((prev: any) => ({ ...prev, metadata: newMetadata }));
  };

  const fetchConnection = (connection: Connection) => {
    // setSelectedConnection(connection);
    // setEditConnectionData({
    //   name: connection.name,
    //   connection_type: connection.connection_type,
    //   metadata: connection.metadata || {}
    // });
    // setIsEditingConnection(false);
    // setIsViewDialogOpen(true);
    return connection;
  };

  const openConnectionForEdit = (connection: Connection) => {
    setSelectedConnection(connection);
    setEditingConnection(connection);
    setNewConnection({
      connectionId: connection.name,
      connectionType: connection.connection_type,
      description: "",
      clientId: "",
      secret: "",
      connections: connection.metadata || {},
      category: connection.category || "",
    });
    setFieldErrors({});
    setSecretVisibility({});
    setCurrentView('new');
    setIsCreateOrUpdateCoonectionsProfiles(true);
    setIsEditMode(true);
  };


  // New Profile Form View
  if (isCreateOrUpdateCoonectionsProfiles) {
    let handleViewConnection = fetchConnection
    return (
      <div className="p-4 space-y-4">

        {/* Header */}
        <div className="flex items-center space-x-4">
          <Button
            variant="outline"
            onClick={() => {
              setIsCreateOrUpdateCoonectionsProfiles(false);
              setIsEditMode(false);
              setEditingConnection(null);
            }}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {isEditMode ? "Edit Connection Profile" : "Add Connection Profile"}
            </h1>
          </div>
        </div>

        {/* Full Width Form Container */}
        <div className="w-full">
          <form onSubmit={isEditMode ? (e) => handleUpdateConnection(e, editingConnection!) : handleAddConnection} className="space-y-6">
            <Card>
              <CardContent className="space-y-6">
                {/* Name */}
                <div className="space-y-2 pt-4">
                  <div className="flex items-center gap-1">
                  <Label htmlFor="connectionId">Profile Name<span className="text-destructive">*</span></Label>
                  <DbNameHelpTooltip />
                  </div>
                  <FieldErrorPopover error={nameError}>
                    <Input
                      id="connectionId"
                      value={newConnection.connectionId}
                      onChange={(e) => { setNewConnection({ ...newConnection, connectionId: e.target.value }); setNameError(""); }}
                      onBlur={(e) => setNameError(validateDbName(e.target.value))}
                      placeholder="Enter profile name"
                      disabled={isEditMode}
                      className={`h-10 ${isEditMode ? "bg-muted cursor-not-allowed" : ""} ${fieldErrors.connectionId ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    />
                  </FieldErrorPopover>
                  {fieldErrors.connectionId && (
                    <p className="text-xs text-destructive font-medium">{fieldErrors.connectionId}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="connectionCategory">Capability<span className="text-destructive">*</span></Label>
                  <Select
                      value={newConnection.category}
                      onValueChange={handleCategoryChange}
                      disabled={isEditMode}
                    >
                      <SelectTrigger type="button" className={`h-10 py-2 ${fieldErrors.category ? "border-destructive focus-visible:ring-destructive" : ""}`}>
                        <SelectValue placeholder="Select capability" />
                      </SelectTrigger>
                      <SelectContent>
                        {isLoadingConnectionCategories ? (
                          <div className="px-2 py-1.5 text-sm text-muted-foreground">
                            Loading connection capabilities...
                          </div>
                        ) : connectionCategories.length === 0 ? (
                          <div className="px-2 py-1.5 text-sm text-muted-foreground">
                            No connection capabilities available
                          </div>
                        ) : (
                          connectionCategories.map((category) => {
                            return(
                            <SelectItem key={category.key} value={category.key}>
                              <div className="flex flex-col">
                                <span className="font-medium">{category.label}</span>
                              </div>
                            </SelectItem>
                            );
                        })
                      )}
                      </SelectContent>
                    </Select>
                  {fieldErrors.category && (
                    <p className="text-xs text-destructive font-medium">{fieldErrors.category}</p>
                  )}

                </div>

                

                {/* Connection Configuration JSON */}

                    {newConnection.category && (
                    <div>
                        {(() => {
                          return (
                            <div className="space-y-2">
                              <Label htmlFor="profileType">Profile Type<span className="text-destructive">*</span></Label>
                              <Select
                                  value={newConnection.connectionType}
                                  onValueChange={(value) => { 
                                    console.log("Selected connection type:", value);
                                    setNewConnection(prev => ({ ...prev, connectionType: value }));
                                    setFieldErrors(prev => {
                                      const next = { ...prev };
                                      delete next.connectionType;
                                      return next;
                                    });
                                  }}
                                  disabled={isLoadingConnectionTypes}
                                >
                                  <SelectTrigger type="button" className={`h-10 py-2 ${fieldErrors.connectionType ? "border-destructive focus-visible:ring-destructive" : ""}`}>
                                    <SelectValue placeholder="Select profile type" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {isLoadingConnectionTypes ? (
                                      <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                        Loading profile types...
                                      </div>
                                    ) : connectionTypes.length === 0 ? (
                                      <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                        No profile types available for this capability
                                      </div>
                                    ) : (
                                      connectionTypes.map((type) => (
                                        <SelectItem key={type.type} value={type.type}>
                                          <div className="flex flex-col">
                                            <span className="font-medium">{type.display_name || type.type}</span>
                                          </div>
                                        </SelectItem>
                                      ))
                                    )}
                                  </SelectContent>
                                </Select>
                                {fieldErrors.connectionType && (
                                  <p className="text-xs text-destructive font-medium">{fieldErrors.connectionType}</p>
                                )}
                              </div>
                            );
                        })()}
                    </div>
                    )}

                {/* Connection Configuration JSON */}
                  
                    {newConnection.connectionType && (
                    <div>
                        {(() => {const selectedType = connectionTypes.find(type => type.type === newConnection.connectionType);
                          const fields = selectedType?.fields || [];
                          
                          return fields.map((field) => {
                            const isSecretVisible = secretVisibility[field.name] || false;
                            const error = fieldErrors[field.name];
                            return (
                              <div key={field.name} className="space-y-2 pt-2 pb-4">
                                <Label htmlFor={field.name} className="text-sm font-semibold flex items-center gap-1">
                                  {field.label}
                                  {field.required && <span className="text-destructive">*</span>}
                                </Label>
                                <div className="relative flex items-center">
                                  <Input
                                    id={field.name}
                                    type={
                                      field.secret
                                        ? (isSecretVisible ? "text" : "password")
                                        : field.field_type === "number"
                                        ? "number"
                                        : field.field_type === "url"
                                        ? "url"
                                        : "text"
                                    }
                                    value={newConnection.connections[field.name] || ''}
                                    onChange={(e) => {
                                      let value = e.target.value;

                                      const validationError = validateField(field, value);

                                      setNewConnection(prev => ({
                                        ...prev,
                                        connections: { ...prev.connections, [field.name]: value }
                                      }));

                                      setFieldErrors(prev => {
                                        const newErrors = { ...prev };

                                        if (validationError) {
                                          newErrors[field.name] = validationError;
                                        } else {
                                          delete newErrors[field.name];
                                        }

                                        return newErrors;
                                      });
                                    }}
                                    placeholder={field.placeholder || `Enter ${field.label}`}
                                    className={`h-10 flex-1 ${
                                      error ? "border-destructive focus-visible:ring-destructive" : ""
                                    } ${field.secret ? "pr-10" : ""}`}
                                  />
                                  {field.secret && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setSecretVisibility(prev => ({
                                        ...prev,
                                        [field.name]: !isSecretVisible
                                      }))}
                                      className="absolute right-0 h-8 w-8 p-0"
                                    >
                                      {isSecretVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                                    </Button>
                                  )}
                                </div>
                                {error && (
                                  <p className="text-xs text-destructive font-medium">{error}</p>
                                )}
                                {field.help_text && !error && (
                                  <p className="text-xs text-muted-foreground">{field.help_text}</p>
                                )}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}
              
                
               </CardContent>
            </Card>

            <div className="flex justify-end space-x-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsCreateOrUpdateCoonectionsProfiles(false);
                  setIsEditMode(false);
                  setEditingConnection(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isEditMode ? (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    {isSaving ? "Updating..." : "Update Connection"}
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-2" />
                    {isSaving ? "Saving..." : "Save Connection"}
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Connector Profiles</h1>
          <p className="text-sm text-muted-foreground">Manage database and service connections</p>
        </div>
        <div className="flex items-center space-x-3">
          <Button
            onClick={() => {
              setIsCreateOrUpdateCoonectionsProfiles(true);
              setNewConnection({
                connectionId: "",
                connectionType: "",
                description: "",
                clientId: "",
                secret: "",
                connections: {} as Record<string, any>,
                category: "",
              });
              setFieldErrors({});
              setNameError("");
              setSecretVisibility({});
              setIsEditMode(false);
              setEditingConnection(null);
            }}
            className="px-6"
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Profile
          </Button>
          <div className="flex items-center border rounded-lg overflow-hidden">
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
        
      

      {/* Search and Filters */}
      <Card>
        {/* <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5" />
            Connections
          </CardTitle>
          <CardDescription>
            {isLoadingConnections ? "Loading..." : connections.length === 0 ? "No Connections" : `${connections.length} connection(s)`}
          </CardDescription>
        </CardHeader> */}
        <CardContent className="p-6">
          {isLoadingConnections ? (
            <div className="text-center py-12">
              <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
              <p className="text-muted-foreground">Loading connections profiles...</p>
            </div>
          ) : !hasConnections ? (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium text-muted-foreground mb-2">
                  No Connections Configured
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Configure your first connection
              </p>
                <Button onClick={() => setIsCreateOrUpdateCoonectionsProfiles(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Connection
                </Button>
              
            </div>
            ) : viewMode === 'cards' ? (
                <>
                <DataTableToolbar
                  state={dt.state}
                  columns={CONN_COLUMNS}
                  onGlobalSearchChange={dt.setGlobalSearch}
                  onGlobalConditionChange={dt.setGlobalCondition}
                  onColumnFilterChange={dt.setColumnFilter}
                  onColumnFilterRemove={dt.removeColumnFilter}
                  onClearAll={dt.clearAllFilters}
                  getUniqueValues={getConnUniqueValues}
                  totalFiltered={filteredConnections.length}
                  totalAll={connections.length}
                  searchPlaceholder="Search connections..."
                />
                {pagedConnections.length === 0 ? (
                      <div className="text-center py-12">
                        <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                        <p className="text-muted-foreground">No connections match the current filters.</p>
                      </div>
                    ) : (
                <div className="grid grid-cols-1 pt-4 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {pagedConnections.map((connection) => (
                    <Card key={connection.connection_id} className="transition-all hover:shadow-md cursor-pointer" onClick={() => openConnectionForEdit(connection)}>
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <CardTitle className="text-base">{connection.name}</CardTitle>
                            <CardDescription className="capitalize">
                              {connection.connection_type}
                            </CardDescription>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <div className="mb-4 text-sm text-muted-foreground">
                          <div className="font-medium">Category: {connection.category || 'No category'}</div>
                        </div>
                        
                        <div className="flex space-x-2 gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            // onClick={() => handleViewConnection(connection)}
                            onClick={()=> openConnectionForEdit(connection)}
                          >
                            <FolderOpen className="w-4 h-4 mr-1" />
                            Open
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={(e) => handleDeleteClick(connection.name,e)}
                            disabled={isDeleting}
                          >
                            {isDeleting ===  true ? (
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
                  state={dt.state}
                  columns={CONN_COLUMNS}
                  onGlobalSearchChange={dt.setGlobalSearch}
                  onGlobalConditionChange={dt.setGlobalCondition}
                  onColumnFilterChange={dt.setColumnFilter}
                  onColumnFilterRemove={dt.removeColumnFilter}
                  onClearAll={dt.clearAllFilters}
                  getUniqueValues={getConnUniqueValues}
                  totalFiltered={filteredConnections.length}
                  totalAll={connections.length}
                  searchPlaceholder="Search connections..."
                />
                <div className="overflow-x-auto">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      {!dt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={dt.state} columns={CONN_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnUniqueValues} />}>Name</ResizableTableHead>}
                      {!dt.state.hiddenColumns.includes('category') && <ResizableTableHead width={columnWidths.category} onResize={(w) => handleColumnResize('category', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="category" label="Category" state={dt.state} columns={CONN_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnUniqueValues} />}>Capability</ResizableTableHead>}
                      {!dt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize('type', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={dt.state} columns={CONN_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnUniqueValues} />}>Type</ResizableTableHead>}
                      <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize('action', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={dt.state} columns={CONN_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedConnections.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                          No connections match the current filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      pagedConnections.map((connection) => (
                        <TableRow key={connection.connection_id} className="hover:bg-muted/50 cursor-pointer" onClick={() => openConnectionForEdit(connection)}>
                          {!dt.state.hiddenColumns.includes('name') && <TableCell className="font-medium">{connection.name}</TableCell>}
                          {!dt.state.hiddenColumns.includes('category') && <TableCell>{connection.category}</TableCell>}
                          {!dt.state.hiddenColumns.includes('type') && <TableCell>{getConnectionTypeLabel(connection.connection_type)}</TableCell>}
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Button variant="outline" size="sm" onClick={() => openConnectionForEdit(connection)} title="View Connection Details"><FolderOpen className="w-4 h-4 mr-1"/>Open</Button>
                              <Button variant="destructive" size="sm" onClick={(e) => handleDeleteClick(connection.name,e)} disabled={isDeleting} title="Delete Connection"><Trash2 className="h-4 w-4" /></Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                </div>
                <DataTablePagination
                  page={dt.state.page}
                  pageSize={dt.state.pageSize}
                  total={filteredConnections.length}
                  onPageChange={dt.setPage}
                  onPageSizeChange={dt.setPageSize}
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
        onConfirm={handleDeleteConnection}
        title="Delete Connection"
        description="Are you sure you want to delete this connection? This action cannot be undone."
        itemName={profileToDelete?.name}
        itemLabel="Connection to be deleted:"
        buttonLabel="Delete Connection"
        isDeleting={false}
        />
      

      {/* View/Edit Connection Details Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="max-w-4xl w-[95vw] h-[90vh] sm:h-[85vh] max-h-[90vh] sm:max-h-[85vh] flex flex-col overflow-hidden p-0 min-h-0">
          <DialogHeader className="px-6 pt-4 pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5" />
                <DialogTitle>
                  {isEditingConnection ? 'Edit Connection' : 'Connection Details'}
                </DialogTitle>
              </div>
              <DialogClose asChild>
                <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
            <DialogDescription>
              {isEditingConnection ? 'Edit configuration details for' : 'View configuration details for'} {selectedConnection?.name}
            </DialogDescription>
          </DialogHeader>
          
          <ScrollArea className="flex-1 min-h-0 px-6 pb-6" type="always">
              {selectedConnection && (
                <div className="space-y-8 pb-8">
                {/* Basic Information */}
                <div className="space-y-5">
                  <h3 className="text-lg font-semibold border-b pb-2">Basic Information</h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Connection Name</Label>
                      {isEditingConnection ? (
                        <Input
                          value={editConnectionData.name || ''}
                          onChange={(e) => setEditConnectionData((prev: any) => ({ ...prev, name: e.target.value }))}
                          className="font-mono text-sm"
                          placeholder="Enter connection name"
                        />
                      ) : (
                        <div className="p-3 bg-muted rounded text-sm font-mono break-all min-h-[42px] flex items-center">
                          {selectedConnection.name}
                        </div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Connection Type</Label>
                      <div className="p-3 bg-muted rounded min-h-[42px] flex items-center">
                        <Badge variant="secondary">
                          {getConnectionTypeLabel(selectedConnection.type || selectedConnection.connection_type)}
                        </Badge>
                      </div>
                    </div>
                    <div className="space-y-2 lg:col-span-2">
                      <Label className="text-sm font-medium text-muted-foreground">Connection ID</Label>
                      <div className="p-3 bg-muted rounded text-sm font-mono break-all min-h-[42px] flex items-center">
                        {selectedConnection.connection_id}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Status</Label>
                      <div className="p-3 bg-muted rounded min-h-[42px] flex items-center">
                        <Badge variant="default">Active</Badge>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Connection Configuration */}
                {selectedConnection.metadata && (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-2">
                      <h3 className="text-lg font-semibold">Connection Configuration</h3>
                      <div className="flex items-center gap-3">
                        {!isEditingConnection && (
                          <Badge variant="outline" className="text-xs">
                            Passwords Masked
                          </Badge>
                        )}
                        <Button
                          variant={isEditingConnection ? "default" : "outline"}
                          size="sm"
                          onClick={() => setIsEditingConnection(!isEditingConnection)}
                        >
                          {isEditingConnection ? (
                            <>
                              <Eye className="h-4 w-4 mr-2" />
                              View Mode
                            </>
                          ) : (
                            <>
                              <Edit className="h-4 w-4 mr-2" />
                              Edit Mode
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                    <div className="border rounded-lg bg-card">
                      <div className="p-6 max-h-[420px] overflow-y-auto custom-scrollbar">
                        {renderConnectionDetails(selectedConnection)}
                      </div>
                    </div>
                  </div>
                )}

                {!selectedConnection.metadata && (
                  <div className="text-center py-12 text-muted-foreground">
                    <Database className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p className="text-sm">No configuration details available</p>
                  </div>
                )}
              </div>
              )}
            </ScrollArea>
          
          <DialogFooter className="flex-shrink-0 border-t pt-4 pb-4 px-6 bg-background">
            <div className="flex justify-end gap-3 w-full">
              {isEditingConnection && (
                <Button variant="default" onClick={() => {
                  // Here you would save the changes
                  toast({
                    title: "Success",
                    description: "Connection updated successfully.",
                    duration: 3000,
                  });
                  setIsEditingConnection(false);
                  // Reload connections to reflect changes
                  loadConnections();
                }}>
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </Button>
              )}
              <Button variant="outline" onClick={() => {
                setIsViewDialogOpen(false);
                setIsEditingConnection(false);
              }}>
                Close
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
  

}
