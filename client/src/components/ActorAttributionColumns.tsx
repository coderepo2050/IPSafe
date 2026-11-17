import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { ColumnHeaderMenu, type DataTableColumn, type DataTableState, type FilterCondition } from "@/components/ui/data-table";
import { ResizableTableHead, TableCell } from "@/components/ui/table";

export interface ActorAttributionFields {
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

interface ActorAttributionHeaderControls {
  state: DataTableState;
  columns: DataTableColumn[];
  onSort?: (column: string, direction: "asc" | "desc") => void;
  onFilterChange: (column: string, value: string, condition: FilterCondition) => void;
  onFilterRemove: (column: string) => void;
  onToggleHidden: (column: string) => void;
  onShowAll: () => void;
  getUniqueValues?: (column: string) => string[];
}

export type ActorAttributionColumnKey = "created_by_name" | "updated_by_name";

export function ActorAttributionHeader({
  column,
  controls,
  onSort,
  sortKey,
  sortDir,
  initialWidth = 120,
  minWidth = 100,
}: {
  column: ActorAttributionColumnKey;
  controls?: ActorAttributionHeaderControls;
  onSort?: (column: string, direction: "asc" | "desc") => void;
  sortKey?: string | null;
  sortDir?: "asc" | "desc" | null;
  initialWidth?: number;
  minWidth?: number;
}) {
  const [width, setWidth] = useState(initialWidth);
  const label = column === "created_by_name" ? "Created by" : "Modified by";
  if (controls?.state.hiddenColumns.includes(column)) return null;

  const activeSortKey = controls?.state.sortKey ?? sortKey;
  const activeSortDir = controls?.state.sortDir ?? sortDir;
  const handleSort = (direction: "asc" | "desc") => (controls?.onSort ?? onSort)?.(column, direction);
  const menu = controls ? (
    <ColumnHeaderMenu
      columnKey={column}
      label={label}
      state={controls.state}
      columns={controls.columns}
      onSort={controls.onSort}
      onFilterChange={controls.onFilterChange}
      onFilterRemove={controls.onFilterRemove}
      onToggleHidden={controls.onToggleHidden}
      onShowAll={controls.onShowAll}
      getUniqueValues={controls.getUniqueValues}
    />
  ) : undefined;

  return (
    <ResizableTableHead className="text-xs" width={width} onResize={setWidth} minWidth={minWidth} columnMenu={menu}>
      {(controls?.onSort ?? onSort) ? (
        <button
          type="button"
          className="text-left text-xs hover:text-foreground"
          onClick={(event) => {
            event.stopPropagation();
            const direction = activeSortKey === column && activeSortDir === "asc" ? "desc" : "asc";
            handleSort(direction);
          }}
        >
          {label}
          {activeSortKey === column ? (
            activeSortDir === "asc" ? <ArrowUp className="ml-1 inline h-3 w-3" /> : <ArrowDown className="ml-1 inline h-3 w-3" />
          ) : (
            <ArrowUpDown className="ml-1 inline h-3 w-3 opacity-40" />
          )}
        </button>
      ) : label}
    </ResizableTableHead>
  );
}

export function ActorAttributionCell({
  column,
  actorId,
  actorName,
  hiddenColumns = [],
}: {
  column: ActorAttributionColumnKey;
  actorId?: string | number | null;
  actorName?: string | null;
  hiddenColumns?: string[];
}) {
  if (hiddenColumns.includes(column)) return null;
  const label = actorName?.trim() || "—";

  return (
    <TableCell>
      <span className="block max-w-[180px] truncate text-sm text-muted-foreground" title={actorId ? `${label} (ID: ${actorId})` : label}>
        {label}
      </span>
    </TableCell>
  );
}

export function ActorAttributionCells({
  created_by,
  updated_by,
  created_by_name,
  updated_by_name,
  hiddenColumns = [],
}: ActorAttributionFields & { hiddenColumns?: string[] }) {
  return (
    <>
      <ActorAttributionCell column="created_by_name" actorId={created_by} actorName={created_by_name} hiddenColumns={hiddenColumns} />
      <ActorAttributionCell column="updated_by_name" actorId={updated_by} actorName={updated_by_name} hiddenColumns={hiddenColumns} />
    </>
  );
}