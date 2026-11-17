import { useEffect, useRef, useCallback } from 'react';
import { Trash2, Copy, Settings2, GitBranch, Maximize, ClipboardCopy, PanelRight } from 'lucide-react';
import { useWorkflowStore } from '../workflowStore';
import { useToast } from '@/hooks/use-toast';

interface NodeContextMenuProps {
  nodeId: string;
  x: number;
  y: number;
  onClose: () => void;
  onFitView: () => void;
  onOpenProperties: (nodeId: string) => void;
}

interface MenuItem {
  label: string;
  icon: React.ComponentType<any>;
  action: () => void;
  danger?: boolean;
  divider?: boolean;
}

export default function NodeContextMenu({ nodeId, x, y, onClose, onFitView, onOpenProperties }: NodeContextMenuProps) {
  const { toast } = useToast();
  const menuRef = useRef<HTMLDivElement>(null);

  const nodes = useWorkflowStore((s) => s.nodes);
  const addNode = useWorkflowStore((s) => s.addNode);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const setSelectedNode = useWorkflowStore((s) => s.setSelectedNode);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);

  const node = nodes.find((n) => n.id === nodeId);

  // Close on outside click or Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as HTMLElement)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  const handleDuplicate = useCallback(() => {
    if (!node) return;
    const nodeType = nodeTypeRegistry.find((nt) => nt.type_key === node.type_key);
    if (!nodeType) return;
    const existingNames = nodes.map((n) => n.step_name);
    const newName = `${node.step_name}_copy`;
    const finalName = existingNames.includes(newName)
      ? `${node.step_name}_${Date.now().toString().slice(-4)}`
      : newName;
    addNode(node.type_key, {
      x: (node.position?.x ?? 0) + 60,
      y: (node.position?.y ?? 0) + 60,
    });
    toast({ title: 'Node duplicated', description: `Copy of "${node.step_name}" added.` });
    onClose();
  }, [node, nodes, nodeTypeRegistry, addNode, toast, onClose]);

  const handleCopyStepName = useCallback(() => {
    if (!node) return;
    navigator.clipboard.writeText(node.step_name).then(() => {
      toast({ title: 'Copied', description: `Step name "${node.step_name}" copied to clipboard.` });
    });
    onClose();
  }, [node, toast, onClose]);

  const handleCopyNodeJson = useCallback(() => {
    if (!node) return;
    navigator.clipboard.writeText(JSON.stringify(node, null, 2)).then(() => {
      toast({ title: 'Copied', description: 'Node JSON copied to clipboard.' });
    });
    onClose();
  }, [node, toast, onClose]);

  const handleDelete = useCallback(() => {
    if (!node) return;
    removeNode(nodeId);
    toast({ title: 'Node deleted', description: `"${node.step_name}" removed.` });
    onClose();
  }, [node, nodeId, removeNode, toast, onClose]);

  const handleSelectEdges = useCallback(() => {
    setSelectedNode(nodeId);
    onClose();
  }, [nodeId, setSelectedNode, onClose]);

  if (!node) return null;

  const nodeType = nodeTypeRegistry.find((nt) => nt.type_key === node.type_key);

  const items: MenuItem[] = [
    {
      label: 'Configure',
      icon: Settings2,
      action: () => { setSelectedNode(nodeId); onClose(); },
    },
    {
      label: 'Properties',
      icon: PanelRight,
      action: () => { onOpenProperties(nodeId); onClose(); },
    },
    {
      label: 'Duplicate',
      icon: Copy,
      action: handleDuplicate,
    },
    {
      label: 'Copy Step Name',
      icon: ClipboardCopy,
      action: handleCopyStepName,
    },
    {
      label: 'Copy Node JSON',
      icon: ClipboardCopy,
      action: handleCopyNodeJson,
      divider: true,
    },
    {
      label: 'Select Connections',
      icon: GitBranch,
      action: handleSelectEdges,
    },
    {
      label: 'Focus Node',
      icon: Maximize,
      action: () => { setSelectedNode(nodeId); onFitView(); onClose(); },
      divider: true,
    },
    {
      label: 'Delete Node',
      icon: Trash2,
      action: handleDelete,
      danger: true,
    },
  ];

  // Adjust position to stay within viewport
  const menuWidth = 196;
  const menuHeight = items.length * 32 + 20;
  const adjustedX = Math.min(x, window.innerWidth - menuWidth - 8);
  const adjustedY = Math.min(y, window.innerHeight - menuHeight - 8);

  return (
    <div
      ref={menuRef}
      className="fixed z-[200] bg-card border border-border rounded-lg shadow-xl py-1 min-w-[196px] animate-in fade-in-0 zoom-in-95 duration-100"
      style={{ left: adjustedX, top: adjustedY }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Node info header */}
      <div className="px-3 py-2 border-b border-border mb-1">
        <div className="text-xs font-semibold text-foreground truncate">{node.step_name}</div>
        <div className="text-[10px] text-muted-foreground">
          {nodeType?.display_name || node.type_key}
          {nodeType?.deprecated && (
            <span className="ml-1.5 text-amber-500 font-medium">● deprecated</span>
          )}
        </div>
      </div>

      {items.map((item, idx) => {
        const Icon = item.icon;
        return (
          <div key={idx}>
            {item.divider && idx > 0 && <div className="my-1 border-t border-border/60" />}
            <button
              type="button"
              onClick={item.action}
              className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs transition-colors ${
                item.danger
                  ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20'
                  : 'text-foreground hover:bg-muted/60'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${item.danger ? 'text-red-500' : 'text-muted-foreground'}`} />
              {item.label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
