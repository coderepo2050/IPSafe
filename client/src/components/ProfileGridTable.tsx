import React, { useState, useMemo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  ResizableTableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { IconBadge } from "@/components/ui/icon-badge";
import { IconFolder, IconDelete, IconLoading } from "@/lib/icons";
import {
  useDataTable,
  applyDataTableFilters,
  paginateData,
  DataTableToolbar,
  DataTablePagination,
  DataTableShell,
  type DataTableColumn,
} from "@/components/ui/data-table";

interface BaseProfile {
  id: string;
  name: string;
  description?: string;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
  type?: string;
}

interface ProfileGridTableProps<T extends BaseProfile> {
  profiles: T[];
  onOpenProfile: (profile: T) => void;
  onDeleteProfile: (profileId: string, event: React.MouseEvent) => void;
  isDeleting?: string | null;
  profileType: string;
  profileIcon: React.ComponentType<{ className?: string }>;
  defaultPageSize?: number;
}

const PROFILE_COLUMNS: DataTableColumn[] = [
  { key: "name", label: "Name", filterable: true, searchable: true },
  { key: "description", label: "Description", filterable: true, searchable: true },
  { key: "type", label: "Type", filterable: true, searchable: true },
];

export function ProfileGridTable<T extends BaseProfile>({
  profiles,
  onOpenProfile,
  onDeleteProfile,
  isDeleting,
  profileType,
  profileIcon: ProfileIcon,
  defaultPageSize = 5,
}: ProfileGridTableProps<T>) {
  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort((a, b) => {
        const dateA = new Date(
          a.updated_at || a.updatedAt || a.created_at || a.createdAt || 0,
        ).getTime();
        const dateB = new Date(
          b.updated_at || b.updatedAt || b.created_at || b.createdAt || 0,
        ).getTime();
        return dateB - dateA;
      }),
    [profiles],
  );

  const [columnWidths, setColumnWidths] = useState({
    name: 250,
    description: 300,
    created: 150,
    updated: 150,
    action: 200,
  });

  const dt = useDataTable(defaultPageSize);

  const getFieldValue = (item: T, key: string): string => {
    switch (key) {
      case "name":
        return item.name ?? "";
      case "description":
        return item.description ?? "";
      case "type":
        return item.type ?? profileType;
      default:
        return "";
    }
  };

  const filteredProfiles = useMemo(
    () => applyDataTableFilters(sortedProfiles, dt.state, PROFILE_COLUMNS, getFieldValue),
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

  const handleColumnResize = (column: keyof typeof columnWidths, width: number) => {
    setColumnWidths((prev) => ({ ...prev, [column]: width }));
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "-";
    try {
      return new Date(dateStr).toLocaleDateString();
    } catch {
      return "-";
    }
  };

  const getDisplayDate = (profile: T, field: "created" | "updated") => {
    if (field === "created") return formatDate(profile.created_at || profile.createdAt);
    return formatDate(profile.updated_at || profile.updatedAt);
  };

  return (
    <DataTableShell className="flex flex-col gap-0">
      <div className="border-b border-border p-3">
      <DataTableToolbar
        state={dt.state}
        columns={PROFILE_COLUMNS}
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
      </div>

      <Table variant="modern">
        <TableHeader>
          <TableRow>
            <ResizableTableHead
              width={columnWidths.name}
              onResize={(width) => handleColumnResize("name", width)}
              minWidth={150}
            >
              Name
            </ResizableTableHead>
            <ResizableTableHead
              width={columnWidths.description}
              onResize={(width) => handleColumnResize("description", width)}
              minWidth={200}
            >
              Description
            </ResizableTableHead>
            <ResizableTableHead
              className="text-center"
              width={columnWidths.created}
              onResize={(width) => handleColumnResize("created", width)}
              minWidth={120}
            >
              Created At
            </ResizableTableHead>
            <ResizableTableHead
              className="text-center"
              width={columnWidths.updated}
              onResize={(width) => handleColumnResize("updated", width)}
              minWidth={120}
            >
              Updated At
            </ResizableTableHead>
            <ResizableTableHead
              className="text-center"
              width={columnWidths.action}
              onResize={(width) => handleColumnResize("action", width)}
              minWidth={180}
            >
              Action
            </ResizableTableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pagedProfiles.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                No profiles match the current filters.
              </TableCell>
            </TableRow>
          ) : (
            pagedProfiles.map((profile) => (
              <TableRow
                key={profile.id}
                className="cursor-pointer hover:bg-muted/50"
                onClick={() => onOpenProfile(profile)}
              >
                <TableCell>
                  <div className="flex items-center space-x-3">
                    <div className="p-1.5 bg-muted rounded">
                      <ProfileIcon className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="font-medium">{profile.name}</p>
                      <p className="text-xs text-muted-foreground">{profileType}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <p className="text-sm break-words">{profile.description || ""}</p>
                </TableCell>
                <TableCell className="text-center">
                  <span className="text-sm text-muted-foreground break-words">
                    {getDisplayDate(profile, "created")}
                  </span>
                </TableCell>
                <TableCell className="text-center">
                  <span className="text-sm text-muted-foreground">
                    {getDisplayDate(profile, "updated")}
                  </span>
                </TableCell>
                <TableCell className="text-center align-middle">
                  <div className="flex w-full items-center justify-center space-x-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProfile(profile);
                      }}
                    >
                      <IconFolder className="mr-1 h-4 w-4" />
                      Open
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProfile(profile.id, e);
                      }}
                      disabled={isDeleting === profile.id}
                    >
                      {isDeleting === profile.id ? (
                        <IconLoading className="h-4 w-4 animate-spin" />
                      ) : (
                        <IconDelete className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <DataTablePagination
        page={dt.state.page}
        pageSize={dt.state.pageSize}
        total={filteredProfiles.length}
        onPageChange={dt.setPage}
        onPageSizeChange={dt.setPageSize}
        pageSizeOptions={[5, 10, 25]}
      />
    </DataTableShell>
  );
}