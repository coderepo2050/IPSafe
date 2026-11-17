/**
 * Horizon UI — Design Token Constants
 *
 * Sourced from the Horizon UI Free design system (horizon-ui.com).
 * Keep all Horizon UI tokens here; do NOT merge into other theme files.
 */

export const horizonTokens = {
  colors: {
    /** Core brand */
    primary:         "#4318FF",   // deep purple-blue
    primaryLight:    "#7551FF",
    primaryDark:     "#3311CC",
    secondary:       "#6AD2FF",   // sky-blue accent
    secondaryDark:   "#38BDF8",

    /** Backgrounds */
    background:      "#F4F7FE",   // pale blue-gray page background
    surfaceCard:     "#FFFFFF",   // card / paper surface
    surfaceElevated: "#FFFFFF",
    sidebarBg:       "#FFFFFF",
    headerBg:        "#FFFFFF",

    /** Text */
    textPrimary:     "#2B3674",   // deep navy
    textSecondary:   "#A3AED0",   // slate-blue muted
    textLink:        "#4318FF",
    textInverse:     "#FFFFFF",

    /** Border / divider */
    border:          "#E0E5F2",
    divider:         "#E9EDF7",

    /** Status */
    success:         "#05CD44",
    successBg:       "#E6FAF0",
    warning:         "#FFCE20",
    warningBg:       "#FFF9E0",
    error:           "#EE5D50",
    errorBg:         "#FDEEEE",
    info:            "#6AD2FF",
    infoBg:          "#E9F9FF",

    /** Gradient pair used in buttons / banners */
    gradientStart:   "#4318FF",
    gradientEnd:     "#868CFF",
  },

  shadows: {
    card:      "0px 18px 40px rgba(112, 144, 176, 0.12)",
    cardHover: "0px 24px 48px rgba(112, 144, 176, 0.20)",
    header:    "0px 4px 12px rgba(112, 144, 176, 0.10)",
    button:    "0px 4px 16px rgba(67, 24, 255, 0.30)",
    input:     "0px 2px 8px rgba(112, 144, 176, 0.08)",
  },

  radius: {
    xs:   "6px",
    sm:   "10px",
    md:   "16px",
    lg:   "20px",
    xl:   "24px",
    full: "9999px",   // pill
  },

  typography: {
    fontFamily: '"DM Sans", "Inter", "Helvetica Neue", Arial, sans-serif',
    fontWeightRegular: 400,
    fontWeightMedium:  500,
    fontWeightSemibold: 600,
    fontWeightBold:    700,
  },

  spacing: {
    sidebarWidth:          "285px",
    sidebarCollapsedWidth: "64px",
    headerHeight:          "60px",
  },
} as const;

export type HorizonTokens = typeof horizonTokens;
