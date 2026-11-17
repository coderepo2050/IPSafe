import { useCallback, useEffect, useRef, useMemo, useState } from 'react';
import ReactFlow, {
  Controls,
  MiniMap,
  Background,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
  type NodeTypes,
  type EdgeTypes,
  type OnConnect,
  type ReactFlowInstance,
  BackgroundVariant,
  ConnectionLineType,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import {
  Save,
  Rocket,
  ArrowLeft,
  Undo2,
  Redo2,
  Maximize,
  Circle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Command,
  Settings2,
  Wrench,
  FileText,
  PanelLeft,
  PanelRight,
  Variable,
  GitBranch,
  Hash,
  Info,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useLocation } from 'wouter';
import { useToast } from '@/hooks/use-toast';
import { useWorkflowStore } from './workflowStore';
import WorkflowNodeComponent from './components/WorkflowNode';
import NodePalette from './components/NodePalette';
import ConfigPanel, { type ConfigPanelSection } from './components/ConfigPanel';
import ValidationBar from './components/ValidationBar';
import BuildWizard from './components/BuildWizard';
import WorkflowToolbar from './components/WorkflowToolbar';
import GraphPropertiesPanel from './components/GraphPropertiesPanel';
import QuickRunConsole from './components/QuickRunConsole';
import CommandPalette from './components/CommandPalette';
import NodeContextMenu from './components/NodeContextMenu';
import NodePropertiesModal from './components/NodePropertiesModal';
import { workflowApi } from './workflowApi';
import CustomEdgeComponent from './components/CustomEdge';
import CanvasEmptyState from './components/CanvasEmptyState';
import { BRAND } from '@/config/branding';
import { IconAgent } from '@/lib/icons';

const nodeTypes: NodeTypes = {
  workflowNode: WorkflowNodeComponent,
};

const edgeTypes: EdgeTypes = {
  customEdge: CustomEdgeComponent,
};

export default function WorkflowDesignerPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const workRegionRef = useRef<HTMLDivElement>(null);
  const [rfInstance, setRfInstance] = useState<ReactFlowInstance | null>(null);
  const fitViewPending = useRef(false);
  const [buildWizardOpen, setBuildWizardOpen] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const showQuickRun = useWorkflowStore((s) => s.showQuickRunConsole);
  const setShowQuickRun = useWorkflowStore((s) => s.setShowQuickRunConsole);
  const [configPanelWidth, setConfigPanelWidth] = useState(400);
  const setPanelVisibility = useWorkflowStore((s) => s.setPanelVisibility);
  const buildStatus = useWorkflowStore((s) => s.buildStatus);
  const setBuildStatus = useWorkflowStore((s) => s.setBuildStatus);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const [propertiesModalNodeId, setPropertiesModalNodeId] = useState<string | null>(null);
  const [activePanelSection, setActivePanelSection] = useState<ConfigPanelSection | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);

  // Quick Run node status tracking
  const [quickRunNodeStatuses, setQuickRunNodeStatuses] = useState<Map<string, string>>(new Map());

  // Store
  const storeNodes = useWorkflowStore((s) => s.nodes);
  const storeEdges = useWorkflowStore((s) => s.edges);
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const workflowDescription = useWorkflowStore((s) => s.workflowDescription);
  const workflowId = useWorkflowStore((s) => s.workflowId);
  const isDirty = useWorkflowStore((s) => s.isDirty);
  const saveStatus = useWorkflowStore((s) => s.saveStatus);
  const undoStack = useWorkflowStore((s) => s.undoStack);
  const redoStack = useWorkflowStore((s) => s.redoStack);
  const registryLoaded = useWorkflowStore((s) => s.registryLoaded);
  const paletteVisible = useWorkflowStore((s) => s.paletteVisible);
  const propertiesVisible = useWorkflowStore((s) => s.propertiesVisible);
  const miniMapVisible = useWorkflowStore((s) => s.miniMapVisible);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);

  const loadNodeTypes = useWorkflowStore((s) => s.loadNodeTypes);
  const addNodeAction = useWorkflowStore((s) => s.addNode);
  const removeNodeAction = useWorkflowStore((s) => s.removeNode);
  const updateNodePosition = useWorkflowStore((s) => s.updateNodePosition);
  const addEdgeAction = useWorkflowStore((s) => s.addEdge);
  const removeEdgeAction = useWorkflowStore((s) => s.removeEdge);
  const setSelectedNode = useWorkflowStore((s) => s.setSelectedNode);
  const setWorkflowMeta = useWorkflowStore((s) => s.setWorkflowMeta);
  const saveWorkflow = useWorkflowStore((s) => s.saveWorkflow);
  const validateGraphLocal = useWorkflowStore((s) => s.validateGraphLocal);
  const validateGraphRemote = useWorkflowStore((s) => s.validateGraphRemote);
  const canConnect = useWorkflowStore((s) => s.canConnect);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);
  const remoteValidationPassed = useWorkflowStore((s) => s.remoteValidationPassed);
  const autoLayoutStore = useWorkflowStore((s) => s.autoLayout);

  const hasValidationErrors = useMemo(
    () => validationIssues.some((i) => i.severity === 'error'),
    [validationIssues]
  );
  const hasValidationWarnings = useMemo(
    () => validationIssues.some((i) => i.severity === 'warning'),
    [validationIssues]
  );

  // Load node type registry on mount
  useEffect(() => {
    if (!registryLoaded) {
      loadNodeTypes();
    }
  }, [registryLoaded, loadNodeTypes]);

  // Helper: schedule a fitView on next frame (safe after layout paint)
  const scheduleFitView = useCallback((durationMs = 350, paddingVal = 0.15) => {
    fitViewPending.current = true;
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (rfInstance) {
          rfInstance.fitView({ padding: paddingVal, duration: durationMs });
        }
        fitViewPending.current = false;
      }, 60);
    });
  }, [rfInstance]);

  // fitView when rfInstance becomes available (first load)
  useEffect(() => {
    if (rfInstance && storeNodes.length > 0) {
      scheduleFitView(400, 0.15);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfInstance]);

  // fitView when node count changes (new sample flow loaded / nodes cleared)
  const prevNodeCount = useRef(storeNodes.length);
  useEffect(() => {
    if (storeNodes.length > 0 && storeNodes.length !== prevNodeCount.current && rfInstance) {
      scheduleFitView(350, 0.15);
    }
    prevNodeCount.current = storeNodes.length;
  }, [storeNodes.length, rfInstance, scheduleFitView]);

  // Single source of truth for size-driven refits: observe the canvas wrapper
  // and re-fit (debounced) whenever its box changes. This covers palette /
  // properties panel open-close, properties drag-resize, Quick Run console
  // toggle, fullscreen, and window resize — and fires only after the panel
  // slide animation settles, so the view never sticks at a mid-animation size.
  useEffect(() => {
    const el = reactFlowWrapper.current;
    if (!el || !rfInstance) return;
    let resizeTimer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (storeNodes.length > 0) rfInstance.fitView({ padding: 0.15, duration: 250 });
      }, 130);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(resizeTimer); };
  }, [rfInstance, storeNodes.length]);

  // Convert store nodes to React Flow nodes
  const rfNodes: Node[] = useMemo(
    () =>
      storeNodes.map((n) => {
        const quickRunStatus = quickRunNodeStatuses.get(n.id);
        return {
          id: n.id,
          type: 'workflowNode',
          position: n.position || { x: 0, y: 0 },
          data: { nodeInstance: n, quickRunStatus },
          selected: n.id === selectedNodeId,
        };
      }),
    [storeNodes, selectedNodeId, quickRunNodeStatuses]
  );

  // Convert store edges to React Flow edges.
  // Edges are withheld until registryLoaded=true so node handles are mounted
  // before ReactFlow tries to attach edges — prevents "Couldn't create edge for
  // source handle id" console warnings.
  const rfEdges: Edge[] = useMemo(
    () => {
      if (!registryLoaded) return [];
      return storeEdges.map((e) => {
        // Resolve data contract name from source node output contract
        const srcNode = storeNodes.find((n) => n.id === e.source);
        const srcNodeType = srcNode ? nodeTypeRegistry.find((t) => t.type_key === srcNode.type_key) : null;
        const srcPort = srcNodeType?.output_ports.find((p) => p.name === e.source_port)
          ?? srcNodeType?.output_ports[0];
        const overriddenContract = typeof srcNode?.output_contract_override === 'string'
          ? srcNode.output_contract_override
          : null;
        const contractName = overriddenContract || srcPort?.contract_key || srcPort?.ref_types?.[0] || null;

        return {
          id: e.id || `${e.source}-${e.target}`,
          type: 'customEdge',
          source: e.source,
          target: e.target,
          sourceHandle: e.source_port,
          targetHandle: e.target_port,
          data: { sourcePort: e.source_port, targetPort: e.target_port, contractName },
          style: { strokeWidth: 2.5 },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 18,
            height: 18,
            color: '#64748B',
          },
          zIndex: 1,
        };
      });
    },
    [storeEdges, storeNodes, nodeTypeRegistry, registryLoaded]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(rfNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(rfEdges);

  // Sync React Flow state when store changes
  useEffect(() => {
    setNodes(rfNodes);
  }, [rfNodes, setNodes]);

  useEffect(() => {
    setEdges(rfEdges);
  }, [rfEdges, setEdges]);

  // Run local validation on graph changes (also re-run when registry loads so profile checks work)
  useEffect(() => {
    if (storeNodes.length > 0 && registryLoaded) {
      validateGraphLocal();
    }
  }, [storeNodes, storeEdges, validateGraphLocal, registryLoaded]);

  // Save with toast
  const handleSave = useCallback(async () => {
    const result = await saveWorkflow();
    if (!result) return;
    if (result.success) {
      toast({ title: 'Workflow saved', description: `"${workflowName}" saved successfully.` });
    } else if (result.conflict) {
      toast({ title: 'Name conflict', description: 'A workflow with this name already exists. Choose a different name.', variant: 'destructive' });
    } else {
      toast({ title: 'Save failed', description: result.message || 'Could not save workflow.', variant: 'destructive' });
    }
  }, [saveWorkflow, workflowName, toast]);

  // Auto-save with 30s debounce (only when no validation errors)
  const autoSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (isDirty && workflowName && !hasValidationErrors) {
      if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
      autoSaveRef.current = setTimeout(() => {
        handleSave();
      }, 30000);
    }
    return () => {
      if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    };
  }, [isDirty, workflowName, hasValidationErrors, handleSave]);

  // Remote validation
  const handleValidate = useCallback(async () => {
    if (storeNodes.length === 0) {
      toast({ title: 'Empty graph', description: 'Add nodes before validating.', variant: 'destructive' });
      return;
    }
    setIsValidating(true);
    try {
      await validateGraphRemote();
      // Read fresh state after the async validation resolves — the closure's
      // hasValidationErrors is stale (captured before the store updated).
      const freshIssues = useWorkflowStore.getState().validationIssues;
      const freshHasErrors = freshIssues.some((i) => i.severity === 'error');
      toast({ title: 'Validation complete', description: freshHasErrors ? 'Fix errors before building.' : 'Graph is valid.' });
    } finally {
      setIsValidating(false);
    }
  }, [validateGraphRemote, storeNodes.length, toast]);

  // Load sample flow (from dropdown) - uses graph data passed from WorkflowToolbar
  const handleLoadSample = useCallback(async (sampleKey: string, graphData?: { nodes: any[]; edges: any[] }) => {
    if (sampleKey === 'empty') {
      const clearState = () => {
        useWorkflowStore.setState({
          nodes: [],
          edges: [],
          isDirty: true,
          selectedNodeId: null,
          // Clear template metadata
          workflowId: null,
          workflowName: '',
          workflowDescription: '',
          deployedDagId: null,
          // Clear validation and save state
          validationIssues: [],
          saveStatus: 'idle',
          // Clear undo/redo history
          undoStack: [],
          redoStack: [],
        });
        toast({ title: 'Canvas cleared', description: 'Empty graph ready.' });
      };

      if (storeNodes.length > 0) {
        setConfirmDialog({
          title: 'Clear canvas',
          description: 'Clear canvas and start with an empty graph? This cannot be undone.',
          onConfirm: clearState,
        });
        return;
      }
      clearState();
      return;
    }

    // Use graph data passed from parent (fetched with list API)
    if (!graphData) {
      toast({ title: 'Error', description: 'Sample flow graph data not available.', variant: 'destructive' });
      return;
    }

    const doLoad = () => {
      useWorkflowStore.setState({
        nodes: graphData.nodes || [],
        edges: graphData.edges || [],
        workflowName: workflowName || sampleKey,
        workflowDescription: workflowDescription || '',
        isDirty: true,
        selectedNodeId: null,
        // Clear template ID since this is a new unsaved workflow based on sample
        workflowId: null,
        deployedDagId: null,
        // Clear validation and save state
        validationIssues: [],
        saveStatus: 'idle',
        // Clear undo/redo history
        undoStack: [],
        redoStack: [],
      });
      toast({ title: 'Sample flow loaded', description: `${sampleKey} loaded onto canvas.` });
    };

    if (storeNodes.length > 0) {
      setConfirmDialog({
        title: 'Load sample flow',
        description: `Load "${sampleKey}"? This will replace your current graph.`,
        onConfirm: doLoad,
      });
      return;
    }
    doLoad();
  }, [storeNodes.length, workflowName, workflowDescription, toast]);

  // Auto layout and then fit view
  const handleAutoLayoutWithFit = useCallback(() => {
    autoLayoutStore();
    setTimeout(() => scheduleFitView(400, 0.15), 80);
  }, [autoLayoutStore, scheduleFitView]);

  // Clear canvas
  const handleClearCanvas = useCallback(() => {
    if (storeNodes.length === 0) return;
    setConfirmDialog({
      title: 'Clear canvas',
      description: 'Remove all nodes and edges from the canvas? This cannot be undone.',
      onConfirm: () => {
        useWorkflowStore.setState({
          nodes: [],
          edges: [],
          isDirty: true,
          selectedNodeId: null,
          // Clear template metadata
          workflowId: null,
          deployedDagId: null,
          // Clear validation and save state
          validationIssues: [],
          saveStatus: 'idle',
          // Clear undo/redo history
          undoStack: [],
          redoStack: [],
        });
        toast({ title: 'Canvas cleared', description: 'All nodes and edges removed.' });
      },
    });
  }, [storeNodes.length, toast]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        removeNodeAction(selectedNodeId);
      }
      if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if (e.ctrlKey && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
      if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        if (workflowName && isDirty && !hasValidationErrors) handleSave();
      }
      if (e.key === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
      if (e.key === 'Escape') {
        setCommandPaletteOpen(false);
        if (isFullscreen) setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedNodeId, removeNodeAction, undo, redo, workflowName, isDirty, hasValidationErrors, handleSave, isFullscreen]);

  // Native browser fullscreen toggle
  const handleFullscreenToggle = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => setIsFullscreen(false));
    } else {
      document.documentElement.requestFullscreen().catch(() => setIsFullscreen(true));
    }
  }, []);

  // Sync isFullscreen state with browser fullscreen changes (ESC key exit, etc.)
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);


  // Connection handler
  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const result = canConnect(connection.source, connection.target);
      if (!result.valid) {
        toast({ title: 'Invalid connection', description: result.reason, variant: 'destructive' });
        return;
      }
      addEdgeAction(
        connection.source,
        connection.sourceHandle || 'out',
        connection.target,
        connection.targetHandle || 'in'
      );
    },
    [canConnect, addEdgeAction, toast]
  );

  // Validate connection preview
  const isValidConnection = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return false;
      return canConnect(connection.source, connection.target).valid;
    },
    [canConnect]
  );

  // Drop handler for dragging nodes from palette
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const data = event.dataTransfer.getData('application/workflow-node');
      if (!data || !rfInstance || !reactFlowWrapper.current) return;

      const { type_key } = JSON.parse(data);
      const position = rfInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      addNodeAction(type_key, position);
    },
    [rfInstance, addNodeAction]
  );

  // Node click → select for config panel
  const onNodeClick = useCallback(
    (_: any, node: Node) => {
      setSelectedNode(node.id);
      setActivePanelSection(null);
      setPanelVisibility('properties', true);
    },
    [setSelectedNode, setActivePanelSection, setPanelVisibility]
  );

  // Canvas click → deselect
  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
    setActivePanelSection(null);
  }, [setSelectedNode, setActivePanelSection]);

  // Right-click on node → context menu
  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      setContextMenu({ nodeId: node.id, x: event.clientX, y: event.clientY });
      setSelectedNode(node.id);
    },
    [setSelectedNode]
  );

  // Node drag stop → update position in store
  const onNodeDragStop = useCallback(
    (_: any, node: Node) => {
      updateNodePosition(node.id, node.position);
    },
    [updateNodePosition]
  );

  // Edge delete
  const onEdgesDelete = useCallback(
    (deletedEdges: Edge[]) => {
      deletedEdges.forEach((e) => removeEdgeAction(e.id));
    },
    [removeEdgeAction]
  );

  // Go-to-node (from validation bar)
  const handleGoToNode = useCallback(
    (nodeId: string) => {
      const node = storeNodes.find((n) => n.id === nodeId);
      if (node?.position && rfInstance) {
        rfInstance.setCenter(node.position.x + 110, node.position.y + 40, { zoom: 1.2, duration: 500 });
        setSelectedNode(nodeId);
        setPanelVisibility('properties', true);
      }
    },
    [storeNodes, rfInstance, setSelectedNode, setPanelVisibility]
  );

  // Focus node (from Quick Run - centers canvas but doesn't select)
  const handleFocusNode = useCallback(
    (nodeId: string) => {
      const node = storeNodes.find((n) => n.id === nodeId);
      if (node?.position && rfInstance) {
        rfInstance.setCenter(node.position.x + 110, node.position.y + 40, { zoom: 1.2, duration: 500 });
        setSelectedNode(nodeId);
      }
    },
    [storeNodes, rfInstance, setSelectedNode]
  );

  // Open a node's Run tab (from Quick Run "Open in Run tab →"): reveal the
  // properties panel, select the node, focus it, and switch to its Run tab.
  const openNodeInRunTab = useWorkflowStore((s) => s.openNodeInRunTab);
  const handleOpenInRunTab = useCallback(
    (nodeId: string) => {
      setPanelVisibility('properties', true);
      openNodeInRunTab(nodeId);
      const node = storeNodes.find((n) => n.id === nodeId);
      if (node?.position && rfInstance) {
        rfInstance.setCenter(node.position.x + 110, node.position.y + 40, { zoom: 1.2, duration: 500 });
      }
    },
    [storeNodes, rfInstance, setPanelVisibility, openNodeInRunTab]
  );

  // Status pill logic
  const statusPill = useMemo(() => {
    if (saveStatus === 'saving') return { label: 'Saving…', variant: 'saving' as const };
    if (saveStatus === 'saved' && !isDirty) return { label: 'Saved', variant: 'saved' as const };
    if (saveStatus === 'error') return { label: 'Save Error', variant: 'error' as const };
    if (hasValidationErrors) return { label: `${validationIssues.filter(i => i.severity === 'error').length} Errors`, variant: 'error' as const };
    if (hasValidationWarnings) return { label: `${validationIssues.filter(i => i.severity === 'warning').length} Warnings`, variant: 'warning' as const };
    if (isDirty) return { label: 'Unsaved', variant: 'unsaved' as const };
    if (storeNodes.length === 0) return { label: 'Empty', variant: 'idle' as const };
    return { label: 'Ready', variant: 'valid' as const };
  }, [saveStatus, isDirty, hasValidationErrors, hasValidationWarnings, validationIssues, storeNodes.length]);

  const statusPillClass: Record<string, string> = {
    saving:  'bg-blue-50 text-blue-700 border-blue-200',
    saved:   'bg-emerald-50 text-emerald-700 border-emerald-200',
    error:   'bg-red-50 text-red-700 border-red-200',
    warning: 'bg-amber-50 text-amber-700 border-amber-200',
    unsaved: 'bg-orange-50 text-orange-700 border-orange-200',
    idle:    'bg-muted text-muted-foreground border-border',
    valid:   'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  const statusPillIcon = {
    saving:  <Loader2 className="w-3 h-3 animate-spin" />,
    saved:   <CheckCircle2 className="w-3 h-3" />,
    error:   <AlertCircle className="w-3 h-3" />,
    warning: <AlertCircle className="w-3 h-3" />,
    unsaved: <Circle className="w-3 h-3 fill-current" />,
    idle:    <Circle className="w-3 h-3" />,
    valid:   <CheckCircle2 className="w-3 h-3" />,
  };

  return (
    <div className={`workflow-designer-shell h-full flex flex-col overflow-hidden bg-background ${isFullscreen ? 'fixed inset-0 z-50' : ''}`}>

      {/* ── Row 1: Primary Header Bar ─────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2 bg-card border-b border-border z-10 gap-3 shrink-0">
        {/* Left: Back + Brand logo/heading */}
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (isDirty) {
                setConfirmDialog({
                  title: 'Unsaved changes',
                  description: 'You have unsaved changes. Leave anyway and discard them?',
                  onConfirm: () => setLocation('/workflow-designer'),
                });
              } else {
                setLocation('/workflow-designer');
              }
            }}
            className="gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Button>

          {/* TCS AI Context Builder branding */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-8 h-8 bg-sidebar-primary flex items-center justify-center shadow-sm shrink-0"
              style={{ borderRadius: '10px' }}
            >
              <IconAgent className="h-5 w-5 text-sidebar-primary-foreground" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <h1 className="text-base font-bold text-foreground leading-tight truncate">
                TCS AI Context Builder - Workflow Designer
              </h1>
              <p className="text-xs text-muted-foreground leading-tight truncate hidden lg:block">
                {BRAND.tagline}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Undo/Redo + Save + Build */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="icon"
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            className="h-7 w-7"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            className="h-7 w-7"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </Button>

          <Separator orientation="vertical" className="h-5 mx-0.5" />

          <Button
            variant="outline"
            size="sm"
            onClick={handleSave}
            disabled={!workflowName || !isDirty || hasValidationErrors}
            className="gap-1.5 h-7"
            title={hasValidationErrors ? 'Fix validation errors before saving' : !isDirty ? 'No unsaved changes' : undefined}
          >
            <Save className="w-3.5 h-3.5" />
            {workflowId ? 'Update' : 'Save'}
          </Button>
          <Button
            size="sm"
            onClick={() => setBuildWizardOpen(true)}
            disabled={isDirty || hasValidationErrors || !workflowName || !registryLoaded || !remoteValidationPassed}
            className="gap-1.5 h-7"
            title={!registryLoaded ? 'Loading node registry…' : isDirty ? 'Save your workflow before building' : hasValidationErrors ? 'Fix validation errors first' : !remoteValidationPassed ? 'Click Validate first' : undefined}
          >
            <Rocket className="w-3.5 h-3.5" /> Build Pipeline
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCommandPaletteOpen(true)}
            title="Command Palette (Ctrl/⌘ + K)"
            className="h-7 gap-1.5 px-2 text-muted-foreground"
          >
            <Command className="w-3.5 h-3.5" />
            <kbd className="hidden sm:inline text-[10px] font-mono border border-border rounded px-1 py-0.5 leading-none bg-muted/60">⌘K</kbd>
          </Button>
        </div>
      </div>

      {/* ── Row 2: Toolbar (with workflow name/description + status) ────── */}
      <WorkflowToolbar
        onValidate={handleValidate}
        onLoadSample={handleLoadSample}
        onFullscreen={handleFullscreenToggle}
        onClearCanvas={handleClearCanvas}
        onAutoLayout={handleAutoLayoutWithFit}
        isValidating={isValidating}
        isFullscreen={isFullscreen}
        metaSlot={
          <div className="flex flex-1 min-w-0 items-center gap-2">
            {/* Name input — grows to fill available space */}
            <div className="flex flex-1 min-w-0 items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground shrink-0 hidden md:inline">Name</span>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex flex-1 min-w-0">
                      <Input
                        type="text"
                        value={workflowName}
                        onChange={(e) => setWorkflowMeta(e.target.value, workflowDescription)}
                        placeholder="Workflow name..."
                        className="h-7 text-xs font-semibold w-full min-w-[8rem] border-border/60 bg-background/80 px-2.5 rounded-md placeholder:text-muted-foreground/50"
                      />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" sideOffset={6} className="p-0 overflow-hidden border border-indigo-400/30 shadow-xl bg-transparent max-w-[280px] z-[9999]">
                    <div className="bg-indigo-600 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-white shrink-0" />
                        <span className="text-xs font-bold text-white">
                          {workflowName ? workflowName : <span className="italic opacity-70">Enter workflow name...</span>}
                        </span>
                      </div>
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>

            {/* Description input — grows to fill available space */}
            <div className="hidden sm:flex flex-1 min-w-0 items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground shrink-0 hidden md:inline">Description</span>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex flex-1 min-w-0">
                      <Input
                        type="text"
                        value={workflowDescription}
                        onChange={(e) => setWorkflowMeta(workflowName, e.target.value)}
                        placeholder="Optional description..."
                        className="h-7 text-xs w-full min-w-[8rem] border-border/60 bg-background/80 px-2.5 rounded-md placeholder:text-muted-foreground/50"
                      />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" sideOffset={6} className="p-0 overflow-hidden border border-indigo-400/30 shadow-xl bg-transparent max-w-[280px] z-[9999]">
                    <div className="bg-indigo-600 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-white shrink-0" />
                        <span className="text-xs text-white">
                          {workflowDescription ? workflowDescription : <span className="italic opacity-70">Enter description...</span>}
                        </span>
                      </div>
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>

            {/* Status pill */}
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium shrink-0 ${statusPillClass[statusPill.variant]}`}>
              {statusPillIcon[statusPill.variant]}
              {statusPill.label}
            </div>

            {workflowId && (
              <Badge variant="outline" className="text-[10px] h-5 px-1.5 shrink-0 hidden sm:flex">
                ID {workflowId}
              </Badge>
            )}
          </div>
        }
      />

      {/* ── Build Status Banner ──────────────────────────────────────────── */}
      {buildStatus && (
        <div className={`shrink-0 flex items-center justify-between px-4 py-2 text-xs font-medium border-b ${
          buildStatus.status === 'building' ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300' :
          buildStatus.status === 'success'  ? 'bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800 text-green-700 dark:text-green-400' :
                                              'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
        }`}>
          <div className="flex items-center gap-2 min-w-0">
            {buildStatus.status === 'building' && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
            {buildStatus.status === 'success'  && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            {buildStatus.status === 'failed'   && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">
              {buildStatus.status === 'building' && `Building "${buildStatus.workflowName}" — registering with Airflow…`}
              {buildStatus.status === 'success'  && `Pipeline "${buildStatus.workflowName}" built — registering with Airflow`}
              {buildStatus.status === 'failed'   && `Pipeline "${buildStatus.workflowName}" build failed`}
            </span>

            {/* Details on hover — keeps the banner short; full info (DAG / message) in the tooltip */}
            {(buildStatus.dagId || buildStatus.message) && (
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button className="shrink-0 opacity-70 hover:opacity-100 transition-opacity" aria-label="Build details">
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" sideOffset={6} className="max-w-[340px] p-3 space-y-1">
                    <p className="text-xs font-semibold">{buildStatus.workflowName}</p>
                    {buildStatus.dagId && (
                      <p className="text-[11px] font-mono break-all">DAG: {buildStatus.dagId}</p>
                    )}
                    {buildStatus.status === 'success' && (
                      <p className="text-[11px]">Registering with Airflow…</p>
                    )}
                    {buildStatus.message && (
                      <p className="text-[11px] break-words">{buildStatus.message}</p>
                    )}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
          {buildStatus.status !== 'building' && (
            <button onClick={() => setBuildStatus(null)} className="opacity-60 hover:opacity-100 ml-4 transition-opacity" aria-label="Dismiss">×</button>
          )}
        </div>
      )}

      {/* ── Work region: Palette | (Canvas + Quick Run Console) | Properties
           IDE-style layout: the palette and properties panels are FULL-HEIGHT
           sidebars; only the center column stacks canvas over the console.
           Opening the console shrinks the canvas, never the side panels, so
           the Run tab stays fully usable. Every section scrolls internally. */}
      <div ref={workRegionRef} className="flex-1 min-h-0 relative flex gap-3 p-3">

        {/* Left: Node Palette (collapsible) */}
        {paletteVisible && (
          <div className="shrink-0 animate-in slide-in-from-left duration-200 rounded-lg overflow-hidden border border-border bg-card shadow-sm">
            <NodePalette />
          </div>
        )}

        {/* Palette toggle button (when collapsed) */}
        {!paletteVisible && (
          <Tooltip delayDuration={200}>
            <TooltipTrigger asChild>
              <button
                onClick={() => setPanelVisibility('palette', true)}
                className="absolute left-3 top-3 z-20 bg-card border border-border rounded-lg shadow-md p-2 hover:bg-accent transition-colors"
                aria-label="Show Node Palette"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={6} className="max-w-[220px]">
              <p className="text-xs font-semibold">Show Node Palette</p>
              <p className="text-xs text-muted-foreground">Browse node types and drag them onto the canvas to build your pipeline.</p>
            </TooltipContent>
          </Tooltip>
        )}

        {/* Center column: Canvas stacked over the Quick Run Console */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">

        {/* Canvas */}
        <div ref={reactFlowWrapper} className="flex-1 relative min-h-[180px] rounded-lg overflow-hidden border border-border bg-card shadow-sm">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onNodeClick={onNodeClick}
            onNodeContextMenu={onNodeContextMenu}
            onPaneClick={onPaneClick}
            onNodeDragStop={onNodeDragStop}
            onEdgesDelete={onEdgesDelete}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onInit={setRfInstance}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.15, duration: 400 }}
            snapToGrid
            snapGrid={[16, 16]}
            defaultEdgeOptions={{
              type: 'customEdge',
              style: { strokeWidth: 2.5 },
              markerEnd: {
                type: MarkerType.ArrowClosed,
                width: 18,
                height: 18,
                color: '#64748B',
              },
              zIndex: 1,
            }}
            connectionLineStyle={{
              stroke: 'hsl(var(--primary))',
              strokeWidth: 2,
              strokeDasharray: '6 3',
            }}
            connectionLineType={ConnectionLineType.Bezier}
            elevateEdgesOnSelect
            selectNodesOnDrag={false}
            edgesFocusable
            edgesUpdatable
            style={{ background: 'transparent' }}
            proOptions={{ hideAttribution: true }}
          >
            {/* Canvas controls — zoom +/- and fit-view laid out in a single
                horizontal row so they never overlap. Controls' built-in
                absolute positioning is overridden to static so it flows in
                the flex container. */}
            <div className="absolute z-10 flex items-end gap-2" style={{ bottom: 20, left: 14 }}>
              <Controls
                className="!static !m-0 !bg-card !border !border-border !rounded-xl !shadow-lg overflow-hidden"
                showInteractive={false}
                showFitView={false}
              />
              <button
                className="bg-card border border-border rounded-xl shadow-lg w-8 h-8 flex items-center justify-center hover:bg-accent transition-colors"
                onClick={() => rfInstance?.fitView({ padding: 0.15, duration: 400 })}
                title="Fit to view (F)"
              >
                <Maximize className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* MiniMap */}
            {miniMapVisible && (
              <MiniMap
                style={{
                  bottom: 20,
                  right: 14,
                  borderRadius: 12,
                  border: '1px solid hsl(var(--border))',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.10)',
                  background: 'hsl(var(--card))',
                }}
                maskColor="rgba(0,0,0,0.06)"
                nodeColor={(n) => {
                  const instance = storeNodes.find((sn) => sn.id === n.id);
                  if (!instance) return 'hsl(var(--border))';
                  const NODE_ACCENT: Record<string, string> = {
                    ingest: '#3B82F6', parser: '#8B5CF6', textprocessing: '#06B6D4',
                    chunking: '#F59E0B', vectorize: '#EC4899', export: '#10B981',
                    merge_gateway: '#6366F1', decision: '#F97316',
                  };
                  const base = NODE_ACCENT[instance.type_key] || '#64748B';
                  if (!instance.profile_name && instance.type_key !== 'merge_gateway') return '#F59E0B';
                  return base;
                }}
                nodeStrokeWidth={2}
                zoomable
                pannable
              />
            )}

            {/* Background — fine dot grid */}
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.2}
              color="hsl(var(--border))"
              style={{ opacity: 0.6 }}
            />
          </ReactFlow>

          {/* Empty state overlay */}
          {storeNodes.length === 0 && (
            <CanvasEmptyState
              registryLoaded={registryLoaded}
              paletteVisible={paletteVisible}
              onShowPalette={() => setPanelVisibility('palette', true)}
            />
          )}
        </div>

        {/* ── Quick Run Console — docked under the canvas inside the center
             column so the side panels keep their full height. Always mounted
             (display:none when collapsed) so a running quick run keeps
             polling and retains its state. min-h-0 lets it shrink on short
             viewports instead of overflowing. */}
        <div className={showQuickRun ? 'min-h-0' : 'hidden'}>
          <QuickRunConsole
            open={showQuickRun}
            onToggle={() => setShowQuickRun(!showQuickRun)}
            hideToggleBar
            onNodeStatusChange={setQuickRunNodeStatuses}
            onFocusNode={handleFocusNode}
            onOpenInRunTab={handleOpenInRunTab}
          />
        </div>

        </div>{/* end center column */}

        {/* Right: Properties Panel */}
        {propertiesVisible && (
          <div
            className="bg-card border border-border rounded-lg flex flex-col overflow-hidden shrink-0 relative animate-in slide-in-from-right duration-200 shadow-sm"
            style={{ width: configPanelWidth, maxWidth: 'min(45vw, 560px)' }}
            onWheel={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) e.stopPropagation(); }}
          >
            {/* Left edge drag-resize handle */}
            <div
              className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize z-20 hover:bg-primary/30 transition-colors"
              title="Drag to resize panel"
              onMouseDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startW = configPanelWidth;
                const onMove = (me: MouseEvent) =>
                  setConfigPanelWidth(Math.max(320, Math.min(560, startW - (me.clientX - startX))));
                const onUp = () => {
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
              }}
            />

            {/* Panel header with tabs */}
            <div className="flex items-center justify-between border-b border-border bg-muted/20 shrink-0">
              <div className="flex flex-1">
                <button
                  onClick={() => setSelectedNode(null)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium transition-colors ${
                    !selectedNodeId
                      ? 'text-primary border-b-2 border-primary bg-card'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Graph
                </button>
                <button
                  onClick={() => {}}
                  disabled={!selectedNodeId}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium transition-colors ${
                    selectedNodeId
                      ? 'text-primary border-b-2 border-primary bg-card'
                      : 'text-muted-foreground/40 cursor-not-allowed'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Node
                </button>
              </div>

              {/* Close panel button */}
              <Tooltip delayDuration={200}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setPanelVisibility('properties', false)}
                    className="p-2 mr-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
                    aria-label="Collapse Properties Panel"
                  >
                    <PanelRight className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="left" sideOffset={6} className="max-w-[220px]">
                  <p className="text-xs font-semibold">Collapse Properties Panel</p>
                  <p className="text-xs text-muted-foreground">Gives the canvas more room. Reopen it anytime from the toggle at the top-right.</p>
                </TooltipContent>
              </Tooltip>
            </div>

            {/* Tab content */}
            <div className="flex-1 min-h-0 overflow-hidden">
              {selectedNodeId
                ? <ConfigPanel activeSection={activePanelSection} />
                : <GraphPropertiesPanel />
              }
            </div>
          </div>
        )}

        {/* Properties panel toggle (when collapsed) */}
        {!propertiesVisible && (
          <Tooltip delayDuration={200}>
            <TooltipTrigger asChild>
              <button
                onClick={() => setPanelVisibility('properties', true)}
                className="absolute right-3 top-3 z-20 bg-card border border-border rounded-lg shadow-md p-2 hover:bg-accent transition-colors"
                aria-label="Show Properties Panel"
              >
                <PanelRight className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={6} className="max-w-[220px]">
              <p className="text-xs font-semibold">Show Properties Panel</p>
              <p className="text-xs text-muted-foreground">View graph settings, or configure the selected node and inspect its run status.</p>
            </TooltipContent>
          </Tooltip>
        )}
      </div>{/* end work region */}

      {/* ── Bottom: Validation + Quick Run toggle ─────────────────────── */}
      <div className="z-20 shrink-0 bg-card">
        <ValidationBar
          onGoToNode={handleGoToNode}
          quickRunOpen={showQuickRun}
          onToggleQuickRun={() => setShowQuickRun(!showQuickRun)}
        />
      </div>

      {/* ── Build Wizard Modal ────────────────────────────────────────── */}
      <BuildWizard
        open={buildWizardOpen}
        onClose={() => setBuildWizardOpen(false)}
        onBuildSuccess={(dagId) => {
          useWorkflowStore.setState({ deployedDagId: dagId });
        }}
      />

      {/* ── Node Context Menu ─────────────────────────────────────────── */}
      {contextMenu && (
        <NodeContextMenu
          nodeId={contextMenu.nodeId}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onFitView={() => rfInstance?.fitView({ padding: 0.2, duration: 300 })}
          onOpenProperties={(nodeId) => setPropertiesModalNodeId(nodeId)}
        />
      )}

      {/* ── Node Properties Modal (NiFi-style) ────────────────────────── */}
      {propertiesModalNodeId && (
        <NodePropertiesModal
          nodeId={propertiesModalNodeId}
          onClose={() => setPropertiesModalNodeId(null)}
        />
      )}

      {/* ── Command Palette ───────────────────────────────────────────── */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onSave={handleSave}
        onValidate={handleValidate}
        onBuild={() => setBuildWizardOpen(true)}
        onLoadSample={() => handleLoadSample('six')}
        onGoToNode={handleGoToNode}
        onFitView={() => rfInstance?.fitView({ padding: 0.15, duration: 400 })}
        onToggleFullscreen={handleFullscreenToggle}
        isFullscreen={isFullscreen}
        onClearCanvas={handleClearCanvas}
      />

      {/* ── Confirmation Dialog ───────────────────────────────────────── */}
      <AlertDialog open={!!confirmDialog} onOpenChange={(open) => { if (!open) setConfirmDialog(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDialog?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDialog?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDialog(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirmDialog?.onConfirm();
                setConfirmDialog(null);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
