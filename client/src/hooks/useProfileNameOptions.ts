import { useQueries } from '@tanstack/react-query';

/**
 * Names of saved profiles, per profile type — the options of a catalog field
 * declared `{"type": "profile", "profile_type": "<type>"}` (for example
 * `graph_scope` → `kg_scope` on the kg-export and entity-extraction catalogs).
 *
 * Reads `GET /profiles/list?type=<type>` through the BFF's generic list route.
 * Returns `{}` entries while loading; an empty list means none exist yet.
 */
export function useProfileNameOptions(profileTypes: Array<string | undefined>): Record<string, string[]> {
  const types = Array.from(new Set(profileTypes.filter((t): t is string => Boolean(t)))).sort();
  const results = useQueries({
    queries: types.map((type) => ({
      queryKey: ['profiles', 'names', type],
      queryFn: async (): Promise<string[]> => {
        const res = await fetch(`/api/export-profiles/external/list?type=${encodeURIComponent(type)}`);
        if (!res.ok) return [];
        const body = await res.json();
        const rows = Array.isArray(body) ? body : Array.isArray(body?.profiles) ? body.profiles : [];
        return rows
          .map((p: any) => (typeof p?.name === 'string' ? p.name : ''))
          .filter(Boolean)
          .sort((a: string, b: string) => a.localeCompare(b));
      },
      staleTime: 60 * 1000,
    })),
  });

  const map: Record<string, string[]> = {};
  types.forEach((type, i) => {
    const data = results[i]?.data;
    if (data) map[type] = data;
  });
  return map;
}
