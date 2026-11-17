import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { IconCheck, IconChevronDown } from "@/lib/icons";

interface SearchableSelectProps {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  /** Display label for an option value. */
  labelOf?: (v: string) => string;
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/** Dropdown with a search box — for long lists such as end users or run names. */
export function SearchableSelect({
  value, onChange, options, labelOf = (v) => v, placeholder = "Any",
  searchPlaceholder = "Search…", className, disabled, ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn("h-9 justify-between gap-2 px-3 font-normal", className)}
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? labelOf(value) : placeholder}
          </span>
          <IconChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[16rem] p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>No match.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__any__" onSelect={() => pick("")}>
                <IconCheck className={cn("mr-2 h-4 w-4", value ? "opacity-0" : "opacity-100")} />
                {placeholder}
              </CommandItem>
              {options.map((o) => (
                <CommandItem key={o} value={`${labelOf(o)} ${o}`} onSelect={() => pick(o)}>
                  <IconCheck className={cn("mr-2 h-4 w-4", value === o ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{labelOf(o)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
