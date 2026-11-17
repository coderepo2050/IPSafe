import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  Save, Rocket, CheckCircle2, LayoutGrid,
  PlaySquare, MapPin, RefreshCw, Undo2, Redo2,
  PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen,
  Trash2, Copy, FileJson, Search, X, Maximize2, Minimize2, Scan,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useWorkflowStore } from '../workflowStore';
import { useToast } from '@/hooks/use-toast';

interface CommandAction {
  id: string;
  label: string;
  description?: string;
  icon: React.ComponentType<any>;
  category: string;
  shortcut?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSave: () => void;
  onValidate: () => void;
  onBuild: () => void;
  onLoadSample: () => void;
  onGoToNode: (nodeId: string) => void;
  // Newer canvas features (optional — commands only appear when wired)
  onFitView?: () => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  onClearCanvas?: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  onSave,
  onValidate,
  onBuild,
  onLoadSample,
  onGoToNode,
  onFitView,
  onToggleFullscreen,
  isFullscreen,
  onClearCanvas,
}: CommandPaletteProps) {
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const nodes = useWorkflowStore((s) => s.nodes);
  const isDirty = useWorkflowStore((s) => s.isDirty);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const undoStack = useWorkflowStore((s) => s.undoStack);
  const redoStack = useWorkflowStore((s) => s.redoStack);
  const autoLayout = useWorkflowStore((s) => s.autoLayout);
  const getGraphJson = useWorkflowStore((s) => s.getGraphJson);
  const paletteVisible = useWorkflowStore((s) => s.paletteVisible);
  const propertiesVisible = useWorkflowStore((s) => s.propertiesVisible);
  const setPanelVisibility = useWorkflowStore((s) => s.setPanelVisibility);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);

  const staticActions: CommandAction[] = useMemo(() => [
    {
      id: 'save', label: 'Save Workflow', description: 'Save current changes', icon: Save,
      category: 'Workflow', shortcut: 'Ctrl+S',
      action: () => { onClose(); onSave(); },
    },
    {
      id: 'validate', label: 'Validate Graph', description: 'Run server-side validation', icon: CheckCircle2,
      category: 'Workflow',
      action: () => { onClose(); onValidate(); },
    },
    {
      id: 'build', label: 'Build Pipeline', description: 'Open build wizard', icon: Rocket,
      category: 'Workflow',
      action: () => { onClose(); onBuild(); },
    },
    {
      id: 'sample', label: 'Load Sample Flow', description: 'Load a 6-step ingest pipeline', icon: PlaySquare,
      category: 'Canvas',
      action: () => { onClose(); onLoadSample(); },
    },
    {
      id: 'layout', label: 'Auto Layout', description: 'Arrange nodes in topological order', icon: LayoutGrid,
      category: 'Canvas',
      action: () => {
        onClose();
        autoLayout();
        toast({ title: 'Layout applied', description: 'Nodes rearranged.' });
      },
    },
    ...(onFitView ? [{
      id: 'fit-view', label: 'Fit to View', description: 'Zoom to fit all nodes on screen', icon: Scan,
      category: 'Canvas',
      action: () => { onClose(); onFitView(); },
    }] : []),
    ...(onToggleFullscreen ? [{
      id: 'toggle-fullscreen',
      label: isFullscreen ? 'Exit Fullscreen Canvas' : 'Fullscreen Canvas',
      description: isFullscreen ? 'Leave fullscreen mode' : 'Expand the canvas to fill the screen',
      icon: isFullscreen ? Minimize2 : Maximize2,
      category: 'Canvas',
      action: () => { onClose(); onToggleFullscreen(); },
    }] : []),
    ...(onClearCanvas ? [{
      id: 'clear-canvas', label: 'Clear Canvas', description: 'Remove all nodes and start fresh', icon: Trash2,
      category: 'Canvas',
      action: () => { onClose(); onClearCanvas(); },
    }] : []),
    {
      id: 'copy-json', label: 'Copy Graph JSON', description: 'Copy graph to clipboard', icon: FileJson,
      category: 'Canvas',
      action: () => {
        onClose();
        const json = getGraphJson();
        navigator.clipboard.writeText(JSON.stringify(json, null, 2))
          .then(() => toast({ title: 'Copied to clipboard' }))
          .catch(() => toast({ title: 'Copy failed', variant: 'destructive' }));
      },
    },
    {
      id: 'undo', label: 'Undo', description: 'Undo last action', icon: Undo2,
      category: 'Edit', shortcut: 'Ctrl+Z',
      action: () => { onClose(); undo(); },
    },
    {
      id: 'redo', label: 'Redo', description: 'Redo last undone action', icon: Redo2,
      category: 'Edit', shortcut: 'Ctrl+Y',
      action: () => { onClose(); redo(); },
    },
    {
      id: 'delete-node', label: 'Delete Selected Node', description: 'Remove the currently selected node', icon: Trash2,
      category: 'Node',
      action: () => {
        onClose();
        if (selectedNodeId) removeNode(selectedNodeId);
      },
    },
    {
      id: 'toggle-palette', label: paletteVisible ? 'Hide Node Palette' : 'Show Node Palette', icon: paletteVisible ? PanelLeftClose : PanelLeftOpen,
      category: 'View',
      action: () => { onClose(); setPanelVisibility('palette', !paletteVisible); },
    },
    {
      id: 'toggle-properties', label: propertiesVisible ? 'Hide Properties Panel' : 'Show Properties Panel', icon: propertiesVisible ? PanelRightClose : PanelRightOpen,
      category: 'View',
      action: () => { onClose(); setPanelVisibility('properties', !propertiesVisible); },
    },
    {
      id: 'reload-types', label: 'Reload Node Types', description: 'Reload from registry', icon: RefreshCw,
      category: 'Workflow',
      action: () => { onClose(); useWorkflowStore.getState().loadNodeTypes(); },
    },
  ], [
    onClose, onSave, onValidate, onBuild, onLoadSample,
    autoLayout, getGraphJson, undo, redo, selectedNodeId, removeNode,
    paletteVisible, propertiesVisible, setPanelVisibility, toast,
    onFitView, onToggleFullscreen, isFullscreen, onClearCanvas,
  ]);

  // Node go-to actions
  const nodeActions: CommandAction[] = useMemo(() => nodes.map((n) => ({
    id: `goto-${n.id}`,
    label: `Go to: ${n.step_name}`,
    description: `${n.type_key} node`,
    icon: MapPin,
    category: 'Nodes',
    action: () => { onClose(); onGoToNode(n.id); },
  })), [nodes, onClose, onGoToNode]);

  const allActions = useMemo(() => [...staticActions, ...nodeActions], [staticActions, nodeActions]);

  const filtered = useMemo(() => {
    if (!query.trim()) return allActions;
    const q = query.toLowerCase();
    return allActions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.description ?? '').toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [allActions, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandAction[]>();
    filtered.forEach((a) => {
      const list = map.get(a.category) ?? [];
      list.push(a);
      map.set(a.category, list);
    });
    return map;
  }, [filtered]);

  const flatList = useMemo(() => filtered, [filtered]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(i + 1, flatList.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      flatList[selectedIdx]?.action();
    } else if (e.key === 'Escape') {
      onClose();
    }
  }, [flatList, selectedIdx, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Palette container */}
      <div className="relative z-10 w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl overflow-hidden">
        {/* Search input */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border">
          <Search className="w-4 h-4 text-muted-foreground shrink-0" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search commands, nodes…"
            className="border-0 focus-visible:ring-0 shadow-none text-sm h-7 bg-transparent p-0"
          />
          <Badge variant="outline" className="text-[10px] shrink-0">ESC</Badge>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            title="Close (Esc)"
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results list */}
        <div ref={listRef} className="max-h-80 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No commands match "{query}"
            </div>
          ) : (
            Array.from(grouped.entries()).map(([category, actions]) => (
              <div key={category}>
                <div className="px-3 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider bg-muted/30">
                  {category}
                </div>
                {actions.map((action) => {
                  const Icon = action.icon;
                  const idx = flatList.indexOf(action);
                  const isSelected = idx === selectedIdx;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-primary/10 text-primary'
                          : 'hover:bg-muted/50 text-foreground'
                      }`}
                      onClick={action.action}
                      onMouseEnter={() => setSelectedIdx(idx)}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{action.label}</div>
                        {action.description && (
                          <div className="text-[10px] text-muted-foreground truncate">{action.description}</div>
                        )}
                      </div>
                      {action.shortcut && (
                        <kbd className={`text-[10px] rounded px-1.5 py-0.5 shrink-0 font-mono border ${
                          isSelected
                            ? 'bg-primary text-primary-foreground border-primary/60'
                            : 'bg-muted text-muted-foreground border-border'
                        }`}>
                          {action.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center gap-3 px-3 py-1.5 border-t border-border bg-muted/20 text-[10px] text-muted-foreground">
          <span>↑↓ Navigate</span>
          <span>↵ Execute</span>
          <span>ESC Close</span>
          <span className="ml-auto">{filtered.length} command{filtered.length !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </div>
  );
}
