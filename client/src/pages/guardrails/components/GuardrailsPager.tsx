import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconChevronLeft, IconChevronRight, IconPageFirst, IconPageLast } from "@/lib/icons";
import { GUARDRAILS_PAGE_SIZE_OPTIONS, pagerState } from "../guardrailsTable";
import { Hint } from "./Hint";

interface GuardrailsPagerProps {
  page: number;
  pageSize: number;
  rowsOnPage: number;
  /** Known total, or null when the server does not report one. */
  total: number | null;
  /** With an unknown total: whether another page exists. */
  hasNext?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Grid footer: rows-per-page, "1–15 of 42", first / previous / next / last.
 * Same look as DataTablePagination, but it also copes with a server that only
 * says "there is more" (then "Last" is hidden and the count reads "1–15").
 */
export function GuardrailsPager({
  page,
  pageSize,
  rowsOnPage,
  total,
  hasNext,
  onPageChange,
  onPageSizeChange,
  disabled,
  className,
}: GuardrailsPagerProps) {
  const s = pagerState({ page, pageSize, rowsOnPage, total, hasNext });

  const navButton = (label: string, target: number, enabled: boolean, Icon: typeof IconChevronLeft) => (
    <Hint key={label} content={label} wrap>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 w-8 p-0"
        onClick={() => onPageChange(target)}
        disabled={disabled || !enabled}
        aria-label={label}
      >
        <Icon className="h-4 w-4" />
      </Button>
    </Hint>
  );

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        "flex flex-col gap-2 border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        {onPageSizeChange && (
          <>
            <span>Rows per page</span>
            <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))} disabled={disabled}>
              <SelectTrigger className="h-8 w-[70px] text-xs" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GUARDRAILS_PAGE_SIZE_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)} className="text-xs">
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          </>
        )}
        <span aria-live="polite">
          {s.start === 0 ? "No rows" : `${s.start}–${s.end}`}
          {total !== null && s.start !== 0 ? ` of ${total}` : ""}
        </span>
      </div>
      <div className="flex items-center gap-1">
        {navButton("First page", 1, s.canPrev, IconPageFirst)}
        {navButton("Previous page", page - 1, s.canPrev, IconChevronLeft)}
        <span className="px-2 font-medium text-foreground">
          Page {page}
          {s.totalPages !== null ? ` of ${s.totalPages}` : ""}
        </span>
        {navButton("Next page", page + 1, s.canNext, IconChevronRight)}
        {s.totalPages !== null && navButton("Last page", s.totalPages, s.canLast, IconPageLast)}
      </div>
    </nav>
  );
}

export default GuardrailsPager;
