import { useEffect } from "react";

/**
 * Suppresses the browser's native right-click menu across the application.
 *
 * Added at the request of the data security audit. The policy it enforces:
 *
 *   - The browser's own menu ("Save image as", "View page source", "Save page
 *     as") never appears on application content.
 *   - The application's own context menus — for example the Workflow Designer's
 *     node menu — continue to work normally.
 *   - Text entry fields keep their native menu, because cut/copy/paste and
 *     spell-check live there. This is the single documented exception.
 *
 * Why application menus are safe by construction
 * ----------------------------------------------
 * This guard only calls `preventDefault()`, which cancels the *browser's*
 * default action. It never stops propagation and never touches React state, so
 * any component that opens its own menu in response to a right-click keeps
 * working — whether or not that component also calls `preventDefault()` itself.
 *
 * That makes the guarantee unconditional and applies to pages added in future:
 * a new page that renders a custom menu on right-click will show its menu and
 * not the browser's, with no change needed here.
 *
 * The listener is registered on `document` in the bubble phase. React 18
 * attaches its handlers at the application root container, which the event
 * passes through first, so a page that has already handled the click is
 * detected and left alone.
 *
 * What this control does NOT do
 * -----------------------------
 * It is a deterrent, not a protection. View-source (Ctrl+U), developer tools
 * (F12), save-page (Ctrl+S), drag-select with Ctrl+C, the browser's own menu,
 * printing, screenshots and direct calls to the API all remain available.
 * Anything rendered in the browser has already been sent to the client.
 * See FixSummary/RIGHT_CLICK_RESTRICTION_DISCUSSION.md.
 */

/** Feature switch: set VITE_DISABLE_CONTEXT_MENU="false" to turn the guard off. */
const ENABLED = import.meta.env.VITE_DISABLE_CONTEXT_MENU !== "false";

/**
 * Opt-in marker: right-click is blocked anywhere inside an element carrying
 * `data-no-context-menu`, text fields included. Used for credential entry —
 * the login and forgot-password screens, and every password field — where the
 * native menu offers nothing the user needs and the audit asks for it to be
 * absent. Everywhere else the text-field exception below still applies.
 */
const NO_MENU_SCOPE = "[data-no-context-menu]";

/**
 * Input types with no useful native edit menu — these stay blocked.
 * Text-like inputs are excluded from the block so editing still works.
 */
const NON_TEXT_INPUT_TYPES = [
  "button",
  "checkbox",
  "radio",
  "range",
  "submit",
  "reset",
  "color",
  "file",
];

/** Inside a region that opts out of the text-field exception entirely. */
function isInNoMenuScope(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest(NO_MENU_SCOPE) !== null;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  // True for the element itself and for anything inside a contenteditable region.
  if (target.isContentEditable) return true;

  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    return !NON_TEXT_INPUT_TYPES.includes((target as HTMLInputElement).type);
  }

  return false;
}

export function ContextMenuGuard() {
  useEffect(() => {
    if (!ENABLED) return;

    const handleContextMenu = (event: MouseEvent) => {
      // A page has already claimed this right-click and is showing its own menu
      // (for example the Workflow Designer node menu). The native menu is
      // therefore already suppressed and there is nothing to do.
      if (event.defaultPrevented) return;

      // Credential entry opts out of the text-field exception below.
      if (isInNoMenuScope(event.target)) {
        event.preventDefault();
        return;
      }

      // Text entry: keep cut, copy, paste, undo and spell-check. This restricts
      // nothing — the user is right-clicking text they typed themselves — and
      // removing it would be an accessibility regression.
      if (isEditable(event.target)) return;

      event.preventDefault();
    };

    document.addEventListener("contextmenu", handleContextMenu);
    return () => document.removeEventListener("contextmenu", handleContextMenu);
  }, []);

  return null;
}
