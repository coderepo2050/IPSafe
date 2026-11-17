/**
 * Shared headless profile-form module (FE-3).
 *
 * One generic renderer that draws any profile form from the backend's form
 * definition, plus the two dynamic pickers that used to be copy-pasted across
 * six pages. Profile pages import from here; nothing outside this folder should
 * reimplement a field widget.
 *
 * Classification is intentionally not served by this module yet — its taxonomy
 * editor is a bespoke shape rather than a flat field list. When it migrates, it
 * needs one new `taxonomy` case in `ProfileFormField`'s render map and nothing
 * else; the grouping, `when`, error-slot and hydration machinery already
 * generalise. (See the frontend requirements §FE-4 note.)
 */

export { ProfileFormRenderer } from './ProfileFormRenderer';
export type {
  ProfileFormRendererProps,
  RenderFieldOverride,
  RenderFieldContext,
} from './ProfileFormRenderer';

export { ProfileFormField } from './ProfileFormField';
export type { ProfileFormFieldProps } from './ProfileFormField';

export { ConnectionProfileSelect } from './ConnectionProfileSelect';
export type { ConnectionProfileSelectProps } from './ConnectionProfileSelect';

export { ModelSelect } from './ModelSelect';
export type { ModelSelectProps } from './ModelSelect';

export { withPresentationOverlay, redundantOverlayKeys } from './presentationOverlay';
export type { PresentationOverlay, PresentationHints } from './presentationOverlay';

export { useProfileSaveErrors } from './useProfileSaveErrors';
export type { ProfileSaveErrors } from './useProfileSaveErrors';
