/**
 * Manage tab — the profile list, in the same shape as every other profile page
 * (Entity Extraction, Embedding, Chunking): shared data-table toolbar with search
 * and column filters, sortable / resizable / hideable columns, pagination, and a
 * cards | list view. Classification adds Strategy + Labels columns (CLF-10).
 */

import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, FlaskConical, FolderOpen, Loader2, Plus, RotateCcw, Search, Tags, Trash2 } from 'lucide-react';
import { DeleteConfirmationDialog } from '@/components/ConfirmationDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ActorAttributionCell, ActorAttributionHeader } from '@/components/ActorAttributionColumns';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  applyDataTableFilters,
  ColumnHeaderMenu,
  DataTablePagination,
  DataTableToolbar,
  paginateData,
  useDataTable,
  type DataTableColumn,
} from '@/components/ui/data-table';
import { Skeleton } from '@/components/ui/skeleton';
import { ResizableTableHead, Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import {
  useClassificationProfileConfigs,
  useClassificationProfiles,
  useDeleteClassificationProfile,
} from '@/hooks/useClassification';
import { backendErrorMessage } from '../lib/errors';
import { strategiesWithoutRules, summarizeStrategy } from '../lib/profileDraft';
import { HYBRID, strategyMeta } from '../lib/strategyMeta';
import type { ClassificationConfig, ClassificationProfileRow } from '../lib/types';

type ColKey = 'name' | 'description' | 'strategy' | 'labels' | 'created' | 'updated' | 'created_by_name' | 'updated_by_name';
type SortDir = 'asc' | 'desc';

const COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'description', label: 'Description', filterable: true, searchable: true },
  { key: 'strategy', label: 'Strategy', filterable: true, searchable: true },
  { key: 'labels', label: 'Labels', filterable: false, searchable: false },
  { key: 'created', label: 'Creation Date', filterable: false, searchable: false },
  { key: 'updated', label: 'Modified date', filterable: false, searchable: false },
  { key: 'created_by_name', label: 'Created by', filterable: true, searchable: true },
  { key: 'updated_by_name', label: 'Modified by', filterable: true, searchable: true },
  { key: 'action', label: 'Actions', filterable: false, searchable: false, hideable: false },
];

const formatDate = (value: string | undefined) => (value ? new Date(value).toLocaleDateString() : '-');
const timeOf = (value: string | undefined) => new Date(value || 0).getTime();

function strategyLabel(config: ClassificationConfig | undefined): string {
  const s = summarizeStrategy(config);
  if (!s.type) return '';
  return s.type === HYBRID && s.steps !== undefined ? `Hybrid (${s.steps} steps)` : strategyMeta(s.type).label;
}

interface ProfilesManagerProps {
  viewMode: 'cards' | 'list';
  catalogUnavailable: boolean;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onTest: (name: string) => void;
}

