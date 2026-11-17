import { memo, useState, useCallback, useMemo } from 'react';
import {
  getBezierPath,
  EdgeLabelRenderer,
  type EdgeProps,
  type Edge,
} from 'reactflow';
import { X, ArrowRight } from 'lucide-react';
import { useWorkflowStore } from '../workflowStore';

// Edge label/path color by edge data.pathType
const PATH_STYLES: Record<string, { stroke: string; label: string; labelBg: string; labelText: string }> = {
  success:   { stroke: '#10B981', label: 'success',   labelBg: '#ECFDF5', labelText: '#065F46' },
  failure:   { stroke: '#EF4444', label: 'failure',   labelBg: '#FEF2F2', labelText: '#991B1B' },
  true:      { stroke: '#10B981', label: 'true',      labelBg: '#ECFDF5', labelText: '#065F46' },
  false:     { stroke: '#EF4444', label: 'false',     labelBg: '#FEF2F2', labelText: '#991B1B' },
  condition: { stroke: '#F59E0B', label: 'condition', labelBg: '#FFFBEB', labelText: '#92400E' },
  data:      { stroke: '#6366F1', label: 'data',      labelBg: '#EEF2FF', labelText: '#3730A3' },
};

const DEFAULT_STYLE = { stroke: '#64748B', label: '', labelBg: '#F8FAFC', labelText: '#475569' };

// Determine edge path style from source/target port names
function getPathStyle(sourceHandle?: string | null, targetHandle?: string | null, data?: Record<string, any>) {
  if (data?.pathType && PATH_STYLES[data.pathType]) return PATH_STYLES[data.pathType];
  const sh = (sourceHandle || '').toLowerCase();
  const th = (targetHandle || '').toLowerCase();
  if (sh.includes('true') || th.includes('true')) return PATH_STYLES.true;
  if (sh.includes('false') || th.includes('false')) return PATH_STYLES.false;
  if (sh.includes('success')) return PATH_STYLES.success;
  if (sh.includes('fail') || sh.includes('error')) return PATH_STYLES.failure;
  if (sh.includes('condition') || th.includes('condition')) return PATH_STYLES.condition;
  return DEFAULT_STYLE;
}

