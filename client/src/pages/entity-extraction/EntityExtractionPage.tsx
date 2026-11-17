/**
 * Entity Extraction (Knowledge Graph) profiles.
 *
 * Structure deliberately mirrors the Embedding and Chunking profile pages so the
 * CRUD surface is identical across the platform:
 *
 *   Landing   — PageHeader (icon, title, subtitle; view toggle + Create on the
 *               right, as on Search APIs), Manage | Evaluate tabs, and the
 *               shared `data-table` machinery (toolbar with global search and
 *               per-column filters, resizable + sortable + hideable columns,
 *               pagination). Row actions are Open / Delete.
 *   Editor    — Back button, heading, then the form. Reached by opening a row.
 *   Evaluate  — the store-only runtime preview, on the same `Manage | Evaluate`
 *               pill toggle Chunking and Textprocessing use.
 *
 * The FORM itself is the only part that differs from those pages: it is drawn by
 * the shared `<ProfileFormRenderer>` from a field list assembled in
 * `headless/entityExtractionCatalog.ts`, so no field, engine or ontology pack is
 * hardcoded here.
 *
 * Validation is entirely the backend's. Nothing here blocks a save; a 422 is
 * carried to the field it names by `useProfileSaveErrors`, and lands in the
 * form-level banner when the backend does not name one.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useProfileNameOptions } from '@/hooks/useProfileNameOptions';
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  ColumnHeaderMenu,
  type DataTableColumn,
} from '@/components/ui/data-table';
import {
  Table,
  TableBody,
  TableCell,
  ResizableTableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  FolderOpen,
  Grid3X3,
  List,
  Loader2,
  Network,
  Plus,
  RotateCcw,
  Search,
  Settings,
  TestTube,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActorAttributionCell, ActorAttributionHeader } from '@/components/ActorAttributionColumns';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DeleteConfirmationDialog } from '@/components/ConfirmationDialog';
import { useToast } from '@/hooks/use-toast';
import { ProfileFormRenderer, useProfileSaveErrors } from '@/components/profile-form';
import { buildInitialValues } from '@/types/profileSchema';
import { summarizeErrors, isProfileValidationError } from '@/lib/profileErrors';
import { useCapabilities, mergedInputFields } from '@/contexts/CapabilitiesContext';
import {
  useStrategyCatalog,
  useEntityExtractionProfiles,
  useEntityExtractionProfileConfig,
  useSaveEntityExtractionProfile,
  useDeleteEntityExtractionProfile,
  useRuntimeExtract,
  type EntityExtractionProfileRow,
  type ExtractedEntity,
  type ExtractedRelation,
  type RuntimeUsageRow,
} from '@/hooks/useEntityExtraction';
import {
  buildEntityExtractionFields,
  pruneHiddenValues,
} from './headless/entityExtractionCatalog';
import { ExtractionResultPanel } from './results/ExtractionResultPanel';
import { packVersion, pick } from './results/runtimeResultFormat';

type Tab = 'manage' | 'test';
type SortField = 'name' | 'description' | 'type' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type SortDir = 'asc' | 'desc';

/** Same column set as every other profile page's list. */
const EE_COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'description', label: 'Description', filterable: true, searchable: true },
  { key: 'type', label: 'Type', filterable: true, searchable: true },
  { key: 'created', label: 'Creation Date', filterable: false, searchable: false },
  { key: 'updated', label: 'Modified date', filterable: false, searchable: false },
  { key: 'created_by_name', label: 'Created by', filterable: true, searchable: true },
  { key: 'updated_by_name', label: 'Modified by', filterable: true, searchable: true },
  { key: 'action', label: 'Actions', filterable: false, searchable: false, hideable: false },
];

