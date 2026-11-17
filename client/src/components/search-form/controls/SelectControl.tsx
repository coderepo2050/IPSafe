/**
 * The `select` control — and its three schema-driven variants.
 *
 *   plain            a dropdown
 *   card gallery     when options carry `description`/`badge` (the agent templates)
 *   multiple         `allowed.multiple` — a checkbox set, value is a list
 *   allow_custom     `allowed.allow_custom` — dropdown plus a free-text entry
 *
 * Which variant appears is decided entirely by the schema. There is no field name
 * anywhere in this file.
 *
 * DISABLED OPTIONS ARE NEVER HIDDEN. An option with `enabled: false` renders greyed
 * and unclickable with its `disabled_reason` as a tooltip — users should be able to
 * see that a capability exists and why they cannot pick it today.
 */

import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  isCardGallery,
  isOptionEnabled,
  optionLabel,
  type SearchOption,
} from '@/types/searchFormSchema';

export interface SelectControlProps {
  id: string;
  options: SearchOption[];
  value: unknown;
  onChange: (value: unknown) => void;
  onBlur?: () => void;
  disabled?: boolean;
  multiple?: boolean;
  allowCustom?: boolean;
  isLoading?: boolean;
  /** Shown when a `{placeholder}` in the options endpoint is unresolved. */
  waitingMessage?: string;
  invalid?: boolean;
  /**
   * Prepend a "— none —" entry that sets the value back to `''`. For optional
   * single selects only — see `canClear` in searchFormSchema.ts.
   */
  clearable?: boolean;
}

/**
 * Radix `SelectItem` rejects `value=""`, so the clear entry carries a sentinel
 * that is translated back to `''` before it reaches the form.
 */
const CLEAR_VALUE = '__clear__';
const CLEAR_LABEL = '— none —';

/** Map the clear sentinel back to an empty value. */
function fromSelectValue(next: string): string {
  return next === CLEAR_VALUE ? '' : next;
}

/** The clear row, shown only when there is something to clear or choose. */
function ClearRow({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <SelectItem value={CLEAR_VALUE}>
      <span className="text-muted-foreground italic">{CLEAR_LABEL}</span>
    </SelectItem>
  );
}

