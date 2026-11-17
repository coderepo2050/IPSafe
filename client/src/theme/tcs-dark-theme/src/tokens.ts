export type DarkThemeTokens = {
  colors: {
    background: string;
    surface: string;
    surfaceAlt: string;
    textPrimary: string;
    textSecondary: string;
    accentPrimary: string;
    accentSecondary: string;
    divider: string;
    focus: string;
  };
  typography: {
    body: string;
    heading: string;
    label: string;
  };
  spacing: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
  };
};

// TCS Brand Colors — from TCS Logo Guidelines document
export const darkThemeTokens: DarkThemeTokens = {
  colors: {
    background: "#0a0e14", // Dark navy — page background
    surface: "#131a24", // Blue-tinted dark — cards/surfaces
    surfaceAlt: "#1b2433", // Elevated surface — hover states, dropdowns
    textPrimary: "#f0f4f8", // Warm white — primary text on dark
    textSecondary: "#94a3b8", // Slate grey — secondary text
    accentPrimary: "#3b82f6", // Bright blue — active indicators, links
    accentSecondary: "#2469bc", // TCS CTA blue — buttons, CTAs
    divider: "#1e293b", // Slate border / divider
    focus: "#93c5fd", // Focus ring blue
  },
  typography: {
    body: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
    heading:
      '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
    label:
      '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  },
  spacing: {
    xs: "0.25rem",
    sm: "0.5rem",
    md: "1rem",
    lg: "2rem",
  },
};
