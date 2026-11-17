import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconAdd, IconClose } from "@/lib/icons";
import type { SchemaField } from "../types";

interface SchemaBuilderProps {
  value: SchemaField[];
  onChange: (next: SchemaField[]) => void;
  disabled?: boolean;
}

const FIELD_TYPES: SchemaField["type"][] = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
];

/** Builds a JSON Schema object from simple {name,type,required} field rows. */
export function SchemaBuilder({ value, onChange, disabled }: SchemaBuilderProps) {
  const setRow = (index: number, patch: Partial<SchemaField>) => {
    const rows = value.map((r, i) => (i === index ? { ...r, ...patch } : r));
    onChange(rows);
  };
  const addRow = () =>
    onChange([...value, { name: "", type: "string", required: false }]);
  const removeRow = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="grid grid-cols-[1fr_8rem_auto_auto] items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
          <span>Field name</span>
          <span>Type</span>
          <span>Required</span>
          <span className="sr-only">Remove</span>
        </div>
      )}
      {value.map((field, i) => (
        <div key={i} className="grid grid-cols-[1fr_8rem_auto_auto] items-center gap-2">
          <Input
            value={field.name}
            onChange={(e) => setRow(i, { name: e.target.value })}
            placeholder="e.g. customer_id"
            disabled={disabled}
            className="font-mono text-sm"
          />
          <Select
            value={field.type}
            onValueChange={(v) => setRow(i, { type: v as SchemaField["type"] })}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FIELD_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex justify-center">
            <Checkbox
              checked={field.required}
              onCheckedChange={(c) => setRow(i, { required: c === true })}
              disabled={disabled}
              aria-label="Required"
            />
          </div>
          {!disabled && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => removeRow(i)}
              aria-label="Remove field"
              className={cn("h-8 w-8 text-destructive hover:text-destructive")}
            >
              <IconClose className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {value.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No fields yet — add the properties the output must contain.
        </p>
      )}
      {!disabled && (
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <IconAdd className="mr-2 h-4 w-4" />
          Add field
        </Button>
      )}
    </div>
  );
}

export default SchemaBuilder;
