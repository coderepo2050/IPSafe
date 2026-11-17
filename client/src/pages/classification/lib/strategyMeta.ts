/**
 * Display text for each strategy (CLF-42).
 *
 * Cosmetics only — WHICH strategies exist comes from the backend catalog. A type
 * the catalog adds later falls back to a generic icon and its raw name.
 * Wording follows the prototype (ContentClassificationProfiles.tsx STRATEGY_META).
 */

import {
  Cloud,
  FileScan,
  FolderTree,
  LayoutTemplate,
  Shapes,
  Sparkles,
  TextSearch,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export type CostTier = 'free' | 'low' | 'metered';

export interface StrategyMeta {
  label: string;
  icon: LucideIcon;
  cost: CostTier;
  description: string;
  /** Needs text (parser output / sample text) to run. */
  needsText: boolean;
}

export const HYBRID = 'hybrid';

const META: Record<string, StrategyMeta> = {
  metadata_rules: {
    label: 'Metadata Rules',
    icon: FolderTree,
    cost: 'free',
    description: 'Match folder path, filename or extension patterns — reads no document text.',
    needsText: false,
  },
  keyword_rules: {
    label: 'Keyword Rules',
    icon: TextSearch,
    cost: 'free',
    description: 'Per-label patterns in exact, fuzzy or regex mode against the parsed text.',
    needsText: true,
  },
  template_match: {
    label: 'Template Match',
    icon: LayoutTemplate,
    cost: 'free',
    description: 'Structural layout signals from the parser: key-value pairs, tables, page count.',
    needsText: true,
  },
  zero_shot_llm: {
    label: 'Zero-Shot LLM',
    icon: Sparkles,
    cost: 'metered',
    description: 'An LLM picks one label from your taxonomy. Calls are billed and cost-captured.',
    needsText: true,
  },
  saas_classifier: {
    label: 'SaaS Classifier',
    icon: Cloud,
    cost: 'metered',
    description: 'A deployed cloud classifier (Azure DI / AWS Comprehend); its labels map to your taxonomy.',
    needsText: false,
  },
  document_profile: {
    label: 'Document Profile',
    icon: FileScan,
    cost: 'free',
    description: 'Detects whether the file is born-digital, scanned or mixed. Fixed labels; needs the source file.',
    needsText: false,
  },
  [HYBRID]: {
    label: 'Hybrid Cascade',
    icon: Zap,
    cost: 'low',
    description: 'Runs cheap strategies first and escalates only when confidence is below the threshold.',
    needsText: false,
  },
};

export function strategyMeta(type: string): StrategyMeta {
  return (
    META[type] ?? {
      label: type,
      icon: Shapes,
      cost: 'free',
      description: 'Served by the backend catalog.',
      needsText: false,
    }
  );
}

export const COST_BADGE_CLASS: Record<CostTier, string> = {
  free: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  low: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  metered: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
};

/** `document_profile` must use exactly these labels — the backend rejects others (CLF-47). */
export const DOCUMENT_PROFILE_LABELS = ['born_digital', 'scanned', 'mixed'];

export const DEFAULT_TAXONOMY = ['Invoice', 'Contract', 'Email', 'Report', 'Resume', 'Form'];

/**
 * Strategies that cannot run as a hybrid cascade step:
 *   - saas_classifier: its settings live on the dimension's own strategy block,
 *     which a hybrid block does not carry (the prototype allowed it but showed no
 *     settings for it — a dead end).
 *   - document_profile: needs its own fixed taxonomy (CLF-47).
 */
export const NOT_CASCADABLE = new Set(['saas_classifier', 'document_profile']);

export function cascadableTypes(catalogTypes: string[]): string[] {
  return catalogTypes.filter((t) => !NOT_CASCADABLE.has(t));
}

/** Strategies that are configured by per-label rules and do nothing without them. */
export const RULE_STRATEGIES = ['metadata_rules', 'keyword_rules', 'template_match'];