function CustomEdgeComponent({
  id,
  source,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  sourceHandleId,
  targetHandleId,
  data,
  selected,
  markerEnd,
}: EdgeProps) {
  const [hovered, setHovered] = useState(false);
  const removeEdge = useWorkflowStore((s) => s.removeEdge);
  const storeNodes = useWorkflowStore((s) => s.nodes);
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);

  const pathStyle = getPathStyle(sourceHandleId, targetHandleId, data as Record<string, any>);

  // Show port-type label for named ports (success/failure/true/false/condition)
  const genericPorts = new Set(['in', 'out', 'default', 'main', '']);
  const showPortLabel = !!(sourceHandleId && !genericPorts.has(sourceHandleId.toLowerCase()));
  const portLabelText = showPortLabel
    ? (sourceHandleId || '')
        .replaceAll('_', ' ')
        .replaceAll(/\b\w/g, (c: string) => c.toUpperCase())
    : '';

  // Resolve data contract name directly from edge data/store (contract_key primary, ref_types fallback)
  const contractName: string | null = useMemo(() => {
    const dataContract =
      typeof (data as Record<string, unknown> | undefined)?.contractName === 'string'
        ? (data as Record<string, string>).contractName
        : null;
    if (dataContract) return dataContract;

    const srcNode = storeNodes.find((n) => n.id === source);
    const srcType = srcNode ? nodeTypeRegistry.find((t) => t.type_key === srcNode.type_key) : null;
    // Match the output port by handle id (which equals port.name)
    const srcPort = srcType?.output_ports.find((p) => p.name === sourceHandleId)
      ?? srcType?.output_ports[0]; // fallback to first output port if handle id not matched
    const overriddenContract = typeof srcNode?.output_contract_override === 'string'
      ? srcNode.output_contract_override
      : null;
    const name = overriddenContract || srcPort?.contract_key || srcPort?.ref_types?.[0] || null;
    return name || null;
  }, [data, storeNodes, nodeTypeRegistry, source, sourceHandleId]);

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.4,
  });

  // True visual midpoint between the two node handles — used for label placement
  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2;

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      removeEdge(id);
    },
    [removeEdge, id]
  );

  let strokeColor = pathStyle.stroke;
  if (hovered) strokeColor = '#818CF8';
  if (selected) strokeColor = '#6366F1';

  let strokeWidth = 2.5;
  if (hovered) strokeWidth = 3;
  if (selected) strokeWidth = 3.5;

  // Animated dashed dash-array for processing edges (default data path)
  const isDashed = false; // only animate on request; keep clean by default

  const markerId = `wf-arrow-${id}`;

  return (
    <>
      <defs>
        <marker
          id={markerId}
          markerWidth="12"
          markerHeight="12"
          refX="10"
          refY="6"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L0,12 L12,6 z" fill={strokeColor} />
        </marker>
      </defs>

      {/* Invisible wide hit area for hover/click */}
      <path
        d={edgePath}
        fill="none"
        strokeWidth={24}
        stroke="transparent"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="react-flow__edge-interaction cursor-pointer"
      />

      {/* Glow / shadow when selected or hovered */}
      {(selected || hovered) && (
        <path
          d={edgePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={selected ? 10 : 7}
          strokeOpacity={selected ? 0.18 : 0.10}
          className="react-flow__edge-path"
          style={{ pointerEvents: 'none' }}
        />
      )}

      {/* Main edge path — explicit attributes for cross-browser / DPI reliability */}
      <path
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        markerEnd={markerEnd ?? `url(#${markerId})`}
        className="react-flow__edge-path"
        style={{
          transition: 'stroke 0.15s, stroke-width 0.15s',
          ...(isDashed ? { strokeDasharray: '6 3', animation: 'flow 1s linear infinite' } : {}),
        }}
      />

      {/* Edge labels */}
      <EdgeLabelRenderer>
        {/* Data contract label — centered between nodes, just above the connector line */}
        {contractName && (
          <div
            className="nodrag nopan absolute"
            style={{
              left: midX,
              top: midY - 14,
              transform: 'translateX(-50%)',
              zIndex: 10,
              pointerEvents: 'none',
            }}
          >
            <div
              className="px-2 py-0.5 rounded-full border text-[11px] font-mono select-none shadow-sm whitespace-nowrap"
              style={{
                background: selected
                  ? '#EEF2FF'
                  : hovered
                  ? '#F1F5F9'
                  : 'hsl(var(--card))',
                color: selected ? '#3730A3' : '#475569',
                borderColor: selected ? '#6366F1' : hovered ? '#94A3B8' : 'hsl(var(--border))',
                borderWidth: selected ? 1.5 : 1,
                transition: 'background 0.15s, border-color 0.15s',
              }}
            >
              [{contractName}]
            </div>
          </div>
        )}

        {/* Port-type label (success / failure / true / false / condition) */}
        {showPortLabel && (
          <div
            className="nodrag nopan absolute pointer-events-none"
            style={{
              left: midX,
              top: midY - (contractName ? 34 : 14),
              transform: 'translateX(-50%)',
              zIndex: 10,
            }}
          >
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[11px] font-semibold select-none shadow-sm"
              style={{
                background: pathStyle.labelBg,
                color: pathStyle.labelText,
                borderColor: pathStyle.stroke + '40',
              }}
            >
              <ArrowRight className="w-2 h-2" />
              {portLabelText}
            </div>
          </div>
        )}

        {/* Delete button on hover / selected — above all labels */}
        {(hovered || selected) && (
          <div
            className="nodrag nopan absolute pointer-events-auto"
            style={{
              left: midX,
              top: midY - (contractName ? 56 : showPortLabel ? 36 : 14),
              transform: 'translateX(-50%)',
              zIndex: 20,
            }}
          >
            <button
              onClick={handleDelete}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              className="w-5 h-5 rounded-full bg-white dark:bg-slate-800 border border-border shadow-md flex items-center justify-center hover:bg-red-50 hover:border-red-300 transition-all group"
              title="Delete edge"
            >
              <X className="w-2.5 h-2.5 text-muted-foreground group-hover:text-red-500" />
            </button>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(CustomEdgeComponent);

// Edge type map to register in ReactFlow
export type CustomEdge = Edge & { data?: { pathType?: string; contractName?: string | null } };
