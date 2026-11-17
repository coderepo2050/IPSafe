import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { ApiDocumentSecurityBadge } from '@/components/search/DocumentSecurityBadge';
import { DegradedNotice, readDegraded, type DegradedEntry } from '@/components/search/DegradedNotice';
import { createPortal } from "react-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PageHeader } from "@/components/ui/page-header";
import { IconBadge } from "@/components/ui/icon-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertCircle, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {TabsList, TabsTrigger} from "@/components/ui/tabs";
import { Table, TableBody, TableCell, ResizableTableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  DataTableShell,
  ColumnHeaderMenu,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import { takeSaveNotices, type SaveNotices } from "@/lib/saveNotices";
import {Circle} from "lucide-react"
// import { useActiveApisData } from "@/hooks/useDashboardData";
import { DeleteConfirmationDialog } from "@/components/ConfirmationDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readExportSummary, suggestsRepublish, type ExportSummary } from "@/lib/searchExport";
import { GuardrailSearchNotice } from "@/components/guardrails/GuardrailSearchNotice";
import { readGuardrailOutcome, NO_GUARDRAIL_OUTCOME, type GuardrailOutcome } from "@/lib/guardrailResponse";
import { useAuth } from "@/contexts/AuthContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Tabs,
  TabsContent,
} from "@/components/ui/tabs";
import {
  IconSettings,
  IconTerminal,
  IconSend,
  IconCode,
  IconDownload,
  IconCopy,
  IconRun,
  IconSuccess,
  IconClock,
  IconAlert,
  IconAdd,
  IconSearch,
  IconLayoutGrid,
  IconList,
  IconFolder,
  IconDelete,
  IconLoading,
  IconClose,
  IconSortNeutral,
  IconChevronUp,
  IconChevronDown,
  IconTest,
  IconApi,
  IconWebhook,
} from "@/lib/icons";

interface SearchResult {
  score: number;
  chunk_text: string;
  chunk_id: string;
  document_metadata?: Record<string, any>;
  chunk_metadata?: Record<string, any>;
  /**
   * Source confidence, 0–1 — "how much should I trust this" alongside the
   * relevance score's "how well does this match". Present only when the API's
   * confidence section is enabled. It never affects result ordering.
   */
  confidence?: number;
  confidence_details?: Record<string, number>;
}

/** Tooltip for the confidence badge — the four signals when the API sends them. */
const confidenceTooltip = (details?: Record<string, number>): string => {
  const base = "Source confidence — how much to trust this result. Does not affect ordering.";
  if (!details || Object.keys(details).length === 0) return base;
  const parts = Object.entries(details).map(
    ([signal, value]) => `${signal}: ${typeof value === "number" ? value.toFixed(2) : String(value)}`
  );
  return `${base}\n${parts.join(" · ")}`;
};

// ─── Manage APIs Tab ────────────────────────────────────────────────────────────

interface ManageApisTabProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  viewMode: 'cards' | 'list';
  setViewMode: (mode: 'cards' | 'list') => void;
  availableApis: any[];
  isLoadingApis: boolean;
  apisError: string | null;
  fetchApis: () => Promise<void>;
  onEvaluateApi?: (api: any) => void;
}

// Helper function to get user-friendly error messages based on HTTP status
const getStatusSpecificErrorMessage = (status: number, defaultMessage: string): string => {
  const statusMessages: Record<number, string> = {
    400: "Invalid request. Please check your input and try again.",
    401: "Authentication failed. Please log in again.",
    403: "You don't have permission to perform this action.",
    404: "The requested resource was not found.",
    409: "This API already exists. Please use a different name.",
    422: "Validation error. Please check your input.",
    429: "Too many requests. Please wait a moment and try again.",
    500: "Server error. Please try again later.",
    502: "Bad gateway. The server is temporarily unavailable.",
    503: "Service unavailable. Please try again later.",
    504: "Request timeout. Please try again.",
  };
  return statusMessages[status] || defaultMessage;
};

const API_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "version", label: "Version", filterable: true, searchable: true },
  { key: "created", label: "Creation Date", filterable: false, searchable: false },
  { key: "updated", label: "Modified date", filterable: false, searchable: false },
  { key: "action", label: "Actions", filterable: false, searchable: false, hideable: false },
];

