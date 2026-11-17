import * as React from "react"

import { cn } from "@/lib/utils"
import { IconGrip } from "@/lib/icons"

type TableVariant = "default" | "modern"

const TableVariantContext = React.createContext<TableVariant>("default")

function useTableVariant() {
  return React.useContext(TableVariantContext)
}

export interface TableProps extends React.HTMLAttributes<HTMLTableElement> {
  variant?: TableVariant
  containerClassName?: string
}

const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, variant = "default", containerClassName, ...props }, ref) => (
    <TableVariantContext.Provider value={variant}>
      <div
        className={cn(
          "relative w-full overflow-auto",
          variant === "modern" && "table-wrapper",
          containerClassName,
        )}
      >
        <table
          ref={ref}
          className={cn(
            "w-full caption-bottom text-sm",
            variant === "modern"
              ? "table-enterprise"
              : cn(
                  "materialui:bg-white materialui:rounded-xl materialui:shadow-md",
                  "materialui:border-separate materialui:border-spacing-0",
                ),
            className,
          )}
          {...props}
        />
      </div>
    </TableVariantContext.Provider>
  ),
)
Table.displayName = "Table"

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => {
  const variant = useTableVariant()
  return (
    <thead
      ref={ref}
      className={cn(
        variant === "modern"
          ? "[&_tr]:border-b [&_tr]:border-border"
          : cn(
              "[&_tr]:border-b [&_tr]:border-blue-100 bg-blue-50/30 dark:bg-slate-800",
              "materialui:[&_tr]:border-blue-200 materialui:bg-blue-50",
            ),
        className,
      )}
      {...props}
    />
  )
})
TableHeader.displayName = "TableHeader"

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => {
  const variant = useTableVariant()
  return (
    <tbody
      ref={ref}
      className={cn(
        "[&_tr:last-child]:border-0",
        variant !== "modern" &&
          cn(
            "materialui:[&_tr]:border-gray-100 materialui:bg-white",
          ),
        className,
      )}
      {...props}
    />
  )
})
TableBody.displayName = "TableBody"

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
      "materialui:border-gray-200 materialui:bg-gray-50",
      className,
    )}
    {...props}
  />
))
TableFooter.displayName = "TableFooter"

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => {
  const variant = useTableVariant()
  return (
    <tr
      ref={ref}
      className={cn(
        variant === "modern"
          ? "border-b border-border transition-colors hover:bg-muted/30 data-[state=selected]:bg-primary/5"
          : cn(
              "border-b border-blue-50 dark:border-slate-700/50 transition-colors hover:bg-blue-50/30 dark:hover:bg-slate-800/50 data-[state=selected]:bg-blue-100/40",
              "materialui:border-blue-200 materialui:hover:bg-blue-50/40 materialui:data-[state=selected]:bg-blue-50/60",
              "materialui:transition-all materialui:duration-200",
            ),
        className,
      )}
      {...props}
    />
  )
})
TableRow.displayName = "TableRow"

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => {
  const variant = useTableVariant()
  return (
    <th
      ref={ref}
      className={cn(
        variant === "modern"
          ? "h-11 px-4 text-left align-middle text-xs font-semibold uppercase tracking-wide text-blue-700 [&:has([role=checkbox])]:pr-0"
          : cn(
              "h-12 px-4 text-left align-middle font-semibold text-blue-700 dark:text-blue-300 [&:has([role=checkbox])]:pr-0",
              "bg-transparent",
              "materialui:h-14 materialui:px-6 materialui:py-3 materialui:text-xs materialui:font-bold",
              "materialui:text-blue-700 materialui:uppercase materialui:tracking-wider",
              "materialui:bg-blue-50",
              "materialui:first:rounded-tl-xl materialui:last:rounded-tr-xl",
            ),
        className,
      )}
      {...props}
    />
  )
})
TableHead.displayName = "TableHead"

interface ResizableTableHeadProps
  extends Omit<React.ThHTMLAttributes<HTMLTableCellElement>, "onResize"> {
  width?: number
  onResize?: (width: number) => void
  minWidth?: number
  columnMenu?: React.ReactNode
}

const ResizableTableHead = React.forwardRef<
  HTMLTableCellElement,
  ResizableTableHeadProps
