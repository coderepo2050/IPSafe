import { create } from 'zustand';
import type {
  NodeTypeInfo,
  WorkflowNodeInstance,
  WorkflowEdge,
  ValidationIssue,
  WorkflowGraph,
  WorkflowDesign,
} from './types';
import { workflowApi } from './workflowApi';
import type { QuickRunStatusResponse, ConfigTabId } from './quickRunTypes';

// Build history entry
export interface BuildHistoryEntry {
  id: string;
  workflowName: string;
  status: 'building' | 'success' | 'failed' | 'cancelled';
  startedAt: string;
  completedAt?: string;
  dagId?: string;
  message?: string;
}

// Command for undo/redo
type Command =
  | { type: 'ADD_NODE'; node: WorkflowNodeInstance }
  | { type: 'REMOVE_NODE'; node: WorkflowNodeInstance; removedEdges: WorkflowEdge[] }
  | { type: 'ADD_EDGE'; edge: WorkflowEdge }
  | { type: 'REMOVE_EDGE'; edge: WorkflowEdge }
  | { type: 'MOVE_NODE'; nodeId: string; from: { x: number; y: number }; to: { x: number; y: number } }
  | { type: 'UPDATE_CONFIG'; nodeId: string; before: Partial<WorkflowNodeInstance>; after: Partial<WorkflowNodeInstance> };

export interface PipelineVariable {
  name: string;
  type: 'string' | 'integer' | 'float' | 'boolean' | 'date' | 'datetime' | 'list' | 'json';
  default_value?: string;
  description?: string;
  required?: boolean;
  is_secret?: boolean;
  /** Variable scope: 'run' = once per pipeline run, 'entity' = per-document/entity */
  scope?: 'run' | 'entity';
  /** System variables cannot have scope changed */
  is_system?: boolean;
}

export interface WorkflowSettings {
  apiUrl?: string;
  schedule?: string;
  startDateTime?: string;
  endDateTime?: string;
  maxActiveRuns?: number;
  quarantineFailedEntities?: boolean;
}

interface WorkflowDesignerStore {
  // Graph state
  nodes: WorkflowNodeInstance[];
  edges: WorkflowEdge[];

  // UI state
  selectedNodeId: string | null;
  validationIssues: ValidationIssue[];
  /** True only after the Validate button ran server validation with no errors.
   *  Reset by any graph change. Gates the Quick Run button. */
  remoteValidationPassed: boolean;
  isDirty: boolean;
  isSaving: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';

  // Panel visibility
  paletteVisible: boolean;
  propertiesVisible: boolean;
  miniMapVisible: boolean;
  /** Whether the Quick Run console is open. Stored in the global store so it
   *  survives ProtectedRoute remounts (which reset local React state). */
  showQuickRunConsole: boolean;

  // Workflow metadata
  workflowName: string;
  workflowDescription: string;
  workflowId: number | null;
  deployedDagId: string | null;

  // Workflow settings (extended)
  apiUrl: string;
  schedule: string;
  startDateTime: string;
  endDateTime: string;
  maxActiveRuns: number;
  quarantineFailedEntities: boolean;
  pipelineVariables: PipelineVariable[];

  // Registry data
  nodeTypeRegistry: NodeTypeInfo[];
  registryLoaded: boolean;

  // ── Quick Run live state (shared between console + per-node Run tab) ──────
  /** Full status of the currently-selected quick run (with per-step trace). */
  quickRunDetail: QuickRunStatusResponse | null;
  /** When set, ConfigPanel switches the selected node to this tab (e.g. 'run'). */
  requestedConfigTab: ConfigTabId | null;

  // Undo/Redo
  undoStack: Command[];
  redoStack: Command[];

  // Actions
  setNodes: (nodes: WorkflowNodeInstance[]) => void;
  setEdges: (edges: WorkflowEdge[]) => void;
  addNode: (typeKey: string, position: { x: number; y: number }) => void;
  removeNode: (nodeId: string) => void;
  updateNodeConfig: (nodeId: string, changes: Partial<WorkflowNodeInstance>) => void;
  updateNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  addEdge: (source: string, sourcePort: string, target: string, targetPort: string) => void;
  removeEdge: (edgeId: string) => void;
  updateEdge: (edgeId: string, patch: Partial<WorkflowEdge>) => void;
  setSelectedNode: (nodeId: string | null) => void;
  setQuickRunDetail: (detail: QuickRunStatusResponse | null) => void;
  setRequestedConfigTab: (tab: ConfigTabId | null) => void;
  /** Select a node and jump straight to its Run tab (used by "Open in Run tab"). */
  openNodeInRunTab: (nodeId: string) => void;
  setWorkflowMeta: (name: string, description: string) => void;
  setWorkflowSettings: (settings: WorkflowSettings) => void;
  setPipelineVariables: (vars: PipelineVariable[]) => void;
  setPanelVisibility: (panel: 'palette' | 'properties' | 'minimap', visible: boolean) => void;
  setShowQuickRunConsole: (visible: boolean) => void;
  autoLayout: () => void;

  // Registry
  loadNodeTypes: () => Promise<unknown>;

  // Validation
  validateGraphLocal: () => ValidationIssue[];
  validateGraphRemote: () => Promise<unknown>;

  // Persistence
  saveWorkflow: () => Promise<{ success: boolean; conflict?: boolean; message?: string } | undefined>;
  loadWorkflow: (name: string) => Promise<void>;
  loadDesign: (design: WorkflowDesign) => void;
  resetDesigner: () => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;

  // Build status (shared across pages)
  buildStatus: { workflowName: string; status: 'building' | 'success' | 'failed'; message?: string; dagId?: string } | null;
  setBuildStatus: (status: WorkflowDesignerStore['buildStatus']) => void;

  // Build history (persists across pages)
  buildHistory: BuildHistoryEntry[];
  pushBuildHistory: (entry: BuildHistoryEntry) => void;
  updateBuildHistory: (id: string, patch: Partial<BuildHistoryEntry>) => void;
  clearBuildHistory: () => void;

