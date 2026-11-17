import {
  IconUser,
  IconList,
  IconKey,
  IconCheck,
  IconCode,
  IconFileSearch,
  IconShield,
} from "@/lib/icons";
import type { CheckType } from "./types";

export interface CheckMeta {
  /** lucide icon component */
  icon: React.ComponentType<{ className?: string }>;
  /** icon/text accent color */
  text: string;
  /** soft badge background */
  bg: string;
}

const FALLBACK: CheckMeta = {
  icon: IconShield,
  text: "text-slate-600 dark:text-slate-300",
  bg: "bg-slate-500/10",
};

// V1 check set (2026-09-10). Anything new falls back to FALLBACK until added here.
export const CHECK_META: Record<CheckType, CheckMeta> = {
  pii: { icon: IconUser, text: "text-rose-600 dark:text-rose-400", bg: "bg-rose-500/10" },
  denylist: { icon: IconList, text: "text-red-600 dark:text-red-400", bg: "bg-red-500/10" },
  secrets: { icon: IconKey, text: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/10" },
  allowlist: { icon: IconCheck, text: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/10" },
  structured_output: { icon: IconCode, text: "text-cyan-600 dark:text-cyan-400", bg: "bg-cyan-500/10" },
  groundedness: { icon: IconFileSearch, text: "text-indigo-600 dark:text-indigo-400", bg: "bg-indigo-500/10" },
};

export function checkMeta(type: string): CheckMeta {
  return CHECK_META[type as CheckType] || FALLBACK;
}
