import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActorAttributionCell, ActorAttributionHeader } from "@/components/ActorAttributionColumns";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { DeleteConfirmationDialog } from "@/components/ConfirmationDialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { featureFlags, isConnectorVisible } from "@/lib/featureFlags";
// Headless profile work lives in ./headless/ rather than in this already-long file.
import { useCapabilities } from "@/contexts/CapabilitiesContext";
import { useProfileSaveErrors } from "@/components/profile-form";
import { errorsForField } from "@/lib/profileErrors";
import { useConnectorAvailability } from "./headless/connectorAvailability";
import { ImportSchemaFields } from "./headless/ImportSchemaFields";
import {
  HAND_BUILT_IMPORT_KEYS,
  useIngestSchemaKeys,
  useSecurityVocabulary,
  type ImportSchemaValues,
} from "./headless/importConfigMapping";
import { traceHttp } from "@/lib/headlessTrace";
import { FeatureFlagTooltip, logFeatureFlagDebug } from "@/components/FeatureFlagDebug";
import { API_CONFIG, buildApiUrl, handleApiResponse } from "@/config/api";
import { validateDbName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
import { DbNameHelpTooltip, HelpTooltip } from "@/components/ui/help-tooltip";
import { inferMetadataFields } from "@/lib/metadataInference";
import type { Connector } from "@shared/schema";
import { testFilesApi } from "@/services/testFilesApi";
import {
  Plus,
  Search,
  Database,
  FileText,
  Cloud,
  HardDrive,
  Trash2,
  Upload,
  ArrowLeft,
  Loader2,
  FolderOpen,
  Save,
  Grid3X3,
  List,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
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
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { desc } from "drizzle-orm";

interface ConfigField {
  name: string;
  label: string;
  type: 'text' | 'password' | 'number' | 'textarea' | 'select' | 'switch' | 'slider';
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  default?: any;
}

interface ConnectorType {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: any;
  type: string;
  disabled?: boolean;
  configFields: ConfigField[];
}

interface ConnectorFormData {
  name: string;
  description: string;
  type: string;
  config: Record<string, any>;
  status: string;
}

interface ImportProfileConfig {
  // Identity
  ImportName?: string;
  importname?: string;
  importName?: string;
  description?: string;
  // Import source
  ImportSource?: string;
  // Folder
  FolderUNCPath?: string;
  NumFiles?: number | string;
  CDCEnabled?: boolean;
  IncludeSubfolders?: boolean;
  // S3
  connection_profile_name?: string;
  prefix_override?: string;
  // Metadata
  MetadataEnabled?: boolean;
  MetadataMode?: string;
  MetadataFormat?: string;
  MetadataManifestFile?: string;
  MetadataMatchingKey?: string;
  MetadataFieldMap?: Record<string, { type: string; aliases: string[]; required?: DeclaredRequirement }>;
  // Security — canonical ACL/classification vocabulary. A value is captured
  // only for a key declared here (ingest capability schema, SecurityFieldMap).
  SecurityFieldMap?: Record<string, { aliases: string[]; required?: DeclaredRequirement }>;
  // Adapter selection. `input_adapter` picks the ingest adapter declared by the
  // capability schema; `adapter_config` carries per-adapter overrides.
  input_adapter?: string;
  adapter_config?: Record<string, unknown>;
  // Captured onto every document as path_scoping_enabled. Has no effect on
  // search or export until chunk-table path-prefix scoping ships.
  EnablePathScoping?: boolean;
  [key: string]: any;
}

/** Every declared-field entry carries this flag; absent means `optional`. */
type DeclaredRequirement = 'mandatory' | 'optional';


/**
 * `adapter_config` is a free-form object in the capability schema, so it is
 * edited as raw JSON. Blank means "no overrides" — an empty object, not an
 * error. Returns the parsed value plus an error message when the text is not
 * a JSON object.
 */
function parseAdapterConfig(text: unknown): { value: Record<string, unknown>; error: string | null } {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return { value: {}, error: null };
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { value: {}, error: 'Adapter config must be a JSON object, e.g. {"timeout": 30}' };
    }
    return { value: parsed as Record<string, unknown>, error: null };
  } catch {
    return { value: {}, error: 'Adapter config is not valid JSON' };
  }
}

/**
 * Config keys a saved profile carries that the hand-built form does not own.
 * Round-tripping these keeps a field the backend added — and that
 * `<ImportSchemaFields>` rendered — from being silently dropped on edit.
 */
function residualSchemaValues(config: Record<string, any> | undefined): ImportSchemaValues {
  if (!config) return {};
  const residue: ImportSchemaValues = {};
  for (const [key, value] of Object.entries(config)) {
    if (HAND_BUILT_IMPORT_KEYS.has(key)) continue;
    residue[key] = value;
  }
  return residue;
}

/** Stored `adapter_config` object → the raw JSON shown in the editor. */
function adapterConfigToText(cfg: unknown): string {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return '';
  const entries = Object.keys(cfg as Record<string, unknown>);
  return entries.length === 0 ? '' : JSON.stringify(cfg, null, 2);
}

/** Normalise a stored `required` flag; anything unrecognised means `optional`. */
function requirementOf(meta: unknown): DeclaredRequirement {
  const raw = (meta as { required?: unknown } | null)?.required;
  return raw === 'mandatory' ? 'mandatory' : 'optional';
}

/** Comma-joined aliases for display, from a stored aliases array. */
function aliasesOf(meta: unknown): string {
  const raw = (meta as { aliases?: unknown } | null)?.aliases;
  return Array.isArray(raw) ? raw.join(', ') : '';
}

/** `MetadataFieldMap` object → editor rows. */
function metaRowsFromMap(map: unknown): Array<{ canonicalField: string; aliases: string; type: string; required: DeclaredRequirement }> {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  return Object.entries(map as Record<string, unknown>).map(([canonical, meta]) => ({
    canonicalField: canonical,
    aliases: aliasesOf(meta),
    type: (meta as { type?: string } | null)?.type || 'string',
    required: requirementOf(meta),
  }));
}

/**
 * `SecurityFieldMap` object → editor rows, restricted to the vocabulary the
 * backend currently declares. A key the backend has withdrawn (it dropped
 * `deny_principals`) is discarded rather than rendered as an editable row.
 */
function secRowsFromMap(
  map: unknown,
  vocabulary: ReadonlySet<string>,
): Array<{ canonicalField: string; aliases: string; required: DeclaredRequirement }> {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  return Object.entries(map as Record<string, unknown>)
    .filter(([canonical]) => vocabulary.has(canonical))
    .map(([canonical, meta]) => ({
      canonicalField: canonical,
      aliases: aliasesOf(meta),
      required: requirementOf(meta),
    }));
}

const IMPORT_COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'description', label: 'Description', filterable: true, searchable: true },
  { key: 'type', label: 'Type', filterable: true, searchable: true },
  { key: 'created', label: 'Creation Date', filterable: false, searchable: false },
  { key: 'updated', label: 'Modified date', filterable: false, searchable: false },
  { key: 'created_by_name', label: 'Created by', filterable: true, searchable: true },
  { key: 'updated_by_name', label: 'Modified by', filterable: true, searchable: true },
  { key: 'action', label: 'Actions', filterable: false, searchable: false, hideable: false },
];

type ConnectorSortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type ConnectorSortDir = 'asc' | 'desc';

function ConnectorSortHeader({ label, field, sortField, sortDir, onSort }: {
  label: string;
  field: ConnectorSortField;
  sortField: ConnectorSortField;
  sortDir: ConnectorSortDir;
  onSort: (field: ConnectorSortField) => void;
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

function parseFileTypes(text: string): string[] {
  return text.split(',').map((ext) => ext.trim()).filter(Boolean);
}

// Keeps the raw text the user typed so separators (", ") survive between
// keystrokes; rendering straight from the parsed array stripped a trailing
// comma on every change, which made a second extension impossible to enter.
function AcceptedFileTypesInput({ value, onChange }: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState(() => value.join(', '));

  // Resync when the value changes from outside (profile loaded / form reset).
  useEffect(() => {
    if (parseFileTypes(draft).join(',') !== value.join(',')) {
      setDraft(value.join(', '));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.join(',')]);

  return (
    <Input
      id="accepted-file-types"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseFileTypes(e.target.value));
      }}
      onBlur={() => setDraft(parseFileTypes(draft).join(', '))}
      placeholder=".pdf, .docx"
    />
  );
}