const ManageApisTab = ({ searchTerm, setSearchTerm, viewMode, setViewMode, availableApis, isLoadingApis, apisError, fetchApis, onEvaluateApi }: ManageApisTabProps) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    version: 120,
    created: 150,
    updated: 150,
    action: 200,
  });
  const [sortColumn, setSortColumn] = useState<string>('created');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const dt = useDataTable(10);

  const getApiFieldValue = (item: any, key: string): string => {
    switch (key) {
      case "name": return item.name ?? "";
      case "version": return String(item.version ?? "");
      default: return "";
    }
  };

  const handleColumnResize = useCallback((column: keyof typeof columnWidths, width: number) => {
    setColumnWidths(prev => ({ ...prev, [column]: width }));
  }, []);

  const handleSort = useCallback((column: string) => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection(column === 'name' ? 'asc' : 'desc');
    }
  }, [sortColumn]);

  const getSortIcon = (column: string) => {
    if (sortColumn !== column) return <IconSortNeutral className="w-3 h-3 ml-1 opacity-40" />;
    return sortDirection === 'asc'
      ? <IconChevronUp className="w-3 h-3 ml-1" />
      : <IconChevronDown className="w-3 h-3 ml-1" />;
  };


  // fetching is handled by parent; props provide `availableApis`, `isLoadingApis`, `apisError`, `fetchApis`

  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  // Export outcome: the bundle summary, or the backend's refusal (404 / 422) shown verbatim.
  const [exportResult, setExportResult] = useState<ExportSummary | null>(null);
  const [exportError, setExportError] = useState<{ api: any; status: number; detail: string } | null>(null);
  const [apiToDelete, setApiToDelete] = useState<any | null>(null);

  const sortedApis = useMemo(() => {
    const arr = [...availableApis];
    return arr.sort((a, b) => {
      let valA: any;
      let valB: any;

      switch (sortColumn) {
        case 'name':
          valA = (a.name || '').toLowerCase();
          valB = (b.name || '').toLowerCase();
          break;
        case 'version':
          valA = a.version ?? 0;
          valB = b.version ?? 0;
          break;
        case 'created':
          valA = new Date(a.createdAt || a.created_at || 0).getTime();
          valB = new Date(b.createdAt || b.created_at || 0).getTime();
          break;
        case 'updated':
          valA = new Date(a.updatedAt || a.updated_at || 0).getTime();
          valB = new Date(b.updatedAt || b.updated_at || 0).getTime();
          break;
        default:
          return 0;
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [availableApis, sortColumn, sortDirection]);

  const filteredApis = useMemo(() =>
    applyDataTableFilters(sortedApis, dt.state, API_COLUMNS, getApiFieldValue)
  , [sortedApis, dt.state]);

  const pagedApis = useMemo(() =>
    paginateData(filteredApis, dt.state.page, dt.state.pageSize)
  , [filteredApis, dt.state.page, dt.state.pageSize]);

  const getApiUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedApis.forEach((api) => {
      const v = getApiFieldValue(api, col);
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  const handleOpen = (api: any) => {
    window.location.href = `/api/manage-new/create?name=${encodeURIComponent(api.name)}`;
  };

  const handleDelete = (api: any, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setApiToDelete(api);
    setShowDeleteDialog(true);
  };

  const handleEvaluate = (api: any, e?: React.MouseEvent) => {
    e?.stopPropagation();
    onEvaluateApi?.(api);
  };

  const handleExport = async (api: any, e?: React.MouseEvent) => {
    e?.stopPropagation();

    try {
      const exportUrl = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.EXPORT)}/${encodeURIComponent(api.name)}/export`;
      const response = await fetch(exportUrl, { method: "GET" });

      if (!response.ok) {
        // 404 = no published API by that name; 422 = a sentence naming what blocks the
        // export. Shown as is — the backend's list of causes will grow.
        let detail = `Unable to export API (${response.status})`;
        try {
          const body = await response.json();
          const text = [body?.detail, body?.details, body?.message].find((v) => typeof v === "string" && v.trim());
          if (text) detail = text;
        } catch {
          // keep the status line
        }
        setExportError({ api, status: response.status, detail });
        return;
      }

      const summary = readExportSummary(response.headers, api.name);
      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = summary.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
      setExportResult(summary);
    } catch (err: any) {
      console.error("❌ Export error:", err);
      setExportError({ api, status: 0, detail: err?.message || "Failed to export API." });
    }
  };

  const confirmDelete = async () => {
    if (!apiToDelete) return;
    const api = apiToDelete;
    try {
      console.log(`🗑️ Deleting API: ${api.name} (ID: ${api.id})`);
      setIsDeletingId(api.id);
      const deleteUrl = buildApiUrl(`${API_CONFIG.ENDPOINTS.SEARCH_API.DELETE}/${encodeURIComponent(api.name)}`);
      console.log(`🌐 Delete URL: ${deleteUrl}`);
      const resp = await fetch(deleteUrl, { method: 'DELETE' });
      console.log(`📡 Delete Response: ${resp.status} ${resp.statusText}`);
      if (!resp.ok) {
        const statusMessage = getStatusSpecificErrorMessage(resp.status, `Failed to delete API (${resp.status})`);
        console.error(`❌ Delete failed: ${resp.status} ${resp.statusText}`);
        throw new Error(statusMessage);
      }
      console.log(`✅ Successfully deleted API: ${api.name}`);
      toast({ title: 'Deleted', description: `API ${api.name} deleted` });
      setShowDeleteDialog(false);
      setApiToDelete(null);
      // Re-fetch the APIs list to ensure UI stays in sync
      await fetchApis();
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'search-apis', 'data'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'search-apis', 'status'] });
    } catch (err: any) {
      console.error('❌ Delete error:', err);
      // toast({ title: 'Delete failed', description: err.message || String(err), variant: 'destructive' });
      toast({
        title: "Error",
        description: err?.statusMessage || err?.message || "Failed to delete API.",
        variant: "destructive",
        duration: 3000,
      });
    } finally {
      setIsDeletingId(null);
    }
  };

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return '-';
    try { return new Date(dateStr).toLocaleDateString(); } catch { return dateStr; }
  };

  return (
    <>
      {/* Main Content Card */}
      <Card className="rounded-xl border-border/70 shadow-sm">
        <CardContent className="p-4 sm:p-6 overflow-y-auto h-full">
          {isLoadingApis ? (
            <div className="text-center py-12">
              <IconLoading className="w-8 h-8 mx-auto mb-4 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Loading APIs...</p>
            </div>
          ) : apisError ? (
            <div className="text-center py-12">
              <div className="w-12 h-12 mx-auto mb-4 bg-destructive/15 rounded-full flex items-center justify-center">
                <IconClose className="w-6 h-6 text-destructive" />
              </div>
              <p className="text-lg font-medium text-destructive mb-2">Failed to load APIs</p>
              <p className="text-sm text-muted-foreground mb-6">{apisError}</p>
              <Button onClick={() => window.location.reload()} variant="outline" size="sm" className="rounded-lg">
                Retry
              </Button>
            </div>
          ) : availableApis.length === 0 ? (
            <EmptyState
              icon={IconApi}
              title="No APIs Configured"
              description="create your first API to get started"
              action={
                <Button onClick={() => (window.location.href = '/api/manage-new/create')} className="gap-1.5 rounded-lg">
                  <IconAdd className="w-4 h-4" /> Create New API
                </Button>
              }
            />
          ) : viewMode === 'cards' ? (
            <>
            <DataTableToolbar
                state={dt.state}
                columns={API_COLUMNS}
                onGlobalSearchChange={dt.setGlobalSearch}
                onGlobalConditionChange={dt.setGlobalCondition}
                onColumnFilterChange={dt.setColumnFilter}
                onColumnFilterRemove={dt.removeColumnFilter}
                onClearAll={dt.clearAllFilters}
                getUniqueValues={getApiUniqueValues}
                totalFiltered={filteredApis.length}
                totalAll={sortedApis.length}
                searchPlaceholder="Search APIs..."
              />
              {pagedApis.length === 0 ? (
                <EmptyState
                  icon={IconSearch}
                  title="No matching APIs"
                  description="No APIs match the current filters."
                  className="py-8"
                />
                  ) : (

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pt-2">
              {pagedApis.map((api: any) => (
                <Card key={api.id || api.name} className="group flex flex-col rounded-xl border-border/70 shadow-sm transition-all hover:shadow-md hover:border-primary/40 cursor-pointer" onClick={() => handleOpen(api)}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-3">
                      <IconBadge icon={IconWebhook} variant="primary" size="md" />
                      <div className="min-w-0 flex-1">
                        <CardTitle className="truncate text-sm font-semibold">{api.name}</CardTitle>
                        <CardDescription className="text-xs">Search API</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col pt-0">
                    <div className="flex items-center justify-between mb-3">
                      <Badge variant="softSuccess">Active</Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(api.createdAt || api.created_at)}
                      </span>
                    </div>
                    <div className="mb-4 flex flex-wrap items-center gap-1.5">
                      {api.version != null && (
                        <span className="inline-flex items-center rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground shadow-sm">
                          v{api.version}
                        </span>
                      )}
                      <ApiDocumentSecurityBadge apiName={api.name} />
                    </div>
                    <div className="mt-auto flex gap-2">
                      <Button variant="outline" size="sm" className="flex-1 gap-1.5 rounded-lg" onClick={(e) => { e.stopPropagation(); handleOpen(api); }}>
                        <IconFolder className="w-4 h-4" /> Open
                      </Button>
                      <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={(e) => handleEvaluate(api, e)}>
                        <IconTest className="w-4 h-4" /> Evaluate
                      </Button>
                      <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={(e) => handleExport(api, e)}>
                        <IconDownload className="w-4 h-4" /> Export
                      </Button>
                      <Button variant="outline" size="sm" className="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={(e) => handleDelete(api, e)} disabled={isDeletingId === api.id}>
                        {isDeletingId === api.id ? <IconLoading className="w-4 h-4 animate-spin" /> : <IconDelete className="w-4 h-4" />}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>)}
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <DataTableToolbar
                state={dt.state}
                columns={API_COLUMNS}
                onGlobalSearchChange={dt.setGlobalSearch}
                onGlobalConditionChange={dt.setGlobalCondition}
                onColumnFilterChange={dt.setColumnFilter}
                onColumnFilterRemove={dt.removeColumnFilter}
                onClearAll={dt.clearAllFilters}
                getUniqueValues={getApiUniqueValues}
                totalFiltered={filteredApis.length}
                totalAll={sortedApis.length}
                searchPlaceholder="Search APIs..."
              />
              {pagedApis.length === 0 ? (
                    <EmptyState
                      icon={IconSearch}
                      title="No matching APIs"
                      description="No APIs match the current filters."
                      className="py-8"
                    />
                  ) : (
              <div className="rounded-xl border border-border/70 shadow-sm overflow-x-visible">
              <Table className="w-full table-auto">
                <TableHeader>
                  <TableRow>
                    {!dt.state.hiddenColumns.includes('name') && <ResizableTableHead width={columnWidths.name} onResize={(w) => handleColumnResize('name', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={dt.state} columns={API_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getApiUniqueValues} />}><button type="button" className="flex items-center hover:text-foreground transition-colors" onClick={() => handleSort('name')}>Name {getSortIcon('name')}</button></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('version') && <ResizableTableHead width={columnWidths.version} onResize={(w) => handleColumnResize('version', w)} minWidth={80} columnMenu={<ColumnHeaderMenu columnKey="version" label="Version" state={dt.state} columns={API_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getApiUniqueValues} />}><button type="button" className="flex items-center hover:text-foreground transition-colors" onClick={() => handleSort('version')}>Version {getSortIcon('version')}</button></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('created') && <ResizableTableHead width={columnWidths.created} onResize={(w) => handleColumnResize('created', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={dt.state} columns={API_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}><button type="button" className="flex items-center hover:text-foreground transition-colors" onClick={() => handleSort('created')}>Creation Date {getSortIcon('created')}</button></ResizableTableHead>}
                    {!dt.state.hiddenColumns.includes('updated') && <ResizableTableHead width={columnWidths.updated} onResize={(w) => handleColumnResize('updated', w)} minWidth={120} columnMenu={<ColumnHeaderMenu columnKey="updated" label="Modified date" state={dt.state} columns={API_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}><button type="button" className="flex items-center hover:text-foreground transition-colors" onClick={() => handleSort('updated')}>Modified date {getSortIcon('updated')}</button></ResizableTableHead>}
                    <ResizableTableHead width={columnWidths.action} onResize={(w) => handleColumnResize('action', w)} minWidth={180} columnMenu={<ColumnHeaderMenu columnKey="action" label="Actions" state={dt.state} columns={API_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} hideable={false} />}><div className="flex items-center hover:text-foreground transition-colors">Actions</div></ResizableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedApis.map((api: any) => (
                    <TableRow key={api.id || api.name} className="hover:bg-muted/50 cursor-pointer transition-colors" onClick={() => handleOpen(api)}>
                      {!dt.state.hiddenColumns.includes('name') && <TableCell><div className="flex items-center gap-3"><IconBadge icon={IconWebhook} variant="muted" size="sm" /><div className="min-w-0"><p className="truncate font-medium">{api.name}</p><p className="truncate text-xs text-muted-foreground">{api.url || (api.endpoints && api.endpoints[0]) || 'Search API'}</p><ApiDocumentSecurityBadge apiName={api.name} className="mt-1" /></div></div></TableCell>}
                      {!dt.state.hiddenColumns.includes('version') && <TableCell><span className="text-sm text-muted-foreground">{api.version ?? '-'}</span></TableCell>}
                      {!dt.state.hiddenColumns.includes('created') && <TableCell><span className="text-sm text-muted-foreground">{formatDate(api.createdAt || api.created_at)}</span></TableCell>}
                      {!dt.state.hiddenColumns.includes('updated') && <TableCell><span className="text-sm text-muted-foreground">{formatDate(api.updatedAt || api.updated_at)}</span></TableCell>}
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={(e) => { e.stopPropagation(); handleOpen(api); }}><IconFolder className="w-4 h-4" /> Open</Button>
                          <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={(e) => handleEvaluate(api, e)}><IconTest className="w-4 h-4" /> Evaluate</Button>
                          <Button variant="outline" size="sm" className="gap-1.5 rounded-lg" onClick={(e) => handleExport(api, e)}><IconDownload className="w-4 h-4" /> Export</Button>
                          <Button variant="outline" size="sm" className="rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={(e) => handleDelete(api, e)} disabled={isDeletingId === api.id}>{isDeletingId === api.id ? <IconLoading className="w-4 h-4 animate-spin" /> : <IconDelete className="w-4 h-4" />}</Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>)}
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filteredApis.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </div>
          )}
        </CardContent>
      </Card>
      <DeleteConfirmationDialog
        open={showDeleteDialog}
        onOpenChange={(open) => {
          if (!open) {
            setApiToDelete(null);
          }
          setShowDeleteDialog(open);
        }}
        onConfirm={confirmDelete}
        title="Delete API"
        description="Are you sure you want to delete this API? This action cannot be undone."
        itemName={apiToDelete?.name}
        itemLabel="API to be deleted:"
        buttonLabel="Delete API"
        isDeleting={isDeletingId === apiToDelete?.id}
      />

      <Dialog open={exportResult !== null} onOpenChange={(open) => !open && setExportResult(null)}>
        <DialogContent className="sm:max-w-[560px] rounded-xl">
          <DialogHeader>
            <DialogTitle>Export downloaded</DialogTitle>
            <DialogDescription>
              A standalone service for this API, configuration included. It contains no credentials.
            </DialogDescription>
          </DialogHeader>
          {exportResult && (
            <div className="space-y-3 text-sm">
              <p>
                <span className="text-muted-foreground">File:</span> <code className="break-all">{exportResult.filename}</code>
              </p>
              {exportResult.api && (
                <p>
                  <span className="text-muted-foreground">API:</span> {exportResult.api}
                  {exportResult.version && <> · version {exportResult.version}</>}
                </p>
              )}
              {exportResult.members.length > 1 && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
                  This bundle contains {exportResult.members.length} APIs, so its fallback chain works offline:{' '}
                  {exportResult.members.join(', ')}.
                </p>
              )}
              {exportResult.warningCount > 0 && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
                  {exportResult.warningCount} warning(s) — see <code>EXPORT_MANIFEST.json</code> in the zip.
                </p>
              )}
              {exportResult.settingsCount !== undefined && (
                <p>
                  <span className="text-muted-foreground">Settings to fill in</span> <code>.env.template</code>:{' '}
                  {exportResult.settingsCount}
                </p>
              )}
              {exportResult.fingerprint && (
                <div className="space-y-1">
                  <p className="text-muted-foreground">Fingerprint (quote it to support)</p>
                  <div className="flex items-start gap-2">
                    <code className="flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-xs">{exportResult.fingerprint}</code>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 rounded-lg"
                      onClick={() => {
                        navigator.clipboard?.writeText(exportResult.fingerprint ?? "");
                        toast({ title: "Fingerprint copied" });
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button size="sm" className="rounded-lg" onClick={() => setExportResult(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exportError !== null} onOpenChange={(open) => !open && setExportError(null)}>
        <DialogContent className="sm:max-w-[560px] rounded-xl">
          <DialogHeader>
            <DialogTitle>{exportError?.status === 404 ? "API not found" : "Export could not be completed"}</DialogTitle>
            <DialogDescription>{exportError?.api?.name}</DialogDescription>
          </DialogHeader>
          <p className="whitespace-pre-wrap break-words text-sm">{exportError?.detail}</p>
          <DialogFooter className="gap-2">
            {exportError && suggestsRepublish(exportError.detail) && (
              <Button variant="outline" size="sm" className="rounded-lg" onClick={() => handleOpen(exportError.api)}>
                Open the API to republish
              </Button>
            )}
            <Button size="sm" className="rounded-lg" onClick={() => setExportError(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

// ─── Test API Tab ───────────────────────────────────────────────────────────────

/** Returns the best search endpoint for an API entry from the dashboard data.
 * Filters out FastAPI auto-generated doc routes (/docs, /openapi.json, /redoc)
 * and prefers the /search endpoint. */
function pickSearchEndpoint(api: { endpoints?: unknown; url?: string; name: string }): string {
  const endpoints = Array.isArray(api.endpoints) ? (api.endpoints as string[]) : [];
  const meaningful = endpoints.filter(
    ep => !ep.endsWith('/docs') && !ep.endsWith('/openapi.json') && !ep.endsWith('/redoc')
  );
  return (
    meaningful.find(ep => ep.endsWith('/search')) ||
    meaningful[0] ||
    (api.url ? `${api.url}/search` : `/api/${api.name}/search`)
  );
}

/* ─── Highlight helper ─────────────────────────────────────────────────────── */
const HighlightText: React.FC<{ text: string; term: string; className?: string }> = ({ text, term, className = "" }) => {
  if (!term.trim()) return <span className={className}>{text}</span>;
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx === -1) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      {text.slice(0, idx)}
      <mark className="bg-yellow-300 text-slate-900 rounded-sm px-0.5">{text.slice(idx, idx + term.length)}</mark>
      {text.slice(idx + term.length)}
    </span>
  );
};

const nodeContainsTerm = (data: unknown, term: string): boolean => {
  if (!term.trim()) return false;
  const t = term.toLowerCase();
  if (data === null || data === undefined) return false;
  if (typeof data === "string") return data.toLowerCase().includes(t);
  if (typeof data === "number" || typeof data === "boolean") return String(data).toLowerCase().includes(t);
  if (Array.isArray(data)) return data.some(item => nodeContainsTerm(item, term));
  if (typeof data === "object") return Object.entries(data as object).some(([k, v]) => k.toLowerCase().includes(t) || nodeContainsTerm(v, term));
  return false;
};
/* ─────────────────────────────────────────────────────────────────────────── */

/* ─── Syntax-highlighted collapsible JSON tree ─────────────────────────────── */
const JsonNodeInner: React.FC<{ data: unknown; depth?: number; defaultExpanded?: boolean; searchTerm?: string }> = ({ data, depth = 0, defaultExpanded = true, searchTerm = "" }) => {
  const hasMatch = searchTerm ? nodeContainsTerm(data, searchTerm) : false;
  const shouldOpen = depth < 2 ? defaultExpanded : false;
  const [open, setOpen] = React.useState(shouldOpen || hasMatch);
  const indent = depth * 12;

  React.useEffect(() => {
    if (searchTerm && hasMatch) setOpen(true);
  }, [searchTerm, hasMatch]);

  if (searchTerm && !hasMatch && typeof data !== "string" && typeof data !== "number" && typeof data !== "boolean") return null;

  if (data === null) return <span className="text-slate-400 font-mono text-xs">null</span>;
  if (typeof data === "boolean") return <span className="text-purple-300 font-mono text-xs font-semibold"><HighlightText text={String(data)} term={searchTerm} /></span>;
  if (typeof data === "number") return <span className="text-orange-300 font-mono text-xs font-semibold"><HighlightText text={String(data)} term={searchTerm} /></span>;
  if (typeof data === "string") return <span className="text-emerald-300 font-mono text-xs break-words whitespace-pre-wrap">"<HighlightText text={data} term={searchTerm} />"</span>;

  if (Array.isArray(data)) {
    if (data.length === 0) return <span className="text-slate-400 font-mono text-xs">[]</span>;
    return (
      <span>
        <button type="button" onClick={() => setOpen(o => !o)}
          className="inline-flex items-center gap-1 text-amber-300 font-mono text-xs font-bold hover:text-amber-100 select-none transition-colors">
          <span className="text-base leading-none">{open ? "▾" : "▸"}</span>
          <span>[{data.length}]</span>
        </button>
        {open && (
          <div style={{ marginLeft: indent + 12 }} className="border-l border-dashed border-slate-600 pl-2 mt-0.5 space-y-0.5">
            {data.map((item, i) => (
              <div key={i} className="flex items-start gap-1.5 min-w-0">
                <span className="text-cyan-400 font-mono text-[11px] mt-0.5 select-none min-w-[20px] text-right shrink-0 font-semibold">{i}</span>
                <div className="min-w-0 flex-1"><JsonNodeInner data={item} depth={depth + 1} searchTerm={searchTerm} /></div>
              </div>
            ))}
          </div>
        )}
      </span>
    );
  }

  if (typeof data === "object") {
    const keys = Object.keys(data as object);
    if (keys.length === 0) return <span className="text-slate-400 font-mono text-xs">{"{}"}</span>;
    return (
      <span>
        <button type="button" onClick={() => setOpen(o => !o)}
          className="inline-flex items-center gap-1 text-amber-300 font-mono text-xs font-bold hover:text-amber-100 select-none transition-colors">
          <span className="text-base leading-none">{open ? "▾" : "▸"}</span>
          <span>{"{"}…{"}"}</span>
          <span className="text-slate-400 text-[10px] font-normal">{keys.length} keys</span>
        </button>
        {open && (
          <div style={{ marginLeft: indent + 12 }} className="border-l border-dashed border-slate-600 pl-2 mt-0.5 space-y-0.5">
            {keys.map((key) => {
              const val = (data as Record<string, unknown>)[key];
              const keyMatches = searchTerm ? key.toLowerCase().includes(searchTerm.toLowerCase()) : true;
              const valMatches = searchTerm ? nodeContainsTerm(val, searchTerm) : true;
              if (searchTerm && !keyMatches && !valMatches) return null;
              return (
                <div key={key} className="flex items-start gap-1 min-w-0">
                  <span className={`font-mono text-xs font-medium shrink-0 ${keyMatches && searchTerm ? "text-yellow-200" : "text-blue-300"}`}>
                    "<HighlightText text={key} term={searchTerm} />"
                  </span>
                  <span className="text-slate-400 font-mono text-xs shrink-0">:</span>
                  <div className="min-w-0 flex-1 break-words"><JsonNodeInner data={val} depth={depth + 1} searchTerm={searchTerm} /></div>
                </div>
              );
            })}
          </div>
        )}
      </span>
    );
  }
  return <span className="font-mono text-xs text-slate-300">{String(data)}</span>;
};
/* ─────────────────────────────────────────────────────────────────────────── */

/* ─── JSON Viewer: syntax-highlighted tree + search + raw toggle ─────────── */
const copyTextToClipboard = async (text: string): Promise<void> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Fall back when clipboard access is blocked or unavailable.
  }

  const fallback = document.createElement("textarea");
  fallback.value = text;
  fallback.setAttribute("readonly", "");
  fallback.style.position = "fixed";
  fallback.style.left = "-9999px";
  document.body.appendChild(fallback);
  fallback.select();

  try {
    if (!document.execCommand("copy")) {
      throw new Error("Browser copy command failed");
    }
  } finally {
    document.body.removeChild(fallback);
  }
};

const JsonViewer: React.FC<{ data: unknown }> = ({ data }) => {
  const [jsonSearch, setJsonSearch] = React.useState("");
  const [showRaw, setShowRaw] = React.useState(false);
  const [treeKey, setTreeKey] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const { toast } = useToast();

  const copyToClipboardLocal = async () => {
    try {
      await copyTextToClipboard(JSON.stringify(data, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      console.error("Failed to copy API response JSON:", error);
      toast({ title: "Copy failed", description: "Your browser could not copy the JSON to the clipboard.", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-2">
      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <input
            type="text"
            value={jsonSearch}
            onChange={e => setJsonSearch(e.target.value)}
            placeholder="Search keys or values…"
            className="w-full h-8 pl-7 pr-7 text-xs border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary transition-shadow"
          />
          <svg className="absolute left-2 top-2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"/>
          </svg>
          {jsonSearch && (
            <button type="button" onClick={() => setJsonSearch("")} className="absolute right-2 top-1.5 text-muted-foreground hover:text-foreground text-xs">✕</button>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button"
            onClick={() => { setShowRaw(false); setTreeKey(k => k + 1); }}
            className={`px-2.5 py-1 text-xs rounded-l-lg border transition-colors ${!showRaw ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:bg-muted"}`}>
            Tree
          </button>
          <button type="button"
            onClick={() => setShowRaw(true)}
            className={`px-2.5 py-1 text-xs rounded-r-lg border-t border-b border-r transition-colors ${showRaw ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:bg-muted"}`}>
            Raw
          </button>
          <div className="w-px h-5 bg-border mx-1" />
          <button type="button" onClick={() => { void copyToClipboardLocal(); }}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border bg-background text-muted-foreground border-border hover:bg-muted transition-colors">
            <IconCopy className="w-3 h-3" /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      {/* Color legend */}
      {!showRaw && !jsonSearch && (
        <div className="flex items-center gap-4 text-xs text-muted-foreground px-3 py-2 mt-1 border border-border/70 rounded-lg bg-muted/40 flex-wrap">
          <span className="flex items-center gap-1"><span className="font-mono text-blue-400 font-semibold">"key"</span> <span>key</span></span>
          <span className="flex items-center gap-1"><span className="font-mono text-emerald-400 font-semibold">"str"</span> <span>string</span></span>
          <span className="flex items-center gap-1"><span className="font-mono text-orange-400 font-semibold">123</span> <span>number</span></span>
          <span className="flex items-center gap-1"><span className="font-mono text-purple-400 font-semibold">true</span> <span>boolean</span></span>
          <span className="flex items-center gap-1"><span className="font-mono text-slate-400 font-semibold">null</span> <span>null</span></span>
          <span className="flex items-center gap-1"><span className="font-mono text-amber-400 font-semibold">▸ {"{…}"}</span> <span>click to expand/collapse</span></span>
        </div>
      )}

      {/* Viewer panel */}
      <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-auto max-h-[520px] p-4 shadow-sm">
        {showRaw ? (() => {
          const raw = JSON.stringify(data, null, 2);
          if (!jsonSearch.trim()) {
            return (
              <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-words leading-5">{raw}</pre>
            );
          }
          const term = jsonSearch;
          const tLower = term.toLowerCase();
          const parts: React.ReactNode[] = [];
          let matchCount = 0;
          let cursor = 0;
          const rawLower = raw.toLowerCase();
          while (cursor < raw.length) {
            const found = rawLower.indexOf(tLower, cursor);
            if (found === -1) { parts.push(raw.slice(cursor)); break; }
            if (found > cursor) parts.push(raw.slice(cursor, found));
            parts.push(<mark key={found} className="bg-yellow-300 text-slate-900 rounded-sm">{raw.slice(found, found + term.length)}</mark>);
            matchCount++;
            cursor = found + term.length;
          }
          return (
            <>
              <div className="text-[10px] text-slate-400 mb-2">{matchCount > 0 ? `${matchCount} match${matchCount !== 1 ? "es" : ""} found` : <span className="text-red-400">No matches found</span>}</div>
              <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-words leading-5">{parts}</pre>
            </>
          );
        })() : (
          <div key={treeKey + "|" + jsonSearch}>
            <JsonNodeInner data={data} depth={0} defaultExpanded={true} searchTerm={jsonSearch} />
          </div>
        )}
      </div>
    </div>
  );
};
/* ─────────────────────────────────────────────────────────────────────────── */

const TestApiTab = ({ initialApiId, initialApiName, availableApis: availableApisRaw, isLoadingApis, apisError }: { initialApiId?: string; initialApiName?: string; availableApis?: any[]; isLoadingApis?: boolean; apisError?: string | null }) => {
  const [selectedApi, setSelectedApi] = useState("");
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isBrowseResult, setIsBrowseResult] = useState(false);
  const [responseTime, setResponseTime] = useState<number | null>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [guardrailOutcome, setGuardrailOutcome] = useState<GuardrailOutcome>(NO_GUARDRAIL_OUTCOME);
  // Absent from a healthy response; set only when the search softened something.
  const [degraded, setDegraded] = useState<DegradedEntry[]>([]);
  const { role: cbRole } = useAuth();
  const [rawResponse, setRawResponse] = useState<any>(null);
  const [headers, setHeaders] = useState<Record<string, string>>({});
  const [apiConfig, setApiConfig] = useState<any>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);
  const [scopeFilters, setScopeFilters] = useState<{ dimension: string; value: string; isLocked?: boolean }[]>([{ dimension: '', value: '' }]);
  const [runtimeFilters, setRuntimeFilters] = useState<{ dimension: string; value: string }[]>([{ dimension: '', value: '' }]);
  const [retrievalMode, setRetrievalMode] = useState<string>('api_default');
  const [topK, setTopK] = useState<string>('');
  const [alpha, setAlpha] = useState<string>('');
  const [limit, setLimit] = useState<string>('');
  const [candidateLimit, setCandidateLimit] = useState<string>('');
  const [scoreThreshold, setScoreThreshold] = useState<string>('');
  const [hnswEf, setHnswEf] = useState<string>('');
  const [payloadMaxLength, setPayloadMaxLength] = useState<string>('');
  const [responseFormat, setResponseFormat] = useState<string>('api_default');
  const [timeoutMs, setTimeoutMs] = useState<string>('');
  const [includeChunkMetadata, setIncludeChunkMetadata] = useState<string>('api_default');
  const [includeMetadata, setIncludeMetadata] = useState<string>('api_default');
  const [includeScores, setIncludeScores] = useState<string>('api_default');
  // Hand-edited Request JSON. `null` means the box follows the form; once the
  // user types in it, that text is what gets sent until they reset it.
  const [editedRequestJson, setEditedRequestJson] = useState<string | null>(null);
  // "Test as security groups": sent as `user_context`, so a CB login sees what a
  // consumer app sending these groups would see. Empty = no user_context.
  const [securityGroups, setSecurityGroups] = useState('');
  // Refusal text of the last request (e.g. the graph-mode 400), shown as is.
  const [requestError, setRequestError] = useState<string | null>(null);
const [activeTab, setActiveTab] = useState("document");
const [expandedCards, setExpandedCards] = useState<number[]>([]);

const toggleExpand = (index: number) => {
  setExpandedCards((prev) =>
    prev.includes(index)
      ? prev.filter((i) => i !== index)
      : [...prev, index]
  );
};

  const handleScopeFilterChange = (index: number, field: 'dimension' | 'value', value: string) => {
    setScopeFilters((current) =>
      current.map((filter, idx) => {
        if (idx === index) {
          if (field === 'dimension' && filter.isLocked) {
            return filter;
          }
          return { ...filter, [field]: value };
        }
        return filter;
      })
    );
  };
  const handleRuntimeFilterChange = (index: number, field: 'dimension' | 'value', value: string) => {
    setRuntimeFilters((current) =>
      current.map((filter, idx) => idx === index ? { ...filter, [field]: value } : filter)
    );
  };

  const addScopeFilter = (dimensionName: string = '') => {
    setScopeFilters((current) => {
      const normalized = dimensionName.trim();
      if (normalized && current.some((filter) => filter.dimension.trim() === normalized)) {
        return current;
      }
      return [...current, { dimension: dimensionName, value: '' }];
    });
  };

  const removeScopeFilter = (index: number) => {
    setScopeFilters((current) => {
      const filter = current[index];
      if (filter?.isLocked) return current;
      return current.filter((_, idx) => idx !== index);
    });
  };

  const addRuntimeFilter = (dimensionName: string = '') => {
    setRuntimeFilters((current) => {
      const normalized = dimensionName.trim();
      if (normalized && current.some((filter) => filter.dimension.trim() === normalized)) {
        return current;
      }
      return [...current, { dimension: dimensionName, value: '' }];
    }); 
  };

  const removeRuntimeFilter = (index: number) => {
    setRuntimeFilters((current) => current.filter((_, idx) => idx !== index));
  };
  const runtimeFilterOptions = ["folder_id", "document_name", "creator", "source_path", "source_type"];

  // const { data: activeApisResponse, isLoading: isLoadingApis, error: apisError } = useActiveApisData();

  const fetchApiConfig = async (apiName: string) => {
    try {
      setIsLoadingConfig(true);
      const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.GET_CONFIG)}/${encodeURIComponent(apiName)}`;
      console.log(`🌐 Fetching API config for ${apiName}: ${url}`);
      const response = await fetch(url, { method: 'GET' });
      if (!response.ok) {
        console.warn(`⚠️ Config fetch for ${apiName} failed: ${response.status} ${response.statusText}`);
        setApiConfig(null);
        return;
      }
      const data = await response.json().catch(() => null);
      console.log('📥 Config response:', data);
      // Extract the config object - API returns { config: {...} }
      setApiConfig(data?.config || data);
    } catch (err) {
      console.warn('⚠️ Config fetch error for', apiName, err);
      setApiConfig(null);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  const availableApis = React.useMemo(() => {
    if (!availableApisRaw || !Array.isArray(availableApisRaw)) {
      return [];
    }
    // Deduplicate: one entry per API name using its primary search endpoint.
    // The backend returns all FastAPI routes (including /docs, /openapi.json, /redoc)
    // which caused duplicate entries for each API name in the dropdown.
    const seen = new Set<string>();

    const normalizeEndpoint = (ep: string | undefined) => {
      if (!ep) return '';
      try {
        const u = new URL(ep, window.location.origin);
        let path = (u.pathname || '') + (u.search || '') + (u.hash || '');
        // Collapse repeated leading '/api' segments into a single '/api'
        path = path.replace(/^(?:\/api)+/, '/api');
        if (!path.startsWith('/')) path = '/' + path;
        return path;
      } catch (e) {
        // Relative path case - normalize similarly
        let path = ep;
        path = path.replace(/^(?:\/api)+/, '/api');
        if (!path.startsWith('/')) path = '/' + path;
        return path;
      }
    };
    return availableApisRaw
      .filter(api => {
        const name = String(api?.name || '').trim();
        if (!name || seen.has(name)) return false;
        seen.add(name);
        return true;
      })
      .map(api => {
        const primaryEndpoint = pickSearchEndpoint(api);
        const pathOnly = normalizeEndpoint(primaryEndpoint); // e.g. /api/claimsnewapi/search or /claimsnewapi/search

        // displayEndpoint should show a single '/api/...' prefix to the user
        const displayEndpoint = pathOnly.startsWith('/api/') ? pathOnly : '/api' + (pathOnly.startsWith('/') ? pathOnly : '/' + pathOnly);
        // sendEndpoint removes a single leading '/api' so backend receives '/claimsnewapi/search'
        const sendEndpoint = displayEndpoint.replace(/^\/api/, '') || pathOnly.replace(/^\/api/, '');

        return {
          id: api.id || api.name,
          name: api.name,
          endpointDisplay: displayEndpoint,
          endpointRequest: sendEndpoint,
          description: `API: ${api.name} - Endpoint: ${displayEndpoint}`,
          apiName: api.name,
          baseUrl: api.url || `/api/${api.name}`,
          shortEndpoint: (displayEndpoint || '').split('/').pop() || primaryEndpoint,
        };
      });
  }, [availableApisRaw]);

  useEffect(() => {
    if (availableApis.length > 0 && !selectedApi) {
      setSelectedApi(availableApis[0].id);
      let matchingApi = null;
      if (initialApiId) {
        matchingApi = availableApis.find(api => api.id === initialApiId);
      }
      if (!matchingApi && initialApiName) {
        matchingApi = availableApis.find(api => api.apiName === initialApiName || api.name === initialApiName);
      }
      if (matchingApi) {
        setSelectedApi(matchingApi.id);
      }
    }
  }, [initialApiId, initialApiName, availableApis, selectedApi]);

  // Fetch API config when selected API changes
  useEffect(() => {
    if (selectedApi) {
      const selectedApiData = availableApis.find(api => api.id === selectedApi);
      if (selectedApiData) {
        fetchApiConfig(selectedApiData.name);
        // console.log(`Selected API: ${selectedApiData.name} (Endpoint: ${selectedApiData.endpointRequest})`);
      }
    } else {
      setApiConfig(null);
    }
    // Reset filters when API changes
    setScopeFilters([{ dimension: '', value: '' }]);
    setRuntimeFilters([{ dimension: '', value: '' }]);
    setEditedRequestJson(null);
  }, [selectedApi, availableApis]);

  // Populate scope filters with required dimensions when apiConfig loads
  useEffect(() => {
    if (apiConfig?.scope?.dimensions && Array.isArray(apiConfig.scope.dimensions)) {
      const requiredDimensions = apiConfig.scope.dimensions
        .filter((d: any) => d?.binding === "required")
        .map((d: any) => ({ dimension: d.name, value: '', isLocked: true }));
      
      if (requiredDimensions.length > 0) {
        const optionalFilter = { dimension: '', value: '' };
        setScopeFilters([...requiredDimensions, optionalFilter]);
      }
    }
  }, [apiConfig]);

  // Browse mode: an empty query is a valid request as long as something narrows
  // it. Both empty stays blocked — the backend deliberately returns nothing, and
  // listing the whole corpus would be a surprise rather than a feature.
  const hasActiveFilters = useMemo(
    () => [...scopeFilters, ...runtimeFilters].some((f) => f.dimension.trim() && f.value.trim()),
    [scopeFilters, runtimeFilters]
  );
  // The hand-edited body, when there is one: it must parse to a JSON object.
  const editedRequest = useMemo<{ payload: Record<string, any> | null; error: string | null }>(() => {
    if (editedRequestJson === null) return { payload: null, error: null };
    try {
      const parsed = JSON.parse(editedRequestJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { payload: null, error: 'Request body must be a JSON object' };
      }
      return { payload: parsed, error: null };
    } catch (err) {
      return { payload: null, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }, [editedRequestJson]);
  const isRequestJsonEdited = editedRequestJson !== null;
  const testGroups = useMemo(
    () => securityGroups.split(/[\n,]/).map((g) => g.trim()).filter(Boolean),
    [securityGroups],
  );

  const canSendRequest = isRequestJsonEdited
    ? Boolean(selectedApi) && editedRequest.payload !== null
    : Boolean(selectedApi) && (query.trim().length > 0 || hasActiveFilters);

  const handleSendRequest = async () => {
    if (!canSendRequest) return;
    // An empty query with filters is a browse, not a search: the backend returns
    // the filtered set unranked. Captured now so a later edit to the box does
    // not relabel results that are already on screen.
    const payloadToSend = editedRequest.payload ?? requestPayload;
    const isBrowse = String(payloadToSend.search_term ?? '').trim().length === 0;
    setIsBrowseResult(isBrowse);
    setIsLoading(true);
    setGuardrailOutcome(NO_GUARDRAIL_OUTCOME);
    setDegraded([]);
    setRequestError(null);
    const startTime = Date.now();

    try {
      const selectedApiData = availableApis.find(api => api.id === selectedApi);
      if (!selectedApiData) throw new Error("Selected API not found");

      const response = await fetch('/api/test-api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: selectedApiData.endpointDisplay,
          payload: payloadToSend,
        }),
      });

      const endTime = Date.now();
      const elapsed = endTime - startTime;
      const responseData = await response.json();
      console.log('📥 API response:', responseData);

      setResponseTime(elapsed);
      setStatusCode(responseData.status || response.status);
      setRawResponse({
        status: responseData.status || response.status,
        statusText: responseData.statusText || response.statusText,
        success: responseData.success || response.ok,
        url: responseData.url,
        timestamp: responseData.timestamp,
        requestBody: responseData.requestBody,
        data: responseData.data,
      });
      setHeaders({
        "Content-Type": "application/json",
        "X-API-Version": "1.0",
        "X-Request-ID": `req_${Math.random().toString(36).substring(7)}`,
        "X-Response-Time": `${elapsed}ms`,
        "X-Proxy": "true",
      });

      setHasSearched(true);

      // Blocked / policy invalid / service down each get their own notice (GRD-30..33).
      const outcome = readGuardrailOutcome(responseData.status || response.status, responseData);
      setGuardrailOutcome(outcome);
      setDegraded(readDegraded(responseData.data));
      const httpStatus = Number(responseData.status || response.status);
      if (outcome.kind === "none" && httpStatus >= 400) {
        // The search route puts its reason in `message` (e.g. the graph-mode 400), FastAPI in `detail`.
        const body = responseData.data;
        const reason =
          (typeof body?.message === "string" && body.message) ||
          (typeof body?.detail === "string" && body.detail) ||
          (typeof responseData.message === "string" && responseData.message) ||
          `Request failed (${httpStatus})`;
        setRequestError(reason);
      }
      if (outcome.kind !== "none") {
        console.warn('🛡️ Guardrail outcome:', outcome);
        setResults([]);
      } else if (responseData.data?.status === "ok" || responseData.data?.status === "success") {
        setResults(responseData.data.results.map((r: any) => ({
          chunk_id: r.chunk_id,
          chunk_metadata: JSON.parse(r.chunk_metadata || "{}"),
          chunk_text: r.chunk_text,
          document_metadata: r.document_metadata,
          score: r.score,
          // Absent unless the API has confidence scoring switched on.
          confidence: typeof r.confidence === "number" ? r.confidence : undefined,
          confidence_details: r.confidence_details,
          })));
      } else if (responseData.data?.status === "no_results") {
        setResults([]);
      }
    } catch (error) {
      const endTime = Date.now();
      const elapsed = endTime - startTime;
      setResponseTime(elapsed);
      setStatusCode(500);
      setRawResponse({ error: true, message: error instanceof Error ? error.message : "Failed to send request", timestamp: new Date().toISOString() });
      setRequestError(error instanceof Error ? error.message : "Failed to send request");
      setHeaders({ "Content-Type": "application/json", "X-Error": "true", "X-Response-Time": `${elapsed}ms` });
      setHasSearched(true);
      setResults([]);
    }
    setIsLoading(false);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const downloadResults = () => {
    const dataStr = JSON.stringify(rawResponse, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    const link = document.createElement('a');
    link.setAttribute('href', dataUri);
    link.setAttribute('download', 'search_results.json');
    link.click();
  };

  const selectedApiDetails = availableApis.find(api => api.id === selectedApi);

  const dimensionOptions = Array.isArray(apiConfig?.scope?.dimensions)
    ? apiConfig.scope.dimensions
        .filter((dimension: any) => dimension?.binding === "optional")
        .map((dimension: any) => dimension.name)
        .filter(Boolean)
    : [];
  const runtimeFilterOptionSet = new Set(runtimeFilterOptions);
  const runtimeScopeDimensions = Array.isArray(apiConfig?.scope?.dimensions)
    ? apiConfig.scope.dimensions.filter((dimension: any) => {
        const name = dimension?.name;
        return Boolean(name) && !runtimeFilterOptionSet.has(name);
      })
    : [];
  const isDuplicateScopeDimension = (dimensionName: string, rowIndex: number) => {
    const normalized = dimensionName.trim();
    return (
      normalized.length > 0 &&
      scopeFilters.some((filter, otherIndex) => otherIndex !== rowIndex && filter.dimension.trim() === normalized)
    );
  };
  const runtimeDimensionDropdownOptions = Array.from(new Set([
    ...runtimeFilterOptions,
    ...(Array.isArray(apiConfig?.scope?.dimensions)
      ? apiConfig.scope.dimensions.map((dimension: any) => dimension?.name).filter(Boolean)
      : []),
  ]));

  const configPlaceholder = (value: any, fallback: string) => {
    return value === undefined || value === null ? fallback : String(value);
  };

  const renderApiConfigHint = (value: any) => {
    if (value === undefined || value === null) return null;
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">API: {String(value)}</span>
        <span>leave blank to use this</span>
      </p>
    );
  };

  const [openScopeDimensionDropdownIndex, setOpenScopeDimensionDropdownIndex] = useState<number | null>(null);
  const [openRuntimeFilterDropdownIndex, setOpenRuntimeFilterDropdownIndex] = useState<number | null>(null);
  // refs for anchoring floating dropdowns so they can be rendered in a portal
  const runtimeDropdownAnchorRefs = useRef<Array<HTMLDivElement | null>>([]);

  const requestPayload = useMemo(() => {
    const payload: Record<string, any> = {
      search_term: query,
    };

    if (testGroups.length > 0) payload.user_context = testGroups;

    if (retrievalMode !== 'api_default') payload.retrieval_mode = retrievalMode;
    if (alpha) payload.alpha = Number(alpha);
    if (topK) payload.top_k = Number(topK);
    if (limit) payload.limit = Number(limit);
    if (candidateLimit) payload.candidate_limit = Number(candidateLimit);
    if (scoreThreshold) payload.score_threshold = Number(scoreThreshold);
    if (hnswEf) payload.hnsw_ef = Number(hnswEf);
    if (payloadMaxLength) payload.payload_max_length = Number(payloadMaxLength);
    if (responseFormat !== 'api_default') payload.response_format = responseFormat;
    if (timeoutMs) payload.timeout_ms = Number(timeoutMs);
    if (includeMetadata !== 'api_default') payload.include_metadata = includeMetadata === 'true';
    if (includeChunkMetadata !== 'api_default') payload.include_chunk_metadata = includeChunkMetadata === 'true';
    if (includeScores !== 'api_default') payload.include_scores = includeScores === 'true';

    const scopePayload = scopeFilters
      .filter((filter) => filter.dimension.trim() && filter.value.trim())
      .reduce<Record<string, string>>((acc, filter) => {
        acc[filter.dimension.trim()] = filter.value;
        return acc;
      }, {});
    if (Object.keys(scopePayload).length > 0) {
      payload.scope = scopePayload;
    }

    const filtersPayload = runtimeFilters
      .filter((filter) => filter.dimension.trim() && filter.value.trim())
      .reduce<Record<string, string>>((acc, filter) => {
        acc[filter.dimension.trim()] = filter.value;
        return acc;
      }, {});
    if (Object.keys(filtersPayload).length > 0) {
      payload.filters = filtersPayload;
    }

    return payload;
  }, [query, retrievalMode, alpha, topK, limit, candidateLimit, scoreThreshold, hnswEf, payloadMaxLength, responseFormat, timeoutMs, includeMetadata, includeChunkMetadata, includeScores, scopeFilters, runtimeFilters, testGroups]);

  const configJson = useMemo(() => {
    return JSON.stringify(requestPayload, null, 2);
  }, [requestPayload]);

  // Graph retrieval does not apply document security yet: groups + graph is a 400.
  // The mode is the request's own, else the API's configured one.
  const payloadForCheck = editedRequest.payload ?? requestPayload;
  const effectiveRetrievalMode = String(payloadForCheck.retrieval_mode ?? apiConfig?.retrieval_mode ?? '').toLowerCase();
  const sendsGroups = Array.isArray(payloadForCheck.user_context) && payloadForCheck.user_context.length > 0;
  const groupsBlockedByGraph = sendsGroups && effectiveRetrievalMode.includes('graph');

  // Floating dropdown rendered into document.body to avoid clipping by ancestor overflow
  const FloatingDropdown = ({
    anchorEl,
    options,
    onSelect,
  }: {
    anchorEl: HTMLDivElement | null | undefined;
    options: string[];
    onSelect: (option: string) => void;
  }) => {
    const [style, setStyle] = useState<React.CSSProperties>({});

    useEffect(() => {
      if (!anchorEl) return;
      const update = () => {
        const rect = anchorEl.getBoundingClientRect();
        setStyle({
          position: 'absolute',
          left: rect.left + window.scrollX,
          top: rect.bottom + window.scrollY,
          width: rect.width,
          zIndex: 100000,
        });
      };
      update();
      window.addEventListener('resize', update);
      window.addEventListener('scroll', update, true);
      return () => {
        window.removeEventListener('resize', update);
        window.removeEventListener('scroll', update, true);
      };
    }, [anchorEl]);

    if (!anchorEl) return null;

    return createPortal(
      <div style={style} className="rounded-lg border border-border bg-popover shadow-xl max-h-64 overflow-y-auto">
        {options.map((opt, i) => (
          <div
            key={i}
            className="px-3 py-2 bg-popover text-popover-foreground hover:bg-accent cursor-pointer text-sm transition-colors"
            onClick={() => onSelect(opt)}
          >
            {opt}
          </div>
        ))}
      </div>,
      document.body
    );
  };

  const scopeDropdownAnchorRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [requestCollapsed, setRequestCollapsed] = React.useState(false);
  const [responseCollapsed, setResponseCollapsed] = React.useState(false);

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Request Section */}
      <Card className="rounded-xl border-border/70 shadow-sm">
          <CardHeader className="pb-2 cursor-pointer select-none" onClick={() => setRequestCollapsed(v => !v)}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <IconBadge icon={IconSend} variant="primary" size="sm" />
                <div>
                  <CardTitle className="text-base font-semibold">API Request</CardTitle>
                  <CardDescription className="text-xs">Configure and send your search request</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {hasSearched && (
                  <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                    {requestCollapsed ? "Click to edit" : "Click to collapse"}
                  </span>
                )}
                <IconChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${requestCollapsed ? "-rotate-90" : ""}`} />
              </div>
            </div>
          </CardHeader>
          {!requestCollapsed && (
          <CardContent className="space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-3">
              <Label htmlFor="api-select" className="text-xs font-semibold tracking-wide">Select API</Label>
              <Select value={selectedApi} onValueChange={setSelectedApi} disabled={isLoadingApis}>
                <SelectTrigger data-testid="select-api-endpoint">
                  <SelectValue
                    placeholder={
                      isLoadingApis ? "Loading APIs..." : availableApis.length === 0 ? "No active APIs available" : "Choose an endpoint"
                    }
                  />
                </SelectTrigger>
                <SelectContent position="popper" sideOffset={4} className="max-h-72 overflow-y-auto">
                  {isLoadingApis ? (
                    <div className="flex items-center justify-center p-2">
                      <LoadingSpinner size="sm" className="mr-2" />
                      <span className="text-sm text-muted-foreground">Loading APIs...</span>
                    </div>
                  ) : availableApis.length === 0 ? (
                    <div className="p-2 text-center text-sm text-muted-foreground">No active APIs available</div>
                  ) : (
                    availableApis.map((api) => (
                      <SelectItem key={api.id} value={api.id}>
                        <div className="flex flex-col w-full">
                          <span className="font-medium truncate">{api.name}</span>
                          {/* <span className="text-xs text-muted-foreground truncate">{api.shortEndpoint || api.endpoint.split('/').pop()}</span> */}
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              {apisError && (
                <p className="text-xs text-destructive">Failed to load active APIs: {apisError}</p>
              )}

              {isLoadingConfig ? (
                <div className="p-3">
                  <div className="flex items-center justify-center space-x-1">
                    <LoadingSpinner size="sm" />
                    <span className="text-sm text-muted-foreground">Loading...</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  {apiConfig?.retrieval_mode && (
                    <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium capitalize shadow-sm">
                      {apiConfig.retrieval_mode}
                    </span>
                  )}
                  {apiConfig?.top_k !== undefined && apiConfig?.top_k !== null && (
                    <span className="inline-flex items-center rounded-full border bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground shadow-sm">
                      top_k: {apiConfig.top_k}
                    </span>
                  )}
                  {apiConfig?.scope !== undefined && apiConfig?.scope !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium capitalize shadow-sm">
                      <Circle className="h-2.5 w-2.5 fill-violet-500 text-violet-500" />
                      scoped
                    </span>
                  )}
                </div>
              )}

            </div>

            <div className="space-y-2">
              <Label htmlFor="search-query" className="text-xs font-semibold tracking-wide">Query</Label>
              <Textarea
                id="search-query"
                placeholder="Enter your search query here..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-[100px] resize-none rounded-lg"
                data-testid="input-search-query"
              />
              {query.trim().length === 0 && (
                <p className="text-xs text-muted-foreground">
                  {hasActiveFilters
                    ? "No query — this will browse every document matching your filters, unranked."
                    : "Leave blank and set a filter below to browse instead of search."}
                </p>
              )}
            </div>

            {/* <Accordion type="single" collapsible defaultValue="runtime-params" className="w-full">
              <AccordionItem value="runtime-params" className="border rounded-md bg-white overflow-visible">
                <AccordionTrigger className="hover:no-underline bg-white py-3 text-sm ml-3 font-medium">
                  Runtime Parameters
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pt-2 bg-white border-t overflow-visible"> */}
                  {/* <div className="border rounded-md p-3 mx-3 font-bold"> */}
                  <div className="rounded-xl border border-border/70 bg-muted/20 p-4">

                    <div className="border-b border-border/70 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Retrieval
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5 mt-4">
                      <div className="space-y-2">
                        <Label htmlFor="retrieval-mode" className="text-xs font-semibold tracking-wide">Search mode (retrieval_mode)</Label>
                        <Select value={retrievalMode} onValueChange={setRetrievalMode}>
                          <SelectTrigger id="retrieval-mode" className="mt-1">
                            <SelectValue placeholder={configPlaceholder(apiConfig?.retrieval_mode, 'API default')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="api_default">API default</SelectItem>
                            <SelectItem value="hybrid">hybrid</SelectItem>
                            <SelectItem value="semantic">semantic</SelectItem>
                            <SelectItem value="keyword">keyword</SelectItem>
                          </SelectContent>
                        </Select>
                        {renderApiConfigHint(apiConfig?.retrieval_mode)}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="alpha" className="text-xs font-semibold tracking-wide">Vector weight (alpha)
                          <span className="text-xs font-normal text-muted-foreground"> 0=keyword · 1=vector</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{alpha || (apiConfig?.alpha ?? 0.7)}</span>                        
                        </div>
                          <input type="range" id="alpha" min={0} max={1} step={0.05}
                            value={alpha || (apiConfig?.alpha ?? 0.7)}
                            onChange={(e) => setAlpha(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                            <div className="flex justify-between text-[10px] text-muted-foreground"><span>0</span><span>0.5</span><span>1</span></div>
                        {renderApiConfigHint(apiConfig?.alpha)}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="top-k" className="text-xs font-semibold tracking-wide">Top k (top_k)</Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{topK || configPlaceholder(apiConfig?.top_k, '10')}</span>
                        </div>
                        <input type="range" id="top-k" min={1} max={100} step={1}
                          value={topK || (apiConfig?.top_k ?? 10)}
                          onChange={(e) => setTopK(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>1</span><span>50</span><span>100</span></div>
                        {renderApiConfigHint(apiConfig?.top_k)}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="limit" className="text-xs font-semibold tracking-wide">Limit <span className="text-xs font-normal text-muted-foreground">(overrides top_k)</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{limit || configPlaceholder(apiConfig?.limit, '10')}</span>
                        </div>
                        <input type="range" id="limit" min={1} max={200} step={1}
                          value={limit || (apiConfig?.limit ?? 10)}
                          onChange={(e) => setLimit(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>1</span><span>100</span><span>200</span></div>
                        {renderApiConfigHint(apiConfig?.limit)}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="score-threshold" className="text-xs font-semibold tracking-wide">Min relevance <span className="text-xs font-normal text-muted-foreground">(0 = return all)</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{scoreThreshold || "0"}</span>
                        </div>
                        <input type="range" id="score-threshold" min={0} max={1} step={0.05}
                          value={scoreThreshold || 0}
                          onChange={(e) => setScoreThreshold(e.target.value === "0" ? "" : e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>0 (off)</span><span>0.5</span><span>1.0</span></div>
                        {renderApiConfigHint(apiConfig?.score_threshold)}
                      </div>

                      

                    </div>
                  </div>

                  {/* <div className=" font-bold"> */}
                                    <div>


                  <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="advanced-retrieval" className="rounded-xl border border-border/70 bg-card overflow-visible shadow-sm">
                          <AccordionTrigger className="hover:no-underline px-4 py-3 text-sm font-semibold">
                            Advanced
                          </AccordionTrigger>
                          <AccordionContent className="space-y-4 border-t pt-3 overflow-visible">


                            <div className="mx-3 rounded-xl border border-border/70 bg-muted/20 p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="candidate-limit" className="text-xs font-semibold tracking-wide">Result pool <span className="text-xs font-normal text-muted-foreground">(pre-reranking)</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{candidateLimit || configPlaceholder(apiConfig?.candidate_limit, '50')}</span>
                        </div>
                        <input type="range" id="candidate-limit" min={10} max={500} step={5}
                          value={candidateLimit || (apiConfig?.candidate_limit ?? 50)}
                          onChange={(e) => setCandidateLimit(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>10</span><span>250</span><span>500</span></div>
                        {renderApiConfigHint(apiConfig?.candidate_limit)}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="hnsw-ef" className="text-xs font-semibold tracking-wide">Score Accuracy (hnsw_ef) <span className="text-xs font-normal text-muted-foreground">Qdrant/Milvus only</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{hnswEf || configPlaceholder(apiConfig?.hnsw_ef, '128')}</span>
                        </div>
                        <input type="range" id="hnsw-ef" min={16} max={512} step={16}
                          value={hnswEf || (apiConfig?.hnsw_ef ?? 128)}
                          onChange={(e) => setHnswEf(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>16 Fast</span><span>128 Balanced</span><span>512 Thorough</span></div>
                        {renderApiConfigHint(apiConfig?.hnsw_ef)}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="payload-max-length" className="text-xs font-semibold tracking-wide">Text truncation <span className="text-xs font-normal text-muted-foreground">(response only)</span></Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{payloadMaxLength || configPlaceholder(apiConfig?.payload_max_length, '2000')}</span>
                        </div>
                        <input type="range" id="payload-max-length" min={100} max={8000} step={50}
                          value={payloadMaxLength || (apiConfig?.payload_max_length ?? 2000)}
                          onChange={(e) => setPayloadMaxLength(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>100</span><span>4000</span><span>8000</span></div>
                        {renderApiConfigHint(apiConfig?.payload_max_length)}
                      </div>
                      </div>
                      </div>
                      </AccordionContent>
                      </AccordionItem>
                      </Accordion>
                      </div>

                  {/* <div className="border rounded-md p-3 mx-3 font-bold"> */}
                                    <div className="rounded-xl border border-border/70 bg-muted/20 p-4">

                    <div className="border-b border-border/70 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Response
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5 mt-4">
                      <div className="space-y-2">
                        <Label htmlFor="response-format" className="text-xs font-semibold tracking-wide">Format</Label>
                        <Select value={responseFormat} onValueChange={setResponseFormat}>
                          <SelectTrigger id="response-format" className="mt-1">
                            <SelectValue placeholder={configPlaceholder(apiConfig?.response_format, 'API default')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="api_default">API default</SelectItem>
                            <SelectItem value="standard">standard</SelectItem>
                            <SelectItem value="openai">openai</SelectItem>
                            <SelectItem value="elastic">elastic</SelectItem>
                          </SelectContent>
                        </Select>
                        {renderApiConfigHint(apiConfig?.response_format)}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="timeout-ms" className="text-xs font-semibold tracking-wide">Timeout (ms)</Label>
                          <span className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-mono font-semibold text-primary">{timeoutMs || (apiConfig?.timeout_ms ?? 5000)}</span>
                        </div>
                        <input type="range" id="timeout-ms" min={500} max={60000} step={500}
                          value={timeoutMs || (apiConfig?.timeout_ms ?? 5000)}
                          onChange={(e) => setTimeoutMs(e.target.value)}
                          className="w-full accent-primary h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground"><span>0.5s</span><span>30s</span><span>60s</span></div>
                        {renderApiConfigHint(apiConfig?.timeout_ms)}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="include_metadata" className="text-xs font-semibold tracking-wide">Include Document metadata</Label>
                        <Select value={includeMetadata} onValueChange={setIncludeMetadata}>
                          <SelectTrigger id="include_metadata" className="mt-1">
                            <SelectValue placeholder={configPlaceholder(apiConfig?.include_metadata, 'API default')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="api_default">API default</SelectItem>
                            <SelectItem value="true">Yes</SelectItem>
                            <SelectItem value="false">No</SelectItem>
                          </SelectContent>
                        </Select>
                        {renderApiConfigHint(apiConfig?.include_metadata)}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="include-chunk-metadata" className="text-xs font-semibold tracking-wide">Chunk metadata</Label>
                        <Select value={includeChunkMetadata} onValueChange={setIncludeChunkMetadata}>
                          <SelectTrigger id="include-chunk-metadata" className="mt-1">
                            <SelectValue placeholder={configPlaceholder(apiConfig?.include_chunk_metadata, 'API default')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="api_default">API default</SelectItem>
                            <SelectItem value="true">Yes</SelectItem>
                            <SelectItem value="false">No</SelectItem>
                          </SelectContent>
                        </Select>
                        {renderApiConfigHint(apiConfig?.include_chunk_metadata)}
                      </div>


                      <div className="space-y-2">
                        <Label htmlFor="include-scores" className="text-xs font-semibold tracking-wide">Include Scores</Label>
                        <Select value={includeScores} onValueChange={setIncludeScores}>
                          <SelectTrigger id="include-scores" className="mt-1">
                            <SelectValue placeholder={configPlaceholder(apiConfig?.include_scores, 'API default')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="api_default">API default</SelectItem>
                            <SelectItem value="true">Yes</SelectItem>
                            <SelectItem value="false">No</SelectItem>
                          </SelectContent>
                        </Select>
                        {renderApiConfigHint(apiConfig?.include_scores)}
                      </div>
                    </div>
                  </div>
                {/* </AccordionContent>
              </AccordionItem>
            </Accordion> */}

            <Accordion type="single" collapsible className="w-full">
              <AccordionItem value="scope-filter" className="rounded-xl border border-border/70 bg-card overflow-visible shadow-sm">
                <AccordionTrigger className="hover:no-underline px-4 py-3 text-sm font-semibold">
                  Scope Filter
                </AccordionTrigger>
                <AccordionContent className="space-y-4 border-t pt-3">
                  {apiConfig?.scope !== undefined && apiConfig?.scope !== null && (
                    <div className="mx-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs font-semibold uppercase tracking-wide text-primary">
                      DECLARED DIMENSIONS

                  {apiConfig?.scope?.dimensions && Array.isArray(apiConfig.scope.dimensions) && apiConfig.scope.dimensions.length > 0 && (
                    <div className="mt-2 space-y-1.5 normal-case tracking-normal">
                      {apiConfig.scope.dimensions.map((dimension: any, index: number) => (
                        <div key={index} className="grid grid-cols-12 items-center gap-2 rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm font-normal text-foreground">
                          <div className="col-span-3">
                            <div className="truncate font-medium">
                              {dimension.name || '-'}
                            </div>
                          </div>
                          <div className="col-span-6">
                          {dimension.metadata_key !== null ? (
                            <div>
                              <div className="text-muted-foreground">{dimension.source || '-'}.{dimension.metadata_key || '-'}</div>
                            </div>
                          ):(
                            <div>
                              <div className="text-muted-foreground">{dimension.source || '-'}</div>
                            </div>
                          )}
                          </div>
                          <div className="col-span-1 mx-3">
                          {dimension.binding == "optional" && (
                            <div>
                              <div className="font-medium text-muted-foreground">{dimension.binding || '-'}</div>
                            </div>
                          )}
                          {dimension.binding == "required" && (
                            <div>
                              <div className="font-medium text-destructive">{dimension.binding || '-'}</div>
                            </div>
                          )}
                          {dimension.binding == "fixed" && (
                            <div>
                              <div className="font-medium text-success">{dimension.binding || '-'}</div>
                            </div>
                          )}
                          </div>
                          <div className="col-span-2 flex items-center justify-end">
                            {dimension.binding === "optional" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => addScopeFilter(dimension.name || '')}
                                className="h-6 w-6 rounded-md p-0"
                              >
                                <Plus className="w-4 h-4" />
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                      </div>
                    )}
                    </div>
                  )}

                  <div className="space-y-3">
                    {scopeFilters.map((filter, index) => (
                      <React.Fragment key={index}>
                        <div className="grid grid-cols-12 mx-3 gap-5 items-end pt-1">
                          <div className="col-span-5 space-y-1">
                            <div ref={(el) => (scopeDropdownAnchorRefs.current[index] = el)} className="relative w-full overflow-visible">
                              <Input
                                id={`scope-dimension-${index}`}
                                value={filter.dimension}
                                onChange={(e) =>
                                  handleScopeFilterChange(index, "dimension", e.target.value)
                                }
                                placeholder="dimension"
                                className="w-full pr-8"
                                disabled={filter.isLocked}
                                readOnly={filter.isLocked}
                              />

                              {!filter.isLocked && dimensionOptions.length > 0 && (
                                <span
                                  onClick={() =>
                                    setOpenScopeDimensionDropdownIndex(
                                      openScopeDimensionDropdownIndex === index ? null : index
                                    )
                                  }
                                  className="absolute right-3 top-[50%] -translate-y-[50%] cursor-pointer text-xs text-muted-foreground transition-colors hover:text-primary"
                                >
                                  ▼
                                </span>
                              )}

                              {!filter.isLocked && openScopeDimensionDropdownIndex === index && dimensionOptions.length > 0 && (
                                <FloatingDropdown
                                  anchorEl={scopeDropdownAnchorRefs.current[index]}
                                  options={dimensionOptions
                                    .filter((dimensionName: string) => {
                                      const normalized = dimensionName.trim();
                                      return !scopeFilters.some((filter, filterIndex) => filterIndex !== index && filter.dimension.trim() === normalized);
                                    })}
                                  onSelect={(dimensionName: string) => {
                                    handleScopeFilterChange(index, "dimension", dimensionName);
                                    setOpenScopeDimensionDropdownIndex(null);
                                  }}
                                />
                              )}
                            </div>
                          </div>
                          <div className="col-span-5 space-y-1">
                            <Input
                              id={`scope-value-${index}`}
                              value={filter.value}
                              onChange={(e) => handleScopeFilterChange(index, 'value', e.target.value)}
                              placeholder="value"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="col-span-1 rounded-lg"
                            onClick={() => removeScopeFilter(index)}
                            aria-label="Remove scope filter"
                            disabled={filter.isLocked}
                          >
                            Remove
                          </Button>
                        </div>
                        {isDuplicateScopeDimension(filter.dimension, index) && (
                          <div className="grid grid-cols-12 mx-3 gap-5 pb-1">
                            <div className="col-span-5 col-start-1 text-xs text-destructive">
                              Duplicate name is not allowed.
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => addScopeFilter()} className="mx-3 gap-1.5 rounded-lg">
                    <Plus className="w-4 h-4" />
                    Add scope filter
                  </Button>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            
            <Accordion type="single" collapsible className="w-full">
              <AccordionItem value="scope-filter" className="rounded-xl border border-border/70 bg-card overflow-visible shadow-sm">
                <AccordionTrigger className="hover:no-underline px-4 py-3 text-sm font-semibold">
                  Runtime Filters
                </AccordionTrigger>
                <AccordionContent className="space-y-4 border-t pt-3 overflow-visible">
                  <div className="mx-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs font-semibold uppercase tracking-wide text-primary">
                    AVAILABLE FILTERS
                    <div className="mt-2 space-y-1.5 normal-case tracking-normal">
                      {runtimeFilterOptions.map((filterName: string, index: number) => (
                        <div key={index} className="grid grid-cols-3 items-center gap-3 rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm font-normal text-foreground">
                          <div>
                            <div className="truncate font-medium">
                              {filterName}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">{filterName}</div>
                          </div>
                          <div className="flex items-center justify-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => addRuntimeFilter(filterName || '')}
                                className="h-6 w-6 rounded-md p-0"
                              >
                                <Plus className="w-4 h-4" />
                              </Button>
                          </div>
                        </div>

                      ))}
                        </div>
                    {runtimeScopeDimensions.length > 0 && (
                    <div className="mt-1.5 space-y-1.5 normal-case tracking-normal">
                      {runtimeScopeDimensions.map((dimension: any, index: number) => (
                        <div key={index} className="grid grid-cols-3 items-center gap-3 rounded-md border border-border/60 bg-background px-2 py-1.5 text-sm font-normal text-foreground">
                          <div>
                            <div className="truncate font-medium">
                              {dimension.name || '-'}
                            </div>
                          </div>
                          {dimension.metadata_key !== null ? (
                            <div>
                              <div className="text-muted-foreground">{dimension.source || '-'}.{dimension.metadata_key || '-'}</div>
                            </div>
                          ) : (
                            <div>
                              <div className="text-muted-foreground">{dimension.source || '-'}</div>
                            </div>
                          )}
                          <div className="flex items-center justify-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => addRuntimeFilter(dimension.name || '')}
                                className="h-6 w-6 rounded-md p-0"
                              >
                                <Plus className="w-4 h-4" />
                              </Button>
                          </div>
                        </div>
                      ))}
                      </div>
                    )}
                    <div className="pt-2 text-[11px] font-normal normal-case tracking-normal text-muted-foreground">
                      Filters narrow results within the active scope. Built-in filters work even when the API has no declared scope dimensions.
                    </div>
                  </div>
                  <div className="space-y-3">
                    {runtimeFilters.map((filter, index) => (
                      <div key={index} className="grid grid-cols-12 gap-5 mx-3 items-end pt-1 overflow-visible ${openRuntimeFilterDropdownIndex === index ? 'z-[9999]' : 'z-0'}">
                        <div className="col-span-5 space-y-1">
                          <div ref={(el) => (runtimeDropdownAnchorRefs.current[index] = el)} className="relative w-full overflow-visible">
                            <Input
                              id={`runtime-dimension-${index}`}
                              value={filter.dimension}
                              onChange={(e) =>
                                handleRuntimeFilterChange(index, "dimension", e.target.value)
                              }
                              placeholder="dimension"
                              className="w-full pr-8"
                            />
                            {runtimeDimensionDropdownOptions.length > 0 && (
                              <span
                                onClick={() =>
                                  setOpenRuntimeFilterDropdownIndex(
                                    openRuntimeFilterDropdownIndex === index ? null : index
                                  )
                                }
                                className="absolute right-3 top-[50%] -translate-y-[50%] cursor-pointer text-xs text-muted-foreground transition-colors hover:text-primary"
                              >
                                ▼
                              </span>
                            )}
                            {openRuntimeFilterDropdownIndex === index && runtimeDimensionDropdownOptions.length > 0 && (
                              <FloatingDropdown
                                anchorEl={runtimeDropdownAnchorRefs.current[index]}
                                options={runtimeDimensionDropdownOptions}
                                onSelect={(optionName: string) => {
                                  handleRuntimeFilterChange(index, "dimension", optionName);
                                  setOpenRuntimeFilterDropdownIndex(null);
                                }}
                              />
                            )}
                          </div>
                        </div>
                        <div className="col-span-5 space-y-1">
                          <Input
                            id={`runtime-value-${index}`}
                            value={filter.value}
                            onChange={(e) => handleRuntimeFilterChange(index, 'value', e.target.value)}
                            placeholder="value"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="col-span-1 rounded-lg"
                          onClick={() => removeRuntimeFilter(index)}
                          aria-label="Remove runtime filter"
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => addRuntimeFilter()} className="mx-3 gap-1.5 rounded-lg">
                    <Plus className="w-4 h-4" />
                    Add runtime filter
                  </Button>
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            <div className="space-y-2 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="test-security-groups" className="text-sm font-semibold">Test as security groups</Label>
                {selectedApiDetails?.name && <ApiDocumentSecurityBadge apiName={selectedApiDetails.name} />}
              </div>
              <Textarea
                id="test-security-groups"
                value={securityGroups}
                onChange={(e) => setSecurityGroups(e.target.value)}
                placeholder={'One group per line or comma-separated, e.g.\nclaims:group:legal'}
                className="min-h-[64px] font-mono text-xs"
                aria-describedby="test-security-groups-hint"
                data-testid="textarea-security-groups"
              />
              <p id="test-security-groups-hint" className="text-xs text-muted-foreground">
                Searches as these groups (sent as <code>user_context</code>) — the results a consumer app sending them would
                get. Leave empty for full results. Groups only filter when this API enforces document security; if it does
                not, full results are expected and are not a leak.
              </p>
              {isRequestJsonEdited && securityGroups.trim() && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  The Request JSON is edited, so it is sent as typed — reset it to apply these groups.
                </p>
              )}
              {groupsBlockedByGraph && (
                <p className="text-xs text-destructive" role="alert">
                  Graph search does not apply document security yet — remove the groups or choose another search mode.
                </p>
              )}
            </div>

            <Accordion type="single" collapsible className="w-full">
              <AccordionItem value="raw-request" className="rounded-xl border border-border/70 bg-card overflow-visible shadow-sm">
                <AccordionTrigger className="hover:no-underline px-4 py-3 text-sm font-semibold">
                  <span className="flex items-center gap-2">
                    Request JSON
                    {isRequestJsonEdited && (
                      <Badge variant="outline" className="text-[10px] font-medium">Edited</Badge>
                    )}
                  </span>
                </AccordionTrigger>
                <AccordionContent className="space-y-2 border-t pt-3 pb-3 overflow-visible">
                <div className="mx-3 flex items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    {isRequestJsonEdited
                      ? 'Sending this JSON as edited — changes to the fields above are not applied until you reset.'
                      : 'Editable — changes here are sent as the request body.'}
                  </p>
                  {isRequestJsonEdited && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 rounded-lg text-xs"
                      onClick={() => setEditedRequestJson(null)}
                      data-testid="button-reset-request-json"
                    >
                      Reset to form
                    </Button>
                  )}
                </div>
                <div className="mx-3 overflow-hidden rounded-lg border border-border/70 shadow-sm">
                    <textarea
                                    id="config"
                                    spellCheck={false}
                                    value={editedRequestJson ?? configJson}
                                    onChange={(e) => setEditedRequestJson(e.target.value)}
                                    aria-invalid={!!editedRequest.error}
                                    data-testid="textarea-request-json"
                                    className={`w-full h-[250px] overflow-auto font-mono text-sm rounded-md border bg-background px-3 py-3 ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-y ${editedRequest.error ? 'border-destructive' : 'border-input'}`}
                                  />
                </div>
                {editedRequest.error && (
                  <p className="mx-3 text-xs text-destructive">Invalid JSON: {editedRequest.error}</p>
                )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            <Button onClick={() => { handleSendRequest(); setRequestCollapsed(true); }} disabled={!canSendRequest || isLoading || groupsBlockedByGraph} className="h-10 w-full gap-1.5 rounded-lg text-sm font-semibold shadow-sm" data-testid="button-send-request">
              {isLoading ? (
                <><LoadingSpinner size="sm" className="mr-2" /> Sending Request...</>
              ) : (
                <><IconRun className="w-4 h-4 mr-2" /> Send Request</>
              )}
            </Button>
          </CardContent>
          )}
        </Card>

      {/* Response Section */}
        <Card className={`rounded-xl shadow-sm transition-colors ${hasSearched ? "border-primary/30" : "border-border/70"}`}>
          <CardHeader className="pb-2 cursor-pointer select-none" onClick={() => hasSearched && setResponseCollapsed(v => !v)}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <IconBadge icon={IconTerminal} variant="primary" size="sm" />
                <div>
                  <CardTitle className="text-base font-semibold">Response</CardTitle>
                  <CardDescription className="text-xs">API response and search results</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {isLoading && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <LoadingSpinner size="sm" />
                    <span>Processing...</span>
                  </div>
                )}
                {statusCode && responseTime && !isLoading && (
                  <div className="flex items-center space-x-2">
                    <Badge
                      variant={statusCode >= 200 && statusCode < 300 ? "default" : "destructive"}
                      className={statusCode >= 200 && statusCode < 300 ? "bg-success/10 text-success border-success/20" : "bg-destructive/10 text-destructive border-destructive/20"}
                    >
                      {statusCode >= 200 && statusCode < 300 ? <IconSuccess className="w-3 h-3 mr-1" /> : <IconAlert className="w-3 h-3 mr-1" />}
                      {statusCode} {statusCode >= 200 && statusCode < 300 ? 'OK' : statusCode === 422 ? 'Unprocessable Entity' : 'Error'}
                    </Badge>
                    <div className="flex items-center text-xs text-muted-foreground">
                      <IconClock className="w-3 h-3 mr-1" />
                      {responseTime}ms
                    </div>
                    {hasSearched && (
                      <button
                        type="button"
                        onClick={() => { setRequestCollapsed(false); }}
                        className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <IconChevronDown className="w-3 h-3 -rotate-90" /> Edit Request
                      </button>
                    )}
                  </div>
                )}
                {hasSearched && !isLoading && (
                  <IconChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${responseCollapsed ? "-rotate-90" : ""}`} />
                )}
                {!hasSearched && !isLoading && (
                  <span className="text-xs text-muted-foreground italic">Awaiting request…</span>
                )}
              </div>
            </div>
          </CardHeader>
          {!responseCollapsed && <CardContent onClick={(e) => e.stopPropagation()}>
            {!hasSearched && !isLoading && (
              <div className="text-center py-10 text-muted-foreground">
                <IconTerminal className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Send a request above to see results here</p>
              </div>
            )}

            {isLoading && (
              <div className="text-center py-10">
                <LoadingSpinner className="mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">Processing your request…</p>
              </div>
            )}

            {hasSearched && !isLoading && results.length >= 0 && (
              <Tabs defaultValue="results" className="w-full">
                <TabsList className="grid h-10 w-full grid-cols-3 rounded-xl border bg-muted/50 p-1">
                  <TabsTrigger value="results" className="flex items-center gap-2 rounded-lg data-[state=active]:shadow-sm">
                    <span>Results</span>
                    <div className={`min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full text-[11px] font-bold transition-all ${results.length > 0 ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                      {results.length}
                    </div>
                  </TabsTrigger>
                  <TabsTrigger value="json" className="rounded-lg data-[state=active]:shadow-sm">Raw JSON</TabsTrigger>
                  <TabsTrigger value="headers" className="rounded-lg data-[state=active]:shadow-sm">Headers</TabsTrigger>
                </TabsList>

                <TabsContent value="results" className="space-y-4 mt-4">
                  {isBrowseResult && results.length > 0 && (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-primary dark:border-primary/30">
                      Browse — showing all matching documents. No query was given, so these are
                      unranked and every result carries the same score.
                    </div>
                  )}
                  {guardrailOutcome.kind === "none" && <DegradedNotice entries={degraded} />}
                  {guardrailOutcome.kind !== "none" && (
                    <GuardrailSearchNotice outcome={guardrailOutcome} showDetail={cbRole === "admin"} />
                  )}
                  {requestError && guardrailOutcome.kind === "none" && (
                    <Alert variant="destructive" className="rounded-lg">
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription className="whitespace-pre-wrap break-words text-sm">{requestError}</AlertDescription>
                    </Alert>
                  )}
                  {results.length === 0 && guardrailOutcome.kind === "none" && !requestError && (
                    <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
                        </svg>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">No matching documents found</p>
                        <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                          The knowledge base was queried successfully (200 OK) but returned no results. Try different keywords, adjust score threshold, or verify documents have been ingested into this API.
                        </p>
                      </div>
                    </div>
                  )}
                  <div className="space-y-4 overflow-y-auto">
                      {results.map((result, index) => {
                        const isExpanded=expandedCards.includes(index);
                        const score = (result.score * 100).toFixed(1);
                        const scoreNum = result.score;
                        const scoreTier = scoreNum >= 0.85 ? "high" : scoreNum >= 0.7 ? "mid" : "low";

                        return (
                          <div
                            key={index}
                            className="relative rounded-xl border border-border/70 bg-card p-4 pl-5 shadow-sm hover:shadow-md transition-shadow"
                          >
                            {/* Left accent bar */}
                            <div
                              className={`absolute left-0 top-0 h-full w-1 rounded-l-xl
                                ${scoreTier === "high" ? "bg-primary" : scoreTier === "mid" ? "bg-[hsl(var(--warning))]" : "bg-muted-foreground/30"}
                              `}
                            />

                            {/* Top Row */}
                            <div className="flex items-start justify-between">
                              <div className="flex items-center gap-3">
                                
                                {/* Rank chip */}
                                <div className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                                  index === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                                }`}>
                                  {index + 1}
                                </div>

                                {/* Score Badge */}
                                <Badge
                                  variant={scoreTier === "high" ? "soft" : scoreTier === "mid" ? "softWarning" : "softDanger"}
                                  className="text-xs font-semibold px-2 py-0.5 tabular-nums"
                                  title="Relevance — how well this chunk matches the query."
                                >
                                  {score}%
                                </Badge>

                                {/* Source confidence — a second, independent number. Never sorted on. */}
                                {typeof result.confidence === "number" && (
                                  <Badge
                                    variant="outline"
                                    className="text-xs font-medium px-2 py-0.5 tabular-nums border-dashed"
                                    title={confidenceTooltip(result.confidence_details)}
                                  >
                                    trust {(result.confidence * 100).toFixed(0)}%
                                  </Badge>
                                )}

                                {/* File Name */}
                                <div>
                                  <p className="font-semibold text-sm">
                                    {result.document_metadata?.document_name}
                                  </p>

                                  <p className="text-xs text-muted-foreground">
                                    chunk: {result.chunk_id}
                                  </p>
                                </div>
                              </div>

                              <button onClick={() => toggleExpand(index)} className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${isExpanded ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15" : "text-muted-foreground bg-muted/50 hover:bg-muted/70"}`}>
                                {isExpanded ? "Collapse ▲" : "Expand ▼"}
                              </button>
                            </div>

                            {/* TEXT */}
                            <p className="mt-4 text-sm leading-7 text-foreground/80">
                              {isExpanded
                                ? result.chunk_text
                                : result.chunk_text
                                    .split(". ")
                                    .slice(0, 2)
                                    .join(". ") + "..."}
                            </p>

                            {/* SHOW MORE */}
                            {!isExpanded && (
                              <button
                                onClick={() => toggleExpand(index)}
                                className="mt-2 text-sm font-medium text-primary hover:underline"
                              >
                                Show more ▼
                              </button>
                            )}

                            {/* SOURCE */}
                            <div className="mt-2 text-xs text-muted-foreground">
                              {result.document_metadata?.source_path}
                            {!isExpanded && (
                            <span onClick={() => toggleExpand(index)} className="ml-6 text-sm font-medium text-muted-foreground underline hover:cursor-pointer">
                                doc meta . chunk meta
                            </span>)}
                            </div>

                            {/* EXPANDED SECTION */}
                            {isExpanded && (
                              <div className="mt-4 rounded-xl border border-border/70 bg-muted/10 overflow-hidden">

                                {/* Tabs */}
                                <div className="flex border-b bg-background">
                                  <button
                                    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors
                                      ${
                                        activeTab === "document"
                                          ? "border-primary text-primary"
                                          : "border-transparent text-muted-foreground hover:text-foreground"
                                      }
                                    `}
                                    onClick={() => setActiveTab("document")}
                                  >
                                    Document Info
                                  </button>

                                  <button
                                    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors
                                      ${
                                        activeTab === "chunk"
                                          ? "border-primary text-primary"
                                          : "border-transparent text-muted-foreground hover:text-foreground"
                                      }
                                    `}
                                    onClick={() => setActiveTab("chunk")}
                                  >
                                    Chunk Info
                                  </button>
                                </div>

                                {/* CONTENT */}
                                <div className="divide-y">

                                  {activeTab === "document" && (
                                    <>
                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          doc_id
                                        </span>

                                        <span>
                                          {result.document_metadata?.doc_id}
                                        </span>
                                      </div>

                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          document_name
                                        </span>

                                        <span>
                                          {result.document_metadata?.document_name}
                                        </span>
                                      </div>

                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          source_path
                                        </span>

                                        <span className="break-all">
                                          {result.document_metadata?.source_path}
                                        </span>
                                      </div>

                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          source_type
                                        </span>

                                        <span>
                                          {result.document_metadata?.source_type}
                                        </span>
                                      </div>
                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          metadata_json
                                        </span>

                                        <span>
                                          {result.document_metadata?.metadata_json}
                                        </span>
                                      </div>
                                    </>
                                  )}

                                  {activeTab === "chunk" && (
                                    <>
                                      <div className="grid grid-cols-[180px_1fr] px-4 py-3">
                                        <span className="text-muted-foreground">
                                          chunk_id
                                        </span>

                                        <span>{result.chunk_id}</span>
                                      </div>
                                      {Object.entries(result.chunk_metadata || {}).map(
                                        ([key, value]) => (
                                          <div
                                            key={key}
                                            className="grid grid-cols-[180px_1fr] px-4 py-3"
                                          >
                                            <span className="text-muted-foreground">
                                              {key}
                                            </span>

                                            <div className="space-y-2">

                                              {/* Nested Object */}
                                              {typeof value === "object" &&
                                              value !== null &&
                                              !Array.isArray(value) ? (
                                                Object.keys(value).length === 0 ? (
                                                  <span className="text-muted-foreground">
                                                    -
                                                  </span>
                                                ) : (
                                                <div className="rounded-md border bg-muted/20 overflow-hidden">
                                                  {Object.entries(value).map(([subKey, subValue]) => (
                                                    <div
                                                      key={subKey}
                                                      className="grid grid-cols-[140px_1fr] border-b px-3 py-2 last:border-b-0"
                                                    >
                                                      <span className="text-xs text-muted-foreground">
                                                        {subKey}
                                                      </span>

                                                      <span className="text-sm break-all">
                                                        {String(subValue)}
                                                      </span>
                                                    </div>
                                                  ))}
                                                </div>
                                              )) : Array.isArray(value) ? (

                                                value.length > 0 ? (
                                                  <span>{JSON.stringify(value)}</span>
                                                ) : (
                                                  <span className="text-muted-foreground">-</span>
                                                )

                                              ) : (

                                                /* Normal Value */
                                                <span className="break-all">
                                                  {String(value)}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        )
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                </TabsContent>

                <TabsContent value="json" className="mt-4">
                  <JsonViewer data={rawResponse} />
                </TabsContent>

                <TabsContent value="headers" className="mt-4">
                  <div className="divide-y rounded-xl border border-border/70 bg-muted/20 px-4 shadow-sm">
                    {Object.entries(headers).map(([key, value]) => (
                      <div key={key} className="flex justify-between gap-4 py-2.5 text-sm">
                        <span className="text-muted-foreground font-medium">{key}:</span>
                        <span className="font-mono text-xs sm:text-sm break-all text-right">{value}</span>
                      </div>
                    ))}
                  </div>
                </TabsContent>
              </Tabs>
            )}

          </CardContent>}
        </Card>
    </div>
  );
};

// ─── Main Page ──────────────────────────────────────────────────────────────────

export default function ManageApisNewPage() {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('tab') === 'test' ? 'test' : 'create';
    } catch { return 'create'; }
  });

  // Parse URL params for Test tab pre-selection on each render so the selected
  // API stays in sync when the user jumps from the list into Evaluate.
  const apiIdParam = new URLSearchParams(window.location.search).get('apiId') || undefined;
  const apiNameParam = new URLSearchParams(window.location.search).get('apiName') || undefined;

  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('list');

  const handleEvaluateApi = useCallback((api: any) => {
    const params = new URLSearchParams(window.location.search);
    params.set('tab', 'test');
    if (api?.id) {
      params.set('apiId', String(api.id));
    } else {
      params.delete('apiId');
    }
    if (api?.name) {
      params.set('apiName', String(api.name));
    } else {
      params.delete('apiName');
    }
    window.history.pushState({}, '', `${window.location.pathname}?${params.toString()}`);
    setActiveTab('test');
  }, []);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [availableApis, setAvailableApis] = useState<any[]>([]);
  const [isLoadingApis, setIsLoadingApis] = useState<boolean>(true);
  const [apisError, setApisError] = useState<string | null>(null);

  // Advisory notices from the save that brought us here. Usually nothing.
  const [saveNotices, setSaveNotices] = useState<SaveNotices | null>(null);
  useEffect(() => {
    setSaveNotices(takeSaveNotices());
  }, []);

  const fetchApis = React.useCallback(async () => {
    console.log('🔄 Fetching APIs list...');
    setIsLoadingApis(true);
    setApisError(null);
    try {
      const listUrl = buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.LIST);
      console.log(`🌐 API List URL: ${listUrl}`);
      const resp = await fetch(listUrl, { method: 'GET' });
      console.log(`📡 API List Response: ${resp.status} ${resp.statusText}`);
      if (!resp.ok) {
        const statusMessage = getStatusSpecificErrorMessage(resp.status, `Failed to fetch APIs (${resp.status})`);
        console.error(`❌ API List failed: ${resp.status} ${resp.statusText}`);
        throw new Error(statusMessage);
      }
      const body = await resp.json();
      console.log('📥 Raw API list response:', body);
      const items = Array.isArray(body.apis) ? body.apis : [];
      console.log(`✅ Loaded ${items.length} APIs:`, items.map((api: any) => ({ name: api.name, id: api.id, created: api.createdAt || api.created_at })));
      setAvailableApis(items);
    } catch (err: any) {
      console.error('❌ Failed loading APIs:', err);
      setApisError(err.message || String(err));
      toast({
        title: "Error",
        description: err?.statusMessage || err?.message || "Failed to load connection APIs.",
        variant: "destructive",
        duration: 3000,
      });
      setAvailableApis([]);
    } finally {
      setIsLoadingApis(false);
    }
  }, [toast, queryClient]);


  useEffect(() => {
    fetchApis();
  }, [fetchApis]);

  return (
    <div className="min-h-full bg-muted/30">
      <PageHeader
        title="Search APIs"
        subtitle="Manage your search APIs and test them against live queries."
        icon={IconApi}
        iconVariant="primary"
        actions={
          /* Action buttons - only show when on create tab */
          activeTab === 'create' ? (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border bg-card p-0.5 shadow-sm">
                <Button
                  variant={viewMode === 'cards' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('cards')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="Cards view"
                >
                  <IconLayoutGrid className="w-4 h-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('list')}
                  className="h-7 rounded-md px-2.5"
                  aria-label="List view"
                >
                  <IconList className="w-4 h-4" />
                </Button>
              </div>
              <Button size="sm" className="gap-1.5 rounded-lg" onClick={() => (window.location.href = '/api/manage-new/create')}>
                <IconAdd className="w-4 h-4" />
                New API
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="p-6">
      {/* The save succeeded — these are things worth knowing, not failures.
          Rendered verbatim: the backend authors them and the set will grow. */}
      {saveNotices && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <IconAlert className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {saveNotices.name ? `"${saveNotices.name}" was ${saveNotices.action}` : `API ${saveNotices.action}`}
                {saveNotices.warnings.length === 1 ? " — one thing worth knowing:" : ` — ${saveNotices.warnings.length} things worth knowing:`}
              </p>
              <ul className="mt-2 space-y-1.5">
                {saveNotices.warnings.map((warning) => (
                  <li key={warning} className="flex gap-2 text-xs leading-5 text-amber-800 dark:text-amber-300">
                    <span aria-hidden="true">•</span>
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setSaveNotices(null)}
              aria-label="Dismiss notices"
              className="shrink-0 rounded p-1 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
            >
              <IconClose className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Header with tabs and action buttons in same line */}
        <div className="inline-flex h-10 items-center gap-1 rounded-xl border bg-card p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`flex h-8 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
              activeTab === 'create'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <IconSettings className="w-4 h-4" />
            Manage
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('test')}
            className={`flex h-8 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
              activeTab === 'test'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <IconTest className="w-4 h-4" />
            Evaluate
          </button>
        </div>

        <TabsContent value="create" className="mt-4 animate-in fade-in-50 duration-300">
          <ManageApisTab
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            viewMode={viewMode}
            setViewMode={setViewMode}
            availableApis={availableApis}
            isLoadingApis={isLoadingApis}
            apisError={apisError}
            fetchApis={fetchApis}
            onEvaluateApi={handleEvaluateApi}
          />
        </TabsContent>

        <TabsContent value="test" className="mt-4 animate-in fade-in-50 duration-300">
          <TestApiTab
            initialApiId={apiIdParam || undefined}
            initialApiName={apiNameParam || undefined}
            availableApis={availableApis}
            isLoadingApis={isLoadingApis}
            apisError={apisError}
          />
        </TabsContent>
      </Tabs>
      </div>
    </div>
  );
}
