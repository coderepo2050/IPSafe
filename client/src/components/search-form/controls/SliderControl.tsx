/**
 * The `slider`, `int` and `float` controls.
 *
 * Every number in here comes from the field's `bounds` and `presets`. There is not
 * a single numeric literal — the old form had 14 sliders with hardcoded
 * `min`/`max`/`step` and four sets of hand-written preset buttons, all of which the
 * backend now serves.
 */

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { SearchBounds, SearchPreset } from '@/types/searchFormSchema';

export interface SliderControlProps {
  id: string;
  bounds: SearchBounds;
  presets?: SearchPreset[] | null;
  value: unknown;
  onChange: (value: number) => void;
  onCommit?: () => void;
  disabled?: boolean;
}

/** Values arrive from the schema, the URL or the user — normalise without coercing. */
function toNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/** A step of `0.05` must not render `0.30000000000000004`. */
function roundToStep(value: number, step: number): number {
  const decimals = (String(step).split('.')[1] ?? '').length;
  return decimals > 0 ? Number(value.toFixed(decimals)) : Math.round(value);
}

export function SliderControl({
  id,
  bounds,
  presets,
  value,
  onChange,
  onCommit,
  disabled,
}: SliderControlProps) {
  const step = bounds.step ?? 1;
  const current = toNumber(value, bounds.min);

  return (
    <div>
      {presets && presets.length > 0 && (
        <div className="flex gap-1.5 mb-2.5">
          {presets.map((preset) => (
            <Button
              key={preset.label}
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => {
                onChange(preset.value);
                onCommit?.();
              }}
              className={cn(
                'flex-1 h-auto flex-col gap-0 py-1.5 text-xs font-medium rounded-lg transition-colors',
                current === preset.value &&
                  'border-primary bg-primary/10 text-primary shadow-sm',
              )}
            >
              <span>{preset.label}</span>
              <span className="text-[10px] text-muted-foreground font-normal">
                {preset.value}
              </span>
            </Button>
          ))}
        </div>
      )}

      <input
        id={id}
        type="range"
        min={bounds.min}
        max={bounds.max}
        step={step}
        value={current}
        disabled={disabled}
        onChange={(e) => onChange(roundToStep(Number(e.target.value), step))}
        onMouseUp={onCommit}
        onTouchEnd={onCommit}
        onKeyUp={onCommit}
        className="w-full accent-primary h-1.5 disabled:opacity-50"
      />

      {/* Bounds labels come from the data, never from literals. */}
      <div className="flex justify-between text-[10px] text-muted-foreground mt-0.5">
        <span>{bounds.min}</span>
        <span>{bounds.max}</span>
      </div>
    </div>
  );
}

/** The current-value chip shown beside the label. */
export function ValueChip({ value }: { value: unknown }) {
  return (
    <span className="text-xs font-mono font-semibold text-primary bg-primary/10 border border-primary/20 rounded-full px-2 py-0.5 tabular-nums">
      {value === undefined || value === null || value === '' ? '—' : String(value)}
    </span>
  );
}

export interface NumberControlProps {
  id: string;
  bounds?: SearchBounds | null;
  value: unknown;
  onChange: (value: number | undefined) => void;
  onBlur?: () => void;
  disabled?: boolean;
  invalid?: boolean;
  isFloat?: boolean;
}

/**
 * `int` / `float`. `min`/`max` are passed to the input as browser hints only —
 * the backend remains the authority, so an out-of-range value still submits and
 * still comes back as a proper `out_of_range` message on the field.
 */
export function NumberControl({
  id,
  bounds,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  isFloat,
}: NumberControlProps) {
  return (
    <Input
      id={id}
      type="number"
      inputMode={isFloat ? 'decimal' : 'numeric'}
      min={bounds?.min}
      max={bounds?.max}
      step={bounds?.step ?? (isFloat ? 'any' : 1)}
      value={value === undefined || value === null ? '' : String(value)}
      disabled={disabled}
      onChange={(e) => {
        const raw = e.target.value;
        // Empty means "not set" — send undefined so the field is omitted from the
        // payload rather than submitted as 0.
        onChange(raw === '' ? undefined : Number(raw));
      }}
      onBlur={onBlur}
      className={cn('h-9 text-sm', invalid && 'border-destructive')}
    />
  );
}