  // Helpers
  getNodeType: (typeKey: string) => NodeTypeInfo | undefined;
  canConnect: (sourceId: string, targetId: string) => { valid: boolean; reason?: string };
  getGraphJson: () => WorkflowGraph & { max_active_runs: number; quarantine_failed_entities: boolean; variables: PipelineVariable[] };
}

// ─── Node Types Cache (localStorage, 5-min TTL) ───────────────────────────
const NODE_TYPES_CACHE_KEY = 'contextcraft.nodeTypes.v2';
const NODE_TYPES_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface NodeTypesCache {
  stamp: string;
  nodeTypes: import('./types').NodeTypeInfo[];
  at: number;
}

let _nodeTypesInflight: Promise<import('./types').NodeTypesResponse> | null = null;

function getNodeTypesFromCache(): import('./types').NodeTypeInfo[] | null {
  try {
    const raw = localStorage.getItem(NODE_TYPES_CACHE_KEY);
    if (!raw) return null;
    const parsed: NodeTypesCache = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.nodeTypes)) return null;
    if (Date.now() - parsed.at > NODE_TYPES_CACHE_TTL_MS) {
      localStorage.removeItem(NODE_TYPES_CACHE_KEY);
      return null;
    }
    return parsed.nodeTypes;
  } catch {
    return null;
  }
}

