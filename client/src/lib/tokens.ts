/**
 * ContextCraft Design Token System
 *
 * Single source of truth for all design decisions.
 * CSS variables are declared in tokens.css and consumed via Tailwind or MUI theme.
 * TypeScript constants here mirror those variables for programmatic access.
 *
 * Usage (CSS):       var(--cc-color-primary)
 * Usage (TS/inline): import { tokens } from "@/lib/tokens"
 *                    style={{ color: tokens.colors.primary }}
 */

export const tokens = {
  colors: {
    // Brand
    primary: "hsl(var(--primary))",
    primaryForeground: "hsl(var(--primary-foreground))",
    secondary: "hsl(var(--secondary))",
    secondaryForeground: "hsl(var(--secondary-foreground))",

    // Semantic
    background: "hsl(var(--background))",
    foreground: "hsl(var(--foreground))",
    muted: "hsl(var(--muted))",
    mutedForeground: "hsl(var(--muted-foreground))",
    accent: "hsl(var(--accent))",
    accentForeground: "hsl(var(--accent-foreground))",
    card: "hsl(var(--card))",
    cardForeground: "hsl(var(--card-foreground))",
    border: "hsl(var(--border))",
    input: "hsl(var(--input))",
    ring: "hsl(var(--ring))",

    // Status
    destructive: "hsl(var(--destructive))",
    destructiveForeground: "hsl(var(--destructive-foreground))",
    success: "hsl(var(--success, 142 71% 45%))",
    warning: "hsl(var(--warning, 38 92% 50%))",
    info: "hsl(var(--info, 199 89% 48%))",

    // Sidebar
    sidebar: "hsl(var(--sidebar-background))",
    sidebarForeground: "hsl(var(--sidebar-foreground))",
    sidebarPrimary: "hsl(var(--sidebar-primary))",
    sidebarBorder: "hsl(var(--sidebar-border))",
  },

  radius: {
    sm: "calc(var(--radius) - 4px)",
    md: "calc(var(--radius) - 2px)",
    lg: "var(--radius)",
    full: "9999px",
  },

  spacing: {
    xs: "0.25rem",   // 4px
    sm: "0.5rem",    // 8px
    md: "1rem",      // 16px
    lg: "1.5rem",    // 24px
    xl: "2rem",      // 32px
    "2xl": "3rem",   // 48px
    "3xl": "4rem",   // 64px
  },

  fontSize: {
    xs: "0.75rem",
    sm: "0.875rem",
    md: "1rem",
    lg: "1.125rem",
    xl: "1.25rem",
    "2xl": "1.5rem",
    "3xl": "1.875rem",
    "4xl": "2.25rem",
  },

  fontWeight: {
    normal: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
  },

  shadow: {
    sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
    md: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
    lg: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
    xl: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
  },

  zIndex: {
    base: 0,
    raised: 10,
    dropdown: 1000,
    sticky: 1020,
    overlay: 1040,
    modal: 1060,
    popover: 1080,
    toast: 1100,
    tooltip: 1200,
  },

  transition: {
    fast: "150ms ease-in-out",
    normal: "200ms ease-in-out",
    slow: "300ms ease-in-out",
  },

  breakpoint: {
    sm: "640px",
    md: "768px",
    lg: "1024px",
    xl: "1280px",
    "2xl": "1536px",
  },
} as const;

export type Tokens = typeof tokens;
