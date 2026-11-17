// Central branding configuration — single source of truth for the product name
// and tagline shown across the UI (sidebar, top bar, login, breadcrumbs, page title).
//
// To rebrand, either:
//   1. Edit the default values below, OR
//   2. Set the env vars in frontend/.env (no code change), then rebuild:
//        VITE_BRAND_NAME="Your Brand"
//        VITE_BRAND_TAGLINE="Your tagline"
//
// Env vars take precedence over the defaults. A rebuild/redeploy is required
// for changes to take effect (these are build-time values, like featureFlags.ts).

export const BRAND = {
  name: import.meta.env.VITE_BRAND_NAME ?? "TCS AI Context Builder",
  tagline:
    import.meta.env.VITE_BRAND_TAGLINE ??
    "Unstructured Data Harmonization Platform",
} as const;
