import { useCapabilities } from '@/contexts/CapabilitiesContext';

/**
 * Classification capability state (CLF-06/07), from `listcapability`.
 * `undefined` while capabilities are loading — callers must not hide anything then.
 */
export function useClassificationCapability(): { enabled: boolean; runtimeEnabled: boolean } | undefined {
  const { classificationCapabilities, isLoading } = useCapabilities();
  if (isLoading) return undefined;
  const enabled = classificationCapabilities.find((c) => c.is_enabled);
  return {
    enabled: Boolean(enabled),
    // Only an explicit `false` turns the runtime test off.
    runtimeEnabled: Boolean(enabled) && enabled?.runtime_enabled !== false,
  };
}
