/**
 * FieldControl — renders a single dynamic config control from a FieldDescriptor.
 * Headless: driven entirely by the backend field schema; no check-type-specific logic.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { IconAdd, IconClose, IconWarning } from "@/lib/icons";
import type { FieldDescriptor, SchemaField, PiiOperator } from "../types";
import { ChipInput } from "./ChipInput";
import { RegexList } from "./RegexList";
import { SchemaBuilder } from "./SchemaBuilder";
import {
  fieldsToSchema,
  schemaToFields,
  operatorsToPresidio,
  presidioToOperators,
} from "../guardrailsCatalog";

interface FieldRowProps {
  field: FieldDescriptor;
  value: unknown;
  onChange: (val: unknown) => void;
  llmProfiles?: { name: string }[];
  disabled?: boolean;
}

/** Checks if a field's visible_if condition is satisfied by the current config. */
export function isFieldVisible(
  field: FieldDescriptor,
  config: Record<string, unknown>,
): boolean {
  if (!field.visible_if) return true;
  return config[field.visible_if.field] === field.visible_if.equals;
}

function optionValue(o: string | { value: string; label: string }): string {
  return typeof o === "string" ? o : o.value;
}
function optionLabel(o: string | { value: string; label: string }): string {
  return typeof o === "string" ? o : o.label;
}

