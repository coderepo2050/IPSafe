import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { IconAdd, IconCheck, IconChevronDown, IconClose } from "@/lib/icons";

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Small grey text on the right of the option, e.g. "1 active API". */
  hint?: string;
  /** Extra marker next to the label, e.g. a lock icon. */
  marker?: ReactNode;
  /** Shown on the chip when selected (defaults to label). */
  chipLabel?: string;
  /** Heading this option is listed under, e.g. the principal's domain. */
  group?: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Show #1, #2 on chips — selection order matters (role priority). */
  ordered?: boolean;
  /** Mono font for values like principals. */
  mono?: boolean;
  /**
   * Chip text for a selected value that is not in `options` (list still
   * loading, or an out-of-date server). Without it the raw value — which may be
   * an id — would be shown.
   */
  unknownLabel?: (value: string) => string;
  /**
   * Offer "Add …" for a typed value that is not in the list. Return an error
   * message to refuse it, or null once it has been accepted.
   */
  onCreate?: (typed: string) => Promise<string | null> | string | null;
  createHint?: string;
}

/** Searchable multi-select dropdown with removable chips. */
export function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = "Search…",
  emptyText = "Nothing found",
  ordered = false,
  mono = false,
  unknownLabel,
  onCreate,
  createHint,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const byValue = new Map(options.map((o) => [o.value, o]));
  // Options keep their given order inside each heading; ungrouped ones come first.
  const groupedOptions = Array.from(
    options.reduce((acc, o) => {
      const key = o.group ?? "";
      acc.set(key, [...(acc.get(key) ?? []), o]);
      return acc;
    }, new Map<string, MultiSelectOption[]>()),
  );
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  const typed = search.trim();
  const canCreate = Boolean(onCreate && typed && !byValue.has(typed));

  const create = async () => {
    if (!onCreate || !typed) return;
    setCreating(true);
    try {
      const error = await onCreate(typed);
      if (error) {
        setCreateError(error);
        return;
      }
      if (!value.includes(typed)) onChange([...value, typed]);
      setSearch("");
      setCreateError(null);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-1.5">
      {/* modal: keeps wheel-scrolling working when used inside a Dialog */}
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="h-auto min-h-[40px] w-full justify-between px-2 py-1.5 font-normal"
          >
            <div className="flex flex-1 flex-wrap items-center gap-1">
              {value.length === 0 && <span className="px-1 text-sm text-muted-foreground">{placeholder}</span>}
              {value.map((v, i) => (
                <Badge key={v} variant="secondary" className={cn("gap-1 text-[11px]", mono && "font-mono")}>
                  {ordered && value.length > 1 && <span className="text-muted-foreground">#{i + 1}</span>}
                  {byValue.get(v)?.chipLabel ?? byValue.get(v)?.label ?? unknownLabel?.(v) ?? v}
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Remove ${v}`}
                    className="rounded-sm opacity-60 hover:opacity-100"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange(value.filter((x) => x !== v));
                    }}
                  >
                    <IconClose className="h-3 w-3" />
                  </span>
                </Badge>
              ))}
            </div>
            <IconChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        {/* z-[1100]: this app's dialogs sit at z-[1001] (see ui/dialog.tsx); ui/popover's
            default z-50 would open the list BEHIND the dialog. Same layer as ui/select. */}
        <PopoverContent className="z-[1100] w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput
              placeholder={searchPlaceholder}
              value={search}
              onValueChange={(s) => {
                setSearch(s);
                setCreateError(null);
              }}
            />
            <CommandList className="max-h-64">
              <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                {canCreate ? "Not in the list yet" : emptyText}
              </CommandEmpty>
              {groupedOptions.map(([heading, groupOptions]) => (
                <CommandGroup key={heading || "_"} heading={heading || undefined}>
                  {groupOptions.map((o) => {
                    const selected = value.includes(o.value);
                    const pos = value.indexOf(o.value);
                    return (
                      <CommandItem
                        key={o.value}
                        value={`${o.value} ${o.label} ${o.hint ?? ""}`}
                        onSelect={() => toggle(o.value)}
                        className="gap-2"
                      >
                        <span
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary",
                            selected ? "bg-primary text-primary-foreground" : "opacity-50",
                          )}
                        >
                          {selected && <IconCheck className="h-3 w-3" />}
                        </span>
                        <span className={cn("truncate", mono && "font-mono text-xs")}>{o.label}</span>
                        {o.marker}
                        <span className="ml-auto flex items-center gap-2 text-[11px] text-muted-foreground">
                          {o.hint}
                          {ordered && selected && value.length > 1 && (
                            <Badge variant="outline" className="text-[10px]">
                              #{pos + 1}
                            </Badge>
                          )}
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
              {canCreate && (
                <CommandGroup>
                  <CommandItem value={typed} onSelect={create} disabled={creating} className="gap-2">
                    <IconAdd className="h-4 w-4" />
                    <span>
                      Add <span className={cn(mono && "font-mono")}>{typed}</span>
                    </span>
                    {createHint && <span className="ml-auto text-[11px] text-muted-foreground">{createHint}</span>}
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
            {createError && <p className="border-t px-3 py-2 text-xs text-destructive">{createError}</p>}
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