function SortHeader({
  label,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  label: string;
  field: SortField;
  sortField: SortField;
  sortDir: SortDir;
  onSort: (field: SortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
    >
      {label}
      {active ? (
        sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
      ) : (
        <ArrowUpDown className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      )}
    </button>
  );
}

function getFieldValue(item: EntityExtractionProfileRow, key: string): string {
  switch (key) {
    case 'name':
      return item.name ?? '';
    case 'description':
      return item.description ?? '';
    case 'type':
      return item.type ?? '';
    case 'created_by_name':
      return item.created_by_name ?? '';
    case 'updated_by_name':
      return item.updated_by_name ?? '';
    default:
      return '';
  }
}

const dateOf = (row: EntityExtractionProfileRow, which: 'created' | 'updated') =>
  new Date((which === 'created' ? row.created_at : row.updated_at || row.created_at) || 0).getTime();

const formatDate = (value: string | undefined) =>
  value ? new Date(value).toLocaleDateString() : '-';

export default function EntityExtractionPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('manage');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');

  // ── Form definition (backend-owned) ────────────────────────────────────────
  const { data: catalog, isLoading: catalogLoading, error: catalogError } = useStrategyCatalog();
  const { entityExtractionCapabilities } = useCapabilities();

  // `listcapability` contributes the required tri-state and per-field help. It
  // is optional — the form renders in full from the catalog alone if the
  // capability type is not served.
  const capabilityFields = useMemo(() => {
    const merged = {} as ReturnType<typeof mergedInputFields>;
    for (const row of entityExtractionCapabilities) Object.assign(merged, mergedInputFields(row));
    return merged;
  }, [entityExtractionCapabilities]);

  // `graph_scope` names a kg_scope profile — offer the saved ones as a picker.
  const profileOptions = useProfileNameOptions(
    (catalog?.config_fields ?? []).map((f) => (f.type === 'profile' ? f.profile_type : undefined)),
  );
  const inputFields = useMemo(
    () => buildEntityExtractionFields(catalog, capabilityFields, profileOptions),
    [catalog, capabilityFields, profileOptions],
  );

  // ── Profile list + table state ─────────────────────────────────────────────
  const { data: profiles = [], isLoading: profilesLoading, error: profilesError } =
    useEntityExtractionProfiles();

  const dt = useDataTable(10);
  const [sortField, setSortField] = useState<SortField>('updated');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const handleSort = useCallback(
    (field: SortField) => {
      if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortField(field);
        setSortDir('asc');
      }
    },
    [sortField],
  );

  const handleColumnSort = useCallback(
    (key: string, dir: 'asc' | 'desc') => {
      handleSort(key as SortField);
      dt.setSort(key, dir);
    },
    [handleSort, dt.setSort],
  );

  const [columnWidths, setColumnWidths] = useState({
    name: 200,
    description: 250,
    type: 150,
    created: 120,
    updated: 120,
    action: 180,
  });

  const handleColumnResize = useCallback(
    (column: keyof typeof columnWidths, width: number) => {
      setColumnWidths((prev) => ({ ...prev, [column]: width }));
    },
    [],
  );

  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort((a, b) => {
        let cmp = 0;
        if (sortField === 'name') cmp = a.name.localeCompare(b.name);
        else if (sortField === 'description')
          cmp = (a.description || '').localeCompare(b.description || '');
        else if (sortField === 'type') cmp = (a.type || '').localeCompare(b.type || '');
        else if (sortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
        else if (sortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
        else cmp = dateOf(a, sortField as 'created' | 'updated') - dateOf(b, sortField as 'created' | 'updated');
        return sortDir === 'asc' ? cmp : -cmp;
      }),
    [profiles, sortField, sortDir],
  );

  const filteredProfiles = useMemo(
    () => applyDataTableFilters(sortedProfiles, dt.state, EE_COLUMNS, getFieldValue),
    [sortedProfiles, dt.state],
  );

  const pagedProfiles = useMemo(
    () => paginateData(filteredProfiles, dt.state.page, dt.state.pageSize),
    [filteredProfiles, dt.state.page, dt.state.pageSize],
  );

  const getUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedProfiles.forEach((p) => {
      const v = getFieldValue(p, col);
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  // ── Editor state ───────────────────────────────────────────────────────────
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const saveErrors = useProfileSaveErrors();

  const { data: loadedConfig } = useEntityExtractionProfileConfig(editingName ?? undefined);
  const saveProfile = useSaveEntityExtractionProfile();
  const deleteProfile = useDeleteEntityExtractionProfile();
  const [pendingDelete, setPendingDelete] = useState<EntityExtractionProfileRow | null>(null);

  // Hydrate the editor once the schema and (for an edit) the saved config land.
  useEffect(() => {
    if (!editorOpen) return;
    if (Object.keys(inputFields).length === 0) return;
    if (editingName && !loadedConfig) return;
    setValues(buildInitialValues(inputFields, editingName ? loadedConfig : undefined));
  }, [editorOpen, editingName, loadedConfig, inputFields]);

  const openCreate = () => {
    saveErrors.clear();
    setEditingName(null);
    setProfileName('');
    setValues(buildInitialValues(inputFields));
    setEditorOpen(true);
  };

  const openProfile = (row: EntityExtractionProfileRow) => {
    saveErrors.clear();
    setEditingName(row.name);
    setProfileName(row.name);
    setValues({});
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingName(null);
    setProfileName('');
    setValues({});
    saveErrors.clear();
  };

  const handleSave = async () => {
    saveErrors.clear();
    try {
      await saveProfile.mutateAsync({
        name: profileName.trim(),
        config: pruneHiddenValues(values, catalog),
        isEdit: Boolean(editingName),
      });
      toast({
        title: editingName ? 'Profile updated' : 'Profile created',
        description: profileName.trim(),
      });
      closeEditor();
    } catch (error) {
      // The backend answers an invalid config with a 422 whose body carries the
      // reason. Surface it verbatim rather than composing our own wording.
      if (isProfileValidationError(error)) saveErrors.set(error.fieldErrors);
      toast({
        title: 'Could not save the profile',
        description: summarizeErrors(error, 'The backend rejected this configuration.'),
        variant: 'destructive',
      });
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const name = pendingDelete.name;
    setPendingDelete(null);
    try {
      await deleteProfile.mutateAsync(name);
      toast({ title: 'Profile deleted', description: name });
      if (editingName === name) closeEditor();
    } catch (error) {
      toast({
        title: 'Could not delete the profile',
        description: summarizeErrors(error, 'The backend rejected the delete.'),
        variant: 'destructive',
      });
    }
  };

  // ── Evaluate tab ───────────────────────────────────────────────────────────
  const runtime = useRuntimeExtract();
  const [sampleText, setSampleText] = useState('');
  const [testProfile, setTestProfile] = useState<string>('');

  const runPreview = () => {
    if (!sampleText.trim()) return;
    runtime.reset();
    // An unsaved editor config can be previewed directly; otherwise a saved
    // profile is named. The backend accepts exactly one of the two.
    if (testProfile === '__editor__') {
      runtime.run({ config: pruneHiddenValues(values, catalog), sampleText });
    } else {
      runtime.run({ profileName: testProfile, sampleText });
    }
  };

  const result = runtime.result;
  const entities = (result?.entities || []) as ExtractedEntity[];
  const relations = (result?.relations || []) as ExtractedRelation[];
  const usage = (result?.usage || []) as RuntimeUsageRow[];

  const catalogUnavailable =
    Boolean(catalogError) || (!catalogLoading && !catalog?.config_fields?.length);

  // ───────────────────────────────────────────────────────────────────────────
  // Editor view — a full page with a Back button, as on every other profile page
  // ───────────────────────────────────────────────────────────────────────────
  if (activeTab === 'manage' && editorOpen) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center space-x-4">
          <Button
            variant="outline"
            className="group gap-2 pr-4 transition-all duration-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700"
            onClick={closeEditor}
            data-testid="button-back-to-entity-extraction"
          >
            <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
            Back
          </Button>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              {editingName ? 'Edit Entity Extraction Profile' : 'Create Entity Extraction Profile'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {editingName
                ? 'Modify your entity extraction configuration and settings'
                : 'Configure your entity extraction settings and parameters'}
            </p>
          </div>
        </div>

        <div className="w-full">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Network className="h-5 w-5" />
                Extraction Configuration
              </CardTitle>
              <CardDescription>
                Configure the extraction settings for this profile
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="ee-profile-name" className="text-sm font-medium">
                  Profile name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ee-profile-name"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  disabled={Boolean(editingName)}
                  className="h-9"
                />
              </div>

              {catalogLoading ? (
                <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading the strategy catalog…
                </div>
              ) : (
                <ProfileFormRenderer
                  inputFields={inputFields}
                  values={values}
                  onChange={setValues}
                  errors={saveErrors.errors}
                  disabled={saveProfile.isPending}
                />
              )}

              {/* No hand-written "you will need a connection" hint here: the
                  connection field carries the backend's own description and its
                  conditional-required marker, and the 422 states the rule in the
                  backend's wording if the save is attempted without one. */}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="outline" onClick={closeEditor} disabled={saveProfile.isPending}>
                  Cancel
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={saveProfile.isPending || !profileName.trim()}
                >
                  {saveProfile.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingName ? 'Save changes' : 'Create profile'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Landing view
  // ───────────────────────────────────────────────────────────────────────────
  const hasProfiles = profiles.length > 0;

  return (
    <div className="min-h-full bg-muted/30">
      {/* Page header — same layout as Search APIs: icon, title, subtitle, actions on the right */}
      <PageHeader
        title="Entity Extraction"
        subtitle={
          activeTab === 'manage'
            ? 'Manage your entity extraction profiles for the knowledge graph.'
            : 'Preview a profile on sample text — nothing is written to the graph.'
        }
        icon={Network}
        iconVariant="primary"
        actions={
          activeTab === 'manage' ? (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border bg-card p-0.5 shadow-sm">
                <Button
                  variant={viewMode === 'cards' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('cards')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="Cards view"
                >
                  <Grid3X3 className="w-4 h-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('list')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="List view"
                >
                  <List className="w-4 h-4" />
                </Button>
              </div>
              <Button size="sm" className="gap-1.5 rounded-lg" onClick={openCreate} disabled={catalogUnavailable}>
                <Plus className="w-4 h-4" />
                Create Profile
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="p-6 space-y-6">
      {/* Manage | Evaluate — same tab strip as Search APIs */}
      <div className="inline-flex h-10 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('manage')}
          className={`flex h-8 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === 'manage' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Settings className="w-4 h-4" />
          Manage
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('test')}
          className={`flex h-8 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === 'test' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <TestTube className="w-4 h-4" />
          Evaluate
        </button>
      </div>

      {catalogUnavailable && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            The entity-extraction strategy catalog could not be loaded, so the form has no
            vocabularies to offer. Profiles cannot be created until it is reachable.
          </AlertDescription>
        </Alert>
      )}

      {/* ── MANAGE ─────────────────────────────────────────────────────────── */}
      {activeTab === 'manage' && (
        <Card>
          <CardContent className="p-6">
            {profilesLoading ? (
              <div className="text-center py-12">
                <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
                <p className="text-muted-foreground">Loading entity extraction profiles...</p>
              </div>
            ) : profilesError ? (
              <div className="text-center py-12">
                <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                  <AlertCircle className="w-6 h-6 text-red-600" />
                </div>
                <p className="text-lg font-medium text-red-600 mb-2">Failed to load profiles</p>
                <p className="text-sm text-muted-foreground mb-6">
                  {(profilesError as Error).message ||
                    'Unable to connect to the entity extraction service. Please try again.'}
                </p>
                <Button onClick={() => window.location.reload()} variant="outline">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Retry
                </Button>
              </div>
            ) : !hasProfiles ? (
              <div className="text-center py-12">
                <Network className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  No Entity Extraction Profiles Configured
                </p>
                <p className="text-sm text-muted-foreground mb-6">
                  Configure your first entity extraction profile to get started
                </p>
                <Button onClick={openCreate} disabled={catalogUnavailable}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create First Profile
                </Button>
              </div>
            ) : viewMode === 'cards' ? (
              <>
                <DataTableToolbar
                  state={dt.state}
                  columns={EE_COLUMNS}
                  onGlobalSearchChange={dt.setGlobalSearch}
                  onGlobalConditionChange={dt.setGlobalCondition}
                  onColumnFilterChange={dt.setColumnFilter}
                  onColumnFilterRemove={dt.removeColumnFilter}
                  onClearAll={dt.clearAllFilters}
                  getUniqueValues={getUniqueValues}
                  totalFiltered={filteredProfiles.length}
                  totalAll={sortedProfiles.length}
                  searchPlaceholder="Search profiles..."
                />
                {filteredProfiles.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                    <Search className="w-12 h-12 mb-4 opacity-50" />
                    <p className="text-lg font-medium mb-2">No profiles match your filters.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 pt-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredProfiles.map((profile) => (
                      <Card
                        key={profile.id}
                        className="transition-all hover:shadow-md cursor-pointer"
                        onClick={() => openProfile(profile)}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-center space-x-3">
                            <div className="p-2 bg-muted rounded-lg">
                              <Network className="w-5 h-5 text-muted-foreground" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <CardTitle className="text-base truncate">{profile.name}</CardTitle>
                              <CardDescription className="truncate">
                                {profile.type}
                              </CardDescription>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <div className="flex items-center justify-between mb-4">
                            {/* Only rendered when the API actually returns one. */}
                            {profile.queue_name ? (
                              <Badge variant="secondary">{profile.queue_name}</Badge>
                            ) : (
                              <span />
                            )}
                            <span className="text-xs text-muted-foreground">
                              {formatDate(profile.created_at)}
                            </span>
                          </div>

                          <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                            {profile.description || '-'}
                          </p>

                          <div className="flex space-x-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                openProfile(profile);
                              }}
                            >
                              <FolderOpen className="w-4 h-4 mr-1" />
                              Open
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingDelete(profile);
                              }}
                              disabled={deleteProfile.isPending}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <DataTableToolbar
                  state={dt.state}
                  columns={EE_COLUMNS}
                  onGlobalSearchChange={dt.setGlobalSearch}
                  onGlobalConditionChange={dt.setGlobalCondition}
                  onColumnFilterChange={dt.setColumnFilter}
                  onColumnFilterRemove={dt.removeColumnFilter}
                  onClearAll={dt.clearAllFilters}
                  getUniqueValues={getUniqueValues}
                  totalFiltered={filteredProfiles.length}
                  totalAll={sortedProfiles.length}
                  searchPlaceholder="Search profiles..."
                />
                {pagedProfiles.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                    <Search className="w-12 h-12 mb-4 opacity-50" />
                    <p className="text-lg font-medium mb-2">No profiles match your filters.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table className="table-fixed">
                      <TableHeader>
                        <TableRow>
                          {!dt.state.hiddenColumns.includes('name') && (
                            <ResizableTableHead
                              width={columnWidths.name}
                              onResize={(width) => handleColumnResize('name', width)}
                              minWidth={150}
                              columnMenu={
                                <ColumnHeaderMenu
                                  columnKey="name"
                                  label="Name"
                                  state={dt.state}
                                  columns={EE_COLUMNS}
                                  onSort={handleColumnSort}
                                  onFilterChange={dt.setColumnFilter}
                                  onFilterRemove={dt.removeColumnFilter}
                                  onToggleHidden={dt.toggleHiddenColumn}
                                  onShowAll={dt.showAllColumns}
                                  getUniqueValues={getUniqueValues}
                                />
                              }
                            >
                              <SortHeader
                                label="Name"
                                field="name"
                                sortField={sortField}
                                sortDir={sortDir}
                                onSort={handleSort}
                              />
                            </ResizableTableHead>
                          )}
                          {!dt.state.hiddenColumns.includes('description') && (
                            <ResizableTableHead
                              width={columnWidths.description}
                              onResize={(width) => handleColumnResize('description', width)}
                              minWidth={200}
                              columnMenu={
                                <ColumnHeaderMenu
                                  columnKey="description"
                                  label="Description"
                                  state={dt.state}
                                  columns={EE_COLUMNS}
                                  onSort={handleColumnSort}
                                  onFilterChange={dt.setColumnFilter}
                                  onFilterRemove={dt.removeColumnFilter}
                                  onToggleHidden={dt.toggleHiddenColumn}
                                  onShowAll={dt.showAllColumns}
                                  getUniqueValues={getUniqueValues}
                                />
                              }
                            >
                              <SortHeader
                                label="Description"
                                field="description"
                                sortField={sortField}
                                sortDir={sortDir}
                                onSort={handleSort}
                              />
                            </ResizableTableHead>
                          )}
                          {!dt.state.hiddenColumns.includes('type') && (
                            <ResizableTableHead
                              width={columnWidths.type}
                              onResize={(width) => handleColumnResize('type', width)}
                              minWidth={150}
                              columnMenu={
                                <ColumnHeaderMenu
                                  columnKey="type"
                                  label="Type"
                                  state={dt.state}
                                  columns={EE_COLUMNS}
                                  onSort={handleColumnSort}
                                  onFilterChange={dt.setColumnFilter}
                                  onFilterRemove={dt.removeColumnFilter}
                                  onToggleHidden={dt.toggleHiddenColumn}
                                  onShowAll={dt.showAllColumns}
                                  getUniqueValues={getUniqueValues}
                                />
                              }
                            >
                              <SortHeader
                                label="Type"
                                field="type"
                                sortField={sortField}
                                sortDir={sortDir}
                                onSort={handleSort}
                              />
                            </ResizableTableHead>
                          )}
                          {!dt.state.hiddenColumns.includes('created') && (
                            <ResizableTableHead
                              width={columnWidths.created}
                              onResize={(width) => handleColumnResize('created', width)}
                              minWidth={120}
                              columnMenu={
                                <ColumnHeaderMenu
                                  columnKey="created"
                                  label="Creation Date"
                                  state={dt.state}
                                  columns={EE_COLUMNS}
                                  onSort={handleColumnSort}
                                  onFilterChange={dt.setColumnFilter}
                                  onFilterRemove={dt.removeColumnFilter}
                                  onToggleHidden={dt.toggleHiddenColumn}
                                  onShowAll={dt.showAllColumns}
                                  filterable={false}
                                />
                              }
                            >
                              <SortHeader
                                label="Creation Date"
                                field="created"
                                sortField={sortField}
                                sortDir={sortDir}
                                onSort={handleSort}
                              />
                            </ResizableTableHead>
                          )}
                          <ActorAttributionHeader column="created_by_name" controls={{ state: dt.state, columns: EE_COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues }} />
                          {!dt.state.hiddenColumns.includes('updated') && (
                            <ResizableTableHead
                              width={columnWidths.updated}
                              onResize={(width) => handleColumnResize('updated', width)}
                              minWidth={120}
                              columnMenu={
                                <ColumnHeaderMenu
                                  columnKey="updated"
                                  label="Modified date"
                                  state={dt.state}
                                  columns={EE_COLUMNS}
                                  onSort={handleColumnSort}
                                  onFilterChange={dt.setColumnFilter}
                                  onFilterRemove={dt.removeColumnFilter}
                                  onToggleHidden={dt.toggleHiddenColumn}
                                  onShowAll={dt.showAllColumns}
                                  filterable={false}
                                />
                              }
                            >
                              <SortHeader
                                label="Modified date"
                                field="updated"
                                sortField={sortField}
                                sortDir={sortDir}
                                onSort={handleSort}
                              />
                            </ResizableTableHead>
                          )}
                          <ActorAttributionHeader column="updated_by_name" controls={{ state: dt.state, columns: EE_COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues }} />
                          <ResizableTableHead
                            width={columnWidths.action}
                            onResize={(width) => handleColumnResize('action', width)}
                            minWidth={180}
                            columnMenu={
                              <ColumnHeaderMenu
                                columnKey="action"
                                label="Actions"
                                state={dt.state}
                                columns={EE_COLUMNS}
                                onFilterChange={dt.setColumnFilter}
                                onFilterRemove={dt.removeColumnFilter}
                                onToggleHidden={dt.toggleHiddenColumn}
                                onShowAll={dt.showAllColumns}
                                filterable={false}
                                hideable={false}
                              />
                            }
                          >
                            Actions
                          </ResizableTableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedProfiles.map((profile) => (
                          <TableRow
                            key={profile.id}
                            className="hover:bg-muted/50 cursor-pointer"
                            onClick={() => openProfile(profile)}
                          >
                            {!dt.state.hiddenColumns.includes('name') && (
                              <TableCell>
                                <div className="flex space-x-3">
                                  <div className="p-1.5 bg-muted rounded">
                                    <Network className="w-4 h-4 text-muted-foreground" />
                                  </div>
                                  <div>
                                    <p className="font-medium">{profile.name}</p>
                                  </div>
                                </div>
                              </TableCell>
                            )}
                            {!dt.state.hiddenColumns.includes('description') && (
                              <TableCell>
                                <p className="text-sm text-muted-foreground break-words line-clamp-2">
                                  {profile.description || '-'}
                                </p>
                              </TableCell>
                            )}
                            {!dt.state.hiddenColumns.includes('type') && (
                              <TableCell>
                                <p className="text-sm">{profile.type || ''}</p>
                              </TableCell>
                            )}
                            {!dt.state.hiddenColumns.includes('created') && (
                              <TableCell>
                                <span className="text-sm text-muted-foreground">
                                  {formatDate(profile.created_at)}
                                </span>
                              </TableCell>
                            )}
                            <ActorAttributionCell column="created_by_name" actorId={profile.created_by} actorName={profile.created_by_name} hiddenColumns={dt.state.hiddenColumns} />
                            {!dt.state.hiddenColumns.includes('updated') && (
                              <TableCell>
                                <span className="text-sm text-muted-foreground">
                                  {formatDate(profile.updated_at || profile.created_at)}
                                </span>
                              </TableCell>
                            )}
                            <ActorAttributionCell column="updated_by_name" actorId={profile.updated_by} actorName={profile.updated_by_name} hiddenColumns={dt.state.hiddenColumns} />
                            <TableCell>
                              <div className="flex space-x-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openProfile(profile);
                                  }}
                                >
                                  <FolderOpen className="w-4 h-4 mr-1" />
                                  Open
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDelete(profile);
                                  }}
                                  disabled={deleteProfile.isPending}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <DataTablePagination
                  page={dt.state.page}
                  pageSize={dt.state.pageSize}
                  total={filteredProfiles.length}
                  onPageChange={dt.setPage}
                  onPageSizeChange={dt.setPageSize}
                  pageSizeOptions={[5, 10, 25]}
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── EVALUATE ───────────────────────────────────────────────────────── */}
      {activeTab === 'test' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Sample input</CardTitle>
              <CardDescription>
                A store-only preview — it runs the extractor and shows what it found. No
                pipeline run is created and nothing is written to the graph.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">Configuration</Label>
                <Select value={testProfile} onValueChange={setTestProfile}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder="Select a saved profile" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.keys(values).length > 0 && (
                      <SelectItem value="__editor__" className="text-sm">
                        Unsaved config from the editor
                      </SelectItem>
                    )}
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.name} className="text-sm">
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ee-sample" className="text-sm font-medium">
                  Sample text
                </Label>
                <Textarea
                  id="ee-sample"
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  placeholder="Paste a paragraph to extract entities and relations from…"
                  className="min-h-[220px] text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={runPreview}
                  disabled={!sampleText.trim() || !testProfile || runtime.isRunning}
                >
                  {runtime.isRunning ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Running…
                    </>
                  ) : (
                    <>
                      <TestTube className="mr-2 h-4 w-4" /> Run extraction
                    </>
                  )}
                </Button>
                {runtime.taskId && (
                  <Button variant="ghost" size="sm" onClick={runtime.reset}>
                    <RotateCcw className="mr-2 h-3.5 w-3.5" /> Clear
                  </Button>
                )}
              </div>

              {runtime.dispatchError && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    {summarizeErrors(runtime.dispatchError, 'The preview could not be dispatched.')}
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base">Extraction result</CardTitle>
                {result?.ontology_pack && (
                  <Badge variant="secondary" className="text-xs">
                    {String(result.ontology_pack)}
                    {/* `ontology_version` is the worker's own key. */}
                    {packVersion(result) && ` · v${packVersion(result)}`}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!runtime.taskId ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Pick a configuration, paste some text, and run the extraction.
                </p>
              ) : runtime.isRunning ? (
                <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Waiting for the extraction worker…</span>
                  <span className="text-xs">Task {runtime.taskId}</span>
                </div>
              ) : runtime.isFailed ? (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    {String(
                      pick(runtime.statusPayload?.error, runtime.statusPayload?.message) ??
                        'The extraction failed.',
                    )}
                  </AlertDescription>
                </Alert>
              ) : !result ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  The worker reported “{runtime.status ?? 'unknown'}” but returned no entities.
                </p>
              ) : (
                <ExtractionResultPanel
                  result={result}
                  entities={entities}
                  relations={relations}
                  usage={usage}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <DeleteConfirmationDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        onConfirm={handleDelete}
        title="Delete Entity Extraction Profile"
        description="Are you sure you want to delete this entity extraction profile? Pipelines still bound to it will fail until they are pointed at another profile. This action cannot be undone."
        itemName={pendingDelete?.name}
        itemLabel="Profile to be deleted:"
        buttonLabel="Delete Profile"
        isDeleting={deleteProfile.isPending}
      />
      </div>
    </div>
  );
}
