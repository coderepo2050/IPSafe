/**
 * The `group` control — repeating sub-forms. The schema ships two shapes and this
 * file renders both:
 *
 *   ARRAY   `payload_path` ends in `[]`; the value is a list of row objects.
 *           Rows are drawn from a CATALOG the caller supplies (for scope, the
 *           schema's own `scope_fields`), so the user picks which rows exist by
 *           exposing them rather than by clicking "add row". Each row carries the
 *           catalog entry's identifying columns plus the user-set `item_fields`.
 *
 *   KEYED   `allowed.keyed_by` is set; the value is a MAP whose keys come from
 *           another field's value (the adaptive router's categories) and whose
 *           entries are edited with the same `item_fields`.
 *
 * The per-row controls are entirely schema-driven (`allowed.item_fields`), so a new
 * column on a row is a backend change.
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
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  evaluateVisibleWhen,
  optionLabel,
  type SearchItemField,
} from '@/types/searchFormSchema';

/** One row the user may expose, plus the columns copied verbatim into the payload. */
export interface GroupRowCatalogEntry {
  /** Row identity — becomes the row object's `name`. */
  id: string;
  /** Short line under the identity (type, source, metadata key). */
  summary?: string;
  /** Optional grouping badge ("built-in" / "custom"). */
  badge?: string;
  /** Placeholder for the row's free-text cells. */
  hint?: string;
  /** Columns copied into every row object as-is. */
  fixedColumns: Record<string, unknown>;
}

type RowValues = Record<string, unknown>;