export function FieldControl({ field, value, onChange, llmProfiles = [], disabled }: FieldRowProps) {
  const strVal = typeof value === "string" ? value : "";
  const numVal = typeof value === "number" ? value : (field.default as number) ?? 0;
  const boolVal = typeof value === "boolean" ? value : Boolean(field.default);
  const arrVal = Array.isArray(value) ? (value as string[]) : [];

  switch (field.widget) {
    case "text":
      return (
        <Input
          value={strVal}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="font-mono text-sm"
        />
      );

    case "number":
      return (
        <div className="flex items-center gap-2">
          <Input
            type="number"
            value={numVal}
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
            disabled={disabled}
            className="w-32 font-mono text-sm"
          />
          {field.unit && <span className="text-xs text-muted-foreground">{field.unit}</span>}
        </div>
      );

    case "slider":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{field.min ?? 0}</span>
            <span className="font-mono font-medium text-foreground">{numVal}{field.unit ? ` ${field.unit}` : ""}</span>
            <span>{field.max ?? 1}</span>
          </div>
          <Slider
            value={[numVal]}
            min={field.min ?? 0}
            max={field.max ?? 1}
            step={field.step ?? 0.01}
            onValueChange={([v]) => onChange(v)}
            disabled={disabled}
          />
        </div>
      );

    case "toggle":
      return (
        <Switch
          checked={boolVal}
          onCheckedChange={(v) => onChange(v)}
          disabled={disabled}
        />
      );

    case "select": {
      const opts = field.options || [];
      const selectedOpt = opts.find((o) => optionValue(o) === strVal);
      const description = selectedOpt && typeof selectedOpt !== "string" ? selectedOpt.description : undefined;
      return (
        <div className="space-y-1">
          <Select
            value={strVal || "__none__"}
            onValueChange={(v) => onChange(v === "__none__" ? "" : v)}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {opts.map((o) => (
                <SelectItem key={optionValue(o)} value={optionValue(o)}>
                  {optionLabel(o)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
      );
    }

    case "chips": {
      const suggestions = (field.options || []).map(optionValue);
      return (
        <div className="space-y-1.5">
          <ChipInput
            value={arrVal}
            onChange={onChange as (v: string[]) => void}
            placeholder={field.placeholder}
            disabled={disabled}
          />
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {suggestions
                .filter((s) => !arrVal.includes(s))
                .map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="inline-flex items-center rounded border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                    onClick={() => (onChange as (v: string[]) => void)([...arrVal, s])}
                    disabled={disabled}
                  >
                    +{s}
                  </button>
                ))}
            </div>
          )}
        </div>
      );
    }

    case "regex_list":
      return (
        <RegexList
          value={arrVal}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
        />
      );

    case "json_schema_builder": {
      const schemaFields = schemaToFields(value);
      return (
        <SchemaBuilder
          value={schemaFields}
          onChange={(rows: SchemaField[]) => onChange(fieldsToSchema(rows))}
          disabled={disabled}
        />
      );
    }

    case "pii_operators": {
      const ops: PiiOperator[] = presidioToOperators(value);
      return (
        <PiiOperatorsWidget
          value={ops}
          onChange={(rows) => onChange(operatorsToPresidio(rows))}
          disabled={disabled}
        />
      );
    }

    case "connection_profile":
      return (
        <Select
          value={strVal || "__none__"}
          onValueChange={(v) => onChange(v === "__none__" ? "" : v)}
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select LLM profile…" />
          </SelectTrigger>
          <SelectContent>
            {llmProfiles.length === 0 && (
              <SelectItem value="__none__" disabled>No profiles available</SelectItem>
            )}
            {llmProfiles.map((p) => (
              <SelectItem key={p.name} value={p.name}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );

    default:
      return (
        <div className="flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          <IconWarning className="h-3 w-3" />
          Unknown widget: <code>{field.widget}</code>
        </div>
      );
  }
}

/** Full field row: label + help + control + required hint */
export function FieldRow({
  field,
  value,
  onChange,
  llmProfiles,
  disabled,
}: FieldRowProps) {
  const isEmpty =
    field.required &&
    (value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label className="text-sm font-medium">
          {field.label}
          {field.required && <span className="ml-0.5 text-destructive">*</span>}
        </Label>
        {field.help && <HelpTooltip content={field.help} />}
      </div>
      <FieldControl
        field={field}
        value={value}
        onChange={onChange}
        llmProfiles={llmProfiles}
        disabled={disabled}
      />
      {isEmpty && (
        <p className="text-xs text-destructive">This field is required.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PiiOperators inline widget
// ---------------------------------------------------------------------------
const PII_OP_TYPES: PiiOperator["type"][] = ["mask", "replace", "redact", "hash", "keep"];

function PiiOperatorsWidget({
  value,
  onChange,
  disabled,
}: {
  value: PiiOperator[];
  onChange: (rows: PiiOperator[]) => void;
  disabled?: boolean;
}) {
  const addRow = () =>
    onChange([...value, { entity: "", type: "redact" }]);
  const removeRow = (i: number) =>
    onChange(value.filter((_, idx) => idx !== i));
  const updateRow = (i: number, patch: Partial<PiiOperator>) =>
    onChange(value.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-2">
      {value.length === 0 && (
        <p className="text-xs text-muted-foreground italic">No operators — uses global defaults.</p>
      )}
      {value.map((op, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded border bg-muted/30 p-2">
          <Input
            value={op.entity}
            onChange={(e) => updateRow(i, { entity: e.target.value.toUpperCase() })}
            placeholder="ENTITY_TYPE"
            className="w-36 font-mono text-xs"
            disabled={disabled}
          />
          <Select
            value={op.type}
            onValueChange={(v) => updateRow(i, { type: v as PiiOperator["type"] })}
            disabled={disabled}
          >
            <SelectTrigger className="w-28 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PII_OP_TYPES.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {op.type === "mask" && (
            <>
              <Input
                value={op.masking_char ?? "*"}
                onChange={(e) => updateRow(i, { masking_char: e.target.value.slice(0, 1) || "*" })}
                placeholder="char"
                className="w-14 font-mono text-center text-xs"
                maxLength={1}
                disabled={disabled}
              />
              <Input
                type="number"
                value={op.chars_to_mask ?? 12}
                onChange={(e) => updateRow(i, { chars_to_mask: parseInt(e.target.value) || 0 })}
                className="w-16 font-mono text-xs"
                min={0}
                disabled={disabled}
              />
            </>
          )}
          {op.type === "replace" && (
            <Input
              value={op.new_value ?? ""}
              onChange={(e) => updateRow(i, { new_value: e.target.value })}
              placeholder="replacement"
              className="w-32 text-xs"
              disabled={disabled}
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={() => removeRow(i)}
            disabled={disabled}
          >
            <IconClose className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={addRow}
        disabled={disabled}
      >
        <IconAdd className="mr-2 h-3.5 w-3.5" />
        Add operator
      </Button>
    </div>
  );
}
