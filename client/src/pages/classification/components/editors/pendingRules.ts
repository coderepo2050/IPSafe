import { createContext, useContext, useEffect, useRef } from 'react';
import type { ProfileDraft } from '../../lib/profileDraft';

/**
 * Input the user has typed but not yet committed with its "+ Add" / "Map" button —
 * a rule pattern, a taxonomy label, a SaaS label mapping.
 *
 * Without this, typing into one of those boxes and clicking the modal's Apply
 * silently threw the text away (reported 2026-10-01). Each such input registers a
 * collector; the modal calls it on Apply, keeps what is valid, and refuses to
 * close on anything invalid so nothing is lost without a message. Cancel uses
 * `hasPending` to ask before discarding typed text.
 */
export interface PendingCollector {
  /** True when something is typed but not committed. */
  hasPending: () => boolean;
  /** Fold the typed input into the draft; messages for anything that cannot be added. */
  collect: (draft: ProfileDraft) => { draft: ProfileDraft; errors: string[] };
  /** Clear the typed inputs once they were taken. */
  clear: () => void;
}

export interface PendingRulesRegistry {
  register: (collector: PendingCollector) => () => void;
}

export const PendingRulesContext = createContext<PendingRulesRegistry | null>(null);

/** Register a collector for as long as the input is mounted. */
export function useRegisterPending(collector: PendingCollector) {
  const registry = useContext(PendingRulesContext);
  // Keep the latest closures without re-registering on every keystroke.
  const latest = useRef(collector);
  latest.current = collector;

  useEffect(() => {
    if (!registry) return undefined;
    return registry.register({
      hasPending: () => latest.current.hasPending(),
      collect: (d) => latest.current.collect(d),
      clear: () => latest.current.clear(),
    });
  }, [registry]);
}