export function SelectControl({
  id,
  options,
  value,
  onChange,
  onBlur,
  disabled,
  multiple,
  allowCustom,
  isLoading,
  waitingMessage,
  invalid,
  clearable,
}: SelectControlProps) {
  if (multiple) {
    return (
      <MultiSelectControl
        options={options}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  if (isCardGallery(options)) {
    return (
      <OptionCardGallery
        options={options}
        value={value}
        onChange={onChange}
        disabled={disabled}
        clearable={clearable}
      />
    );
  }

  if (allowCustom) {
    return (
      <CustomSelectControl
        id={id}
        options={options}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        isLoading={isLoading}
        waitingMessage={waitingMessage}
        invalid={invalid}
        clearable={clearable}
      />
    );
  }

  const hasValue = value != null && value !== '';
  const placeholder = waitingMessage ?? (isLoading ? 'Loading…' : '— select —');

  return (
    <Select
      // `''` rather than `undefined` when empty: Radix treats `undefined` as
      // uncontrolled and would keep showing the previously chosen option after a clear.
      value={hasValue ? String(value) : ''}
      onValueChange={(next) => onChange(fromSelectValue(next))}
      disabled={disabled || isLoading || !!waitingMessage}
    >
      <SelectTrigger
        id={id}
        className={cn('h-9 text-sm', invalid && 'border-destructive')}
        onBlur={onBlur}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <ClearRow show={!!clearable && (hasValue || options.length > 0)} />
        {options.length === 0 && (
          <SelectItem value="__none__" disabled>
            No options available
          </SelectItem>
        )}
        {options.map((option) => (
          <OptionRow key={String(option.value)} option={option} />
        ))}
      </SelectContent>
    </Select>
  );
}

/** One dropdown row, disabled-with-reason when the backend gated it. */
function OptionRow({ option }: { option: SearchOption }) {
  const enabled = isOptionEnabled(option);

  const row = (
    <SelectItem value={String(option.value)} disabled={!enabled}>
      <span className="flex items-center gap-2">
        <span className={cn(!enabled && 'text-muted-foreground line-through')}>
          {optionLabel(option)}
        </span>
        {option.support && option.support !== 'native' && (
          <Badge variant="outline" className="text-[10px] h-4 px-1">
            {option.support}
          </Badge>
        )}
      </span>
    </SelectItem>
  );

  if (enabled || !option.disabled_reason) return row;

  return (
    <Tooltip>
      {/* `span` wrapper: a disabled item does not emit the events the tooltip needs. */}
      <TooltipTrigger asChild>
        <span className="block">{row}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">{option.disabled_reason}</TooltipContent>
    </Tooltip>
  );
}

/** The option-card gallery — used whenever options carry a description or badge. */
function OptionCardGallery({
  options,
  value,
  onChange,
  disabled,
  clearable,
}: {
  options: SearchOption[];
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  clearable?: boolean;
}) {
  const hasValue = value != null && value !== '';
  return (
    <div className="space-y-2">
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
      {options.map((option) => {
        const enabled = isOptionEnabled(option) && !disabled;
        const selected = String(value ?? '') === String(option.value);

        const card = (
          <button
            type="button"
            disabled={!enabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'text-left h-full p-3.5 rounded-xl border transition-all duration-150 space-y-1.5 w-full',
              selected && 'border-primary bg-primary/10 ring-2 ring-primary/20 shadow-md',
              !selected &&
                enabled &&
                'border-border/70 bg-card hover:border-primary/40 hover:bg-muted/30 hover:shadow-md',
              !enabled && 'border-border/60 bg-muted/20 opacity-60 cursor-not-allowed',
            )}
          >
            <p className="text-sm font-semibold leading-tight text-foreground">
              {optionLabel(option)}
            </p>
            {option.description && (
              <p className="text-xs text-muted-foreground leading-snug">{option.description}</p>
            )}
            {option.badge && (
              <Badge variant="secondary" className="mt-1 px-2 py-0.5 text-xs font-medium rounded-full">
                {option.badge}
              </Badge>
            )}
            {/* What this option could not configure here, and why. Each entry is an
                object; only `reason` is for display — server-authored and shown
                verbatim, never parsed. `key`/`value` name the dropped target. */}
            {option.unavailable?.map((item) => (
              <p key={item.key} className="text-[11px] text-muted-foreground leading-snug">
                • {item.reason}
              </p>
            ))}
          </button>
        );

        if (enabled || !option.disabled_reason) {
          return <div key={String(option.value)}>{card}</div>;
        }

        return (
          <Tooltip key={String(option.value)}>
            <TooltipTrigger asChild>
              {/* Wrapper receives the hover a disabled button cannot. */}
              <div className="cursor-not-allowed">{card}</div>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs text-xs">
              {option.disabled_reason}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
      {/* Cards have no "none" card to pick, so an optional gallery gets a link to deselect. */}
      {clearable && hasValue && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
        >
          Clear selection
        </button>
      )}
    </div>
  );
}

/** `allowed.multiple` — the value is a list of the chosen option values. */
function MultiSelectControl({
  options,
  value,
  onChange,
  disabled,
}: {
  options: SearchOption[];
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  const selected = Array.isArray(value) ? value.map(String) : [];

  const toggle = (optionValue: string, checked: boolean) => {
    const next = checked
      ? [...selected, optionValue]
      : selected.filter((v) => v !== optionValue);
    // Preserve schema order rather than click order, so the payload is stable.
    onChange(options.map((o) => String(o.value)).filter((v) => next.includes(v)));
  };

  return (
    <div className="space-y-1.5">
      {options.map((option) => {
        const enabled = isOptionEnabled(option) && !disabled;
        return (
          <label
            key={String(option.value)}
            className={cn(
              'flex items-start gap-2 rounded-lg border px-3 py-2 transition-colors',
              enabled
                ? 'cursor-pointer hover:border-primary/40 hover:bg-muted/40'
                : 'opacity-60 cursor-not-allowed',
            )}
            title={!enabled ? option.disabled_reason : undefined}
          >
            <Checkbox
              className="mt-0.5"
              disabled={!enabled}
              checked={selected.includes(String(option.value))}
              onCheckedChange={(checked) => toggle(String(option.value), !!checked)}
            />
            <div className="min-w-0">
              <p className="text-sm font-mono leading-tight">{optionLabel(option)}</p>
              {option.description && (
                <p className="text-xs text-muted-foreground">{option.description}</p>
              )}
            </div>
          </label>
        );
      })}
    </div>
  );
}

/**
 * `allowed.allow_custom` — the served list plus anything the user types.
 * Rendered as a dropdown with a free-text box beneath it rather than a combobox,
 * so it stays obvious that a custom id is allowed.
 */
function CustomSelectControl({
  id,
  options,
  value,
  onChange,
  onBlur,
  disabled,
  isLoading,
  waitingMessage,
  invalid,
  clearable,
}: SelectControlProps) {
  const current = value == null ? '' : String(value);
  const isKnown = current !== '' && options.some((o) => String(o.value) === current);

  return (
    <div className="space-y-1.5">
      <Select
        value={isKnown ? current : ''}
        onValueChange={(next) => onChange(fromSelectValue(next))}
        disabled={disabled || isLoading || !!waitingMessage}
      >
        <SelectTrigger id={id} className={cn('h-9 text-sm', invalid && 'border-destructive')}>
          <SelectValue
            placeholder={waitingMessage ?? (isLoading ? 'Loading…' : '— select —')}
          />
        </SelectTrigger>
        <SelectContent>
          <ClearRow show={!!clearable && (current !== '' || options.length > 0)} />
          {options.length === 0 && (
            <SelectItem value="__none__" disabled>
              No options available
            </SelectItem>
          )}
          {options.map((option) => (
            <OptionRow key={String(option.value)} option={option} />
          ))}
        </SelectContent>
      </Select>
      <Input
        className="h-8 text-xs"
        placeholder="…or enter a custom value"
        value={isKnown ? '' : current}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </div>
  );
}
