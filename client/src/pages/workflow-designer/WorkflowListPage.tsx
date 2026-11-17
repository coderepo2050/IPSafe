import { useEffect, useState, useMemo, useCallback } from 'react';
import { useLocation } from 'wouter';
import {
  IconAdd,
  IconFolder,
  IconDelete,
  IconSearch,
  IconRefresh,
  IconWorkflow,
  IconArrowUp,
  IconArrowDown,
  IconSortNeutral,
  IconLoading,
  IconStages as IconLayers,
} from '@/lib/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { workflowApi } from './workflowApi';
import { useWorkflowStore } from './workflowStore';
import type { WorkflowDesign } from './types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActorAttributionCell, ActorAttributionHeader } from '@/components/ActorAttributionColumns';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, ResizableTableHead,
  TableHeader, TableRow,
} from '@/components/ui/table';
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  DataTableShell,
  ColumnHeaderMenu,
  type DataTableColumn,
} from '@/components/ui/data-table';
import { DeleteConfirmationDialog } from '@/components/ConfirmationDialog';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Rocket, CheckCircle2, XCircle, Ban, Trash2, Clock, RefreshCw, Loader2 } from 'lucide-react';

type SortField = 'name' | 'date' | 'created_by_name' | 'updated_by_name';
type SortDir = 'asc' | 'desc';

const WF_COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'description', label: 'Description', filterable: true, searchable: true },
  { key: 'created', label: 'Creation Date', filterable: false, searchable: false },
  { key: 'created_by_name', label: 'Created by', filterable: true, searchable: true },
  { key: 'updated_by_name', label: 'Modified by', filterable: true, searchable: true },
  { key: 'actions', label: 'Actions', filterable: false, searchable: false, hideable: false },
];

function SortHeader({
  label, field, sortField, sortDir, onSort,
}: { label: string; field: SortField; sortField: SortField; sortDir: SortDir; onSort: (f: SortField) => void }) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors"
    >
      {label}
      {active
        ? sortDir === 'asc' ? <IconArrowUp className="w-3 h-3" /> : <IconArrowDown className="w-3 h-3" />
        : <IconSortNeutral className="w-3 h-3 opacity-40 group-hover:opacity-70" />
      }
    </button>
  );
}

