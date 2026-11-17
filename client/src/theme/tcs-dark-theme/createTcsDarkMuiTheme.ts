import { createTheme, responsiveFontSizes, Theme } from "@mui/material/styles";
import { darkThemeTokens } from "./src";

/**
 * Builds a Material UI theme that mirrors the TCS dark design tokens.
 */
export const createTcsDarkMuiTheme = (): Theme => {
  const { colors, typography } = darkThemeTokens;

  const baseTheme = createTheme({
    palette: {
      mode: "dark",
      background: {
        default: colors.background,
        paper: colors.surface,
      },
      primary: {
        main: colors.accentPrimary,
      },
      secondary: {
        main: colors.accentSecondary,
      },
      text: {
        primary: colors.textPrimary,
        secondary: colors.textSecondary,
      },
      divider: colors.divider,
    },
    typography: {
      fontFamily: typography.body,
      h1: { fontFamily: typography.heading, fontWeight: 600 },
      h2: { fontFamily: typography.heading, fontWeight: 600 },
      h3: { fontFamily: typography.heading, fontWeight: 600 },
      h4: { fontFamily: typography.heading, fontWeight: 600 },
      h5: { fontFamily: typography.heading, fontWeight: 600 },
      h6: { fontFamily: typography.heading, fontWeight: 600 },
      subtitle1: { fontFamily: typography.label },
      subtitle2: { fontFamily: typography.label },
      button: {
        fontFamily: typography.label,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
      },
    },
    shape: {
      borderRadius: 12,
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: colors.background,
            color: colors.textPrimary,
            backgroundImage:
              "radial-gradient(circle at 20% 20%, rgba(36,105,188,0.12), transparent 55%), radial-gradient(circle at 80% 0%, rgba(59,130,246,0.10), transparent 45%)",
          },
          a: {
            color: colors.accentSecondary,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundColor: colors.surface,
            backgroundImage: "none",
            borderRadius: 12,
            border: `1px solid ${colors.divider}`,
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
          },
          outlined: {
            borderColor: colors.divider,
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            backgroundColor: colors.surface,
            backgroundImage: "none",
            borderRadius: 12,
            border: `1px solid ${colors.divider}`,
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          colorPrimary: {
            backgroundImage:
              "linear-gradient(135deg, rgba(22,34,58,0.96), rgba(14,22,38,0.96))",
            borderBottom: `1px solid ${colors.divider}`,
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 999,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            fontFamily: typography.label,
          },
          containedPrimary: {
            backgroundImage: `linear-gradient(90deg, ${colors.accentSecondary} 0%, ${colors.accentPrimary} 100%)`,
          },
          outlinedPrimary: {
            borderColor: colors.accentPrimary,
            color: colors.accentPrimary,
            "&:hover": {
              borderColor: colors.accentSecondary,
              color: colors.accentSecondary,
            },
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            "&.Mui-selected": {
              background:
                "linear-gradient(90deg, rgba(36,105,188,0.16) 0%, rgba(59,130,246,0.16) 100%)",
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            backgroundColor: "rgba(36,105,188,0.14)",
            color: colors.textPrimary,
          },
        },
      },
    },
  });

  return responsiveFontSizes(baseTheme);
};
