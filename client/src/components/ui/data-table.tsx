import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  IconChevronLeft,
  IconChevronRight,
  IconPageFirst,
  IconPageLast,
  IconFilter,
  IconSearch,
  IconClose,
  IconChevronDown,
  IconSliders,
  IconSortAsc,
  IconSortDesc,
  IconHide,
  IconMoreVertical,
  IconColumnSettings,
  IconAdd,
  IconDelete,
} from "@/lib/icons";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FilterCondition =
  | "contains"
  | "not_contains"
  | "starts_with"
  | "ends_with"
  | "equals"
  | "not_equals"
  | "is_empty"
  | "is_not_empty"
  | "no_filter";

export const FILTER_CONDITION_LABELS: Record<FilterCondition, string> = {
  contains: "contains",
  not_contains: "does not contain",
  starts_with: "starts with",
  ends_with: "ends with",
  equals: "equals",
  not_equals: "does not equal",
  is_empty: "is empty",
  is_not_empty: "is not empty",
  no_filter: "No Filter",
};

export interface ColumnFilter {
  column: string;
  value: string;
  condition: FilterCondition;
}

export interface DataTableState {
  page: number;
  pageSize: number;
  globalSearch: string;
  globalCondition: FilterCondition;
  columnFilters: ColumnFilter[];
  sortKey: string | null;
  sortDir: "asc" | "desc" | null;
  hiddenColumns: string[];
}

export interface DataTableColumn {
  key: string;
  label: string;
  filterable?: boolean;
  searchable?: boolean;
  hideable?: boolean;
}

export function applyDataTableFilters<T extends Record<string, any>>(
  data: T[],
  state: DataTableState,
  columns: DataTableColumn[],
  getFieldValue?: (item: T, key: string) => string,
): T[] {
  let result = [...data];

  const getVal = (item: T, key: string): string => {
    if (getFieldValue) return getFieldValue(item, key);
    const val = item[key];
    return val == null ? "" : String(val);
  };

  const matchCondition = (
    value: string,
    filter: string,
    condition: FilterCondition,
  ): boolean => {
    if (condition === "no_filter" || filter === "") return true;
    const v = value.toLowerCase();
    const f = filter.toLowerCase();
    switch (condition) {
      case "contains":
        return v.includes(f);
      case "not_contains":
        return !v.includes(f);
      case "starts_with":
        return v.startsWith(f);
      case "ends_with":
        return v.endsWith(f);
      case "equals":
        return v === f;
      case "not_equals":
        return v !== f;
      case "is_empty":
        return v === "";
      case "is_not_empty":
        return v !== "";
      default:
        return true;
    }
  };

  if (state.globalSearch && state.globalCondition !== "no_filter") {
    const searchableCols = columns.filter((c) => c.searchable !== false);
    const isNegative =
      state.globalCondition === "not_contains" ||
      state.globalCondition === "not_equals";
    result = result.filter((item) =>
      isNegative
        ? searchableCols.every((col) => {
            const val = getVal(item, col.key);
            return matchCondition(val, state.globalSearch, state.globalCondition);
          })
        : searchableCols.some((col) => {
            const val = getVal(item, col.key);
            return matchCondition(val, state.globalSearch, state.globalCondition);
          }),
    );
  }

  for (const cf of state.columnFilters) {
    const noValCondition = cf.condition === "is_empty" || cf.condition === "is_not_empty";
    if ((!cf.value && !noValCondition) || cf.condition === "no_filter") continue;
    result = result.filter((item) => {
      const val = getVal(item, cf.column);
      return matchCondition(val, cf.value, cf.condition);
    });
  }

  return result;
}

export function paginateData<T>(
  data: T[],
  page: number,
  pageSize: number,
): T[] {
  const start = (page - 1) * pageSize;
  return data.slice(start, start + pageSize);
}

