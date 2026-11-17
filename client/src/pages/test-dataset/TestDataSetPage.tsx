import { useState, useRef, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { DeleteConfirmationDialog } from "@/components/ConfirmationDialog";
import { Database, Upload, Grid3x3, List, Eye, Trash2, FileText, Image as ImageIcon, Loader2, FolderPlus, Folder, FolderOpen, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { testFilesApi, type TestDataFile, type Dataset } from "@/services/testFilesApi";
import { useLocation } from "wouter";
import { validateDbName } from "@/lib/validation";
import { FieldErrorPopover, revealFieldErrors } from "@/components/ui/field-error-popover";
import { DbNameHelpTooltip } from "@/components/ui/help-tooltip";
import { DocumentViewer } from "@/components/DocumentViewer";
import {
  Table,
  TableBody,
  TableCell,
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

type ViewMode = "grid" | "list";

type DatasetSortField = 'name' | 'description' | 'created';
type DatasetSortDir = 'asc' | 'desc';

const DS_COLUMNS: DataTableColumn[] = [
  { key: 'name', label: 'Name', filterable: true, searchable: true },
  { key: 'description', label: 'Description', filterable: true, searchable: true },
  { key: 'created', label: 'Creation Date', filterable: false, searchable: false },
];

export default function TestDataSetPage() {
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [datasetViewMode, setDatasetViewMode] = useState<ViewMode>("list");
  const [selectedDataset, setSelectedDataset] = useState<Dataset | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [newDatasetName, setNewDatasetName] = useState("");
  const [newDatasetDescription, setNewDatasetDescription] = useState("");
  const [createDatasetError, setCreateDatasetError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<TestDataFile | null>(null);
  const [showViewerModal, setShowViewerModal] = useState(false);
  const [viewerFile, setViewerFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    id: string;
    type: "dataset" | "dataset-file" | "file";
    label: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [datasetSortField, setDatasetSortField] = useState<DatasetSortField>('created');
  const [datasetSortDir, setDatasetSortDir] = useState<DatasetSortDir>('desc');
  const [dsColWidths, setDsColWidths] = useState({ name: 220, description: 320, created: 180, actions: 140 });
  const handleDsColResize = useCallback((col: string, w: number) => setDsColWidths(prev => ({ ...prev, [col]: w })), []);

  const dsDt = useDataTable(10);

  const getDsFieldValue = (ds: Dataset, key: string): string => {
    if (key === 'name') return ds.name ?? '';
    if (key === 'description') return ds.description ?? '';
    if (key === 'created') return ds.created_at ?? '';
    return '';
  };

  const getDsUniqueValues = (col: string): string[] => {
    const vals = new Set<string>();
    (datasetsData || []).forEach(d => { const v = getDsFieldValue(d, col); if (v) vals.add(v); });
    return Array.from(vals).sort();
  };

  const handleDatasetSort = useCallback((field: DatasetSortField) => {
    if (datasetSortField === field) setDatasetSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setDatasetSortField(field); setDatasetSortDir('desc'); }
  }, [datasetSortField]);

  const { data: datasetsData, isLoading: isDatasetsLoading, error: datasetsError } = useQuery({
    queryKey: ['test-datasets'],
    queryFn: async () => {
      const response = await testFilesApi.listDatasets();
      return response.datasets || [];
    },
    refetchOnWindowFocus: false,
  });

  const { data: filesData, isLoading, error } = useQuery({
    queryKey: ['test-dataset-files', selectedDataset?.name],
    queryFn: async () => {
      if (!selectedDataset) return [];
      const response = await testFilesApi.listDatasetFiles({
        step: 'raw',
        dataset_name: selectedDataset.name,
      });
      return response.test_files || response.files || [];
    },
    enabled: !!selectedDataset,
    refetchOnWindowFocus: false,
  });

  const createDatasetMutation = useMutation({
    mutationFn: testFilesApi.createDataset,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-datasets'] });
      toast({
        title: "Dataset created successfully",
        duration: 3000,
      });
      setShowCreateDialog(false);
      setNewDatasetName("");
      setCreateDatasetError(null);
    },
    onError: (error: Error) => {
      setCreateDatasetError(error.message);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => {
      if (!selectedDataset) {
        throw new Error('No dataset selected');
      }
      return testFilesApi.uploadDatasetFile({ file, datasetId: selectedDataset.id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-dataset-files', selectedDataset?.name] });
      toast({
        title: "File uploaded successfully",
        duration: 3000,
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Upload failed",
        description: error.message,
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const handleUploadClick = () => {
    if (!selectedDataset) {
      toast({
        title: "No dataset selected",
        description: "Please select a dataset folder first",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }
    fileInputRef.current?.click();
  };

  const handleCreateDataset = () => {
    if (!newDatasetName) {
      toast({
        title: "Dataset name required",
        description: "Please enter a dataset name",
        variant: "destructive",
        duration: 3000,
      });
      return;
    }
    const formatError = validateDbName(newDatasetName);
    if (formatError) {
      setCreateDatasetError(formatError);
      revealFieldErrors();
      return;
    }
    const isDuplicate = datasetsData?.some(
      (d) => d.name.toLowerCase() === newDatasetName.trim().toLowerCase()
    );
    if (isDuplicate) {
      setCreateDatasetError("This dataset name already exists. Please choose a different name.");
      return;
    }
    createDatasetMutation.mutate({
      name: newDatasetName.trim(),
      description: newDatasetDescription.trim(),
    });
  };

  const handleDatasetClick = (dataset: Dataset) => {
    setSelectedDataset(dataset);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = event.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    for (const file of Array.from(selectedFiles)) {
      uploadMutation.mutate(file);
    }
  };

  const handleViewFile = async (file: TestDataFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedFile(file);
    setShowViewerModal(true);
    await fetchFileContent(file);
  };

  const handleFileClick = async (file: TestDataFile) => {
    setSelectedFile(file);
    setShowViewerModal(true);
    await fetchFileContent(file);
  };

  const fetchFileContent = async (file: TestDataFile) => {
    setIsLoadingFile(true);
    try {
      // Try multiple possible field names for the file ID
      // The backend returns 'thumbnail' field as the actual file ID
      const candidateId = file.id || (file as any).file_id || (file as any).thumbnail_id || (file as any).thumbnail || '';
      const fileId = typeof candidateId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidateId)
        ? candidateId
        : (file.id || (file as any).file_id || (file as any).thumbnail_id || '');
      console.log('Fetching file content for:', { fileId, file_name: file.file_name, file });
      
      if (!fileId) {
        throw new Error('File ID is missing from the file object');
      }
      
      // Use testFilesApi.readFile like TestParser does
      const data = await testFilesApi.readFile(fileId);
      console.log('File data received:', { data, hasContent: !!(data.content || data.file_content), contentLength: (data.content || data.file_content)?.length });
      
      // The API returns base64 encoded content in either 'content' or 'file_content' field
      const base64Content = data.content || data.file_content || data.thumbnail;
      if (base64Content) {
        try {
          const resolvedMimeType = file.mime_type || data.content_type || data.contentType || 'application/octet-stream';
          const normalizedMimeType = resolvedMimeType.split(';')[0].trim();

          // Convert base64 to binary
          const binaryString = atob(base64Content);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          
          // Create File object (like test parser page does)
          const blob = new Blob([bytes], { type: normalizedMimeType });
          const fileObject = new File([blob], file.file_name, { type: normalizedMimeType });
          
          setViewerFile(fileObject);
          
          // Create preview URL for DocumentViewer (like test parser page)
          if (normalizedMimeType.startsWith('image/')) {
            // For images, create data URL
            const reader = new FileReader();
            reader.onload = (e) => {
              setFilePreview(e.target?.result as string);
            };
            reader.readAsDataURL(fileObject);
          } else if (normalizedMimeType === 'application/pdf') {
            // For PDFs, create blob URL
            if (filePreview && filePreview.startsWith('blob:')) {
              URL.revokeObjectURL(filePreview);
            }
            const url = URL.createObjectURL(fileObject);
            setFilePreview(url);
          } else {
            setFilePreview(null);
          }
          
          console.log('File object created successfully');
        } catch (decodeError) {
          console.error('Error decoding base64:', decodeError);
          throw new Error('Failed to decode file content');
        }
      } else {
        console.error('No content in response');
        throw new Error('No file content received from server');
      }
    } catch (error) {
      console.error('Error fetching file content:', error);
      toast({
        title: "Failed to load file",
        description: error instanceof Error ? error.message : "Could not load the file content. Please try again.",
        variant: "destructive",
        duration: 5000,
      });
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleCloseViewer = () => {
    setShowViewerModal(false);
    setSelectedFile(null);
    setViewerFile(null);
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    setFilePreview(null);
  };

  const deleteDatasetMutation = useMutation({
    mutationFn: testFilesApi.deleteDataset,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-datasets'] });
      toast({
        title: "Dataset deleted",
        description: "The dataset folder has been successfully deleted.",
        duration: 3000,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
        duration: 5000,
      });
    },
  });

  const deleteDatasetFileMutation = useMutation({
    mutationFn: testFilesApi.deleteDatasetFile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-dataset-files', selectedDataset?.name] });
      toast({
        title: "File deleted",
        description: "The file has been successfully deleted.",
        duration: 3000,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
        duration: 5000,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (fileId: string) => testFilesApi.deleteFile(fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-dataset-files', selectedDataset?.name] });
      toast({
        title: "File deleted",
        description: "The file has been successfully deleted.",
        duration: 3000,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error.message,
        variant: "destructive",
        duration: 5000,
      });
    },
  });

  const isDeletingAny =
    (deleteDatasetMutation.isPending === true) ||
    (deleteDatasetFileMutation.isPending === true) ||
    (deleteMutation.isPending === true);

  const handleDeleteDataset = (datasetId: string, datasetName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmTarget({
      id: datasetId,
      type: "dataset",
      label: datasetName
    });
    setDeleteConfirmOpen(true);
  };

  const handleDeleteDatasetFile = (fileId: string, fileName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmTarget({
      id: fileId,
      type: "dataset-file",
      label: fileName,
    });
    setDeleteConfirmOpen(true);
  };

  const handleDeleteFile = (fileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmTarget({
      id: fileId,
      type: "file",
      label: "file",
    });
    setDeleteConfirmOpen(true);
  };

  const deleteConfirmDescription = deleteConfirmTarget
    ? deleteConfirmTarget.type === "dataset"
      ? "Are you sure you want to delete this dataset? This action cannot be undone."
      : deleteConfirmTarget.type === "dataset-file"
      ? "Are you sure you want to delete this dataset file? This action cannot be undone."
      : "Are you sure you want to delete this file? This action cannot be undone."
    : "Are you sure you want to delete this item? This action cannot be undone.";

  const handleConfirmDelete = () => {
    if (!deleteConfirmTarget) return;

    setDeleteConfirmOpen(false);
    const { id, type } = deleteConfirmTarget;

    if (type === "dataset") {
      deleteDatasetMutation.mutate(id);
    } else if (type === "dataset-file") {
      deleteDatasetFileMutation.mutate(id);
    } else {
      deleteMutation.mutate(id);
    }

    setDeleteConfirmTarget(null);
  };

  const getThumbnailUrl = (file: TestDataFile): string | null => {
    const maybeThumb = (file as any).thumbnail;
    const thumbnailPath = (file as any).thumbnail_path;
    const thumbId = file.thumbnail_id || (file as any).file_id || file.id;

    if (typeof maybeThumb === "string" && maybeThumb.length > 0) {
      // Already a full URL or data URI
      if (maybeThumb.startsWith("http") || maybeThumb.startsWith("/")) return maybeThumb;
      if (maybeThumb.startsWith("data:")) return maybeThumb;

      // Likely a raw base64 thumbnail string
      const looksBase64 = /^[A-Za-z0-9+/=]+$/.test(maybeThumb) && maybeThumb.length > 100;
      if (looksBase64) return `data:image/png;base64,${maybeThumb}`;
    }

    if (typeof thumbnailPath === "string" && thumbnailPath.length > 0) {
      return thumbnailPath;
    }

    return thumbId ? `/api/test-files/${thumbId}/thumbnail` : null;
  };

  const formatDate = (dateStr: string): string => {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    } catch {
      return dateStr;
    }
  };

  const files = filesData || [];
  const datasets = datasetsData || [];
  const sortedDatasets = [...datasets].sort((a, b) => {
    let cmp = 0;
    if (datasetSortField === 'name') cmp = a.name.localeCompare(b.name);
    else if (datasetSortField === 'description') cmp = (a.description || '').localeCompare(b.description || '');
    else cmp = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    return datasetSortDir === 'asc' ? cmp : -cmp;
  });

  const filteredDatasets = applyDataTableFilters(sortedDatasets, dsDt.state, DS_COLUMNS, getDsFieldValue);
  const pagedDatasets = paginateData(filteredDatasets, dsDt.state.page, dsDt.state.pageSize);
  const hasActiveDatasetFilter = dsDt.state.globalSearch || dsDt.state.columnFilters.length > 0;
  const hasDatasets = sortedDatasets.length > 0;

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Dataset Folders</h1>
          <p className="text-sm text-muted-foreground">Select a dataset folder to view and upload files</p>
        </div>
        <div className="flex items-center space-x-4">
          {!selectedDataset ? (
            <>
              <Button onClick={() => setShowCreateDialog(true)} className="px-6">
                <FolderPlus className="w-4 h-4 mr-2" />
                Create Dataset Folder
              </Button>
            </>
          ) : null}
          

          <div className="flex items-center border rounded-lg">
            <Button
              variant={selectedDataset ? (viewMode === "grid" ? "default" : "ghost") : (datasetViewMode === "grid" ? "default" : "ghost")}
              size="sm"
              onClick={() => { if (selectedDataset) setViewMode("grid"); else setDatasetViewMode("grid"); }}
              className="rounded-r-none"
            >
              <Grid3x3 className="w-4 h-4" />
            </Button>
            <Button
              variant={selectedDataset ? (viewMode === "list" ? "default" : "ghost") : (datasetViewMode === "list" ? "default" : "ghost")}
              size="sm"
              onClick={() => { if (selectedDataset) setViewMode("list"); else setDatasetViewMode("list"); }}
              className="rounded-l-none"
            >
              <List className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      <Card>
        {!selectedDataset ? (
          <CardContent className="p-6">
            {datasetsError ? (
              <div className="text-center py-12">
                <Database className="w-12 h-12 mx-auto mb-4 opacity-50 text-destructive" />
                <p className="text-lg font-medium text-destructive mb-2">
                  Failed to load datasets
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  {datasetsError instanceof Error ? datasetsError.message : 'Unknown error occurred'}
                </p>
                <Button onClick={() => queryClient.invalidateQueries({ queryKey: ['test-datasets'] })} variant="outline">
                  Retry
                </Button>
              </div>
            ) : isDatasetsLoading ? (
              <div className="text-center py-12">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-muted-foreground" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  Loading datasets...
                </p>
              </div>
            ) : !hasDatasets ? (
              <div className="text-center py-12">
                <Folder className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  No dataset folders yet
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  Create a dataset folder to organize your test files
                </p>
                <Button onClick={() => setShowCreateDialog(true)} className="gap-2">
                  <FolderPlus className="h-4 w-4" />
                  Create Dataset Folder
                </Button>
              </div>
            ) : datasetViewMode === "grid" ? (
              <>
              <DataTableToolbar
                  state={dsDt.state}
                  columns={DS_COLUMNS}
                  onGlobalSearchChange={dsDt.setGlobalSearch}
                  onGlobalConditionChange={dsDt.setGlobalCondition}
                  onColumnFilterChange={dsDt.setColumnFilter}
                  onColumnFilterRemove={dsDt.removeColumnFilter}
                  onClearAll={dsDt.clearAllFilters}
                  getUniqueValues={getDsUniqueValues}
                  totalFiltered={filteredDatasets.length}
                  totalAll={sortedDatasets.length}
                  searchPlaceholder="Search datasets..."
                />
              {filteredDatasets.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                  <Folder className="w-12 h-12 mb-4 opacity-50" />
                  <p className="text-lg font-medium mb-2">No datasets match your filters.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pt-2">
                  {pagedDatasets.map((dataset) => (
                    <Card
                      key={dataset.id}
                      className="overflow-hidden hover:shadow-md transition-all cursor-pointer hover:border-primary relative group"
                      onClick={() => handleDatasetClick(dataset)}
                    >
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-5 left-5 h-10 w-10 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive hover:bg-destructive/10 z-10"
                      onClick={(e) => handleDeleteDataset(dataset.id, dataset.name, e)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    <CardContent className="p-6">
                      <div className="flex flex-col items-center text-center">
                        <Folder className="w-16 h-16 mb-4 text-primary" />
                        <h3 className="font-semibold text-lg mb-2 line-clamp-2">{dataset.name}</h3>
                        {dataset.description && (
                          <p className="text-sm text-muted-foreground mb-2 line-clamp-2">{dataset.description}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Creation Date: {formatDate(dataset.created_at)}
                        </p>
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
                  state={dsDt.state}
                  columns={DS_COLUMNS}
                  onGlobalSearchChange={dsDt.setGlobalSearch}
                  onGlobalConditionChange={dsDt.setGlobalCondition}
                  onColumnFilterChange={dsDt.setColumnFilter}
                  onColumnFilterRemove={dsDt.removeColumnFilter}
                  onClearAll={dsDt.clearAllFilters}
                  getUniqueValues={getDsUniqueValues}
                  totalFiltered={filteredDatasets.length}
                  totalAll={sortedDatasets.length}
                  searchPlaceholder="Search datasets..."
                />
                <div className="overflow-x-auto">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      {!dsDt.state.hiddenColumns.includes('name') && (
                        <ResizableTableHead width={dsColWidths.name} onResize={(w) => handleDsColResize('name', w)} minWidth={140}
                          columnMenu={<ColumnHeaderMenu columnKey="name" label="Name" state={dsDt.state} columns={DS_COLUMNS} onSort={(k, d) => { handleDatasetSort(k as DatasetSortField); dsDt.setSort(k, d); }} onFilterChange={dsDt.setColumnFilter} onFilterRemove={dsDt.removeColumnFilter} onToggleHidden={dsDt.toggleHiddenColumn} onShowAll={dsDt.showAllColumns} getUniqueValues={getDsUniqueValues} />}>
                          <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleDatasetSort('name')}>Name</button>
                        </ResizableTableHead>
                      )}
                      {!dsDt.state.hiddenColumns.includes('description') && (
                        <ResizableTableHead width={dsColWidths.description} onResize={(w) => handleDsColResize('description', w)} minWidth={120}
                          columnMenu={<ColumnHeaderMenu columnKey="description" label="Description" state={dsDt.state} columns={DS_COLUMNS} onSort={(k, d) => { handleDatasetSort(k as DatasetSortField); dsDt.setSort(k, d); }} onFilterChange={dsDt.setColumnFilter} onFilterRemove={dsDt.removeColumnFilter} onToggleHidden={dsDt.toggleHiddenColumn} onShowAll={dsDt.showAllColumns} getUniqueValues={getDsUniqueValues} />}>
                          <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleDatasetSort('description')}>Description</button>
                        </ResizableTableHead>
                      )}
                      {!dsDt.state.hiddenColumns.includes('created') && (
                        <ResizableTableHead width={dsColWidths.created} onResize={(w) => handleDsColResize('created', w)} minWidth={140}
                          columnMenu={<ColumnHeaderMenu columnKey="created" label="Creation Date" state={dsDt.state} columns={DS_COLUMNS} onSort={(k, d) => { handleDatasetSort(k as DatasetSortField); dsDt.setSort(k, d); }} onFilterChange={dsDt.setColumnFilter} onFilterRemove={dsDt.removeColumnFilter} onToggleHidden={dsDt.toggleHiddenColumn} onShowAll={dsDt.showAllColumns} filterable={false} />}>
                          <button className="flex items-center gap-1 text-xs font-medium" onClick={() => handleDatasetSort('created')}>Creation Date</button>
                        </ResizableTableHead>
                      )}
                      <ResizableTableHead width={dsColWidths.actions} onResize={(w) => handleDsColResize('actions', w)} minWidth={120}>
                        Actions
                      </ResizableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDatasets.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-10 text-muted-foreground">
                          <Folder className="w-10 h-10 mx-auto mb-3 opacity-30" />
                          <p>{hasActiveDatasetFilter ? 'No datasets match your filters.' : 'No dataset folders yet.'}</p>
                        </TableCell>
                      </TableRow>
                    ) : pagedDatasets.map((dataset) => (
                      <TableRow key={dataset.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => handleDatasetClick(dataset)}>
                        {!dsDt.state.hiddenColumns.includes('name') && (
                          <TableCell>
                            <div className="flex items-center space-x-2">
                              <div className="p-1.5 bg-muted rounded flex-shrink-0">
                                <Folder className="w-4 h-4 text-primary" />
                              </div>
                              <p className="font-medium truncate">{dataset.name}</p>
                            </div>
                          </TableCell>
                        )}
                        {!dsDt.state.hiddenColumns.includes('description') && (
                          <TableCell>
                            {dataset.description
                              ? <p className="text-sm truncate">{dataset.description}</p>
                              : <p className="text-sm text-muted-foreground italic">-</p>}
                          </TableCell>
                        )}
                        {!dsDt.state.hiddenColumns.includes('created') && (
                          <TableCell>
                            <span className="text-sm text-muted-foreground">{formatDate(dataset.created_at)}</span>
                          </TableCell>
                        )}
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleDatasetClick(dataset); }}>
                              <FolderOpen className="w-4 h-4 mr-1" />Open
                            </Button>
                            <Button variant="destructive" size="sm" onClick={(e) => handleDeleteDataset(dataset.id, dataset.name, e)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
                <DataTablePagination
                  page={dsDt.state.page}
                  pageSize={dsDt.state.pageSize}
                  total={filteredDatasets.length}
                  onPageChange={dsDt.setPage}
                  onPageSizeChange={dsDt.setPageSize}
                  pageSizeOptions={[10, 25, 50]}
                />
              </div>
            )}
          </CardContent>
        ) : (
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedDataset(null)}
                  className="gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-300 hover:border-blue-400"
                >
                  <Folder className="h-4 w-4" />
                  Back to Folders
                </Button>
              </div>
              {files.length > 0 && (
                <Button 
                  onClick={handleUploadClick} 
                  className="px-6 gap-2"
                  disabled={uploadMutation.isPending}
                  variant="outline"
                >
                  {uploadMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      Upload Files
                    </>
                  )}
                </Button>
              )}
            </div>
            <div className="mb-4">
              <h2 className="text-xl font-semibold">{selectedDataset.name}</h2>
              <p className="text-muted-foreground">
                {selectedDataset.description || 'Manage files in this dataset'}
              </p>
            </div>
            {error ? (
              <div className="text-center py-12">
                <Database className="w-12 h-12 mx-auto mb-4 opacity-50 text-destructive" />
                <p className="text-lg font-medium text-destructive mb-2">
                  Failed to load files
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  {error instanceof Error ? error.message : 'Unknown error occurred'}
                </p>
                <Button onClick={() => queryClient.invalidateQueries({ queryKey: ['test-dataset-files', selectedDataset?.name] })} variant="outline">
                  Retry
                </Button>
              </div>
            ) : isLoading ? (
              <div className="text-center py-12">
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-muted-foreground" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  Loading files...
                </p>
              </div>
            ) : files.length === 0 ? (
              <div className="text-center py-12">
                <Database className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium text-muted-foreground mb-2">
                  No files uploaded yet
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  Upload your test files to this dataset
                </p>
                <Button onClick={handleUploadClick} variant="outline" className="gap-2">
                  <Upload className="h-4 w-4" />
                  Upload Files
                </Button>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {files.map((file) => {
                  const fileId = file.id || (file as any).file_id || (file as any).thumbnail || '';
                  const thumbnailUrl = getThumbnailUrl(file as any);
                  const isPdf = file.mime_type?.includes("pdf");
                  const isImage = file.mime_type?.startsWith("image/");
                  
                  return (
                    <Card 
                      key={fileId} 
                      className="overflow-hidden hover:shadow-md transition-shadow cursor-pointer"
                      onClick={() => handleFileClick(file as any)}
                    >
                      <div className="aspect-video bg-muted flex items-center justify-center relative">
                        {thumbnailUrl ? (
                          <img
                            src={thumbnailUrl}
                            alt={file.file_name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center">
                            {isPdf ? (
                              <FileText className="w-12 h-12 text-muted-foreground" />
                            ) : isImage ? (
                              <ImageIcon className="w-12 h-12 text-muted-foreground" />
                            ) : (
                              <FileText className="w-12 h-12 text-muted-foreground" />
                            )}
                            <span className="text-xs text-muted-foreground mt-2">
                              {file.mime_type?.split("/")[1]?.toUpperCase() || "FILE"}
                            </span>
                          </div>
                        )}
                      </div>
                      <CardContent className="p-4">
                        <h3 className="font-medium text-sm truncate mb-1" title={file.file_name}>
                          {file.file_name}
                        </h3>
                        <p className="text-xs text-muted-foreground mb-2">
                          {file.mime_type}
                        </p>
                        {file.created_at && (
                          <p className="text-xs text-muted-foreground mb-3">
                            {formatDate(file.created_at)}
                          </p>
                        )}
                        {fileId && (
                          <div className="text-xs text-muted-foreground mb-3 truncate" title={fileId}>
                            <span className="font-medium">ID:</span> {fileId}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            onClick={(e) => handleViewFile(file as any, e)}
                          >
                            <Eye className="h-3 w-3 mr-1" />
                            View
                          </Button>
                          {fileId && (
                            <Button
                              variant="destructive"
                              size="sm"
                              className="flex-1"
                              onClick={(e) => handleDeleteDatasetFile(fileId, file.file_name, e)}
                            >
                              <Trash2 className="h-3 w-3 mr-1" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((file) => {
                  const fileId = file.id || (file as any).file_id || (file as any).thumbnail || '';
                  const thumbnailUrl = getThumbnailUrl(file as any);
                  const isPdf = file.mime_type?.includes("pdf");
                  const isImage = file.mime_type?.startsWith("image/");
                  
                  return (
                    <Card 
                      key={fileId} 
                      className="hover:shadow-sm transition-shadow cursor-pointer"
                      onClick={() => handleFileClick(file as any)}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 bg-muted rounded flex items-center justify-center flex-shrink-0">
                            {thumbnailUrl ? (
                              <img
                                src={thumbnailUrl}
                                alt={file.file_name}
                                className="w-full h-full object-cover rounded"
                              />
                            ) : isPdf ? (
                              <FileText className="w-8 h-8 text-muted-foreground" />
                            ) : isImage ? (
                              <ImageIcon className="w-8 h-8 text-muted-foreground" />
                            ) : (
                              <FileText className="w-8 h-8 text-muted-foreground" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-medium text-sm truncate mb-1" title={file.file_name}>
                              {file.file_name}
                            </h3>
                            <p className="text-xs text-muted-foreground mb-1">
                              {file.mime_type}{file.created_at ? ` • ${formatDate(file.created_at)}` : ''}
                            </p>
                            {fileId && (
                              <p className="text-xs text-muted-foreground truncate" title={fileId}>
                                <span className="font-medium">ID:</span> {fileId}
                              </p>
                            )}
                          </div>
                          <div className="flex gap-2 flex-shrink-0">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => handleViewFile(file as any, e)}
                            >
                              <Eye className="h-4 w-4 mr-1" />
                              View
                            </Button>
                            {fileId && (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={(e) => handleDeleteDatasetFile(fileId, file.file_name, e)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileChange}
        className="hidden"
        accept="*/*"
      />

      <Dialog open={showCreateDialog} onOpenChange={(open) => { setShowCreateDialog(open); if (!open) { setNewDatasetName(""); setCreateDatasetError(null); } }}>
        <DialogContent className="sm:max-w-[560px] [&>button[aria-label='Close']]:hidden">
          <DialogHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <DialogTitle>Create Dataset Folder</DialogTitle>
              </div>
              <DialogClose asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
          </DialogHeader>
          <div className="space-y-4 px-6 py-4">
            <div className="space-y-3">
              <div className="flex items-center gap-1">
                <Label htmlFor="dataset-name">Folder Name</Label>
                <DbNameHelpTooltip side="right" />
              </div>
              <FieldErrorPopover error={createDatasetError}>
                <Input
                  id="dataset-name"
                  placeholder="e.g., contracts, invoices, tax_documents"
                  value={newDatasetName}
                  onChange={(e) => { const val = e.target.value; setNewDatasetName(val); setCreateDatasetError(null); }}
                  onBlur={(e) => setCreateDatasetError(validateDbName(e.target.value) || null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newDatasetName) {
                      handleCreateDataset();
                    }
                  }}
                  autoFocus
                  className={createDatasetError ? 'border-destructive focus-visible:ring-destructive' : ''}
                />
              </FieldErrorPopover>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dataset-description">Description (Optional)</Label>
              <Textarea
                id="dataset-description"
                placeholder="Brief description of this dataset folder"
                value={newDatasetDescription}
                onChange={(e) => setNewDatasetDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button 
              variant="outline" 
              onClick={() => {
                setShowCreateDialog(false);
                setNewDatasetName("");
                setCreateDatasetError(null);
              }}
              disabled={createDatasetMutation.isPending}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleCreateDataset} 
              disabled={createDatasetMutation.isPending || !newDatasetName}
              className="min-w-[120px]"
            >
              {createDatasetMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  Create Folder
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showViewerModal} onOpenChange={setShowViewerModal}>
        <DialogContent className="max-w-7xl h-[90vh] p-0 [&>button.absolute]:hidden [&>div.relative]:h-full [&>div.relative]:flex [&>div.relative]:flex-col">
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-between p-4 border-b">
              <div>
                <h2 className="text-lg font-semibold">{selectedFile?.file_name}</h2>
                <p className="text-sm text-muted-foreground">
                  {selectedFile?.mime_type}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleCloseViewer}
              >
                <span className="sr-only">Close</span>
                ✕
              </Button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden p-0">
              {isLoadingFile ? (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : viewerFile && filePreview ? (
                <div className="h-full">
                  <DocumentViewer
                    file={viewerFile}
                    filePreview={filePreview}
                    preloadedFileName={selectedFile?.file_name}
                  />
                </div>
              ) : viewerFile ? (
                <div className="flex flex-col items-center justify-center h-full p-8 text-center">
                  <FileText className="h-16 w-16 mb-4 text-muted-foreground" />
                  <p className="text-lg font-medium mb-2">{selectedFile?.file_name}</p>
                  <p className="text-sm text-muted-foreground mb-4">
                    Preview not available for this file type
                  </p>
                  <Button
                    onClick={() => {
                      if (viewerFile) {
                        const url = URL.createObjectURL(viewerFile);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = selectedFile?.file_name || 'download';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                      }
                    }}
                  >
                    Download File
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full">
                  <p className="text-muted-foreground">No file content available</p>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <DeleteConfirmationDialog
        open={deleteConfirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteConfirmOpen(false);
            setDeleteConfirmTarget(null);
          }
        }}
        onConfirm={handleConfirmDelete}
        title={`Delete ${deleteConfirmTarget?.label ?? "item"}`}
        description={deleteConfirmDescription}
        itemName={deleteConfirmTarget?.label}
        itemLabel="Item to be deleted:"
        buttonLabel="Delete"
        isDeleting={isDeletingAny}
      />

    </div>
  );
}
