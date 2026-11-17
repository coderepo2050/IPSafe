/**
 * The single model picker (FE-3).
 *
 * Models depend on the chosen connection profile, so this reads the sibling
 * field named by the schema's `connection_field` (falling back to the
 * conventional `ConnectionProfile` key) and lists that connection's models.
 *
 * When the backend reports an embedding dimension for the selected model, it is
 * reported back through `onDimensionChange` so the page can keep its
 * dimensions field in step — this is the behaviour the Embedding page already
 * had, preserved rather than reinvented.
 */

import { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useConnectionModels } from '@/hooks/useProfileSchema';

export interface ModelSelectProps {
  /** Name of the connection profile whose models to list. */
  connection: string | undefined;
  value: string;
  onChange: (value: string) => void;
  /** Called with the selected model's dimension, when the backend reports one. */
  onDimensionChange?: (dimensions: number | null) => void;
  disabled?: boolean;
  placeholder?: string;
  invalid?: boolean;
  id?: string;
}

export function ModelSelect({
  connection,
  value,
  onChange,
  onDimensionChange,
  disabled,
  placeholder = 'Select a model',
  invalid,
  id,
}: ModelSelectProps) {
  const { data: models = [], isLoading, isError } = useConnectionModels(connection);

  // Keep the reported dimension in step with the selected model, without making
  // `onDimensionChange` a render-loop trigger.
  const lastReported = useRef<string | null>(null);
  useEffect(() => {
    if (!onDimensionChange) return;
    if (!value) return;
    if (models.length === 0) return;
    const key = `${connection ?? ''}::${value}`;
    if (lastReported.current === key) return;
    const selected = models.find((m) => m.value === value);
    if (!selected) return;
    lastReported.current = key;
    onDimensionChange(selected.dimensions);
  }, [models, value, connection, onDimensionChange]);

  const handleChange = (next: string) => {
    onChange(next);
    if (onDimensionChange) {
      const selected = models.find((m) => m.value === next);
      lastReported.current = `${connection ?? ''}::${next}`;
      onDimensionChange(selected?.dimensions ?? null);
    }
  };

  // Preserve a saved model the current connection no longer lists.
  const hasCurrent = value ? models.some((m) => m.value === value) : true;

  return (
    <div className="space-y-1">
      <Select
        value={value || ''}
        onValueChange={handleChange}
        disabled={disabled || isLoading || !connection}
      >
        <SelectTrigger
          id={id}
          className={`h-9 text-sm ${invalid ? 'border-destructive focus:ring-destructive' : ''}`}
        >
          <SelectValue
            placeholder={
              !connection
                ? 'Select a connection profile first'
                : isLoading
                  ? 'Loading models…'
                  : placeholder
            }
          />
        </SelectTrigger>
        <SelectContent>
          {!hasCurrent && value && (
            <SelectItem value={value} className="text-sm">
              {value}
            </SelectItem>
          )}
          {models.map((model) => (
            <SelectItem key={model.value} value={model.value} className="text-sm">
              {model.label}
              {model.dimensions != null && (
                <span className="ml-2 text-xs text-muted-foreground">{model.dimensions}d</span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isLoading && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading models…
        </p>
      )}
      {isError && connection && (
        <p className="text-xs text-muted-foreground">Models could not be loaded for this connection.</p>
      )}
      {!isLoading && !isError && connection && models.length === 0 && (
        <p className="text-xs text-muted-foreground">
          This connection profile exposes no models.
        </p>
      )}
    </div>
  );
}