export default function WorkflowListPage() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [designs, setDesigns] = useState<WorkflowDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [workflowToDelete, setWorkflowToDelete] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const buildStatus = useWorkflowStore((s) => s.buildStatus);
  const setBuildStatus = useWorkflowStore((s) => s.setBuildStatus);
  const buildHistory = useWorkflowStore((s) => s.buildHistory);
  const clearBuildHistory = useWorkflowStore((s) => s.clearBuildHistory);
  const [buildActivityOpen, setBuildActivityOpen] = useState(false);

  const activeBuild = buildHistory.find((e) => e.status === 'building');

  // ── Registration tracking ──────────────────────────────────────────────
  // A freshly-built pipeline is not "Published" immediately — Airflow registers
  // it asynchronously. The inactive-list API reports the real state via a
  // `status` field ("registering" while in flight). We map pipeline_name → status
  // and reconcile it against each successful build (matched by dagId) so the
  // Builds popover shows "Registering" → "Registered" instead of an assumed badge.
  const [inactiveStatusMap, setInactiveStatusMap] = useState<Record<string, string>>({});
  const [regRefreshing, setRegRefreshing] = useState(false);
  const [regLastRefreshed, setRegLastRefreshed] = useState<number | null>(null);

  const hasSuccessfulBuilds = buildHistory.some((e) => e.status === 'success' && e.dagId);

  const refreshRegistration = useCallback(async () => {
    setRegRefreshing(true);
    try {
      const list = await workflowApi.listInactivePipelines();
      const map: Record<string, string> = {};
      for (const p of list) {
        const name = p?.pipeline_name || p?.process_name || p?.name;
        if (name) map[String(name)] = String(p?.status || 'registering').toLowerCase();
      }
      setInactiveStatusMap(map);
      setRegLastRefreshed(Date.now());
    } catch (err) {
      // Keep the previous map on transient failures — don't flip badges to a wrong state.
      console.warn('[WorkflowList] Failed to refresh registration status:', err);
    } finally {
      setRegRefreshing(false);
    }
  }, []);

  // Returns 'registering' | 'registered' for a successful build, else null.
  // If the dagId is no longer in the inactive-list, it has finished registering
  // (moved to the active list), so it counts as registered.
  const registrationStateFor = useCallback(
    (entry: typeof buildHistory[number]): 'registering' | 'registered' | null => {
      if (entry.status !== 'success' || !entry.dagId) return null;
      const s = inactiveStatusMap[entry.dagId];
      if (s === 'registering') return 'registering';
      return 'registered';
    },
    [inactiveStatusMap]
  );

  // Refresh on mount and whenever the popover opens (only if there's anything to track).
  useEffect(() => {
    if (hasSuccessfulBuilds) refreshRegistration();
  }, [hasSuccessfulBuilds, buildActivityOpen, refreshRegistration]);

  // Poll every 2 minutes while there are successful builds to keep statuses fresh.
  useEffect(() => {
    if (!hasSuccessfulBuilds) return;
    const id = setInterval(refreshRegistration, 2 * 60 * 1000);
    return () => clearInterval(id);
  }, [hasSuccessfulBuilds, refreshRegistration]);

  const dt = useDataTable(10);

  const getWfFieldValue = (item: WorkflowDesign, key: string): string => {
    switch (key) {
      case 'name': return item.template_name ?? '';
      case 'description': return item.description ?? '';
      case 'created_by_name': return item.created_by_name ?? '';
      case 'updated_by_name': return item.updated_by_name ?? '';
      default: return '';
    }
  };

  // Versions modal state
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versionsModalTemplate, setVersionsModalTemplate] = useState<string | null>(null);
  const [templateVersions, setTemplateVersions] = useState<Record<string, any[]>>({});
  const [loadingVersions, setLoadingVersions] = useState<Set<string>>(new Set());

  // Fetch template versions
  const fetchTemplateVersions = async (templateName: string) => {
    setLoadingVersions(prev => new Set(prev).add(templateName));
    try {
      const response: any = await workflowApi.listDesignVersions(templateName);
      // Handle various API response formats: array directly, or wrapped in {versions: [...]}
      const versions = Array.isArray(response)
        ? response
        : (response?.versions ?? response?.data ?? []);
      setTemplateVersions(prev => ({ ...prev, [templateName]: versions }));
    } catch (err) {
      console.error('Failed to load versions for', templateName, err);
      setTemplateVersions(prev => ({ ...prev, [templateName]: [] }));
    } finally {
      setLoadingVersions(prev => {
        const s = new Set(prev);
        s.delete(templateName);
        return s;
      });
    }
  };
  const [columnWidths, setColumnWidths] = useState({
    name: 220,
    description: 320,
    created: 160,
    actions: 210,
  });
  const handleColumnResize = useCallback((col: keyof typeof columnWidths, width: number) => {
    setColumnWidths((prev) => ({ ...prev, [col]: width }));
  }, []);

  const resetDesigner = useWorkflowStore((s) => s.resetDesigner);
  const loadWorkflow = useWorkflowStore((s) => s.loadWorkflow);

  useEffect(() => { fetchDesigns(); }, []);

  // Auto-refresh when a build completes
  useEffect(() => {
    if (buildStatus?.status === 'success') {
      fetchDesigns();
    }
  }, [buildStatus?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDesigns = async (showLoading = true): Promise<boolean> => {
    console.log('[WorkflowList] Step 1: fetchDesigns() called - loading designs...');
    if (showLoading) setLoading(true);
    try {
      const data = await workflowApi.listDesigns();
      const all = Array.isArray(data) ? data : [];
      // Only the active version of each design belongs in the list. Older/
      // inactive versions are surfaced via the Versions dialog (which fetches
      // listDesignVersions independently), not the main list. `!== false` keeps
      // rows where the flag is unexpectedly absent rather than hiding them.
      const list = all.filter((d: WorkflowDesign) => d.is_active !== false);
      console.log(`[WorkflowList] Step 2: fetchDesigns() received ${all.length} designs from API, ${list.length} active`);
      setDesigns(list);
      console.log(`[WorkflowList] Step 3: fetchDesigns() setDesigns completed, count: ${list.length}`);
      return true;
    } catch (err: any) {
      console.error('[WorkflowList] Step ERROR: fetchDesigns() failed:', err.message);
      if (showLoading) setDesigns([]);
      return false;
    } finally {
      if (showLoading) setLoading(false);
      console.log('[WorkflowList] Step 4: fetchDesigns() finished - loading=false');
    }
  };

  const handleRefreshDesigns = async () => {
    setIsRefreshing(true);
    try {
      const refreshed = await fetchDesigns(false);
      toast(refreshed
        ? { title: 'Workflows refreshed', description: 'The workflow list is up to date.' }
        : { title: 'Refresh failed', description: 'Could not refresh workflows. Please try again.', variant: 'destructive' }
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleNewWorkflow = () => { resetDesigner(); setLocation('/workflow-designer/canvas'); };

  const handleOpenWorkflow = async (name: string) => {
    setOpeningId(name);
    try {
      await loadWorkflow(name);
      setLocation('/workflow-designer/canvas');
    } catch (err: any) {
      toast({
        title: 'Failed to open workflow',
        description: err?.message || `Could not load "${name}". The template may not exist on the server.`,
        variant: 'destructive',
      });
    } finally {
      setOpeningId(null);
    }
  };

  const handleDeleteClick = (name: string) => { setWorkflowToDelete(name); setDeleteConfirmOpen(true); };

  const handleDeleteConfirm = async () => {
    console.log('[WorkflowList] DELETE Step 0: handleDeleteConfirm() started');
    if (!workflowToDelete) {
      console.log('[WorkflowList] DELETE Step ERROR: workflowToDelete is null, aborting');
      return;
    }
    setIsDeleting(true);
    const deletedName = workflowToDelete;
    const currentCount = designs.length;
    console.log(`[WorkflowList] DELETE Step 1: Starting delete for "${deletedName}", current grid count: ${currentCount}`);
    
    try {
      console.log(`[WorkflowList] DELETE Step 2: Calling workflowApi.deleteDesign("${deletedName}")...`);
      await workflowApi.deleteDesign(deletedName);
      console.log(`[WorkflowList] DELETE Step 3: API delete returned successfully`);
      
      // Optimistic UI update: immediately remove from local state
      console.log(`[WorkflowList] DELETE Step 4: Optimistic UI update - filtering out "${deletedName}" from local state`);
      setDesigns((prev) => {
        const newList = prev.filter((d) => d.template_name !== deletedName);
        console.log(`[WorkflowList] DELETE Step 5: Local state updated, count: ${prev.length} -> ${newList.length}`);
        return newList;
      });
      
      toast({ title: 'Workflow deleted', description: `"${deletedName}" removed.`, duration: 3000 });
      setDeleteConfirmOpen(false);
      setWorkflowToDelete(null);
      
      // Background refresh to sync with server (with small delay for backend consistency)
      console.log('[WorkflowList] DELETE Step 6: Scheduling background refresh in 500ms...');
      setTimeout(() => {
        console.log('[WorkflowList] DELETE Step 7: Background refresh starting...');
        fetchDesigns();
      }, 500);
      
    } catch (err: any) {
      console.error(`[WorkflowList] DELETE Step ERROR: Delete failed for "${deletedName}":`, err.message);
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
      // Re-fetch on error to restore correct state
      console.log('[WorkflowList] DELETE Step RECOVERY: Re-fetching due to error');
      fetchDesigns();
    } finally {
      setIsDeleting(false);
      console.log('[WorkflowList] DELETE Step 8: handleDeleteConfirm() finished, isDeleting=false');
    }
  };

  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  }, [sortField]);

  const dtFiltered = useMemo(() =>
    applyDataTableFilters(designs, dt.state, WF_COLUMNS, getWfFieldValue)
  , [designs, dt.state]);

  const filteredAndSorted = useMemo(() => {
    const list = [...dtFiltered];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') cmp = a.template_name.localeCompare(b.template_name);
      else if (sortField === 'created_by_name') cmp = (a.created_by_name || '').localeCompare(b.created_by_name || '');
      else if (sortField === 'updated_by_name') cmp = (a.updated_by_name || '').localeCompare(b.updated_by_name || '');
      else if (sortField === 'date') {
        const da = new Date(a.created_datetime || a.created_at || 0).getTime();
        const db = new Date(b.created_datetime || b.created_at || 0).getTime();
        cmp = da - db;
      } 
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [dtFiltered, sortField, sortDir]);

  const pagedWorkflows = useMemo(() =>
    paginateData(filteredAndSorted, dt.state.page, dt.state.pageSize)
  , [filteredAndSorted, dt.state.page, dt.state.pageSize]);

  const getWfUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    designs.forEach((d) => {
      const v = getWfFieldValue(d, col);
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  const actorHeaderControls = {
    state: dt.state,
    columns: WF_COLUMNS,
    onSort: (key: string, direction: 'asc' | 'desc') => {
      setSortField(key as SortField);
      setSortDir(direction);
      dt.setSort(key, direction);
    },
    onFilterChange: dt.setColumnFilter,
    onFilterRemove: dt.removeColumnFilter,
    onToggleHidden: dt.toggleHiddenColumn,
    onShowAll: dt.showAllColumns,
    getUniqueValues: getWfUniqueValues,
  };

  const counts = useMemo(() => ({
    total: designs.length,
  }), [designs]);


  return (
    <div className="p-6">
      {/* ── Page Header ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Workflow Lists</h1>
          <p className="text-sm text-muted-foreground">
            Design, validate and deploy custom document processing pipelines
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          {!loading && [
            { label: 'Total', count: counts.total, icon: IconWorkflow, color: 'bg-muted text-foreground border-border' },
          ].map(({ label, count, icon: Icon, color }) => (
            <div key={label} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${color}`}>
              <Icon className="w-3.5 h-3.5" />
              <span>{count} {label}</span>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={handleRefreshDesigns} disabled={loading || isRefreshing}>
            <IconRefresh className={`mr-2 h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          {/* Build Activity popover removed — registration status now surfaces on the
              Pipelines List "Deploy" button (shows "Registering" until the DAG lands). */}

          <Button onClick={handleNewWorkflow} className="gap-2">
            <IconAdd className="w-4 h-4" /> New Workflow
          </Button>
        </div>
      </div>

      {/* ── Filter + Search bar ───────────────────────────────────────── */}
      {/* <div className="mb-4">
        <DataTableToolbar
          state={dt.state}
          columns={WF_COLUMNS}
          onGlobalSearchChange={dt.setGlobalSearch}
          onGlobalConditionChange={dt.setGlobalCondition}
          onColumnFilterChange={dt.setColumnFilter}
          onColumnFilterRemove={dt.removeColumnFilter}
          onClearAll={() => { dt.clearAllFilters(); setStatusFilter('all'); }}
          getUniqueValues={getWfUniqueValues}
          totalFiltered={filteredAndSorted.length}
          totalAll={designs.length}
          searchPlaceholder="Search workflows..."
          extraActions={
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
                <SelectTrigger className="h-8 text-xs w-36 gap-1.5">
                  <IconFilter className="w-3 h-3 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All</SelectItem>
                  <SelectItem value="deployed" className="text-xs">Deployed</SelectItem>
                  <SelectItem value="draft" className="text-xs">Draft</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" size="sm" onClick={fetchDesigns} disabled={loading} className="h-8 w-8 p-0" title="Refresh">
                <IconRefresh className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          }
        />
      </div> */}

      {/* ── Table ────────────────────────────────────────────────────── */}
      <Card>
        <CardContent className="p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
              <IconLoading className="w-8 h-8 animate-spin" />
              <p className="text-sm">Loading workflows…</p>
            </div>
          ) : designs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
              <IconWorkflow className="w-10 h-10 opacity-30" />
              <p className="text-sm">No workflows yet</p>
              <Button size="sm" onClick={handleNewWorkflow} className="gap-2 mt-1">
                <IconAdd className="w-3.5 h-3.5" />
                Create your first workflow
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <DataTableToolbar
          state={dt.state}
          columns={WF_COLUMNS}
          onGlobalSearchChange={dt.setGlobalSearch}
          onGlobalConditionChange={dt.setGlobalCondition}
          onColumnFilterChange={dt.setColumnFilter}
          onColumnFilterRemove={dt.removeColumnFilter}
          onClearAll={() => { dt.clearAllFilters(); }}
          getUniqueValues={getWfUniqueValues}
          totalFiltered={filteredAndSorted.length}
          totalAll={designs.length}
          searchPlaceholder="Search workflows..."
        />
        {filteredAndSorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
            <IconSearch className="w-12 h-12 mb-4 opacity-50" />
            <p className="text-lg font-medium mb-2">
              No workflows match your filters.
            </p>
          </div>
        ) : (
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                {!dt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={180} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={dt.state} columns={WF_COLUMNS} onSort={(k,d)=>{handleSort(k==='name'?'name':'date');dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getWfUniqueValues} />}><SortHeader label="Name" field="name" sortField={sortField} sortDir={sortDir} onSort={handleSort} /></ResizableTableHead>}
                {!dt.state.hiddenColumns.includes('description') && <ResizableTableHead width={columnWidths.description} onResize={(w) => handleColumnResize('description', w)} minWidth={200} columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={dt.state} columns={WF_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getWfUniqueValues} />}>Description</ResizableTableHead>}
                        {!dt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize('created', w)} minWidth={140} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={dt.state} columns={WF_COLUMNS} onSort={(k,d)=>{handleSort('date');dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}><SortHeader label="Creation Date" field="date" sortField={sortField} sortDir={sortDir} onSort={handleSort} /></ResizableTableHead>}
                <ActorAttributionHeader column="created_by_name" controls={actorHeaderControls} />
                <ActorAttributionHeader column="updated_by_name" controls={actorHeaderControls} />
                    <ResizableTableHead width={columnWidths.actions} onResize={(w) => handleColumnResize('actions', w)} minWidth={190} columnMenu={<ColumnHeaderMenu columnKey="actions" label="Actions" state={dt.state} columns={WF_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} hideable={false} />}>Actions</ResizableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedWorkflows.map((design) => {
                    const createdDate = design.created_datetime || design.created_at;
                    return (
                      <TableRow key={design.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleOpenWorkflow(design.template_name)}>
                        {!dt.state.hiddenColumns.includes('name') && <TableCell><div className="flex items-center space-x-3"><div className="p-1.5 bg-muted rounded shrink-0"><IconWorkflow className="w-4 h-4 text-muted-foreground" /></div><div><p className="font-medium">{design.template_name}</p></div></div></TableCell>}
                        {!dt.state.hiddenColumns.includes('description') && <TableCell><p className="text-sm break-words">{design.description || <span className="italic text-muted-foreground/50">No description</span>}</p></TableCell>}
                        {!dt.state.hiddenColumns.includes('created') && <TableCell><span className="text-sm text-muted-foreground">{createdDate ? new Date(createdDate).toLocaleDateString() : '—'}</span></TableCell>}
                        <ActorAttributionCell column="created_by_name" actorId={design.created_by} actorName={design.created_by_name} hiddenColumns={dt.state.hiddenColumns} />
                        <ActorAttributionCell column="updated_by_name" actorId={design.updated_by} actorName={design.updated_by_name} hiddenColumns={dt.state.hiddenColumns} />
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex space-x-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setVersionsModalTemplate(design.template_name);
                                setShowVersionsModal(true);
                                fetchTemplateVersions(design.template_name);
                              }}
                              className="flex items-center gap-1 text-xs"
                            >
                              {loadingVersions.has(design.template_name) ? (
                                <IconLoading className="w-3 h-3 animate-spin" />
                              ) : (
                                <IconLayers className="w-3 h-3" />
                              )}
                              Versions
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenWorkflow(design.template_name)}
                              disabled={openingId === design.template_name}
                            >
                              {openingId === design.template_name
                                ? <IconLoading className="w-4 h-4 animate-spin" />
                                : <IconFolder className="w-4 h-4 mr-1" />
                              }
                              Open
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => handleDeleteClick(design.template_name)}
                              disabled={isDeleting as unknown as boolean}
                              title="Delete workflow"
                            >
                              <IconDelete className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>)}
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filteredAndSorted.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Delete Confirmation ───────────────────────────────────────── */}
      <DeleteConfirmationDialog
        open={deleteConfirmOpen}
        onOpenChange={(open) => { setDeleteConfirmOpen(open); if (!open) setWorkflowToDelete(null); }}
        onConfirm={handleDeleteConfirm}
        title="Delete Workflow"
        description="Are you sure you want to delete this workflow? This action cannot be undone."
        itemName={workflowToDelete ?? undefined}
        itemLabel="Workflow to be deleted:"
        buttonLabel="Delete Workflow"
        isDeleting={isDeleting}
      />

      {/* ── Versions Modal ───────────────────────────────────────── */}
      <Dialog open={showVersionsModal} onOpenChange={(open) => { if (!open) { setShowVersionsModal(false); setVersionsModalTemplate(null); } }}>
        <DialogContent className="sm:max-w-[750px] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IconLayers className="w-5 h-5" />
              Versions for {versionsModalTemplate}
            </DialogTitle>
            <DialogDescription>
              All saved versions for this workflow. Active versions are deployed and ready to run. Draft versions are under development.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            {versionsModalTemplate && loadingVersions.has(versionsModalTemplate) ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center">
                <IconLoading className="w-5 h-5 animate-spin" />
                Loading versions...
              </div>
            ) : versionsModalTemplate && (!templateVersions[versionsModalTemplate] || templateVersions[versionsModalTemplate].length === 0) ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No versions available.</p>
            ) : versionsModalTemplate && templateVersions[versionsModalTemplate] ? (
              <div className="space-y-3">
                {templateVersions[versionsModalTemplate].map((v, vi) => {
                  const isActive = v.is_active === true;
                  const isDeleted = v.is_deleted === true || v.status === 'deleted';
                  const isDraft = !isActive && !isDeleted;
                  return (
                    <div key={vi} className="rounded-lg border bg-muted/20 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-sm">{String(v.version ?? v.version_number ?? `v${vi + 1}`)}</span>
                        <div className="flex items-center gap-2">
                          {isDeleted ? (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">Deleted</span>
                          ) : isActive ? (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">Active</span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400">Draft</span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {(v.created_at || v.created_datetime)
                              ? new Date(String(v.created_at || v.created_datetime)).toLocaleString()
                              : '-'}
                          </span>
                        </div>
                      </div>
                      {/* Version Details */}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2 border-t border-border/50 mt-2">
                        <div className="text-xs"><span className="text-muted-foreground">ID: </span><span className="font-medium font-mono">{String(v.id ?? '-')}</span></div>
                        <div className="text-xs"><span className="text-muted-foreground">Type: </span><span className="font-medium">{String(v.template_type ?? '-')}</span></div>
                        <div className="text-xs"><span className="text-muted-foreground">Created by: </span><span className="font-medium" title={v.created_by ? `ID: ${v.created_by}` : undefined}>{v.created_by_name || '-'}</span></div>
                        <div className="text-xs"><span className="text-muted-foreground">Updated by: </span><span className="font-medium" title={v.updated_by ? `ID: ${v.updated_by}` : undefined}>{v.updated_by_name || '-'}</span></div>
                        {v.description && (
                          <div className="col-span-2 text-xs">
                            <span className="text-muted-foreground">Description: </span>
                            <span className="font-medium">{String(v.description)}</span>
                          </div>
                        )}
                      </div>
                      {v.dag_id && (
                        <div className="text-xs text-primary pt-1">
                          DAG ID: {String(v.dag_id)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowVersionsModal(false); setVersionsModalTemplate(null); }}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
