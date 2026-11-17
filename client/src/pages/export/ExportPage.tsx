import { ActorAttributionCell, ActorAttributionHeader } from '@/components/ActorAttributionColumns';
import { useState, useMemo, useCallback, useEffect } from "react";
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
import { useCapabilities } from "@/contexts/CapabilitiesContext";
import { DatabaseErrorBanner } from "@/components/DatabaseErrorBanner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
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
  Download,
  Settings,
  Save,
  Trash2,
  Plus,
  Search,
  CheckCircle,
  AlertCircle,
  FileText,
  Database,
  Grid3X3,
  List,
  FolderOpen,
  Loader2,
  Edit,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { DeleteConfirmationDialog, UnsavedChangesDialog } from "@/components/ConfirmationDialog";
import { validateDbName, validateProfileName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
import { DbNameHelpTooltip, ProfileNameHelpTooltip } from "@/components/ui/help-tooltip";
// Headless profile work lives in ./headless/ rather than in this already-long file.
import {
  useProfileSaveErrors,
  ConnectionProfileSelect,
  ProfileFormRenderer,
} from "@/components/profile-form";
import { errorsForField, summarizeErrors, isProfileValidationError } from "@/lib/profileErrors";
import { traceHttp } from "@/lib/headlessTrace";
import { buildInitialValues } from "@/types/profileSchema";
import { ExportSchemaFields } from "./headless/ExportSchemaFields";
import {
  readExportConfig,
  buildExportConfig,
  useExportSchemaKeys,
  useDefaultScopeFields,
  filterToSchema,
  type ExportSchemaValues,
} from "./headless/exportConfigMapping";
// Target selector (EXP-AC-1) — the export-kinds registry and the graph target's
// field descriptor. Neither the store list nor the graph form is hardcoded here.
import {
  useExportKinds,
  useKgExportCatalog,
  groupExportKinds,
  type ExportKind,
} from "@/hooks/useExportTargets";
import { buildKgExportFields, pruneKgExportValues } from "./headless/kgExportCatalog";
import { useProfileNameOptions } from "@/hooks/useProfileNameOptions";

interface ExportProfile {
  id: string | number;
  name: string;
  /** The backend's DISPLAY label, e.g. "Export" or "Knowledge Graph Export (Neo4j)". */
  type: string;
  /**
   * The profile_type this row was listed under (`export` / `kg_export`).
   * Added client-side by the list query — the API's own `type` is a display
   * label and cannot be sent back as a query parameter.
   */
  profile_type?: string;
  queue_name?: string;
  config?: {
    vectorDatabaseType?: string;
    vectordatabase?: string;
    vectorDatabaseTable?: string;
    vectordatabasetable?: string;
    useDifferentDatabase?: boolean;
    usedifferentdatabase?: boolean;
    chunkDatabaseType?: string;
    chunkdatabase?: string;
    chunkDatabaseTable?: string;
    chunkdatabasetable?: string;
    [key: string]: any;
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

interface ScopeField {
  name: string;
  source: "document metadata" | "chunk metadata";
  /** Saved as `data_type`; not editable on the form. See ExportScopeField. */
  type: "string" | "number" | "boolean";
}

type ExportSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type ExportSortDir = 'asc' | 'desc';

const EXP_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "created_by_name", label: "Created by", filterable: true, searchable: true },
  { key: "updated_by_name", label: "Modified by", filterable: true, searchable: true },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

function ExpSortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: ExportSortField;
  sortField: ExportSortField;
  sortDir: ExportSortDir;
  onSort: (field: ExportSortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors"
    >
      {label}
      {active
        ? sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
        : <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      }
    </button>
  );
}



export default function ExportPage() {
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  // `select-target` is the kind-first step (EXP-AC-1). It sits between the
  // landing list and the form; the form itself is unchanged for the vector path.
  const [currentView, setCurrentView] = useState<'landing' | 'select-target' | 'new'>('landing');
  const [isEditing, setIsEditing] = useState(false);
  /**
   * Which export target is being created / edited.
   *
   * Everything downstream keys off this: `profile_type` decides where the
   * profile is saved, `family` decides which form is drawn. It is never
   * defaulted to a hardcoded store — it always comes from `GET /export/kinds`.
   */
  const [selectedKind, setSelectedKind] = useState<ExportKind | null>(null);
  /** Values for a descriptor-driven target form (today: graph). */
  const [targetValues, setTargetValues] = useState<Record<string, unknown>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    vectorDatabaseConnectionProfile: "",
    vectorDatabaseType: "",
    vectorDatabaseTable: "",
    useDifferentDatabase: false,
    chunkDatabaseConnectionProfile: "",
    chunkDatabaseType: "",
    chunkDatabaseTable: "",
  });
  /**
   * Scope rows a new profile starts with — read from the schema, which declares
   * no default today, so the grid opens EMPTY. It previously opened with two
   * invented rows (`department`, `claim_id`) that no endpoint declared.
   */
  const defaultScopeFields = useDefaultScopeFields();
  const [scopeFields, setScopeFields] = useState<ScopeField[]>([]);
  const [scopeFieldErrors, setScopeFieldErrors] = useState<string[]>([]);

  const addRow = () => {
    setScopeFields((prev) => [
      ...prev,
      {
        name: "",
        source: "document metadata",
        type: "string",
      },
    ]);
    setScopeFieldErrors((prev) => [...prev, ""]);
  };

  const removeRow = (index: number) => {
    setScopeFields((prev) => prev.filter((_, i) => i !== index));
    setScopeFieldErrors((prev) => prev.filter((_, i) => i !== index));
  };

  const updateField = (index: number, key: keyof ScopeField, value: string) => {
    const updated = [...scopeFields];
    updated[index] = {
      ...updated[index],
      [key]: value,
    } as ScopeField;
    setScopeFields(updated);
  };

  const updateScopeFieldName = (index: number, value: string) => {
    const updated = [...scopeFields];
    updated[index] = {
      ...updated[index],
      name: value,
    } as ScopeField;
    setScopeFields(updated);
    setScopeFieldErrors((prev) => prev.map((error, i) => i === index ? "" : error));
  };
  const [originalFormData, setOriginalFormData] = useState<any>(null);

  // Backend validation messages (FE-1) and the config keys this hand-built form
  // does not own — schema-served fields such as SearchType, plus anything else
  // the backend stores. Both are handled by ./headless/ so this file stays small.
  // Declared before `configJson` below because that memo reads them on first render.
  const saveErrors = useProfileSaveErrors();
  const [schemaValues, setSchemaValues] = useState<ExportSchemaValues>({});

  /**
   * Which fields the export capabilities currently declare. Filtering the built
   * config against this stops a key the backend has withdrawn from being written
   * into every profile. Empty (capabilities still loading, or the fetch failed)
   * means "allow everything", so an outage cannot save an empty config.
   */
  const exportSchemaKeys = useExportSchemaKeys();

  // Derived config — one builder, shared by the save path and the JSON preview,
  // so the preview can never drift from what is actually sent.
  const exportConfig = useMemo(
    () => filterToSchema(buildExportConfig(formData, scopeFields, schemaValues), exportSchemaKeys),
    [formData, scopeFields, schemaValues, exportSchemaKeys],
  );
  const configJson = useMemo(() => JSON.stringify(exportConfig, null, 2), [exportConfig]);

  // Confirmation dialog states
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [profileToDelete, setProfileToDelete] = useState<{ id: string; name: string } | null>(null);

  // Validation error states
  const [nameError, setNameError] = useState("");
  const [vectorTableError, setVectorTableError] = useState("");
  const [chunkTableError, setChunkTableError] = useState("");

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    type: 300,
    created: 150,
    updated: 150,
    action: 200,
  });

  const handleColumnResize = useCallback((column: keyof typeof columnWidths, width: number) => {
    setColumnWidths(prev => ({ ...prev, [column]: width }));
  }, []);

  const [expSortField, setExpSortField] = useState<ExportSortField>('updated');
  const [expSortDir, setExpSortDir] = useState<ExportSortDir>('desc');

  const handleExpSort = useCallback((field: ExportSortField) => {
    if (expSortField === field) setExpSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setExpSortField(field); setExpSortDir('desc'); }
  }, [expSortField]);

  const { toast: rawToast } = useToast();
  const toast = (_args: Parameters<typeof rawToast>[0]) => {
    void rawToast;
    return;
  };
  const queryClient = useQueryClient();

  // Load capabilities from context
  const { exportCapabilities, isLoading: capabilitiesLoading, error: capabilitiesError, refetch: refetchCapabilities } = useCapabilities();

  // ── Export targets (EXP-AC-1) ──────────────────────────────────────────────
  // The registry decides which targets exist and what each saves as; adding one
  // is a backend-only change.
  const { data: exportKinds = [], isLoading: kindsLoading } = useExportKinds();
  const kindGroups = useMemo(() => groupExportKinds(exportKinds), [exportKinds]);

  /** The target a saved profile belongs to, matched on its `profile_type`. */
  const kindForProfileType = useCallback(
    (profileType: string | undefined) =>
      exportKinds.find(
        (k) => k.profile_type.toLowerCase() === String(profileType ?? '').toLowerCase(),
      ),
    [exportKinds],
  );

  // The graph target's field descriptor. Only fetched once a graph target is in
  // play, so the vector-only deployments never call it.
  const isGraphTarget = selectedKind?.family === 'graph';
  const { data: kgCatalog, isLoading: kgCatalogLoading } = useKgExportCatalog(isGraphTarget);
  // `graph_scope` names a kg_scope profile — offer the saved ones as a picker.
  const kgProfileOptions = useProfileNameOptions(
    (kgCatalog?.config_fields ?? []).map((f) => (f.type === 'profile' ? f.profile_type : undefined)),
  );
  const kgInputFields = useMemo(
    () => buildKgExportFields(kgCatalog?.config_fields, kgProfileOptions),
    [kgCatalog, kgProfileOptions],
  );

  // Seed a NEW graph profile with the descriptor's declared defaults (today
  // `database: "neo4j"`). Editing hydrates from the saved config instead, so
  // this must not overwrite values that are already present.
  useEffect(() => {
    if (currentView !== 'new' || !isGraphTarget || isEditing) return;
    if (Object.keys(kgInputFields).length === 0) return;
    setTargetValues((prev) =>
      Object.keys(prev).length > 0 ? prev : buildInitialValues(kgInputFields),
    );
  }, [currentView, isGraphTarget, isEditing, kgInputFields]);


  // Fetch export profiles via API.
  //
  // Now covers EVERY profile_type the kinds registry advertises, not just
  // `Export`. Without this a graph profile created through the new selector
  // would save successfully and then be invisible and uneditable. The vector
  // request is byte-identical to the previous single call, so the Qdrant path is
  // unchanged (EXP-AC-3); the extra request only exists because the backend
  // advertises a second target.
  const profileTypesToList = useMemo(() => {
    const types = exportKinds.map((k) => k.profile_type).filter(Boolean);
    // Before the registry resolves, ask for exactly what this page always asked
    // for, so first paint is unchanged.
    return types.length > 0 ? Array.from(new Set(types)) : ['Export'];
  }, [exportKinds]);

  const { data: savedProfiles = [], isLoading, error } = useQuery<ExportProfile[]>({
    queryKey: ["/api/export-profiles/list", profileTypesToList],
    queryFn: async () => {
      try {
        console.log('🔄 Fetching export profiles for types:', profileTypesToList);

        const perType = await Promise.all(
          profileTypesToList.map(async (type) => {
            const url = buildApiUrl(
              `${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.LIST}?type=${encodeURIComponent(type)}`,
            );
            const response = await fetch(url, {
              method: 'GET',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
            });

            if (!response.ok) {
              // One unavailable target must not blank the whole list.
              console.warn(`⚠️ Export profiles unavailable for type=${type}: ${response.status}`);
              return [] as ExportProfile[];
            }

            const data = await response.json();
            const rows = (Array.isArray(data) ? data : data.profiles || []) as ExportProfile[];
            // Tag each row with the profile_type it was fetched under. The list
            // response's own `type` is the display label ("Knowledge Graph
            // Export (Neo4j)"), which cannot be fed back to the API.
            return rows.map((row) => ({ ...row, profile_type: type }));
          }),
        );

        const profilesArray = perType.flat();
        console.log('📊 Final profiles array:', profilesArray);
        return profilesArray;
      } catch (error) {
        console.error('❌ Error fetching export profiles:', error);
        toast({
          title: "Error",
          description: "Failed to load export profiles",
          variant: "destructive",
          duration: 3000,
        });
        return [];
      }
    },
    refetchInterval: 30000,
  });

  const hasProfiles = Array.isArray(savedProfiles) && savedProfiles.length > 0;

  /** Reset every form to empty. Shared by create and by switching target. */
  const resetForms = () => {
    const emptyData = {
      name: "",
      description: "",
      vectorDatabaseConnectionProfile: "",
      vectorDatabaseType: "",
      vectorDatabaseTable: "",
      useDifferentDatabase: false,
      chunkDatabaseConnectionProfile: "",
      chunkDatabaseType: "",
      chunkDatabaseTable: "",
    };
    setOriginalFormData(emptyData);
    setFormData(emptyData);
    setTargetValues({});
    setNameError("");
    setVectorTableError("");
    setChunkTableError("");
    setScopeFields(defaultScopeFields);
    setScopeFieldErrors(defaultScopeFields.map(() => ""));
    saveErrors.clear();
    return emptyData;
  };

  /**
   * Creating starts at the target selector (EXP-AC-1).
   *
   * When the registry advertises exactly one target there is nothing to choose,
   * so it is skipped — the page then behaves precisely as it did before this
   * change for a vector-only deployment.
   *
   * FAILS OPEN. `GET /export/kinds` is still marked a gap in the spec, so a
   * deployment can perfectly well not have it. If it has resolved and offered
   * nothing, this drops straight into the form with no target selected, which
   * `handleSaveProfile` treats exactly as it did before the selector existed
   * (`type=Export`, the vector config). A registry outage must not take the
   * Qdrant path down with it (EXP-AC-3).
   */
  const handleCreateProfile = () => {
    resetForms();
    setIsEditing(false);

    if (exportKinds.length === 1) {
      setSelectedKind(exportKinds[0]);
      setCurrentView('new');
      return;
    }

    if (!kindsLoading && exportKinds.length === 0) {
      setSelectedKind(null);
      setCurrentView('new');
      return;
    }

    setSelectedKind(null);
    setCurrentView('select-target');
  };

  /** Pick a target and drop into its form. */
  const handleSelectKind = (kind: ExportKind) => {
    resetForms();
    setSelectedKind(kind);
    setIsEditing(false);
    setCurrentView('new');
  };

  const handleOpenProfile = async (profile: ExportProfile) => {
    try {
      console.log('🔄 Loading export profile config for:', profile.name);
      // Load under the profile's own target. Falls back to `Export` so a row
      // opened before the registry resolves behaves exactly as it always did.
      const profileType = profile.profile_type || 'Export';
      const kind = kindForProfileType(profileType);
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.GET_CONFIG}?name=${encodeURIComponent(profile.name)}&type=${encodeURIComponent(profileType)}`);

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

        setSelectedKind(kind ?? null);

        // Descriptor-driven target (graph): the saved config IS the form's value
        // map, so it hydrates directly — no per-field mapping to maintain.
        if (kind && kind.family !== 'vector') {
          setFormData((prev) => ({
            ...prev,
            name: profile.name,
            description: profile.description || '',
          }));
          setOriginalFormData(null);
          setTargetValues((profileConfig.config ?? {}) as Record<string, unknown>);
          setIsEditing(true);
          setCurrentView('new');
          setNameError("");
          saveErrors.clear();
          return;
        }

        // All config-shape knowledge (including the legacy camelCase spellings)
        // now lives in ./headless/exportConfigMapping.ts, so the aliases can be
        // deleted in one place once the backend has normalised its field names.
        const { values: loadedData, scopeFields: loadedScopeFields, extraConfig } =
          readExportConfig(profile.name, profile.description || "", profileConfig.config);

        setScopeFields(loadedScopeFields);
        setScopeFieldErrors(loadedScopeFields.map(() => ""));
        setFormData(loadedData);
        setOriginalFormData(loadedData);
        setSchemaValues(extraConfig);
        setIsEditing(true);
        setCurrentView('new');
        setNameError("");
        setVectorTableError("");
        setChunkTableError("");
        saveErrors.clear();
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
      console.log('🗑️ Deleting export profile:', profileName);
      // Delete under the row's own target, so a graph profile is not looked up
      // as a vector one. Defaults to `Export` exactly as before.
      const deleteType =
        savedProfiles.find((p) => String(p.id) === String(profileId))?.profile_type || 'Export';
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.DELETE}?name=${encodeURIComponent(profileName)}&type=${encodeURIComponent(deleteType)}`);
      const response = await fetch(deleteUrl, { method: "DELETE", credentials: 'include' });

      // Guard non-JSON or error responses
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

      console.log('✅ Export profile deleted successfully');
      toast({ title: "Success", description: "Export profile deleted successfully", duration: 3000 });
      setProfileToDelete(null);
      queryClient.invalidateQueries({ queryKey: ["/api/export-profiles/list"] });
    } catch (error) {
      console.error('❌ Error deleting export profile:', error);
      toast({
        title: "Error",
        description: "Failed to delete export profile",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsDeleting(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    // Drop the previous attempt's backend messages so a corrected input never
    // keeps showing a stale error.
    saveErrors.clear();

    if (!formData.name.trim()) {
      toast({
        title: "Validation Error",
        description: "Profile name is required",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    // Name formats are checked on save/blur, not per keystroke. The profile
    // name uses the display-name rule and is locked while editing; table and
    // scope-field names are DB identifiers and stay editable, so always checked.
    const profileNameError = isEditing ? "" : validateProfileName(formData.name);
    const vectorError = validateDbName(formData.vectorDatabaseTable);
    const chunkError = formData.useDifferentDatabase ? validateDbName(formData.chunkDatabaseTable) : "";
    const scopeErrors = scopeFields.map((field) => validateDbName(field.name));
    setNameError(profileNameError);
    setVectorTableError(vectorError);
    setChunkTableError(chunkError);
    setScopeFieldErrors(scopeErrors);
    if (profileNameError || vectorError || chunkError || scopeErrors.some(Boolean)) {
      revealFieldErrors();
      return;
    }

    setIsSaving(true);

    try {
      // Check if profile exists (only for new profiles)
      if (!isEditing) {
        const checkUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.EXPORT_PROFILES.EXISTS}?name=${encodeURIComponent(formData.name)}&type=${encodeURIComponent(selectedKind?.profile_type || 'Export')}`);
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

      // The target decides both where the profile is saved and which config is
      // sent. `Export` remains the default so the vector path is byte-identical
      // to before this change (EXP-AC-3).
      const saveType = selectedKind?.profile_type || 'Export';
      const isDescriptorTarget = Boolean(selectedKind) && selectedKind!.family !== 'vector';

      const profileData = {
        name: formData.name,
        type: saveType,
        config: isDescriptorTarget ? pruneKgExportValues(targetValues) : exportConfig,
        description: formData.description,
      };

      console.log(`${isEditing ? '🔄 Updating' : '➕ Creating'} export profile:`, profileData);
      console.log('📤 Config being sent to API:', JSON.stringify(profileData.config, null, 2));
      console.log('📋 Full payload:', JSON.stringify(profileData, null, 2));

      let response;
      if (isEditing) {
        const updateUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EXPORT_PROFILES.UPDATE);
        console.log('🔄 Updating export profile via:', updateUrl);
        response = await fetch(updateUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(profileData),
        });
      } else {
        const addUrl = buildApiUrl(API_CONFIG.ENDPOINTS.EXPORT_PROFILES.ADD);
        console.log('➕ Creating export profile via:', addUrl);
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
        // Route the backend's field-addressed messages (HTTP 422) to the inputs
        // they name. Wording is the backend's; we never rewrite it.
        const message = await saveErrors.captureFromResponse(
          response,
          `Failed to ${isEditing ? 'update' : 'save'} export profile: ${response.status}`,
        );
        console.error('❌ API Error:', response.status, message);
        throw new Error(message);
      }

      // Guard JSON parse — backend may return non-JSON on success
      let result;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        result = await response.json();
      } else {
        result = await response.text();
      }
      console.log('✅ Export profile saved successfully:', result);

      toast({
        title: "Success",
        description: `Export profile ${isEditing ? 'updated' : 'saved'} successfully`,
        duration: 3000,
      });
      
      saveErrors.clear();
      setSchemaValues({});
      setOriginalFormData(null);
      setScopeFields([]);
      setScopeFieldErrors([]);
      setCurrentView('landing');
      queryClient.invalidateQueries({ queryKey: ["/api/export-profiles/list"] });
    } catch (error) {
      console.error('❌ Error saving export profile:', error);
      toast({
        title: "Error",
        description:
          error instanceof Error && error.message
            ? error.message
            : `Failed to ${isEditing ? 'update' : 'save'} export profile`,
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const expDt = useDataTable(10);
  const hasSearch = expDt.state.globalSearch.trim().length > 0;

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleExpSort(key as ExportSortField);
    expDt.setSort(key, dir);
  }, [handleExpSort, expDt.setSort]);

  const hasActiveExpFilter = expDt.state.globalSearch || expDt.state.columnFilters.length > 0;

  const getExpFieldValue = (item: ExportProfile, key: string): string => {
    switch (key) {
      case "name": return item.name ?? "";
      case "description": return item.description ?? "";
      case "type": return item.type ?? "";
      case "created_by_name": return item.created_by_name ?? "";
      case "updated_by_name": return item.updated_by_name ?? "";
      default: return "";
    }
  };

  const sortedExpProfiles = useMemo(() =>
    [...savedProfiles].sort((a, b) => {
      let cmp = 0;
      if (expSortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (expSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (expSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (expSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (expSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (expSortField === 'created') cmp = new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime();
      else cmp = new Date(a.updatedAt || a.updated_at || a.createdAt || a.created_at || 0).getTime() - new Date(b.updatedAt || b.updated_at || b.createdAt || b.created_at || 0).getTime();
      return expSortDir === 'asc' ? cmp : -cmp;
    })
  , [savedProfiles, expSortField, expSortDir]);

  const filteredProfiles = useMemo(() =>
    applyDataTableFilters(sortedExpProfiles, expDt.state, EXP_COLUMNS, getExpFieldValue)
  , [sortedExpProfiles, expDt.state]);

  const pagedExpProfiles = useMemo(() =>
    paginateData(filteredProfiles, expDt.state.page, expDt.state.pageSize)
  , [filteredProfiles, expDt.state.page, expDt.state.pageSize]);

  const getExpUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedExpProfiles.forEach((p) => { const v = getExpFieldValue(p, col); if (v) vals.add(v); });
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

  // ───────────────────────────────────────────────────────────────────────────
  // Target selector (EXP-AC-1) — the kind-first step
  //
  // Every target and every label here comes from `GET /export/kinds`. There is
  // no hardcoded store: a new store, or an entire new family, appears with no
  // frontend change.
  // ───────────────────────────────────────────────────────────────────────────
  if (currentView === 'select-target') {
    return (
      <div className="p-4 space-y-4">
        {capabilitiesError && (
          <DatabaseErrorBanner error={capabilitiesError} onRetry={refetchCapabilities} />
        )}

        <div className="flex items-center space-x-4">
          <Button
            variant="outline"
            onClick={() => setCurrentView('landing')}
            data-testid="button-back-to-export-from-target"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Export Profiles
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Select Export Target</h1>
            <p className="text-sm text-muted-foreground">
              Choose where this profile exports to
            </p>
          </div>
        </div>

        <Card>
          <CardContent className="p-6">
            {kindsLoading ? (
              <div className="text-center py-12">
                <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
                <p className="text-muted-foreground">Loading export targets...</p>
              </div>
            ) : kindGroups.length === 0 ? (
              <div className="text-center py-12">
                <AlertCircle className="w-12 h-12 mx-auto mb-4 text-destructive opacity-70" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  No export targets available
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  The export kinds registry returned nothing. You can still create a profile on
                  the standard export form.
                </p>
                {/* The same fail-open path `handleCreateProfile` takes when the
                    registry has already resolved empty. Reachable when it
                    resolves empty AFTER the selector has been opened. */}
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedKind(null);
                    setCurrentView('new');
                  }}
                  data-testid="button-export-target-fallback"
                >
                  Continue to the export form
                </Button>
              </div>
            ) : (
              <div className="space-y-6">
                {kindGroups.map((group) => (
                  <div key={group.family}>
                    <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                      {group.family_label}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {group.kinds.map((kind) => (
                        <Card
                          key={`${kind.family}-${kind.store}`}
                          className="cursor-pointer transition-all hover:shadow-md hover:border-blue-300"
                          onClick={() => handleSelectKind(kind)}
                          data-testid={`export-target-${kind.profile_type}`}
                        >
                          <CardContent className="p-4">
                            <div className="flex items-center space-x-3">
                              <div className="p-2 bg-muted rounded-lg">
                                <Database className="w-5 h-5 text-muted-foreground" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium truncate">{kind.store_label}</p>
                                <p className="text-xs text-muted-foreground truncate">
                                  {kind.family_label}
                                </p>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Descriptor-driven target form (today: graph / Neo4j)
  //
  // Rendered entirely from `GET /kg-export/strategy-catalog` — no field code.
  // ───────────────────────────────────────────────────────────────────────────
  if (currentView === 'new' && selectedKind && selectedKind.family !== 'vector') {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center space-x-4">
          <Button
            variant="outline"
            onClick={() => {
              setCurrentView('landing');
              setIsEditing(false);
              setSelectedKind(null);
              setTargetValues({});
              saveErrors.clear();
            }}
            data-testid="button-back-to-export"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Export Profiles
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {isEditing ? 'Edit Export Profile' : 'Create Export Profile'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {selectedKind.family_label} → {selectedKind.store_label}
            </p>
          </div>
        </div>

        <div className="w-full">
          <form onSubmit={handleSaveProfile} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Export Configuration
                </CardTitle>
                <CardDescription>Set up your export parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Backend validation messages not attached to a specific field.
                    Rendered verbatim — the frontend writes no validation copy. */}
                {saveErrors.errors.formLevel.length > 0 && (
                  <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
                    {saveErrors.errors.formLevel.map((err, i) => (
                      <p key={i} className="text-sm text-destructive">{err.message}</p>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center gap-1">
                    <Label htmlFor="profileName">Name</Label>
                    <ProfileNameHelpTooltip />
                  </div>
                  <FieldErrorPopover error={nameError}>
                    <Input
                      id="profileName"
                      value={formData.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, name: val });
                        setNameError("");
                      }}
                      onBlur={(e) => setNameError(validateProfileName(e.target.value))}
                      placeholder="Enter profile name"
                      required
                      disabled={isEditing}
                    />
                  </FieldErrorPopover>
                </div>

                <div className="space-y-3">
                  <Label htmlFor="profileDescription">Description</Label>
                  <Input
                    id="profileDescription"
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Enter profile description"
                  />
                </div>

                {kgCatalogLoading ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading target configuration...
                  </div>
                ) : (
                  <ProfileFormRenderer
                    inputFields={kgInputFields}
                    values={targetValues}
                    onChange={setTargetValues}
                    errors={saveErrors.errors}
                    disabled={isSaving}
                  />
                )}
              </CardContent>
            </Card>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCurrentView('landing');
                  setIsEditing(false);
                  setSelectedKind(null);
                  setTargetValues({});
                  saveErrors.clear();
                }}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || !formData.name.trim()}>
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    {isEditing ? 'Save Changes' : 'Create Profile'}
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // New Profile Form View
  if (currentView === 'new') {
    return (
      <div className="p-4 space-y-4">
        {/* DB Error Banner */}
        {capabilitiesError && (
          <DatabaseErrorBanner error={capabilitiesError} onRetry={refetchCapabilities} />
        )}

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
                setScopeFields(defaultScopeFields);
                setScopeFieldErrors(defaultScopeFields.map(() => ""));
              }
            }}
            data-testid="button-back-to-export"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Export Profiles
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {isEditing ? "Edit Export Profile" : "Create Export Profile"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEditing ? "Modify your export configuration and settings" : "Configure your data export settings and vector database parameters"}
            </p>
          </div>
        </div>

        {/* Full Width Form Container */}
        <div className="w-full">
          <form onSubmit={handleSaveProfile} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Export Configuration
                </CardTitle>
                <CardDescription>Set up your export parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Backend validation messages not attached to a specific field.
                    Rendered verbatim — the frontend writes no validation copy. */}
                {saveErrors.errors.formLevel.length > 0 && (
                  <div className="rounded-md border border-destructive bg-destructive/5 p-3 space-y-1">
                    {saveErrors.errors.formLevel.map((err, i) => (
                      <p key={i} className="text-sm text-destructive">{err.message}</p>
                    ))}
                  </div>
                )}

                {/* 1. Name */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1">
                    <Label htmlFor="profileName">Name</Label>
                    <ProfileNameHelpTooltip />
                  </div>
                  <FieldErrorPopover error={nameError}>
                    <Input
                      id="profileName"
                      value={formData.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, name: val });
                        setNameError("");
                      }}
                      onBlur={(e) => setNameError(validateProfileName(e.target.value))}
                      placeholder="Enter profile name"
                      required
                      disabled={isEditing}
                    />
                  </FieldErrorPopover>
                </div>

                {/* 2. Description */}
                <div className="space-y-3">
                  <Label htmlFor="profileDescription">Description</Label>
                  <Input
                    id="profileDescription"
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Enter profile description"
                  />
                </div>

                {/* 3. Vector Database Connection Profile (category: vector_store) */}
                <div className="space-y-3">
                  <Label htmlFor="vectorDatabaseConnectionProfile">Vector Database Connection Profile</Label>
                  {/* Shared picker (FE-3) — replaces this page's own copy of the
                      listConnectionProfiles fetch + dropdown. */}
                  <ConnectionProfileSelect
                    id="vectorDatabaseConnectionProfile"
                    category="vector_store"
                    value={formData.vectorDatabaseConnectionProfile}
                    onChange={(value) =>
                      setFormData((prev) => ({ ...prev, vectorDatabaseConnectionProfile: value }))
                    }
                    onProfileSelected={(profile) =>
                      setFormData((prev) => ({ ...prev, vectorDatabaseType: profile?.connection_type || "" }))
                    }
                    invalid={errorsForField(saveErrors.errors, 'vectordatabase_connectionname').length > 0}
                  />
                  {errorsForField(saveErrors.errors, 'vectordatabase_connectionname').map((err, i) => (
                    <p key={i} className="text-xs text-destructive">{err.message}</p>
                  ))}
                </div>

                {/* 4. Vector Database Type (auto-populated from connection profile, read-only) */}
                <div className="space-y-3">
                  <Label htmlFor="vectorDatabaseType">Vector Database Type</Label>
                  <Input
                    id="vectorDatabaseType"
                    value={formData.vectorDatabaseType}
                    placeholder="Auto-populated from connection profile"
                    readOnly
                    disabled
                    className="bg-muted"
                  />
                </div>

                {/* 5. Vector Database Table Name */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1">
                    <Label htmlFor="vectorDatabaseTable">Vector Database Table Name</Label>
                    <DbNameHelpTooltip />
                  </div>
                  <FieldErrorPopover error={vectorTableError}>
                    <Input
                      id="vectorDatabaseTable"
                      type="text"
                      value={formData.vectorDatabaseTable}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({ ...formData, vectorDatabaseTable: val });
                        setVectorTableError("");
                      }}
                      onBlur={(e) => setVectorTableError(validateDbName(e.target.value))}
                      placeholder="Enter vector database table name"
                      required
                    />
                  </FieldErrorPopover>
                  {/* Qdrant collection-name rule lives on the backend; its 422
                      message lands here. See VALIDATION-TRACKING.md §3.2. */}
                  {errorsForField(saveErrors.errors, 'vectordatabasetable').map((err, i) => (
                    <p key={i} className="text-xs text-destructive">{err.message}</p>
                  ))}
                </div>

                {/* 5b. How the vector collection is built — served by the export
                    capability schema (Index Type, Compression, distance metric).
                    Rendered here, with the vector-database fields they belong to,
                    rather than in a separate card further down the page.
                    Renders nothing if the backend serves nothing.
                    Implementation: ./headless/ExportSchemaFields.tsx */}
                <ExportSchemaFields
                  values={schemaValues}
                  onChange={setSchemaValues}
                  errors={saveErrors.errors}
                  disabled={isSaving}
                />

                {/* 6. Use separate chunk store (checkbox) */}
                <div className="flex items-center space-x-2 mb-2">
                  <Checkbox
                    id="useDifferentDatabase"
                    checked={formData.useDifferentDatabase}
                    onCheckedChange={(checked) => setFormData({ ...formData, useDifferentDatabase: !!checked })}
                  />
                  <Label htmlFor="useDifferentDatabase" className="text-sm font-normal cursor-pointer">
                    Use separate chunk store
                  </Label>
                </div>

                {/* Chunk Database fields, only if checked */}
                {formData.useDifferentDatabase && (
                  <div className="space-y-6 border rounded-lg p-4 bg-muted/30">
                    {/* 7. Chunk Database Connection Profile (category: chunk_store) */}
                    <div className="space-y-3">
                      <Label htmlFor="chunkDatabaseConnectionProfile">Chunk Database Connection Profile</Label>
                      {/* Shared picker (FE-3) — same component as above, only the
                          category differs. */}
                      <ConnectionProfileSelect
                        id="chunkDatabaseConnectionProfile"
                        category="chunk_store"
                        value={formData.chunkDatabaseConnectionProfile}
                        onChange={(value) =>
                          setFormData((prev) => ({ ...prev, chunkDatabaseConnectionProfile: value }))
                        }
                        onProfileSelected={(profile) =>
                          setFormData((prev) => ({ ...prev, chunkDatabaseType: profile?.connection_type || "" }))
                        }
                        invalid={errorsForField(saveErrors.errors, 'chunkdatabase_connectionname').length > 0}
                      />
                      {errorsForField(saveErrors.errors, 'chunkdatabase_connectionname').map((err, i) => (
                        <p key={i} className="text-xs text-destructive">{err.message}</p>
                      ))}
                    </div>

                    {/* 8. Chunk Database Type (auto-populated from connection profile, read-only) */}
                    <div className="space-y-3">
                      <Label htmlFor="chunkDatabaseType">Chunk Database Type</Label>
                      <Input
                        id="chunkDatabaseType"
                        value={formData.chunkDatabaseType}
                        placeholder="Auto-populated from connection profile"
                        readOnly
                        disabled
                        className="bg-muted"
                      />
                    </div>

                    {/* 9. Chunk Database Table Name */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-1">
                        <Label htmlFor="chunkDatabaseTable">Chunk Database Table Name</Label>
                        <DbNameHelpTooltip />
                      </div>
                      <FieldErrorPopover error={chunkTableError}>
                        <Input
                          id="chunkDatabaseTable"
                          type="text"
                          value={formData.chunkDatabaseTable}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormData({ ...formData, chunkDatabaseTable: val });
                            setChunkTableError("");
                          }}
                          onBlur={(e) => setChunkTableError(validateDbName(e.target.value))}
                          placeholder="Enter chunk database table name"
                          required
                        />
                      </FieldErrorPopover>
                      {/* Postgres identifier rule lives on the backend — a
                          different rule from the vector collection above.
                          See VALIDATION-TRACKING.md §3.3. */}
                      {errorsForField(saveErrors.errors, 'chunkdatabasetable').map((err, i) => (
                        <p key={i} className="text-xs text-destructive">{err.message}</p>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-6 border rounded-lg p-4 bg-muted/30">
                Declared scope fields
                    <div className="text-sm text-muted-foreground">
                       Define which metadata fields export should materialize as structured columns so Search APIs can use them as governed scope dimensions. 
                    </div>
                    <div className="space-y-6 border border-blue-200 rounded-lg p-4 bg-blue-50">
                    <div className="text-blue-700 font-bold">What “scope” means here</div>
                    <div>In an export profile, a scope field means <strong>“materialize and expose this field for later API scoping”</strong>. It does <strong>not</strong> decide whether the field is <strong>optional</strong>,<strong>required</strong>, or <strong>fixed</strong>.</div>
                    <div>
                      Those runtime rules are configured when creating the Search API. This page only declares which fields are available to be used there.
                    </div>
                    </div>
                     <div className="border rounded-lg overflow-hidden">

                      <div className="grid grid-cols-3 gap-4 p-4 border-b font-semibold bg-white">
                        <div>NAME</div>
                        <div>SOURCE</div>
                        <div></div>
                      </div>

                      {scopeFields.length === 0 && (
                        <p className="text-xs text-muted-foreground p-4">
                          No scope fields declared. Add one for each metadata field the Search API should be able to filter on.
                        </p>
                      )}

                      {scopeFields.map((field, index) => (
                        <div
                          key={index}
                          className="grid grid-cols-3 gap-4 p-4 border-b items-start"
                        >

                          <div className="space-y-2">
                            <FieldErrorPopover error={scopeFieldErrors[index]}>
                              <Input
                                placeholder="department"
                                value={field.name}
                                onChange={(e) => updateScopeFieldName(index, e.target.value)}
                                onBlur={(e) => {
                                  const error = validateDbName(e.target.value);
                                  setScopeFieldErrors((prev) => prev.map((prevError, i) => i === index ? error : prevError));
                                }}
                              />
                            </FieldErrorPopover>

                          </div>

                          <Select
                            value={field.source}
                            onValueChange={(v) => updateField(index, "source", v)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="document metadata">document metadata</SelectItem>
                              <SelectItem value="chunk metadata">chunk metadata</SelectItem>
                            </SelectContent>
                          </Select>

                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => removeRow(index)}
                          >
                            Remove
                          </Button>

                        </div>
                      ))}

                    </div>
                    <div className="text-sm text-muted-foreground">
                      Optional / required / fixed is intentionally not configured here. Declare the field once in the export profile, then choose its API behavior on the Create Search page.                  
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={addRow}
                    >
                      Add field
                    </Button>
                </div>
                {/* <div className="space-y-3">
                      <Label htmlFor="config">Config (JSON)</Label>
                      <textarea
                        id="config"
                        spellCheck={false}
                        value={configJson}
                        readOnly
                        className="w-full h-48 overflow-auto font-mono text-sm rounded-md border border-input bg-background px-3 py-2 ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-y"
                      />
                      <p className="text-sm text-muted-foreground">
                        vectordatabase_connectionname must match a connection profile name.
                      </p>
                </div> */}
              </CardContent>
            </Card>

            {/* The schema-served export fields now render inline with the
                vector-database fields above (see "5b."), not as a separate card. */}

            <div className="flex justify-end space-x-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (originalFormData && JSON.stringify(formData) !== JSON.stringify(originalFormData)) {
                    setShowUnsavedDialog(true);
                  } else {
                    setCurrentView('landing');
                    setOriginalFormData(null);
                  }
                  setScopeFields(defaultScopeFields);
                  setScopeFieldErrors(defaultScopeFields.map(() => ""));
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={
                isSaving ||
                !formData.name.trim() ||
                !formData.vectorDatabaseTable ||
                (formData.useDifferentDatabase && !formData.chunkDatabaseTable)
              }>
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
            ...(formData.vectorDatabaseConnectionProfile !== (originalFormData?.vectorDatabaseConnectionProfile || "") ? ["Vector database connection profile"] : []),
            ...(formData.vectorDatabaseType !== (originalFormData?.vectorDatabaseType || "") ? ["Vector database type"] : []),
            ...(formData.vectorDatabaseTable !== (originalFormData?.vectorDatabaseTable || "") ? ["Vector database table"] : [])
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
    console.error('Error fetching export profiles:', error);
    return (
      <div className="p-4">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertCircle className="w-12 h-12 text-destructive mb-4" />
            <p className="text-lg font-medium mb-2">Failed to load export profiles</p>
            <p className="text-muted-foreground mb-4 text-center">
              Unable to connect to export service. Please check if the export service is running at {API_CONFIG.BASE_URL}.
            </p>
            <Button onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/export-profiles/list"] })}>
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
      {/* DB Error Banner */}
      {capabilitiesError && (
        <DatabaseErrorBanner error={capabilitiesError} onRetry={refetchCapabilities} />
      )}
      
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
          <p className="text-sm text-muted-foreground">
            Manage your export model configurations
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
              <p className="text-muted-foreground">Loading export profiles...</p>
            </div>
          ) : error ? (
            <div className="text-center py-12">
              <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-red-600" />
              </div>
              <p className="text-lg font-medium text-red-600 mb-2">Failed to load profiles</p>
              <p className="text-sm text-muted-foreground mb-6">
                Unable to connect to export service. Please try again.
              </p>
              <Button onClick={() => window.location.reload()} variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Retry
              </Button>
            </div>
          ) : !hasProfiles ? (
            <div className="text-center py-12">
              <Database className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium text-muted-foreground mb-2">
                No Export Profiles Configured
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Configure your first export profile to enable vector database export
              </p>
                <Button onClick={handleCreateProfile}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Profile
                </Button>
            </div>
          ) : viewMode === 'cards' ? (
            <>
            <DataTableToolbar
              state={expDt.state}
              columns={EXP_COLUMNS}
              onGlobalSearchChange={expDt.setGlobalSearch}
              onGlobalConditionChange={expDt.setGlobalCondition}
              onColumnFilterChange={expDt.setColumnFilter}
              onColumnFilterRemove={expDt.removeColumnFilter}
              onClearAll={expDt.clearAllFilters}
              getUniqueValues={getExpUniqueValues}
              totalFiltered={filteredProfiles.length}
              totalAll={sortedExpProfiles.length}
              searchPlaceholder="Search profiles..."
            />
            {pagedExpProfiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                <Search className="w-12 h-12 mb-4 opacity-50" />
                <p className="text-lg font-medium mb-2">
                  No profiles match your filters.
                </p>
              </div>
            ) : (
              <div className="grid pt-2 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {pagedExpProfiles.map((profile) => (
                  <Card key={profile.id} className="transition-all hover:shadow-md cursor-pointer" onClick={() => handleOpenProfile(profile)}>
                    <CardHeader className="pb-3">
                      <div className="flex items-center space-x-3">
                        <div className="p-2 bg-muted rounded-lg">
                          <Database className="w-5 h-5 text-muted-foreground" />
                        </div>
                        <div className="flex-1">
                          <CardTitle className="text-base">{profile.name}</CardTitle>
                          <CardDescription>
                          Export Profile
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
                        {(profile.config.vectorDatabaseType || profile.config.vectordatabase) && <div>Vector DB Type: {profile.config.vectorDatabaseType || profile.config.vectordatabase}</div>}
                        <div>Table: {profile.config.vectorDatabaseTable || profile.config.vectordatabasetable}</div>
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
              state={expDt.state}
              columns={EXP_COLUMNS}
              onGlobalSearchChange={expDt.setGlobalSearch}
              onGlobalConditionChange={expDt.setGlobalCondition}
              onColumnFilterChange={expDt.setColumnFilter}
              onColumnFilterRemove={expDt.removeColumnFilter}
              onClearAll={expDt.clearAllFilters}
              getUniqueValues={getExpUniqueValues}
              totalFiltered={filteredProfiles.length}
              totalAll={sortedExpProfiles.length}
              searchPlaceholder="Search profiles..."
            />
            {pagedExpProfiles.length === 0 ? (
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
                      {!expDt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={150} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={expDt.state} columns={EXP_COLUMNS} onSort={handleColumnSort} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} getUniqueValues={getExpUniqueValues} />}><ExpSortHeader label="Name" field="name" sortField={expSortField} sortDir={expSortDir} onSort={handleExpSort} /></ResizableTableHead>}
                  {!expDt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize('type', w)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={expDt.state} columns={EXP_COLUMNS} onSort={handleColumnSort} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} getUniqueValues={getExpUniqueValues} />}><ExpSortHeader label="Description" field="description" sortField={expSortField} sortDir={expSortDir} onSort={handleExpSort} /></ResizableTableHead>}
                  {!expDt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize('type', w)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={expDt.state} columns={EXP_COLUMNS} onSort={handleColumnSort} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} getUniqueValues={getExpUniqueValues} />}><ExpSortHeader label="Type" field="type" sortField={expSortField} sortDir={expSortDir} onSort={handleExpSort} /></ResizableTableHead>}
                  {!expDt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize('created', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={expDt.state} columns={EXP_COLUMNS} onSort={handleColumnSort} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} filterable={false} />}><ExpSortHeader label="Creation Date" field="created" sortField={expSortField} sortDir={expSortDir} onSort={handleExpSort} /></ResizableTableHead>}
                  <ActorAttributionHeader column="created_by_name" controls={{ state: expDt.state, columns: EXP_COLUMNS, onSort: handleColumnSort, onFilterChange: expDt.setColumnFilter, onFilterRemove: expDt.removeColumnFilter, onToggleHidden: expDt.toggleHiddenColumn, onShowAll: expDt.showAllColumns, getUniqueValues: getExpUniqueValues }} />
                  {!expDt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(w) => handleColumnResize('updated', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={expDt.state} columns={EXP_COLUMNS} onSort={handleColumnSort} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} filterable={false} />}><ExpSortHeader label="Modified date" field="updated" sortField={expSortField} sortDir={expSortDir} onSort={handleExpSort} /></ResizableTableHead>}
                  <ActorAttributionHeader column="updated_by_name" controls={{ state: expDt.state, columns: EXP_COLUMNS, onSort: handleColumnSort, onFilterChange: expDt.setColumnFilter, onFilterRemove: expDt.removeColumnFilter, onToggleHidden: expDt.toggleHiddenColumn, onShowAll: expDt.showAllColumns, getUniqueValues: getExpUniqueValues }} />
                  <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize('action', w)} minWidth={180} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={expDt.state} columns={EXP_COLUMNS} onFilterChange={expDt.setColumnFilter} onFilterRemove={expDt.removeColumnFilter} onToggleHidden={expDt.toggleHiddenColumn} onShowAll={expDt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedExpProfiles.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No profiles match the current filters.</TableCell></TableRow>
                ) : pagedExpProfiles.map((profile) => (
                  <TableRow key={profile.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenProfile(profile)}>
                    {!expDt.state.hiddenColumns.includes('name') && <TableCell><div className="flex space-x-3"><div className="p-1.5 bg-muted rounded"><FileText className="w-4 h-4 text-muted-foreground" /></div><div><p className="font-medium">{profile.name}</p></div></div></TableCell>}
                    {!expDt.state.hiddenColumns.includes('description') && <TableCell><p className="text-sm">{profile.description || '-'}</p></TableCell>}
                    {!expDt.state.hiddenColumns.includes('type') && <TableCell><p className="text-sm">{profile.type || ''}</p></TableCell>}
                    {!expDt.state.hiddenColumns.includes('created') && <TableCell><span className="text-sm text-muted-foreground">{(profile.createdAt || profile.created_at) ? new Date(profile.createdAt || profile.created_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="created_by_name" actorId={profile.created_by} actorName={profile.created_by_name} hiddenColumns={expDt.state.hiddenColumns} />
                    {!expDt.state.hiddenColumns.includes('updated') && <TableCell><span className="text-sm text-muted-foreground">{(profile.updatedAt || profile.updated_at) ? new Date(profile.updatedAt || profile.updated_at!).toLocaleDateString() : '-'}</span></TableCell>}
                    <ActorAttributionCell column="updated_by_name" actorId={profile.updated_by} actorName={profile.updated_by_name} hiddenColumns={expDt.state.hiddenColumns} />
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
              page={expDt.state.page}
              pageSize={expDt.state.pageSize}
              total={filteredProfiles.length}
              onPageChange={expDt.setPage}
              onPageSizeChange={expDt.setPageSize}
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
        title="Delete Export Profile"
        description="Are you sure you want to delete this export profile? This action cannot be undone."
        itemName={profileToDelete?.name}
        itemLabel="Profile to be deleted:"
        buttonLabel="Delete Profile"
        isDeleting={isDeleting !== null}
      />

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
          ...(formData.vectorDatabaseConnectionProfile !== (originalFormData?.vectorDatabaseConnectionProfile || "") ? ["Vector database connection profile"] : []),
          ...(formData.vectorDatabaseType !== (originalFormData?.vectorDatabaseType || "") ? ["Vector database type"] : []),
          ...(formData.vectorDatabaseTable !== (originalFormData?.vectorDatabaseTable || "") ? ["Vector database table"] : [])
        ]}
        isSaving={isSaving}
        isUpdating={isEditing}
        isEditMode={isEditing}
      />
    </div>
  );
}

// The page-local VectorConnectionProfileSelect / ChunkConnectionProfileSelect
// components were deleted here: both are now the single shared
// <ConnectionProfileSelect category=...> from @/components/profile-form (FE-3).
