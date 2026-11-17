import { cn } from "@/lib/utils";
import { IconShield, IconWarning, IconClock } from "@/lib/icons";
import { GUARDRAIL_MESSAGES, type GuardrailOutcome } from "@/lib/guardrailResponse";

interface GuardrailSearchNoticeProps {
  outcome: GuardrailOutcome;
  /** Show the backend `detail` (GQ3: admins only). */
  showDetail?: boolean;
  className?: string;
}

const STYLE = {
  blocked: {
    icon: IconShield,
    box: "border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30",
    iconWrap: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300",
  },
  policy_invalid: {
    icon: IconWarning,
    box: "border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30",
    iconWrap: "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300",
  },
  service_unavailable: {
    icon: IconClock,
    box: "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40",
    iconWrap: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
} as const;

/**
 * One of the three guardrail search outcomes (blocked / policy broken / service
 * down), each with its own wording and colour so they are never confused.
 */
export function GuardrailSearchNotice({ outcome, showDetail, className }: GuardrailSearchNoticeProps) {
  if (outcome.kind === "none") return null;
  const msg = GUARDRAIL_MESSAGES[outcome.kind];
  const style = STYLE[outcome.kind];
  const Icon = style.icon;

  return (
    <div
      role="status"
      data-guardrail-outcome={outcome.kind}
      className={cn("rounded-lg border px-4 py-3", style.box, className)}
    >
      <div className="flex items-start gap-3">
        <div className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full", style.iconWrap)}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{msg.title}</p>
          <p className="text-xs text-muted-foreground">{msg.description}</p>
          {showDetail && (outcome.detail || outcome.enforcementPoint) && (
            <div className="mt-2 rounded border bg-background/60 px-2.5 py-1.5 text-xs">
              <span className="font-medium text-muted-foreground">Admin details: </span>
              {outcome.detail && <span className="break-words">{outcome.detail}</span>}
              {outcome.enforcementPoint && (
                <span className="ml-1 font-mono text-[11px] text-muted-foreground">
                  ({outcome.enforcementPoint})
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default GuardrailSearchNotice;
