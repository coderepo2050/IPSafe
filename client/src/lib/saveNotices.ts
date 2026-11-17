/**
 * Hand-off for the `warnings[]` a successful save returns.
 *
 * The create form navigates to the API list as soon as a save succeeds, so the
 * warnings have to outlive that navigation. They are stashed here and claimed
 * exactly once by the destination page.
 *
 * Warnings are advisory: a non-empty list still means the save worked. Nothing
 * here inspects the strings — they are server-authored and display-ready.
 */

const STORAGE_KEY = 'searchApi.saveNotices';

export interface SaveNotices {
  /** API name as the server echoed it back. */
  name: string;
  action: 'created' | 'updated';
  warnings: string[];
}

/** No-op when there is nothing to say, so the destination stays quiet. */
export function stashSaveNotices(notices: SaveNotices): void {
  if (notices.warnings.length === 0) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(notices));
  } catch {
    // Storage unavailable (private mode, quota). The notices are advisory, so
    // dropping them is better than failing a save that already succeeded.
  }
}

/** Reads and clears in one go, so a refresh does not resurrect old notices. */
export function takeSaveNotices(): SaveNotices | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STORAGE_KEY);

    const parsed = JSON.parse(raw) as Partial<SaveNotices>;
    const warnings = Array.isArray(parsed?.warnings)
      ? parsed.warnings.filter((entry): entry is string => typeof entry === 'string')
      : [];
    if (warnings.length === 0) return null;

    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      action: parsed.action === 'updated' ? 'updated' : 'created',
      warnings,
    };
  } catch {
    return null;
  }
}
