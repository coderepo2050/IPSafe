import { useState, useEffect, useCallback } from 'react';
import { X, RefreshCw, Copy, FileJson, ChevronDown, ChevronRight, Tag, Layers, GitBranch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { useWorkflowStore } from '../workflowStore';
import { workflowApi } from '../workflowApi';

interface ContractInfo {
  id: number;
  contract_key: string;
  version: number;
  display_name?: string;
  description?: string;
  category: string;
  extends_key?: string;
  is_active: boolean;
}

// ═══════════════════════════════════════════════════════════════════════
// Contracts Panel
// ═══════════════════════════════════════════════════════════════════════

interface ContractsPanelProps {
  open: boolean;
  onClose: () => void;
}

export function ContractsPanel({ open, onClose }: ContractsPanelProps) {
  const [contracts, setContracts] = useState<ContractInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await workflowApi.listContracts();
      setContracts(res?.contracts ?? []);
    } catch (err) {
      setError(String(err));
      setContracts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadContracts();
  }, [open, loadContracts]);

  if (!open) return null;

  const getCategoryColor = (cat: string) => {
    switch (cat) {
      case 'core': return 'bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200';
      case 'system': return 'bg-purple-100 text-purple-800 border-purple-300 hover:bg-purple-200';
      default: return 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200';
    }
  };

  const getCategoryAccent = (cat: string) => {
    switch (cat) {
      case 'core': return { bg: 'bg-blue-600', dot: 'bg-blue-500', label: 'Core' };
      case 'system': return { bg: 'bg-purple-600', dot: 'bg-purple-500', label: 'System' };
      default: return { bg: 'bg-emerald-600', dot: 'bg-emerald-500', label: 'Custom' };
    }
  };

  return (
    <div className="border-t border-border bg-card">
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/30 border-b border-border">
        <button
          className="flex items-center gap-2 hover:opacity-80"
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? <ChevronRight className="w-3 h-3 text-muted-foreground" /> : <ChevronDown className="w-3 h-3 text-muted-foreground" />}
          <FileJson className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">
            Data Contract Registry ({contracts.length} active)
          </span>
        </button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={loadContracts} disabled={loading}>
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={onClose}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      </div>
      {!collapsed && (
        <div className="px-3 py-2">
          {error && (
            <p className="text-xs text-destructive mb-2">
              Failed to load contracts: {error}
            </p>
          )}
          {contracts.length === 0 && !loading && !error && (
            <p className="text-xs text-muted-foreground">
              No contracts loaded — check API connection.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {contracts.map((c) => {
              const accent = getCategoryAccent(c.category);
              return (
                <TooltipProvider key={`${c.contract_key}-v${c.version}`} delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-mono px-1.5 py-0.5 cursor-default transition-colors ${getCategoryColor(c.category)}`}
                        >
                          <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 ${accent.dot}`} />
                          {c.contract_key} <span className="opacity-50 ml-0.5">v{c.version}</span>
                        </Badge>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      sideOffset={6}
                      className="p-0 overflow-hidden shadow-xl max-w-[260px] z-[9999]"
                    >
                      <div className={`${accent.bg} px-3 py-2.5 space-y-1.5`}>
                        <div className="flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-white shrink-0" />
                          <span className="text-xs font-bold text-white">
                            {c.display_name && c.display_name !== c.contract_key ? c.display_name : c.contract_key}
                          </span>
                          <span className="ml-auto text-[10px] text-white/70 font-mono shrink-0">v{c.version}</span>
                        </div>
                        {c.display_name && c.display_name !== c.contract_key && (
                          <p className="text-[10px] text-white/60 font-mono pl-5">{c.contract_key}</p>
                        )}
                        {c.description && (
                          <p className="text-[10px] text-white/80 leading-snug pl-5">{c.description}</p>
                        )}
                        <div className="flex items-center gap-3 pl-5 pt-0.5">
                          <div className="flex items-center gap-1">
                            <Layers className="w-3 h-3 text-white/60" />
                            <span className="text-[10px] text-white/70">{accent.label}</span>
                          </div>
                          {c.extends_key && (
                            <div className="flex items-center gap-1">
                              <GitBranch className="w-3 h-3 text-white/60" />
                              <span className="text-[10px] text-white/70 font-mono">{c.extends_key}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// Payloads Panel — Request payload + Last response (side-by-side)
// ═══════════════════════════════════════════════════════════════════════

interface PayloadsPanelProps {
  open: boolean;
  onClose: () => void;
  lastResponse: unknown;
}

export function PayloadsPanel({ open, onClose, lastResponse }: PayloadsPanelProps) {
  const { toast } = useToast();
  const getGraphJson = useWorkflowStore((s) => s.getGraphJson);
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const workflowDescription = useWorkflowStore((s) => s.workflowDescription);
  const schedule = useWorkflowStore((s) => s.schedule);
  const startDateTime = useWorkflowStore((s) => s.startDateTime);
  const endDateTime = useWorkflowStore((s) => s.endDateTime);
  const [collapsed, setCollapsed] = useState(false);

  if (!open) return null;

  const graph = getGraphJson();
  const requestPayload = {
    template_name: workflowName,
    description: workflowDescription,
    graph,
    ...(schedule ? { schedule } : {}),
    ...(startDateTime ? { start_date_time: startDateTime } : {}),
    ...(endDateTime ? { end_date_time: endDateTime } : {}),
  };

  const handleCopy = (data: unknown, label: string) => {
    navigator.clipboard.writeText(JSON.stringify(data, null, 2)).then(() => {
      toast({ title: 'Copied', description: `${label} copied to clipboard.` });
    });
  };

  return (
    <div className="border-t border-border bg-card">
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/30 border-b border-border">
        <button
          className="flex items-center gap-2 hover:opacity-80"
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? <ChevronRight className="w-3 h-3 text-muted-foreground" /> : <ChevronDown className="w-3 h-3 text-muted-foreground" />}
          <FileJson className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">Payloads</span>
        </button>
        <Button variant="ghost" size="icon" className="h-5 w-5" onClick={onClose}>
          <X className="w-3 h-3" />
        </Button>
      </div>
      {!collapsed && (
        <div className="grid grid-cols-2 divide-x divide-border" style={{ height: '280px' }}>
          {/* Request payload */}
          <div className="flex flex-col min-h-0">
            <div className="flex items-center justify-between px-3 py-1.5 bg-muted/20 border-b border-border shrink-0">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Request payload</span>
              <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => handleCopy(requestPayload, 'Request payload')}>
                <Copy className="w-3 h-3" />
              </Button>
            </div>
            <ScrollArea className="flex-1 h-full">
              <pre className="p-3 text-[10px] font-mono text-foreground/80 leading-relaxed whitespace-pre break-normal">
                {JSON.stringify(requestPayload, null, 2)}
              </pre>
            </ScrollArea>
          </div>
          {/* Last response */}
          <div className="flex flex-col min-h-0">
            <div className="flex items-center justify-between px-3 py-1.5 bg-muted/20 border-b border-border shrink-0">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Last response</span>
              <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => handleCopy(lastResponse, 'Last response')} disabled={!lastResponse}>
                <Copy className="w-3 h-3" />
              </Button>
            </div>
            <ScrollArea className="flex-1 h-full">
              <pre className="p-3 text-[10px] font-mono text-foreground/80 leading-relaxed whitespace-pre break-normal">
                {lastResponse ? JSON.stringify(lastResponse, null, 2) : '(no response yet)'}
              </pre>
            </ScrollArea>
          </div>
        </div>
      )}
    </div>
  );
}