function setNodeTypesCache(nodeTypes: import('./types').NodeTypeInfo[]): void {
  try {
    const entry: NodeTypesCache = {
      stamp: new Date().toISOString(),
      nodeTypes,
      at: Date.now(),
    };
    localStorage.setItem(NODE_TYPES_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // localStorage may be full or unavailable — ignore
  }
}

// ─── Build History / Status Cache (localStorage, 1-day TTL) ─────────────────
const BUILD_HISTORY_KEY = 'contextcraft.buildHistory.v1';
const BUILD_STATUS_KEY = 'contextcraft.buildStatus.v1';
const BUILD_TTL_MS = 24 * 60 * 60 * 1000; // 1 day

type BuildStatusValue = { workflowName: string; status: 'building' | 'success' | 'failed'; message?: string; dagId?: string } | null;

function loadBuildHistory(): BuildHistoryEntry[] {
  try {
    const raw = localStorage.getItem(BUILD_HISTORY_KEY);
    if (!raw) return [];
    const parsed: { entries: BuildHistoryEntry[]; savedAt: number } = JSON.parse(raw);
    if (!parsed?.entries || Date.now() - parsed.savedAt > BUILD_TTL_MS) {
      localStorage.removeItem(BUILD_HISTORY_KEY);
      return [];
    }
    const cutoff = Date.now() - BUILD_TTL_MS;
    return parsed.entries.filter((e) => new Date(e.startedAt).getTime() > cutoff);
  } catch {
    return [];
  }
}

function saveBuildHistory(entries: BuildHistoryEntry[]): void {
  try {
    localStorage.setItem(BUILD_HISTORY_KEY, JSON.stringify({ entries, savedAt: Date.now() }));
  } catch { /* ignore */ }
}

function loadBuildStatus(): BuildStatusValue {
  try {
    const raw = localStorage.getItem(BUILD_STATUS_KEY);
    if (!raw) return null;
    const parsed: { status: BuildStatusValue; savedAt: number } = JSON.parse(raw);
    if (!parsed?.status || Date.now() - parsed.savedAt > BUILD_TTL_MS) {
      localStorage.removeItem(BUILD_STATUS_KEY);
      return null;
    }
    // Don't restore a stale 'building' status — the build is no longer running
    if (parsed.status.status === 'building') return null;
    return parsed.status;
  } catch {
    return null;
  }
}

function saveBuildStatus(status: BuildStatusValue): void {
  try {
    if (status === null) {
      localStorage.removeItem(BUILD_STATUS_KEY);
    } else {
      localStorage.setItem(BUILD_STATUS_KEY, JSON.stringify({ status, savedAt: Date.now() }));
    }
  } catch { /* ignore */ }
}

function generateNodeId(): string {
  const hex = Array.from({ length: 8 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  return `node_${hex}`;
}

function generateEdgeId(): string {
  const hex = Array.from({ length: 8 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  return `edge_${hex}`;
}

function generateStepName(typeKey: string, existingNames: string[]): string {
  let counter = 1;
  let name = `${typeKey}_step_${counter}`;
  while (existingNames.includes(name)) {
    counter++;
    name = `${typeKey}_step_${counter}`;
  }
  return name;
}

const MERGE_SETTING_KEYS = ['merge_mode', 'merge_strategy', 'merge_keys'] as const;

function normalizeMergeNodeSettings(
  node: WorkflowNodeInstance,
  defaultMergeMode = false,
): WorkflowNodeInstance {
  const normalizedNode = { ...node };
  const inlineConfig = { ...(node.inline_config || {}) };
  const hasLegacySettings = MERGE_SETTING_KEYS.some((key) => node[key] !== undefined);

  if (node.inline_config || hasLegacySettings || defaultMergeMode) {
    normalizedNode.inline_config = inlineConfig;
  }

  for (const key of MERGE_SETTING_KEYS) {
    if (inlineConfig[key] === undefined && node[key] !== undefined) {
      inlineConfig[key] = node[key];
    }
    delete normalizedNode[key];
  }

  if (defaultMergeMode && !inlineConfig.merge_mode) {
    inlineConfig.merge_mode = 'all_success';
  }

  return normalizedNode;
}

// Cycle detection: would adding edge (sourceId -> targetId) create a cycle?
function wouldCreateCycle(sourceId: string, targetId: string, edges: WorkflowEdge[]): boolean {
  const visited = new Set<string>();
  const queue = [targetId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === sourceId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    edges.filter((e) => e.source === current).forEach((e) => queue.push(e.target));
  }
  return false;
}

// Topological sort check (returns true if graph has no cycle)
function hasNoCycles(nodes: WorkflowNodeInstance[], edges: WorkflowEdge[]): boolean {
  const inDegree = new Map<string, number>();
  nodes.forEach((n) => inDegree.set(n.id, 0));
  edges.forEach((e) => {
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
  });
  const queue: string[] = [];
  inDegree.forEach((d, id) => { if (d === 0) queue.push(id); });
  let count = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    count++;
    edges
      .filter((e) => e.source === current)
      .forEach((e) => {
        const deg = (inDegree.get(e.target) || 1) - 1;
        inDegree.set(e.target, deg);
        if (deg === 0) queue.push(e.target);
      });
  }
  return count === nodes.length;
}

const BRANCH_REJOIN_WARNING_RULE = 'merge_all_success_branch_rejoin';

function getBranchRejoinWarnings(
  nodes: WorkflowNodeInstance[],
  edges: WorkflowEdge[],
  nodeTypeRegistry: NodeTypeInfo[],
): ValidationIssue[] {
  const outgoingByNode = new Map<string, WorkflowEdge[]>();
  for (const edge of edges) {
    const outgoing = outgoingByNode.get(edge.source) || [];
    outgoing.push(edge);
    outgoingByNode.set(edge.source, outgoing);
  }

  const branchNodes = nodes.filter((node) => {
    const semantic = nodeTypeRegistry.find((type) => type.type_key === node.type_key)?.node_semantic;
    return semantic === 'decision'
      || semantic === 'switch'
      || node.type_key === 'decision'
      || node.type_key === 'parser_router'
      || node.type_key === 'switch'
      || node.type_key === 'classification';
  });

  const reachesJoinInput = (startNodeId: string, joinNodeId: string, inputSources: Set<string>): boolean => {
    if (startNodeId === joinNodeId) return true;

    const visited = new Set<string>();
    const queue = [startNodeId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === joinNodeId || visited.has(current)) continue;
      if (inputSources.has(current)) return true;
      visited.add(current);
      for (const edge of outgoingByNode.get(current) || []) {
        queue.push(edge.target);
      }
    }
    return false;
  };

  const warnings: ValidationIssue[] = [];
  for (const join of nodes) {
    const incoming = edges.filter((edge) => edge.target === join.id);
    if (incoming.length < 2 || join.inline_config?.merge_mode !== 'all_success') continue;

    const inputSources = new Set(incoming.map((edge) => edge.source));
    const rejoinsBranches = branchNodes.some((branchNode) => {
      const branchEdges = outgoingByNode.get(branchNode.id) || [];
      const branchKeys = new Set(branchEdges.map((edge) => edge.source_port || edge.branch || edge.target));
      const branchKeysArray = Array.from(branchKeys);
      let reachingBranches = 0;

      for (let branchIndex = 0; branchIndex < branchKeysArray.length; branchIndex += 1) {
        const branchKey = branchKeysArray[branchIndex];
        const branchReachesJoin = branchEdges
          .filter((edge) => (edge.source_port || edge.branch || edge.target) === branchKey)
          .some((edge) => reachesJoinInput(edge.target, join.id, inputSources));
        if (branchReachesJoin) reachingBranches += 1;
        if (reachingBranches > 1) return true;
      }

      return false;
    });

    if (rejoinsBranches) {
      warnings.push({
        node_id: join.id,
        edge_id: null,
        severity: 'warning',
        rule_key: BRANCH_REJOIN_WARNING_RULE,
        message: `Node "${join.step_name}" rejoins Decision or Switch branches with all_success. A skipped branch will skip this node and downstream steps; consider none_failed_min_one_success.`,
      });
    }
  }

  return warnings;
}

// Simple topological-sort based auto-layout (horizontal DAG layout)
function computeAutoLayout(
  nodes: WorkflowNodeInstance[],
  edges: WorkflowEdge[]
): WorkflowNodeInstance[] {
  if (nodes.length === 0) return nodes;

  // Build adjacency & in-degree maps
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  nodes.forEach((n) => { adj.set(n.id, []); inDegree.set(n.id, 0); });
  edges.forEach((e) => {
    adj.get(e.source)?.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  });

  // BFS level assignment
  const levels = new Map<string, number>();
  const queue: string[] = [];
  nodes.forEach((n) => { if ((inDegree.get(n.id) ?? 0) === 0) queue.push(n.id); });
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLevel = levels.get(cur) ?? 0;
    (adj.get(cur) ?? []).forEach((next) => {
      const nextLevel = Math.max(levels.get(next) ?? 0, curLevel + 1);
      levels.set(next, nextLevel);
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    });
  }

  // Group nodes by level
  const byLevel = new Map<number, string[]>();
  nodes.forEach((n) => {
    const lvl = levels.get(n.id) ?? 0;
    const list = byLevel.get(lvl) ?? [];
    list.push(n.id);
    byLevel.set(lvl, list);
  });

  const NODE_W = 240;   // approximate node card width
  const NODE_H = 160;   // approximate node card height
  const H_GAP = 120;    // horizontal gap between nodes
  const V_GAP = 60;     // vertical gap between nodes in same column
  const COL_WIDTH = NODE_W + H_GAP;   // 360px per column
  const ROW_HEIGHT = NODE_H + V_GAP;  // 220px per row
  const ORIGIN_X = 80;
  const ORIGIN_Y = 80;

  // Center each column's stack vertically
  const maxColSize = Math.max(...Array.from(byLevel.values()).map((c) => c.length));

  return nodes.map((n) => {
    const lvl = levels.get(n.id) ?? 0;
    const col = byLevel.get(lvl) ?? [n.id];
    const rowIdx = col.indexOf(n.id);
    const colHeight = col.length * ROW_HEIGHT - V_GAP;
    const topOffset = ((maxColSize * ROW_HEIGHT - V_GAP) - colHeight) / 2;
    const x = lvl * COL_WIDTH + ORIGIN_X;
    const y = topOffset + rowIdx * ROW_HEIGHT + ORIGIN_Y;
    return { ...n, position: { x, y } };
  });
}

export const useWorkflowStore = create<WorkflowDesignerStore>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNodeId: null,
  validationIssues: [],
  remoteValidationPassed: false,
  isDirty: false,
  isSaving: false,
  saveStatus: 'idle',

  // Quick Run live state
  quickRunDetail: null,
  requestedConfigTab: null,

  // Panel visibility defaults
  paletteVisible: true,
  propertiesVisible: false,
  miniMapVisible: false,
  showQuickRunConsole: false,

  workflowName: '',
  workflowDescription: '',
  workflowId: null,
  deployedDagId: null,

  // Extended settings
  apiUrl: '/api',
  schedule: '',
  startDateTime: '',
  endDateTime: '',
  maxActiveRuns: 1,
  quarantineFailedEntities: false,
  pipelineVariables: [],

  nodeTypeRegistry: [],
  registryLoaded: false,
  undoStack: [],
  redoStack: [],
  buildStatus: loadBuildStatus(),
  setBuildStatus: (buildStatus) => { set({ buildStatus }); saveBuildStatus(buildStatus); },
  buildHistory: loadBuildHistory(),
  pushBuildHistory: (entry) => set((s) => {
    const buildHistory = [entry, ...s.buildHistory].slice(0, 50);
    saveBuildHistory(buildHistory);
    return { buildHistory };
  }),
  updateBuildHistory: (id, patch) => set((s) => {
    const buildHistory = s.buildHistory.map((e) => e.id === id ? { ...e, ...patch } : e);
    saveBuildHistory(buildHistory);
    return { buildHistory };
  }),
  clearBuildHistory: () => { set({ buildHistory: [] }); saveBuildHistory([]); saveBuildStatus(null); },

  setNodes: (nodes) => set({ nodes, isDirty: true }),
  setEdges: (edges) => set({ edges, isDirty: true }),

  setWorkflowSettings: (settings) =>
    set((s) => ({
      apiUrl: settings.apiUrl ?? s.apiUrl,
      schedule: settings.schedule ?? s.schedule,
      startDateTime: settings.startDateTime ?? s.startDateTime,
      endDateTime: settings.endDateTime ?? s.endDateTime,
      maxActiveRuns: settings.maxActiveRuns ?? s.maxActiveRuns,
      quarantineFailedEntities: settings.quarantineFailedEntities ?? s.quarantineFailedEntities,
      isDirty: true,
    })),

  setPipelineVariables: (pipelineVariables) => set({ pipelineVariables, isDirty: true }),

  setPanelVisibility: (panel, visible) => {
    if (panel === 'palette') set({ paletteVisible: visible });
    else if (panel === 'properties') set({ propertiesVisible: visible });
    else if (panel === 'minimap') set({ miniMapVisible: visible });
  },

  setShowQuickRunConsole: (visible) => set({ showQuickRunConsole: visible }),

  autoLayout: () => {
    const { nodes, edges } = get();
    const laid = computeAutoLayout(nodes, edges);
    set({ nodes: laid, isDirty: true });
  },

  addNode: (typeKey, position) => {
    const state = get();
    const nodeType = state.nodeTypeRegistry.find((nt) => nt.type_key === typeKey);
    if (!nodeType) {
      console.log('[addNode] Node type not found:', typeKey);
      return;
    }

    const existingNames = state.nodes.map((n) => n.step_name);
    const node: WorkflowNodeInstance = {
      id: generateNodeId(),
      type_key: typeKey,
      step_name: generateStepName(typeKey, existingNames),
      position,
      timeout_seconds: nodeType.default_timeout_seconds,
      poll_interval_seconds: 10,
      max_retries: nodeType.default_max_retries,
      retry_delay_seconds: nodeType.default_retry_delay_seconds,
    };
    console.log('[addNode] Adding node:', node);

    const cmd: Command = { type: 'ADD_NODE', node };
    set((s) => ({
      nodes: [...s.nodes, node],
      isDirty: true,
      undoStack: [...s.undoStack.slice(-49), cmd],
      redoStack: [],
    }));
  },

  removeNode: (nodeId) => {
    const state = get();
    const node = state.nodes.find((n) => n.id === nodeId);
    if (!node) {
      console.log('[removeNode] Node not found:', nodeId);
      return;
    }
    console.log('[removeNode] Removing node:', nodeId, node.step_name);
    const removedEdges = state.edges.filter((e) => e.source === nodeId || e.target === nodeId);

    const cmd: Command = { type: 'REMOVE_NODE', node, removedEdges };
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== nodeId),
      edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      selectedNodeId: s.selectedNodeId === nodeId ? null : s.selectedNodeId,
      isDirty: true,
      undoStack: [...s.undoStack.slice(-49), cmd],
      redoStack: [],
    }));
    get().validateGraphLocal();
  },

  updateNodeConfig: (nodeId, changes) => {
    const state = get();
    const node = state.nodes.find((n) => n.id === nodeId);
    if (!node) {
      console.log('[updateNodeConfig] Node not found:', nodeId);
      return;
    }
    console.log('[updateNodeConfig] Updating node:', nodeId, 'changes:', changes);

    const before: Partial<WorkflowNodeInstance> = {};
    const after: Partial<WorkflowNodeInstance> = {};
    for (const key of Object.keys(changes)) {
      (before as any)[key] = (node as any)[key];
      (after as any)[key] = (changes as any)[key];
    }

    const cmd: Command = { type: 'UPDATE_CONFIG', nodeId, before, after };
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...changes } : n)),
      isDirty: true,
      undoStack: [...s.undoStack.slice(-49), cmd],
      redoStack: [],
    }));
    get().validateGraphLocal();
  },

  updateNodePosition: (nodeId, position) => {
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, position } : n)),
    }));
  },

  addEdge: (source, sourcePort, target, targetPort) => {
    const state = get();
    // Check for duplicate
    const exists = state.edges.some(
      (e) => e.source === source && e.target === target && e.source_port === sourcePort && e.target_port === targetPort
    );
    if (exists) {
      console.log('[addEdge] Edge already exists:', source, '->', target);
      return;
    }

    const edge: WorkflowEdge = {
      id: generateEdgeId(),
      source,
      target,
      source_port: sourcePort,
      target_port: targetPort,
    };
    console.log('[addEdge] Adding edge:', edge);

    const cmd: Command = { type: 'ADD_EDGE', edge };
    set((s) => ({
      edges: [...s.edges, edge],
      isDirty: true,
      undoStack: [...s.undoStack.slice(-49), cmd],
      redoStack: [],
    }));

    // Persist the fan-in default in inline_config, where the backend contract expects it.
    const afterAdd = get();
    const targetNode = afterAdd.nodes.find((n) => n.id === target);
    const newIncomingCount = afterAdd.edges.filter((e) => e.target === target).length;
    if (targetNode && newIncomingCount > 1 && !targetNode.inline_config?.merge_mode) {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === target
            ? normalizeMergeNodeSettings(n, true)
            : n
        ),
      }));
    }
    get().validateGraphLocal();
  },

  removeEdge: (edgeId) => {
    const state = get();
    const edge = state.edges.find((e) => e.id === edgeId);
    if (!edge) return;

    const cmd: Command = { type: 'REMOVE_EDGE', edge };
    set((s) => ({
      edges: s.edges.filter((e) => e.id !== edgeId),
      isDirty: true,
      undoStack: [...s.undoStack.slice(-49), cmd],
      redoStack: [],
    }));
    get().validateGraphLocal();
  },

  updateEdge: (edgeId, patch) =>
    set((s) => ({
      edges: s.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
      isDirty: true,
    })),

  setSelectedNode: (nodeId) => set({ selectedNodeId: nodeId }),
  setQuickRunDetail: (detail) => set({ quickRunDetail: detail }),
  setRequestedConfigTab: (tab) => set({ requestedConfigTab: tab }),
  openNodeInRunTab: (nodeId) => set({ selectedNodeId: nodeId, requestedConfigTab: 'run' }),

  setWorkflowMeta: (name, description) => set({ workflowName: name, workflowDescription: description, isDirty: true }),

  loadNodeTypes: async () => {
    // 1. Check localStorage cache first (5-min TTL)
    const cached = getNodeTypesFromCache();
    if (cached) {
      console.log('[loadNodeTypes] Loaded from cache:', cached.length, 'node types');
      set({ nodeTypeRegistry: cached, registryLoaded: true });
      return { node_types: cached, count: cached.length };
    }

    // 2. Deduplicate inflight requests
    if (_nodeTypesInflight) {
      console.log('[loadNodeTypes] Waiting for inflight request...');
      try {
        const data = await _nodeTypesInflight;
        set({ nodeTypeRegistry: data.node_types || [], registryLoaded: true });
        return data;
      } catch (error) {
        console.error('[loadNodeTypes] Inflight request failed:', error);
        set({ nodeTypeRegistry: [], registryLoaded: true });
        return null;
      }
    }

    // 3. Fetch from API
    try {
      _nodeTypesInflight = workflowApi.getNodeTypes();
      const data = await _nodeTypesInflight;
      _nodeTypesInflight = null;
      const nodeTypes = data.node_types || [];
      setNodeTypesCache(nodeTypes);
      set({ nodeTypeRegistry: nodeTypes, registryLoaded: true });
      return data;
    } catch (error) {
      _nodeTypesInflight = null;
      console.error('[loadNodeTypes] Failed to load node types:', error);
      set({ nodeTypeRegistry: [], registryLoaded: true });
      return null;
    }
  },

  validateGraphLocal: () => {
    const { nodes, edges, nodeTypeRegistry } = get();
    const issues: ValidationIssue[] = [];

    if (nodes.length === 0) {
      issues.push({ node_id: null, edge_id: null, severity: 'error', message: 'Graph has no nodes' });
      set({ validationIssues: issues });
      return issues;
    }

    // Max 50 nodes
    if (nodes.length > 50) {
      issues.push({ node_id: null, edge_id: null, severity: 'warning', message: `Graph has ${nodes.length} nodes — very large workflows may be slow` });
    }

    // Unique step names
    const nameCount = new Map<string, string[]>();
    nodes.forEach((n) => {
      const list = nameCount.get(n.step_name) || [];
      list.push(n.id);
      nameCount.set(n.step_name, list);
    });
    nameCount.forEach((ids, name) => {
      if (ids.length > 1) {
        ids.forEach((id) => {
          issues.push({ node_id: id, edge_id: null, severity: 'error', message: `Duplicate step name: "${name}"` });
        });
      }
    });

    // Step name format
    const stepNameRe = /^[a-zA-Z][a-zA-Z0-9_]*$/;
    nodes.forEach((n) => {
      if (!stepNameRe.test(n.step_name)) {
        issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `Step name "${n.step_name}" must start with a letter and contain only letters, numbers, underscores` });
      }
    });

    // No cycles
    if (!hasNoCycles(nodes, edges)) {
      issues.push({ node_id: null, edge_id: null, severity: 'error', message: 'Graph contains a cycle' });
    }

    // Self-loop check
    edges.forEach((e) => {
      if (e.source === e.target) {
        issues.push({ node_id: null, edge_id: e.id || null, severity: 'error', message: 'Self-loop detected' });
      }
    });

    // Root node check
    const nodesWithIncoming = new Set(edges.map((e) => e.target));
    const rootNodes = nodes.filter((n) => !nodesWithIncoming.has(n.id));
    if (rootNodes.length === 0) {
      issues.push({ node_id: null, edge_id: null, severity: 'error', message: 'No root node found (no node without incoming edges)' });
    }

    // Terminal node check
    const nodesWithOutgoing = new Set(edges.map((e) => e.source));
    const terminalNodes = nodes.filter((n) => !nodesWithOutgoing.has(n.id));
    if (terminalNodes.length === 0 && nodes.length > 0) {
      issues.push({ node_id: null, edge_id: null, severity: 'error', message: 'No terminal node found (no node without outgoing edges)' });
    }

    // Orphan nodes (no edges, if >1 node)
    if (nodes.length > 1) {
      const connectedNodes = new Set<string>();
      edges.forEach((e) => {
        connectedNodes.add(e.source);
        connectedNodes.add(e.target);
      });
      nodes.forEach((n) => {
        if (!connectedNodes.has(n.id)) {
          issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `Node "${n.step_name}" is disconnected` });
        }
      });
    }

    // Reachability from root
    if (rootNodes.length === 1 && nodes.length > 1) {
      const reachable = new Set<string>();
      const queue = [rootNodes[0].id];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (reachable.has(curr)) continue;
        reachable.add(curr);
        edges.filter((e) => e.source === curr).forEach((e) => queue.push(e.target));
      }
      nodes.forEach((n) => {
        if (!reachable.has(n.id)) {
          issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `Node "${n.step_name}" is not reachable from root` });
        }
      });
    }

    // Profile required
    nodes.forEach((n) => {
      const nt = nodeTypeRegistry.find((t) => t.type_key === n.type_key);
      if (nt?.profile_type && !n.profile_name) {
        issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `No profile selected for "${n.step_name}"` });
      }
    });

    // Required input — nodes with required input ports must have at least one incoming edge
    nodes.forEach((n) => {
      const nt = nodeTypeRegistry.find((t) => t.type_key === n.type_key);
      if (!nt) return;
      const hasRequiredInput = nt.input_ports.some((p) => p.required);
      if (hasRequiredInput) {
        const hasIncoming = edges.some((e) => e.target === n.id);
        if (!hasIncoming) {
          issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `"${n.step_name}" requires an upstream connection — connect a source node to its input` });
        }
      }
    });

    // Fan-in nodes need merge_mode
    nodes.forEach((n) => {
      const incomingCount = edges.filter((e) => e.target === n.id).length;
      if (incomingCount > 1 && !n.inline_config?.merge_mode) {
        issues.push({ node_id: n.id, edge_id: null, severity: 'error', message: `Node "${n.step_name}" has ${incomingCount} incoming edges but no merge mode selected` });
      }
    });

    issues.push(...getBranchRejoinWarnings(nodes, edges, nodeTypeRegistry));

    // Required artifact inputs validation
    nodes.forEach((n) => {
      const nt = nodeTypeRegistry.find((t) => t.type_key === n.type_key);
      if (!nt?.capability_schema?.artifact_inputs) return;

      const artifactInputs = nt.capability_schema.artifact_inputs;
      Object.entries(artifactInputs).forEach(([slotName, spec]) => {
        const isRequired = (spec.required ?? 'always') === 'always';
        if (!isRequired) return;

        // Check if there's a binding for this required artifact
        const hasBinding = (n.bindings || []).some(
          (b) => b.direction === 'in' && b.slot === slotName && b.variable,
        );

        if (!hasBinding) {
          issues.push({
            node_id: n.id,
            edge_id: null,
            severity: 'error',
            message: `Node "${n.step_name}" requires artifact input "${slotName}" (${spec.artifact_type}) — select a source from upstream nodes`,
          });
        }
      });
    });

    // Local validation re-runs on every graph mutation (node/edge/config change),
    // which invalidates any prior server validation — so the Quick Run gate must
    // close again until the user re-clicks Validate.
    set({ validationIssues: issues, remoteValidationPassed: false });
    return issues;
  },

  validateGraphRemote: async () => {
    const { getGraphJson } = get();
    const graphJson = getGraphJson();
    try {
      const result = await workflowApi.validateGraph(graphJson);
      // Pipeline node request/response log for debugging
      console.groupCollapsed('[validateGraphRemote] Request/Response');
      console.log('Request payload:', JSON.stringify({ graph: graphJson }, null, 2));
      console.log('Response:', JSON.stringify(result, null, 2));
      console.groupEnd();
      const issues: ValidationIssue[] = (result.issues || []).map((issue) => {
        // Detect the known backend bug where rule type_key is literally '*'
        if (issue.message?.includes("upstream '*'")) {
          // Infer correct required type from rule_key naming convention
          const ruleKey = issue.rule_key;
          const match = ruleKey?.match(/_requires_(\w+)$/);
          const requiredType = match?.[1] || 'unknown';
          return {
            ...issue,
            message: `${issue.message} [Backend rule misconfiguration — rule "${ruleKey}" should require "${requiredType}" upstream, not "*". This needs a backend fix.]`,
          };
        }
        return issue;
      });
      const existingIssueKeys = new Set(
        issues.map((issue) => `${issue.rule_key || ''}:${issue.node_id || ''}`),
      );
      const branchWarnings = getBranchRejoinWarnings(get().nodes, get().edges, get().nodeTypeRegistry)
        .filter((issue) => !existingIssueKeys.has(`${issue.rule_key}:${issue.node_id || ''}`));
      issues.push(...branchWarnings);
      // The Quick Run gate opens only when the explicit Validate run finds no errors.
      const hasErrors = issues.some((i) => i.severity === 'error');
      set({ validationIssues: issues, remoteValidationPassed: !hasErrors });
      return { ...result, issues };
    } catch (err) {
      console.error('Remote validation failed:', err);
      set({ remoteValidationPassed: false });
      return { error: String(err) };
    }
  },

  saveWorkflow: async () => {
    const { workflowName, workflowDescription, workflowId, getGraphJson, validateGraphLocal } = get();

    if (!workflowName) return;

    // Run local validation before saving
    const localIssues = validateGraphLocal();
    const localErrors = localIssues.filter((i) => i.severity === 'error');
    if (localErrors.length > 0) {
      const errorList = localErrors.map((e) => `• ${e.message}`).join('\n');
      console.error('[saveWorkflow] Local validation failed:', errorList);
      set({ isSaving: false, saveStatus: 'error' });
      return { success: false as const, conflict: false, message: `Fix ${localErrors.length} validation error(s) before saving:\n${errorList}` };
    }

    // Run remote (server-side) validation before saving
    try {
      const graphJson = getGraphJson();
      const remoteResult = await workflowApi.validateGraph(graphJson);
      if (!remoteResult.valid) {
        const remoteErrors = (remoteResult.issues || []).filter((i) => i.severity === 'error');
        if (remoteErrors.length > 0) {
          // Merge remote issues into store so ValidationBar shows them
          const allIssues = [...localIssues, ...remoteResult.issues];
          set({ validationIssues: allIssues, isSaving: false, saveStatus: 'error' });
          const errorList = remoteErrors.map((e) => `• ${e.message}`).join('\n');
          console.error('[saveWorkflow] Remote validation failed:', errorList);
          return { success: false as const, conflict: false, message: `Server validation found ${remoteErrors.length} error(s):\n${errorList}` };
        }
      }
    } catch (err: any) {
      console.error('[saveWorkflow] Remote validation error:', err);
      set({ isSaving: false, saveStatus: 'error' });
      return { success: false as const, conflict: false, message: `Validation request failed: ${err.message || 'Unknown error'}` };
    }

    const graph = getGraphJson();

    // update-design does NOT accept template_type (only save-design does)
    const savePayload = {
      template_name: workflowName,
      description: workflowDescription,
      template_type: 'document_vectorization',
      graph,
    };
    const updatePayload = {
      template_name: workflowName,
      description: workflowDescription,
      graph,
    };

    set({ isSaving: true, saveStatus: 'saving' });
    try {
      // If we already have an id, update; otherwise create new
      const res = workflowId
        ? await workflowApi.updateDesign(updatePayload)
        : await workflowApi.saveDesign(savePayload);
      // Save passed both local + server validation, so the Quick Run gate may open.
      set({ isSaving: false, saveStatus: 'saved', isDirty: false, workflowId: res.id, remoteValidationPassed: true });
      return { success: true as const };
    } catch (err: any) {
      console.error('[saveWorkflow] Save failed:', err);
      const is409 = err?.message?.includes('409') || err?.message?.includes('already exists');
      if (is409 && !workflowId) {
        set({ isSaving: false, saveStatus: 'error' });
        return { success: false as const, conflict: true, message: `A template with the name "${workflowName}" already exists.` };
      }
      let errMsg = err?.message || 'Save failed';
      // Detect known backend validation rule misconfiguration
      if (errMsg.includes("upstream '*'")) {
        errMsg = 'Save blocked by a backend rule misconfiguration: validation rules have type_key="*" instead of actual node types. The backend team needs to fix the graph_validation_rules table (e.g., textprocessing_requires_parser should check for "parser", not "*").';
      }
      set({ isSaving: false, saveStatus: 'error' });
      return { success: false as const, conflict: false, message: errMsg };
    }
  },

  loadWorkflow: async (name) => {
    const design = await workflowApi.getDesign(name);
    get().loadDesign(design);
  },

  loadDesign: (design) => {
    const graph = design.graph_json as any;
    const loadedEdges = graph.edges || [];
    // Migrate legacy top-level merge settings and backfill fan-in defaults.
    const loadedNodes = (graph.nodes || []).map((n: WorkflowNodeInstance) => {
      const incomingCount = loadedEdges.filter((e: WorkflowEdge) => e.target === n.id).length;
      return normalizeMergeNodeSettings(n, incomingCount > 1);
    });
    set({
      // Existing template → collapse the palette so the flow gets full width;
      // it can be reopened from the toggle at the top-left of the canvas.
      paletteVisible: false,
      nodes: loadedNodes,
      edges: loadedEdges,
      workflowName: design.template_name,
      workflowDescription: design.description || '',
      workflowId: design.id,
      maxActiveRuns: typeof graph.max_active_runs === 'number' ? graph.max_active_runs : 1,
      quarantineFailedEntities: typeof graph.quarantine_failed_entities === 'boolean' ? graph.quarantine_failed_entities : false,
      pipelineVariables: Array.isArray(graph.variables) ? graph.variables : [],
      isDirty: false,
      saveStatus: 'idle',
      // Require an explicit Validate before Build Pipeline is allowed on a loaded template.
      remoteValidationPassed: false,
      selectedNodeId: null,
      quickRunDetail: null,
      requestedConfigTab: null,
      showQuickRunConsole: false,
      undoStack: [],
      redoStack: [],
      // Always reset stale issues — fresh validation will repopulate them.
      validationIssues: [],
    });
    // If the node-type registry is already available, validate immediately
    // instead of waiting for the WorkflowDesignerPage useEffect (which may
    // have already fired with registryLoaded=false and skipped validation).
    if (get().registryLoaded) {
      get().validateGraphLocal();
    }
  },

  resetDesigner: () => {
    set({
      // New workflow → palette open, ready to drag nodes onto the empty canvas
      paletteVisible: true,
      nodes: [],
      edges: [],
      selectedNodeId: null,
      quickRunDetail: null,
      requestedConfigTab: null,
      showQuickRunConsole: false,
      validationIssues: [],
      remoteValidationPassed: false,
      isDirty: false,
      isSaving: false,
      saveStatus: 'idle',
      workflowName: '',
      workflowDescription: '',
      workflowId: null,
      deployedDagId: null,
      apiUrl: '/api',
      schedule: '',
      startDateTime: '',
      endDateTime: '',
      maxActiveRuns: 1,
      quarantineFailedEntities: false,
      pipelineVariables: [],
      undoStack: [],
      redoStack: [],
    });
  },

  undo: () => {
    const { undoStack } = get();
    if (undoStack.length === 0) return;

    const cmd = undoStack[undoStack.length - 1];
    const newUndo = undoStack.slice(0, -1);

    set((s) => {
      switch (cmd.type) {
        case 'ADD_NODE':
          return {
            nodes: s.nodes.filter((n) => n.id !== cmd.node.id),
            undoStack: newUndo,
            redoStack: [...s.redoStack, cmd],
            isDirty: true,
          };
        case 'REMOVE_NODE':
          return {
            nodes: [...s.nodes, cmd.node],
            edges: [...s.edges, ...cmd.removedEdges],
            undoStack: newUndo,
            redoStack: [...s.redoStack, cmd],
            isDirty: true,
          };
        case 'ADD_EDGE':
          return {
            edges: s.edges.filter((e) => e.id !== cmd.edge.id),
            undoStack: newUndo,
            redoStack: [...s.redoStack, cmd],
            isDirty: true,
          };
        case 'REMOVE_EDGE':
          return {
            edges: [...s.edges, cmd.edge],
            undoStack: newUndo,
            redoStack: [...s.redoStack, cmd],
            isDirty: true,
          };
        case 'UPDATE_CONFIG':
          return {
            nodes: s.nodes.map((n) => (n.id === cmd.nodeId ? { ...n, ...cmd.before } : n)),
            undoStack: newUndo,
            redoStack: [...s.redoStack, cmd],
            isDirty: true,
          };
        default:
          return { undoStack: newUndo };
      }
    });
    get().validateGraphLocal();
  },

  redo: () => {
    const { redoStack } = get();
    if (redoStack.length === 0) return;

    const cmd = redoStack[redoStack.length - 1];
    const newRedo = redoStack.slice(0, -1);

    set((s) => {
      switch (cmd.type) {
        case 'ADD_NODE':
          return {
            nodes: [...s.nodes, cmd.node],
            undoStack: [...s.undoStack, cmd],
            redoStack: newRedo,
            isDirty: true,
          };
        case 'REMOVE_NODE':
          return {
            nodes: s.nodes.filter((n) => n.id !== cmd.node.id),
            edges: s.edges.filter((e) => !cmd.removedEdges.some((re) => re.id === e.id)),
            undoStack: [...s.undoStack, cmd],
            redoStack: newRedo,
            isDirty: true,
          };
        case 'ADD_EDGE':
          return {
            edges: [...s.edges, cmd.edge],
            undoStack: [...s.undoStack, cmd],
            redoStack: newRedo,
            isDirty: true,
          };
        case 'REMOVE_EDGE':
          return {
            edges: s.edges.filter((e) => e.id !== cmd.edge.id),
            undoStack: [...s.undoStack, cmd],
            redoStack: newRedo,
            isDirty: true,
          };
        case 'UPDATE_CONFIG':
          return {
            nodes: s.nodes.map((n) => (n.id === cmd.nodeId ? { ...n, ...cmd.after } : n)),
            undoStack: [...s.undoStack, cmd],
            redoStack: newRedo,
            isDirty: true,
          };
        default:
          return { redoStack: newRedo };
      }
    });
    get().validateGraphLocal();
  },

  getNodeType: (typeKey) => {
    return get().nodeTypeRegistry.find((nt) => nt.type_key === typeKey);
  },

  canConnect: (sourceId, targetId) => {
    const { nodes, edges, nodeTypeRegistry } = get();

    // No self-loop
    if (sourceId === targetId) {
      return { valid: false, reason: 'Cannot connect a node to itself' };
    }

    // No duplicate
    if (edges.some((e) => e.source === sourceId && e.target === targetId)) {
      return { valid: false, reason: 'Connection already exists' };
    }

    // No cycle
    if (wouldCreateCycle(sourceId, targetId, edges)) {
      return { valid: false, reason: 'This connection would create a cycle' };
    }

    // Port ref_types compatibility check
    const sourceNode = nodes.find((n) => n.id === sourceId);
    const targetNode = nodes.find((n) => n.id === targetId);
    if (sourceNode && targetNode) {
      const sourceType = nodeTypeRegistry.find((nt) => nt.type_key === sourceNode.type_key);
      const targetType = nodeTypeRegistry.find((nt) => nt.type_key === targetNode.type_key);
      if (sourceType && targetType) {
        const sourceOutPort = sourceType.output_ports[0];
        const targetInPort = targetType.input_ports[0];
        if (sourceOutPort && targetInPort) {
          const sourceRefTypes = sourceOutPort.ref_types || [];
          const targetRefTypes = targetInPort.ref_types || [];
          const hasCompatible = sourceRefTypes.some((rt) => targetRefTypes.includes(rt));
          if (!hasCompatible && sourceRefTypes.length > 0 && targetRefTypes.length > 0) {
            return {
              valid: false,
              reason: `Port type mismatch: ${sourceNode.step_name}.out produces [${sourceRefTypes.join(', ')}] but ${targetNode.step_name}.in accepts [${targetRefTypes.join(', ')}]`,
            };
          }
        }
      }
    }

    return { valid: true };
  },

  getGraphJson: () => {
    const { nodes, edges, maxActiveRuns, quarantineFailedEntities, pipelineVariables } = get();
    // Migrate legacy settings and ensure fan-in defaults are serialized inside inline_config.
    const nodesForBackend = nodes.map((n) => {
      const incomingCount = edges.filter((e) => e.target === n.id).length;
      return normalizeMergeNodeSettings(n, incomingCount > 1);
    });
    return { nodes: nodesForBackend, edges, max_active_runs: maxActiveRuns, quarantine_failed_entities: quarantineFailedEntities, variables: pipelineVariables };
  },
}));