/** Draw one `item_fields` cell. */
function ItemFieldCell({
  itemField,
  value,
  row,
  onChange,
  disabled,
  placeholder,
}: {
  itemField: SearchItemField;
  value: unknown;
  row: RowValues;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  // A cell's `visible_when` is evaluated against its OWN row, not the whole form.
  if (!evaluateVisibleWhen(itemField.visible_when, row)) return null;

  const label = itemField.label ?? itemField.key.replace(/_/g, ' ');

  return (
    <div className="min-w-0">
      <Label className="text-[10px] font-semibold text-foreground mb-1 block capitalize">
        {label}
      </Label>
      {itemField.control === 'select' && itemField.options ? (
        <Select
          value={value == null || value === '' ? undefined : String(value)}
          onValueChange={onChange}
          disabled={disabled}
        >
          <SelectTrigger className="h-7 text-xs">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {itemField.options.map((option) => (
              <SelectItem key={String(option.value)} value={String(option.value)}>
                {optionLabel(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          className="h-7 text-xs"
          placeholder={placeholder ?? '—'}
          disabled={disabled}
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

/** Row defaults from the schema's `item_fields`. */
function itemDefaults(itemFields: SearchItemField[]): RowValues {
  const defaults: RowValues = {};
  for (const itemField of itemFields) {
    if (itemField.default !== undefined) defaults[itemField.key] = itemField.default;
  }
  return defaults;
}

// ─────────────────────────────────────────────────────────────────────────────
// Array variant
// ─────────────────────────────────────────────────────────────────────────────

export interface ArrayGroupControlProps {
  itemFields: SearchItemField[];
  catalog: GroupRowCatalogEntry[];
  value: unknown;
  onChange: (rows: RowValues[]) => void;
  disabled?: boolean;
  emptyMessage?: string;
}

export function ArrayGroupControl({
  itemFields,
  catalog,
  value,
  onChange,
  disabled,
  emptyMessage = 'No rows available for this pipeline.',
}: ArrayGroupControlProps) {
  const rows: RowValues[] = Array.isArray(value) ? (value as RowValues[]) : [];
  const rowFor = (id: string) => rows.find((r) => r.name === id);

  const setExposed = (entry: GroupRowCatalogEntry, exposed: boolean) => {
    if (!exposed) {
      onChange(rows.filter((r) => r.name !== entry.id));
      return;
    }
    onChange([
      ...rows,
      { name: entry.id, ...entry.fixedColumns, ...itemDefaults(itemFields) },
    ]);
  };

  const patchRow = (id: string, patch: RowValues) => {
    onChange(rows.map((r) => (r.name === id ? { ...r, ...patch } : r)));
  };

  if (catalog.length === 0) {
    return <p className="text-xs text-muted-foreground italic">{emptyMessage}</p>;
  }

  return (
    <div className="rounded-lg border border-border/70 divide-y overflow-hidden shadow-sm">
      {catalog.map((entry) => {
        const row = rowFor(entry.id);
        const exposed = !!row;

        return (
          <div key={entry.id} className="px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <code className="text-xs font-semibold text-foreground shrink-0">
                {entry.id}
              </code>
              {entry.badge && (
                <Badge variant="outline" className="text-[10px] py-0 px-1 h-4 shrink-0">
                  {entry.badge}
                </Badge>
              )}
              {entry.summary && (
                <span className="text-[10px] text-muted-foreground truncate">
                  {entry.summary}
                </span>
              )}
              <label className="flex items-center gap-1.5 ml-auto shrink-0 cursor-pointer">
                <Checkbox
                  checked={exposed}
                  disabled={disabled}
                  onCheckedChange={(checked) => setExposed(entry, !!checked)}
                />
                <span className="text-xs font-medium text-foreground">Expose</span>
              </label>
            </div>

            {exposed && row && (
              <div
                className={cn(
                  'grid gap-3 mt-2 pt-2 border-t',
                  itemFields.length > 2 ? 'grid-cols-3' : 'grid-cols-2',
                )}
              >
                {itemFields.map((itemField) => (
                  <ItemFieldCell
                    key={itemField.key}
                    itemField={itemField}
                    value={row[itemField.key]}
                    row={row}
                    disabled={disabled}
                    placeholder={itemField.key === 'description' ? entry.hint : undefined}
                    onChange={(next) => patchRow(entry.id, { [itemField.key]: next })}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Keyed variant
// ─────────────────────────────────────────────────────────────────────────────

export interface KeyedGroupControlProps {
  itemFields: SearchItemField[];
  /** The map keys to render a row for, supplied by the caller. */
  keys: string[];
  value: unknown;
  onChange: (map: Record<string, unknown>) => void;
  disabled?: boolean;
  emptyMessage?: string;
}

/**
 * A map editor. With a single `item_field` the map stores that cell's value
 * directly (`{factoid: "corrective"}`); with several it stores an object per key.
 */
export function KeyedGroupControl({
  itemFields,
  keys,
  value,
  onChange,
  disabled,
  emptyMessage = 'Define at least one key above.',
}: KeyedGroupControlProps) {
  const map = (value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {}) as Record<string, unknown>;
  const single = itemFields.length === 1 ? itemFields[0] : null;

  if (keys.length === 0) {
    return <p className="text-xs text-muted-foreground italic">{emptyMessage}</p>;
  }

  const readCell = (key: string, itemField: SearchItemField): unknown => {
    const entry = map[key];
    if (single) return entry ?? itemField.default;
    if (entry && typeof entry === 'object') {
      return (entry as RowValues)[itemField.key] ?? itemField.default;
    }
    return itemField.default;
  };

  const writeCell = (key: string, itemField: SearchItemField, next: unknown) => {
    if (single) {
      onChange({ ...map, [key]: next });
      return;
    }
    const entry = (map[key] && typeof map[key] === 'object' ? map[key] : {}) as RowValues;
    onChange({ ...map, [key]: { ...entry, [itemField.key]: next } });
  };

  return (
    <div className="space-y-2">
      {keys.map((key) => (
        <div key={key} className="flex items-center gap-3">
          <Badge
            variant="secondary"
            className="w-36 shrink-0 truncate justify-center h-8 px-3 text-sm font-medium rounded-full"
          >
            {key}
          </Badge>
          <div className="flex-1 grid gap-3" style={{ gridTemplateColumns: `repeat(${itemFields.length}, minmax(0,1fr))` }}>
            {itemFields.map((itemField) => (
              <ItemFieldCell
                key={itemField.key}
                itemField={itemField}
                value={readCell(key, itemField)}
                row={map}
                disabled={disabled}
                onChange={(next) => writeCell(key, itemField, next)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