export function ProfilesManager({ viewMode, catalogUnavailable, onCreate, onOpen, onTest }: ProfilesManagerProps) {
  const { toast } = useToast();
  const { data: profiles = [], isLoading, error } = useClassificationProfiles();
  const deleteProfile = useDeleteClassificationProfile();
  const [pendingDelete, setPendingDelete] = useState<ClassificationProfileRow | null>(null);

  // CLF-10: the list endpoint has no strategy / label count — read each config (B5).
  const configs = useClassificationProfileConfigs(useMemo(() => profiles.map((p) => p.name), [profiles]));

  const fieldValue = useCallback(
    (row: ClassificationProfileRow, key: string): string => {
      switch (key) {
        case 'name':
          return row.name ?? '';
        case 'description':
          return row.description ?? '';
        case 'strategy':
          return strategyLabel(configs[row.name]?.config);
        case 'created_by_name':
          return row.created_by_name ?? '';
        case 'updated_by_name':
          return row.updated_by_name ?? '';
        default:
          return '';
      }
    },
    [configs],
  );

  // ── Table state (same machinery as the other profile pages) ──
  const dt = useDataTable(10);
  const [sortField, setSortField] = useState<ColKey>('updated');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [widths, setWidths] = useState<Record<string, number>>({
    name: 220,
    description: 240,
    strategy: 170,
    labels: 90,
    created: 120,
    updated: 120,
    action: 230,
  });

  const handleSort = useCallback(
    (field: ColKey) => {
      if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortField(field);
        setSortDir('asc');
      }
    },
    [sortField],
  );

  const handleColumnSort = useCallback(
    (key: string, dir: SortDir) => {
      setSortField(key as ColKey);
      setSortDir(dir);
      dt.setSort(key, dir);
    },
    [dt.setSort],
  );

  const labelCount = useCallback((row: ClassificationProfileRow) => summarizeStrategy(configs[row.name]?.config).labels ?? -1, [configs]);

  const sorted = useMemo(
    () =>
      [...profiles].sort((a, b) => {
        let cmp: number;
        if (sortField === 'created') cmp = timeOf(a.created_at) - timeOf(b.created_at);
        else if (sortField === 'updated') cmp = timeOf(a.updated_at || a.created_at) - timeOf(b.updated_at || b.created_at);
        else if (sortField === 'labels') cmp = labelCount(a) - labelCount(b);
        else cmp = fieldValue(a, sortField).localeCompare(fieldValue(b, sortField));
        return sortDir === 'asc' ? cmp : -cmp;
      }),
    [profiles, sortField, sortDir, fieldValue, labelCount],
  );
  const filtered = useMemo(() => applyDataTableFilters(sorted, dt.state, COLUMNS, fieldValue), [sorted, dt.state, fieldValue]);
  const paged = useMemo(() => paginateData(filtered, dt.state.page, dt.state.pageSize), [filtered, dt.state.page, dt.state.pageSize]);

  const getUniqueValues = (col: string): string[] =>
    Array.from(new Set(sorted.map((p) => fieldValue(p, col)).filter(Boolean))).sort();

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const name = pendingDelete.name;
    setPendingDelete(null);
    try {
      await deleteProfile.mutateAsync(name);
      toast({ title: 'Profile deleted', description: name });
    } catch (e) {
      toast({ title: 'Could not delete the profile', description: backendErrorMessage(e, 'The backend rejected the delete.'), variant: 'destructive' });
    }
  };

  const hidden = (key: string) => dt.state.hiddenColumns.includes(key);

  const headerCell = (col: ColKey | 'action', sortable = true) => {
    const def = COLUMNS.find((c) => c.key === col)!;
    const active = sortField === col;
    return (
      <ResizableTableHead
        key={col}
        width={widths[col]}
        onResize={(w) => setWidths((prev) => ({ ...prev, [col]: w }))}
        minWidth={col === 'labels' ? 80 : 110}
        columnMenu={
          <ColumnHeaderMenu
            columnKey={col}
            label={def.label}
            state={dt.state}
            columns={COLUMNS}
            onSort={sortable ? handleColumnSort : undefined}
            onFilterChange={dt.setColumnFilter}
            onFilterRemove={dt.removeColumnFilter}
            onToggleHidden={dt.toggleHiddenColumn}
            onShowAll={dt.showAllColumns}
            getUniqueValues={def.filterable ? getUniqueValues : undefined}
            filterable={def.filterable}
            hideable={def.hideable !== false}
          />
        }
      >
        {sortable ? (
          <button
            type="button"
            onClick={() => handleSort(col as ColKey)}
            className="group flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {def.label}
            {active ? (
              sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
            ) : (
              <ArrowUpDown className="h-3 w-3 opacity-40 group-hover:opacity-70" />
            )}
          </button>
        ) : (
          def.label
        )}
      </ResizableTableHead>
    );
  };

  /** Strategy cell / badge with the "no rules" warning (CLF-18). */
  const strategyInfo = (row: ClassificationProfileRow) => {
    const c = configs[row.name];
    if (c?.isLoading) return <Skeleton className="h-4 w-24" />;
    const type = summarizeStrategy(c?.config).type;
    if (!type) return <span className="text-sm text-muted-foreground">-</span>;
    const Icon = strategyMeta(type).icon;
    const empty = strategiesWithoutRules(c?.config);
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-sm">
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        {strategyLabel(c?.config)}
        {empty.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                variant="outline"
                tabIndex={0}
                className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
              >
                <AlertTriangle className="h-3 w-3" /> No rules
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {empty.map((t) => strategyMeta(t).label).join(', ')} has no rules — documents always fall back.
            </TooltipContent>
          </Tooltip>
        )}
      </span>
    );
  };

  const rowActions = (row: ClassificationProfileRow) => (
    <div className="flex space-x-2">
      <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); onOpen(row.name); }} disabled={catalogUnavailable}>
        <FolderOpen className="mr-1 h-4 w-4" /> Open
      </Button>
      <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); onTest(row.name); }} aria-label={`Evaluate ${row.name}`}>
        <FlaskConical className="h-4 w-4" />
      </Button>
      <Button
        variant="destructive"
        size="sm"
        onClick={(e) => { e.stopPropagation(); setPendingDelete(row); }}
        disabled={deleteProfile.isPending}
        aria-label={`Delete ${row.name}`}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );

  const toolbar = (
    <DataTableToolbar
      state={dt.state}
      columns={COLUMNS}
      onGlobalSearchChange={dt.setGlobalSearch}
      onGlobalConditionChange={dt.setGlobalCondition}
      onColumnFilterChange={dt.setColumnFilter}
      onColumnFilterRemove={dt.removeColumnFilter}
      onClearAll={dt.clearAllFilters}
      getUniqueValues={getUniqueValues}
      totalFiltered={filtered.length}
      totalAll={sorted.length}
      searchPlaceholder="Search profiles..."
    />
  );

  const noMatches = (
    <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
      <Search className="mb-4 h-12 w-12 opacity-50" />
      <p className="mb-2 text-lg font-medium">No profiles match your filters.</p>
    </div>
  );

  return (
    <>
      <Card>
        <CardContent className="p-6">
          {isLoading ? (
            <div className="py-12 text-center">
              <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-muted-foreground">Loading classification profiles...</p>
            </div>
          ) : error ? (
            <div className="py-12 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-6 w-6 text-destructive" />
              </div>
              <p className="mb-2 text-lg font-medium text-destructive">Failed to load profiles</p>
              <p className="mb-6 text-sm text-muted-foreground">{backendErrorMessage(error, 'Unable to reach the profile service.')}</p>
              <Button onClick={() => window.location.reload()} variant="outline">
                <RotateCcw className="mr-2 h-4 w-4" /> Retry
              </Button>
            </div>
          ) : profiles.length === 0 ? (
            // CLF-14
            <div className="py-12 text-center">
              <Tags className="mx-auto mb-4 h-12 w-12 opacity-50" />
              <p className="mb-2 text-lg font-medium text-muted-foreground">No Classification Profiles Configured</p>
              <p className="mb-6 text-sm text-muted-foreground">
                Create your first profile, then bind it to a classification node in a pipeline
              </p>
              <Button onClick={onCreate} disabled={catalogUnavailable}>
                <Plus className="mr-2 h-4 w-4" /> Create First Profile
              </Button>
            </div>
          ) : viewMode === 'cards' ? (
            <>
              {toolbar}
              {filtered.length === 0 ? (
                noMatches
              ) : (
                <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((row) => {
                    const labels = summarizeStrategy(configs[row.name]?.config).labels;
                    return (
                      <Card key={row.id ?? row.name} className="cursor-pointer transition-all hover:shadow-md" onClick={() => !catalogUnavailable && onOpen(row.name)}>
                        <CardHeader className="pb-3">
                          <div className="flex items-center space-x-3">
                            <div className="rounded-lg bg-muted p-2">
                              <Tags className="h-5 w-5 text-muted-foreground" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <CardTitle className="truncate text-base">{row.name}</CardTitle>
                              <CardDescription className="truncate">
                                {labels !== undefined ? `${labels} label${labels === 1 ? '' : 's'}` : row.type}
                              </CardDescription>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <div className="mb-3 flex items-center justify-between gap-2">
                            {strategyInfo(row)}
                            <span className="shrink-0 text-xs text-muted-foreground">{formatDate(row.created_at)}</span>
                          </div>
                          <p className="mb-4 line-clamp-2 text-sm text-muted-foreground">{row.description || '-'}</p>
                          {rowActions(row)}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              {toolbar}
              {paged.length === 0 ? (
                noMatches
              ) : (
                <div className="overflow-x-auto">
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow>
                        {!hidden('name') && headerCell('name')}
                        {!hidden('description') && headerCell('description')}
                        {!hidden('strategy') && headerCell('strategy')}
                        {!hidden('labels') && headerCell('labels')}
                        {!hidden('created') && headerCell('created')}
                        <ActorAttributionHeader column="created_by_name" controls={{ state: dt.state, columns: COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues }} />
                        {!hidden('updated') && headerCell('updated')}
                        <ActorAttributionHeader column="updated_by_name" controls={{ state: dt.state, columns: COLUMNS, onSort: handleColumnSort, onFilterChange: dt.setColumnFilter, onFilterRemove: dt.removeColumnFilter, onToggleHidden: dt.toggleHiddenColumn, onShowAll: dt.showAllColumns, getUniqueValues }} />
                        {headerCell('action', false)}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paged.map((row) => {
                        const c = configs[row.name];
                        return (
                          <TableRow key={row.id ?? row.name} className="cursor-pointer hover:bg-muted/50" onClick={() => !catalogUnavailable && onOpen(row.name)}>
                            {!hidden('name') && (
                              <TableCell>
                                <div className="flex space-x-3">
                                  <div className="rounded bg-muted p-1.5">
                                    <Tags className="h-4 w-4 text-muted-foreground" />
                                  </div>
                                  <p className="break-all font-medium">{row.name}</p>
                                </div>
                              </TableCell>
                            )}
                            {!hidden('description') && (
                              <TableCell>
                                <p className="line-clamp-2 break-words text-sm text-muted-foreground">{row.description || '-'}</p>
                              </TableCell>
                            )}
                            {!hidden('strategy') && (
                              <TableCell>
                                {strategyInfo(row)}
                              </TableCell>
                            )}
                            {!hidden('labels') && (
                              <TableCell className="text-sm tabular-nums">
                                {c?.isLoading ? <Skeleton className="h-4 w-6" /> : (summarizeStrategy(c?.config).labels ?? '-')}
                              </TableCell>
                            )}
                            {!hidden('created') && (
                              <TableCell>
                                <span className="text-sm text-muted-foreground">{formatDate(row.created_at)}</span>
                              </TableCell>
                            )}
                            <ActorAttributionCell column="created_by_name" actorId={row.created_by} actorName={row.created_by_name} hiddenColumns={dt.state.hiddenColumns} />
                            {!hidden('updated') && (
                              <TableCell>
                                <span className="text-sm text-muted-foreground">{formatDate(row.updated_at || row.created_at)}</span>
                              </TableCell>
                            )}
                            <ActorAttributionCell column="updated_by_name" actorId={row.updated_by} actorName={row.updated_by_name} hiddenColumns={dt.state.hiddenColumns} />
                            <TableCell>
                              {rowActions(row)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filtered.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[5, 10, 25]}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* CLF-12 — soft delete, and no "used by" lookup yet (B1, B4) */}
      <DeleteConfirmationDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        onConfirm={handleDelete}
        title="Delete Classification Profile"
        description="Pipelines that use this profile will fail at their classification step. The name cannot be reused after deletion."
        itemName={pendingDelete?.name}
        itemLabel="Profile to be deleted:"
        buttonLabel="Delete Profile"
        isDeleting={deleteProfile.isPending}
      />
    </>
  );
}