>(
  (
    { className, children, width, onResize, minWidth = 100, columnMenu, style, ...props },
    ref,
  ) => {
    const variant = useTableVariant()
    const [isResizing, setIsResizing] = React.useState(false)
    const thRef = React.useRef<HTMLTableCellElement>(null)
    const isCenterAligned = (className ?? "").split(" ").includes("text-center")

    React.useImperativeHandle(ref, () => thRef.current!)

    const handleMouseDown = (e: React.MouseEvent) => {
      e.preventDefault()
      setIsResizing(true)
      const startX = e.clientX
      const startWidth = thRef.current?.offsetWidth || 0

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const newWidth = Math.max(minWidth, startWidth + (moveEvent.clientX - startX))
        onResize?.(newWidth)
      }

      const handleMouseUp = () => {
        setIsResizing(false)
        document.removeEventListener("mousemove", handleMouseMove)
        document.removeEventListener("mouseup", handleMouseUp)
      }

      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
    }

    return (
      <th
        ref={thRef}
        className={cn(
          "group/th relative px-4 text-left align-middle [&:has([role=checkbox])]:pr-0",
          variant === "modern"
            ? "h-11 text-xs font-semibold uppercase tracking-wide text-blue-700"
            : cn(
                "h-12 font-semibold text-blue-700 dark:text-blue-300",
                "bg-transparent",
                "materialui:h-14 materialui:px-6 materialui:py-3 materialui:text-xs materialui:font-bold",
                "materialui:text-blue-700 materialui:uppercase materialui:tracking-wider",
                "materialui:bg-blue-50",
                "materialui:first:rounded-tl-xl materialui:last:rounded-tr-xl",
              ),
          isResizing && "select-none",
          className,
        )}
        style={{
          ...style,
          width: width ? `${width}px` : undefined,
          minWidth: `${minWidth}px`,
        }}
        {...props}
      >
        <div
          className={cn(
            "flex items-center gap-0.5 pr-4",
            isCenterAligned ? "justify-center" : "justify-start",
          )}
        >
          <span className="flex-1 whitespace-nowrap">{children}</span>
          {columnMenu}
          <div
            className="group/grip absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary active:bg-primary/80"
            onMouseDown={handleMouseDown}
          >
            <div className="absolute right-0 top-1/2 -translate-y-1/2 opacity-0 transition-opacity group-hover/grip:opacity-100">
              <IconGrip className="h-3 w-3 text-primary" strokeWidth={2} />
            </div>
          </div>
        </div>
      </th>
    )
  },
)
ResizableTableHead.displayName = "ResizableTableHead"

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => {
  const variant = useTableVariant()
  return (
    <td
      ref={ref}
      className={cn(
        "p-4 align-middle [&:has([role=checkbox])]:pr-0",
        variant === "modern"
          ? "text-sm text-foreground"
          : cn(
              "materialui:px-6 materialui:py-4 materialui:text-sm materialui:text-gray-700",
              "materialui:break-words",
              "materialui:first:rounded-bl-xl materialui:last:rounded-br-xl",
            ),
        className,
      )}
      {...props}
    />
  )
})
TableCell.displayName = "TableCell"

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn(
      "mt-4 text-sm text-muted-foreground",
      "materialui:text-gray-500 materialui:font-medium",
      className,
    )}
    {...props}
  />
))
TableCaption.displayName = "TableCaption"

const MaterialTableContainer = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    title?: string
    subtitle?: string
  }
>(({ className, title, subtitle, children, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "overflow-hidden rounded-xl bg-white shadow-md",
      "materialui:border-0 materialui:bg-white materialui:shadow-lg materialui:rounded-xl materialui:overflow-hidden",
      className,
    )}
    {...props}
  >
    {(title || subtitle) && (
      <div className="materialui:border-b materialui:border-gray-100 materialui:bg-gradient-to-r materialui:from-blue-500 materialui:to-blue-600 materialui:px-6 materialui:py-4">
        {title && (
          <h3 className="materialui:mb-1 materialui:text-lg materialui:font-semibold materialui:text-white">
            {title}
          </h3>
        )}
        {subtitle && (
          <p className="materialui:text-sm materialui:text-blue-100 materialui:opacity-90">
            {subtitle}
          </p>
        )}
      </div>
    )}
    <div className="materialui:overflow-x-auto">{children}</div>
  </div>
))
MaterialTableContainer.displayName = "MaterialTableContainer"

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  ResizableTableHead,
  TableRow,
  TableCell,
  TableCaption,
  MaterialTableContainer,
}
