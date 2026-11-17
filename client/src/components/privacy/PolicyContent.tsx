import { Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Audience, ContentBlock, ContentSection } from "@/lib/privacyContent";

/**
 * Generic renderer for the structured privacy content in lib/privacyContent.ts.
 *
 * Keeping presentation here (and copy in the content module) means the same
 * notice can be rendered in a modal, on a standalone public page or in print
 * without duplicating the legal text.
 */

function Block({ block }: { block: ContentBlock }) {
  switch (block.kind) {
    case "p":
      return <p className="text-sm leading-relaxed text-muted-foreground">{block.text}</p>;

    case "ul":
      return (
        <ul className="space-y-2">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
              <span aria-hidden className="mt-[0.55rem] size-1.5 shrink-0 rounded-full bg-primary/60" />
              <span>
                {item.term && <strong className="font-medium text-foreground">{item.term} — </strong>}
                {item.text}
              </span>
            </li>
          ))}
        </ul>
      );

    case "table":
      return (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-muted/50">
                {block.head.map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="border-b border-border px-3 py-2 font-semibold text-blue-700"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className="border-b border-border/60 last:border-0 even:bg-muted/20">
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={cn(
                        "px-3 py-2 align-top leading-relaxed",
                        j === 0 ? "font-medium text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "note": {
      const warn = block.tone === "warn";
      const Icon = warn ? ShieldAlert : Info;
      return (
        <div
          className={cn(
            "flex gap-3 rounded-lg border p-3",
            warn
              ? "border-amber-500/30 bg-amber-500/5"
              : "border-primary/25 bg-primary/5",
          )}
        >
          <Icon
            aria-hidden
            className={cn(
              "mt-0.5 size-4 shrink-0",
              warn ? "text-amber-600 dark:text-amber-400" : "text-primary",
            )}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">{block.text}</p>
        </div>
      );
    }

    case "contacts":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((item) => (
            <div key={item.label} className="rounded-lg border border-border p-3">
              <p className="text-xs font-medium text-foreground">{item.label}</p>
              {item.email ? (
                <a
                  href={`mailto:${item.email}`}
                  className="mt-0.5 inline-block break-all text-xs text-primary underline underline-offset-2 hover:text-primary/80"
                >
                  {item.value}
                </a>
              ) : (
                <p className="mt-0.5 break-all text-xs text-muted-foreground">{item.value}</p>
              )}
            </div>
          ))}
        </div>
      );
  }
}

interface PolicyContentProps {
  sections: ContentSection[];
  /** Render only sections relevant to this deployment. */
  audience?: Audience;
  /** Prefix for DOM ids so two documents can be mounted at once. */
  idPrefix?: string;
  /** Continue numbering from an offset (used when tick-boxes follow the text). */
  startIndex?: number;
  className?: string;
}

export function PolicyContent({
  sections,
  audience = "both",
  idPrefix = "policy",
  startIndex = 1,
  className,
}: PolicyContentProps) {
  const visible = visibleSections(sections, audience);

  return (
    <div className={cn("space-y-7", className)}>
      {visible.map((section, index) => (
        <section
          key={section.id}
          id={`${idPrefix}-${section.id}`}
          className="scroll-mt-4 space-y-3"
          aria-labelledby={`${idPrefix}-${section.id}-heading`}
        >
          <h3
            id={`${idPrefix}-${section.id}-heading`}
            className="flex items-baseline gap-2 text-sm font-semibold text-foreground"
          >
            <span className="text-xs font-mono text-muted-foreground">
              {String(index + startIndex).padStart(2, "0")}
            </span>
            {section.title}
          </h3>
          {section.blocks.map((block, i) => (
            <Block key={i} block={block} />
          ))}
        </section>
      ))}
    </div>
  );
}

/** Sections applicable to the given audience — exported for the section navigator. */
export function visibleSections(sections: ContentSection[], audience: Audience): ContentSection[] {
  if (audience === "application") return sections;
  if (audience === "both") return sections;
  return sections.filter((s) => s.appliesTo === "both" || s.appliesTo === audience);
}
