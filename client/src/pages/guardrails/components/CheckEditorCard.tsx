import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import {
  IconArrowUp,
  IconArrowDown,
  IconClose,
  IconGrip,
  IconEdit,
  IconWarning,
} from "@/lib/icons";
import type {
  CatalogEngine,
  GuardrailCheck,
  GuardrailCatalog,
  FieldDescriptor,
} from "../types";
import { checkMeta } from "../checkMeta";
import type { CheckErrors } from "../guardrailsValidation";
import { FieldRow, isFieldVisible } from "./FieldControl";
import { CheckGalleryModal, LatencyBadge, EgressBadge } from "./CheckGalleryModal";
import { defaultCheckFromEngine, type LegacyIssue } from "../guardrailsCatalog";
import { Hint } from "./Hint";

interface CheckEditorCardProps {
  index: number;
  check: GuardrailCheck;
  catalog: GuardrailCatalog | null;
  engines: CatalogEngine[];
  llmProfiles: { name: string }[];
  onChange: (check: GuardrailCheck) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
  disabled?: boolean;
  errors?: CheckErrors;
  /** Save errors the backend addressed to this check (`checks[<index>]…`). */
  serverErrors?: string[];
  /** Saved before the V1 scope reduction: retired check type or removed mode. */
  legacyIssue?: LegacyIssue;
}

const DIRECTION_OPTIONS = [
  { value: "input", label: "Request" },
  { value: "output", label: "Response" },
  { value: "both", label: "Both" },
];

