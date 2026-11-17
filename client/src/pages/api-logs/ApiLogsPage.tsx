import React, { useState, useMemo, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/hooks/use-toast";
import { API_CONFIG, buildApiUrl } from "@/config/api";
import {
  Table, TableBody, TableCell, ResizableTableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  DataTableShell,
  ColumnHeaderMenu,
} from "@/components/ui/data-table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { IconActivity, IconRefresh } from "@/lib/icons";
import { DEFAULT_COLUMN_WIDTHS, HIDDEN_BY_DEFAULT, presentColumns } from "./logColumns";

interface ApiLog {
  api_name: string;
  collection_name: string;
  query_text: string;
  top_k: number;
  retrieval_mode: string;
  embedding_model: string;
  num_results?: number;
  principal?: string | null;
  caller_ip?: string | null;
  source?: string | null;
  agent_log?: string;
  response_time_ms?: number;
  called_at?: string;
  [key: string]: any;
}

export default function ApiLogsPage() {
  const { toast } = useToast();
  const [logs, setLogs] = useState<ApiLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(DEFAULT_COLUMN_WIDTHS);
  const [agentLogModal, setAgentLogModal] = useState<{ open: boolean; log: string; apiName: string }>({ open: false, log: "", apiName: "" });

  const handleColumnResize = useCallback((col: string, width: number) => setColumnWidths(prev => ({ ...prev, [col]: width })), []);

  const dt = useDataTable(10);

  const hidDefaults = React.useRef(false);
  React.useEffect(() => {
    if (hidDefaults.current) return;
    hidDefaults.current = true;
    HIDDEN_BY_DEFAULT.forEach(k => { if (!dt.state.hiddenColumns.includes(k)) dt.toggleHiddenColumn(k); });
  }, []);

  const LOG_COLUMNS = useMemo(() => presentColumns(logs), [logs]);
  const showCol = (key: string) => LOG_COLUMNS.some(c => c.key === key) && !dt.state.hiddenColumns.includes(key);
  
  const getLogFieldValue = (item: ApiLog, key: string): string => {
    switch (key) {
      case 'api_name': return item.api_name ?? '';
      case 'query_text': return item.query_text ?? '';
      case 'response_time_ms': return item.response_time_ms != null ? String(item.response_time_ms) : '';
      case 'agent_log': return item.agent_log ?? '';
      case 'called_at': return item.called_at ?? '';
      case 'num_results': return item.num_results != null ? String(item.num_results) : '';
      default: return String(item[key] ?? '');
    }
  };

  const fetchLogs = async (limit?: number) => {
    setIsLoading(true);
    try {
      const apiUrl = buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.LOGS);
      const params = new URLSearchParams();
      if (limit) params.append('limit', limit.toString());
      const url = `${apiUrl}${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      const result = await response.json();
      setLogs(Array.isArray(result) ? result : (result.logs || []));
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to fetch API logs", variant: "destructive" });
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  const hasLogs=Array.isArray(logs) && logs.length > 0;

  React.useEffect(() => { fetchLogs(100); }, []);

  const handleSort = useCallback((column: string) => {
    if (sortColumn === column) setSortDirection(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortColumn(column); setSortDirection('asc'); }
  }, [sortColumn]);

  const sortedLogs = useMemo(() => {
    if (!sortColumn) return [...logs];
    return [...logs].sort((a, b) => {
      let av = a[sortColumn] ?? ''; let bv = b[sortColumn] ?? '';
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      if (av < bv) return sortDirection === 'asc' ? -1 : 1;
      if (av > bv) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [logs, sortColumn, sortDirection]);

  const filteredLogs = useMemo(() =>
    applyDataTableFilters(sortedLogs, dt.state, LOG_COLUMNS, getLogFieldValue)
  , [sortedLogs, dt.state, LOG_COLUMNS]);

  const pagedLogs = useMemo(() =>
    paginateData(filteredLogs, dt.state.page, dt.state.pageSize)
  , [filteredLogs, dt.state.page, dt.state.pageSize]);

  const getLogUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    sortedLogs.forEach(l => { const v = getLogFieldValue(l, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };
  
  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg">
                <IconActivity className="w-6 h-6 text-primary" />
              </div>
              <div>
                <CardTitle className="text-2xl">API Logs</CardTitle>
                <CardDescription className="mt-1">Monitor and analyze API requests and responses</CardDescription>
              </div>
            </div>
            <div className="flex items-center space-x-4">
            <Button variant="outline" size="sm" onClick={() => fetchLogs(100)} disabled={isLoading} className="min-w-[8.5rem] justify-center">
              <IconRefresh className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
              {isLoading ? 'Refreshing...' : 'Refresh'}
            </Button>
            </div>
          </div>
      <Card>
        <CardContent className="p-6">
          {isLoading ? (
            <div className="flex items-center justify-center p-12">
              <div className="text-center">
                <LoadingSpinner className="mx-auto mb-4" />
                <p className="text-muted-foreground">Loading API logs...</p>
              </div>
            </div>
          ) : !hasLogs ? (
                    <div className="overflow-x-auto justify-center flex flex-col items-center gap-3 py-12 text-center text-muted-foreground">
                        <IconActivity className="w-10 h-10 mx-auto mb-3 opacity-30" />
                        <p>No API logs available.</p>
                     
                    </div>
                  ) : (
            <div className="flex flex-col gap-2 p-1">
              <DataTableToolbar
                state={dt.state}
                columns={LOG_COLUMNS}
                onGlobalSearchChange={dt.setGlobalSearch}
                onGlobalConditionChange={dt.setGlobalCondition}
                onColumnFilterChange={dt.setColumnFilter}
                onColumnFilterRemove={dt.removeColumnFilter}
                onClearAll={dt.clearAllFilters}
                getUniqueValues={getLogUniqueValues}
                totalFiltered={filteredLogs.length}
                totalAll={sortedLogs.length}
                searchPlaceholder="Search logs..."
              />
              {pagedLogs.length === 0 ? (
                    <div className="overflow-x-auto justify-center flex flex-col items-center gap-3 py-12 text-center text-muted-foreground">
                        <IconActivity className="w-10 h-10 mx-auto mb-3 opacity-30" />
                        <p>No logs match your filters.</p>
                     
                    </div>
                  ) : (
              <div className="overflow-x-auto">
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    {showCol('api_name') && (
                      <ResizableTableHead width={columnWidths.api_name} onResize={(w) => handleColumnResize('api_name', w)} minWidth={120}
                        columnMenu={<ColumnHeaderMenu columnKey="api_name" label="API Name" state={dt.state} columns={LOG_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleSort('api_name')}>API Name</button>
                      </ResizableTableHead>
                    )}
                    {showCol('principal') && (
                      <ResizableTableHead width={columnWidths.principal} onResize={(w) => handleColumnResize('principal', w)} minWidth={90}
                        columnMenu={<ColumnHeaderMenu columnKey="principal" label="Caller" state={dt.state} columns={LOG_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleSort('principal')}>Caller</button>
                      </ResizableTableHead>
                    )}
                    {showCol('query_text') && (
                      <ResizableTableHead width={columnWidths.query_text} onResize={(w) => handleColumnResize('query_text', w)} minWidth={150}
                        columnMenu={<ColumnHeaderMenu columnKey="query_text" label="Query" state={dt.state} columns={LOG_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        Query
                      </ResizableTableHead>
                    )}
                    {showCol('response_time_ms') && (
                      <ResizableTableHead width={columnWidths.response_time_ms} onResize={(w) => handleColumnResize('response_time_ms', w)} minWidth={100}
                        columnMenu={<ColumnHeaderMenu columnKey="response_time_ms" label="Response Time" state={dt.state} columns={LOG_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}>
                        <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleSort('response_time_ms')}>Response Time</button>
                      </ResizableTableHead>
                    )}
                    {showCol('num_results') && (
                      <ResizableTableHead width={columnWidths.num_results} onResize={(w) => handleColumnResize('num_results', w)} minWidth={90}
                        columnMenu={<ColumnHeaderMenu columnKey="num_results" label="Results" state={dt.state} columns={LOG_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}>
                        <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleSort('num_results')}>Results</button>
                      </ResizableTableHead>
                    )}
                    {showCol('agent_log') && (
                      <ResizableTableHead width={columnWidths.agent_log} onResize={(w) => handleColumnResize('agent_log', w)} minWidth={120}
                        columnMenu={<ColumnHeaderMenu columnKey="agent_log" label="Agent Log" state={dt.state} columns={LOG_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        Agent Log
                      </ResizableTableHead>
                    )}
                    {showCol('caller_ip') && (
                      <ResizableTableHead width={columnWidths.caller_ip} onResize={(w) => handleColumnResize('caller_ip', w)} minWidth={90}
                        columnMenu={<ColumnHeaderMenu columnKey="caller_ip" label="Caller IP" state={dt.state} columns={LOG_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        Caller IP
                      </ResizableTableHead>
                    )}
                    {showCol('source') && (
                      <ResizableTableHead width={columnWidths.source} onResize={(w) => handleColumnResize('source', w)} minWidth={90}
                        columnMenu={<ColumnHeaderMenu columnKey="source" label="Source" state={dt.state} columns={LOG_COLUMNS} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} getUniqueValues={getLogUniqueValues} />}>
                        Source
                      </ResizableTableHead>
                    )}
                    {showCol('called_at') && (
                      <ResizableTableHead width={columnWidths.called_at} onResize={(w) => handleColumnResize('called_at', w)} minWidth={130}
                        columnMenu={<ColumnHeaderMenu columnKey="called_at" label="Called At" state={dt.state} columns={LOG_COLUMNS} onSort={(k,d)=>{handleSort(k);dt.setSort(k,d);}} onFilterChange={dt.setColumnFilter} onFilterRemove={dt.removeColumnFilter} onToggleHidden={dt.toggleHiddenColumn} onShowAll={dt.showAllColumns} filterable={false} />}>
                        <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleSort('called_at')}>Called At</button>
                      </ResizableTableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedLogs.map((log, index) => (
                    <TableRow key={index} className="hover:bg-muted/50">
                      {showCol('api_name') && (
                        <TableCell><Badge variant="outline" className="whitespace-nowrap text-xs">{log.api_name}</Badge></TableCell>
                      )}
                      {showCol('principal') && (
                        <TableCell><span className="block truncate text-sm" title={log.principal ?? ''}>{log.principal || <span className="text-muted-foreground">N/A</span>}</span></TableCell>
                      )}
                      {showCol('query_text') && (
                        <TableCell><p className="text-sm truncate" title={log.query_text}>{log.query_text}</p></TableCell>
                      )}
                      {showCol('response_time_ms') && (
                        <TableCell><span className="text-sm text-muted-foreground">{log.response_time_ms ? `${log.response_time_ms} ms` : 'N/A'}</span></TableCell>
                      )}
                      {showCol('num_results') && (
                        <TableCell><span className="text-sm tabular-nums text-muted-foreground">{log.num_results ?? 'N/A'}</span></TableCell>
                      )}
                      {showCol('agent_log') && (
                        <TableCell>
                          {log.agent_log
                            ? <button className="text-sm text-primary underline underline-offset-2 hover:text-primary/80 transition-colors" onClick={() => setAgentLogModal({ open: true, log: log.agent_log!, apiName: log.api_name })}>View Log</button>
                            : <span className="text-sm text-muted-foreground">N/A</span>
                          }
                        </TableCell>
                      )}
                      {showCol('caller_ip') && (
                        <TableCell><span className="block truncate text-sm text-muted-foreground" title={log.caller_ip ?? ''}>{log.caller_ip || 'N/A'}</span></TableCell>
                      )}
                      {showCol('source') && (
                        <TableCell><span className="block truncate text-sm text-muted-foreground" title={log.source ?? ''}>{log.source || 'N/A'}</span></TableCell>
                      )}
                      {showCol('called_at') && (
                        <TableCell><span className="text-sm text-muted-foreground">{log.called_at ? new Date(log.called_at).toLocaleString() : 'N/A'}</span></TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>)}
              <DataTablePagination
                page={dt.state.page}
                pageSize={dt.state.pageSize}
                total={filteredLogs.length}
                onPageChange={dt.setPage}
                onPageSizeChange={dt.setPageSize}
                pageSizeOptions={[10, 25, 50]}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={agentLogModal.open} onOpenChange={(open) => setAgentLogModal(prev => ({ ...prev, open }))}>
        <DialogContent className="max-w-3xl w-full">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IconActivity className="w-4 h-4 text-primary" />
              Agent Log
              {agentLogModal.apiName && (
                <Badge variant="outline" className="text-xs font-mono ml-1">{agentLogModal.apiName}</Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="mt-2 max-h-[60vh] overflow-y-auto rounded-md bg-muted border p-4">
            <pre className="text-xs font-mono whitespace-pre-wrap break-words leading-relaxed text-foreground">
              {agentLogModal.log}
            </pre>
          </div>
          <div className="flex justify-end mt-3">
            <Button variant="outline" onClick={() => setAgentLogModal(prev => ({ ...prev, open: false }))}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