export function useDataTable(defaultPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [globalSearch, setGlobalSearch] = useState("");
  const [globalCondition, setGlobalCondition] =
    useState<FilterCondition>("contains");
  const [columnFilters, setColumnFilters] = useState<ColumnFilter[]>([]);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | null>(null);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);

  // Memoize the aggregated `state` so its reference is stable across renders
  // unless one of the underlying primitive/array values changes. This prevents
  // consumers that pass `state` (or `state.*`) into `useMemo` / `useEffect`
  // dependency arrays from re-running every render, which can otherwise
  // cascade into infinite-update loops in larger pages.
  const state: DataTableState = useMemo(
    () => ({
      page,
      pageSize,
      globalSearch,
      globalCondition,
      columnFilters,
      sortKey,
      sortDir,
      hiddenColumns,
    }),
    [
      page,
      pageSize,
      globalSearch,
      globalCondition,
      columnFilters,
      sortKey,
      sortDir,
      hiddenColumns,
    ],
  );

  const setColumnFilter = useCallback(
    (column: string, value: string, condition: FilterCondition) => {
      setColumnFilters((prev) => {
        const existing = prev.findIndex((f) => f.column === column);
        if (existing >= 0) {
          const next = [...prev];
          next[existing] = { column, value, condition };
          return next;
        }
        return [...prev, { column, value, condition }];
      });
      setPage(1);
    },
    [],
  );

  const removeColumnFilter = useCallback((column: string) => {
    setColumnFilters((prev) => prev.filter((f) => f.column !== column));
  }, []);

  const clearAllFilters = useCallback(() => {
    setGlobalSearch("");
    setGlobalCondition("contains");
    setColumnFilters([]);
    setSortKey(null);
    setSortDir(null);
    setPage(1);
  }, []);

  const onGlobalSearchChange = useCallback((val: string) => {
    setGlobalSearch(val);
    setPage(1);
  }, []);

  const onGlobalConditionChange = useCallback((val: FilterCondition) => {
    setGlobalCondition(val);
    setPage(1);
  }, []);

  const onPageSizeChange = useCallback((val: number) => {
    setPageSize(val);
    setPage(1);
  }, []);

  const setSort = useCallback((key: string, dir: "asc" | "desc") => {
    setSortKey(key);
    setSortDir(dir);
    setPage(1);
  }, []);

  const toggleHiddenColumn = useCallback((key: string) => {
    setHiddenColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }, []);

  const showAllColumns = useCallback(() => {
    setHiddenColumns([]);
  }, []);

  return {
    state,
    setPage,
    setPageSize: onPageSizeChange,
    setGlobalSearch: onGlobalSearchChange,
    setGlobalCondition: onGlobalConditionChange,
    setColumnFilter,
    removeColumnFilter,
    clearAllFilters,
    setSort,
    toggleHiddenColumn,
    showAllColumns,
  };
}

interface DataTableSearchProps {
  value: string;
  condition: FilterCondition;
  onValueChange: (val: string) => void;
  onConditionChange: (cond: FilterCondition) => void;
  placeholder?: string;
  className?: string;
}