export function CheckEditorCard({
  index,
  check,
  catalog,
  engines,
  llmProfiles,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  disabled,
  errors,
  serverErrors,
  legacyIssue,
}: CheckEditorCardProps) {
  const [showInfo, setShowInfo] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);

  const engine = useMemo(
    () => engines.find((e) => e.check_type === check.check_type),
    [engines, check.check_type],
  );
  const meta = checkMeta(check.check_type);
  const MetaIcon = meta.icon;
  const errorMessages = [...(errors ? Object.values(errors) : []), ...(serverErrors ?? [])];
  const hasError = errorMessages.length > 0 || Boolean(legacyIssue);

  const modes = engine?.modes || [];
  const fields: FieldDescriptor[] = engine?.fields || [];

  const setDirection = (direction: string) =>
    onChange({ ...check, direction: direction as GuardrailCheck["direction"] });
  const setMode = (mode: string) =>
    onChange({ ...check, mode: mode as GuardrailCheck["mode"] });
  const setFieldValue = (name: string, val: unknown) =>
    onChange({ ...check, config: { ...check.config, [name]: val } });

  const cfg = check.config || {};

  // Split visible fields by section + advanced
  const visibleFields = fields.filter((f) => isFieldVisible(f, cfg));
  const basicFields = visibleFields.filter((f) => !f.advanced);
  const advancedFields = visibleFields.filter((f) => f.advanced);

  // Group basic fields by section
  const sectionedFields = useMemo(() => {
    const unsectioned: FieldDescriptor[] = [];
    const sections = new Map<string, FieldDescriptor[]>();
    for (const f of basicFields) {
      if (!f.section) {
        unsectioned.push(f);
      } else {
        if (!sections.has(f.section)) sections.set(f.section, []);
        sections.get(f.section)!.push(f);
      }
    }
    return { unsectioned, sections };
  }, [basicFields]);

  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <>
      <div
        className={cn(
          "rounded-lg border bg-card shadow-sm transition-all",
          hasError && "border-destructive/50 ring-1 ring-destructive/30",
        )}
      >
        {/* Card header */}
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <IconGrip className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold", meta.bg, meta.text)}>
            {index + 1}
          </span>
          <Hint content="Change check type" wrap>
            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              disabled={disabled}
              className="flex items-center gap-1.5 group"
            >
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded", meta.bg)}>
                <MetaIcon className={cn("h-3.5 w-3.5", meta.text)} />
              </span>
              <span className="text-sm font-semibold group-hover:underline">
                {engine?.label || check.check_type}
              </span>
              <IconEdit className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </button>
          </Hint>

          {/* Badges */}
          <div className="flex items-center gap-1 flex-wrap">
            {engine?.requires_llm && (
              <Hint content="Requires LLM">
                <span className="text-sm" tabIndex={0} aria-label="Requires LLM">🧠</span>
              </Hint>
            )}
            {engine?.ready === false && (
              <Badge variant="outline" className="text-xs text-amber-600">not ready</Badge>
            )}
            <LatencyBadge latency={engine?.latency_class} />
            <EgressBadge egress={engine?.egress} />
          </div>

          {/* Spacer + action buttons */}
          <div className="ml-auto flex items-center gap-1">
            <Hint content={showInfo ? "Hide info" : "Show info"}>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => { setShowInfo((v) => !v); setShowSchema(false); }}
                aria-label="Toggle info"
                aria-pressed={showInfo}
              >ⓘ</Button>
            </Hint>
            <Hint content={showSchema ? "Hide raw fields schema" : "Show raw fields schema"}>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs font-mono text-muted-foreground"
                onClick={() => { setShowSchema((v) => !v); setShowInfo(false); }}
                aria-label="Toggle raw fields schema"
                aria-pressed={showSchema}
              >{"{ }"}</Button>
            </Hint>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onMoveUp} disabled={isFirst || disabled} aria-label="Move up">
              <IconArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onMoveDown} disabled={isLast || disabled} aria-label="Move down">
              <IconArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={onRemove} disabled={disabled} aria-label="Remove">
              <IconClose className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Info card */}
        {showInfo && engine && (
          <div className="border-b bg-muted/30 px-4 py-3 text-xs space-y-1.5">
            {engine.summary && <p><span className="font-medium">What:</span> {engine.summary}</p>}
            {engine.technique && <p><span className="font-medium">How:</span> {engine.technique}</p>}
            {engine.example && <p><span className="font-medium">Catches:</span> {engine.example}</p>}
            {engine.limitations && <p><span className="font-medium">Limits:</span> {engine.limitations}</p>}
            {engine.license && <p><span className="font-medium">License:</span> {engine.license}</p>}
            {engine.recommended_directions && (
              <p><span className="font-medium">Best for:</span> {engine.recommended_directions.join(", ")}</p>
            )}
          </div>
        )}

        {/* Raw fields JSON viewer */}
        {showSchema && (
          <div className="border-b bg-muted/30 px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground mb-1">Backend field schema (debug)</p>
            <pre className="max-h-64 overflow-auto rounded bg-muted p-2 font-mono text-xs">
              {JSON.stringify(fields, null, 2)}
            </pre>
          </div>
        )}

        {/* Legacy policy warnings — block Save until resolved */}
        {legacyIssue?.kind === "retired" && (
          <div className="flex flex-col gap-2 border-b bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-1.5">
              <IconWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                The <strong>{legacyIssue.checkType}</strong> check is no longer offered. Remove it to save this policy.
              </span>
            </span>
            <Button variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={onRemove} disabled={disabled}>
              Remove check
            </Button>
          </div>
        )}
        {legacyIssue?.kind === "mode" && (
          <div className="flex items-start gap-1.5 border-b bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <IconWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {legacyIssue.mode ? <>This check was saved in <strong>{legacyIssue.mode}</strong> mode, which is no longer supported. </> : <>This check has no mode. </>}
              Pick {legacyIssue.allowed.length ? legacyIssue.allowed.join(" or ") : "a mode"} below to save this policy.
            </span>
          </div>
        )}

        {/* Errors */}
        {hasError && (
          <div className="border-b px-4 py-2">
            <ul className="space-y-0.5 text-xs text-destructive">
              {errorMessages.map((m, i) => <li key={i}>• {m}</li>)}
            </ul>
          </div>
        )}

        {/* Card body */}
        <div className="px-4 py-4 space-y-4">
          {/* Direction + Mode row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label>Applies to</Label>
                <HelpTooltip content="Request = incoming query; Response = generated output." />
              </div>
              <Select value={check.direction} onValueChange={setDirection} disabled={disabled}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIRECTION_OPTIONS.map((d) => (
                    <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Mode</Label>
              {/* An unsupported saved mode (e.g. "flag") shows the placeholder, not a blank box. */}
              <Select
                value={modes.includes(check.mode) ? check.mode : ""}
                onValueChange={setMode}
                disabled={disabled || modes.length === 0}
              >
                <SelectTrigger className={cn(legacyIssue?.kind === "mode" && "border-amber-500")}>
                  <SelectValue placeholder="Pick a mode" />
                </SelectTrigger>
                <SelectContent>
                  {modes.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Dynamic form — no fields from backend */}
          {fields.length === 0 && (
            <p className="text-xs text-muted-foreground italic">No parameters for this check.</p>
          )}

          {/* Unsectioned basic fields */}
          {sectionedFields.unsectioned.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sectionedFields.unsectioned.map((f) => (
                <FieldRow
                  key={f.name}
                  field={f}
                  value={cfg[f.name] ?? f.default}
                  onChange={(v) => setFieldValue(f.name, v)}
                  llmProfiles={llmProfiles}
                  disabled={disabled}
                />
              ))}
            </div>
          )}

          {/* Sectioned fields */}
          {Array.from(sectionedFields.sections.entries()).map(([section, sFields]) => (
            <div key={section} className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-t pt-3">{section}</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {sFields.map((f) => (
                  <FieldRow
                    key={f.name}
                    field={f}
                    value={cfg[f.name] ?? f.default}
                    onChange={(v) => setFieldValue(f.name, v)}
                    llmProfiles={llmProfiles}
                    disabled={disabled}
                  />
                ))}
              </div>
            </div>
          ))}

          {/* Advanced fields */}
          {advancedFields.length > 0 && (
            <div className="border-t pt-3">
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <span>{showAdvanced ? "▾" : "▸"}</span>
                Advanced settings ({advancedFields.length})
              </button>
              {showAdvanced && (
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {advancedFields.map((f) => (
                    <FieldRow
                      key={f.name}
                      field={f}
                      value={cfg[f.name] ?? f.default}
                      onChange={(v) => setFieldValue(f.name, v)}
                      llmProfiles={llmProfiles}
                      disabled={disabled}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <CheckGalleryModal
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        catalog={catalog}
        title="Change check type"
        onSelect={(eng) => onChange(defaultCheckFromEngine(eng))}
      />
    </>
  );
}

export default CheckEditorCard;
