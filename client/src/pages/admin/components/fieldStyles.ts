/**
 * Shared field border for the admin dialogs.
 *
 * The theme's `--input`/`--border` tokens are a very light gray (≈91% lightness)
 * and the "modern" input variant renders them at 80% opacity — on the white
 * dialog background the field edges are nearly invisible. This gives the fields
 * a clearly visible, theme-aware border so the textboxes read as boxes.
 */
export const FIELD_BORDER = "border-slate-300 dark:border-slate-600";
