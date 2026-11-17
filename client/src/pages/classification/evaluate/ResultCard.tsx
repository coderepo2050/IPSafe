import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { useClassificationTask } from '@/hooks/useClassification';
import { ResultPanel } from '../components/ResultPanel';
import { TaskStatus } from '../components/TaskStatus';

interface ResultCardProps {
  task: ReturnType<typeof useClassificationTask>;
  /** Shown before anything has run. */
  emptyHint: string;
  costNote: string;
  /** Queue named in the timeout message. */
  queue: string;
}

/** Right-hand card of the Evaluate tab — same states as Entity Extraction's. */
export function ResultCard({ task, emptyHint, costNote, queue }: ResultCardProps) {
  const idle = !task.taskId && !task.isRunning && !task.dispatchError;
  const finishedEmpty = task.taskId && !task.isRunning && !task.isFailed && !task.timedOut && !task.result && !task.pollError;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Classification result</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {idle ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{emptyHint}</p>
        ) : task.isRunning && task.taskId ? (
          // CLF-77
          <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground" role="status" aria-live="polite">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Waiting for the classification worker…</span>
            <span className="text-xs">Task {task.taskId}</span>
          </div>
        ) : task.result ? (
          <ResultPanel result={task.result} costNote={costNote} />
        ) : finishedEmpty ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            The worker reported “{task.status ?? 'unknown'}” but returned no result.
          </p>
        ) : (
          <TaskStatus task={task} queue={queue} />
        )}
      </CardContent>
    </Card>
  );
}
