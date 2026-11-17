import { useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, ChevronUp, ChevronDown, MapPin, Hash, GitBranch, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useWorkflowStore } from '../workflowStore';

interface ValidationBarProps {
  onGoToNode?: (nodeId: string) => void;
  quickRunOpen?: boolean;
  onToggleQuickRun?: () => void;
}

export default function ValidationBar({ onGoToNode, quickRunOpen, onToggleQuickRun }: ValidationBarProps) {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const validationIssues = useWorkflowStore((s) => s.validationIssues);
  const [issuesPanelOpen, setIssuesPanelOpen] = useState(false);

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;
  const totalIssues = errorCount + warningCount;
  const isValid = errorCount === 0;

  return (
    <div className="relative z-20 shrink-0">
      {issuesPanelOpen && totalIssues > 0 && (
        <div className="absolute bottom-full left-0 right-0 max-h-[200px] bg-card border-t border-border shadow-lg">
          <ScrollArea className="max-h-[200px]">
            {validationIssues.map((issue, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 px-4 py-2 border-b border-border/50 text-xs"
              >
                {issue.severity === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="flex-1 text-foreground">{issue.message}</span>
                {issue.node_id && onGoToNode && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 text-xs gap-1 px-2"
                    onClick={() => onGoToNode(issue.node_id!)}
                  >
                    <MapPin className="w-3 h-3" /> Go to
                  </Button>
                )}
              </div>
            ))}
          </ScrollArea>
        </div>
      )}

      <div className={`flex items-center justify-between px-4 py-1.5 border-t text-xs ${
        isValid
          ? 'bg-emerald-50/80 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
          : 'bg-red-50/80 dark:bg-red-950/20 border-red-200 dark:border-red-800'
      }`}>
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-1.5 text-muted-foreground shrink-0">
            <Hash className="w-3.5 h-3.5" />
            <span>{nodes.length} node{nodes.length !== 1 ? 's' : ''}</span>
            <span className="mx-0.5 opacity-50">·</span>
            <GitBranch className="w-3.5 h-3.5" />
            <span>{edges.length} edge{edges.length !== 1 ? 's' : ''}</span>
          </div>

          {isValid ? (
            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Graph is valid
            </div>
          ) : (
            <button
              onClick={() => setIssuesPanelOpen(!issuesPanelOpen)}
              className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium hover:text-red-700 transition-colors"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              {errorCount > 0 && <Badge variant="destructive" className="text-[10px] h-4 px-1.5">{errorCount} error{errorCount !== 1 ? 's' : ''}</Badge>}
              {warningCount > 0 && <Badge className="text-[10px] h-4 px-1.5 bg-amber-500">{warningCount} warning{warningCount !== 1 ? 's' : ''}</Badge>}
              {issuesPanelOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {onToggleQuickRun && (
          <Button
            variant={quickRunOpen ? 'secondary' : 'outline'}
            size="sm"
            className="h-7 gap-1.5 text-xs shrink-0"
            onClick={onToggleQuickRun}
            title={
              quickRunOpen
                ? 'Close Quick Run console'
                : 'Open Quick Run console'
            }
          >
            <Terminal className="w-3.5 h-3.5" />
            Quick Run
            {quickRunOpen ? <ChevronDown className="w-3 h-3 opacity-60" /> : <ChevronUp className="w-3 h-3 opacity-60" />}
          </Button>
        )}
      </div>
    </div>
  );
}