export function DataTableSearch({
  value,
  condition,
  onValueChange,
  onConditionChange,
  placeholder = "Search...",
  className,
}: DataTableSearchProps) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <div className="relative flex-1 min-w-[180px]">
        <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
        <Input
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          placeholder={placeholder}
          className="pl-8 h-8 text-sm"
        />
        {value && (
          <button
            onClick={() => onValueChange("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <IconClose className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs px-2"
          >
            <IconFilter className="w-3 h-3" />
            {FILTER_CONDITION_LABELS[condition]}
            <IconChevronDown className="w-3 h-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {(
            Object.entries(FILTER_CONDITION_LABELS) as [
              FilterCondition,
              string,
            ][]
          ).map(([key, label]) => (
            <DropdownMenuItem
              key={key}
              onClick={() => onConditionChange(key)}
              className={cn(
                "text-sm",
                condition === key && "bg-accent font-medium",
              )}
            >
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

interface ColumnFilterPopoverProps {
  column: DataTableColumn;
  currentFilter?: ColumnFilter;
  uniqueValues?: string[];
  onFilterChange: (
    column: string,
    value: string,
    condition: FilterCondition,
  ) => void;
  onFilterRemove: (column: string) => void;
}

export function ColumnFilterPopover({
  column,
  currentFilter,
  uniqueValues,
  onFilterChange,
  onFilterRemove,
}: ColumnFilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState(currentFilter?.value ?? "");
  const [condition, setCondition] = useState<FilterCondition>(
    currentFilter?.condition ?? "contains",
  );

  const isActive = !!(currentFilter?.value && currentFilter.condition !== "no_filter");

  const handleApply = () => {
    if (inputValue) {
      onFilterChange(column.key, inputValue, condition);
    } else {
      onFilterRemove(column.key);
    }
    setOpen(false);
  };

  const handleClear = () => {
    setInputValue("");
    setCondition("contains");
    onFilterRemove(column.key);
    setOpen(false);
  };

  useEffect(() => {
    if (open) {
      setInputValue(currentFilter?.value ?? "");
      setCondition(currentFilter?.condition ?? "contains");
    }
  }, [open, currentFilter]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "ml-1 inline-flex items-center justify-center w-4 h-4 rounded transition-colors",
            isActive
              ? "text-primary hover:text-primary/80"
              : "text-muted-foreground hover:text-foreground",
          )}
          title={`Filter ${column.label}`}
        >
          <IconFilter className="w-3 h-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" align="start">
        <div className="space-y-3">
          <p className="text-sm font-medium">Filter: {column.label}</p>

          <Select
            value={condition}
            onValueChange={(v) => setCondition(v as FilterCondition)}
          >
            <SelectTrigger className="h-8 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                Object.entries(FILTER_CONDITION_LABELS) as [
                  FilterCondition,
                  string,
                ][]
              ).map(([key, label]) => (
                <SelectItem key={key} value={key} className="text-sm">
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {condition !== "no_filter" && (
            <div className="space-y-2">
              <Input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={`Filter by ${column.label.toLowerCase()}...`}
                className="h-8 text-sm"
                onKeyDown={(e) => e.key === "Enter" && handleApply()}
                autoFocus
              />
              {uniqueValues && uniqueValues.length > 0 && (
                <div className="max-h-40 overflow-y-auto border rounded p-2 space-y-1">
                  <p className="text-xs text-muted-foreground mb-1">
                    Quick select:
                  </p>
                  {uniqueValues.slice(0, 20).map((v) => (
                    <button
                      key={v}
                      className={cn(
                        "flex items-center w-full text-left text-sm px-1 py-0.5 rounded hover:bg-accent gap-2",
                        inputValue === v && "bg-accent",
                      )}
                      onClick={() => setInputValue(v)}
                    >
                      <div
                        className={cn(
                          "w-3.5 h-3.5 border rounded-sm flex-shrink-0",
                          inputValue === v && "bg-primary border-primary",
                        )}
                      />
                      <span className="truncate">{v}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <Button size="sm" className="flex-1 h-7 text-xs" onClick={handleApply}>
              Apply
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 h-7 text-xs"
              onClick={handleClear}
            >
              Clear
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface ColumnHeaderMenuProps {
  columnKey: string;
  label: string;
  state: DataTableState;
  columns: DataTableColumn[];
  onSort?: (key: string, dir: "asc" | "desc") => void;
  onFilterChange: (column: string, value: string, condition: FilterCondition) => void;
  onFilterRemove: (column: string) => void;
  onToggleHidden: (key: string) => void;
  onShowAll: () => void;
  getUniqueValues?: (column: string) => string[];
  filterable?: boolean;
  hideable?: boolean;
}

type MenuPanel = "none" | "filter" | "manage";

export function ColumnHeaderMenu({
  columnKey,
  label,
  state,
  columns,
  onSort,
  onFilterChange,
  onFilterRemove,
  onToggleHidden,
  onShowAll,
  getUniqueValues,
  filterable = true,
  hideable = true,
}: ColumnHeaderMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<MenuPanel>("none");
  const [filterInput, setFilterInput] = useState("");
  const [filterCond, setFilterCond] = useState<FilterCondition>("contains");

  const currentFilter = state.columnFilters.find((f) => f.column === columnKey);
  const isFiltered = !!(currentFilter?.value && currentFilter.condition !== "no_filter");
  const isSortedAsc = state.sortKey === columnKey && state.sortDir === "asc";
  const isSortedDesc = state.sortKey === columnKey && state.sortDir === "desc";
  const uniqueVals = getUniqueValues ? getUniqueValues(columnKey) : [];
  const noValueNeeded = filterCond === "is_empty" || filterCond === "is_not_empty" || filterCond === "no_filter";

  useEffect(() => {
    if (!menuOpen) return;
    setActivePanel("none");
    setFilterInput(currentFilter?.value ?? "");
    setFilterCond(currentFilter?.condition ?? "contains");
  }, [menuOpen, currentFilter?.value, currentFilter?.condition]);

  const handleApplyFilter = () => {
    if (noValueNeeded || filterInput) {
      onFilterChange(columnKey, noValueNeeded ? "__empty__" : filterInput, filterCond);
    } else {
      onFilterRemove(columnKey);
    }
    setMenuOpen(false);
    setActivePanel("none");
  };

  const handleClearFilter = () => {
    setFilterInput("");
    setFilterCond("contains");
    onFilterRemove(columnKey);
    setMenuOpen(false);
    setActivePanel("none");
  };

  const handleOpenChange = (open: boolean) => {
    setMenuOpen(open);
    if (!open) setActivePanel("none");
  };

  return (
    <DropdownMenu open={menuOpen} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "ml-1 inline-flex items-center justify-center w-5 h-5 rounded opacity-0 group-hover/th:opacity-100 transition-opacity",
            (isFiltered || isSortedAsc || isSortedDesc || menuOpen)
              ? "opacity-100 text-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-muted",
          )}
          title="Column options"
          onClick={(e) => e.stopPropagation()}
        >
          <IconMoreVertical className="w-3.5 h-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-60 p-1"
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {activePanel === "none" && (
          <>
            {/* Sort */}
            {onSort && (
              <>
                <DropdownMenuItem
                  className={cn("text-sm gap-2 cursor-pointer", isSortedAsc && "bg-accent font-medium")}
                  onClick={() => { onSort(columnKey, "asc"); setMenuOpen(false); }}
                >
                  <IconSortAsc className="w-3.5 h-3.5 text-muted-foreground" />
                  Sort by ASC
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={cn("text-sm gap-2 cursor-pointer", isSortedDesc && "bg-accent font-medium")}
                  onClick={() => { onSort(columnKey, "desc"); setMenuOpen(false); }}
                >
                  <IconSortDesc className="w-3.5 h-3.5 text-muted-foreground" />
                  Sort by DESC
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}

            {/* Filter */}
            {filterable && (
              <>
                <DropdownMenuItem
                  className={cn("text-sm gap-2 cursor-pointer", isFiltered && "text-primary font-medium")}
                  onSelect={(e) => { e.preventDefault(); setActivePanel("filter"); }}
                >
                  <IconFilter className="w-3.5 h-3.5 text-muted-foreground" />
                  Filter
                  {isFiltered && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary" />}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}

            {/* Hide column */}
            {hideable && (
              <DropdownMenuItem
                className="text-sm gap-2 cursor-pointer"
                onClick={() => { onToggleHidden(columnKey); setMenuOpen(false); }}
              >
                <IconHide className="w-3.5 h-3.5 text-muted-foreground" />
                Hide column
              </DropdownMenuItem>
            )}

            {/* Manage columns */}
            <DropdownMenuItem
              className="text-sm gap-2 cursor-pointer"
              onSelect={(e) => { e.preventDefault(); setActivePanel("manage"); }}
            >
              <IconColumnSettings className="w-3.5 h-3.5 text-muted-foreground" />
              Manage columns
            </DropdownMenuItem>
          </>
        )}

        {/* Inline Filter Panel */}
        {activePanel === "filter" && (
          <div className="p-2 space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 mb-1">
              <button
                className="text-muted-foreground hover:text-foreground p-0.5 rounded"
                onClick={() => setActivePanel("none")}
              >
                <IconChevronDown className="w-3.5 h-3.5 rotate-90" />
              </button>
              <span className="text-sm font-medium">Filter: {label}</span>
            </div>
            <Select value={filterCond} onValueChange={(v) => setFilterCond(v as FilterCondition)}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(FILTER_CONDITION_LABELS) as [FilterCondition, string][]).filter(([k]) => k !== "no_filter").map(([key, lbl]) => (
                  <SelectItem key={key} value={key} className="text-sm">{lbl}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!noValueNeeded && (
              <div className="space-y-1.5">
                <Input
                  value={filterInput}
                  onChange={(e) => setFilterInput(e.target.value)}
                  placeholder={`Filter ${label.toLowerCase()}...`}
                  className="h-8 text-sm"
                  onKeyDown={(e) => e.key === "Enter" && handleApplyFilter()}
                  autoFocus
                />
                {uniqueVals.length > 0 && (
                  <div className="max-h-32 overflow-y-auto border rounded p-1.5 space-y-0.5">
                    {uniqueVals.slice(0, 15).map((v) => (
                      <button
                        key={v}
                        className={cn("flex items-center w-full text-left text-xs px-1 py-0.5 rounded hover:bg-accent gap-2", filterInput === v && "bg-accent")}
                        onMouseDown={(e) => { e.preventDefault(); setFilterInput(v); }}
                      >
                        <div className={cn("w-3 h-3 border rounded-sm flex-shrink-0", filterInput === v && "bg-primary border-primary")} />
                        <span className="truncate">{v}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="flex gap-1.5 pt-0.5">
              <Button size="sm" className="flex-1 h-7 text-xs" onClick={handleApplyFilter}>Apply</Button>
              <Button size="sm" variant="outline" className="flex-1 h-7 text-xs" onClick={handleClearFilter}>Clear</Button>
            </div>
          </div>
        )}

        {/* Inline Manage Columns Panel */}
        {activePanel === "manage" && (
          <div className="p-2 space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-1">
                <button
                  className="text-muted-foreground hover:text-foreground p-0.5 rounded"
                  onClick={() => setActivePanel("none")}
                >
                  <IconChevronDown className="w-3.5 h-3.5 rotate-90" />
                </button>
                <span className="text-sm font-medium">Columns</span>
              </div>
              {state.hiddenColumns.length > 0 && (
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => { onShowAll(); setMenuOpen(false); setActivePanel("none"); }}
                >
                  Show all
                </button>
              )}
            </div>
            <div className="space-y-0.5 max-h-56 overflow-y-auto">
              {columns.filter((c) => c.hideable !== false).map((col) => {
                const isHidden = state.hiddenColumns.includes(col.key);
                return (
                  <label key={col.key} className="flex items-center gap-2 text-sm py-1 px-1 rounded cursor-pointer hover:bg-accent">
                    <Checkbox
                      checked={!isHidden}
                      onCheckedChange={() => onToggleHidden(col.key)}
                      className="w-3.5 h-3.5"
                    />
                    <span className={cn(isHidden && "text-muted-foreground")}>{col.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface DataTablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export function DataTablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 10, 25],
  className,
}: DataTablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div
      className={cn(
        "flex items-center justify-between px-3 py-2 border-t border-border bg-muted/20 text-sm",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-muted-foreground text-xs">
        <span>Rows per page:</span>
        <Select
          value={String(pageSize)}
          onValueChange={(v) => onPageSizeChange(Number(v))}
        >
          <SelectTrigger className="h-7 w-16 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizeOptions.map((s) => (
              <SelectItem key={s} value={String(s)} className="text-xs">
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span>
          {start}–{end} of {total}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => onPageChange(1)}
          disabled={page <= 1}
        >
          <IconPageFirst className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          <IconChevronLeft className="w-3.5 h-3.5" />
        </Button>
        <span className="text-xs text-muted-foreground px-2">
          Page {page} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
        >
          <IconChevronRight className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => onPageChange(totalPages)}
          disabled={page >= totalPages}
        >
          <IconPageLast className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

interface PendingFilter {
  id: string;
  column: string;
  condition: FilterCondition;
  value: string;
}

interface DataTableToolbarProps {
  state: DataTableState;
  columns: DataTableColumn[];
  onGlobalSearchChange: (val: string) => void;
  onGlobalConditionChange: (cond: FilterCondition) => void;
  onColumnFilterChange: (column: string, value: string, condition: FilterCondition) => void;
  onColumnFilterRemove: (column: string) => void;
  onClearAll: () => void;
  getUniqueValues?: (column: string) => string[];
  totalFiltered: number;
  totalAll: number;
  searchPlaceholder?: string;
  className?: string;
  extraActions?: React.ReactNode;
}

export function DataTableToolbar({
  state,
  columns,
  onGlobalSearchChange,
  onGlobalConditionChange,
  onColumnFilterChange,
  onColumnFilterRemove,
  onClearAll,
  getUniqueValues,
  totalFiltered,
  totalAll,
  searchPlaceholder = "Search all columns...",
  className,
  extraActions,
}: DataTableToolbarProps) {
  const filterableColumns = columns.filter((c) => c.filterable !== false && c.hideable !== false);
  const defaultCol = filterableColumns[0]?.key ?? "";

  const [pendingFilters, setPendingFilters] = useState<PendingFilter[]>([]);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const nextId = useRef(0);

  const addFilter = () => {
    setPendingFilters((prev) => [
      ...prev,
      { id: String(nextId.current++), column: defaultCol, condition: "contains", value: "" },
    ]);
  };

  const removeFilter = (id: string) => {
    const f = pendingFilters.find((p) => p.id === id);
    if (f) onColumnFilterRemove(f.column);
    setPendingFilters((prev) => prev.filter((p) => p.id !== id));
  };

  const updateFilter = (id: string, patch: Partial<PendingFilter>) => {
    setPendingFilters((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  };

  const applyFilter = (f: PendingFilter) => {
    const noVal = f.condition === "is_empty" || f.condition === "is_not_empty";
    if (f.column && (noVal || f.value)) {
      onColumnFilterChange(f.column, noVal ? "__empty__" : f.value, f.condition);
    }
  };

  const handleRemoveAll = () => {
    pendingFilters.forEach((f) => onColumnFilterRemove(f.column));
    setPendingFilters([]);
    onClearAll();
    setFilterPanelOpen(false);
  };

  const openFilterPanel = () => {
    if (pendingFilters.length === 0) {
      setPendingFilters([{ id: String(nextId.current++), column: defaultCol, condition: "contains", value: "" }]);
    }
    setFilterPanelOpen(true);
  };

  const activeColumnFilters = state.columnFilters.filter(
    (f) => f.value && f.condition !== "no_filter",
  );
  const hasActiveFilters =
    (state.globalSearch && state.globalCondition !== "no_filter") ||
    activeColumnFilters.length > 0 ||
    state.sortKey !== null ||
    state.hiddenColumns.length > 0;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2 min-w-0">
        {/* Left: search input + condition selector — grows, clips, never wraps */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none z-10" />
            <Input
              value={state.globalSearch}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className={cn("pl-8 h-8 text-sm w-full", state.globalSearch && "pr-7")}
            />
            {state.globalSearch && (
              <button
                onClick={() => onGlobalSearchChange("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground z-10"
                type="button"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Condition selector — stays inline with input, fixed width to avoid shift */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1 text-xs px-2 shrink-0 whitespace-nowrap justify-between w-[150px]">
                <span className="flex items-center gap-1 min-w-0">
                  <IconFilter className="w-3 h-3 shrink-0" />
                  <span className="truncate">{FILTER_CONDITION_LABELS[state.globalCondition] ?? "Contains"}</span>
                </span>
                <IconChevronDown className="w-3 h-3 shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {(Object.entries(FILTER_CONDITION_LABELS) as [FilterCondition, string][])
                .filter(([k]) => k !== "no_filter" && k !== "is_empty" && k !== "is_not_empty")
                .map(([key, label]) => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => onGlobalConditionChange(key)}
                    className={cn("text-sm", state.globalCondition === key && "bg-accent font-medium")}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Right: filter panel + clear all — always stay at right, never wrap */}
        <div className="flex items-center gap-1.5 shrink-0">
        {/* Filter panel toggle */}
        <Popover open={filterPanelOpen} onOpenChange={setFilterPanelOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={cn("h-8 gap-1 text-xs px-2 whitespace-nowrap", activeColumnFilters.length > 0 && "border-primary text-primary")}
              onClick={openFilterPanel}
            >
              <IconSliders className="w-3 h-3" />
              Filters
              {activeColumnFilters.length > 0 && (
                <Badge variant="soft" className="h-4 px-1 text-[10px] ml-0.5">{activeColumnFilters.length}</Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[480px] p-3" align="start" side="bottom">
            <div className="space-y-2">
              {pendingFilters.map((f) => {
                const noVal = f.condition === "is_empty" || f.condition === "is_not_empty";
                const uvals = getUniqueValues ? getUniqueValues(f.column) : [];
                return (
                  <div key={f.id} className="flex items-center gap-2">
                    <button
                      className="text-muted-foreground hover:text-destructive shrink-0"
                      onClick={() => removeFilter(f.id)}
                    >
                      <IconClose className="w-3.5 h-3.5" />
                    </button>
                    {/* Column selector */}
                    <div className="relative min-w-0" style={{ flex: "0 0 150px" }}>
                      <span className="absolute -top-2 left-2 text-[10px] text-muted-foreground bg-background px-0.5 z-10">Column</span>
                      <Select value={f.column} onValueChange={(v) => { updateFilter(f.id, { column: v, value: "" }); }}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {filterableColumns.map((c) => (
                            <SelectItem key={c.key} value={c.key} className="text-xs">{c.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {/* Operator selector */}
                    <div className="relative min-w-0" style={{ flex: "0 0 140px" }}>
                      <span className="absolute -top-2 left-2 text-[10px] text-muted-foreground bg-background px-0.5 z-10">Operator</span>
                      <Select value={f.condition} onValueChange={(v) => updateFilter(f.id, { condition: v as FilterCondition })}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.entries(FILTER_CONDITION_LABELS) as [FilterCondition, string][])
                            .filter(([k]) => k !== "no_filter")
                            .map(([key, lbl]) => (
                              <SelectItem key={key} value={key} className="text-xs">{lbl}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {/* Value */}
                    {!noVal && (
                      <div className="relative flex-1 min-w-0">
                        <span className="absolute -top-2 left-2 text-[10px] text-muted-foreground bg-background px-0.5 z-10">Value</span>
                        {uvals.length > 0 ? (
                          <Select value={f.value} onValueChange={(v) => { updateFilter(f.id, { value: v }); applyFilter({ ...f, value: v }); }}>
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="Filter value..." />
                            </SelectTrigger>
                            <SelectContent>
                              {uvals.map((v) => (
                                <SelectItem key={v} value={v} className="text-xs">{v}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={f.value}
                            onChange={(e) => updateFilter(f.id, { value: e.target.value })}
                            onBlur={() => applyFilter(f)}
                            onKeyDown={(e) => e.key === "Enter" && applyFilter(f)}
                            placeholder="Filter value..."
                            className="h-8 text-xs"
                          />
                        )}
                      </div>
                    )}
                    {noVal && <div className="flex-1" />}
                  </div>
                );
              })}

              <div className="flex items-center justify-between pt-1 border-t mt-2">
                <button
                  className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium"
                  onClick={addFilter}
                >
                  <IconAdd className="w-3.5 h-3.5" />
                  ADD FILTER
                </button>
                {(pendingFilters.length > 0 || activeColumnFilters.length > 0) && (
                  <button
                    className="flex items-center gap-1 text-xs text-destructive hover:text-destructive/80 font-medium"
                    onClick={handleRemoveAll}
                  >
                    <IconDelete className="w-3.5 h-3.5" />
                    REMOVE ALL
                  </button>
                )}
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs text-muted-foreground hover:text-foreground whitespace-nowrap"
            onClick={handleRemoveAll}
          >
            <IconClose className="w-3 h-3 mr-1" />
            Clear all
          </Button>
        )}
        </div>

        {extraActions}
      </div>

      {/* Status row — always rendered with stable height to prevent the grid
          from jumping/jittering when the user starts typing or applies filters */}
      <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground min-h-[20px]">
        <span className="flex-shrink-0">
          Showing {totalFiltered} of {totalAll}
        </span>
        {state.sortKey && (
          <Badge variant="soft" className="text-xs h-5 gap-1">
            Sort: {columns.find(c => c.key === state.sortKey)?.label ?? state.sortKey} {state.sortDir === "asc" ? "↑" : "↓"}
          </Badge>
        )}
        {activeColumnFilters.map((cf) => {
          const col = columns.find((c) => c.key === cf.column);
          return (
            <Badge key={cf.column} variant="soft" className="text-xs h-5 gap-1">
              {col?.label}: {FILTER_CONDITION_LABELS[cf.condition]}
              {cf.value !== "__empty__" && ` "${cf.value}"`}
              <button onClick={() => onColumnFilterRemove(cf.column)}>
                <IconClose className="w-2.5 h-2.5" />
              </button>
            </Badge>
          );
        })}
        {state.hiddenColumns.length > 0 && (
          <Badge variant="outline" className="text-xs h-5 gap-1">
            <IconHide className="w-2.5 h-2.5" />
            {state.hiddenColumns.length} hidden
          </Badge>
        )}
      </div>
    </div>
  );
}

/** Elevated shell wrapping toolbar, table, and pagination for profile/list grids. */
export function DataTableShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "table-container overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--shadow-card)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
