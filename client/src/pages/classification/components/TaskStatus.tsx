import { Loader2 } from 'lucide-react';
import type { useClassificationTask } from '@/hooks/useClassification';
import { backendErrorMessage, errorStatus } from '../lib/errors';
import { Callout } from './Callout';

type Task = ReturnType<typeof useClassificationTask>;

interface TaskStatusProps {
  task: Task;
  /** Queue named in the timeout hint. */
  queue: string;
}

/** Progress, timeout and error states for a dispatched classification. */
export function TaskStatus({ task, queue }: TaskStatusProps) {
  if (task.dispatchError) {
    // CLF-79: 422s name the bad dimension — show them word-for-word.
    return (
      <Callout tone="danger" title="The backend rejected the request">
        {backendErrorMessage(task.dispatchError, 'Submit failed')}
      </Callout>
    );
  }
  if (task.timedOut) {
    return (
      <Callout tone="warning" title="Test timed out">
        No result after 60 seconds — is a classification worker running on the <code>{queue}</code> queue?
        {task.taskId && (
          <span className="mt-1 block text-xs text-muted-foreground">
            Task <code>{task.taskId}</code>
          </span>
        )}
      </Callout>
    );
  }
  if (task.isFailed) {
    return (
      <Callout tone="danger" title="Classification failed">
        <span className="whitespace-pre-wrap break-words">{task.failureMessage}</span>
      </Callout>
    );
  }
  if (task.pollError && !task.result) {
    // 404: the test row is gone (or the id is not a runtime test) — polling stopped.
    const notFound = errorStatus(task.pollError) === 404;
    return (
      <Callout tone="danger" title={notFound ? 'This test no longer exists' : 'Could not read the task status'}>
        {backendErrorMessage(task.pollError, 'Status request failed')}
        {notFound && <span className="mt-1 block text-xs text-muted-foreground">Run the test again.</span>}
      </Callout>
    );
  }
  if (task.isRunning) {
    // CLF-77
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-4 py-3 text-sm" role="status" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
        <span>{task.taskId ? `Classifying… (${task.status ?? 'pending'})` : 'Submitting…'}</span>
        {task.taskId && (
          <span className="text-xs text-muted-foreground">
            task <code>{task.taskId}</code>
          </span>
        )}
      </div>
    );
  }
  return null;
}