export default function ImportConnectorsPage() {
  const [, setLocation] = useLocation();
  const [currentView, setCurrentView] = useState<'landing' | 'new'>('landing');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedConnectors, setSelectedConnectors] = useState<string[]>([]);
  const [selectedConnectorType, setSelectedConnectorType] = useState<string>("");
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{ id: string; name: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingConnectorId, setEditingConnectorId] = useState<string | null>(null);
  const [originalConnectorName, setOriginalConnectorName] = useState<string | null>(null);
  const [isCountingFiles, setIsCountingFiles] = useState(false);
  const [fileCount, setFileCount] = useState<number | null>(null);
  const [isValidatingPath, setIsValidatingPath] = useState(false);
  const [pathValidation, setPathValidation] = useState<{ accessible: boolean; read: boolean; write: boolean } | null>(null);
  const [pathValidationError, setPathValidationError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>("");
  const [metaDeclaredFields, setMetaDeclaredFields] = useState<Array<{canonicalField: string; aliases: string; type: string; required: DeclaredRequirement}>>([]);
  // SecurityFieldMap rows. Canonical names come from the vocabulary the backend
  // declares — only aliases and the mandatory/optional flag are editable.
  const [secDeclaredFields, setSecDeclaredFields] = useState<Array<{canonicalField: string; aliases: string; required: DeclaredRequirement}>>([]);
  /**
   * UI-only opt-in for the security table. The backend has no matching key —
   * an empty `SecurityFieldMap` already means "capture nothing" — so this is
   * derived from whether the saved profile declared any security key.
   */
  const [securityMappingEnabled, setSecurityMappingEnabled] = useState(false);
  const [metadataErrors, setMetadataErrors] = useState<{manifestFileName?: string; matchingKey?: string}>({});
  const [adapterConfigError, setAdapterConfigError] = useState<string | null>(null);
  /**
   * Values for ingest schema fields the hand-built form does not own. Empty
   * while the backend declares nothing beyond the hand-built set; a field the
   * backend adds lands here and is saved without further code.
   */
  const [schemaValues, setSchemaValues] = useState<ImportSchemaValues>({});

  /**
   * Which fields the ingest capability currently declares. Every hand-built
   * field below is gated on this, so a field the backend withdraws stops being
   * rendered AND stops being saved — no code change, no stale input.
   */
  /**
   * The canonical security vocabulary, read out of the SecurityFieldMap spec
   * the backend serves. Empty when it declares none — the section then renders
   * nothing rather than offering a remembered list.
   */
  const securityVocabulary = useSecurityVocabulary();
  const securityKeySet = useMemo(
    () => new Set(securityVocabulary.keys),
    [securityVocabulary],
  );

  const schemaKeys = useIngestSchemaKeys();
  /**
   * An empty set means capabilities have not loaded (or the fetch failed) — not
   * that the backend declares nothing. Treat every field as present in that
   * case, so a capabilities outage degrades to the previous behaviour instead of
   * blanking the form and saving an empty config.
   */
  const hasField = useCallback(
    (key: string) => schemaKeys.size === 0 || schemaKeys.has(key),
    [schemaKeys],
  );
  const metaSampleFileRef = useRef<HTMLInputElement>(null);

  function handleMetaSampleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const raw = JSON.parse(ev.target?.result as string);
        const inferred = inferMetadataFields(raw);
        if (inferred.length === 0) {
          toast({ title: 'No fields found', description: 'Check the JSON format and try again.', variant: 'destructive', duration: 3000 });
          return;
        }
        // `inferMetadataFields` predates the required flag; the schema's own
        // default for an undeclared flag is `optional`.
        setMetaDeclaredFields(inferred.map(f => ({ ...f, required: 'optional' as DeclaredRequirement })));
        toast({ title: `${inferred.length} field(s) inferred`, description: 'Review and adjust before saving.', duration: 3000 });
      } catch {
        toast({ title: 'Invalid JSON', description: 'Could not parse the uploaded file.', variant: 'destructive', duration: 3000 });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  // Column widths state for resizable columns
  const [columnWidths, setColumnWidths] = useState({
    name: 145,
    description: 105,
    type: 60,
    created: 75,
    updated: 75,
    action: 90,
  });

  const handleColumnResize = useCallback((column: keyof typeof columnWidths, width: number) => {
    setColumnWidths(prev => ({ ...prev, [column]: width }));
  }, []);

  const [connSortField, setConnSortField] = useState<ConnectorSortField>('updated');
  const [connSortDir, setConnSortDir] = useState<ConnectorSortDir>('desc');

  const handleConnSort = useCallback((field: ConnectorSortField) => {
    if (connSortField === field) setConnSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setConnSortField(field); setConnSortDir('desc'); }
  }, [connSortField]);

  // Connector configuration form state
  const [connectorFormData, setConnectorFormData] = useState<ConnectorFormData>({
    name: "",
    description: "",
    type: "",
    config: {},
    status: "inactive",
  });

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Log feature flag debug info
  useEffect(() => {
    logFeatureFlagDebug();
  }, []);

  // Fetch saved import profiles via proxy
  const { data: savedConnectors = [], isLoading, error } = useQuery<any[]>({
    queryKey: ["/api/import-profiles"],
    queryFn: async () => {
      try {
        const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.LIST}?type=import`);
        console.log(' Fetching import profiles from:', url);
        
        const response = await fetch(url, {
          credentials: 'include',
        });
        
        if (!response.ok) {
          console.warn(` Import profiles fetch failed: ${response.status} - returning empty array`);
          return [];
        }
        
        const data = await response.json();
        console.log(' Import profiles response:', data);
        
        // Handle both array and {profiles: [...]} response formats
        const profilesArray = Array.isArray(data) ? data : (data.profiles || []);
        
        // Transform profiles to connector-like format
        if (Array.isArray(profilesArray)) {
          return profilesArray.map(profile => {
            console.log(' Transforming profile:', profile);
            
            // Parse config if it's a string, otherwise use as-is
            let config: ImportProfileConfig = {};
            if (profile.config) {
              if (typeof profile.config === 'string') {
                try {
                  config = JSON.parse(profile.config) as ImportProfileConfig;
                } catch (e) {
                  console.warn(' Failed to parse profile config:', e);
                  config = {};
                }
              } else {
                config = profile.config as ImportProfileConfig;
              }
            }

            // Resolve the connector type id
            // ImportSource 'folder' or 's3' → always file-share
            const profileType = profile.type && profile.type.toLowerCase() !== 'import' ? profile.type : '';
            const importSource = (config.ImportSource || config.importSource || '').toLowerCase();
            const isFileShare = importSource === 'folder' || importSource === 's3' || !!config.FolderUNCPath || !!config.connection_profile_name;
            const resolvedType = isFileShare
              ? 'file-share'
              : (profileType ||
                config.ImportName ||
                config.importName ||
                config.importname ||
                config.type ||
                'file-share');
            
            const transformed = {
              ...profile,
              id: profile.name,
              name: profile.name,
              type: resolvedType,
              config: config,
              status: "active",
              lastSync: profile.updated_at || profile.created_at,
              documentsCount: 0,
              description: profile.description || '',
              createdAt: profile.created_at,
              updatedAt: profile.updated_at
            };
            
            console.log(' Transformed connector:', transformed);
            return transformed;
          });
        }
        
        return [];
      } catch (error) {
        console.error('Error fetching import profiles:', error);
        return [];
      }
    },
    refetchInterval: 30000,
  });

  // Handle API errors
  useEffect(() => {
    if (error) {
      toast({
        title: "No Connectors Configured",
        description: "Unable to connect to connector service. Please check if the service is running and try again.",
        variant: "destructive",
      });
    }
  }, [error, toast]);

  // Ingest capabilities drive which connectors are real. This capability type
  // was never fetched before (the client only covered 4 of the 7 domains).
  const { ingestCapabilities } = useCapabilities();

  /**
   * Adapters declared by the folder ingest capability (`capability_schema.adapters`).
   * The UI hardcodes no adapter name — a worker that ships a new adapter shows
   * up here on its own. Empty until capabilities load, which is why the
   * selector falls back to the schema default `unc_folder`.
   */
  const ingestAdapters = useMemo(() => {
    const folderCap = ingestCapabilities.find(c => (c.queue_name || '').toLowerCase() === 'folder');
    const raw = folderCap?.capability_schema?.adapters;
    if (!Array.isArray(raw)) return [] as Array<{ name: string; label: string; description?: string }>;
    return raw
      .filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null)
      .map(a => ({
        name: String(a.name ?? ''),
        label: String(a.label ?? a.name ?? ''),
        description: typeof a.description === 'string' ? a.description : undefined,
      }))
      .filter(a => a.name);
  }, [ingestCapabilities]);

  // Backend validation messages (FE-1), rendered verbatim next to the field named.
  const saveErrors = useProfileSaveErrors();

  // Connector types configuration
  const allConnectorTypes: ConnectorType[] = [
    {
      id: "s3",
      name: "Amazon S3",
      description: "Connect to Amazon S3 buckets",
      category: "Cloud Storage",
      icon: Cloud,
      type: "s3",
      disabled: true,
      configFields: [
        { name: "accessKeyId", label: "Access Key ID", type: "text", required: true },
        { name: "secretAccessKey", label: "Secret Access Key", type: "password", required: true },
        { name: "region", label: "Region", type: "select", required: true, options: ["us-east-1", "us-west-2", "eu-west-1"] },
        { name: "bucketName", label: "Bucket Name", type: "text", required: true },
        { name: "prefix", label: "Prefix (Optional)", type: "text" },
      ]
    },
    {
      id: "gcs",
      name: "Google Cloud Storage",
      description: "Connect to Google Cloud Storage buckets",
      category: "Cloud Storage",
      icon: Cloud,
      type: "gcs",
      disabled: true,
      configFields: [
        { name: "projectId", label: "Project ID", type: "text", required: true },
        { name: "keyFile", label: "Service Account Key", type: "textarea", required: true },
        { name: "bucketName", label: "Bucket Name", type: "text", required: true },
        { name: "prefix", label: "Prefix (Optional)", type: "text" },
      ]
    },
    {
      id: "azure-blob",
      name: "Azure Blob Storage",
      description: "Connect to Azure Blob Storage containers",
      category: "Cloud Storage",
      icon: Cloud,
      type: "azure-blob",
      disabled: true,
      configFields: [
        { name: "connectionString", label: "Connection String", type: "password", required: true },
        { name: "containerName", label: "Container Name", type: "text", required: true },
        { name: "prefix", label: "Prefix (Optional)", type: "text" },
      ]
    },
    {
      id: "file-share",
      name: "File Shares",
      description: "Connect to network drives and file shares",
      category: "Local Storage",
      icon: HardDrive,
      type: "file-share",
      configFields: [
        { name: "path", label: "UNC Path", type: "text", required: true },
        { name: "numFiles", label: "Number of Files", type: "number", required: false, min: 1, default: 10 },
        { name: "cdcEnabled", label: "Deduplicate by source identity", type: "switch", default: true },
        { name: "deduplicateBySourceIdentity", label: "Deduplicate by source identity", type: "switch", default: true },
        { name: "includeSubfolders", label: "Recursive ingest", type: "switch", default: false },
        { name: "recursiveIngest", label: "Recursive ingest", type: "switch", default: false },
      ]
    },
    {
      id: "google-drive",
      name: "Google Drive",
      description: "Connect to Google Drive folders",
      category: "Cloud Storage",
      icon: FolderOpen,
      type: "google-drive",
      disabled: true,
      configFields: [
        { name: "credentials", label: "Service Account Credentials", type: "textarea", required: true },
        { name: "folderId", label: "Folder ID", type: "text" },
        { name: "includeShared", label: "Include Shared Files", type: "switch", default: false },
      ]
    },
    {
      id: "file-upload",
      name: "File Upload",
      description: "Upload files directly",
      category: "Local Storage",
      icon: Upload,
      type: "file-upload",
      disabled: true,
      configFields: [
        { name: "allowedFormats", label: "Allowed File Formats", type: "select", options: ["pdf", "docx", "txt", "all"] },
        { name: "maxFileSize", label: "Max File Size (MB)", type: "number", min: 1, max: 100, default: 10 },
      ]
    },
  ];

  // Filter connector types by feature flags first (unchanged), then by whether a
  // backend worker actually exists for each one. Five of the six connectors here
  // map to no capability; they used to be shown greyed out, which advertised
  // integrations that cannot work. Availability is data-driven — see
  // ./headless/connectorAvailability.ts — so a connector reappears by itself if
  // the deployment gains a worker for it.
  const flagVisibleConnectorTypes = useMemo(
    () => allConnectorTypes.filter(connector => isConnectorVisible(connector.type)),
    [allConnectorTypes],
  );

  // Every connector stays VISIBLE — the five roadmap entries are intentionally
  // shown greyed out as "(Coming Soon)". This only decides which are selectable,
  // and it does so from capability data, so a roadmap connector stops being
  // "Coming Soon" by itself once its worker is installed.
  const connectorTypes = flagVisibleConnectorTypes;
  const { isSelectable: isConnectorSelectable } = useConnectorAvailability(
    flagVisibleConnectorTypes,
    ingestCapabilities,
  );

  /**
   * Look up a connector type across ALL flag-visible types, not just the
   * available ones. An existing profile may have been saved against a connector
   * that is no longer offered; it must still render with its real name and icon
   * rather than disappearing from its own edit screen.
   */
  const findConnectorType = useCallback(
    (id: string) => flagVisibleConnectorTypes.find(t => t.id === id),
    [flagVisibleConnectorTypes],
  );

  const dt = useDataTable(10);

  const handleColumnSort = useCallback((key: string, dir: 'asc' | 'desc') => {
    handleConnSort(key as ConnectorSortField);
    dt.setSort(key, dir);
  }, [handleConnSort, dt.setSort]);

  const getConnectorFieldValue = (item: any, key: string): string => {
    switch (key) {
      case 'name': return item.name ?? '';
      case 'description': return item.description ?? '';
      case 'type': return item.type ?? '';
      case 'created_by_name': return item.created_by_name ?? '';
      case 'updated_by_name': return item.updated_by_name ?? '';
      default: return '';
    }
  };

  const sortedConnectors = useMemo(() => {
    const arr = [...savedConnectors];
    return arr.sort((a, b) => {
      let cmp = 0;
      if (connSortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (connSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (connSortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
      else if (connSortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (connSortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (connSortField === 'created') cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      else cmp = new Date(a.updatedAt || a.createdAt || 0).getTime() - new Date(b.updatedAt || b.createdAt || 0).getTime();
      return connSortDir === 'asc' ? cmp : -cmp;
    });
  }, [savedConnectors, connSortField, connSortDir]);

  const filteredConnectors = useMemo(() =>
    applyDataTableFilters(sortedConnectors, dt.state, IMPORT_COLUMNS, getConnectorFieldValue)
  , [sortedConnectors, dt.state]);

  const pagedConnectors = useMemo(() =>
    paginateData(filteredConnectors, dt.state.page, dt.state.pageSize)
  , [filteredConnectors, dt.state.page, dt.state.pageSize]);

  const hasConnectors = sortedConnectors.length > 0;
  const hasActiveConnectorFilter = dt.state.globalSearch || dt.state.columnFilters.length > 0;

  const getConnectorUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedConnectors.forEach((c) => {
      const v = getConnectorFieldValue(c, col);
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  // Handle connector type selection
  const handleConnectorTypeSelect = (typeId: string) => {
    setSelectedConnectorType(typeId);
    const selectedType = findConnectorType(typeId);
    if (selectedType) {
      // Initialize config with default values
      const defaultConfig: Record<string, any> = {};
      selectedType.configFields.forEach(field => {
        if (field.default !== undefined) {
          defaultConfig[field.name] = field.default;
        }
      });
      
      setConnectorFormData(prev => ({
        ...prev,
        type: typeId,
        config: defaultConfig
      }));
      // Reset file count when switching connector types
      setFileCount(null);
      setMetaDeclaredFields([]);
      setSecDeclaredFields([]);
      setSecurityMappingEnabled(false);
      setAdapterConfigError(null);
      setSchemaValues({});
      // Clear validation state when switching connector types
      setPathValidation(null);
      setPathValidationError(null);
    }
  };

  // Handle config field changes
  const handleConfigChange = (fieldName: string, value: any) => {
    setConnectorFormData(prev => ({
      ...prev,
      config: {
        ...prev.config,
        [fieldName]: value
      }
    }));
  };

  // Handle save connector using profiles API
  const handleSaveConnector = async () => {
    // Name format is checked on save/blur, not per keystroke. The name is
    // locked while editing, so only a new connector is checked.
    if (!isEditing) {
      const formatError = validateDbName(connectorFormData.name ?? "");
      if (formatError) {
        setNameError(formatError);
        revealFieldErrors();
        return;
      }
    }

    // Drop the previous attempt's backend messages so a corrected input never
    // keeps showing a stale error.
    saveErrors.clear();

    if (!connectorFormData.name || !selectedConnectorType) {
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }

    // Validate metadata fields when metadata is enabled with Root JSON manifest
    if (selectedConnectorType === 'file-share') {
      const cfg = connectorFormData.config as Record<string, any>;
      if (cfg.metadataEnabled && (cfg.metadataSource || 'root_manifest') === 'root_manifest') {
        const newMetaErrors: {manifestFileName?: string; matchingKey?: string} = {};
        if (!cfg.manifestFileName || !cfg.manifestFileName.trim()) {
          newMetaErrors.manifestFileName = 'Manifest file name is required';
        }
        if (!cfg.matchingKey || !cfg.matchingKey.trim()) {
          newMetaErrors.matchingKey = 'Matching key is required';
        }
        if (Object.keys(newMetaErrors).length > 0) {
          setMetadataErrors(newMetaErrors);
          toast({
            title: "Validation Error",
            description: "Please fill in all required metadata fields",
            variant: "destructive",
          });
          return;
        }
      }
      setMetadataErrors({});

      // adapter_config is free-form JSON; reject it here rather than letting the
      // backend 422 on a malformed object.
      const adapterErr = hasField('adapter_config')
        ? parseAdapterConfig(cfg.adapterConfigText).error
        : null;
      setAdapterConfigError(adapterErr);
      if (adapterErr) {
        toast({
          title: "Validation Error",
          description: adapterErr,
          variant: "destructive",
        });
        return;
      }
    }

    // Check for duplicate names when creating new profile
    if (!isEditing) {
      const exists = await checkImportProfileExists(connectorFormData.name);
      if (exists) {
        toast({
          title: "Validation Error", 
          description: "This profile name already exists. Please choose a different name.",
          variant: "destructive",
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      // Normalize config values as needed (do NOT lowercase file paths)
      const normalizedConfig: any = {};
      Object.keys(connectorFormData.config).forEach(key => {
        const value = connectorFormData.config[key];
        normalizedConfig[key] = value;
      });

      // Prepare profile data for import type
      let profileData: any;
      
      if (selectedConnectorType === 'file-share') {
        // Special handling for file-share type with exact expected config shape and casing
        const importSrc = (connectorFormData.config.importSource as string) || 'folder';
        const numFilesValue = connectorFormData.config.numFiles;
        const numFiles = Number.isNaN(Number(numFilesValue)) ? 10 : (numFilesValue === undefined || numFilesValue === null ? 10 : Number(numFilesValue));

        // Convert DeclaredFields array → MetadataFieldMap object. The `required`
        // flag is part of the schema's entry shape and decides whether intake
        // fails when the field is absent — it used to be dropped here.
        const metadataFieldMap: Record<string, { aliases: string[]; type: string; required: DeclaredRequirement }> = {};
        metaDeclaredFields.forEach(f => {
          const aliases = f.aliases ? f.aliases.split(',').map((a: string) => a.trim()).filter(Boolean) : [];
          metadataFieldMap[f.canonicalField] = { aliases, type: f.type, required: f.required || 'optional' };
        });

        // Convert the security rows → SecurityFieldMap object. Only declared
        // keys are captured by the worker, so an empty object means no security
        // metadata is read at all.
        const securityFieldMap: Record<string, { aliases: string[]; required: DeclaredRequirement }> = {};
        secDeclaredFields.forEach(f => {
          // Only keys the backend still declares. A withdrawn key (it dropped
          // `deny_principals`) must not be written back from a stale row.
          if (!f.canonicalField || !securityKeySet.has(f.canonicalField)) return;
          const aliases = f.aliases ? f.aliases.split(',').map((a: string) => a.trim()).filter(Boolean) : [];
          securityFieldMap[f.canonicalField] = { aliases, required: f.required || 'optional' };
        });
        // "<key> MUST be declared with required: mandatory whenever this map is
        // used at all" — enforce it on the payload, not just in the widget, so
        // an invalid map cannot be saved by any path.
        if (Object.keys(securityFieldMap).length > 0) {
          securityVocabulary.alwaysMandatory.forEach(key => {
            const existing = securityFieldMap[key];
            securityFieldMap[key] = { aliases: existing?.aliases ?? [], required: 'mandatory' };
          });
        }

        // Per-adapter overrides are edited as raw JSON; an unparseable value is
        // rejected before the request goes out (see validation above the save).
        const adapterConfig = parseAdapterConfig(connectorFormData.config.adapterConfigText).value;

        if (importSrc === 's3') {
          // S3 profiles never carry metadata fields (matches prototype SOURCE_DEFAULTS.s3)
          profileData = {
            name: connectorFormData.name,
            description: connectorFormData.description,
            type: "Import",
            config: {
              ImportSource: "s3",
              connection_profile_name: connectorFormData.config.s3ConnectionProfile || '',
              prefix_override: connectorFormData.config.s3PrefixOverride || '',
              NumFiles: numFiles,
              CDCEnabled: connectorFormData.config.cdcEnabled ?? true,
            }
          };
        } else {
          const path = connectorFormData.config.path || '';
          // Every value the hand-built form can produce. What is actually saved
          // is filtered to the keys the ingest capability still declares, so a
          // withdrawn field stops being written instead of lingering in every
          // profile — as `input_adapter` / `adapter_config` did after the
          // backend dropped them on 2026-09-18.
          //
          // Metadata fields are listed regardless of the MetadataEnabled toggle
          // (disabled = MetadataEnabled:false with all fields preserved), which
          // matches the prototype and the previous behaviour.
          const folderCandidates: Record<string, unknown> = {
            ImportSource: "folder",
            FolderUNCPath: String(path),
            NumFiles: numFiles,
            CDCEnabled: connectorFormData.config.cdcEnabled ?? true,
            IncludeSubfolders: connectorFormData.config.includeSubfolders ?? false,
            AcceptedFileTypes: Array.isArray(connectorFormData.config.acceptedFileTypes)
              ? connectorFormData.config.acceptedFileTypes
              : [],
            input_adapter: connectorFormData.config.inputAdapter || 'unc_folder',
            adapter_config: adapterConfig,
            EnablePathScoping: connectorFormData.config.enablePathScoping ?? false,
            MetadataEnabled: connectorFormData.config.metadataEnabled ?? false,
            MetadataMode: connectorFormData.config.metadataSource || 'root_manifest',
            MetadataFormat: connectorFormData.config.metadataFormat || 'json',
            MetadataManifestFile: connectorFormData.config.manifestFileName || 'metadata.json',
            MetadataMatchingKey: connectorFormData.config.matchingKey || 'relative_path',
            MetadataFieldMap: metadataFieldMap,
            SecurityFieldMap: securityFieldMap,
          };
          const folderConfig: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(folderCandidates)) {
            if (hasField(key)) folderConfig[key] = value;
          }

          profileData = {
            name: connectorFormData.name,
            description: connectorFormData.description,
            type: "Import",
            config: {
              ...folderConfig,
              // Anything the ingest schema declares beyond the hand-built
              // fields, rendered and collected by <ImportSchemaFields>.
              ...schemaValues,
            }
          };
        }
      } else {
        // Default handling for other connector types
        profileData = {
          name: connectorFormData.name,
          description: connectorFormData.description,
          type: "Import",
          connectorType: selectedConnectorType,
          config: {
            importname: selectedConnectorType.toLowerCase(),
            ...normalizedConfig
          }
        };
      }

      console.log(' Saving import profile:', profileData);

      let response;
      if (isEditing) {
        // Update existing profile
        const updateUrl = buildApiUrl(API_CONFIG.ENDPOINTS.IMPORT_PROFILES.UPDATE);
        console.log('🔄 Updating import profile via:', updateUrl);
        response = await fetch(updateUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(profileData),
        });
      } else {
        // Create new profile
        const addUrl = buildApiUrl(API_CONFIG.ENDPOINTS.IMPORT_PROFILES.ADD);
        console.log('➕ Creating import profile via:', addUrl);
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
          `Failed to save: ${response.status} ${response.statusText}`,
        );
        throw new Error(message);
      }

      const result = await response.json();
      console.log('✅ Import profile saved:', result);
      saveErrors.clear();

      if (result.status === 'error') {
        throw new Error(result.message || 'Failed to save import profile');
      }
      
      toast({
        title: "Success",
        description: isEditing ? "Import profile updated successfully" : "Import profile created successfully",
      });
      
      // Reset form and go back to landing
      setCurrentView('landing');
      setSelectedConnectorType("");
      setConnectorFormData({
        name: "",
        description: "",
        type: "",
        config: {},
        status: "inactive",
      });
      setIsEditing(false);
      setEditingConnectorId(null);
      setFileCount(null);
      setMetaDeclaredFields([]);
      setSecDeclaredFields([]);
      setSecurityMappingEnabled(false);
      setAdapterConfigError(null);
      setSchemaValues({});
      
      // Refresh the list
      queryClient.invalidateQueries({ queryKey: ["/api/import-profiles"] });
    } catch (error: any) {
      console.error('❌ Failed to save import profile:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to save import profile",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Check if import profile name already exists
  const checkImportProfileExists = async (name: string): Promise<boolean> => {
    try {
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.EXISTS}?name=${encodeURIComponent(name)}&type=import`);
      console.log('🔍 Checking if import profile exists:', url);
      
      const response = await fetch(url, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        if(response.status === 409) {
          toast({
            title: "Profile Exists",
            description: "This profile name already exists. Please choose a different name.",
            variant: "destructive",
            duration: 3000,
          });
        }

        console.warn('⚠️ Could not check import profile existence');
        return false;
      }
      
      const data = await response.json();
      console.log('✅ Import profile exists check:', data);
      
      return data === true || (data.exists && data.exists === "yes");
    } catch (error) {
      console.error(' Error checking import profile existence:', error);
      return false;
    }
  };

  // Check if path is in valid UNC format
  const isValidUNCFormat = (path: string): boolean => {
    if (!path) return false;
    // UNC path format: \\server\share or \\ip\share
    // Must start with \\ followed by server/ip, then \, then share name
    const uncPattern = /^\\\\[a-zA-Z0-9._-]+\\[a-zA-Z0-9._-]+/;
    return uncPattern.test(path);
  };

  // Validate UNC path
  const handleValidateUNCPath = async () => {
    const path = connectorFormData.config.path;
    if (!path || path.trim() === '') {
      toast({
        title: "Validation Error",
        description: "Please enter a UNC path to validate",
        variant: "destructive",
      });
      return;
    }

    // Check format first
    if (!isValidUNCFormat(path.trim())) {
      setPathValidationError('Invalid UNC path format. Expected format: \\\\server\\share (e.g., \\\\10.73.81.108\\data)');
      toast({
        title: "Invalid Format",
        description: "UNC path must be in format: \\\\server\\share (e.g., \\\\10.73.81.108\\data)",
        variant: "destructive",
      });
      return;
    }

    setIsValidatingPath(true);
    setPathValidationError(null);
    setPathValidation(null);

    try {
      const result = await testFilesApi.validateUNCPath(path);
      setPathValidation(result);
      
      if (result.accessible) {
        toast({
          title: "Path Validated",
          description: `Path is accessible. Read: ${result.read ? 'Yes' : 'No'}, Write: ${result.write ? 'Yes' : 'No'}`,
        });
      } else {
        toast({
          title: "Path Not Accessible",
          description: "The specified path is not accessible",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      console.error(' Path validation error:', error);
      setPathValidationError(error.message || 'Failed to validate path');
      toast({
        title: "Validation Failed",
        description: error.message || "Failed to validate UNC path",
        variant: "destructive",
      });
    } finally {
      setIsValidatingPath(false);
    }
  };

  // Count files in UNC/file path
  const countFilesInPath = async (path: string): Promise<number> => {
    if (!path || path.trim() === '') {
      return 0;
    }

    setIsCountingFiles(true);
    try {
      // For demo purposes, we'll simulate file counting
      // In a real implementation, you'd call a backend API to count files
      // This could be a new endpoint like /api/files/count
      
      console.log(' Counting files in path:', path);
      
      // Simulate API call to count files
      const countUrl = buildApiUrl('/api/files/count');
      
      // Create FormData instead of JSON
      const formData = new FormData();
      formData.append('path', path.trim());
      
      const response = await fetch(countUrl, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      if (!response.ok) {
        // If the API doesn't exist yet, return a placeholder count
        console.warn(' File count API not available, using placeholder');
        // Simple heuristic: if it looks like a file path, assume 1 file
        // If it looks like a directory (ends with \ or /), assume multiple files
        if (path.includes('\\') && !path.endsWith('\\')) {
          return 1; // Single file
        } else {
          return 5; // Placeholder for directory
        }
      }

      const data = await response.json();
      return data.count || 0;
    } catch (error) {
      console.error(' Error counting files:', error);
      // Fallback: Simple heuristic based on path structure
      if (path.includes('\\') && !path.endsWith('\\')) {
        return 1; // Looks like a single file
      } else {
        return 5; // Looks like a directory, assume some files
      }
    } finally {
      setIsCountingFiles(false);
    }
  };

  // Handle opening a connector for editing with profiles API
  const handleOpenConnector = async (connector: Connector) => {
    try {
      console.log(' Loading import profile config for:', connector.name);
      console.log(' Connector data:', connector);
      console.log('🔄 Loading import profile config for:', connector.name);
      console.log('📦 Connector data:', connector);
      
      // Try to get the full configuration from the profiles API
      const url = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.GET_CONFIG}?name=${encodeURIComponent(connector.name)}&type=import`);
      console.log('🌐 Fetching config from:', url);
      const response = await fetch(url, {
        credentials: 'include',
      });
      
      let profileConfig: ImportProfileConfig = connector.config || {};
      
      if (response.ok) {
        const data = await response.json();
        traceHttp({ method: 'GET', url, status: response.status, ok: true, response: data });
        console.log('✅ API response data:', data);
        console.log('📋 Data.config type:', typeof data.config);
        console.log('📋 Data.config value:', data.config);
        
        if (data.config) {
          // Parse config if it's a string, otherwise use as-is
          if (typeof data.config === 'string') {
            try {
              profileConfig = JSON.parse(data.config) as ImportProfileConfig;
              console.log('✅ Parsed config from string:', profileConfig);
            } catch (e) {
              console.warn('⚠️ Failed to parse loaded config:', e);
              profileConfig = (connector.config || {}) as ImportProfileConfig;
            }
          } else {
            profileConfig = data.config as ImportProfileConfig;
            console.log('✅ Using config as-is:', profileConfig);
          }
        }
      } else {
        console.warn('⚠️ Could not load profile config, using local data');
        console.warn('Response status:', response.status);
      }
      
      console.log('📦 Final profileConfig:', profileConfig);
      
      setIsEditing(true);
      setEditingConnectorId(connector.id);
      setOriginalConnectorName(connector.name);
      
      // Extract ImportName from config for connector type (case-insensitive)
      // For file-share profiles, always use 'file-share' regardless of what connector.type holds
      const rawConfigSrc = (profileConfig.ImportSource || '').toLowerCase();
      const isFileShareProfile = rawConfigSrc === 'folder' || rawConfigSrc === 's3' || !!profileConfig.FolderUNCPath || !!profileConfig.connection_profile_name;
      let importType = isFileShareProfile
        ? 'file-share'
        : (profileConfig.ImportName || profileConfig.importname || profileConfig.importName || connector.type || 'file-share');
      console.log('🔖 Import type:', importType);
      
      // Normalize the config keys to match expected field names
      const formConfig: Record<string, any> = {};
      
      // Special handling for file-share profiles with your JSON structure
      const rawSrc = (profileConfig.ImportSource || '').toLowerCase();
      const isS3Profile = rawSrc === 's3';
      if (isS3Profile || rawSrc === 'folder' || profileConfig.FolderUNCPath || profileConfig.connection_profile_name) {
        // This is a file-share profile, convert from your JSON structure
        formConfig.importSource = isS3Profile ? 's3' : 'folder';
        formConfig.path = profileConfig.FolderUNCPath || "";
        formConfig.numFiles = parseInt(String(profileConfig.NumFiles || "10"), 10);
        formConfig.cdcEnabled = profileConfig.CDCEnabled ?? true;
        formConfig.includeSubfolders = profileConfig.IncludeSubfolders ?? false;
        formConfig.acceptedFileTypes = Array.isArray(profileConfig.AcceptedFileTypes)
          ? profileConfig.AcceptedFileTypes
          : [];
        // S3-specific
        formConfig.s3ConnectionProfile = profileConfig.connection_profile_name || '';
        formConfig.s3PrefixOverride = profileConfig.prefix_override || '';
        // Metadata
        formConfig.metadataEnabled = profileConfig.MetadataEnabled ?? false;
        formConfig.metadataSource = profileConfig.MetadataMode || 'root_manifest';
        formConfig.metadataFormat = profileConfig.MetadataFormat || 'json';
        formConfig.manifestFileName = profileConfig.MetadataManifestFile || 'metadata.json';
        formConfig.matchingKey = profileConfig.MetadataMatchingKey || 'relative_path';
        // Adapter + path scoping
        formConfig.inputAdapter = profileConfig.input_adapter || 'unc_folder';
        formConfig.adapterConfigText = adapterConfigToText(profileConfig.adapter_config);
        formConfig.enablePathScoping = profileConfig.EnablePathScoping ?? false;
        // Set import type to file-share
        importType = "file-share";
        setMetaDeclaredFields(metaRowsFromMap(profileConfig.MetadataFieldMap));
        const secRows = secRowsFromMap(profileConfig.SecurityFieldMap, securityKeySet);
        setSecDeclaredFields(secRows);
        setSecurityMappingEnabled(secRows.length > 0);
        setSchemaValues(residualSchemaValues(profileConfig));
      } else {
        // Default handling for other profile types
        for (const [key, value] of Object.entries(profileConfig)) {
          const lowerKey = key.toLowerCase();
          
          // Skip ImportName and description fields
          if (lowerKey === 'importname' || lowerKey === 'description') {
            continue;
          }
          
          // Use the original key for other fields
          formConfig[key] = value;
        }
      }
      
      console.log('📝 Form config (after cleanup):', formConfig);
      
      const formData = {
        name: connector.name,
        description: profileConfig.description || connector.description || "",
        type: importType,
        config: formConfig,
        status: connector.status,
      };
      
      console.log('📄 Setting connectorFormData to:', formData);
      
      setConnectorFormData(formData);
      setSelectedConnectorType(importType);
      setCurrentView('new');
    } catch (error) {
      console.error('❌ Failed to load import profile:', error);
      // Fall back to basic connector data
      setIsEditing(true);
      setEditingConnectorId(connector.id);
      setOriginalConnectorName(connector.name);
      
      const fallbackConfig = { ...(connector.config || {}) } as ImportProfileConfig;
      const fbSrc = (fallbackConfig.ImportSource || '').toLowerCase();
      const isFileShareFallback = fbSrc === 'folder' || fbSrc === 's3' || !!fallbackConfig.FolderUNCPath || !!fallbackConfig.connection_profile_name;
      let fallbackType = isFileShareFallback
        ? 'file-share'
        : (fallbackConfig.ImportName || fallbackConfig.importname || fallbackConfig.importName || connector.type || 'file-share');
      
      // Remove ImportName variants and description from config
      const cleanConfig: Record<string, any> = {};
      
      // Special handling for file-share profiles
      const rawImportSource = (fallbackConfig.ImportSource || '').toLowerCase();
      const isS3 = rawImportSource === 's3' || rawImportSource === 'awss3';
      if (isS3 || rawImportSource === 'folder' || fallbackConfig.FolderUNCPath || fallbackConfig.connection_profile_name) {
        cleanConfig.importSource = isS3 ? 's3' : 'folder';
        // Folder-specific
        cleanConfig.path = fallbackConfig.FolderUNCPath || "";
        cleanConfig.includeSubfolders = fallbackConfig.IncludeSubfolders ?? false;
        cleanConfig.acceptedFileTypes = Array.isArray(fallbackConfig.AcceptedFileTypes)
          ? fallbackConfig.AcceptedFileTypes
          : [];
        // S3-specific
        cleanConfig.s3ConnectionProfile = fallbackConfig.connection_profile_name || '';
        cleanConfig.s3PrefixOverride = fallbackConfig.prefix_override || '';
        // Shared
        cleanConfig.numFiles = parseInt(String(fallbackConfig.NumFiles || "10"), 10);
        cleanConfig.cdcEnabled = fallbackConfig.CDCEnabled ?? true;
        cleanConfig.metadataEnabled = fallbackConfig.MetadataEnabled ?? false;
        cleanConfig.metadataSource = fallbackConfig.MetadataMode || 'root_manifest';
        cleanConfig.metadataFormat = fallbackConfig.MetadataFormat || 'json';
        cleanConfig.manifestFileName = fallbackConfig.MetadataManifestFile || 'metadata.json';
        cleanConfig.matchingKey = fallbackConfig.MetadataMatchingKey || 'relative_path';
        // Adapter + path scoping
        cleanConfig.inputAdapter = fallbackConfig.input_adapter || 'unc_folder';
        cleanConfig.adapterConfigText = adapterConfigToText(fallbackConfig.adapter_config);
        cleanConfig.enablePathScoping = fallbackConfig.EnablePathScoping ?? false;
        fallbackType = "file-share";
        setMetaDeclaredFields(metaRowsFromMap(fallbackConfig.MetadataFieldMap));
        const fbSecRows = secRowsFromMap(fallbackConfig.SecurityFieldMap, securityKeySet);
        setSecDeclaredFields(fbSecRows);
        setSecurityMappingEnabled(fbSecRows.length > 0);
        setSchemaValues(residualSchemaValues(fallbackConfig));
      } else {
        for (const [key, value] of Object.entries(fallbackConfig)) {
          const lowerKey = key.toLowerCase();
          if (lowerKey !== 'importname' && lowerKey !== 'description') {
            cleanConfig[key] = value;
          }
        }
      }
      
      setConnectorFormData({
        name: connector.name,
        description: connector.description || "",
        type: fallbackType,
        config: cleanConfig,
        status: connector.status,
      });
      setSelectedConnectorType(fallbackType);
      setCurrentView('new');
    }
  };

  // Handle delete import profile using profiles API
  const handleDeleteConnector = (connectorId: string, connectorName: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    setDeleteConfirmTarget({ id: connectorId, name: connectorName });
    setDeleteConfirmOpen(true);
  };

  const confirmDeleteConnector = async () => {
    if (!deleteConfirmTarget) return;
    const connectorId = deleteConfirmTarget.id;

    setDeleteConfirmOpen(false);
    setIsDeleting(connectorId);

    try {
      console.log('🗑️ Deleting import profile with name:', connectorId);
      console.log('🔗 Delete endpoint base:', API_CONFIG.ENDPOINTS.IMPORT_PROFILES.DELETE);
      
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.IMPORT_PROFILES.DELETE}?name=${encodeURIComponent(connectorId)}&type=Import`);
      console.log('🌐 Full delete URL:', deleteUrl);
      
      const response = await fetch(deleteUrl, {
        method: 'DELETE',
        credentials: 'include',
      });

      console.log('📡 Delete response status:', response.status, response.statusText);

      if (!response.ok) {
        let errorData: any = {};
        let errorText = '';
        
        try {
          // Try to get JSON error response
          const responseText = await response.text();
          errorText = responseText;
          console.log('❌ Raw error response:', responseText);
          
          if (responseText) {
            try {
              errorData = JSON.parse(responseText);
            } catch {
              // If not JSON, treat as plain text
              errorData = { message: responseText };
            }
          }
        } catch (readError) {
          console.log('❌ Failed to read error response:', readError);
        }
        
        console.log('❌ Delete failed with status:', response.status, response.statusText);
        console.log('❌ Error data:', errorData);
        
        throw new Error(errorData.message || errorText || `Failed to delete: ${response.status} ${response.statusText}`);
      }

      // Some proxies/external APIs may return empty body or HTML; guard JSON parsing
      let result: any = null;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        result = await response.json();
        console.log('✅ Import profile deleted successfully:', result);
        if (result?.status === 'error') {
          throw new Error(result.message || 'Failed to delete import profile');
        }
      } else {
        const text = await response.text().catch(() => '');
        console.log('ℹ️ Delete response (non-JSON):', text);
      }
      
      toast({
        title: "Success",
        description: "Import profile deleted successfully",
      });
      
      // Refresh the list
      queryClient.invalidateQueries({ queryKey: ["/api/import-profiles"] });
    } catch (error: any) {
      console.error('❌ Failed to delete import profile:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to delete import profile",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(null);
      setDeleteConfirmTarget(null);
    }
  };

  // Render configuration form
  const renderConfigurationForm = () => {
    const selectedType = findConnectorType(selectedConnectorType);
    if (!selectedType) {
      console.warn('⚠️ No connector type found for:', selectedConnectorType);
      return null;
    }

    console.log('📋 Rendering form for connector type:', selectedType.name);
    console.log('📋 Config fields:', selectedType.configFields);
    console.log('📋 Current form data:', connectorFormData);

    // ── Special rendering for File Shares ───────────────────────────────────
    if (selectedConnectorType === 'file-share') {
      const cfg = connectorFormData.config as Record<string, any>;
      const metadataEnabled = !!cfg.metadataEnabled;

      return (
        <div className="space-y-4">
          {/* Import profile name + Description */}
          <div className="space-y-3">
            <div className="flex items-center gap-1">
              <Label htmlFor="connector-name">Import profile name *</Label>
              <DbNameHelpTooltip />
            </div>
            <FieldErrorPopover error={nameError}>
              <Input
                id="connector-name"
                placeholder="e.g. legal_docs_shared_drive"
                value={connectorFormData.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setConnectorFormData(prev => ({ ...prev, name: val }));
                  setNameError("");
                }}
                onBlur={(e) => setNameError(validateDbName(e.target.value))}
                disabled={isEditing}
              />
            </FieldErrorPopover>
            {/* Backend validation message for this field, shown verbatim (FE-1). */}
            {errorsForField(saveErrors.errors, 'name').map((err, i) => (
              <p key={i} className="text-xs text-destructive">{err.message}</p>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="connector-description">Description</Label>
            <Input
              id="connector-description"
              placeholder="Enter description"
              value={connectorFormData.description}
              onChange={(e) => setConnectorFormData(prev => ({ ...prev, description: e.target.value }))}
            />
          </div>

          {/* Import source */}
          <div className="space-y-2">
            <Label>Import source</Label>
            <Select
              value={cfg.importSource || 'folder'}
              onValueChange={(v) => {
                setConnectorFormData(prev => ({
                  ...prev,
                  config: { ...prev.config, importSource: v, metadataEnabled: false }
                }));
              }}
            >
              <SelectTrigger className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="folder">Shared folder</SelectItem>
                <SelectItem value="s3">AWS S3 / compatible storage</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {(cfg.importSource || 'folder') === 's3'
                ? 'Import files from an S3 bucket using a connection profile.'
                : 'Import files from a shared folder or UNC path.'}
            </p>
          </div>

          {/* ── Folder fields ─────────────────────────────────────────── */}
          {(cfg.importSource || 'folder') === 'folder' && (
          <div className="space-y-2">
            <Label htmlFor="unc-path">Folder / UNC path *</Label>
            <div className="flex gap-2">
              <Input
                id="unc-path"
                placeholder={String.raw`\\server\share\inbox`}
                value={cfg.path || ''}
                onChange={(e) => {
                  handleConfigChange('path', e.target.value);
                  setPathValidation(null);
                  setPathValidationError(null);
                }}
                onBlur={(e) => {
                  const path = e.target.value.trim();
                  if (path && !isValidatingPath) handleValidateUNCPath();
                }}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleValidateUNCPath}
                disabled={isValidatingPath || !cfg.path}
              >
                {isValidatingPath ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Validating...</> : 'Validate'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              The worker expects <code className="font-mono bg-muted px-1 py-0.5 rounded text-xs">FolderUNCPath</code>. Local paths also work when the worker can access them.
            </p>
            {pathValidation && (
              <div className={`text-xs p-2 rounded ${pathValidation.accessible ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                <p className="font-medium">{pathValidation.accessible ? '✓ Path is accessible' : '✗ Path is not accessible'}</p>
                {pathValidation.accessible && <p className="mt-1">Read: {pathValidation.read ? 'Yes' : 'No'} | Write: {pathValidation.write ? 'Yes' : 'No'}</p>}
              </div>
            )}
            {pathValidationError && <p className="text-xs text-red-600">{pathValidationError}</p>}
          </div>
          )} {/* end folder fields */}

          {/* ── S3 fields ─────────────────────────────────────────────── */}
          {(cfg.importSource || 'folder') === 's3' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>S3 connection profile</Label>
                <Select
                  value={cfg.s3ConnectionProfile || ''}
                  onValueChange={(v) => handleConfigChange('s3ConnectionProfile', v)}
                >
                  <SelectTrigger><SelectValue placeholder="Select profile" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="amazon-s3-bucket">amazon-s3-bucket</SelectItem>
                    <SelectItem value="custom">custom</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">The ingest worker decrypts this profile at runtime.</p>
              </div>
              <div className="space-y-1">
                <Label>Prefix override</Label>
                <Input
                  placeholder="incoming/legal/"
                  value={cfg.s3PrefixOverride || ''}
                  onChange={(e) => handleConfigChange('s3PrefixOverride', e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Optional prefix to restrict which objects are polled.</p>
              </div>
            </div>

            {/* Num files + CDC */}
            <div className="flex flex-wrap items-start gap-8">
              <div className="space-y-1">
                <Label>Num files</Label>
                <Input
                  type="number"
                  min={1}
                  className="w-20"
                  value={cfg.numFiles ?? 10}
                  onChange={(e) => handleConfigChange('numFiles', parseInt(e.target.value, 10) || 1)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium">Deduplicate by source identity</Label>
                <div className="flex items-center gap-6 pt-1">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={cfg.cdcEnabled ?? true}
                      onCheckedChange={(v) => handleConfigChange('cdcEnabled', !!v)}
                    />
                    <Label className="text-xs font-normal cursor-pointer">Deduplicate by source identity</Label>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )} {/* end s3 fields */}

          {/* Options row — folder only */}
          {(cfg.importSource || 'folder') === 'folder' && (
          <div className="flex flex-wrap items-start gap-8">
            {/* Num files */}
            {hasField('NumFiles') && (
            <div className="space-y-1">
              <Label>Num files</Label>
              <Input
                type="number"
                min={1}
                className="w-20"
                value={cfg.numFiles ?? 10}
                onChange={(e) => handleConfigChange('numFiles', parseInt(e.target.value, 10) || 1)}
              />
            </div>
            )}

            {/* Checkbox grid — one column per declared boolean, so a withdrawn
                field takes its column with it instead of leaving a stray label. */}
            <div className="flex flex-wrap items-start gap-x-8 gap-y-1">
              {hasField('CDCEnabled') && (
              <div className="space-y-1">
              <Label className="text-xs font-medium">Deduplicate by source identity</Label>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={cfg.cdcEnabled ?? true}
                  onCheckedChange={(v) => handleConfigChange('cdcEnabled', !!v)}
                />
                <Label className="text-xs font-normal leading-tight cursor-pointer">Deduplicate<br />by source<br />identity</Label>
              </div>
              </div>
              )}

              {hasField('IncludeSubfolders') && (
              <div className="space-y-1">
              <Label className="text-xs font-medium">Recursive ingest</Label>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={cfg.includeSubfolders ?? false}
                  onCheckedChange={(v) => handleConfigChange('includeSubfolders', !!v)}
                />
                <Label className="text-xs font-normal leading-tight cursor-pointer">Recursive<br />ingest</Label>
              </div>
              </div>
              )}
              {/* EnablePathScoping — captured onto every document as
                  path_scoping_enabled; it does not change search or export
                  results until chunk-table path-prefix scoping ships. */}
              {hasField('EnablePathScoping') && (
              <div className="space-y-1">
              <Label className="text-xs font-medium">Path scoping</Label>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={cfg.enablePathScoping ?? false}
                  onCheckedChange={(v) => handleConfigChange('enablePathScoping', !!v)}
                />
                <Label className="text-xs font-normal leading-tight cursor-pointer">Enable<br />path<br />scoping</Label>
                <HelpTooltip side="right" content={
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold">Folder-path-prefix scoping</p>
                    <p>Opts in to query-time scoping by folder prefix (e.g. /legal/contracts/%). Captured on every document now; it has no effect on search or export results yet.</p>
                  </div>
                } />
              </div>
              </div>
              )}
            </div>

            {/* AcceptedFileTypes — declared by the ingest capability schema but
                never surfaced before, so every profile silently accepted all
                file types. Empty = accept everything (the schema's default). */}
            {hasField('AcceptedFileTypes') && (
            <div className="space-y-1.5 mt-3">
              <Label htmlFor="accepted-file-types" className="text-sm">Accepted file types</Label>
              <AcceptedFileTypesInput
                value={Array.isArray(cfg.acceptedFileTypes) ? cfg.acceptedFileTypes : []}
                onChange={(next) => handleConfigChange('acceptedFileTypes', next)}
              />
              <p className="text-xs text-muted-foreground">
                Comma-separated extensions. Leave empty to accept all file types.
              </p>
              {errorsForField(saveErrors.errors, 'AcceptedFileTypes').map((err, i) => (
                <p key={i} className="text-xs text-destructive">{err.message}</p>
              ))}
            </div>
            )}
          </div>
          )} {/* end folder options */}

          {/* Ingest adapter — folder only, and only while the schema declares it.
              Options come from the capability schema's `adapters` array, never a
              hardcoded list. The backend withdrew `input_adapter` and
              `adapter_config` on 2026-09-18, so this renders nothing today and
              comes back by itself if they are re-declared. */}
          {(cfg.importSource || 'folder') === 'folder' && (hasField('input_adapter') || hasField('adapter_config')) && (
          <div className="grid grid-cols-2 gap-6">
            {hasField('input_adapter') && (
            <div className="space-y-1.5">
              <Label htmlFor="input-adapter" className="text-sm">Ingest adapter</Label>
              <Select
                value={cfg.inputAdapter || 'unc_folder'}
                onValueChange={(v) => handleConfigChange('inputAdapter', v)}
              >
                <SelectTrigger id="input-adapter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(ingestAdapters.length > 0
                    ? ingestAdapters
                    : [{ name: 'unc_folder', label: 'UNC / local folder', description: undefined }]
                  ).map(a => (
                    <SelectItem key={a.name} value={a.name}>{a.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {ingestAdapters.find(a => a.name === (cfg.inputAdapter || 'unc_folder'))?.description
                  || 'Which ingest adapter this profile dispatches to.'}
              </p>
              {errorsForField(saveErrors.errors, 'input_adapter').map((err, i) => (
                <p key={i} className="text-xs text-destructive">{err.message}</p>
              ))}
            </div>
            )}

            {hasField('adapter_config') && (
            <div className="space-y-1.5">
              <Label htmlFor="adapter-config" className="text-sm">Adapter config (JSON)</Label>
              <Textarea
                id="adapter-config"
                rows={4}
                className={`font-mono text-xs${adapterConfigError ? ' border-destructive' : ''}`}
                placeholder={'{ "timeout": 30 }'}
                value={cfg.adapterConfigText || ''}
                onChange={(e) => {
                  handleConfigChange('adapterConfigText', e.target.value);
                  if (adapterConfigError) setAdapterConfigError(null);
                }}
              />
              {adapterConfigError
                ? <p className="text-xs text-destructive">{adapterConfigError}</p>
                : <p className="text-xs text-muted-foreground">Per-adapter overrides. Leave empty for none.</p>
              }
              {errorsForField(saveErrors.errors, 'adapter_config').map((err, i) => (
                <p key={i} className="text-xs text-destructive">{err.message}</p>
              ))}
            </div>
            )}
          </div>
          )} {/* end adapter block */}

          {/* Fields the ingest capability schema declares that this page does
              not hand-build. Renders nothing while the backend serves nothing
              new, and surfaces the next field it adds on its own — the gap that
              left input_adapter, adapter_config, MetadataFormat,
              SecurityFieldMap and EnablePathScoping unsent.
              Implementation: ./headless/ImportSchemaFields.tsx */}
          <ImportSchemaFields
            values={schemaValues}
            onChange={setSchemaValues}
            errors={saveErrors.errors}
            disabled={isSaving}
          />

          {(cfg.importSource || 'folder') !== 's3' && (<>
          <Separator />

          {/* Optional metadata import */}
          {hasField('MetadataEnabled') && (
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium">Optional metadata import</p>
              <p className="text-xs text-muted-foreground">Only declared metadata keys are imported. Any declared field missing from incoming metadata will fail the import.</p>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                checked={metadataEnabled}
                onCheckedChange={(v) => handleConfigChange('metadataEnabled', !!v)}
              />
              <Label className="font-normal cursor-pointer text-sm">Read metadata for imported files</Label>
            </div>

            {metadataEnabled && (
              <div className="space-y-4 pl-2">
                {/* Metadata source + right-side field (conditional) */}
                <div className="grid grid-cols-2 gap-4">
                  {hasField('MetadataMode') && (
                  <div className="space-y-1">
                    <Label>Metadata source</Label>
                    <Select
                      value={cfg.metadataSource || 'root_manifest'}
                      onValueChange={(v) => {
                        handleConfigChange('metadataSource', v);
                        setMetadataErrors({});
                      }}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="root_manifest">Root JSON manifest</SelectItem>
                        <SelectItem value="sidecar">Per-file JSON sidecars</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Choose one metadata source type for this profile.</p>
                  </div>
                  )}

                  {/* Right column: editable for root_manifest, read-only for sidecar */}
                  {(cfg.metadataSource || 'root_manifest') === 'root_manifest' ? (
                    <div className="space-y-1">
                      <Label>Manifest file name</Label>
                      <Input
                        placeholder="metadata.json"
                        value={cfg.manifestFileName || ''}
                        onChange={(e) => {
                          handleConfigChange('manifestFileName', e.target.value);
                          if (e.target.value.trim()) setMetadataErrors(prev => ({ ...prev, manifestFileName: undefined }));
                        }}
                        className={metadataErrors.manifestFileName ? 'border-destructive' : ''}
                      />
                      {metadataErrors.manifestFileName
                        ? <p className="text-xs text-destructive">{metadataErrors.manifestFileName}</p>
                        : <p className="text-xs text-muted-foreground">JSON root manifest file. Example: metadata.json</p>
                      }
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label>Sidecar file format</Label>
                      <Input
                        value="&lt;document&gt;.json"
                        readOnly
                        className="bg-muted text-muted-foreground cursor-default"
                      />
                      <p className="text-xs text-muted-foreground">Each document can have a sibling JSON file such as file.pdf.json</p>
                    </div>
                  )}
                </div>

                {/* Matching key: editable for root_manifest, read-only for sidecar */}
                <div className="space-y-1">
                  <Label>Matching key</Label>
                  {(cfg.metadataSource || 'root_manifest') === 'root_manifest' ? (
                    <>
                      <Input
                        placeholder="relative_path"
                        value={cfg.matchingKey || ''}
                        onChange={(e) => {
                          handleConfigChange('matchingKey', e.target.value);
                          if (e.target.value.trim()) setMetadataErrors(prev => ({ ...prev, matchingKey: undefined }));
                        }}
                        className={`max-w-xs${metadataErrors.matchingKey ? ' border-destructive' : ''}`}
                      />
                      {metadataErrors.matchingKey
                        ? <p className="text-xs text-destructive">{metadataErrors.matchingKey}</p>
                        : <p className="text-xs text-muted-foreground">Canonical field or alias used to join root manifest rows to files. Use relative_path for recursive folder imports.</p>
                      }
                    </>
                  ) : (
                    <>
                      <Input
                        value="same file name"
                        readOnly
                        className="max-w-xs bg-muted text-muted-foreground cursor-default"
                      />
                      <p className="text-xs text-muted-foreground">Sidecars are attached to the matching document file automatically.</p>
                    </>
                  )}
                </div>

                {/* MetadataFormat — read-only because the schema declares csv/xml
                    deferred, but now bound to config so the key is actually sent
                    instead of being a label with nothing behind it. */}
                {hasField('MetadataFormat') && (
                <div className="space-y-1">
                  <Label>Supported metadata format</Label>
                  <Input
                    value={cfg.metadataFormat || 'json'}
                    readOnly
                    className="max-w-xs bg-muted text-muted-foreground cursor-default"
                  />
                  <p className="text-xs text-muted-foreground">Metadata files are JSON-only in the simplified mode (csv/xml deferred).</p>
                </div>
                )}

                <Separator />

                {/* Declared metadata field mapping */}
                {hasField('MetadataFieldMap') && (
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Declared metadata field mapping</p>
                      <p className="text-xs text-muted-foreground">Define canonical field names, accepted aliases, and target types without editing JSON.</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <input
                        ref={metaSampleFileRef}
                        type="file"
                        accept=".json"
                        className="hidden"
                        onChange={handleMetaSampleFile}
                      />
                      <Button type="button" variant="outline" size="sm" onClick={() => metaSampleFileRef.current?.click()}>
                        Import JSON
                      </Button>
                      <HelpTooltip side="left" content={
                        <div className="space-y-2 text-xs">
                          <p className="font-semibold">Accepted JSON formats</p>
                          <p className="font-medium text-muted-foreground">Structured (recommended):</p>
                          <pre className="bg-muted rounded p-1 whitespace-pre-wrap">{`{
  "MetadataFieldMap": {
    "author": { "aliases": ["Author"], "type": "string" },
    "year":   { "aliases": [],         "type": "integer" }
  }
}`}</pre>
                          <p className="font-medium text-muted-foreground">Flat (value-inferred):</p>
                          <pre className="bg-muted rounded p-1 whitespace-pre-wrap">{`{ "author": "Jane", "year": 2024 }`}</pre>
                        </div>
                      } />
                      <Button type="button" variant="outline" size="sm" onClick={() => setMetaDeclaredFields(prev => [...prev, { canonicalField: '', aliases: '', type: 'string', required: 'optional' }])}>
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Add field
                      </Button>
                    </div>
                  </div>

                  {metaDeclaredFields.length > 0 ? (
                    <div className="border rounded-lg overflow-hidden">
                      {/* Header */}
                      <div className="grid grid-cols-5 gap-4 p-4 border-b font-semibold bg-white text-sm">
                        <div>CANONICAL FIELD</div>
                        <div>ALIASES</div>
                        <div>TYPE</div>
                        <div>REQUIRED</div>
                        <div></div>
                      </div>
                      {/* Rows */}
                      {metaDeclaredFields.map((f, i) => (
                        <div key={i} className="grid grid-cols-5 gap-4 p-4 border-b items-start">
                          <Input
                            placeholder="e.g. claim_id"
                            value={f.canonicalField}
                            onChange={(e) => setMetaDeclaredFields(prev => prev.map((r, idx) => idx === i ? { ...r, canonicalField: e.target.value } : r))}
                          />
                          <Input
                            placeholder="alias1, alias2"
                            value={f.aliases}
                            onChange={(e) => setMetaDeclaredFields(prev => prev.map((r, idx) => idx === i ? { ...r, aliases: e.target.value } : r))}
                          />
                          <Select
                            value={f.type}
                            onValueChange={(v) => setMetaDeclaredFields(prev => prev.map((r, idx) => idx === i ? { ...r, type: v } : r))}
                          >
                            <SelectTrigger className="text-sm">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="string">string</SelectItem>
                              <SelectItem value="integer">integer</SelectItem>
                              <SelectItem value="float">float</SelectItem>
                              <SelectItem value="boolean">boolean</SelectItem>
                              <SelectItem value="list">list</SelectItem>
                              <SelectItem value="date">date</SelectItem>
                              <SelectItem value="datetime">datetime</SelectItem>
                            </SelectContent>
                          </Select>
                          {/* The schema's per-entry required flag: `mandatory`
                              fails intake when the field is absent. Previously
                              never sent, so every field defaulted to optional. */}
                          <Select
                            value={f.required || 'optional'}
                            onValueChange={(v) => setMetaDeclaredFields(prev => prev.map((r, idx) => idx === i ? { ...r, required: v as DeclaredRequirement } : r))}
                          >
                            <SelectTrigger className="text-sm">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="optional">optional</SelectItem>
                              <SelectItem value="mandatory">mandatory</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setMetaDeclaredFields(prev => prev.filter((_, idx) => idx !== i))}
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground py-1">No declared fields yet. External metadata will only keep protected/system keys unless you define field mappings.</p>
                  )}
                </div>
                )}
              {/* Security field mapping — SecurityFieldMap in the ingest capability
                  schema. Canonical names are fixed by the schema's vocabulary, so
                  rows are toggled on/off rather than typed; the worker captures a
                  value only for a key declared here. */}
              {hasField('SecurityFieldMap') && securityVocabulary.keys.length > 0 && (<>
              <Separator />
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium">Security field mapping</p>
                  <p className="text-xs text-muted-foreground">
                    Declare which canonical security keys are read from incoming metadata. Nothing is captured for a key left undeclared.
                  </p>
                </div>

                {/* Opt in before the table appears — a list of vocabulary rows is
                    noise for the many profiles that capture no security data. */}
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={securityMappingEnabled}
                    onCheckedChange={(v) => {
                      setSecurityMappingEnabled(!!v);
                      if (v) {
                        // The backend requires every always-mandatory key to be
                        // declared the moment this map is used at all, so seed
                        // them rather than let the user save an invalid map.
                        setSecDeclaredFields(prev => {
                          const next = prev.map(r => (
                            securityVocabulary.alwaysMandatory.has(r.canonicalField)
                              ? { ...r, required: 'mandatory' as DeclaredRequirement }
                              : r
                          ));
                          for (const key of securityVocabulary.keys) {
                            if (!securityVocabulary.alwaysMandatory.has(key)) continue;
                            if (next.some(r => r.canonicalField === key)) continue;
                            next.push({ canonicalField: key, aliases: '', required: 'mandatory' });
                          }
                          return next;
                        });
                      } else {
                        // Turning it off clears the rows, so the saved
                        // SecurityFieldMap really is empty rather than keeping
                        // declarations the user can no longer see.
                        setSecDeclaredFields([]);
                      }
                    }}
                  />
                  <Label className="font-normal cursor-pointer text-sm">Read security metadata for imported files</Label>
                </div>

                {securityMappingEnabled && (<>
                <div className="border rounded-lg overflow-hidden">
                  <div className="grid grid-cols-[auto_1.2fr_1.5fr_1fr] gap-4 p-4 border-b font-semibold bg-white text-sm">
                    <div className="w-5" />
                    <div>CANONICAL FIELD</div>
                    <div>ALIASES</div>
                    <div>REQUIRED</div>
                  </div>
                  {securityVocabulary.keys.map((key) => {
                    const row = secDeclaredFields.find(r => r.canonicalField === key);
                    const declared = !!row;
                    // The backend pins some keys to `mandatory` whenever the map
                    // is used at all — they cannot be undeclared or downgraded.
                    const pinned = securityVocabulary.alwaysMandatory.has(key);
                    return (
                      <div key={key} className="grid grid-cols-[auto_1.2fr_1.5fr_1fr] gap-4 p-4 border-b items-center">
                        <Checkbox
                          checked={declared}
                          disabled={pinned}
                          onCheckedChange={(v) => setSecDeclaredFields(prev => (
                            v
                              ? [...prev, { canonicalField: key, aliases: '', required: (pinned ? 'mandatory' : 'optional') as DeclaredRequirement }]
                              : prev.filter(r => r.canonicalField !== key)
                          ))}
                        />
                        <div>
                          <p className="text-sm font-mono">{key}</p>
                          {pinned && (
                            <p className="text-xs text-muted-foreground">Always required once security metadata is read.</p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Input
                            placeholder="alias1, alias2"
                            disabled={!declared}
                            value={row?.aliases || ''}
                            onChange={(e) => setSecDeclaredFields(prev => prev.map(r => r.canonicalField === key ? { ...r, aliases: e.target.value } : r))}
                          />
                          {/* The backend names a reserved principal for "open to
                              everyone". Read from the description, not hardcoded,
                              so a renamed convention follows the backend. */}
                          {pinned && securityVocabulary.reservedPrincipal && (
                            <p className="text-xs text-muted-foreground">
                              Use <code className="font-mono">{securityVocabulary.reservedPrincipal}</code> for a document intentionally open to everyone.
                            </p>
                          )}
                        </div>
                        <Select
                          value={pinned ? 'mandatory' : (row?.required || 'optional')}
                          disabled={!declared || pinned}
                          onValueChange={(v) => setSecDeclaredFields(prev => prev.map(r => r.canonicalField === key ? { ...r, required: v as DeclaredRequirement } : r))}
                        >
                          <SelectTrigger className="text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="optional">optional</SelectItem>
                            <SelectItem value="mandatory">mandatory</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                </div>
                {errorsForField(saveErrors.errors, 'SecurityFieldMap').map((err, i) => (
                  <p key={i} className="text-xs text-destructive">{err.message}</p>
                ))}
                </>)}
              </div>
              </>)}
              </div>
            )}
          </div>
          )}
          </>)} {/* end optional metadata import — hidden for S3 */}
        </div>
      );
    }
    // ── end file-share special rendering ────────────────────────────────────

    return (
      <div className="space-y-4">
        {/* Basic Information */}
        <div className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-1">
              <Label htmlFor="connector-name">Import profile name *</Label>
              <DbNameHelpTooltip />
            </div>
            <FieldErrorPopover error={nameError}>
              <Input
                id="connector-name"
                placeholder="e.g. legal_docs_shared_drive"
                value={connectorFormData.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setConnectorFormData(prev => ({ ...prev, name: val }));
                  setNameError("");
                }}
                onBlur={(e) => setNameError(validateDbName(e.target.value))}
                disabled={isEditing}
              />
            </FieldErrorPopover>
          </div>

          <div className="space-y-2">
            <Label htmlFor="connector-description">Description</Label>
            <Input
              id="connector-description"
              placeholder="Enter description"
              value={connectorFormData.description}
              onChange={(e) => setConnectorFormData(prev => ({ ...prev, description: e.target.value }))}
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="connector-type">Type *</Label>
            <Select
              value={selectedConnectorType}
              onValueChange={(value) => handleConnectorTypeSelect(value)}
            >
              <SelectTrigger id="connector-type">
                <SelectValue placeholder="Select connector type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__label_local" disabled className="font-semibold text-xs text-muted-foreground">
                  Local Storage
                </SelectItem>
                {connectorTypes.filter(t => t.category === "Local Storage" && !t.disabled).map(t => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
                <SelectItem value="__label_cloud" disabled className="font-semibold text-xs text-muted-foreground">
                  Cloud Storage
                </SelectItem>
                {connectorTypes.filter(t => t.category === "Cloud Storage").map(t => {
                  const isDisabled = !isConnectorSelectable(t.id);
                  return (
                    <SelectItem key={t.id} value={t.id} disabled={isDisabled}>
                      {t.name}{isDisabled ? ' (Coming Soon)' : ''}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Configuration Fields */}
        <div className="space-y-4">
          <h4 className="font-medium text-sm">Configuration</h4>
          {selectedType.configFields.map((field) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>
                {field.label} {field.required && '*'}
              </Label>
              
              {field.type === 'text' && (
                <>
                  <div className="flex gap-2">
                    <Input
                      id={field.name}
                      placeholder={`Enter ${field.label.toLowerCase()}`}
                      value={(connectorFormData.config as any)?.[field.name] || ''}
                      onChange={(e) => {
                        handleConfigChange(field.name, e.target.value);
                        if (field.name === 'path') {
                          setPathValidation(null);
                          setPathValidationError(null);
                        }
                      }}
                      onBlur={(e) => {
                        if (field.name === 'path' && selectedConnectorType === 'file-share') {
                          const path = e.target.value.trim();
                          if (path && !isValidatingPath) {
                            handleValidateUNCPath();
                          }
                        }
                      }}
                      className="flex-1"
                    />
                    {field.name === 'path' && selectedConnectorType === 'file-share' && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleValidateUNCPath}
                        disabled={isValidatingPath || !connectorFormData.config.path}
                      >
                        {isValidatingPath ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Validating...
                          </>
                        ) : (
                          'Validate'
                        )}
                      </Button>
                    )}
                  </div>
                  {field.name === 'path' && selectedConnectorType === 'file-share' && pathValidation && (
                    <div className={`text-xs p-2 rounded ${pathValidation.accessible ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                      <p className="font-medium">
                        {pathValidation.accessible ? '✓ Path is accessible' : '✗ Path is not accessible'}
                      </p>
                      {pathValidation.accessible && (
                        <p className="mt-1">
                          Read: {pathValidation.read ? 'Yes' : 'No'} | Write: {pathValidation.write ? 'Yes' : 'No'}
                        </p>
                      )}
                    </div>
                  )}
                  {field.name === 'path' && selectedConnectorType === 'file-share' && pathValidationError && (
                    <p className="text-xs text-red-600">{pathValidationError}</p>
                  )}
                </>
              )}
              
              {field.type === 'password' && (
                <Input
                  id={field.name}
                  type="password"
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  value={(connectorFormData.config as any)?.[field.name] || ''}
                  onChange={(e) => handleConfigChange(field.name, e.target.value)}
                />
              )}
              
              {field.type === 'number' && (
                <div className="space-y-2">
                  <Input
                    id={field.name}
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    placeholder={field.name === 'numFiles' ? 'Enter number of files' : `Enter ${field.label.toLowerCase()}`}
                    value={(connectorFormData.config as any)?.[field.name] || ''}
                    onChange={(e) => handleConfigChange(field.name, parseFloat(e.target.value) || '')}
                  />
                  {field.name === 'numFiles' && selectedConnectorType === 'file-share' && (
                    <p className="text-xs text-muted-foreground">
                      Enter the expected number of files in the specified path.
                    </p>
                  )}
                </div>
              )}
              
              {field.type === 'textarea' && (
                <Textarea
                  id={field.name}
                  placeholder={`Enter ${field.label.toLowerCase()}`}
                  value={(connectorFormData.config as any)?.[field.name] || ''}
                  rows={3}
                  onChange={(e) => handleConfigChange(field.name, e.target.value)}
                />
              )}
              
              {field.type === 'select' && field.options && (
                <Select
                  value={(connectorFormData.config as any)?.[field.name] || ''}
                  onValueChange={(value) => handleConfigChange(field.name, value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={`Select ${field.label.toLowerCase()}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              
              {field.type === 'switch' && (
                <div className="flex items-center space-x-2">
                  <Switch
                    id={field.name}
                    checked={(connectorFormData.config as any)?.[field.name] ?? field.default ?? false}
                    onCheckedChange={(checked) => handleConfigChange(field.name, checked)}
                  />
                  <Label htmlFor={field.name} className="text-sm text-muted-foreground">
                    {field.label}
                  </Label>
                </div>
              )}
              
              {field.type === 'slider' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>{field.min}</span>
                    <span>{(connectorFormData.config as any)?.[field.name] || field.default || field.min}</span>
                    <span>{field.max}</span>
                  </div>
                  <Slider
                    value={[(connectorFormData.config as any)?.[field.name] || field.default || field.min]}
                    onValueChange={(value) => handleConfigChange(field.name, value[0])}
                    max={field.max}
                    min={field.min}
                    step={field.step}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Show new connector form
  if (currentView === 'new') {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center space-x-4">
          <Button 
            variant="outline" 
            onClick={() => {
              setCurrentView('landing');
              setSelectedConnectorType("");
              setConnectorFormData({
                name: "",
                description: "",
                type: "",
                config: {},
                status: "inactive",
              });
              setIsEditing(false);
              setEditingConnectorId(null);
              setFileCount(null);
              setMetaDeclaredFields([]);
              setSecDeclaredFields([]);
              setSecurityMappingEnabled(false);
              setAdapterConfigError(null);
              setSchemaValues({});
              // Clear validation state
              setPathValidation(null);
              setPathValidationError(null);
              setNameError("");
            }}
            data-testid="button-back-to-connectors"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Import Connectors
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {isEditing ? "Edit Import Profile" : "Create Profile"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isEditing ? "Modify your connector configuration and settings" : "Configure your data source connection settings"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* Panel 1: Connector Configuration */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Database className="w-5 h-5 mr-2 text-primary" />
                Connector Configuration
              </CardTitle>
              <CardDescription>
                Select a connector type to configure
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Connector Type Selection */}
              {!selectedConnectorType ? (
                <div className="space-y-4">
                  <div className="text-sm font-medium text-muted-foreground">Local Storage</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {connectorTypes.filter(t => t.category === "Local Storage" && !t.disabled).map((type) => {
                      const IconComponent = type.icon;
                      return (
                        <div
                          key={type.id}
                          className="flex items-center space-x-3 p-3 border rounded-lg cursor-pointer hover:bg-primary/5 hover:border-primary transition-colors"
                          onClick={() => handleConnectorTypeSelect(type.id)}
                        >
                          <IconComponent className="w-5 h-5 text-primary" />
                          <div>
                            <div className="font-medium text-sm">{type.name}</div>
                            <div className="text-xs text-muted-foreground">{type.description}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-sm font-medium text-muted-foreground">Cloud Storage</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {connectorTypes.filter(t => t.category === "Cloud Storage").map((type) => {
                      const IconComponent = type.icon;
                      // Roadmap connectors stay visible and greyed out. The state
                      // now follows installed workers instead of a static flag.
                      const isDisabled = !isConnectorSelectable(type.id);
                      return (
                        <div
                          key={type.id}
                          className={`flex items-center space-x-3 p-3 border rounded-lg transition-colors ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-primary/5 hover:border-primary'}`}
                          onClick={() => !isDisabled && handleConnectorTypeSelect(type.id)}
                        >
                          <IconComponent className="w-5 h-5 text-primary" />
                          <div>
                            <div className="font-medium text-sm">{type.name}{isDisabled ? ' (Coming Soon)' : ''}</div>
                            <div className="text-xs text-muted-foreground">{type.description}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  {/* Selected Connector Type Header */}
                  <div className="flex items-center justify-between p-3 bg-primary/5 rounded-lg border">
                    <div className="flex items-center space-x-3">
                      {(() => {
                        const selectedType = findConnectorType(selectedConnectorType);
                        if (!selectedType) return null;
                        const IconComponent = selectedType.icon;
                        return (
                          <>
                            <IconComponent className="w-5 h-5 text-primary" />
                            <div>
                              <p className="font-medium text-sm">{selectedType.name}</p>
                              <p className="text-xs text-muted-foreground">{selectedType.category}</p>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedConnectorType("");
                        if (isEditing) {
                          const currentName = connectorFormData.name;
                          const currentDescription = connectorFormData.description;
                          setConnectorFormData(prev => ({ 
                            ...prev, 
                            type: "", 
                            config: {},
                            name: currentName,
                            description: currentDescription
                          }));
                        } else {
                          setConnectorFormData(prev => ({ ...prev, name: "", description: "", type: "", config: {} }));
                        }
                        // Clear validation state when changing connector type
                        setPathValidation(null);
                        setPathValidationError(null);
                      }}
                    >
                      Change
                    </Button>
                  </div>

                  {/* Configuration Form */}
                  {renderConfigurationForm()}

                  {/* Save Button */}
                  <div className="pt-4 border-t">
                    <Button
                      onClick={handleSaveConnector}
                      disabled={!connectorFormData.name || !selectedConnectorType || isSaving}
                      className="w-full"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          {isEditing ? "Updating..." : "Creating..."}
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          {isEditing ? "Update import profile" : "Create import profile"}
                        </>
                      )}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Main landing view
  return (
    <div className="p-4 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Profiles</h1>
          <p className="text-sm text-muted-foreground">
            Manage your data source connections and import profiles
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <Button
            onClick={() => setCurrentView('new')}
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
          {/* Connectors List */}
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Database className="w-12 h-12 text-destructive mb-4" />
              <p className="text-lg font-medium text-red-600 mb-2">Failed to load connectors</p>
              <p className="text-sm text-muted-foreground mb-6">
                {error instanceof Error ? error.message : "An unexpected error occurred"}
              </p>
              <Button onClick={() => window.location.reload()} variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Retry
              </Button>
            </div>
          ) : !hasConnectors ? (
            <div className="text-center py-12">
              <Database className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium text-muted-foreground mb-2">
                No Import Connectors Configured
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Configure your first import connector to enable data source connections
              </p>
              <Button onClick={() => setCurrentView('new')}>
                <Plus className="w-4 h-4 mr-2" />
                Create First Connector
              </Button>
            </div>
          ) : viewMode === 'cards' ? (
            <>
            <DataTableToolbar
                state={dt.state}
                columns={IMPORT_COLUMNS}
                onGlobalSearchChange={dt.setGlobalSearch}
                onGlobalConditionChange={dt.setGlobalCondition}
                onColumnFilterChange={dt.setColumnFilter}
                onColumnFilterRemove={dt.removeColumnFilter}
                onClearAll={dt.clearAllFilters}
                getUniqueValues={getConnectorUniqueValues}
                totalFiltered={filteredConnectors.length}
                totalAll={sortedConnectors.length}
                searchPlaceholder="Search connectors..."
              />
            <div className="grid pt-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedConnectors.length === 0 ? (
                <div className="col-span-full rounded-lg border border-dashed border-muted p-8 text-center">
                  <Database className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
                  <p className="text-lg font-medium text-muted-foreground mb-2">No connectors match your filters.</p>
                </div>
              ) : null}
              {pagedConnectors.map((connector) => (
                <Card key={connector.id} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => handleOpenConnector(connector)}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center space-x-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          {connector.type === 's3' || connector.type === 'gcs' || connector.type === 'azure-blob' ? (
                            <Cloud className="w-5 h-5 text-primary" />
                          ) : (
                            <FileText className="w-5 h-5 text-primary" />
                          )}
                        </div>
                        <div>
                          <h3 className="font-medium text-sm">{connector.name}</h3>
                          <p className="text-xs text-muted-foreground capitalize">{connector.type.replace('-', ' ')}</p>
                        </div>
                      </div>
                      <StatusBadge
                        status={connector.status === "active" ? "success" : "warning"}
                        className="text-xs"
                      >
                        {connector.status}
                      </StatusBadge>
                    </div>
                    {/* <p className="text-sm text-muted-foreground mb-4 line-clamp-2 capitalize">
                      {connector.type ? connector.type.replace(/-/g, ' ') : 'Unknown type'}
                    </p> */}
                    <div className="flex items-center justify-between text-xs text-muted-foreground mb-4">
                      {/* <span>Documents: {connector.documentsCount || 0}</span> */}
                      <span></span>
                      <span>
                        {connector.lastSync ? new Date(connector.lastSync).toLocaleDateString() : "Never synced"}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground break-words mb-2">
                        {connector.description || "No description"}
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenConnector(connector);
                        }}
                      >
                        <FolderOpen className="w-4 h-4 mr-1" />
                        Open
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={(e) => handleDeleteConnector(connector.id, connector.name, e)}
                        disabled={isDeleting === connector.id}
                      >
                        {isDeleting === connector.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <DataTableToolbar
                state={dt.state}
                columns={IMPORT_COLUMNS}
                onGlobalSearchChange={dt.setGlobalSearch}
                onGlobalConditionChange={dt.setGlobalCondition}
                onColumnFilterChange={dt.setColumnFilter}
                onColumnFilterRemove={dt.removeColumnFilter}
                onClearAll={dt.clearAllFilters}
                getUniqueValues={getConnectorUniqueValues}
                totalFiltered={filteredConnectors.length}
                totalAll={sortedConnectors.length}
                searchPlaceholder="Search connectors..."
              />
              <div className="w-full min-w-0 overflow-hidden">
              <Table className="w-full table-fixed" containerClassName="overflow-hidden">
                <TableHeader>
                  <TableRow>
                    {!dt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={65} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={dt.state} columns={IMPORT_COLUMNS} onSort={handleColumnSort} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnectorUniqueValues} />}><ConnectorSortHeader label="Name" field="name" sortField={connSortField} sortDir={connSortDir} onSort={handleConnSort} /></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.description} onResize={(w) => handleColumnResize('description', w)} minWidth={70} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={dt.state} columns={IMPORT_COLUMNS} onSort={handleColumnSort} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnectorUniqueValues} />}><ConnectorSortHeader label="Description" field="description" sortField={connSortField} sortDir={connSortDir} onSort={handleConnSort} /></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('type') && <ResizableTableHead width={columnWidths.type} onResize={(w) => handleColumnResize('type', w)} minWidth={55} columnMenu={<ColumnHeaderMenu columnKey="type" label="Type" state={dt.state} columns={IMPORT_COLUMNS} onSort={handleColumnSort} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getConnectorUniqueValues} />}><ConnectorSortHeader label="Type" field="type" sortField={connSortField} sortDir={connSortDir} onSort={handleConnSort} /></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize('created', w)} minWidth={60} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={dt.state} columns={IMPORT_COLUMNS} onSort={handleColumnSort} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}><ConnectorSortHeader label="Creation Date" field="created" sortField={connSortField} sortDir={connSortDir} onSort={handleConnSort} /></ResizableTableHead>}
                    <ActorAttributionHeader column="created_by_name" initialWidth={80} minWidth={70} controls={{ state: dt.state, columns: IMPORT_COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues: getConnectorUniqueValues }} />
                    {!dt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(w) => handleColumnResize('updated', w)} minWidth={60} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={dt.state} columns={IMPORT_COLUMNS} onSort={handleColumnSort} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}><ConnectorSortHeader label="Modified date" field="updated" sortField={connSortField} sortDir={connSortDir} onSort={handleConnSort} /></ResizableTableHead>}
                    <ActorAttributionHeader column="updated_by_name" initialWidth={80} minWidth={70} controls={{ state: dt.state, columns: IMPORT_COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues: getConnectorUniqueValues }} />
                    <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize('action', w)} minWidth={75} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={dt.state} columns={IMPORT_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedConnectors.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Database className="w-10 h-10 mx-auto opacity-50" />
                          <p className="text-sm font-medium">No connectors match your filters.</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : pagedConnectors.map((connector) => (
                    <TableRow key={connector.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenConnector(connector)}>
                      {!dt.state.hiddenColumns.includes('name') && <TableCell><div className="flex min-w-0 items-center space-x-2"><div className="shrink-0 rounded bg-muted p-1.5"><FileText className="h-4 w-4 text-primary" /></div><p className="min-w-0 truncate font-medium" title={connector.name}>{connector.name}</p></div></TableCell>}
                      {!dt.state.hiddenColumns.includes('description') && <TableCell><p className="truncate text-sm text-muted-foreground" title={connector.description || '-'}>{connector.description || '-'}</p></TableCell>}
                      {!dt.state.hiddenColumns.includes('type') && <TableCell><p className="text-sm break-words capitalize">{connector.type ? connector.type.replace(/-/g, ' ') : ''}</p></TableCell>}
                      {!dt.state.hiddenColumns.includes('created') && <TableCell><span className="whitespace-nowrap text-xs text-muted-foreground">{connector.createdAt ? new Date(connector.createdAt).toLocaleDateString() : '-'}</span></TableCell>}
                      <ActorAttributionCell column="created_by_name" actorId={connector.created_by} actorName={connector.created_by_name} hiddenColumns={dt.state.hiddenColumns} />
                      {!dt.state.hiddenColumns.includes('updated') && <TableCell><span className="whitespace-nowrap text-xs text-muted-foreground">{connector.updatedAt ? new Date(connector.updatedAt).toLocaleDateString() : '-'}</span></TableCell>}
                      <ActorAttributionCell column="updated_by_name" actorId={connector.updated_by} actorName={connector.updated_by_name} hiddenColumns={dt.state.hiddenColumns} />
                      <TableCell>
                        <div className="flex space-x-2">
                          <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleOpenConnector(connector); }}><FolderOpen className="w-4 h-4 mr-1 " />Open</Button>
                          <Button variant="destructive" size="sm" onClick={(e) => handleDeleteConnector(connector.id, connector.name, e)} disabled={isDeleting === connector.id}>
                            {isDeleting === connector.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filteredConnectors.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </div>
          )}
        </CardContent>
      </Card>
      <DeleteConfirmationDialog
        open={deleteConfirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteConfirmOpen(false);
            setDeleteConfirmTarget(null);
          }
        }}
        onConfirm={confirmDeleteConnector}
        title="Delete connector"
        description={`Are you sure you want to delete the import profile? This action cannot be undone.`}
        itemName={deleteConfirmTarget?.name}
        itemLabel="Connector to be deleted:"
        buttonLabel="Delete"
        isDeleting={isDeleting !== null}
      />
    </div>
  );
}