import { PropsWithChildren, useLayoutEffect } from "react";
import { darkThemeTokens, DarkThemeTokens } from "../tokens";

type CSSVars = Record<string, string>;

export type ThemeProviderProps = PropsWithChildren<{
  tokens?: DarkThemeTokens;
  target?: HTMLElement;
}>;

const tokensToCssVariables = (tokens: DarkThemeTokens): CSSVars => ({
  "--tcs-color-background": tokens.colors.background,
  "--tcs-color-surface": tokens.colors.surface,
  "--tcs-color-surface-alt": tokens.colors.surfaceAlt,
  "--tcs-color-surface-elevated": "#1f2937",
  "--tcs-color-text-primary": tokens.colors.textPrimary,
  "--tcs-color-text-secondary": tokens.colors.textSecondary,
  "--tcs-color-text-muted": "#64748b",
  "--tcs-color-text-soft": "#cbd5e1",
  "--tcs-color-text-disabled": "#475569",
  "--tcs-color-accent": tokens.colors.accentPrimary,
  "--tcs-color-accent-cta": tokens.colors.accentSecondary,
  "--tcs-color-accent-secondary": tokens.colors.accentSecondary,
  "--tcs-color-accent-cta-hover": "#1d5ba0",
  "--tcs-color-accent-link-hover": "#60a5fa",
  "--tcs-color-accent-focus": tokens.colors.focus,
  "--tcs-color-accent-subtle": "rgba(36, 105, 188, 0.12)",
  "--tcs-color-accent-glow": "rgba(59, 130, 246, 0.25)",
  "--tcs-color-divider": tokens.colors.divider,
  "--tcs-color-divider-strong": "#334155",
  "--tcs-color-focus": tokens.colors.focus,
  "--tcs-brand-blue": "#2469bc",
  "--tcs-brand-green": "#21b24b",
  "--tcs-brand-yellow": "#f5a623",
  "--tcs-brand-red": "#e4002b",
  "--tcs-brand-orange": "#ed6e24",
  "--tcs-brand-white": "#ffffff",
  "--tcs-brand-navy": "#0b1f3f",
  "--tcs-color-success": "#21b24b",
  "--tcs-color-warning": "#f5a623",
  "--tcs-color-error": "#e4002b",
  "--tcs-color-error-text": "#fb7185",
  "--tcs-color-info": "#3b82f6",
  "--tcs-radius-sm": "0.375rem",
  "--tcs-radius-md": "0.5rem",
  "--tcs-radius-lg": "0.75rem",
  "--tcs-radius-xl": "1rem",
  "--tcs-font-body": tokens.typography.body,
  "--tcs-font-heading": tokens.typography.heading,
  "--tcs-font-label": tokens.typography.label,
  "--tcs-space-xs": tokens.spacing.xs,
  "--tcs-space-sm": tokens.spacing.sm,
  "--tcs-space-md": tokens.spacing.md,
  "--tcs-space-lg": tokens.spacing.lg,
});

export const ThemeProvider = ({
  children,
  tokens = darkThemeTokens,
  target = document.documentElement,
}: ThemeProviderProps) => {
  useLayoutEffect(() => {
    const cssVars = tokensToCssVariables(tokens);
    const previousValues: CSSVars = {};

    Object.entries(cssVars).forEach(([key, value]) => {
      previousValues[key] = target.style.getPropertyValue(key);
      target.style.setProperty(key, value);
    });

    return () => {
      Object.entries(previousValues).forEach(([key, value]) => {
        if (value) {
          target.style.setProperty(key, value);
        } else {
          target.style.removeProperty(key);
        }
      });
    };
  }, [target, tokens]);

  return <>{children}</>;
};
