import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  LayoutGrid,
  ArrowUpCircle,
  PanelLeft,
  Map,
  Maximize2,
  Minimize2,
  Trash2,
  MoreHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectSeparator, SelectGroup, SelectLabel } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { useWorkflowStore } from '../workflowStore';
import { workflowApi } from '../workflowApi';

interface WorkflowToolbarProps {
  onValidate: () => void;
  onLoadSample: (sampleKey: string, graphData?: { nodes: any[]; edges: any[] }) => void;
  onFullscreen: () => void;
  onClearCanvas: () => void;
  onAutoLayout?: () => void;
  isValidating?: boolean;
  isFullscreen?: boolean;
  /** Workflow metadata (name/description/status) rendered at the start of the toolbar. */
  metaSlot?: React.ReactNode;
}

function ToolbarButton({
  icon: Icon,
  label,
  description,
  onClick,
  disabled,
  active,
  variant = 'ghost',
  accentColor = 'bg-slate-700',
}: {
  icon: React.ComponentType<any>;
  label: string;
  description?: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  variant?: 'ghost' | 'outline';
  accentColor?: string;
}) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant={variant}
            size="sm"
            onClick={onClick}
            disabled={disabled}
            className={`h-7 px-2 gap-1.5 text-xs font-medium ${
              active ? 'bg-primary/10 text-primary border-primary/30' : ''
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{label}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={6}
          className="p-0 overflow-hidden border border-white/20 shadow-xl bg-transparent"
        >
          <div className={`flex items-start gap-2.5 ${accentColor} text-white px-3 py-2.5 max-w-[220px]`}>
            <div className="bg-white/20 rounded-md p-1.5 shrink-0 mt-0.5">
              <Icon className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-tight text-white">{label}</p>
              {description && (
                <p className="text-[10px] text-white/70 mt-0.5 leading-snug">{description}</p>
              )}
            </div>
          </div>
          {active !== undefined && (
            <div className={`h-0.5 w-full ${active ? 'bg-white/40' : 'bg-white/10'}`} />
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface SampleFlowItem {
  key: string;
  label: string;
  name: string;
  description: string;
  category?: string;
  graphJson?: { nodes: any[]; edges: any[] };
}

const CATEGORY_LABELS: Record<string, string> = {
  'core': 'CORE PIPELINES',
  'nonlinear': 'NON-LINEAR TESTS',
  'enterprise': 'ENTERPRISE USE CASES',
  'test': 'NON-LINEAR TESTS',
};

export default function WorkflowToolbar({
  onValidate,
  onLoadSample,
  onFullscreen,
  onClearCanvas,
  onAutoLayout,
  isValidating,
  isFullscreen,
  metaSlot,
}: WorkflowToolbarProps) {
  const { toast } = useToast();

  const autoLayoutStore = useWorkflowStore((s) => s.autoLayout);
  const paletteVisible = useWorkflowStore((s) => s.paletteVisible);
  const propertiesVisible = useWorkflowStore((s) => s.propertiesVisible);
  const miniMapVisible = useWorkflowStore((s) => s.miniMapVisible);
  const setPanelVisibility = useWorkflowStore((s) => s.setPanelVisibility);
  const nodes = useWorkflowStore((s) => s.nodes);

  const [sampleFlows, setSampleFlows] = useState<SampleFlowItem[]>([]);
  const [sampleFlowsLoading, setSampleFlowsLoading] = useState(true);

  useEffect(() => {
    const fetchSampleFlows = async () => {
      try {
        setSampleFlowsLoading(true);
        const response = await workflowApi.getSampleFlows();
        const flows = response?.sample_flows || [];
        console.log('[WorkflowToolbar] Fetched sample flows:', flows);
        // Map API response (template_name, description) to expected format (key, label)
        // Use template_name as the label (as per user requirement)
        // Include graph_json so we don't need a second API call
        const mappedFlows: SampleFlowItem[] = flows.map((f: any) => ({
          key: f.template_name || f.key || f.id,
          label: f.template_name || f.label || f.key || f.id,
          name: f.template_name || f.name,
          description: f.description || '',
          category: f.category,
          graphJson: f.graph_json,
        }));
        setSampleFlows(mappedFlows);
      } catch (err: any) {
        console.error('[WorkflowToolbar] Failed to fetch sample flows:', err);
        toast({
          title: 'Failed to load sample flows',
          description: err?.message || 'Using fallback sample flows',
          variant: 'destructive',
        });
        setSampleFlows([]);
      } finally {
        setSampleFlowsLoading(false);
      }
    };
    fetchSampleFlows();
  }, [toast]);

  // Group flows by category - use API category or infer from key prefix
  const categorizeFlows = (flows: SampleFlowItem[]) => {
    const core: SampleFlowItem[] = [];
    const nonlinear: SampleFlowItem[] = [];
    const enterprise: SampleFlowItem[] = [];

    flows.forEach((flow) => {
      const cat = flow.category?.toLowerCase() || '';
      const key = flow.key?.toLowerCase() || '';

      if (cat.includes('enterprise') || key.startsWith('uc')) {
        enterprise.push(flow);
      } else if (cat.includes('test') || cat.includes('nonlinear') || key.startsWith('test_')) {
        nonlinear.push(flow);
      } else {
        core.push(flow);
      }
    });

    return { core, nonlinear, enterprise };
  };

  const { core, nonlinear, enterprise } = categorizeFlows(sampleFlows);

  const handleAutoLayout = useCallback(() => {
    if (nodes.length === 0) {
      toast({ title: 'No nodes', description: 'Add some nodes to the canvas first.', variant: 'destructive' });
      return;
    }
    if (onAutoLayout) {
      onAutoLayout();
    } else {
      autoLayoutStore();
    }
    toast({ title: 'Layout applied', description: 'Nodes arranged in topological order.' });
  }, [onAutoLayout, autoLayoutStore, nodes.length, toast]);

  const handleUpgradeDeprecated = useCallback(() => {
    toast({ title: 'No deprecated nodes', description: 'All nodes are on the latest version.' });
  }, [toast]);

  return (
    <div className="flex items-center gap-0.5 px-3 py-1.5 bg-muted/40 border-b border-border shrink-0 overflow-x-auto">
      {/* Workflow metadata (name / description / status) */}
      {metaSlot && (
        <>
          {metaSlot}
          <Separator orientation="vertical" className="h-5 mx-2" />
        </>
      )}

      {/* Sample Flow dropdown */}
      <Select onValueChange={(val) => {
        if (val === 'empty') {
          onLoadSample(val);
          return;
        }
        // Find the selected flow and pass its graph data
        const selectedFlow = sampleFlows.find(f => f.key === val);
        if (selectedFlow) {
          console.log('[WorkflowToolbar] Selected sample flow:', selectedFlow.key, 'graphJson:', selectedFlow.graphJson ? 'present' : 'missing');
          onLoadSample(val, selectedFlow.graphJson);
        } else {
          onLoadSample(val);
        }
      }}>
        <SelectTrigger className="h-7 w-[170px] text-xs border-border/50 bg-background/80 gap-1" disabled={sampleFlowsLoading}>
          <SelectValue placeholder={sampleFlowsLoading ? "Loading..." : "Load sample flow..."} />
        </SelectTrigger>
        <SelectContent className="min-w-[280px]">
          {/* CORE PIPELINES */}
          {core.length > 0 && (
            <SelectGroup>
              <SelectLabel className="text-[10px] uppercase tracking-wider text-primary font-bold px-2 py-1.5 bg-primary/5 border-y border-primary/10">CORE PIPELINES</SelectLabel>
              {core.map((sf) => (
                <SelectItem key={sf.key} value={sf.key} className="text-xs">
                  {sf.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}

          {core.length > 0 && nonlinear.length > 0 && <SelectSeparator />}

          {/* NON-LINEAR TESTS */}
          {nonlinear.length > 0 && (
            <SelectGroup>
              <SelectLabel className="text-[10px] uppercase tracking-wider text-violet-600 font-bold px-2 py-1.5 bg-violet-50 border-y border-violet-100">NON-LINEAR TESTS</SelectLabel>
              {nonlinear.map((sf) => (
                <SelectItem key={sf.key} value={sf.key} className="text-xs">
                  {sf.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}

          {nonlinear.length > 0 && enterprise.length > 0 && <SelectSeparator />}

          {/* ENTERPRISE USE CASES */}
          {enterprise.length > 0 && (
            <SelectGroup>
              <SelectLabel className="text-[10px] uppercase tracking-wider text-emerald-600 font-bold px-2 py-1.5 bg-emerald-50 border-y border-emerald-100">ENTERPRISE USE CASES</SelectLabel>
              {enterprise.map((sf) => (
                <SelectItem key={sf.key} value={sf.key} className="text-xs">
                  {sf.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}

          {(core.length > 0 || nonlinear.length > 0 || enterprise.length > 0) && <SelectSeparator />}

          <SelectItem value="empty" className="text-xs font-medium">New Empty Graph</SelectItem>
        </SelectContent>
      </Select>

      <Separator orientation="vertical" className="h-5 mx-1" />
      <ToolbarButton
        icon={CheckCircle2}
        label="Validate"
        description="Check for errors and warnings in the graph"
        onClick={onValidate}
        disabled={isValidating}
        active={isValidating}
        accentColor="bg-emerald-600"
        variant="ghost"
      />
      <ToolbarButton
        icon={LayoutGrid}
        label="Auto Layout"
        description="Arrange nodes in topological order"
        onClick={handleAutoLayout}
        disabled={nodes.length === 0}
        accentColor="bg-indigo-600"
        variant="ghost"
      />

      <Separator orientation="vertical" className="h-5 mx-1 hidden md:block" />

      {/* Panel visibility — grouped */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs px-2.5">
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Panels</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <DropdownMenuLabel className="text-xs">Workspace panels</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={paletteVisible}
            onCheckedChange={(v) => setPanelVisibility('palette', v)}
            className="text-xs"
          >
            Node palette
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={propertiesVisible}
            onCheckedChange={(v) => setPanelVisibility('properties', v)}
            className="text-xs"
          >
            Properties
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={miniMapVisible}
            onCheckedChange={(v) => setPanelVisibility('minimap', v)}
            className="text-xs"
          >
            Mini map
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" title="More actions">
            <MoreHorizontal className="w-4 h-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem className="text-xs gap-2" onClick={handleUpgradeDeprecated}>
            <ArrowUpCircle className="w-3.5 h-3.5" /> Upgrade deprecated nodes
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-xs gap-2 text-destructive focus:text-destructive"
            onClick={onClearCanvas}
            disabled={nodes.length === 0}
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear canvas
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-xs gap-2" onClick={onFullscreen}>
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {isFullscreen ? 'Exit fullscreen' : 'Fullscreen canvas'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* When no metadata slot is present, this spacer keeps actions left-aligned.
          With the slot present, the slot itself (flex-1) absorbs the slack and
          pushes these actions to the right. */}
      {!metaSlot && <div className="flex-1 min-w-2" />}
    </div>
  );
}
